use crate::discord_rpc::decode_invite_code;
use crate::state::{
    app_data_dir, is_elevated, ActiveSession, AppSettings, AppStateSnapshot, GuestRuntime,
    HostRuntime, NicMode, PeerBusState, RecentRoom,
};
use peerbus_node::{loopback_nic, GuestConfig, GuestNode, HostConfig, HostHub};
#[cfg(windows)]
use peerbus_node::{locate_wintun_dll, WintunNic, WintunNicConfig};
use peerbus_proto::{
    identity::{sanitize_display_name, PeerId, PeerIdentity},
    lobby::LobbyVisibility,
};
use std::io::Read;
use std::net::{Ipv4Addr, SocketAddr};
use std::path::Path;
use tauri::{Manager, State};

#[tauri::command]
pub async fn get_app_state(state: State<'_, PeerBusState>) -> Result<AppStateSnapshot, String> {
    let guard = state.0.lock().await;
    Ok(guard.snapshot().await)
}

#[tauri::command]
pub async fn update_display_name(
    name: String,
    state: State<'_, PeerBusState>,
) -> Result<AppStateSnapshot, String> {
    let mut guard = state.0.lock().await;
    guard.identity.display_name = sanitize_display_name(name);
    guard.save_config();
    Ok(guard.snapshot().await)
}

#[tauri::command]
pub async fn regenerate_identity(state: State<'_, PeerBusState>) -> Result<AppStateSnapshot, String> {
    let mut guard = state.0.lock().await;
    guard.stop_all().await;
    let name = guard.identity.display_name.clone();
    guard.identity = PeerIdentity::generate(name);
    guard.save_config();
    Ok(guard.snapshot().await)
}

#[tauri::command]
pub async fn update_settings(
    mut settings: AppSettings,
    app: tauri::AppHandle,
    state: State<'_, PeerBusState>,
) -> Result<AppStateSnapshot, String> {
    settings.wintun_dll_path = settings
        .wintun_dll_path
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty());
    let clean_adapter = settings.adapter_name.trim();
    settings.adapter_name = if clean_adapter.is_empty() {
        "PeerBus".into()
    } else {
        clean_adapter.chars().take(32).collect()
    };
    settings.interface_metric = settings.interface_metric.clamp(1, 999);
    settings.default_max_players = settings.default_max_players.clamp(2, 64);
    settings.backdrop_style = match settings.backdrop_style.as_str() {
        "mica" => "mica".into(),
        "blur" => "blur".into(),
        _ => "acrylic".into(),
    };
    settings.backdrop_migrated = true;
    settings.toast_duration_ms = settings.toast_duration_ms.clamp(1500, 15000);
    settings.discord_app_id = settings.discord_app_id.trim().chars().take(32).collect();
    settings.discord_title = settings.discord_title.trim().chars().take(128).collect();
    settings.discord_description = settings
        .discord_description
        .trim()
        .chars()
        .take(128)
        .collect();
    settings.discord_image = settings.discord_image.trim().chars().take(313).collect();

    #[cfg(target_os = "windows")]
    if let Some(window) = app.get_webview_window("main") {
        crate::apply_native_frosted_backdrop(&window, &settings.backdrop_style);
    }

    let mut guard = state.0.lock().await;
    guard.settings = settings;
    guard.save_config();
    Ok(guard.snapshot().await)
}

#[tauri::command]
pub async fn pick_wintun_dll(state: State<'_, PeerBusState>) -> Result<AppStateSnapshot, String> {
    let picked = tokio::task::spawn_blocking(|| {
        rfd::FileDialog::new()
            .set_title("Locate wintun.dll")
            .add_filter("Dynamic Link Library", &["dll"])
            .pick_file()
    })
    .await
    .map_err(|e| e.to_string())?;

    let mut guard = state.0.lock().await;
    if let Some(path) = picked {
        guard.settings.wintun_dll_path = Some(path.to_string_lossy().to_string());
        guard.save_config();
    }
    Ok(guard.snapshot().await)
}

#[tauri::command]
pub async fn download_wintun_driver(
    state: State<'_, PeerBusState>,
) -> Result<AppStateSnapshot, String> {
    let dest_dir = app_data_dir();
    std::fs::create_dir_all(&dest_dir).map_err(|e| e.to_string())?;
    let dest_dll = dest_dir.join("wintun.dll");

    let arch_folder = if cfg!(target_arch = "aarch64") {
        "wintun/bin/arm64/wintun.dll"
    } else if cfg!(target_arch = "x86") {
        "wintun/bin/x86/wintun.dll"
    } else {
        "wintun/bin/amd64/wintun.dll"
    };

    let bytes = reqwest::get("https://www.wintun.net/builds/wintun-0.14.1.zip")
        .await
        .map_err(|e| format!("Failed to download Wintun: {e}"))?
        .error_for_status()
        .map_err(|e| format!("Wintun download returned error: {e}"))?
        .bytes()
        .await
        .map_err(|e| format!("Failed reading Wintun archive: {e}"))?;

    let dll_bytes = tokio::task::spawn_blocking(move || -> Result<Vec<u8>, String> {
        let cursor = std::io::Cursor::new(bytes);
        let mut archive =
            zip::ZipArchive::new(cursor).map_err(|e| format!("Invalid Wintun zip: {e}"))?;
        let mut entry = archive
            .by_name(arch_folder)
            .map_err(|_| format!("Missing {arch_folder} inside archive"))?;
        let mut out = Vec::with_capacity(entry.size() as usize);
        entry
            .read_to_end(&mut out)
            .map_err(|e| format!("Failed extracting wintun.dll: {e}"))?;
        Ok(out)
    })
    .await
    .map_err(|e| e.to_string())??;

    std::fs::write(&dest_dll, dll_bytes).map_err(|e| format!("Failed saving wintun.dll: {e}"))?;

    let mut guard = state.0.lock().await;
    guard.settings.wintun_dll_path = Some(dest_dll.to_string_lossy().to_string());
    guard.save_config();
    Ok(guard.snapshot().await)
}

#[tauri::command]
pub async fn relaunch_as_admin(state: State<'_, PeerBusState>) -> Result<(), String> {
    state.0.lock().await.stop_all().await;
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::UI::Shell::ShellExecuteW;
        use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let verb: Vec<u16> = "runas\0".encode_utf16().collect();
        let file: Vec<u16> = exe.as_os_str().encode_wide().chain(Some(0)).collect();
        let res = unsafe {
            ShellExecuteW(
                std::ptr::null_mut(),
                verb.as_ptr(),
                file.as_ptr(),
                std::ptr::null(),
                std::ptr::null(),
                SW_SHOWNORMAL,
            )
        };
        if (res as isize) <= 32 {
            return Err("Elevation was cancelled or failed.".into());
        }
        std::process::exit(0);
    }
    #[cfg(not(windows))]
    Ok(())
}

fn has_duplicate_hosted_name(
    recent_rooms: &[RecentRoom],
    sessions: &[ActiveSession],
    clean_name: &str,
    excluding_lobby_id: Option<&str>,
) -> bool {
    let dup_recent = recent_rooms.iter().any(|r| {
        r.role == "host"
            && excluding_lobby_id != Some(r.lobby_id.as_str())
            && r.name.eq_ignore_ascii_case(clean_name)
    });
    if dup_recent {
        return true;
    }
    sessions.iter().any(|s| match s {
        ActiveSession::Host(rt) => {
            excluding_lobby_id != Some(rt.lobby_id.as_str())
                && rt.room_name.eq_ignore_ascii_case(clean_name)
        }
        ActiveSession::Guest(_) => false,
    })
}

#[tauri::command]
pub async fn host_lobby(
    name: String,
    password: Option<String>,
    max_players: u16,
    whitelist_only: bool,
    lobby_id: Option<String>,
    state: State<'_, PeerBusState>,
) -> Result<AppStateSnapshot, String> {
    let mut guard = state.0.lock().await;

    let clean_name: String = {
        let t = name.trim();
        if t.is_empty() {
            format!("{}'s Room", guard.identity.display_name)
        } else {
            t.chars().take(48).collect()
        }
    };

    let provided_id = lobby_id
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty());

    if let Some(ref id) = provided_id {
        if guard
            .sessions
            .iter()
            .any(|s| crate::state::InnerState::session_lobby_id(s) == id)
        {
            return Err(format!("Room \"{clean_name}\" is already live."));
        }
    }

    if has_duplicate_hosted_name(
        &guard.recent_rooms,
        &guard.sessions,
        &clean_name,
        provided_id.as_deref(),
    ) {
        return Err(format!("A room named \"{clean_name}\" is already saved."));
    }

    let subnet_octet = guard.next_subnet_octet();
    let adapter_name = guard.next_adapter_name();
    let bind_port = guard.next_bind_port();

    let custom_dll = guard
        .settings
        .wintun_dll_path
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(Path::new);

    let (tun, wintun_nic, fallback_nic, nic_mode, nic_note) = open_nic(
        &adapter_name,
        Ipv4Addr::new(100, subnet_octet, 0, 1),
        custom_dll,
        &guard.settings,
    );

    let bind_addr: SocketAddr = format!("0.0.0.0:{bind_port}")
        .parse()
        .map_err(|e| format!("Invalid bind port: {e}"))?;

    let resolved_lobby_id = provided_id.unwrap_or_else(|| format!("pb-{}", uuid_short()));

    let cfg = HostConfig {
        lobby_id: resolved_lobby_id.clone(),
        name: clean_name.clone(),
        game: None,
        tags: Vec::new(),
        visibility: LobbyVisibility::Private,
        password: password.filter(|p| !p.trim().is_empty()),
        max_players: max_players.clamp(2, 64),
        bind_addr,
        subnet_prefix: [100, subnet_octet],
        enable_stun: guard.settings.stun_enabled,
        enable_upnp: guard.settings.upnp_enabled,
    };

    let identity = guard.identity.clone();
    let handle = match HostHub::start(identity, cfg, tun).await {
        Ok(h) => h,
        Err(err) => {
            #[cfg(windows)]
            if let Some(nic) = wintun_nic {
                nic.shutdown().await;
            }
            return Err(err.to_string());
        }
    };

    if whitelist_only {
        let _ = handle.set_whitelist_only(true).await;
    }

    let actual_port = handle.local_addr().port();
    let info = handle.lobby_info().await.ok();
    let invite_ticket = handle.invite_ticket().await.ok();
    if let Some(info) = info {
        guard.upsert_recent(
            RecentRoom {
                lobby_id: info.lobby_id,
                name: clean_name.clone(),
                role: "host".into(),
                invite_ticket,
                last_used_at: 0,
                saved: false,
                max_players: Some(max_players.clamp(2, 64)),
                whitelist_only: Some(whitelist_only),
            },
            true,
        );
    }

    guard.sessions.push(ActiveSession::Host(HostRuntime {
        lobby_id: resolved_lobby_id,
        room_name: clean_name,
        subnet_octet,
        adapter_name,
        bind_port: actual_port,
        handle,
        #[cfg(windows)]
        nic: wintun_nic,
        _fallback_nic: fallback_nic,
        nic_mode,
        nic_note,
    }));

    Ok(guard.snapshot().await)
}

#[tauri::command]
pub async fn join_lobby(
    invite_code: String,
    password: Option<String>,
    state: State<'_, PeerBusState>,
) -> Result<AppStateSnapshot, String> {
    let ticket = decode_invite_code(&invite_code)?;
    let stored_invite = ticket.encode().ok().unwrap_or_else(|| invite_code.trim().to_owned());
    let mut guard = state.0.lock().await;

    if guard
        .sessions
        .iter()
        .any(|s| crate::state::InnerState::session_lobby_id(s) == ticket.lobby_id)
    {
        return Err("Already connected to this room.".into());
    }

    let subnet_octet = guard.next_subnet_octet();
    let adapter_name = guard.next_adapter_name();

    let custom_dll = guard
        .settings
        .wintun_dll_path
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(Path::new);

    #[allow(unused_mut)]
    let (tun, mut wintun_nic, fallback_nic, nic_mode, nic_note) = open_nic(
        &adapter_name,
        Ipv4Addr::new(100, subnet_octet, 0, 254),
        custom_dll,
        &guard.settings,
    );

    let cfg = GuestConfig::from_invite(
        ticket.clone(),
        password.filter(|p| !p.trim().is_empty()),
    );
    let identity = guard.identity.clone();
    let handle = match GuestNode::connect(identity, cfg, tun).await {
        Ok(h) => h,
        Err(err) => {
            #[cfg(windows)]
            if let Some(nic) = wintun_nic {
                nic.shutdown().await;
            }
            return Err(err.to_string());
        }
    };

    #[cfg(windows)]
    if let Some(ref mut nic) = wintun_nic {
        let _ = nic.set_virtual_ip(handle.assigned_ip(), handle.subnet_mask());
    }

    let room_name = if ticket.lobby_name.trim().is_empty() {
        ticket.lobby_id.clone()
    } else {
        ticket.lobby_name.clone()
    };

    guard.upsert_recent(
        RecentRoom {
            lobby_id: ticket.lobby_id.clone(),
            name: room_name.clone(),
            role: "guest".into(),
            invite_ticket: Some(stored_invite),
            last_used_at: 0,
            saved: false,
            max_players: None,
            whitelist_only: None,
        },
        true,
    );

    guard.sessions.push(ActiveSession::Guest(GuestRuntime {
        lobby_id: ticket.lobby_id.clone(),
        adapter_name,
        handle,
        #[cfg(windows)]
        nic: wintun_nic,
        _fallback_nic: fallback_nic,
        nic_mode,
        nic_note,
        room_name,
        invite_ticket: Some(ticket),
    }));

    Ok(guard.snapshot().await)
}

#[tauri::command]
pub async fn leave_network(
    lobby_id: Option<String>,
    state: State<'_, PeerBusState>,
) -> Result<AppStateSnapshot, String> {
    let mut guard = state.0.lock().await;
    match lobby_id.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(id) => {
            guard.stop_session(id).await;
        }
        None => {
            guard.stop_all().await;
        }
    }
    Ok(guard.snapshot().await)
}

#[tauri::command]
pub async fn host_set_password(
    lobby_id: Option<String>,
    password: Option<String>,
    state: State<'_, PeerBusState>,
) -> Result<AppStateSnapshot, String> {
    let guard = state.0.lock().await;
    let rt = guard.find_host(lobby_id.as_deref())?;
    rt.handle
        .set_password(password)
        .await
        .map_err(|e| e.to_string())?;
    Ok(guard.snapshot().await)
}

#[tauri::command]
pub async fn host_set_locked(
    lobby_id: Option<String>,
    locked: bool,
    state: State<'_, PeerBusState>,
) -> Result<AppStateSnapshot, String> {
    let guard = state.0.lock().await;
    let rt = guard.find_host(lobby_id.as_deref())?;
    rt.handle.set_locked(locked).await.map_err(|e| e.to_string())?;
    Ok(guard.snapshot().await)
}

#[tauri::command]
pub async fn host_set_whitelist_only(
    lobby_id: Option<String>,
    enabled: bool,
    state: State<'_, PeerBusState>,
) -> Result<AppStateSnapshot, String> {
    let guard = state.0.lock().await;
    let rt = guard.find_host(lobby_id.as_deref())?;
    rt.handle
        .set_whitelist_only(enabled)
        .await
        .map_err(|e| e.to_string())?;
    Ok(guard.snapshot().await)
}

#[tauri::command]
pub async fn host_add_whitelist(
    lobby_id: Option<String>,
    peer_id: String,
    state: State<'_, PeerBusState>,
) -> Result<AppStateSnapshot, String> {
    let pid = PeerId(peer_id.trim().to_owned());
    if !pid.is_valid_format() {
        return Err("Invalid Peer ID (expected pb_...).".into());
    }
    let guard = state.0.lock().await;
    let rt = guard.find_host(lobby_id.as_deref())?;
    rt.handle
        .add_whitelist(pid)
        .await
        .map_err(|e| e.to_string())?;
    Ok(guard.snapshot().await)
}

#[tauri::command]
pub async fn host_remove_whitelist(
    lobby_id: Option<String>,
    peer_id: String,
    state: State<'_, PeerBusState>,
) -> Result<AppStateSnapshot, String> {
    let guard = state.0.lock().await;
    let rt = guard.find_host(lobby_id.as_deref())?;
    rt.handle
        .remove_whitelist(PeerId(peer_id))
        .await
        .map_err(|e| e.to_string())?;
    Ok(guard.snapshot().await)
}

#[tauri::command]
pub async fn host_kick_peer(
    lobby_id: Option<String>,
    peer_id: String,
    reason: Option<String>,
    state: State<'_, PeerBusState>,
) -> Result<AppStateSnapshot, String> {
    let guard = state.0.lock().await;
    let rt = guard.find_host(lobby_id.as_deref())?;
    rt.handle
        .kick_peer(PeerId(peer_id), reason.unwrap_or_else(|| "Kicked by host".into()))
        .await
        .map_err(|e| e.to_string())?;
    Ok(guard.snapshot().await)
}

#[tauri::command]
pub async fn host_block_peer(
    lobby_id: Option<String>,
    peer_id: String,
    reason: Option<String>,
    state: State<'_, PeerBusState>,
) -> Result<AppStateSnapshot, String> {
    let guard = state.0.lock().await;
    let rt = guard.find_host(lobby_id.as_deref())?;
    rt.handle
        .block_peer(
            PeerId(peer_id),
            reason.unwrap_or_else(|| "Blocked by host".into()),
        )
        .await
        .map_err(|e| e.to_string())?;
    Ok(guard.snapshot().await)
}

#[tauri::command]
pub async fn host_unblock_peer(
    lobby_id: Option<String>,
    peer_id: String,
    state: State<'_, PeerBusState>,
) -> Result<AppStateSnapshot, String> {
    let guard = state.0.lock().await;
    let rt = guard.find_host(lobby_id.as_deref())?;
    rt.handle
        .unblock_peer(PeerId(peer_id))
        .await
        .map_err(|e| e.to_string())?;
    Ok(guard.snapshot().await)
}

#[tauri::command]
pub async fn save_hosted_room(
    lobby_id: Option<String>,
    name: String,
    max_players: u16,
    whitelist_only: bool,
    state: State<'_, PeerBusState>,
) -> Result<AppStateSnapshot, String> {
    let mut guard = state.0.lock().await;
    let clean_name: String = {
        let t = name.trim();
        if t.is_empty() {
            format!("{}'s Room", guard.identity.display_name)
        } else {
            t.chars().take(48).collect()
        }
    };
    let clean_players = max_players.clamp(2, 64);

    let provided_id = lobby_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned);

    if has_duplicate_hosted_name(
        &guard.recent_rooms,
        &guard.sessions,
        &clean_name,
        provided_id.as_deref(),
    ) {
        return Err(format!("A room named \"{clean_name}\" is already saved."));
    }

    let existing_by_id = provided_id
        .as_deref()
        .and_then(|id| guard.recent_rooms.iter().find(|r| r.lobby_id == id).cloned());

    let target_id = existing_by_id
        .as_ref()
        .map(|r| r.lobby_id.clone())
        .or(provided_id)
        .unwrap_or_else(|| format!("pb-{}", uuid_short()));
    let invite_ticket = existing_by_id.and_then(|r| r.invite_ticket);

    guard.upsert_recent(
        RecentRoom {
            lobby_id: target_id,
            name: clean_name,
            role: "host".into(),
            invite_ticket,
            last_used_at: 0,
            saved: true,
            max_players: Some(clean_players),
            whitelist_only: Some(whitelist_only),
        },
        false,
    );

    Ok(guard.snapshot().await)
}

#[tauri::command]
pub async fn set_room_saved(
    lobby_id: String,
    saved: bool,
    state: State<'_, PeerBusState>,
) -> Result<AppStateSnapshot, String> {
    let mut guard = state.0.lock().await;
    if let Some(room) = guard.recent_rooms.iter_mut().find(|r| r.lobby_id == lobby_id) {
        room.saved = saved;
        guard.save_config();
    } else if saved {
        let active_guest = guard.sessions.iter().find_map(|s| match s {
            ActiveSession::Guest(rt) if rt.lobby_id == lobby_id => Some((
                rt.room_name.clone(),
                rt.invite_ticket.as_ref().and_then(|t| t.encode().ok()),
            )),
            _ => None,
        });
        if let Some((room_name, invite_ticket)) = active_guest {
            guard.upsert_recent(
                RecentRoom {
                    lobby_id,
                    name: room_name,
                    role: "guest".into(),
                    invite_ticket,
                    last_used_at: 0,
                    saved: true,
                    max_players: None,
                    whitelist_only: None,
                },
                false,
            );
        }
    }
    Ok(guard.snapshot().await)
}

#[tauri::command]
pub async fn remove_recent_room(
    lobby_id: String,
    state: State<'_, PeerBusState>,
) -> Result<AppStateSnapshot, String> {
    let mut guard = state.0.lock().await;
    guard.stop_session(&lobby_id).await;
    guard.recent_rooms.retain(|r| r.lobby_id != lobby_id);
    guard.save_config();
    Ok(guard.snapshot().await)
}

#[tauri::command]
pub async fn clear_recent_rooms(state: State<'_, PeerBusState>) -> Result<AppStateSnapshot, String> {
    let mut guard = state.0.lock().await;
    guard.recent_rooms.clear();
    guard.save_config();
    Ok(guard.snapshot().await)
}

#[cfg(windows)]
fn open_nic(
    adapter_name: &str,
    initial_ip: Ipv4Addr,
    custom_dll: Option<&Path>,
    settings: &AppSettings,
) -> (
    peerbus_node::TunIO,
    Option<WintunNic>,
    Option<peerbus_node::AppNicHandle>,
    NicMode,
    Option<String>,
) {
    match locate_wintun_dll(custom_dll) {
        Ok(path) => {
            if !is_elevated() {
                let (tun, fallback) = loopback_nic(256);
                return (
                    tun,
                    None,
                    Some(fallback),
                    NicMode::Userspace,
                    Some("Run as Administrator to attach the PeerBus virtual adapter.".into()),
                );
            }
            let cfg = WintunNicConfig {
                adapter_name: adapter_name.to_owned(),
                dll_path: Some(path),
                virtual_ip: initial_ip,
                metric: settings.interface_metric.clamp(1, 999),
                allow_subnet_firewall: settings.allow_firewall_rule,
                ..Default::default()
            };
            match WintunNic::start(cfg) {
                Ok((nic, tun)) => (tun, Some(nic), None, NicMode::Wintun, None),
                Err(err) => {
                    let (tun, fallback) = loopback_nic(256);
                    (
                        tun,
                        None,
                        Some(fallback),
                        NicMode::Userspace,
                        Some(format!("Virtual adapter unavailable: {err}")),
                    )
                }
            }
        }
        Err(_) => {
            let (tun, fallback) = loopback_nic(256);
            (
                tun,
                None,
                Some(fallback),
                NicMode::Userspace,
                Some("wintun.dll missing — install it in Settings to route LAN games.".into()),
            )
        }
    }
}

#[cfg(not(windows))]
fn open_nic(
    _adapter_name: &str,
    _initial_ip: Ipv4Addr,
    _custom_dll: Option<&Path>,
    _settings: &AppSettings,
) -> (
    peerbus_node::TunIO,
    Option<peerbus_node::AppNicHandle>,
    NicMode,
    Option<String>,
) {
    let _ = is_elevated();
    let (tun, fallback) = loopback_nic(256);
    (
        tun,
        Some(fallback),
        NicMode::Userspace,
        Some("Running in userspace tunnel mode.".into()),
    )
}

fn uuid_short() -> String {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    format!("{:x}", nanos & 0xFFFF_FFFF)
}

#[cfg(test)]
mod tests {
    use super::has_duplicate_hosted_name;
    use crate::state::RecentRoom;

    #[test]
    fn duplicate_hosted_name_detects_case_insensitive_conflicts() {
        let rooms = vec![RecentRoom {
            lobby_id: "pb-1".into(),
            name: "Squad Room".into(),
            role: "host".into(),
            invite_ticket: None,
            last_used_at: 1,
            saved: true,
            max_players: Some(8),
            whitelist_only: Some(false),
        }];

        assert!(has_duplicate_hosted_name(&rooms, &[], "squad room", None));
        assert!(has_duplicate_hosted_name(
            &rooms,
            &[],
            "Squad Room",
            Some("pb-2")
        ));
        assert!(!has_duplicate_hosted_name(
            &rooms,
            &[],
            "Squad Room",
            Some("pb-1")
        ));
        assert!(!has_duplicate_hosted_name(&rooms, &[], "Other Room", None));
    }
}
