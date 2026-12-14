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

  leaveNetwork: (lobbyId?: string | null) =>
    invoke<AppStateSnapshot>("leave_network", { lobbyId: lobbyId ?? null }),

  hostSetPassword: (password: string | null, lobbyId?: string | null) =>
    invoke<AppStateSnapshot>("host_set_password", {
      lobbyId: lobbyId ?? null,
      password,
    }),

  hostSetLocked: (locked: boolean, lobbyId?: string | null) =>
    invoke<AppStateSnapshot>("host_set_locked", {
      lobbyId: lobbyId ?? null,
      locked,
    }),

  hostSetWhitelistOnly: (enabled: boolean, lobbyId?: string | null) =>
    invoke<AppStateSnapshot>("host_set_whitelist_only", {
      lobbyId: lobbyId ?? null,
      enabled,
    }),

  hostAddWhitelist: (peerId: string, lobbyId?: string | null) =>
    invoke<AppStateSnapshot>("host_add_whitelist", {
      lobbyId: lobbyId ?? null,
      peerId,
    }),

  hostRemoveWhitelist: (peerId: string, lobbyId?: string | null) =>
    invoke<AppStateSnapshot>("host_remove_whitelist", {
      lobbyId: lobbyId ?? null,
      peerId,
    }),

  hostKickPeer: (peerId: string, reason?: string, lobbyId?: string | null) =>
    invoke<AppStateSnapshot>("host_kick_peer", {
      lobbyId: lobbyId ?? null,
      peerId,
      reason,
    }),

  hostBlockPeer: (peerId: string, reason?: string, lobbyId?: string | null) =>
    invoke<AppStateSnapshot>("host_block_peer", {
      lobbyId: lobbyId ?? null,
      peerId,
      reason,
    }),

  hostUnblockPeer: (peerId: string, lobbyId?: string | null) =>
    invoke<AppStateSnapshot>("host_unblock_peer", {
      lobbyId: lobbyId ?? null,
      peerId,
    }),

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
