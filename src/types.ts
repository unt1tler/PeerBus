export interface AppSettings {
  stunEnabled: boolean;
  upnpEnabled: boolean;
  bindPort: number;
  wintunDllPath?: string | null;
  adapterName: string;
  interfaceMetric: number;
  allowFirewallRule: boolean;
  defaultMaxPlayers: number;
  backdropStyle: "acrylic" | "blur" | "mica" | string;
  backdropMigrated?: boolean;
  toastEnabled: boolean;
  toastDurationMs: number;
  discordRpcEnabled: boolean;
  discordJoinButton: boolean;
  discordAppId: string;
  discordTitle: string;
  discordDescription: string;
  discordImage: string;
}

export interface RecentRoom {
  lobbyId: string;
  name: string;
  role: "host" | "guest" | string;
  inviteTicket?: string | null;
  lastUsedAt: number;
  saved?: boolean;
  maxPlayers?: number | null;
  whitelistOnly?: boolean | null;
}

export interface DriverStatus {
  wintunFound: boolean;
  wintunPath?: string | null;
  isAdmin: boolean;
  nicMode: "none" | "wintun" | "userspace";
  nicNote?: string | null;
}

export interface IdentityView {
  peerId: string;
  displayName: string;
}

export interface LobbyInfo {
  lobbyId: string;
  name: string;
  hostPeerId: string;
  hostName: string;
  visibility: "public" | "private";
  hasPassword: boolean;
  locked: boolean;
  whitelistOnly: boolean;
  maxPlayers: number;
  playerCount: number;
  hostVirtualIp: string;
  createdAt: number;
}

export interface ConnectedPeerInfo {
  peerId: string;
  displayName: string;
  peerSlot: number;
  virtualIp: string;
  pingMs?: number | null;
  rxBytes: number;
  txBytes: number;
  natPath: "hostLocal" | "directUpnp" | "directPunch" | "directIpv6" | "manualRelay";
  joinedAt: number;
  isHost: boolean;
}

export interface BlockEntry {
  peerId: string;
  displayName: string;
  blockedAt: number;
  reason: string;
}

export interface ActiveNetworkView {
  mode: "host" | "guest";
  isConnected: boolean;
  roomName: string;
  virtualIp: string;
  hostIp: string;
  inviteTicket?: string | null;
  endpoints: string[];
  lobbyInfo: LobbyInfo;
  peers: ConnectedPeerInfo[];
  whitelist: string[];
  blocklist: BlockEntry[];
  pingMs?: number | null;
  disconnectReason?: string | null;
}

export interface DiscordRpcStatus {
  connected: boolean;
  message: string;
}

export interface AppStateSnapshot {
  identity: IdentityView;
  settings: AppSettings;
  driver: DriverStatus;
  network?: ActiveNetworkView | null;
  networks: ActiveNetworkView[];
  recentRooms: RecentRoom[];
  discordStatus: DiscordRpcStatus;
}
