import { useCallback, useEffect, useMemo, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Ban,
  Check,
  Clock,
  Copy,
  Download,
  FolderOpen,
  Link2,
  Lock,
  Minus,
  Network,
  PanelLeft,
  Pin,
  Plus,
  Power,
  Search,
  Settings,
  Shield,
  SlidersHorizontal,
  Square,
  Trash2,
  Unlock,
  UserMinus,
  X,
} from "lucide-react";
import { api } from "./api";
import type { AppStateSnapshot, ConnectedPeerInfo, RecentRoom } from "./types";

type NavSection = "active" | "host" | "join" | "recent" | "settings";
type CanvasFocus =
  | { kind: "room" }
  | { kind: "peer"; peerId: string }
  | { kind: "controls" }
  | { kind: "host" }
  | { kind: "join" }
  | { kind: "settings" };

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatNatPath(path: ConnectedPeerInfo["natPath"]): string {
  switch (path) {
    case "hostLocal":
      return "Local";
    case "directUpnp":
      return "UPnP";
    case "directPunch":
      return "Direct";
    case "directIpv6":
      return "IPv6";
    case "manualRelay":
      return "Manual";
  }
}

function shortenPeerId(id: string): string {
  if (id.length <= 16) return id;
  return `${id.slice(0, 9)}...${id.slice(-5)}`;
}

export default function App() {
  const [state, setState] = useState<AppStateSnapshot | null>(null);
  const [nav, setNav] = useState<NavSection>("host");
  const [focus, setFocus] = useState<CanvasFocus>({ kind: "host" });
  const [showListPane, setShowListPane] = useState(true);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [hostName, setHostName] = useState("");
  const [hostPassword, setHostPassword] = useState("");
  const [hostMaxPlayers, setHostMaxPlayers] = useState(8);
  const [hostWhitelistOnly, setHostWhitelistOnly] = useState(false);

  const [joinInvite, setJoinInvite] = useState("");
  const [joinPassword, setJoinPassword] = useState("");

  const [newRoomPassword, setNewRoomPassword] = useState("");
  const [whitelistInput, setWhitelistInput] = useState("");

  const [displayNameDraft, setDisplayNameDraft] = useState("");
  const [bindPortDraft, setBindPortDraft] = useState("0");
  const [stunDraft, setStunDraft] = useState(true);
  const [upnpDraft, setUpnpDraft] = useState(true);
  const [downloadingWintun, setDownloadingWintun] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const snap = await api.getAppState();
      setState(snap);
    } catch (e) {
      setError(String(e));
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
    }, 1500);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (!state) return;
    setDisplayNameDraft((prev) => (prev === "" ? state.identity.displayName : prev));
    setStunDraft(state.settings.stunEnabled);
    setUpnpDraft(state.settings.upnpEnabled);
    setBindPortDraft(String(state.settings.bindPort));
  }, [
    state?.identity.displayName,
    state?.settings.stunEnabled,
    state?.settings.upnpEnabled,
    state?.settings.bindPort,
  ]);

  const network = state?.network ?? null;
  const isHost = network?.mode === "host";
  const online = Boolean(network && network.isConnected);

  useEffect(() => {
    if (network && nav === "host" && focus.kind === "host") {
      setNav("active");
      setFocus({ kind: "room" });
    } else if (network && nav === "join" && focus.kind === "join") {
      setNav("active");
      setFocus({ kind: "room" });
    } else if (
      !network &&
      (nav === "active" ||
        focus.kind === "room" ||
        focus.kind === "peer" ||
        focus.kind === "controls")
    ) {
      setNav("host");
      setFocus({ kind: "host" });
    }
  }, [network, nav, focus.kind]);

  const copyText = (key: string, value: string) => {
    void navigator.clipboard.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 1400);
  };

  const runAction = async (fn: () => Promise<AppStateSnapshot>) => {
    setBusy(true);
    setError(null);
    try {
      const next = await fn();
      setState(next);
      return next;
    } catch (e) {
      setError(typeof e === "string" ? e : String(e));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleHost = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = await runAction(() =>
      api.hostLobby(
        hostName,
        hostPassword.trim() ? hostPassword : null,
        hostMaxPlayers,
        hostWhitelistOnly,
      ),
    );
    if (next?.network) {
      setNav("active");
      setFocus({ kind: "room" });
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinInvite.trim()) {
      setError("Paste an invite code first.");
      return;
    }
    const next = await runAction(() =>
      api.joinLobby(joinInvite.trim(), joinPassword.trim() ? joinPassword : null),
    );
    if (next?.network) {
      setNav("active");
      setFocus({ kind: "room" });
    }
  };

  const handleDownloadWintun = async () => {
    setDownloadingWintun(true);
    setError(null);
    try {
      const next = await api.downloadWintunDriver();
      setState(next);
    } catch (e) {
      setError(typeof e === "string" ? e : String(e));
    } finally {
      setDownloadingWintun(false);
    }
  };

  const handleRelaunchAdmin = async () => {
    setError(null);
    try {
      await api.relaunchAsAdmin();
    } catch (e) {
      setError(typeof e === "string" ? e : String(e));
    }
  };

  const loadRecentRoom = (room: RecentRoom) => {
    if (room.role === "host") {
      setHostName(room.name);
      setNav("host");
      setFocus({ kind: "host" });
      return;
    }
    if (room.inviteTicket) {
      setJoinInvite(room.inviteTicket);
      setNav("join");
      setFocus({ kind: "join" });
    }
  };

  const query = search.trim().toLowerCase();

  const filteredPeers = useMemo(() => {
    if (!network) return [];
    if (!query) return network.peers;
    return network.peers.filter(
      (p) =>
        p.displayName.toLowerCase().includes(query) ||
        p.virtualIp.toLowerCase().includes(query) ||
        p.peerId.toLowerCase().includes(query),
    );
  }, [network, query]);

  const filteredRecent = useMemo(() => {
    const rooms = state?.recentRooms ?? [];
    if (!query) return rooms;
    return rooms.filter(
      (r) =>
        r.name.toLowerCase().includes(query) ||
        r.lobbyId.toLowerCase().includes(query),
    );
  }, [state?.recentRooms, query]);

  const selectedPeer = useMemo(() => {
    if (!network || focus.kind !== "peer") return null;
    return network.peers.find((p) => p.peerId === focus.peerId) ?? null;
  }, [network, focus]);

  const appWindow = getCurrentWindow();

  const listPaneTitle =
    nav === "active" && network
      ? network.roomName
      : nav === "recent"
        ? "Recent"
        : nav === "settings"
          ? "Settings"
          : "Rooms";

  return (
    <div className="h-screen w-screen flex overflow-hidden rounded-[12px] border border-white/[0.11] bg-[#2a2b2f]/55 text-zinc-100 select-none">
      <aside className="w-[214px] shrink-0 flex flex-col justify-between border-r border-white/[0.08]">
        <div className="flex flex-col min-h-0">
          <div
            data-tauri-drag-region
            className="h-12 px-3.5 flex items-center justify-between"
          >
            <div className="flex items-center gap-2 pointer-events-none">
              <div className="w-2.5 h-2.5 rounded-full bg-zinc-200/80" />
              <span className="text-[13px] font-medium tracking-tight text-zinc-100">
                PeerBus
              </span>
            </div>
            <button
              onClick={() => setShowListPane((v) => !v)}
              className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] transition-colors"
              title="Toggle list panel"
            >
              <PanelLeft className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="px-3 pb-2.5">
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-[9px] bg-white/[0.07] border border-white/[0.06]">
              <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search PeerBus..."
                className="w-full bg-transparent text-[12px] text-zinc-100 placeholder-zinc-400/80 focus:outline-none"
              />
            </div>
          </div>

          <nav className="px-2.5 space-y-0.5">
            {network && (
              <button
                onClick={() => {
                  setNav("active");
                  setFocus({ kind: "room" });
                }}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-[8px] text-[13px] transition-colors ${
                  nav === "active"
                    ? "bg-white/[0.13] text-white font-medium"
                    : "text-zinc-300/90 hover:bg-white/[0.06]"
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Pin className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{network.roomName}</span>
                </span>
                <span className="text-[11px] text-zinc-400 font-mono">
                  {network.peers.length}
                </span>
              </button>
            )}

            <button
              onClick={() => {
                setNav("host");
                setFocus({ kind: "host" });
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-[8px] text-[13px] transition-colors ${
                nav === "host"
                  ? "bg-white/[0.13] text-white font-medium"
                  : "text-zinc-300/90 hover:bg-white/[0.06]"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Host Room</span>
              </span>
            </button>

            <button
              onClick={() => {
                setNav("join");
                setFocus({ kind: "join" });
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-[8px] text-[13px] transition-colors ${
                nav === "join"
                  ? "bg-white/[0.13] text-white font-medium"
                  : "text-zinc-300/90 hover:bg-white/[0.06]"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Link2 className="w-3.5 h-3.5 shrink-0" />
                <span>Join Room</span>
              </span>
            </button>

            <button
              onClick={() => {
                setNav("recent");
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-[8px] text-[13px] transition-colors ${
                nav === "recent"
                  ? "bg-white/[0.13] text-white font-medium"
                  : "text-zinc-300/90 hover:bg-white/[0.06]"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>Recent</span>
              </span>
              {state && state.recentRooms.length > 0 && (
                <span className="text-[11px] text-zinc-400">
                  {state.recentRooms.length}
                </span>
              )}
            </button>

            <button
              onClick={() => {
                setNav("settings");
                setFocus({ kind: "settings" });
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-[8px] text-[13px] transition-colors ${
                nav === "settings"
                  ? "bg-white/[0.13] text-white font-medium"
                  : "text-zinc-300/90 hover:bg-white/[0.06]"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Settings className="w-3.5 h-3.5 shrink-0" />
                <span>Settings</span>
              </span>
            </button>
          </nav>

          <div className="mt-5 px-3 flex items-center justify-between text-[11px] font-medium text-zinc-400/90">
            <span>Rooms</span>
            <button
              onClick={() => {
                setNav("host");
                setFocus({ kind: "host" });
              }}
              className="p-0.5 rounded hover:text-zinc-200 hover:bg-white/[0.08]"
              title="New Room"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-1 px-2.5 space-y-0.5 overflow-y-auto flex-1">
            {filteredRecent.slice(0, 8).map((room) => (
              <button
                key={room.lobbyId}
                onClick={() => loadRecentRoom(room)}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-[8px] text-[13px] text-zinc-300/85 hover:bg-white/[0.06] transition-colors"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Network className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  <span className="truncate">{room.name}</span>
                </span>
                <span className="text-[11px] text-zinc-500 capitalize">
                  {room.role}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="p-3 border-t border-white/[0.07]">
          <div className="px-2 py-1.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[12px] font-medium text-zinc-200 truncate">
                {state?.identity.displayName ?? "Player"}
              </div>
              <button
                onClick={() =>
                  state?.identity.peerId && copyText("self-id", state.identity.peerId)
                }
                className="text-[11px] font-mono text-zinc-400/90 hover:text-zinc-200 transition-colors"
              >
                {copiedKey === "self-id"
                  ? "Copied ID"
                  : state?.identity.peerId
                    ? shortenPeerId(state.identity.peerId)
                    : ""}
              </button>
            </div>
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                online ? "bg-emerald-400" : "bg-zinc-500/60"
              }`}
              title={online ? network?.virtualIp : "Offline"}
            />
          </div>
        </div>
      </aside>

      {showListPane && (
        <section className="w-[244px] shrink-0 flex flex-col bg-black/[0.06]">
          <div
            data-tauri-drag-region
            className="h-12 px-4 flex items-center justify-between"
          >
            <h2 className="text-[15px] font-semibold tracking-tight text-zinc-100 truncate pointer-events-none">
              {listPaneTitle}
            </h2>
            <button
              onClick={() => {
                if (network && isHost && network.inviteTicket) {
                  copyText("invite-plus", network.inviteTicket);
                } else {
                  setNav("host");
                  setFocus({ kind: "host" });
                }
              }}
              className="w-7 h-7 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.08] flex items-center justify-center text-zinc-200 transition-colors"
              title={network && isHost ? "Copy Invite" : "New Room"}
            >
              {copiedKey === "invite-plus" ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <div className="px-3 pb-3 space-y-1.5 overflow-y-auto flex-1">
            {nav === "active" && network && (
              <>
                <button
                  onClick={() => setFocus({ kind: "room" })}
                  className={`w-full text-left px-3.5 py-2.5 rounded-[10px] transition-colors ${
                    focus.kind === "room"
                      ? "bg-white/[0.16] text-white"
                      : "hover:bg-white/[0.06] text-zinc-200"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold truncate">
                      {network.roomName}
                    </span>
                    <Pin className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                  </div>
                  <div className="text-[11px] text-zinc-300/80 mt-0.5 font-mono">
                    {network.virtualIp} • {network.peers.length} online
                  </div>
                </button>

                {isHost && (
                  <button
                    onClick={() => setFocus({ kind: "controls" })}
                    className={`w-full text-left px-3.5 py-2.5 rounded-[10px] transition-colors ${
                      focus.kind === "controls"
                        ? "bg-white/[0.16] text-white"
                        : "hover:bg-white/[0.06] text-zinc-200"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium">Room Controls</span>
                      <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-400" />
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">
                      {network.lobbyInfo.locked ? "Locked" : "Open"} •{" "}
                      {network.lobbyInfo.hasPassword ? "Password" : "No password"}
                    </div>
                  </button>
                )}

                <div className="pt-2 px-1 text-[11px] font-medium text-zinc-400/90">
                  Peers
                </div>

                {filteredPeers.map((peer) => {
                  const active = focus.kind === "peer" && focus.peerId === peer.peerId;
                  return (
                    <button
                      key={peer.peerId}
                      onClick={() => setFocus({ kind: "peer", peerId: peer.peerId })}
                      className={`w-full text-left px-3.5 py-2 rounded-[10px] transition-colors ${
                        active
                          ? "bg-white/[0.16] text-white"
                          : "hover:bg-white/[0.06] text-zinc-200"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-medium truncate">
                          {peer.displayName}
                        </span>
                        <span className="text-[11px] font-mono text-zinc-400">
                          {peer.pingMs != null ? `${peer.pingMs}ms` : ""}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-zinc-400/90 mt-0.5">
                        {peer.virtualIp}
                        {peer.isHost ? " • Host" : ""}
                      </div>
                    </button>
                  );
                })}
              </>
            )}

            {(nav === "host" || nav === "join") && (
              <>
                <button
                  onClick={() => {
                    setNav("host");
                    setFocus({ kind: "host" });
                  }}
                  className={`w-full text-left px-3.5 py-2.5 rounded-[10px] transition-colors ${
                    focus.kind === "host"
                      ? "bg-white/[0.16] text-white"
                      : "hover:bg-white/[0.06] text-zinc-200"
                  }`}
                >
                  <div className="text-[13px] font-semibold">Host a Room</div>
                  <div className="text-[11px] text-zinc-300/80 mt-0.5">
                    Create a private virtual LAN
                  </div>
                </button>

                <button
                  onClick={() => {
                    setNav("join");
                    setFocus({ kind: "join" });
                  }}
                  className={`w-full text-left px-3.5 py-2.5 rounded-[10px] transition-colors ${
                    focus.kind === "join"
                      ? "bg-white/[0.16] text-white"
                      : "hover:bg-white/[0.06] text-zinc-200"
                  }`}
                >
                  <div className="text-[13px] font-semibold">Join via Invite</div>
                  <div className="text-[11px] text-zinc-300/80 mt-0.5">
                    Connect with a pb1: code
                  </div>
                </button>
              </>
            )}

            {nav === "recent" && (
              <>
                {filteredRecent.length === 0 ? (
                  <div className="px-2 py-6 text-xs text-zinc-400/80">
                    No recent rooms yet.
                  </div>
                ) : (
                  filteredRecent.map((room) => (
                    <div
                      key={room.lobbyId}
                      onClick={() => loadRecentRoom(room)}
                      className="group cursor-pointer px-3.5 py-2.5 rounded-[10px] hover:bg-white/[0.07] transition-colors flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-zinc-100 truncate">
                          {room.name}
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-0.5 capitalize">
                          {room.role} • {room.lobbyId}
                        </div>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          void runAction(() => api.removeRecentRoom(room.lobbyId));
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 text-zinc-400 hover:text-zinc-100 transition-opacity"
                        title="Remove"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </>
            )}

            {nav === "settings" && (
              <button
                onClick={() => setFocus({ kind: "settings" })}
                className="w-full text-left px-3.5 py-2.5 rounded-[10px] bg-white/[0.16] text-white"
              >
                <div className="text-[13px] font-semibold">Identity & Network</div>
                <div className="text-[11px] text-zinc-300/80 mt-0.5">
                  Driver, UPnP, STUN, ports
                </div>
              </button>
            )}
          </div>
        </section>
      )}

      <main className="flex-1 min-w-0 bg-[#222326] rounded-l-[14px] shadow-[-4px_0_24px_rgba(0,0,0,0.22)] border-l border-white/[0.06] flex flex-col overflow-hidden">
        <header
          data-tauri-drag-region
          className="h-12 px-5 shrink-0 flex items-center justify-end gap-2"
        >
          {network && (
            <div className="flex items-center gap-1.5 px-1.5 py-1 rounded-full bg-white/[0.05] border border-white/[0.08]">
              <button
                onClick={() => copyText("pill-ip", network.virtualIp)}
                className="px-2.5 py-1 rounded-full text-[11px] font-mono text-zinc-200 hover:bg-white/[0.08] transition-colors flex items-center gap-1.5"
                title="Copy Virtual IP"
              >
                <span>{network.virtualIp}</span>
                {copiedKey === "pill-ip" && (
                  <Check className="w-3 h-3 text-emerald-400" />
                )}
              </button>
              {isHost && network.inviteTicket && (
                <button
                  onClick={() => copyText("pill-invite", network.inviteTicket!)}
                  className="px-2.5 py-1 rounded-full text-[11px] text-zinc-200 hover:bg-white/[0.08] transition-colors flex items-center gap-1.5"
                >
                  {copiedKey === "pill-invite" ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3 text-zinc-400" />
                  )}
                  <span>{copiedKey === "pill-invite" ? "Copied" : "Invite"}</span>
                </button>
              )}
              <button
                disabled={busy}
                onClick={() => void runAction(api.leaveNetwork)}
                className="px-2.5 py-1 rounded-full text-[11px] text-zinc-300 hover:text-white hover:bg-white/[0.08] transition-colors flex items-center gap-1"
              >
                <Power className="w-3 h-3" />
                <span>{isHost ? "Stop" : "Leave"}</span>
              </button>
            </div>
          )}

          <div className="flex items-center gap-0.5 px-1 py-1 rounded-full bg-white/[0.05] border border-white/[0.08]">
            <button
              onClick={() => void appWindow.minimize()}
              className="w-7 h-6 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] transition-colors"
              title="Minimize"
            >
              <Minus className="w-3 h-3" />
            </button>
            <button
              onClick={() => void appWindow.toggleMaximize()}
              className="w-7 h-6 rounded-full flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] transition-colors"
              title="Maximize"
            >
              <Square className="w-2.5 h-2.5" />
            </button>
            <button
              onClick={() => void appWindow.close()}
              className="w-7 h-6 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-red-500/80 transition-colors"
              title="Close"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-10 pt-3 pb-10">
          <div className="max-w-xl space-y-7">
            {error && (
              <div className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-300">
                <span>{error}</span>
                <button onClick={() => setError(null)} className="hover:text-white">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {focus.kind === "host" && (
              <form onSubmit={handleHost} className="space-y-6">
                <div>
                  <h1 className="text-[28px] font-semibold tracking-tight text-zinc-100">
                    Host a Room
                  </h1>
                  <p className="text-[13px] text-zinc-400 mt-1">
                    Start a private peer-to-peer virtual LAN and share the invite code.
                  </p>
                </div>

                {state && (!state.driver.wintunFound || !state.driver.isAdmin) && (
                  <div className="flex flex-wrap items-center justify-between gap-3 py-2.5 px-3.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-xs text-zinc-300">
                    <span>
                      {!state.driver.wintunFound
                        ? "Wintun virtual adapter driver is needed for game LAN routing."
                        : "Run PeerBus as Administrator to attach the virtual adapter."}
                    </span>
                    {!state.driver.wintunFound ? (
                      <button
                        type="button"
                        disabled={downloadingWintun}
                        onClick={() => void handleDownloadWintun()}
                        className="px-3 py-1 rounded-md bg-zinc-100 text-zinc-950 font-medium"
                      >
                        {downloadingWintun ? "Installing..." : "Install Wintun"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleRelaunchAdmin()}
                        className="px-3 py-1 rounded-md bg-zinc-100 text-zinc-950 font-medium"
                      >
                        Restart as Admin
                      </button>
                    )}
                  </div>
                )}

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1.5">Room Name</label>
                    <input
                      type="text"
                      value={hostName}
                      onChange={(e) => setHostName(e.target.value)}
                      placeholder={`${state?.identity.displayName ?? "My"}'s Room`}
                      className="w-full px-3.5 py-2.5 rounded-lg bg-white/[0.04] border border-white/[0.07] text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/25"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1.5">
                        Password (Optional)
                      </label>
                      <input
                        type="password"
                        value={hostPassword}
                        onChange={(e) => setHostPassword(e.target.value)}
                        placeholder="Open"
                        className="w-full px-3.5 py-2.5 rounded-lg bg-white/[0.04] border border-white/[0.07] text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/25"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1.5">Max Peers</label>
                      <select
                        value={hostMaxPlayers}
                        onChange={(e) => setHostMaxPlayers(Number(e.target.value))}
                        className="w-full px-3.5 py-2.5 rounded-lg bg-[#2a2b2f] border border-white/[0.07] text-sm text-zinc-100 focus:outline-none focus:border-white/25"
                      >
                        <option value={2}>2</option>
                        <option value={4}>4</option>
                        <option value={8}>8</option>
                        <option value={16}>16</option>
                        <option value={32}>32</option>
                        <option value={64}>64</option>
                      </select>
                    </div>
                  </div>

                  <label className="flex items-center justify-between py-2 cursor-pointer">
                    <span className="text-[13px] text-zinc-300">Whitelist only</span>
                    <input
                      type="checkbox"
                      checked={hostWhitelistOnly}
                      onChange={(e) => setHostWhitelistOnly(e.target.checked)}
                      className="accent-zinc-200"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-[13px] font-medium disabled:opacity-50 transition-colors"
                >
                  {busy ? "Starting..." : "Create Room"}
                </button>
              </form>
            )}

            {focus.kind === "join" && (
              <form onSubmit={handleJoin} className="space-y-6">
                <div>
                  <h1 className="text-[28px] font-semibold tracking-tight text-zinc-100">
                    Join a Room
                  </h1>
                  <p className="text-[13px] text-zinc-400 mt-1">
                    Paste a <span className="font-mono text-zinc-300">pb1:</span> invite code from the host.
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1.5">Invite Code</label>
                    <textarea
                      rows={4}
                      value={joinInvite}
                      onChange={(e) => setJoinInvite(e.target.value)}
                      placeholder="pb1:eyJ..."
                      className="w-full px-3.5 py-2.5 rounded-lg bg-white/[0.04] border border-white/[0.07] text-xs font-mono text-zinc-100 placeholder-zinc-500 resize-none focus:outline-none focus:border-white/25"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-zinc-400 mb-1.5">
                      Password (If Required)
                    </label>
                    <input
                      type="password"
                      value={joinPassword}
                      onChange={(e) => setJoinPassword(e.target.value)}
                      placeholder="Room password"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-white/[0.04] border border-white/[0.07] text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/25"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-[13px] font-medium disabled:opacity-50 transition-colors"
                >
                  {busy ? "Connecting..." : "Join Room"}
                </button>
              </form>
            )}

            {focus.kind === "room" && network && (
              <div className="space-y-7">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h1 className="text-[28px] font-semibold tracking-tight text-zinc-100">
                      {network.roomName}
                    </h1>
                    {network.lobbyInfo.locked && (
                      <Lock className="w-4 h-4 text-zinc-400" />
                    )}
                  </div>
                  <p className="text-[13px] text-zinc-400 mt-1 flex flex-wrap items-center gap-2">
                    <span>{isHost ? "Hosting" : "Connected"}</span>
                    <span>•</span>
                    <span className="font-mono text-zinc-300">{network.virtualIp}</span>
                    <span>•</span>
                    <span>
                      {network.peers.length}/{network.lobbyInfo.maxPlayers} peers
                    </span>
                    <span>•</span>
                    <span>
                      {state?.driver.nicMode === "wintun" ? "Wintun NIC" : "Userspace"}
                    </span>
                  </p>
                </div>

                {!network.isConnected && (
                  <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-200">
                    <span>
                      Disconnected: {network.disconnectReason ?? "Connection closed"}
                    </span>
                    <button
                      onClick={() => void runAction(api.leaveNetwork)}
                      className="px-3 py-1 rounded bg-white/10 hover:bg-white/15"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                {state?.driver.nicMode === "userspace" && state.driver.nicNote && (
                  <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-xs text-zinc-300">
                    <span>{state.driver.nicNote}</span>
                    {!state.driver.wintunFound ? (
                      <button
                        disabled={downloadingWintun}
                        onClick={() => void handleDownloadWintun()}
                        className="px-3 py-1 rounded-md bg-zinc-100 text-zinc-950 font-medium"
                      >
                        {downloadingWintun ? "Installing..." : "Install Wintun"}
                      </button>
                    ) : (
                      !state.driver.isAdmin && (
                        <button
                          onClick={() => void handleRelaunchAdmin()}
                          className="px-3 py-1 rounded-md bg-zinc-100 text-zinc-950 font-medium"
                        >
                          Restart as Admin
                        </button>
                      )
                    )}
                  </div>
                )}

                {isHost && network.inviteTicket && (
                  <div className="space-y-2">
                    <div className="text-xs text-zinc-400">Invite Code</div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 px-3 py-2 rounded-lg bg-white/[0.04] border border-white/[0.06] text-xs font-mono text-zinc-300 truncate">
                        {network.inviteTicket}
                      </code>
                      <button
                        onClick={() => copyText("room-invite", network.inviteTicket!)}
                        className="px-3.5 py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium shrink-0"
                      >
                        {copiedKey === "room-invite" ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs text-zinc-400">Online Peers</div>
                  <div className="divide-y divide-white/[0.06]">
                    {network.peers.map((peer) => (
                      <div
                        key={peer.peerId}
                        onClick={() => setFocus({ kind: "peer", peerId: peer.peerId })}
                        className="py-2.5 flex items-center justify-between gap-4 cursor-pointer hover:bg-white/[0.02] px-1 rounded transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                          <span className="text-[13px] text-zinc-100 truncate">
                            {peer.displayName}
                          </span>
                          {peer.isHost && (
                            <span className="text-[11px] text-zinc-500">Host</span>
                          )}
                        </div>
                        <div className="flex items-center gap-4 text-xs font-mono text-zinc-400 shrink-0">
                          <span>{peer.virtualIp}</span>
                          <span className="w-12 text-right">
                            {peer.pingMs != null ? `${peer.pingMs}ms` : "—"}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {focus.kind === "peer" && selectedPeer && network && (
              <div className="space-y-6">
                <div>
                  <h1 className="text-[28px] font-semibold tracking-tight text-zinc-100">
                    {selectedPeer.displayName}
                  </h1>
                  <p className="text-[13px] text-zinc-400 mt-1">
                    {selectedPeer.isHost ? "Room Host" : "Connected Peer"} •{" "}
                    {formatNatPath(selectedPeer.natPath)}
                  </p>
                </div>

                <div className="divide-y divide-white/[0.06] text-[13px]">
                  <div className="py-3 flex items-center justify-between">
                    <span className="text-zinc-400">Virtual IP</span>
                    <button
                      onClick={() => copyText("peer-vip", selectedPeer.virtualIp)}
                      className="font-mono text-zinc-100 hover:text-white inline-flex items-center gap-1.5"
                    >
                      <span>{selectedPeer.virtualIp}</span>
                      {copiedKey === "peer-vip" ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-zinc-500" />
                      )}
                    </button>
                  </div>

                  <div className="py-3 flex items-center justify-between">
                    <span className="text-zinc-400">Peer ID</span>
                    <button
                      onClick={() => copyText("peer-pid", selectedPeer.peerId)}
                      className="font-mono text-zinc-300 hover:text-white inline-flex items-center gap-1.5"
                    >
                      <span>{selectedPeer.peerId}</span>
                      {copiedKey === "peer-pid" ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-zinc-500" />
                      )}
                    </button>
                  </div>

                  <div className="py-3 flex items-center justify-between">
                    <span className="text-zinc-400">Latency</span>
                    <span className="font-mono text-zinc-200">
                      {selectedPeer.pingMs != null ? `${selectedPeer.pingMs} ms` : "—"}
                    </span>
                  </div>

                  <div className="py-3 flex items-center justify-between">
                    <span className="text-zinc-400">Traffic</span>
                    <span className="font-mono text-zinc-300">
                      {formatBytes(selectedPeer.rxBytes)} down •{" "}
                      {formatBytes(selectedPeer.txBytes)} up
                    </span>
                  </div>
                </div>

                {isHost && !selectedPeer.isHost && (
                  <div className="flex items-center gap-2.5 pt-2">
                    <button
                      onClick={() => {
                        void runAction(() => api.hostKickPeer(selectedPeer.peerId));
                        setFocus({ kind: "room" });
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-zinc-200"
                    >
                      <UserMinus className="w-3.5 h-3.5" />
                      <span>Kick</span>
                    </button>
                    <button
                      onClick={() => {
                        void runAction(() => api.hostBlockPeer(selectedPeer.peerId));
                        setFocus({ kind: "room" });
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/25 text-xs font-medium text-red-200"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      <span>Block</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {focus.kind === "controls" && isHost && network && (
              <div className="space-y-7">
                <div>
                  <h1 className="text-[28px] font-semibold tracking-tight text-zinc-100">
                    Room Controls
                  </h1>
                  <p className="text-[13px] text-zinc-400 mt-1">
                    Manage access, password, whitelist, and blocked peers live.
                  </p>
                </div>

                <div className="divide-y divide-white/[0.06] text-[13px]">
                  <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-zinc-100 font-medium">Password</div>
                      <div className="text-xs text-zinc-400">
                        {network.lobbyInfo.hasPassword ? "Protected" : "Open"}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="password"
                        value={newRoomPassword}
                        onChange={(e) => setNewRoomPassword(e.target.value)}
                        placeholder="New password"
                        className="px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/25"
                      />
                      <button
                        onClick={() => {
                          void runAction(async () => {
                            const res = await api.hostSetPassword(
                              newRoomPassword.trim() ? newRoomPassword : null,
                            );
                            setNewRoomPassword("");
                            return res;
                          });
                        }}
                        className="px-3 py-1.5 rounded-lg bg-zinc-100 text-zinc-950 text-xs font-medium"
                      >
                        Update
                      </button>
                      {network.lobbyInfo.hasPassword && (
                        <button
                          onClick={() => void runAction(() => api.hostSetPassword(null))}
                          className="px-3 py-1.5 rounded-lg bg-white/[0.06] text-zinc-300 text-xs"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="py-3.5 flex items-center justify-between">
                    <div>
                      <div className="text-zinc-100 font-medium">Lock Room</div>
                      <div className="text-xs text-zinc-400">Stop new joins</div>
                    </div>
                    <button
                      onClick={() =>
                        void runAction(() => api.hostSetLocked(!network.lobbyInfo.locked))
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-200"
                    >
                      {network.lobbyInfo.locked ? (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>Locked</span>
                        </>
                      ) : (
                        <>
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Unlocked</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="py-3.5 flex items-center justify-between">
                    <div>
                      <div className="text-zinc-100 font-medium">Whitelist Only</div>
                      <div className="text-xs text-zinc-400">
                        Restrict joins to listed Peer IDs
                      </div>
                    </div>
                    <button
                      onClick={() =>
                        void runAction(() =>
                          api.hostSetWhitelistOnly(!network.lobbyInfo.whitelistOnly),
                        )
                      }
                      className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-200"
                    >
                      {network.lobbyInfo.whitelistOnly ? "Enabled" : "Disabled"}
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="text-xs font-medium text-zinc-400">Whitelist</div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={whitelistInput}
                      onChange={(e) => setWhitelistInput(e.target.value)}
                      placeholder="pb_..."
                      className="flex-1 px-3 py-2 rounded-lg bg-white/[0.04] border border-white/[0.08] text-xs font-mono text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/25"
                    />
                    <button
                      onClick={() => {
                        if (!whitelistInput.trim()) return;
                        void runAction(async () => {
                          const res = await api.hostAddWhitelist(whitelistInput.trim());
                          setWhitelistInput("");
                          return res;
                        });
                      }}
                      className="px-3.5 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs text-zinc-200"
                    >
                      Add
                    </button>
                  </div>
                  {network.whitelist.map((pid) => (
                    <div
                      key={pid}
                      className="py-1.5 flex items-center justify-between text-xs"
                    >
                      <span className="font-mono text-zinc-300">{pid}</span>
                      <button
                        onClick={() => void runAction(() => api.hostRemoveWhitelist(pid))}
                        className="text-zinc-500 hover:text-zinc-200"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-medium text-zinc-400">Blocked</div>
                  {network.blocklist.length === 0 ? (
                    <div className="text-xs text-zinc-500">No blocked peers.</div>
                  ) : (
                    network.blocklist.map((entry) => (
                      <div
                        key={entry.peerId}
                        className="py-2 flex items-center justify-between text-xs"
                      >
                        <div>
                          <div className="text-zinc-200">{entry.displayName}</div>
                          <div className="font-mono text-zinc-500">{entry.peerId}</div>
                        </div>
                        <button
                          onClick={() =>
                            void runAction(() => api.hostUnblockPeer(entry.peerId))
                          }
                          className="px-2.5 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200"
                        >
                          Unblock
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {focus.kind === "settings" && state && (
              <div className="space-y-7">
                <div>
                  <h1 className="text-[28px] font-semibold tracking-tight text-zinc-100">
                    Settings
                  </h1>
                  <p className="text-[13px] text-zinc-400 mt-1">
                    Identity, Wintun virtual adapter driver, and NAT preferences.
                  </p>
                </div>

                <div className="divide-y divide-white/[0.06] text-[13px]">
                  <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-zinc-100 font-medium">Display Name</div>
                      <div className="text-xs text-zinc-400">Visible to peers</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={displayNameDraft}
                        onChange={(e) => setDisplayNameDraft(e.target.value)}
                        className="px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-xs text-zinc-100 focus:outline-none focus:border-white/25"
                      />
                      <button
                        onClick={() =>
                          void runAction(() => api.updateDisplayName(displayNameDraft))
                        }
                        className="px-3 py-1.5 rounded-lg bg-zinc-100 text-zinc-950 text-xs font-medium"
                      >
                        Save
                      </button>
                    </div>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-zinc-100 font-medium">Peer ID</div>
                      <div className="text-xs font-mono text-zinc-400">
                        {state.identity.peerId}
                      </div>
                    </div>
                    <button
                      onClick={() => copyText("settings-pid", state.identity.peerId)}
                      className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-200"
                    >
                      {copiedKey === "settings-pid" ? "Copied" : "Copy"}
                    </button>
                  </div>

                  <div className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-zinc-100 font-medium">Wintun Driver</div>
                      <div className="text-xs font-mono text-zinc-400 truncate max-w-[260px]">
                        {state.driver.wintunPath ?? "Not installed"}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => void runAction(api.pickWintunDll)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-200"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>Browse</span>
                      </button>
                      <button
                        disabled={downloadingWintun}
                        onClick={() => void handleDownloadWintun()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{downloadingWintun ? "Installing..." : "Install"}</span>
                      </button>
                    </div>
                  </div>

                  <div className="py-3.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-zinc-100 font-medium">Administrator Access</div>
                      <div className="text-xs text-zinc-400">
                        {state.driver.isAdmin ? "Elevated" : "Required to create Wintun NIC"}
                      </div>
                    </div>
                    {!state.driver.isAdmin && (
                      <button
                        onClick={() => void handleRelaunchAdmin()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-200"
                      >
                        <Shield className="w-3.5 h-3.5" />
                        <span>Restart as Admin</span>
                      </button>
                    )}
                  </div>

                  <label className="py-3.5 flex items-center justify-between cursor-pointer">
                    <div>
                      <div className="text-zinc-100 font-medium">Auto UPnP Port Mapping</div>
                      <div className="text-xs text-zinc-400">
                        Forward UDP port on router automatically
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={upnpDraft}
                      onChange={(e) => {
                        const val = e.target.checked;
                        setUpnpDraft(val);
                        void runAction(() =>
                          api.updateSettings(
                            stunDraft,
                            val,
                            Number(bindPortDraft) || 0,
                            state.settings.wintunDllPath ?? null,
                          ),
                        );
                      }}
                      className="accent-zinc-200"
                    />
                  </label>

                  <label className="py-3.5 flex items-center justify-between cursor-pointer">
                    <div>
                      <div className="text-zinc-100 font-medium">STUN Public IP</div>
                      <div className="text-xs text-zinc-400">
                        Discover external UDP address
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={stunDraft}
                      onChange={(e) => {
                        const val = e.target.checked;
                        setStunDraft(val);
                        void runAction(() =>
                          api.updateSettings(
                            val,
                            upnpDraft,
                            Number(bindPortDraft) || 0,
                            state.settings.wintunDllPath ?? null,
                          ),
                        );
                      }}
                      className="accent-zinc-200"
                    />
                  </label>

                  <div className="py-3.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-zinc-100 font-medium">UDP Host Port</div>
                      <div className="text-xs text-zinc-400">0 = Automatic</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={65535}
                        value={bindPortDraft}
                        onChange={(e) => setBindPortDraft(e.target.value)}
                        className="w-24 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-xs font-mono text-zinc-100 focus:outline-none focus:border-white/25"
                      />
                      <button
                        onClick={() =>
                          void runAction(() =>
                            api.updateSettings(
                              stunDraft,
                              upnpDraft,
                              Math.max(0, Math.min(65535, Number(bindPortDraft) || 0)),
                              state.settings.wintunDllPath ?? null,
                            ),
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-200"
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
