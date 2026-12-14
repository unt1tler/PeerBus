use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use peerbus_node::InviteTicket;
use peerbus_proto::identity::PeerId;
use serde::Serialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::io::{Read, Write};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex as StdMutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::watch;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscordRpcStatus {
    pub connected: bool,
    pub message: String,
}

impl Default for DiscordRpcStatus {
    fn default() -> Self {
        Self {
            connected: false,
            message: "Waiting for Discord...".into(),
        }
    }
}

pub fn resolve_client_id(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if !trimmed.is_empty() && trimmed.bytes().all(|b| b.is_ascii_digit()) {
        Some(trimmed.to_owned())
    } else {
        None
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DiscordRoomPresence {
    pub lobby_id: String,
    pub room_name: String,
    pub player_count: u16,
    pub max_players: u16,
    pub join_secret: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Default)]
pub struct DiscordPresenceState {
    pub enabled: bool,
    pub join_button: bool,
    pub app_id: String,
    pub title: String,
    pub description: String,
    pub image: String,
    pub room: Option<DiscordRoomPresence>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscordJoinEvent {
    pub invite_code: String,
    pub lobby_id: String,
    pub lobby_name: String,
    pub has_password: bool,
}

static NONCE: AtomicU64 = AtomicU64::new(1);

fn next_nonce() -> String {
    format!("pb-{}", NONCE.fetch_add(1, Ordering::Relaxed))
}

pub fn encode_discord_join_secret(ticket: &InviteTicket) -> Option<String> {
    let lobby_bytes = ticket.lobby_id.as_bytes();
    if lobby_bytes.is_empty() || lobby_bytes.len() > 36 {
        return None;
    }

    let mut v4_addrs: Vec<(Ipv4Addr, u16)> = Vec::new();
    let mut v6_addr: Option<(Ipv6Addr, u16)> = None;
    for ep in &ticket.endpoints {
        match ep.ip() {
            IpAddr::V4(ip) if v4_addrs.len() < 3 => v4_addrs.push((ip, ep.port())),
            IpAddr::V6(ip) if v6_addr.is_none() => v6_addr = Some((ip, ep.port())),
            _ => {}
        }
    }
    if v4_addrs.is_empty() && v6_addr.is_none() {
        return None;
    }

    let include_v6 = v4_addrs.is_empty() && v6_addr.is_some();
    let mut flags: u8 = if ticket.has_password { 0x01 } else { 0x00 };
    flags |= ((v4_addrs.len() as u8) & 0x03) << 1;
    if include_v6 {
        flags |= 0x08;
    }

    let mut raw = Vec::with_capacity(64);
    raw.push(flags);
    raw.extend_from_slice(&ticket.host_ed25519_pub);
    for (ip, port) in &v4_addrs {
        raw.extend_from_slice(&ip.octets());
        raw.extend_from_slice(&port.to_be_bytes());
    }
    if include_v6 {
        if let Some((ip6, port)) = v6_addr {
            raw.extend_from_slice(&ip6.octets());
            raw.extend_from_slice(&port.to_be_bytes());
        }
    }
    raw.push(lobby_bytes.len() as u8);
    raw.extend_from_slice(lobby_bytes);

    let encoded = format!("pbj1:{}", URL_SAFE_NO_PAD.encode(raw));
    if encoded.len() <= 128 {
        Some(encoded)
    } else {
        None
    }
}

pub fn extract_invite_token(raw: &str) -> &str {
    let trimmed = raw.trim();
    for prefix in ["pbj1:", "pb1:"] {
        if let Some(idx) = trimmed.find(prefix) {
            let slice = &trimmed[idx..];
            let end = slice
                .find(|c: char| c.is_whitespace() || c == '&' || c == '"' || c == '\'')
                .unwrap_or(slice.len());
            return &slice[..end];
        }
    }
    trimmed
}

pub fn decode_invite_code(raw: &str) -> Result<InviteTicket, String> {
    let token = extract_invite_token(raw);
    if let Some(b64) = token.strip_prefix("pbj1:") {
        let bytes = URL_SAFE_NO_PAD
            .decode(b64)
            .map_err(|e| format!("Invalid Discord join secret: {e}"))?;
        if bytes.len() < 35 {
            return Err("Invalid Discord join secret length.".into());
        }
        let flags = bytes[0];
        let has_password = (flags & 0x01) != 0;
        let v4_count = ((flags >> 1) & 0x03) as usize;
        let has_v6 = (flags & 0x08) != 0;

        let mut offset = 1;
        let mut pub_key = [0u8; 32];
        pub_key.copy_from_slice(&bytes[offset..offset + 32]);
        offset += 32;

        let mut endpoints = Vec::new();
        for _ in 0..v4_count {
            if offset + 6 > bytes.len() {
                return Err("Malformed Discord join endpoints.".into());
            }
            let ip = Ipv4Addr::new(
                bytes[offset],
                bytes[offset + 1],
                bytes[offset + 2],
                bytes[offset + 3],
            );
            let port = u16::from_be_bytes([bytes[offset + 4], bytes[offset + 5]]);
            endpoints.push(SocketAddr::new(IpAddr::V4(ip), port));
            offset += 6;
        }
        if has_v6 {
            if offset + 18 > bytes.len() {
                return Err("Malformed Discord join IPv6 endpoint.".into());
            }
            let mut octets = [0u8; 16];
            octets.copy_from_slice(&bytes[offset..offset + 16]);
            let port = u16::from_be_bytes([bytes[offset + 16], bytes[offset + 17]]);
            endpoints.push(SocketAddr::new(IpAddr::V6(Ipv6Addr::from(octets)), port));
            offset += 18;
        }
        if offset >= bytes.len() {
            return Err("Missing lobby ID in join secret.".into());
        }
        let lobby_len = bytes[offset] as usize;
        offset += 1;
        if offset + lobby_len > bytes.len() || lobby_len == 0 {
            return Err("Invalid lobby ID in join secret.".into());
        }
        let lobby_id = String::from_utf8(bytes[offset..offset + lobby_len].to_vec())
            .map_err(|_| "Invalid UTF-8 lobby ID.".to_owned())?;

        let hash = Sha256::digest(pub_key);
        let host_peer_id = PeerId(format!("pb_{}", hex::encode(&hash[..12])));

        return Ok(InviteTicket {
            lobby_id,
            lobby_name: String::new(),
            endpoints,
            host_peer_id,
            host_ed25519_pub: pub_key,
            has_password,
            game: None,
        });
    }

    InviteTicket::decode(token).map_err(|e| e.to_string())
}

pub fn emit_discord_join_if_valid(app: &AppHandle, raw_secret: &str) {
    let token = extract_invite_token(raw_secret);
    let Ok(ticket) = decode_invite_code(token) else {
        return;
    };
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
    let _ = app.emit(
        "discord-join",
        DiscordJoinEvent {
            invite_code: token.to_owned(),
            lobby_id: ticket.lobby_id,
            lobby_name: ticket.lobby_name,
            has_password: ticket.has_password,
        },
    );
}

#[cfg(windows)]
fn register_discord_protocol(app_id: &str) {
    if app_id.is_empty() || !app_id.bytes().all(|b| b.is_ascii_digit()) {
        return;
    }
    let Ok(exe) = std::env::current_exe() else {
        return;
    };
    let command = format!("\"{}\" \"%1\"", exe.display());
    let base_key = format!("Software\\Classes\\discord-{app_id}");
    let cmd_key = format!("{base_key}\\shell\\open\\command");

    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegCreateKeyExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER, KEY_WRITE,
        REG_OPTION_NON_VOLATILE, REG_SZ,
    };

    fn to_wide(s: &str) -> Vec<u16> {
        OsStr::new(s).encode_wide().chain(Some(0)).collect()
    }

    fn set_default(subkey: &str, value_name: Option<&str>, val: &str) {
        let mut hkey: HKEY = std::ptr::null_mut();
        let key_w = to_wide(subkey);
        let status = unsafe {
            RegCreateKeyExW(
                HKEY_CURRENT_USER,
                key_w.as_ptr(),
                0,
                std::ptr::null_mut(),
                REG_OPTION_NON_VOLATILE,
                KEY_WRITE,
                std::ptr::null(),
                &mut hkey,
                std::ptr::null_mut(),
            )
        };
        if status == 0 && !hkey.is_null() {
            let val_w = to_wide(val);
            let name_w = value_name.map(to_wide);
            unsafe {
                RegSetValueExW(
                    hkey,
                    name_w.as_ref().map_or(std::ptr::null(), |v| v.as_ptr()),
                    0,
                    REG_SZ,
                    val_w.as_ptr() as *const u8,
                    (val_w.len() * 2) as u32,
                );
                RegCloseKey(hkey);
            }
        }
    }

    set_default(&base_key, None, &format!("URL:discord-{app_id} Protocol"));
    set_default(&base_key, Some("URL Protocol"), "");
    set_default(&cmd_key, None, &command);
}

#[cfg(windows)]
struct DiscordPipe {
    file: std::fs::File,
}

#[cfg(windows)]
impl DiscordPipe {
    fn connect() -> Option<Self> {
        for idx in 0..10 {
            let path = format!(r"\\.\pipe\discord-ipc-{idx}");
            if let Ok(file) = std::fs::OpenOptions::new().read(true).write(true).open(&path) {
                return Some(Self { file });
            }
        }
        None
    }

    fn write_frame(&mut self, opcode: u32, payload: &Value) -> std::io::Result<()> {
        let json_bytes = serde_json::to_vec(payload)?;
        let mut buf = Vec::with_capacity(8 + json_bytes.len());
        buf.extend_from_slice(&opcode.to_le_bytes());
        buf.extend_from_slice(&(json_bytes.len() as u32).to_le_bytes());
        buf.extend_from_slice(&json_bytes);
        self.file.write_all(&buf)?;
        self.file.flush()?;
        Ok(())
    }

    fn read_frame(&mut self) -> Result<(u32, Value), String> {
        let mut header = [0u8; 8];
        self.file
            .read_exact(&mut header)
            .map_err(|e| format!("Failed reading Discord IPC header: {e}"))?;
        let opcode = u32::from_le_bytes([header[0], header[1], header[2], header[3]]);
        let len = u32::from_le_bytes([header[4], header[5], header[6], header[7]]) as usize;
        if len > 1024 * 1024 {
            return Err("Discord IPC frame exceeded size limit.".into());
        }
        let mut body = vec![0u8; len];
        self.file
            .read_exact(&mut body)
            .map_err(|e| format!("Failed reading Discord IPC payload: {e}"))?;
        let value = serde_json::from_slice::<Value>(&body).unwrap_or(Value::Null);
        Ok((opcode, value))
    }

    fn send_and_ack(&mut self, payload: &Value) -> Result<(), String> {
        self.write_frame(1, payload)
            .map_err(|e| format!("Failed sending Discord IPC frame: {e}"))?;
        let (op, val) = self.read_frame()?;
        if op == 2 {
            return Err("Discord closed IPC connection.".into());
        }
        if val.get("evt").and_then(|v| v.as_str()) == Some("ERROR") {
            let msg = val
                .get("data")
                .and_then(|d| d.get("message"))
                .and_then(|m| m.as_str())
                .unwrap_or("Discord rejected request");
            return Err(msg.to_owned());
        }
        Ok(())
    }

    fn try_read_frame(&mut self) -> std::io::Result<Option<(u32, Value)>> {
        use std::os::windows::io::AsRawHandle;
        use windows_sys::Win32::System::Pipes::PeekNamedPipe;

        let mut avail: u32 = 0;
        let ok = unsafe {
            PeekNamedPipe(
                self.file.as_raw_handle(),
                std::ptr::null_mut(),
                0,
                std::ptr::null_mut(),
                &mut avail,
                std::ptr::null_mut(),
            )
        };
        if ok == 0 {
            return Err(std::io::Error::last_os_error());
        }
        if avail < 8 {
            return Ok(None);
        }

        let mut header = [0u8; 8];
        self.file.read_exact(&mut header)?;
        let opcode = u32::from_le_bytes([header[0], header[1], header[2], header[3]]);
        let len = u32::from_le_bytes([header[4], header[5], header[6], header[7]]) as usize;
        if len > 1024 * 1024 {
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                "IPC frame too large",
            ));
        }
        let mut body = vec![0u8; len];
        self.file.read_exact(&mut body)?;
        let value = serde_json::from_slice::<Value>(&body).unwrap_or(Value::Null);
        Ok(Some((opcode, value)))
    }
}

fn format_rpc_text(template: &str, room: Option<&DiscordRoomPresence>, fallback: &str) -> String {
    let base = if template.trim().is_empty() {
        fallback
    } else {
        template.trim()
    };
    let expanded = if let Some(r) = room {
        base.replace("{room}", &r.room_name)
    } else {
        base.replace("{room}", "PeerBus")
    };
    let mut s: String = expanded.chars().take(128).collect();
    if s.chars().count() < 2 {
        s.push_str("  ");
    }
    s
}

#[cfg(windows)]
fn build_set_activity_payload(state: &DiscordPresenceState) -> Value {
    let pid = std::process::id();
    let room = state.room.as_ref();

    let details = format_rpc_text(&state.title, room, "Hosting in PeerBus");
    let state_text = format_rpc_text(&state.description, room, "Private virtual LAN");

    let mut activity = json!({
        "details": details,
        "state": state_text,
    });

    let img = state.image.trim();
    if !img.is_empty() && img.len() <= 313 {
        activity["assets"] = json!({
            "large_image": img,
            "large_text": "PeerBus",
        });
    }

    if let Some(r) = room {
        if state.join_button {
            if let Some(secret) = r.join_secret.as_deref() {
                if secret.len() <= 128 {
                    let count = r.player_count.max(1) as u32;
                    let max_p = r.max_players.max(r.player_count).max(1) as u32;
                    activity["party"] = json!({
                        "id": r.lobby_id,
                        "size": [count, max_p],
                    });
                    activity["secrets"] = json!({
                        "join": secret,
                    });
                }
            }
        }
    }

    json!({
        "cmd": "SET_ACTIVITY",
        "args": {
            "pid": pid,
            "activity": activity,
        },
        "nonce": next_nonce(),
    })
}

pub fn spawn_discord_rpc_worker(
    app: AppHandle,
    rx: watch::Receiver<DiscordPresenceState>,
    status: Arc<StdMutex<DiscordRpcStatus>>,
) {
    let cli_args: Vec<String> = std::env::args().skip(1).collect();
    if !cli_args.is_empty() {
        let app_clone = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(900));
            for arg in cli_args {
                if arg.contains("pbj1:") || arg.contains("pb1:") {
                    emit_discord_join_if_valid(&app_clone, &arg);
                    break;
                }
            }
        });
    }

    #[cfg(windows)]
    std::thread::spawn(move || {
        let set_status = |connected: bool, message: String| {
            if let Ok(mut g) = status.lock() {
                g.connected = connected;
                g.message = message;
            }
        };

        let mut pipe: Option<DiscordPipe> = None;
        let mut connected_app_id = String::new();
        let mut last_sent: Option<DiscordPresenceState> = None;
        let mut last_connect_attempt = Instant::now() - Duration::from_secs(10);
        let mut registered_app_id = String::new();

        loop {
            let current = rx.borrow().clone();
            if !current.enabled {
                if let Some(mut p) = pipe.take() {
                    let clear = json!({
                        "cmd": "SET_ACTIVITY",
                        "args": { "pid": std::process::id(), "activity": Value::Null },
                        "nonce": next_nonce(),
                    });
                    let _ = p.send_and_ack(&clear);
                    let _ = p.write_frame(2, &json!({}));
                }
                last_sent = None;
                connected_app_id.clear();
                set_status(false, "Discord RPC is disabled.".into());
                std::thread::sleep(Duration::from_millis(350));
                continue;
            }

            let Some(app_id) = resolve_client_id(&current.app_id) else {
                pipe = None;
                last_sent = None;
                connected_app_id.clear();
                let msg = if current.app_id.trim().is_empty() {
                    "Set your PeerBus Discord App ID in Settings.".into()
                } else {
                    "Invalid Discord Application ID.".into()
                };
                set_status(false, msg);
                std::thread::sleep(Duration::from_millis(350));
                continue;
            };

            if registered_app_id != app_id {
                register_discord_protocol(&app_id);
                registered_app_id = app_id.clone();
            }

            if connected_app_id != app_id {
                if let Some(mut old) = pipe.take() {
                    let _ = old.write_frame(2, &json!({}));
                }
                last_sent = None;
            }

            if pipe.is_none() && last_connect_attempt.elapsed() >= Duration::from_secs(2) {
                last_connect_attempt = Instant::now();
                match DiscordPipe::connect() {
                    Some(mut new_pipe) => {
                        let hs = json!({ "v": 1, "client_id": app_id });
                        if let Err(err) = new_pipe.write_frame(0, &hs) {
                            set_status(false, format!("Discord handshake write failed: {err}"));
                        } else {
                            match new_pipe.read_frame() {
                                Ok((op, val))
                                    if op != 2
                                        && val.get("evt").and_then(|v| v.as_str()) != Some("ERROR") =>
                                {
                                    let sub = json!({
                                        "cmd": "SUBSCRIBE",
                                        "evt": "ACTIVITY_JOIN",
                                        "nonce": next_nonce(),
                                    });
                                    let _ = new_pipe.send_and_ack(&sub);
                                    connected_app_id = app_id.clone();
                                    pipe = Some(new_pipe);
                                    last_sent = None;
                                    set_status(true, "Connected to Discord.".into());
                                }
                                Ok((_, val)) => {
                                    let msg = val
                                        .get("data")
                                        .and_then(|d| d.get("message"))
                                        .and_then(|m| m.as_str())
                                        .unwrap_or("Discord rejected handshake.");
                                    set_status(false, msg.to_owned());
                                }
                                Err(err) => {
                                    set_status(false, err);
                                }
                            }
                        }
                    }
                    None => {
                        set_status(false, "Discord desktop client not detected.".into());
                    }
                }
            }

            if let Some(ref mut p) = pipe {
                let mut broken = false;
                loop {
                    match p.try_read_frame() {
                        Ok(Some((op, val))) => {
                            if op == 2 {
                                broken = true;
                                break;
                            }
                            if val.get("evt").and_then(|v| v.as_str()) == Some("ACTIVITY_JOIN") {
                                if let Some(secret) = val
                                    .get("data")
                                    .and_then(|d| d.get("secret"))
                                    .and_then(|s| s.as_str())
                                {
                                    emit_discord_join_if_valid(&app, secret);
                                }
                            }
                        }
                        Ok(None) => break,
                        Err(_) => {
                            broken = true;
                            break;
                        }
                    }
                }

                if !broken && last_sent.as_ref() != Some(&current) {
                    let payload = build_set_activity_payload(&current);
                    match p.send_and_ack(&payload) {
                        Ok(()) => {
                            last_sent = Some(current);
                            set_status(true, "Connected to Discord.".into());
                        }
                        Err(err) => {
                            set_status(false, format!("Discord rejected update: {err}"));
                            last_sent = Some(current);
                            if err.contains("closed") || err.contains("Failed reading") {
                                broken = true;
                            }
                        }
                    }
                }

                if broken {
                    pipe = None;
                    connected_app_id.clear();
                    last_sent = None;
                    set_status(false, "Reconnecting to Discord...".into());
                }
            }

            std::thread::sleep(Duration::from_millis(250));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn discord_secret_roundtrip_under_128_chars() {
        let pub_key = [7u8; 32];
        let hash = Sha256::digest(pub_key);
        let peer_id = PeerId(format!("pb_{}", hex::encode(&hash[..12])));
        let ticket = InviteTicket {
            lobby_id: "pb-1234abcd".into(),
            lobby_name: "My Very Long Squad Room Name".into(),
            endpoints: vec![
                "192.168.1.42:51820".parse().unwrap(),
                "203.0.113.10:51820".parse().unwrap(),
            ],
            host_peer_id: peer_id.clone(),
            host_ed25519_pub: pub_key,
            has_password: true,
            game: None,
        };

        let secret = encode_discord_join_secret(&ticket).expect("secret");
        assert!(secret.starts_with("pbj1:"));
        assert!(secret.len() <= 128, "len={} > 128", secret.len());

        let decoded = decode_invite_code(&format!("discord-123://join?secret={secret}&ts=1"))
            .expect("decoded");
        assert_eq!(decoded.lobby_id, ticket.lobby_id);
        assert_eq!(decoded.host_peer_id, peer_id);
        assert_eq!(decoded.host_ed25519_pub, pub_key);
        assert_eq!(decoded.endpoints, ticket.endpoints);
        assert!(decoded.has_password);
    }

    #[test]
    fn discord_client_id_validation_and_payload() {
        assert_eq!(resolve_client_id(""), None);
        assert_eq!(resolve_client_id("   "), None);
        assert_eq!(resolve_client_id("  12345  ").as_deref(), Some("12345"));
        assert_eq!(resolve_client_id("invalid_abc"), None);

        let payload = build_set_activity_payload(&DiscordPresenceState {
            enabled: true,
            join_button: true,
            app_id: String::new(),
            title: "Hosting {room}".into(),
            description: "Virtual LAN".into(),
            image: "https://example.com/icon.png".into(),
            room: Some(DiscordRoomPresence {
                lobby_id: "pb-1".into(),
                room_name: "Squad".into(),
                player_count: 2,
                max_players: 8,
                join_secret: Some("pbj1:test".into()),
            }),
        });
        let act = &payload["args"]["activity"];
        assert_eq!(act["details"], "Hosting Squad");
        assert_eq!(act["state"], "Virtual LAN");
        assert_eq!(act["party"]["size"][0], 2);
        assert_eq!(act["party"]["size"][1], 8);
        assert_eq!(act["secrets"]["join"], "pbj1:test");
        assert_eq!(act["assets"]["large_image"], "https://example.com/icon.png");
    }
}
