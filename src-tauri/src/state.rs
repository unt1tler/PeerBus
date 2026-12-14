use crate::discord_rpc::{
    encode_discord_join_secret, DiscordPresenceState, DiscordRoomPresence, DiscordRpcStatus,
};
use peerbus_node::{AppNicHandle, GuestHandle, HostHandle, InviteTicket};
#[cfg(windows)]
use peerbus_node::WintunNic;
use peerbus_proto::identity::{PeerIdentity, SavedIdentity};
use peerbus_proto::lobby::{BlockEntry, ConnectedPeerInfo, LobbyInfo};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    net::Ipv4Addr,
    path::{Path, PathBuf},
    sync::{Arc, Mutex as StdMutex},
    time::{SystemTime, UNIX_EPOCH},
};
use tokio::sync::{watch, Mutex};

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub stun_enabled: bool,
    pub upnp_enabled: bool,
    pub bind_port: u16,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wintun_dll_path: Option<String>,
    #[serde(default = "default_adapter_name")]
    pub adapter_name: String,
    #[serde(default = "default_metric")]
    pub interface_metric: u32,
    #[serde(default = "default_true")]
    pub allow_firewall_rule: bool,
    #[serde(default = "default_max_players")]
    pub default_max_players: u16,
    #[serde(default = "default_backdrop_style")]
    pub backdrop_style: String,
    #[serde(default)]
    pub backdrop_migrated: bool,
    #[serde(default = "default_true")]
    pub toast_enabled: bool,
    #[serde(default = "default_toast_duration")]
    pub toast_duration_ms: u32,
    #[serde(default = "default_true")]
    pub discord_rpc_enabled: bool,
    #[serde(default = "default_true")]
    pub discord_join_button: bool,
    #[serde(default)]
    pub discord_app_id: String,
    #[serde(default = "default_discord_title")]
    pub discord_title: String,
    #[serde(default = "default_discord_desc")]
    pub discord_description: String,
    #[serde(default)]
    pub discord_image: String,
}

fn default_adapter_name() -> String {
    "PeerBus".into()
}

fn default_metric() -> u32 {
    5
}

fn default_true() -> bool {
    true
}

fn default_max_players() -> u16 {
    8
}

fn default_backdrop_style() -> String {
    "acrylic".into()
}

fn default_toast_duration() -> u32 {
    3500
}

fn default_discord_title() -> String {
    "Hosting in PeerBus".into()
}

fn default_discord_desc() -> String {
    "Private virtual LAN".into()
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            stun_enabled: true,
            upnp_enabled: true,
            bind_port: 0,
            wintun_dll_path: None,
            adapter_name: default_adapter_name(),
            interface_metric: default_metric(),
            allow_firewall_rule: true,
            default_max_players: default_max_players(),
            backdrop_style: default_backdrop_style(),
            backdrop_migrated: true,
            toast_enabled: true,
            toast_duration_ms: default_toast_duration(),
            discord_rpc_enabled: true,
            discord_join_button: true,
            discord_app_id: String::new(),
            discord_title: default_discord_title(),
            discord_description: default_discord_desc(),
            discord_image: String::new(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentRoom {
    pub lobby_id: String,
    pub name: String,
    pub role: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub invite_ticket: Option<String>,
    pub last_used_at: u64,
    #[serde(default)]
    pub saved: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max_players: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub whitelist_only: Option<bool>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersistedConfig {
    pub identity: SavedIdentity,
    #[serde(default)]
    pub settings: AppSettings,
    #[serde(default)]
    pub recent_rooms: Vec<RecentRoom>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum NicMode {
    None,
    Wintun,
    Userspace,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriverStatus {
    pub wintun_found: bool,
    pub wintun_path: Option<String>,
    pub is_admin: bool,
    pub nic_mode: NicMode,
    pub nic_note: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdentityView {
    pub peer_id: String,
    pub display_name: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveNetworkView {
    pub mode: String,
    pub is_connected: bool,
    pub room_name: String,
    pub virtual_ip: Ipv4Addr,
    pub host_ip: Ipv4Addr,
    pub invite_ticket: Option<String>,
    pub endpoints: Vec<String>,
    pub lobby_info: LobbyInfo,
    pub peers: Vec<ConnectedPeerInfo>,
    pub whitelist: Vec<String>,
    pub blocklist: Vec<BlockEntry>,
    pub ping_ms: Option<u32>,
    pub disconnect_reason: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppStateSnapshot {
    pub identity: IdentityView,
    pub settings: AppSettings,
    pub driver: DriverStatus,
    pub network: Option<ActiveNetworkView>,
    pub networks: Vec<ActiveNetworkView>,
    pub recent_rooms: Vec<RecentRoom>,
    pub discord_status: DiscordRpcStatus,
}

pub struct HostRuntime {
    pub lobby_id: String,
    pub room_name: String,
    pub subnet_octet: u8,
    pub adapter_name: String,
    pub bind_port: u16,
    pub handle: HostHandle,
    #[cfg(windows)]
    pub nic: Option<WintunNic>,
    pub _fallback_nic: Option<AppNicHandle>,
    pub nic_mode: NicMode,
    pub nic_note: Option<String>,
}

pub struct GuestRuntime {
    pub lobby_id: String,
    pub adapter_name: String,
    pub handle: GuestHandle,
    #[cfg(windows)]
    pub nic: Option<WintunNic>,
    pub _fallback_nic: Option<AppNicHandle>,
    pub nic_mode: NicMode,
    pub nic_note: Option<String>,
    pub room_name: String,
    pub invite_ticket: Option<InviteTicket>,
}

pub enum ActiveSession {
    Host(HostRuntime),
    Guest(GuestRuntime),
}

pub struct InnerState {
    pub config_path: PathBuf,
    pub identity: PeerIdentity,
    pub settings: AppSettings,
    pub recent_rooms: Vec<RecentRoom>,
    pub sessions: Vec<ActiveSession>,
    pub discord_tx: watch::Sender<DiscordPresenceState>,
    pub discord_status: Arc<StdMutex<DiscordRpcStatus>>,
}

pub struct PeerBusState(pub Mutex<InnerState>);

impl PeerBusState {
    pub fn load() -> Self {
        let dir = app_data_dir();
        let _ = fs::create_dir_all(&dir);
        let config_path = dir.join("config.json");

        let persisted = fs::read_to_string(&config_path)
            .ok()
            .and_then(|s| serde_json::from_str::<PersistedConfig>(&s).ok());

        let (identity, mut settings, recent_rooms) = match persisted {
            Some(cfg) => {
                let id = PeerIdentity::from_saved(&cfg.identity)
                    .unwrap_or_else(|_| PeerIdentity::generate(default_username()));
                (id, cfg.settings, cfg.recent_rooms)
            }
            None => (
                PeerIdentity::generate(default_username()),
                AppSettings::default(),
                Vec::new(),
            ),
        };
        if !settings.backdrop_migrated {
            settings.backdrop_style = "acrylic".into();
            settings.backdrop_migrated = true;
        }

        let (discord_tx, _) = watch::channel(DiscordPresenceState::default());
        let discord_status = Arc::new(StdMutex::new(DiscordRpcStatus::default()));

        let mut inner = InnerState {
            config_path,
            identity,
            settings,
            recent_rooms,
            sessions: Vec::new(),
            discord_tx,
            discord_status,
        };
        inner.save_config();
        inner.publish_discord(None, None);
        Self(Mutex::new(inner))
    }
}

impl InnerState {
    pub fn save_config(&mut self) {
        let cfg = PersistedConfig {
            identity: self.identity.to_saved(),
            settings: self.settings.clone(),
            recent_rooms: self.recent_rooms.clone(),
        };
        if let Ok(json) = serde_json::to_string_pretty(&cfg) {
            let _ = fs::write(&self.config_path, json);
        }
    }

    pub fn upsert_recent(&mut self, mut entry: RecentRoom, preserve_saved: bool) {
        let prev = self.recent_rooms.iter().find(|r| r.lobby_id == entry.lobby_id).cloned();
        if preserve_saved {
            entry.saved = prev.as_ref().is_some_and(|r| r.saved) || entry.saved;
        }
        if entry.max_players.is_none() {
            entry.max_players = prev.as_ref().and_then(|r| r.max_players);
        }
        if entry.whitelist_only.is_none() {
            entry.whitelist_only = prev.as_ref().and_then(|r| r.whitelist_only);
        }
        entry.last_used_at = unix_now();
        self.recent_rooms.retain(|r| r.lobby_id != entry.lobby_id);
        self.recent_rooms.insert(0, entry);
        self.recent_rooms.truncate(32);
        self.save_config();
    }

    pub fn session_lobby_id(session: &ActiveSession) -> &str {
        match session {
            ActiveSession::Host(rt) => &rt.lobby_id,
            ActiveSession::Guest(rt) => &rt.lobby_id,
        }
    }

    fn session_subnet_octet(session: &ActiveSession) -> u8 {
        match session {
            ActiveSession::Host(rt) => rt.subnet_octet,
            ActiveSession::Guest(rt) => rt.handle.assigned_ip().octets()[1],
        }
    }

    fn session_adapter_name(session: &ActiveSession) -> &str {
        match session {
            ActiveSession::Host(rt) => &rt.adapter_name,
            ActiveSession::Guest(rt) => &rt.adapter_name,
        }
    }

    pub fn next_subnet_octet(&self) -> u8 {
        for oct in (88u8..=127).chain(64u8..=87) {
            if !self
                .sessions
                .iter()
                .any(|s| Self::session_subnet_octet(s) == oct)
            {
                return oct;
            }
        }
        88
    }

    pub fn next_adapter_name(&self) -> String {
        let base = if self.settings.adapter_name.trim().is_empty() {
            "PeerBus"
        } else {
            self.settings.adapter_name.trim()
        };
        if !self
            .sessions
            .iter()
            .any(|s| Self::session_adapter_name(s) == base)
        {
            return base.to_owned();
        }
        for idx in 2..=64 {
            let candidate = format!("{base} {idx}");
            if !self
                .sessions
                .iter()
                .any(|s| Self::session_adapter_name(s) == candidate)
            {
                return candidate;
            }
        }
        format!("{base} Live")
    }

    pub fn next_bind_port(&self) -> u16 {
        let port = self.settings.bind_port;
        if port == 0 {
            return 0;
        }
        let in_use = self.sessions.iter().any(|s| match s {
            ActiveSession::Host(rt) => rt.bind_port == port,
            ActiveSession::Guest(_) => false,
        });
        if in_use {
            0
        } else {
            port
        }
    }

    pub fn find_host(&self, lobby_id: Option<&str>) -> Result<&HostRuntime, String> {
        match lobby_id.map(str::trim).filter(|s| !s.is_empty()) {
            Some(id) => self
                .sessions
                .iter()
                .find_map(|s| match s {
                    ActiveSession::Host(rt) if rt.lobby_id == id => Some(rt),
                    _ => None,
                })
                .ok_or_else(|| "Hosted room is not active.".into()),
            None => self
                .sessions
                .iter()
                .find_map(|s| match s {
                    ActiveSession::Host(rt) => Some(rt),
                    _ => None,
                })
                .ok_or_else(|| "Not currently hosting a room.".into()),
        }
    }

    async fn shutdown_one(session: ActiveSession) {
        match session {
            ActiveSession::Host(rt) => {
                rt.handle.shutdown().await;
                #[cfg(windows)]
                if let Some(nic) = rt.nic {
                    nic.shutdown().await;
                }
            }
            ActiveSession::Guest(rt) => {
                rt.handle.disconnect().await;
                #[cfg(windows)]
                if let Some(nic) = rt.nic {
                    nic.shutdown().await;
                }
            }
        }
    }

    pub async fn stop_session(&mut self, lobby_id: &str) -> bool {
        let Some(pos) = self
            .sessions
            .iter()
            .position(|s| Self::session_lobby_id(s) == lobby_id)
        else {
            return false;
        };
        let removed = self.sessions.remove(pos);
        Self::shutdown_one(removed).await;
        if self.sessions.is_empty() {
            self.publish_discord(None, None);
        }
        true
    }

    pub async fn stop_all(&mut self) {
        let drained: Vec<ActiveSession> = self.sessions.drain(..).collect();
        for session in drained {
            Self::shutdown_one(session).await;
        }
        self.publish_discord(None, None);
    }

    pub fn publish_discord(&self, network: Option<&ActiveNetworkView>, join_secret: Option<String>) {
        let room = network.filter(|n| n.is_connected).map(|n| DiscordRoomPresence {
            lobby_id: n.lobby_info.lobby_id.clone(),
            room_name: n.room_name.clone(),
            player_count: n.peers.len().max(1) as u16,
            max_players: n.lobby_info.max_players,
            join_secret,
        });
        let next = DiscordPresenceState {
            enabled: self.settings.discord_rpc_enabled,
            join_button: self.settings.discord_join_button,
            app_id: self.settings.discord_app_id.clone(),
            title: self.settings.discord_title.clone(),
            description: self.settings.discord_description.clone(),
            image: self.settings.discord_image.clone(),
            room,
        };
        let _ = self.discord_tx.send(next);
    }

    pub async fn snapshot(&self) -> AppStateSnapshot {
        let custom_dll = self
            .settings
            .wintun_dll_path
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .map(Path::new);
        let located_dll = locate_wintun(custom_dll);
        let is_admin = is_elevated();

        let mut networks = Vec::with_capacity(self.sessions.len());
        let mut nic_mode = NicMode::None;
        let mut nic_note: Option<String> = None;
        let mut discord_target: Option<(ActiveNetworkView, Option<String>)> = None;

        for session in &self.sessions {
            match session {
                ActiveSession::Host(rt) => {
                    if rt.nic_mode == NicMode::Wintun {
                        nic_mode = NicMode::Wintun;
                    } else if nic_mode == NicMode::None {
                        nic_mode = rt.nic_mode;
                    }
                    if nic_note.is_none() {
                        nic_note = rt.nic_note.clone();
                    }
                    let lobby_info = rt.handle.lobby_info().await.ok();
                    let peers = rt.handle.connected_peers().await.unwrap_or_default();
                    let whitelist = rt
                        .handle
                        .whitelist()
                        .await
                        .unwrap_or_default()
                        .into_iter()
                        .map(|p| p.0)
                        .collect();
                    let blocklist = rt.handle.blocklist().await.unwrap_or_default();
                    let invite_ticket = rt.handle.invite_ticket().await.ok();
                    let discord_secret = invite_ticket
                        .as_deref()
                        .and_then(|raw| InviteTicket::decode(raw).ok())
                        .and_then(|t| encode_discord_join_secret(&t));
                    let endpoints = rt
                        .handle
                        .endpoints()
                        .into_iter()
                        .map(|a| a.to_string())
                        .collect();
                    if let Some(info) = lobby_info {
                        let view = ActiveNetworkView {
                            mode: "host".into(),
                            is_connected: true,
                            room_name: if info.name.is_empty() {
                                info.lobby_id.clone()
                            } else {
                                info.name.clone()
                            },
                            virtual_ip: rt.handle.virtual_ip(),
                            host_ip: rt.handle.virtual_ip(),
                            invite_ticket,
                            endpoints,
                            lobby_info: info,
                            peers,
                            whitelist,
                            blocklist,
                            ping_ms: Some(0),
                            disconnect_reason: None,
                        };
                        if discord_target.is_none() {
                            discord_target = Some((view.clone(), discord_secret));
                        }
                        networks.push(view);
                    }
                }
                ActiveSession::Guest(rt) => {
                    if rt.nic_mode == NicMode::Wintun {
                        nic_mode = NicMode::Wintun;
                    } else if nic_mode == NicMode::None {
                        nic_mode = rt.nic_mode;
                    }
                    if nic_note.is_none() {
                        nic_note = rt.nic_note.clone();
                    }
                    let info = rt.handle.lobby_info();
                    let room_name = if !info.name.is_empty() {
                        info.name.clone()
                    } else if !rt.room_name.is_empty() {
                        rt.room_name.clone()
                    } else {
                        info.lobby_id.clone()
                    };
                    let discord_secret = rt.invite_ticket.as_ref().and_then(|t| {
                        let mut live_ticket = t.clone();
                        live_ticket.has_password = info.has_password;
                        encode_discord_join_secret(&live_ticket)
                    });
                    let view = ActiveNetworkView {
                        mode: "guest".into(),
                        is_connected: rt.handle.is_connected(),
                        room_name,
                        virtual_ip: rt.handle.assigned_ip(),
                        host_ip: rt.handle.host_ip(),
                        invite_ticket: None,
                        endpoints: Vec::new(),
                        lobby_info: info,
                        peers: rt.handle.peers(),
                        whitelist: Vec::new(),
                        blocklist: Vec::new(),
                        ping_ms: rt.handle.ping_ms(),
                        disconnect_reason: rt.handle.disconnect_reason(),
                    };
                    if view.is_connected && discord_target.is_none() {
                        discord_target = Some((view.clone(), discord_secret));
                    }
                    networks.push(view);
                }
            }
        }

        if let Some((ref net, secret)) = discord_target {
            self.publish_discord(Some(net), secret);
        } else {
            self.publish_discord(None, None);
        }

        let network = networks.first().cloned();
        let discord_status = self
            .discord_status
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default();

        AppStateSnapshot {
            identity: IdentityView {
                peer_id: self.identity.peer_id.0.clone(),
                display_name: self.identity.display_name.clone(),
            },
            settings: self.settings.clone(),
            driver: DriverStatus {
                wintun_found: located_dll.is_some(),
                wintun_path: located_dll.map(|p| p.to_string_lossy().to_string()),
                is_admin,
                nic_mode,
                nic_note,
            },
            network,
            networks,
            recent_rooms: self.recent_rooms.clone(),
            discord_status,
        }
    }
}

pub fn app_data_dir() -> PathBuf {
    #[cfg(windows)]
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        return PathBuf::from(local).join("PeerBus");
    }
    if let Ok(home) = std::env::var("HOME") {
        return PathBuf::from(home).join(".config").join("PeerBus");
    }
    PathBuf::from("PeerBusData")
}

fn locate_wintun(explicit: Option<&Path>) -> Option<PathBuf> {
    #[cfg(windows)]
    {
        peerbus_node::locate_wintun_dll(explicit).ok()
    }
    #[cfg(not(windows))]
    {
        let _ = explicit;
        None
    }
}

#[cfg(windows)]
pub fn is_elevated() -> bool {
    use windows_sys::Win32::{
        Foundation::{CloseHandle, HANDLE},
        Security::{GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY},
        System::Threading::{GetCurrentProcess, OpenProcessToken},
    };
    unsafe {
        let mut token: HANDLE = std::ptr::null_mut();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) == 0 {
            return false;
        }
        let mut elevation = TOKEN_ELEVATION { TokenIsElevated: 0 };
        let mut returned = 0u32;
        let ok = GetTokenInformation(
            token,
            TokenElevation,
            &mut elevation as *mut _ as *mut _,
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut returned,
        );
        CloseHandle(token);
        ok != 0 && elevation.TokenIsElevated != 0
    }
}

#[cfg(not(windows))]
pub fn is_elevated() -> bool {
    true
}

fn default_username() -> String {
    std::env::var("USERNAME")
        .or_else(|_| std::env::var("USER"))
        .unwrap_or_else(|_| "Player".into())
}

fn unix_now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

#[cfg(test)]
mod tests {
    use super::*;
    use peerbus_node::{
        build_test_ipv4_udp_packet, loopback_nic, GuestConfig, GuestNode, HostConfig, HostHub,
        InviteTicket,
    };
    use peerbus_proto::lobby::LobbyVisibility;
    use std::net::Ipv4Addr;
    use std::time::Duration;
    use tokio::sync::watch;

    fn test_inner_state(temp_dir: &Path) -> InnerState {
        let settings = AppSettings {
            stun_enabled: false,
            upnp_enabled: false,
            bind_port: 48777,
            ..Default::default()
        };
        let (discord_tx, _) = watch::channel(DiscordPresenceState::default());
        let discord_status = Arc::new(StdMutex::new(DiscordRpcStatus::default()));
        InnerState {
            config_path: temp_dir.join("config.json"),
            identity: PeerIdentity::generate("HostOwner"),
            settings,
            recent_rooms: Vec::new(),
            sessions: Vec::new(),
            discord_tx,
            discord_status,
        }
    }

    #[tokio::test]
    async fn app_multi_live_rooms_p2p_lan_controls_and_selective_stop() {
        let temp = std::env::temp_dir().join(format!("peerbus-e2e-{}", unix_now()));
        let _ = fs::create_dir_all(&temp);
        let mut inner = test_inner_state(&temp);

        let oct_a = inner.next_subnet_octet();
        let nic_name_a = inner.next_adapter_name();
        let port_a = inner.next_bind_port();
        assert_eq!(oct_a, 88);
        assert_eq!(nic_name_a, "PeerBus");
        assert_eq!(port_a, 48777);

        let (ha_tun, mut ha_nic) = loopback_nic(64);
        let host_a = HostHub::start(
            inner.identity.clone(),
            HostConfig {
                lobby_id: "room-alpha".into(),
                name: "Alpha LAN".into(),
                game: None,
                tags: vec![],
                visibility: LobbyVisibility::Private,
                password: Some("alpha123".into()),
                max_players: 8,
                bind_addr: format!("127.0.0.1:{port_a}").parse().unwrap(),
                subnet_prefix: [100, oct_a],
                enable_stun: false,
                enable_upnp: false,
            },
            ha_tun,
        )
        .await
        .unwrap();
        let bound_port_a = host_a.local_addr().port();

        inner.sessions.push(ActiveSession::Host(HostRuntime {
            lobby_id: "room-alpha".into(),
            room_name: "Alpha LAN".into(),
            subnet_octet: oct_a,
            adapter_name: nic_name_a,
            bind_port: bound_port_a,
            handle: host_a,
            #[cfg(windows)]
            nic: None,
            _fallback_nic: None,
            nic_mode: NicMode::Userspace,
            nic_note: None,
        }));

        let oct_b = inner.next_subnet_octet();
        let nic_name_b = inner.next_adapter_name();
        let port_b = inner.next_bind_port();
        assert_eq!(oct_b, 89);
        assert_eq!(nic_name_b, "PeerBus 2");
        assert_eq!(port_b, 0);

        let (hb_tun, mut hb_nic) = loopback_nic(64);
        let host_b = HostHub::start(
            inner.identity.clone(),
            HostConfig {
                lobby_id: "room-beta".into(),
                name: "Beta LAN".into(),
                game: None,
                tags: vec![],
                visibility: LobbyVisibility::Private,
                password: None,
                max_players: 8,
                bind_addr: format!("127.0.0.1:{port_b}").parse().unwrap(),
                subnet_prefix: [100, oct_b],
                enable_stun: false,
                enable_upnp: false,
            },
            hb_tun,
        )
        .await
        .unwrap();

        inner.sessions.push(ActiveSession::Host(HostRuntime {
            lobby_id: "room-beta".into(),
            room_name: "Beta LAN".into(),
            subnet_octet: oct_b,
            adapter_name: nic_name_b,
            bind_port: host_b.local_addr().port(),
            handle: host_b,
            #[cfg(windows)]
            nic: None,
            _fallback_nic: None,
            nic_mode: NicMode::Userspace,
            nic_note: None,
        }));

        let snap = inner.snapshot().await;
        assert_eq!(snap.networks.len(), 2);
        assert_eq!(snap.networks[0].virtual_ip, Ipv4Addr::new(100, 88, 0, 1));
        assert_eq!(snap.networks[1].virtual_ip, Ipv4Addr::new(100, 89, 0, 1));

        let ticket_a = InviteTicket::decode(snap.networks[0].invite_ticket.as_ref().unwrap()).unwrap();
        let ticket_b = InviteTicket::decode(snap.networks[1].invite_ticket.as_ref().unwrap()).unwrap();

        let (bad_tun, _bad_nic) = loopback_nic(16);
        assert!(GuestNode::connect(
            PeerIdentity::generate("WrongPass"),
            GuestConfig::from_invite(ticket_a.clone(), Some("wrong".into())),
            bad_tun,
        )
        .await
        .is_err());

        let guest_a_id = PeerIdentity::generate("GuestA");
        let (ga_tun, mut ga_nic) = loopback_nic(64);
        let guest_a = GuestNode::connect(
            guest_a_id.clone(),
            GuestConfig::from_invite(ticket_a.clone(), Some("alpha123".into())),
            ga_tun,
        )
        .await
        .unwrap();
        assert_eq!(guest_a.assigned_ip(), Ipv4Addr::new(100, 88, 0, 2));

        let guest_b_id = PeerIdentity::generate("GuestB");
        let (gb_tun, mut gb_nic) = loopback_nic(64);
        let guest_b = GuestNode::connect(
            guest_b_id.clone(),
            GuestConfig::from_invite(ticket_b, None),
            gb_tun,
        )
        .await
        .unwrap();
        assert_eq!(guest_b.assigned_ip(), Ipv4Addr::new(100, 89, 0, 2));

        let udp_a = build_test_ipv4_udp_packet(
            guest_a.assigned_ip(),
            Ipv4Addr::new(100, 88, 0, 1),
            27015,
            27015,
            b"lan-hello-a",
        );
        ga_nic.send_packet(udp_a.clone()).await.unwrap();
        let got_a = tokio::time::timeout(Duration::from_secs(2), ha_nic.recv_packet())
            .await
            .unwrap()
            .unwrap();
        assert_eq!(got_a, udp_a);

        let bcast_b = build_test_ipv4_udp_packet(
            Ipv4Addr::new(100, 89, 0, 1),
            Ipv4Addr::new(100, 89, 0, 255),
            27016,
            27016,
            b"lan-bcast-b",
        );
        hb_nic.send_packet(bcast_b.clone()).await.unwrap();
        let got_b = tokio::time::timeout(Duration::from_secs(2), gb_nic.recv_packet())
            .await
            .unwrap()
            .unwrap();
        assert_eq!(got_b, bcast_b);
        assert!(
            tokio::time::timeout(Duration::from_millis(60), ga_nic.recv_packet())
                .await
                .is_err()
        );

        let host_a_rt = inner.find_host(Some("room-alpha")).unwrap();
        host_a_rt.handle.set_locked(true).await.unwrap();
        let (lk_tun, _lk_nic) = loopback_nic(16);
        assert!(GuestNode::connect(
            PeerIdentity::generate("LockedOut"),
            GuestConfig::from_invite(ticket_a.clone(), Some("alpha123".into())),
            lk_tun,
        )
        .await
        .is_err());

        host_a_rt.handle.set_locked(false).await.unwrap();
        assert!(host_a_rt
            .handle
            .kick_peer(guest_a_id.peer_id.clone(), "test kick")
            .await
            .unwrap());
        tokio::time::sleep(Duration::from_millis(80)).await;
        assert!(!guest_a.is_connected());

        assert!(inner.stop_session("room-alpha").await);
        assert_eq!(inner.sessions.len(), 1);
        assert!(inner.find_host(Some("room-alpha")).is_err());
        assert!(inner.find_host(Some("room-beta")).is_ok());

        let udp_b = build_test_ipv4_udp_packet(
            guest_b.assigned_ip(),
            Ipv4Addr::new(100, 89, 0, 1),
            28000,
            28001,
            b"still-alive-b",
        );
        gb_nic.send_packet(udp_b.clone()).await.unwrap();
        let got_b2 = tokio::time::timeout(Duration::from_secs(2), hb_nic.recv_packet())
            .await
            .unwrap()
            .unwrap();
        assert_eq!(got_b2, udp_b);

        guest_a.disconnect().await;
        guest_b.disconnect().await;
        inner.stop_all().await;
        assert!(inner.sessions.is_empty());
        let _ = fs::remove_dir_all(&temp);
    }
}
