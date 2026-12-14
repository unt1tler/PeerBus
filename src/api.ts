import { invoke } from "@tauri-apps/api/core";
import type { AppSettings, AppStateSnapshot } from "./types";

export const api = {
  getAppState: () => invoke<AppStateSnapshot>("get_app_state"),

  updateDisplayName: (name: string) =>
    invoke<AppStateSnapshot>("update_display_name", { name }),

  regenerateIdentity: () => invoke<AppStateSnapshot>("regenerate_identity"),

  updateSettings: (settings: AppSettings) =>
    invoke<AppStateSnapshot>("update_settings", { settings }),

  pickWintunDll: () => invoke<AppStateSnapshot>("pick_wintun_dll"),

  downloadWintunDriver: () => invoke<AppStateSnapshot>("download_wintun_driver"),

  relaunchAsAdmin: () => invoke<void>("relaunch_as_admin"),

  hostLobby: (
    name: string,
    password: string | null,
    maxPlayers: number,
    whitelistOnly: boolean,
    lobbyId?: string | null,
  ) =>
    invoke<AppStateSnapshot>("host_lobby", {
      name,
      password,
      maxPlayers,
      whitelistOnly,
      lobbyId: lobbyId ?? null,
    }),

  joinLobby: (inviteCode: string, password: string | null) =>
    invoke<AppStateSnapshot>("join_lobby", { inviteCode, password }),

  leaveNetwork: () => invoke<AppStateSnapshot>("leave_network"),

  hostSetPassword: (password: string | null) =>
    invoke<AppStateSnapshot>("host_set_password", { password }),

  hostSetLocked: (locked: boolean) =>
    invoke<AppStateSnapshot>("host_set_locked", { locked }),

  hostSetWhitelistOnly: (enabled: boolean) =>
    invoke<AppStateSnapshot>("host_set_whitelist_only", { enabled }),

  hostAddWhitelist: (peerId: string) =>
    invoke<AppStateSnapshot>("host_add_whitelist", { peerId }),

  hostRemoveWhitelist: (peerId: string) =>
    invoke<AppStateSnapshot>("host_remove_whitelist", { peerId }),

  hostKickPeer: (peerId: string, reason?: string) =>
    invoke<AppStateSnapshot>("host_kick_peer", { peerId, reason }),

  hostBlockPeer: (peerId: string, reason?: string) =>
    invoke<AppStateSnapshot>("host_block_peer", { peerId, reason }),

  hostUnblockPeer: (peerId: string) =>
    invoke<AppStateSnapshot>("host_unblock_peer", { peerId }),

  saveHostedRoom: (
    lobbyId: string | null,
    name: string,
    maxPlayers: number,
    whitelistOnly: boolean,
  ) =>
    invoke<AppStateSnapshot>("save_hosted_room", {
      lobbyId,
      name,
      maxPlayers,
      whitelistOnly,
    }),

  setRoomSaved: (lobbyId: string, saved: boolean) =>
    invoke<AppStateSnapshot>("set_room_saved", { lobbyId, saved }),

  removeRecentRoom: (lobbyId: string) =>
    invoke<AppStateSnapshot>("remove_recent_room", { lobbyId }),

  clearRecentRooms: () => invoke<AppStateSnapshot>("clear_recent_rooms"),
};
