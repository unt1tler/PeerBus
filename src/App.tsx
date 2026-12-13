import { useCallback, useEffect, useMemo, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { api } from "./api";
import { CustomCheckbox, CustomSelect } from "./components";
import {
  IconAdd,
  IconBlock,
  IconCheck,
  IconClose,
  IconColumns,
  IconCopy,
  IconDownload,
  IconFolder,
  IconHistory,
  IconKick,
  IconLaptop,
  IconLink,
  IconLock,
  IconMinus,
  IconPanelClose,
  IconPanelOpen,
  IconPin,
  IconPlus,
  IconPower,
  IconSearch,
  IconShield,
  IconTrash,
  IconTuning,
  IconUnlock,
} from "./icons";
import type { AppStateSnapshot, ConnectedPeerInfo, RecentRoom } from "./types";

type NavSection = "active" | "host" | "join" | "recent" | "settings";
type CanvasFocus =
  | { kind: "room" }
  | { kind: "peer"; peerId: string }
  | { kind: "controls" }
  | { kind: "host" }
  | { kind: "join" }
  | { kind: "settings" };

const MAX_PEERS_OPTIONS = [
  { value: 2, label: "2 peers" },
  { value: 4, label: "4 peers" },
  { value: 8, label: "8 peers" },
  { value: 16, label: "16 peers" },
  { value: 32, label: "32 peers" },
  { value: 64, label: "64 peers" },
];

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

export default function App() {
  const [state, setState] = useState<AppStateSnapshot | null>(null);
  const [nav, setNav] = useState<NavSection>("host");
  const [focus, setFocus] = useState<CanvasFocus>({ kind: "host" });

  const [showNavPane, setShowNavPane] = useState(true);
  const [showListPane, setShowListPane] = useState(true);
  const [navWidth, setNavWidth] = useState(200);
  const [listWidth, setListWidth] = useState(224);
  const [resizingPane, setResizingPane] = useState<"nav" | "list" | null>(null);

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

  const startResize = (target: "nav" | "list", startX: number) => {
    const initial = target === "nav" ? navWidth : listWidth;
    setResizingPane(target);
    const onMove = (e: MouseEvent) => {
      const delta = e.clientX - startX;
      if (target === "nav") {
        setNavWidth(Math.max(168, Math.min(280, initial + delta)));
      } else {
        setListWidth(Math.max(180, Math.min(320, initial + delta)));
      }
    };
    const onUp = () => {
      setResizingPane(null);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.style.cursor = "";
    };
    document.body.style.cursor = "col-resize";
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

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
    <div className="relative h-screen w-screen flex overflow-hidden bg-[#24252a]/45 text-zinc-100 select-none font-normal">
      <div
        onMouseDown={() => void appWindow.startResizeDragging("West")}
        className="fixed left-0 top-1 bottom-1 w-1 z-50 cursor-ew-resize"
      />
      <div
        onMouseDown={() => void appWindow.startResizeDragging("East")}
        className="fixed right-0 top-9 bottom-1 w-1 z-50 cursor-ew-resize"
      />
      <div
        onMouseDown={() => void appWindow.startResizeDragging("South")}
        className="fixed left-1 right-1 bottom-0 h-1 z-50 cursor-ns-resize"
      />
      <div
        onMouseDown={() => void appWindow.startResizeDragging("SouthWest")}
        className="fixed left-0 bottom-0 w-2 h-2 z-50 cursor-nesw-resize"
      />
      <div
        onMouseDown={() => void appWindow.startResizeDragging("SouthEast")}
        className="fixed right-0 bottom-0 w-2 h-2 z-50 cursor-nwse-resize"
      />

      <aside
        style={{
          width: showNavPane ? navWidth : 0,
          transition:
            resizingPane === "nav"
              ? "none"
              : "width 210ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
        className={`relative shrink-0 flex flex-col justify-between overflow-hidden ${
          showNavPane ? "" : "pointer-events-none"
        }`}
      >
        <div style={{ width: navWidth }} className="flex flex-col min-h-0 flex-1">
          <div
            data-tauri-drag-region
            className="h-10 px-3 flex items-center justify-between"
          >
            <span className="px-2.5 text-[13px] text-zinc-100 pointer-events-none">
              PeerBus
            </span>
            <button
              onClick={() => setShowNavPane(false)}
              className="p-1.5 rounded-[6px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] transition-colors"
              title="Hide sidebar"
            >
              <IconPanelClose className="w-[15px] h-[15px]" />
            </button>
          </div>

          <div className="px-3 pb-2.5">
            <div className="h-[27px] px-2.5 flex items-center gap-2 rounded-[7px] bg-white/[0.07]">
              <IconSearch className="w-[14px] h-[14px] text-zinc-400 shrink-0" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search..."
                className="w-full bg-transparent text-[12px] text-zinc-100 placeholder-zinc-400/80 focus:outline-none"
              />
            </div>
          </div>

          <nav className="px-3 space-y-1">
            {network && (
              <button
                onClick={() => {
                  setNav("active");
                  setFocus({ kind: "room" });
                }}
                className={`w-full h-[29px] px-2.5 flex items-center justify-between rounded-[7px] text-[13px] transition-colors ${
                  nav === "active"
                    ? "bg-white/[0.13] text-white"
                    : "text-zinc-300/90 hover:bg-white/[0.06]"
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <IconPin className="w-[15px] h-[15px] shrink-0" />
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
              className={`w-full h-[29px] px-2.5 flex items-center justify-between rounded-[7px] text-[13px] transition-colors ${
                nav === "host"
                  ? "bg-white/[0.13] text-white"
                  : "text-zinc-300/90 hover:bg-white/[0.06]"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <IconAdd className="w-[15px] h-[15px] shrink-0" />
                <span>Host Room</span>
              </span>
            </button>

            <button
              onClick={() => {
                setNav("join");
                setFocus({ kind: "join" });
              }}
              className={`w-full h-[29px] px-2.5 flex items-center justify-between rounded-[7px] text-[13px] transition-colors ${
                nav === "join"
                  ? "bg-white/[0.13] text-white"
                  : "text-zinc-300/90 hover:bg-white/[0.06]"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <IconLink className="w-[15px] h-[15px] shrink-0" />
                <span>Join Room</span>
              </span>
            </button>

            <button
              onClick={() => setNav("recent")}
              className={`w-full h-[29px] px-2.5 flex items-center justify-between rounded-[7px] text-[13px] transition-colors ${
                nav === "recent"
                  ? "bg-white/[0.13] text-white"
                  : "text-zinc-300/90 hover:bg-white/[0.06]"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <IconHistory className="w-[15px] h-[15px] shrink-0" />
                <span>Recent</span>
              </span>
              {state && state.recentRooms.length > 0 && (
                <span className="text-[11px] text-zinc-400">
                  {state.recentRooms.length}
                </span>
              )}
            </button>
          </nav>

          <div className="mt-4 px-5 flex items-center justify-between text-[11px] text-zinc-400/80">
            <span>Network</span>
            <button
              onClick={() => {
                setNav("host");
                setFocus({ kind: "host" });
              }}
              className="p-0.5 rounded hover:text-zinc-200 hover:bg-white/[0.08] transition-colors"
              title="New Room"
            >
              <IconPlus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-1.5 px-3 space-y-1 overflow-y-auto flex-1">
            <button
              onClick={() => {
                setNav("settings");
                setFocus({ kind: "settings" });
              }}
              className={`w-full h-[29px] px-2.5 flex items-center justify-between rounded-[7px] text-[13px] transition-colors ${
                nav === "settings"
                  ? "bg-white/[0.13] text-white"
                  : "text-zinc-300/90 hover:bg-white/[0.06]"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <IconTuning className="w-[15px] h-[15px] shrink-0" />
                <span>Settings</span>
              </span>
            </button>

            {filteredRecent.slice(0, 7).map((room) => (
              <button
                key={room.lobbyId}
                onClick={() => loadRecentRoom(room)}
                className="w-full h-[29px] px-2.5 flex items-center justify-between rounded-[7px] text-[13px] text-zinc-300/85 hover:bg-white/[0.06] transition-colors"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <IconLaptop className="w-[15px] h-[15px] text-zinc-400 shrink-0" />
                  <span className="truncate">{room.name}</span>
                </span>
                <span className="text-[11px] text-zinc-400/80 capitalize">
                  {room.role}
                </span>
              </button>
            ))}
          </div>

          <div className="h-9 px-5 border-t border-white/[0.06] flex items-center justify-between gap-2 text-[11px]">
            <button
              onClick={() =>
                state?.identity.peerId && copyText("self-id", state.identity.peerId)
              }
              className="text-zinc-300/85 hover:text-white truncate transition-colors inline-flex items-center gap-1"
              title={
                state?.identity.peerId
                  ? `Copy Peer ID (${state.identity.peerId})`
                  : undefined
              }
            >
              {copiedKey === "self-id" ? (
                <>
                  <IconCheck className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span>Copied ID</span>
                </>
              ) : (
                <span>{state?.identity.displayName ?? "Player"}</span>
              )}
            </button>
            <span className="flex items-center gap-1.5 text-zinc-400 font-mono shrink-0">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  online ? "bg-emerald-400" : "bg-zinc-500/70"
                }`}
              />
              <span>{online ? network?.virtualIp : "Offline"}</span>
            </span>
          </div>
        </div>

        {showNavPane && (
          <div
            onMouseDown={(e) => startResize("nav", e.clientX)}
            className="absolute top-0 right-0 bottom-0 w-1.5 cursor-col-resize border-r border-white/[0.07] hover:border-white/25 transition-colors z-20"
          />
        )}
      </aside>

      <section
        style={{
          width: showListPane ? listWidth : 0,
          transition:
            resizingPane === "list"
              ? "none"
              : "width 210ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
        className={`relative shrink-0 flex flex-col bg-black/[0.06] overflow-hidden ${
          showListPane ? "" : "pointer-events-none"
        }`}
      >
        <div style={{ width: listWidth }} className="flex flex-col flex-1 min-h-0">
          <div
            data-tauri-drag-region
            className="h-10 px-3.5 flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {!showNavPane && (
                <button
                  onClick={() => setShowNavPane(true)}
                  className="p-1.5 rounded-[6px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] transition-colors shrink-0"
                  title="Show sidebar"
                >
                  <IconPanelOpen className="w-[15px] h-[15px]" />
                </button>
              )}
              <span className="text-[13px] text-zinc-100 truncate pointer-events-none">
                {listPaneTitle}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => {
                  if (network && isHost && network.inviteTicket) {
                    copyText("invite-plus", network.inviteTicket);
                  } else {
                    setNav("host");
                    setFocus({ kind: "host" });
                  }
                }}
                className="w-6 h-6 rounded-full bg-white/[0.08] hover:bg-white/[0.15] flex items-center justify-center text-zinc-200 transition-colors"
                title={network && isHost ? "Copy Invite" : "New Room"}
              >
                {copiedKey === "invite-plus" ? (
                  <IconCheck className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <IconPlus className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                onClick={() => setShowListPane(false)}
                className="w-6 h-6 rounded-[6px] hover:bg-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-zinc-100 transition-colors"
                title="Hide list panel"
              >
                <IconClose className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="px-3 pb-3 space-y-1.5 overflow-y-auto flex-1 flex flex-col">
            {nav === "active" && network && (
              <>
                <button
                  onClick={() => setFocus({ kind: "room" })}
                  className={`w-full text-left px-3 py-2 rounded-[8px] transition-colors ${
                    focus.kind === "room"
                      ? "bg-white/[0.13] text-white"
                      : "hover:bg-white/[0.06] text-zinc-200"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] truncate">{network.roomName}</span>
                    <IconPin className="w-[15px] h-[15px] text-zinc-300 shrink-0" />
                  </div>
                  <div className="text-[11px] text-zinc-300/80 mt-0.5 font-mono">
                    {network.virtualIp} • {network.peers.length} online
                  </div>
                </button>

                {isHost && (
                  <button
                    onClick={() => setFocus({ kind: "controls" })}
                    className={`w-full text-left px-3 py-2 rounded-[8px] transition-colors ${
                      focus.kind === "controls"
                        ? "bg-white/[0.13] text-white"
                        : "hover:bg-white/[0.06] text-zinc-200"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px]">Room Controls</span>
                      <IconTuning className="w-[15px] h-[15px] text-zinc-400" />
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-0.5">
                      {network.lobbyInfo.locked ? "Locked" : "Open"} •{" "}
                      {network.lobbyInfo.hasPassword ? "Password" : "No password"}
                    </div>
                  </button>
                )}

                <div className="pt-2 px-1 text-[11px] text-zinc-400/90">Peers</div>

                {filteredPeers.map((peer) => {
                  const active = focus.kind === "peer" && focus.peerId === peer.peerId;
                  return (
                    <button
                      key={peer.peerId}
                      onClick={() => setFocus({ kind: "peer", peerId: peer.peerId })}
                      className={`w-full text-left px-3 py-2 rounded-[8px] transition-colors ${
                        active
                          ? "bg-white/[0.13] text-white"
                          : "hover:bg-white/[0.06] text-zinc-200"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] truncate">{peer.displayName}</span>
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
                {filteredRecent.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center px-4 text-center text-[11.5px] leading-relaxed text-zinc-400/75">
                    No active or saved rooms. Use the sidebar to host or join.
                  </div>
                ) : (
                  filteredRecent.map((room) => (
                    <div
                      key={room.lobbyId}
                      onClick={() => loadRecentRoom(room)}
                      className="group cursor-pointer px-2.5 py-1.5 rounded-[7px] hover:bg-white/[0.06] transition-colors flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[12.5px] text-zinc-100 truncate">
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
                        <IconTrash className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </>
            )}

            {nav === "recent" && (
              <>
                {filteredRecent.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center px-4 text-center text-[11.5px] text-zinc-400/75">
                    No recent rooms yet.
                  </div>
                ) : (
                  filteredRecent.map((room) => (
                    <div
                      key={room.lobbyId}
                      onClick={() => loadRecentRoom(room)}
                      className="group cursor-pointer px-2.5 py-1.5 rounded-[7px] hover:bg-white/[0.07] transition-colors flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[12.5px] text-zinc-100 truncate">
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
                        <IconTrash className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </>
            )}

            {nav === "settings" && (
              <button
                onClick={() => setFocus({ kind: "settings" })}
                className="w-full text-left px-2.5 py-1.5 rounded-[7px] bg-white/[0.12] text-white"
              >
                <div className="text-[12.5px]">Identity & Network</div>
                <div className="text-[11px] text-zinc-300/80 mt-0.5">
                  Driver, UPnP, STUN, ports
                </div>
              </button>
            )}
          </div>
        </div>

        {showListPane && (
          <div
            onMouseDown={(e) => startResize("list", e.clientX)}
            className="absolute top-0 right-0 bottom-0 w-1.5 cursor-col-resize hover:bg-white/[0.12] transition-colors z-20"
          />
        )}
      </section>

      <main
        className={`flex-1 min-w-0 bg-[#26252A] flex flex-col overflow-hidden transition-[border-radius] duration-200 ${
          showNavPane || showListPane ? "rounded-l-[12px] border-l border-white/[0.06]" : ""
        }`}
      >
        <header
          data-tauri-drag-region
          className="h-10 shrink-0 flex items-start justify-between pl-4"
        >
          <div className="h-10 flex items-center gap-1 min-w-0 overflow-hidden">
            {!showNavPane && !showListPane && (
              <button
                onClick={() => setShowNavPane(true)}
                className="p-1.5 rounded-[6px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] transition-colors shrink-0"
                title="Show sidebar"
              >
                <IconPanelOpen className="w-[15px] h-[15px]" />
              </button>
            )}
            {!showListPane && (
              <button
                onClick={() => setShowListPane(true)}
                className="p-1.5 rounded-[6px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] transition-colors shrink-0"
                title="Show list panel"
              >
                <IconColumns className="w-[15px] h-[15px]" />
              </button>
            )}
            {network && (
              <div className="ml-1 flex items-center gap-1 text-[11px] truncate">
                <button
                  onClick={() => copyText("pill-ip", network.virtualIp)}
                  className="px-2 py-1 rounded-md font-mono text-zinc-300 hover:text-white hover:bg-white/[0.06] transition-colors flex items-center gap-1 shrink-0"
                  title="Copy Virtual IP"
                >
                  <span>{network.virtualIp}</span>
                  {copiedKey === "pill-ip" && (
                    <IconCheck className="w-3 h-3 text-emerald-400" />
                  )}
                </button>
                {isHost && network.inviteTicket && (
                  <button
                    onClick={() => copyText("pill-invite", network.inviteTicket!)}
                    className="px-2 py-1 rounded-md text-zinc-300 hover:text-white hover:bg-white/[0.06] transition-colors flex items-center gap-1 shrink-0"
                  >
                    {copiedKey === "pill-invite" ? (
                      <IconCheck className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <IconCopy className="w-3 h-3 text-zinc-400" />
                    )}
                    <span>{copiedKey === "pill-invite" ? "Copied" : "Invite"}</span>
                  </button>
                )}
                <button
                  disabled={busy}
                  onClick={() => void runAction(api.leaveNetwork)}
                  className="px-2 py-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors flex items-center gap-1 shrink-0"
                >
                  <IconPower className="w-3 h-3" />
                  <span>{isHost ? "Stop" : "Leave"}</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex items-stretch h-[34px] shrink-0">
            <button
              onClick={() => void appWindow.minimize()}
              className="w-[46px] flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] transition-colors"
              title="Minimize"
            >
              <IconMinus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => void appWindow.toggleMaximize()}
              className="w-[46px] flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] transition-colors"
              title="Maximize"
            >
              <span className="w-[9px] h-[9px] border border-current rounded-[1.5px]" />
            </button>
            <button
              onClick={() => void appWindow.close()}
              className="w-[46px] flex items-center justify-center text-zinc-300 hover:text-white hover:bg-[#c42b1c] transition-colors"
              title="Close"
            >
              <IconClose className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-6 sm:px-9 pt-4 pb-10">
          <div key={focus.kind} className="panel-enter w-full max-w-[520px] space-y-5">
            {error && (
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[7px] bg-[#452227] border border-[#6e343c] text-xs text-[#f8d7da]">
                <span className="min-w-0 break-words">{error}</span>
                <button
                  onClick={() => setError(null)}
                  className="text-[#f8d7da]/80 hover:text-white shrink-0"
                >
                  <IconClose className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {focus.kind === "host" && (
              <form onSubmit={handleHost} className="space-y-4">
                <div>
                  <h1 className="text-[22px] font-medium tracking-[-0.02em] text-zinc-100 leading-tight">
                    Host a Room
                  </h1>
                  <p className="text-[12px] text-zinc-400 mt-1">
                    Start a private peer-to-peer virtual LAN and share the invite.
                  </p>
                </div>

                {state && (!state.driver.wintunFound || !state.driver.isAdmin) && (
                  <div className="flex flex-wrap items-center justify-between gap-2.5 py-2 px-3 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-xs text-zinc-300">
                    <span className="min-w-0">
                      {!state.driver.wintunFound
                        ? "Wintun driver required for game LAN routing."
                        : "Run as Administrator to attach the virtual adapter."}
                    </span>
                    {!state.driver.wintunFound ? (
                      <button
                        type="button"
                        disabled={downloadingWintun}
                        onClick={() => void handleDownloadWintun()}
                        className="h-7 px-2.5 rounded-[6px] bg-zinc-100 hover:bg-white text-zinc-950 shrink-0"
                      >
                        {downloadingWintun ? "Installing..." : "Install Wintun"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleRelaunchAdmin()}
                        className="h-7 px-2.5 rounded-[6px] bg-zinc-100 hover:bg-white text-zinc-950 shrink-0"
                      >
                        Restart as Admin
                      </button>
                    )}
                  </div>
                )}

                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">Room Name</label>
                    <input
                      type="text"
                      value={hostName}
                      onChange={(e) => setHostName(e.target.value)}
                      placeholder={`${state?.identity.displayName ?? "My"}'s Room`}
                      className="w-full h-[30px] px-3 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-[12.5px] text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/25"
                    />
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <div className="flex-1 min-w-[150px]">
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        Password (Optional)
                      </label>
                      <input
                        type="password"
                        value={hostPassword}
                        onChange={(e) => setHostPassword(e.target.value)}
                        placeholder="Open"
                        className="w-full h-[30px] px-3 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-[12.5px] text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/25"
                      />
                    </div>
                    <div className="flex-1 min-w-[130px]">
                      <label className="block text-[11px] text-zinc-400 mb-1">Max Peers</label>
                      <CustomSelect
                        value={hostMaxPlayers}
                        options={MAX_PEERS_OPTIONS}
                        onChange={setHostMaxPlayers}
                      />
                    </div>
                  </div>

                  <div
                    onClick={() => setHostWhitelistOnly((v) => !v)}
                    className="flex items-center justify-between pt-0.5 cursor-pointer"
                  >
                    <span className="text-[12.5px] text-zinc-300">Whitelist only</span>
                    <CustomCheckbox
                      checked={hostWhitelistOnly}
                      onChange={setHostWhitelistOnly}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="h-[30px] px-4 rounded-[7px] bg-zinc-100 hover:bg-white text-zinc-950 text-[12px] disabled:opacity-50 transition-colors"
                >
                  {busy ? "Starting..." : "Create Room"}
                </button>
              </form>
            )}

            {focus.kind === "join" && (
              <form onSubmit={handleJoin} className="space-y-4">
                <div>
                  <h1 className="text-[22px] font-medium tracking-[-0.02em] text-zinc-100 leading-tight">
                    Join a Room
                  </h1>
                  <p className="text-[12px] text-zinc-400 mt-1">
                    Paste a <span className="font-mono text-zinc-300">pb1:</span> invite code from the host.
                  </p>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">Invite Code</label>
                    <textarea
                      value={joinInvite}
                      onChange={(e) => setJoinInvite(e.target.value)}
                      placeholder="pb1:eyJ..."
                      className="w-full h-[60px] px-3 py-2 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-xs font-mono text-zinc-100 placeholder-zinc-500 resize-none focus:outline-none focus:border-white/25"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      Password (If Required)
                    </label>
                    <input
                      type="password"
                      value={joinPassword}
                      onChange={(e) => setJoinPassword(e.target.value)}
                      placeholder="Room password"
                      className="w-full h-[30px] px-3 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-[12.5px] text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/25"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="h-[30px] px-4 rounded-[7px] bg-zinc-100 hover:bg-white text-zinc-950 text-[12px] disabled:opacity-50 transition-colors"
                >
                  {busy ? "Connecting..." : "Join Room"}
                </button>
              </form>
            )}

            {focus.kind === "room" && network && (
              <div className="space-y-5">
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="text-[22px] font-medium tracking-[-0.02em] text-zinc-100 leading-tight">
                      {network.roomName}
                    </h1>
                    {network.lobbyInfo.locked && (
                      <IconLock className="w-4 h-4 text-zinc-400" />
                    )}
                  </div>
                  <p className="text-[12px] text-zinc-400 mt-1 flex flex-wrap items-center gap-2">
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
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[7px] bg-[#452227] border border-[#6e343c] text-xs text-[#f8d7da]">
                    <span>
                      Disconnected: {network.disconnectReason ?? "Connection closed"}
                    </span>
                    <button
                      onClick={() => void runAction(api.leaveNetwork)}
                      className="h-7 px-2.5 rounded bg-[#5c2c33] hover:bg-[#6d353d] text-white shrink-0"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                {state?.driver.nicMode === "userspace" && state.driver.nicNote && (
                  <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-xs text-zinc-300">
                    <span>{state.driver.nicNote}</span>
                    {!state.driver.wintunFound ? (
                      <button
                        disabled={downloadingWintun}
                        onClick={() => void handleDownloadWintun()}
                        className="h-7 px-2.5 rounded-[6px] bg-zinc-100 text-zinc-950 shrink-0"
                      >
                        {downloadingWintun ? "Installing..." : "Install Wintun"}
                      </button>
                    ) : (
                      !state.driver.isAdmin && (
                        <button
                          onClick={() => void handleRelaunchAdmin()}
                          className="h-7 px-2.5 rounded-[6px] bg-zinc-100 text-zinc-950 shrink-0"
                        >
                          Restart as Admin
                        </button>
                      )
                    )}
                  </div>
                )}

                {isHost && network.inviteTicket && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-zinc-400">Invite Code</div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 h-[30px] px-3 flex items-center rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-xs font-mono text-zinc-300 truncate">
                        {network.inviteTicket}
                      </code>
                      <button
                        onClick={() => copyText("room-invite", network.inviteTicket!)}
                        className="h-[30px] px-3.5 rounded-[7px] bg-zinc-100 hover:bg-white text-zinc-950 text-xs shrink-0 inline-flex items-center gap-1.5"
                      >
                        {copiedKey === "room-invite" ? (
                          <>
                            <IconCheck className="w-3.5 h-3.5" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <span>Copy</span>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="text-[11px] text-zinc-400">Online Peers</div>
                  <div className="divide-y divide-white/[0.06]">
                    {network.peers.map((peer) => (
                      <div
                        key={peer.peerId}
                        onClick={() => setFocus({ kind: "peer", peerId: peer.peerId })}
                        className="py-2 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/[0.03] px-1 rounded transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                          <span className="text-[12.5px] text-zinc-100 truncate">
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
              <div className="space-y-5">
                <div>
                  <h1 className="text-[22px] font-medium tracking-[-0.02em] text-zinc-100 leading-tight">
                    {selectedPeer.displayName}
                  </h1>
                  <p className="text-[12px] text-zinc-400 mt-1">
                    {selectedPeer.isHost ? "Room Host" : "Connected Peer"} •{" "}
                    {formatNatPath(selectedPeer.natPath)}
                  </p>
                </div>

                <div className="divide-y divide-white/[0.06] text-[12.5px]">
                  <div className="py-2.5 flex items-center justify-between gap-2">
                    <span className="text-zinc-400">Virtual IP</span>
                    <button
                      onClick={() => copyText("peer-vip", selectedPeer.virtualIp)}
                      className="font-mono text-zinc-100 hover:text-white inline-flex items-center gap-1.5"
                    >
                      <span>{selectedPeer.virtualIp}</span>
                      {copiedKey === "peer-vip" ? (
                        <IconCheck className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <IconCopy className="w-3.5 h-3.5 text-zinc-500" />
                      )}
                    </button>
                  </div>

                  <div className="py-2.5 flex items-center justify-between gap-2">
                    <span className="text-zinc-400 shrink-0">Peer ID</span>
                    <button
                      onClick={() => copyText("peer-pid", selectedPeer.peerId)}
                      className="font-mono text-zinc-300 hover:text-white inline-flex items-center gap-1.5 min-w-0 truncate"
                    >
                      <span className="truncate">{selectedPeer.peerId}</span>
                      {copiedKey === "peer-pid" ? (
                        <IconCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : (
                        <IconCopy className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                      )}
                    </button>
                  </div>

                  <div className="py-2.5 flex items-center justify-between">
                    <span className="text-zinc-400">Latency</span>
                    <span className="font-mono text-zinc-200">
                      {selectedPeer.pingMs != null ? `${selectedPeer.pingMs} ms` : "—"}
                    </span>
                  </div>

                  <div className="py-2.5 flex items-center justify-between">
                    <span className="text-zinc-400">Traffic</span>
                    <span className="font-mono text-zinc-300">
                      {formatBytes(selectedPeer.rxBytes)} down •{" "}
                      {formatBytes(selectedPeer.txBytes)} up
                    </span>
                  </div>
                </div>

                {isHost && !selectedPeer.isHost && (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      onClick={() => {
                        void runAction(() => api.hostKickPeer(selectedPeer.peerId));
                        setFocus({ kind: "room" });
                      }}
                      className="h-[30px] inline-flex items-center gap-1.5 px-3.5 rounded-[7px] bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-zinc-200"
                    >
                      <IconKick className="w-3.5 h-3.5" />
                      <span>Kick</span>
                    </button>
                    <button
                      onClick={() => {
                        void runAction(() => api.hostBlockPeer(selectedPeer.peerId));
                        setFocus({ kind: "room" });
                      }}
                      className="h-[30px] inline-flex items-center gap-1.5 px-3.5 rounded-[7px] bg-[#452227] hover:bg-[#572b31] border border-[#6e343c] text-xs text-[#f8d7da]"
                    >
                      <IconBlock className="w-3.5 h-3.5" />
                      <span>Block</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {focus.kind === "controls" && isHost && network && (
              <div className="space-y-5">
                <div>
                  <h1 className="text-[22px] font-medium tracking-[-0.02em] text-zinc-100 leading-tight">
                    Room Controls
                  </h1>
                  <p className="text-[12px] text-zinc-400 mt-1">
                    Manage access, password, whitelist, and blocked peers live.
                  </p>
                </div>

                <div className="divide-y divide-white/[0.06] text-[12.5px]">
                  <div className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-zinc-100">Password</div>
                      <div className="text-xs text-zinc-400">
                        {network.lobbyInfo.hasPassword ? "Protected" : "Open"}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="password"
                        value={newRoomPassword}
                        onChange={(e) => setNewRoomPassword(e.target.value)}
                        placeholder="New password"
                        className="h-[30px] px-3 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/25"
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
                        className="h-[30px] px-3 rounded-[7px] bg-zinc-100 hover:bg-white text-zinc-950 text-xs"
                      >
                        Update
                      </button>
                      {network.lobbyInfo.hasPassword && (
                        <button
                          onClick={() => void runAction(() => api.hostSetPassword(null))}
                          className="h-[30px] px-3 rounded-[7px] bg-white/[0.06] hover:bg-white/[0.1] text-zinc-300 text-xs"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="py-3 flex items-center justify-between">
                    <div>
                      <div className="text-zinc-100">Lock Room</div>
                      <div className="text-xs text-zinc-400">Stop new joins</div>
                    </div>
                    <button
                      onClick={() =>
                        void runAction(() => api.hostSetLocked(!network.lobbyInfo.locked))
                      }
                      className="h-[30px] inline-flex items-center gap-1.5 px-3 rounded-[7px] bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-200"
                    >
                      {network.lobbyInfo.locked ? (
                        <>
                          <IconLock className="w-3.5 h-3.5" />
                          <span>Locked</span>
                        </>
                      ) : (
                        <>
                          <IconUnlock className="w-3.5 h-3.5" />
                          <span>Unlocked</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div
                    onClick={() =>
                      void runAction(() =>
                        api.hostSetWhitelistOnly(!network.lobbyInfo.whitelistOnly),
                      )
                    }
                    className="py-3 flex items-center justify-between cursor-pointer"
                  >
                    <div>
                      <div className="text-zinc-100">Whitelist Only</div>
                      <div className="text-xs text-zinc-400">
                        Restrict joins to listed Peer IDs
                      </div>
                    </div>
                    <CustomCheckbox
                      checked={network.lobbyInfo.whitelistOnly}
                      onChange={(next) =>
                        void runAction(() => api.hostSetWhitelistOnly(next))
                      }
                    />
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="text-[11px] text-zinc-400">Whitelist</div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={whitelistInput}
                      onChange={(e) => setWhitelistInput(e.target.value)}
                      placeholder="pb_..."
                      className="flex-1 h-[30px] px-3 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-xs font-mono text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/25"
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
                      className="h-[30px] px-3.5 rounded-[7px] bg-white/[0.07] hover:bg-white/[0.12] text-xs text-zinc-200"
                    >
                      Add
                    </button>
                  </div>
                  {network.whitelist.map((pid) => (
                    <div
                      key={pid}
                      className="py-1 flex items-center justify-between text-xs gap-2"
                    >
                      <span className="font-mono text-zinc-300 truncate">{pid}</span>
                      <button
                        onClick={() => void runAction(() => api.hostRemoveWhitelist(pid))}
                        className="text-zinc-500 hover:text-zinc-200 shrink-0"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] text-zinc-400">Blocked</div>
                  {network.blocklist.length === 0 ? (
                    <div className="text-xs text-zinc-500">No blocked peers.</div>
                  ) : (
                    network.blocklist.map((entry) => (
                      <div
                        key={entry.peerId}
                        className="py-1.5 flex items-center justify-between text-xs gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-zinc-200 truncate">{entry.displayName}</div>
                          <div className="font-mono text-zinc-500 truncate">{entry.peerId}</div>
                        </div>
                        <button
                          onClick={() =>
                            void runAction(() => api.hostUnblockPeer(entry.peerId))
                          }
                          className="h-7 px-2.5 rounded-[6px] bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 shrink-0"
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
              <div className="space-y-5">
                <div>
                  <h1 className="text-[22px] font-medium tracking-[-0.02em] text-zinc-100 leading-tight">
                    Settings
                  </h1>
                  <p className="text-[12px] text-zinc-400 mt-1">
                    Identity, Wintun virtual adapter driver, and NAT preferences.
                  </p>
                </div>

                <div className="divide-y divide-white/[0.06] text-[12.5px]">
                  <div className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-zinc-100">Display Name</div>
                      <div className="text-xs text-zinc-400">Visible to peers</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={displayNameDraft}
                        onChange={(e) => setDisplayNameDraft(e.target.value)}
                        className="h-[30px] px-3 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-xs text-zinc-100 focus:outline-none focus:border-white/25"
                      />
                      <button
                        onClick={() =>
                          void runAction(() => api.updateDisplayName(displayNameDraft))
                        }
                        className="h-[30px] px-3 rounded-[7px] bg-zinc-100 hover:bg-white text-zinc-950 text-xs"
                      >
                        Save
                      </button>
                    </div>
                  </div>

                  <div className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-zinc-100">Peer ID</div>
                      <div className="text-xs font-mono text-zinc-400 truncate">
                        {state.identity.peerId}
                      </div>
                    </div>
                    <button
                      onClick={() => copyText("settings-pid", state.identity.peerId)}
                      className="h-[30px] px-3 rounded-[7px] bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-200 inline-flex items-center gap-1.5 shrink-0"
                    >
                      {copiedKey === "settings-pid" ? (
                        <>
                          <IconCheck className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <span>Copy</span>
                      )}
                    </button>
                  </div>

                  <div className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-zinc-100">Wintun Driver</div>
                      <div className="text-xs font-mono text-zinc-400 truncate max-w-[240px]">
                        {state.driver.wintunPath ?? "Not installed"}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => void runAction(api.pickWintunDll)}
                        className="h-[30px] inline-flex items-center gap-1.5 px-3 rounded-[7px] bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-200"
                      >
                        <IconFolder className="w-3.5 h-3.5" />
                        <span>Browse</span>
                      </button>
                      <button
                        disabled={downloadingWintun}
                        onClick={() => void handleDownloadWintun()}
                        className="h-[30px] inline-flex items-center gap-1.5 px-3 rounded-[7px] bg-zinc-100 hover:bg-white text-zinc-950 text-xs disabled:opacity-50"
                      >
                        <IconDownload className="w-3.5 h-3.5" />
                        <span>{downloadingWintun ? "Installing..." : "Install"}</span>
                      </button>
                    </div>
                  </div>

                  <div className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-zinc-100">Administrator Access</div>
                      <div className="text-xs text-zinc-400">
                        {state.driver.isAdmin ? "Elevated" : "Required to create Wintun NIC"}
                      </div>
                    </div>
                    {!state.driver.isAdmin && (
                      <button
                        onClick={() => void handleRelaunchAdmin()}
                        className="h-[30px] inline-flex items-center gap-1.5 px-3 rounded-[7px] bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-200"
                      >
                        <IconShield className="w-3.5 h-3.5" />
                        <span>Restart as Admin</span>
                      </button>
                    )}
                  </div>

                  <div
                    onClick={() => {
                      const val = !upnpDraft;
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
                    className="py-3 flex items-center justify-between cursor-pointer"
                  >
                    <div>
                      <div className="text-zinc-100">Auto UPnP Port Mapping</div>
                      <div className="text-xs text-zinc-400">
                        Forward UDP port on router automatically
                      </div>
                    </div>
                    <CustomCheckbox
                      checked={upnpDraft}
                      onChange={(val) => {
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
                    />
                  </div>

                  <div
                    onClick={() => {
                      const val = !stunDraft;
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
                    className="py-3 flex items-center justify-between cursor-pointer"
                  >
                    <div>
                      <div className="text-zinc-100">STUN Public IP</div>
                      <div className="text-xs text-zinc-400">
                        Discover external UDP address
                      </div>
                    </div>
                    <CustomCheckbox
                      checked={stunDraft}
                      onChange={(val) => {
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
                    />
                  </div>

                  <div className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-zinc-100">UDP Host Port</div>
                      <div className="text-xs text-zinc-400">0 = Automatic</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={65535}
                        value={bindPortDraft}
                        onChange={(e) => setBindPortDraft(e.target.value)}
                        className="w-20 h-[30px] px-3 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-xs font-mono text-zinc-100 focus:outline-none focus:border-white/25"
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
                        className="h-[30px] px-3 rounded-[7px] bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-200"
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
