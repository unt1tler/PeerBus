import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { api } from "./api";
import {
  ConfirmModal,
  CustomCheckbox,
  CustomSelect,
  FadeScroll,
  PaneContextMenu,
  PeerContextMenu,
  RoomContextMenu,
  TopPillToast,
  type ToastNotice,
} from "./components";
import {
  IconAdd,
  IconBlock,
  IconCheck,
  IconClose,
  IconColumns,
  IconColumnsClosed,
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
import type {
  ActiveNetworkView,
  AppSettings,
  AppStateSnapshot,
  ConnectedPeerInfo,
  RecentRoom,
} from "./types";

type NavSection = "active" | "host" | "join" | "recent" | "settings";
type SettingsTab = "identity" | "driver" | "network" | "appearance" | "discord";
type CanvasFocus =
  | { kind: "room" }
  | { kind: "peer"; peerId: string }
  | { kind: "controls" }
  | { kind: "host" }
  | { kind: "join" }
  | { kind: "settings"; tab: SettingsTab };

type ModalPrompt =
  | { kind: "kick"; peer: ConnectedPeerInfo }
  | { kind: "block"; peer: ConnectedPeerInfo }
  | { kind: "regenIdentity" }
  | { kind: "discordPassword"; inviteCode: string; lobbyId: string }
  | null;

const MAX_PEERS_OPTIONS = [
  { value: 2, label: "2 peers" },
  { value: 4, label: "4 peers" },
  { value: 8, label: "8 peers" },
  { value: 16, label: "16 peers" },
  { value: 32, label: "32 peers" },
  { value: 64, label: "64 peers" },
];

const TOAST_DURATION_OPTIONS = [
  { value: 2000, label: "2 seconds" },
  { value: 3500, label: "3.5 seconds" },
  { value: 5000, label: "5 seconds" },
  { value: 8000, label: "8 seconds" },
];

const SETTINGS_TABS: { id: SettingsTab; label: string; subtitle: string }[] = [
  { id: "identity", label: "Identity", subtitle: "Name, Peer ID, cryptographic keys" },
  { id: "driver", label: "Adapter & Driver", subtitle: "Wintun DLL, adapter metric, firewall" },
  { id: "network", label: "Network & NAT", subtitle: "UPnP, STUN, UDP port, defaults" },
  { id: "appearance", label: "Appearance & Toasts", subtitle: "Error notifications, saved history" },
  { id: "discord", label: "Discord RPC", subtitle: "Join button, title, description, image" },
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

function BtnSpinner() {
  return (
    <span className="w-3 h-3 rounded-full border-[1.5px] border-current/25 border-t-current animate-spin shrink-0" />
  );
}

export default function App() {
  const [state, setState] = useState<AppStateSnapshot | null>(null);
  const [nav, setNav] = useState<NavSection>("host");
  const [focus, setFocus] = useState<CanvasFocus>({ kind: "host" });
  const [selectedLobbyId, setSelectedLobbyId] = useState<string | null>(null);

  const [showNavPane, setShowNavPane] = useState(true);
  const [showListPane, setShowListPane] = useState(true);
  const [showCanvasPane, setShowCanvasPane] = useState(true);
  const [navWidth, setNavWidth] = useState(200);
  const [listWidth, setListWidth] = useState(228);
  const [resizingPane, setResizingPane] = useState<"nav" | "list" | null>(null);

  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [doneKey, setDoneKey] = useState<string | null>(null);
  const [stoppingRoom, setStoppingRoom] = useState(false);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [modalPrompt, setModalPrompt] = useState<ModalPrompt>(null);
  const [paneMenu, setPaneMenu] = useState<{ x: number; y: number } | null>(null);
  const [peerMenu, setPeerMenu] = useState<{
    x: number;
    y: number;
    peer: ConnectedPeerInfo;
  } | null>(null);
  const [roomMenu, setRoomMenu] = useState<{
    x: number;
    y: number;
    room: RecentRoom;
  } | null>(null);

  const [hostEditingLobbyId, setHostEditingLobbyId] = useState<string | null>(null);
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
  const [adapterNameDraft, setAdapterNameDraft] = useState("PeerBus");
  const [metricDraft, setMetricDraft] = useState("5");
  const [discordAppIdDraft, setDiscordAppIdDraft] = useState("");
  const [discordTitleDraft, setDiscordTitleDraft] = useState("Hosting in PeerBus");
  const [discordDescDraft, setDiscordDescDraft] = useState("Private virtual LAN");
  const [discordImageDraft, setDiscordImageDraft] = useState("");
  const [downloadingWintun, setDownloadingWintun] = useState(false);
  const initializedDrafts = useRef(false);
  const toastCounter = useRef(1);
  const stateRef = useRef<AppStateSnapshot | null>(null);
  stateRef.current = state;

  const dismissToast = useCallback(() => setToast(null), []);

  const notify = useCallback(
    (kind: "error" | "info", message: string, force = false) => {
      if (
        kind === "error" &&
        stateRef.current &&
        !stateRef.current.settings.toastEnabled &&
        !force
      ) {
        return;
      }
      toastCounter.current += 1;
      setToast({ id: toastCounter.current, kind, message });
    },
    [],
  );

  const refresh = useCallback(async () => {
    try {
      const snap = await api.getAppState();
      setState(snap);
    } catch (e) {
      notify("error", String(e));
    }
  }, [notify]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
    }, 1500);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (!state || initializedDrafts.current) return;
    initializedDrafts.current = true;
    setDisplayNameDraft(state.identity.displayName);
    setBindPortDraft(String(state.settings.bindPort));
    setAdapterNameDraft(state.settings.adapterName);
    setMetricDraft(String(state.settings.interfaceMetric));
    setHostMaxPlayers(state.settings.defaultMaxPlayers);
    setDiscordAppIdDraft(state.settings.discordAppId);
    setDiscordTitleDraft(state.settings.discordTitle);
    setDiscordDescDraft(state.settings.discordDescription);
    setDiscordImageDraft(state.settings.discordImage);
  }, [state]);

  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea")) return;
      e.preventDefault();
    };
    window.addEventListener("contextmenu", onContextMenu);
    return () => window.removeEventListener("contextmenu", onContextMenu);
  }, []);

  const discordJoinHandlerRef = useRef<
    (payload: {
      inviteCode: string;
      lobbyId: string;
      lobbyName: string;
      hasPassword: boolean;
    }) => void
  >(() => {});
  discordJoinHandlerRef.current = ({ inviteCode, lobbyId, hasPassword }) => {
    if (hasPassword) {
      setModalPrompt({ kind: "discordPassword", inviteCode, lobbyId });
      return;
    }
    void (async () => {
      const next = await runAction(() => api.joinLobby(inviteCode, null));
      const joined = next?.networks[next.networks.length - 1] ?? next?.network;
      if (joined) {
        setSelectedLobbyId(joined.lobbyInfo.lobbyId);
        openCanvas("active", { kind: "room" });
      }
    })();
  };

  useEffect(() => {
    const unlistenPromise = listen<{
      inviteCode: string;
      lobbyId: string;
      lobbyName: string;
      hasPassword: boolean;
    }>("discord-join", (event) => {
      discordJoinHandlerRef.current(event.payload);
    });
    return () => {
      void unlistenPromise.then((unlisten) => unlisten());
    };
  }, []);

  const networks = useMemo(
    () => state?.networks ?? (state?.network ? [state.network] : []),
    [state?.networks, state?.network],
  );
  const network = useMemo(() => {
    if (networks.length === 0) return null;
    if (selectedLobbyId) {
      const matched = networks.find((n) => n.lobbyInfo.lobbyId === selectedLobbyId);
      if (matched) return matched;
    }
    return networks[0];
  }, [networks, selectedLobbyId]);
  const liveByLobbyId = useMemo(() => {
    const map = new Map<string, ActiveNetworkView>();
    for (const n of networks) map.set(n.lobbyInfo.lobbyId, n);
    return map;
  }, [networks]);
  const isHost = network?.mode === "host";
  const online = networks.some((n) => n.isConnected);

  useEffect(() => {
    if (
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
    const minNav = 180;
    const snapNav = 132;
    const minList = 205;
    const snapList = 152;
    const minCanvas = 300;
    const snapCanvas = 175;
    setResizingPane(target);
    let stopped = false;

    const cleanup = () => {
      if (stopped) return;
      stopped = true;
      setResizingPane(null);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.style.cursor = "";
    };

    const onMove = (e: MouseEvent) => {
      const delta = e.clientX - startX;
      const next = initial + delta;
      const otherPaneOpen =
        target === "nav" ? showListPane || showCanvasPane : showNavPane || showCanvasPane;

      if (target === "nav") {
        if (next < snapNav && otherPaneOpen) {
          setNavWidth((prev) => Math.max(minNav, prev));
          setShowNavPane(false);
          cleanup();
          return;
        }
        if (!showListPane && showCanvasPane && window.innerWidth - e.clientX < snapCanvas) {
          setShowCanvasPane(false);
          cleanup();
          return;
        }
        const reservedRight = showListPane ? listWidth : showCanvasPane ? minCanvas : 0;
        const maxRight = Math.max(minNav, window.innerWidth - reservedRight - (showListPane && showCanvasPane ? minCanvas : 0));
        setNavWidth(Math.max(minNav, Math.min(maxRight, next)));
      } else {
        if (next < snapList && otherPaneOpen) {
          setListWidth((prev) => Math.max(minList, prev));
          setShowListPane(false);
          cleanup();
          return;
        }
        if (showCanvasPane && window.innerWidth - e.clientX < snapCanvas) {
          setShowCanvasPane(false);
          cleanup();
          return;
        }
        const navOffset = showNavPane ? navWidth : 0;
        const reservedCanvas = showCanvasPane ? minCanvas : 0;
        const maxWidth = Math.max(minList, window.innerWidth - navOffset - reservedCanvas);
        setListWidth(Math.max(minList, Math.min(maxWidth, next)));
      }
    };

    const onUp = () => cleanup();

    document.body.style.cursor = "col-resize";
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const openCanvas = (nextNav: NavSection, nextFocus: CanvasFocus) => {
    setNav(nextNav);
    setFocus(nextFocus);
    setShowCanvasPane(true);
  };

  const togglePane = (pane: "nav" | "list" | "canvas") => {
    const openCount = Number(showNavPane) + Number(showListPane) + Number(showCanvasPane);
    if (pane === "nav") {
      if (showNavPane && openCount <= 1) return;
      setShowNavPane((v) => !v);
    } else if (pane === "list") {
      if (showListPane && openCount <= 1) return;
      setShowListPane((v) => !v);
    } else {
      if (showCanvasPane && openCount <= 1) return;
      setShowCanvasPane((v) => !v);
    }
  };

  const resetLayout = () => {
    setShowNavPane(true);
    setShowListPane(true);
    setShowCanvasPane(true);
    setNavWidth(200);
    setListWidth(228);
  };

  const openPaneMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setPeerMenu(null);
    setRoomMenu(null);
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setPaneMenu({ x: rect.left, y: rect.bottom + 6 });
  };

  const openPeerMenu = (e: React.MouseEvent, peer: ConnectedPeerInfo) => {
    e.preventDefault();
    e.stopPropagation();
    setPaneMenu(null);
    setRoomMenu(null);
    setPeerMenu({ x: e.clientX, y: e.clientY, peer });
  };

  const openRoomMenu = (e: React.MouseEvent, room: RecentRoom) => {
    e.preventDefault();
    e.stopPropagation();
    setPaneMenu(null);
    setPeerMenu(null);
    setRoomMenu({ x: e.clientX, y: e.clientY, room });
  };

  const copyText = (key: string, value: string) => {
    void navigator.clipboard.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 1400);
  };

  const markDone = (key: string) => {
    setDoneKey(key);
    window.setTimeout(() => {
      setDoneKey((curr) => (curr === key ? null : curr));
    }, 1400);
  };

  const runAction = async (
    fn: () => Promise<AppStateSnapshot>,
    actionKey?: string,
    doneActionKey?: string,
  ) => {
    setBusy(true);
    if (actionKey) setPendingKey(actionKey);
    try {
      const next = await fn();
      setState(next);
      if (doneActionKey) markDone(doneActionKey);
      return next;
    } catch (e) {
      notify("error", typeof e === "string" ? e : String(e));
      return null;
    } finally {
      setBusy(false);
      setPendingKey(null);
    }
  };

  const handleStopNetwork = async (targetLobbyId?: string) => {
    const lobbyId = targetLobbyId ?? network?.lobbyInfo.lobbyId;
    if (!lobbyId) return;
    const stoppingCurrent = lobbyId === network?.lobbyInfo.lobbyId;
    if (stoppingCurrent) setStoppingRoom(true);
    setPendingKey("stop");
    setBusy(true);
    try {
      const [next] = await Promise.all([
        api.leaveNetwork(lobbyId),
        new Promise((resolve) => window.setTimeout(resolve, 180)),
      ]);
      setState(next);
      if (selectedLobbyId === lobbyId) {
        const remaining = next.networks[0]?.lobbyInfo.lobbyId ?? null;
        setSelectedLobbyId(remaining);
      }
    } catch (e) {
      notify("error", typeof e === "string" ? e : String(e));
    } finally {
      if (stoppingCurrent) setStoppingRoom(false);
      setBusy(false);
      setPendingKey(null);
    }
  };

  const patchSettings = async (
    patch: Partial<AppSettings>,
    actionKey?: string,
    doneActionKey?: string,
  ) => {
    if (!state) return;
    const next: AppSettings = { ...state.settings, ...patch };
    return runAction(() => api.updateSettings(next), actionKey, doneActionKey);
  };

  const handleHost = async (e: React.FormEvent) => {
    e.preventDefault();
    const next = await runAction(
      () =>
        api.hostLobby(
          hostName,
          hostPassword.trim() ? hostPassword : null,
          hostMaxPlayers,
          hostWhitelistOnly,
          hostEditingLobbyId,
        ),
      hostEditingLobbyId ? `host-${hostEditingLobbyId}` : "host",
    );
    const created = next?.networks[next.networks.length - 1] ?? next?.network;
    if (created) {
      setHostEditingLobbyId(null);
      setHostName("");
      setHostPassword("");
      setSelectedLobbyId(created.lobbyInfo.lobbyId);
      openCanvas("active", { kind: "room" });
    }
  };

  const handleSaveHostSetup = async () => {
    const next = await runAction(
      () =>
        api.saveHostedRoom(
          hostEditingLobbyId,
          hostName,
          hostMaxPlayers,
          hostWhitelistOnly,
        ),
      "save-host-setup",
      "save-host-setup",
    );
    if (next) {
      setHostEditingLobbyId(null);
      setHostName("");
      setHostPassword("");
      notify("info", "Room saved");
    }
  };

  const openNewHostForm = () => {
    setHostEditingLobbyId(null);
    setHostName("");
    setHostPassword("");
    openCanvas("host", { kind: "host" });
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinInvite.trim()) {
      notify("error", "Paste an invite code first.");
      return;
    }
    const next = await runAction(
      () => api.joinLobby(joinInvite.trim(), joinPassword.trim() ? joinPassword : null),
      "join",
    );
    const joined = next?.networks[next.networks.length - 1] ?? next?.network;
    if (joined) {
      setSelectedLobbyId(joined.lobbyInfo.lobbyId);
      openCanvas("active", { kind: "room" });
    }
  };

  const handleDownloadWintun = async () => {
    setDownloadingWintun(true);
    try {
      const next = await api.downloadWintunDriver();
      setState(next);
      notify("info", "Wintun virtual driver installed.");
    } catch (e) {
      notify("error", typeof e === "string" ? e : String(e));
    } finally {
      setDownloadingWintun(false);
    }
  };

  const handleRelaunchAdmin = async () => {
    try {
      await api.relaunchAsAdmin();
    } catch (e) {
      notify("error", typeof e === "string" ? e : String(e));
    }
  };

  const loadRecentRoom = (room: RecentRoom) => {
    if (liveByLobbyId.has(room.lobbyId)) {
      setSelectedLobbyId(room.lobbyId);
      openCanvas("active", { kind: "room" });
      return;
    }
    if (room.role === "host") {
      setHostEditingLobbyId(room.lobbyId);
      setHostName(room.name);
      setHostPassword("");
      if (room.maxPlayers) setHostMaxPlayers(room.maxPlayers);
      if (room.whitelistOnly != null) setHostWhitelistOnly(room.whitelistOnly);
      openCanvas("host", { kind: "host" });
      return;
    }
    if (room.inviteTicket) {
      setJoinInvite(room.inviteTicket);
    }
    setJoinPassword("");
    openCanvas("join", { kind: "join" });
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

  const filteredHostedRooms = useMemo(
    () => filteredRecent.filter((r) => r.role === "host"),
    [filteredRecent],
  );

  const filteredNetworkJoinedRooms = useMemo(
    () =>
      filteredRecent.filter(
        (r) => r.role !== "host" && (liveByLobbyId.has(r.lobbyId) || Boolean(r.saved)),
      ),
    [filteredRecent, liveByLobbyId],
  );

  const filteredRoomsPane = useMemo(
    () =>
      filteredRecent.filter(
        (r) => r.role === "host" || liveByLobbyId.has(r.lobbyId) || Boolean(r.saved),
      ),
    [filteredRecent, liveByLobbyId],
  );

  const selectedPeer = useMemo(() => {
    if (!network || focus.kind !== "peer") return null;
    return network.peers.find((p) => p.peerId === focus.peerId) ?? null;
  }, [network, focus]);

  const renderRoomRow = (room: RecentRoom) => {
    const liveNet = liveByLobbyId.get(room.lobbyId);
    const isStarting = pendingKey === `host-${room.lobbyId}`;
    const isSelected = Boolean(
      liveNet &&
        network?.lobbyInfo.lobbyId === room.lobbyId &&
        nav === "active" &&
        showCanvasPane,
    );
    return (
      <div
        key={room.lobbyId}
        onClick={() => loadRecentRoom(room)}
        onContextMenu={(e) => openRoomMenu(e, room)}
        className={`group cursor-pointer px-3 py-2 rounded-[8px] transition-colors flex items-center justify-between gap-2 ${
          isSelected ? "bg-white/[0.11]" : "hover:bg-white/[0.06]"
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="text-[13px] text-zinc-100 truncate">{room.name}</div>
          <div className="text-[11px] text-zinc-400 mt-0.5 flex items-center gap-1.5 truncate">
            {liveNet ? (
              <>
                <span className={liveNet.isConnected ? "text-emerald-400" : "text-zinc-400"}>
                  {liveNet.mode === "host"
                    ? "Hosting"
                    : liveNet.isConnected
                      ? "Connected"
                      : "Disconnected"}
                </span>
                <span>•</span>
                <span className="font-mono truncate">{liveNet.virtualIp}</span>
                <span>•</span>
                <span>{liveNet.peers.length} online</span>
              </>
            ) : (
              <span className="capitalize truncate">
                {room.role} • {room.saved ? "Saved" : room.lobbyId}
              </span>
            )}
          </div>
        </div>
        {isStarting ? (
          <span className="text-zinc-300 shrink-0 flex items-center">
            <BtnSpinner />
          </span>
        ) : (
          <button
            onClick={(e) => {
              e.stopPropagation();
              void runAction(() => api.removeRecentRoom(room.lobbyId));
            }}
            className="opacity-0 group-hover:opacity-100 p-1 text-zinc-400 hover:text-zinc-100 transition-opacity shrink-0"
            title="Remove"
          >
            <IconTrash className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    );
  };

  const appWindow = getCurrentWindow();

  const listPaneTitle =
    nav === "active" && network
      ? network.roomName
      : nav === "recent"
        ? "Recent"
        : nav === "settings"
          ? "Settings"
          : "Rooms";

  const windowControls = (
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
  );

  const listIsRightmost = showListPane && !showCanvasPane;
  const navIsRightmost = showNavPane && !showListPane && !showCanvasPane;
  const currentSettingsTab: SettingsTab =
    focus.kind === "settings" ? focus.tab : "identity";

  return (
    <div className="relative h-screen w-screen flex overflow-hidden bg-transparent text-zinc-100 select-none font-normal">
      <TopPillToast
        toast={toast}
        durationMs={state?.settings.toastDurationMs ?? 3500}
        onDismiss={dismissToast}
      />

      <PaneContextMenu
        position={paneMenu}
        showNavPane={showNavPane}
        showListPane={showListPane}
        showCanvasPane={showCanvasPane}
        onTogglePane={togglePane}
        onResetLayout={resetLayout}
        onClose={() => setPaneMenu(null)}
      />

      <PeerContextMenu
        menu={peerMenu}
        isHost={isHost}
        isSelf={Boolean(peerMenu && state && peerMenu.peer.peerId === state.identity.peerId)}
        isWhitelisted={Boolean(
          peerMenu && network && network.whitelist.includes(peerMenu.peer.peerId),
        )}
        onOpenDetails={(peer) =>
          openCanvas("active", { kind: "peer", peerId: peer.peerId })
        }
        onCopy={(key, val) => {
          copyText(key, val);
          notify("info", "Copied to clipboard");
        }}
        onToggleWhitelist={(peerId, whitelisted) =>
          void runAction(() =>
            whitelisted
              ? api.hostRemoveWhitelist(peerId, network?.lobbyInfo.lobbyId)
              : api.hostAddWhitelist(peerId, network?.lobbyInfo.lobbyId),
          )
        }
        onKick={(peer) => setModalPrompt({ kind: "kick", peer })}
        onBlock={(peer) => setModalPrompt({ kind: "block", peer })}
        onClose={() => setPeerMenu(null)}
      />

      <RoomContextMenu
        menu={roomMenu}
        isActiveHost={Boolean(
          roomMenu && liveByLobbyId.get(roomMenu.room.lobbyId)?.mode === "host",
        )}
        isActiveGuest={Boolean(
          roomMenu && liveByLobbyId.get(roomMenu.room.lobbyId)?.mode === "guest",
        )}
        onStartHost={(room) => {
          void (async () => {
            const next = await runAction(
              () =>
                api.hostLobby(
                  room.name,
                  null,
                  room.maxPlayers ?? hostMaxPlayers,
                  room.whitelistOnly ?? false,
                  room.lobbyId,
                ),
              `host-${room.lobbyId}`,
            );
            const created = next?.networks[next.networks.length - 1] ?? next?.network;
            if (created) {
              setSelectedLobbyId(created.lobbyInfo.lobbyId);
              openCanvas("active", { kind: "room" });
            }
          })();
        }}
        onStopHost={() => {
          const id = roomMenu?.room.lobbyId;
          if (id) void handleStopNetwork(id);
        }}
        onLeaveGuest={(room) => void handleStopNetwork(room.lobbyId)}
        onEditOrOpen={loadRecentRoom}
        onToggleSave={(room) =>
          void runAction(() => api.setRoomSaved(room.lobbyId, !room.saved))
        }
        onCopy={(key, val) => {
          copyText(key, val);
          notify("info", "Copied to clipboard");
        }}
        onDelete={(room) => void runAction(() => api.removeRecentRoom(room.lobbyId))}
        onClose={() => setRoomMenu(null)}
      />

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
          width: !showNavPane ? 0 : navIsRightmost ? undefined : navWidth,
          transition:
            resizingPane === "nav"
              ? "none"
              : "width 210ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
        className={`relative flex flex-col justify-between ${
          navIsRightmost ? "flex-1 min-w-0" : "shrink-0"
        } ${showNavPane ? "" : "overflow-hidden pointer-events-none"}`}
      >
        <div
          style={navIsRightmost ? undefined : { width: navWidth }}
          className="flex flex-col min-h-0 flex-1 w-full"
        >
          <div
            data-tauri-drag-region
            className="h-10 pl-3 pr-0 flex items-start justify-between"
          >
            <div
              data-tauri-drag-region
              className="h-10 flex items-center justify-between flex-1 pr-2"
            >
              <span className="px-2.5 text-[13px] text-zinc-100 pointer-events-none">
                PeerBus
              </span>
              <div
                onMouseDown={(e) => e.stopPropagation()}
                className="flex items-center gap-1"
              >
                <button
                  onClick={() => togglePane(navIsRightmost ? "canvas" : "nav")}
                  onContextMenu={openPaneMenu}
                  className="p-1.5 rounded-[6px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] transition-colors"
                  title="Hide sidebar (right-click for panes)"
                >
                  <IconPanelClose className="w-[15px] h-[15px]" />
                </button>
              </div>
            </div>
            {navIsRightmost && windowControls}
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
            <button
              onClick={openNewHostForm}
              className={`w-full h-[29px] px-2.5 flex items-center justify-between rounded-[7px] text-[13px] transition-colors ${
                nav === "host" && showCanvasPane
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
              onClick={() => openCanvas("join", { kind: "join" })}
              className={`w-full h-[29px] px-2.5 flex items-center justify-between rounded-[7px] text-[13px] transition-colors ${
                nav === "join" && showCanvasPane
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
              onClick={() => {
                setNav("recent");
                setShowListPane(true);
              }}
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

            <button
              onClick={() => openCanvas("settings", { kind: "settings", tab: currentSettingsTab })}
              className={`w-full h-[29px] px-2.5 flex items-center justify-between rounded-[7px] text-[13px] transition-colors ${
                nav === "settings" && showCanvasPane
                  ? "bg-white/[0.13] text-white"
                  : "text-zinc-300/90 hover:bg-white/[0.06]"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <IconTuning className="w-[15px] h-[15px] shrink-0" />
                <span>Settings</span>
              </span>
            </button>
          </nav>

          <div className="mt-4 px-5 flex items-center justify-between text-[11px] text-zinc-400/80">
            <span>Network</span>
            <button
              onClick={openNewHostForm}
              className="p-0.5 rounded hover:text-zinc-200 hover:bg-white/[0.08] transition-colors"
              title="Host New Room"
            >
              <IconPlus className="w-3.5 h-3.5" />
            </button>
          </div>

          <FadeScroll className="mt-1.5 flex-1 pb-2">
            {filteredHostedRooms.length > 0 && (
              <div className="px-3 space-y-1">
                {filteredHostedRooms.map((room) => {
                  const liveNet = liveByLobbyId.get(room.lobbyId);
                  const isLive = liveNet?.mode === "host";
                  const isStarting = pendingKey === `host-${room.lobbyId}`;
                  const isSelected = Boolean(
                    isLive &&
                      network?.lobbyInfo.lobbyId === room.lobbyId &&
                      nav === "active" &&
                      showCanvasPane,
                  );
                  return (
                    <button
                      key={room.lobbyId}
                      onClick={() => loadRecentRoom(room)}
                      onContextMenu={(e) => openRoomMenu(e, room)}
                      className={`w-full h-[29px] px-2.5 flex items-center justify-between rounded-[7px] text-[13px] transition-colors ${
                        isSelected
                          ? "bg-white/[0.13] text-white"
                          : "text-zinc-300/85 hover:bg-white/[0.06]"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <IconLaptop
                          className={`w-[15px] h-[15px] shrink-0 ${
                            isLive ? "text-emerald-400" : "text-zinc-400"
                          }`}
                        />
                        <span className="truncate">{room.name}</span>
                      </span>
                      {isStarting ? (
                        <span className="text-zinc-300 shrink-0 flex items-center">
                          <BtnSpinner />
                        </span>
                      ) : isLive && liveNet ? (
                        <span className="text-[11px] font-mono text-emerald-400 shrink-0">
                          {liveNet.peers.length}
                        </span>
                      ) : (
                        <span className="text-[11px] text-zinc-400/80 capitalize shrink-0">
                          {room.saved ? "Saved" : "Host"}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {filteredHostedRooms.length > 0 && filteredNetworkJoinedRooms.length > 0 && (
              <div className="my-2 border-t border-white/[0.07]" />
            )}

            {filteredNetworkJoinedRooms.length > 0 && (
              <div className="px-3 space-y-1">
                {filteredNetworkJoinedRooms.map((room) => {
                  const liveNet = liveByLobbyId.get(room.lobbyId);
                  const isLive = Boolean(liveNet);
                  const isSelected = Boolean(
                    isLive &&
                      network?.lobbyInfo.lobbyId === room.lobbyId &&
                      nav === "active" &&
                      showCanvasPane,
                  );
                  return (
                    <button
                      key={room.lobbyId}
                      onClick={() => loadRecentRoom(room)}
                      onContextMenu={(e) => openRoomMenu(e, room)}
                      className={`w-full h-[29px] px-2.5 flex items-center justify-between gap-2 rounded-[7px] text-[13px] transition-colors ${
                        isSelected
                          ? "bg-white/[0.13] text-white"
                          : "text-zinc-300/85 hover:bg-white/[0.06]"
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <IconLink
                          className={`w-[15px] h-[15px] shrink-0 ${
                            liveNet?.isConnected ? "text-emerald-400" : "text-zinc-400"
                          }`}
                        />
                        <span className="truncate">{room.name}</span>
                      </span>
                      {liveNet && (
                        <span
                          className={`text-[10.5px] font-mono shrink-0 ${
                            liveNet.isConnected ? "text-emerald-400" : "text-zinc-400"
                          }`}
                        >
                          {liveNet.isConnected
                            ? `Connected • ${liveNet.peers.length}`
                            : "Offline"}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </FadeScroll>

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
              <span>
                {online
                  ? networks.length > 1
                    ? `${network?.virtualIp} (${networks.length})`
                    : network?.virtualIp
                  : "Offline"}
              </span>
            </span>
          </div>
        </div>

        {showNavPane && !navIsRightmost && (
          <div
            onMouseDown={(e) => startResize("nav", e.clientX)}
            className="absolute top-0 right-0 bottom-0 w-1.5 cursor-col-resize border-r border-white/[0.07] hover:border-white/25 transition-colors z-20"
          />
        )}
      </aside>

      <section
        style={{
          width: !showListPane ? 0 : listIsRightmost ? undefined : listWidth,
          transition:
            resizingPane === "list"
              ? "none"
              : "width 210ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
        className={`relative flex flex-col bg-black/[0.06] ${
          listIsRightmost ? "flex-1 min-w-0" : "shrink-0"
        } ${showListPane ? "" : "overflow-hidden pointer-events-none"}`}
      >
        <div
          style={listIsRightmost ? undefined : { width: listWidth }}
          className="flex flex-col flex-1 min-h-0 w-full"
        >
          <div
            data-tauri-drag-region
            className="h-10 pl-3.5 pr-0 flex items-start justify-between gap-2"
          >
            <div
              data-tauri-drag-region
              className="h-10 flex items-center justify-between gap-2 flex-1 min-w-0 pr-3"
            >
              <div
                data-tauri-drag-region
                className="flex items-center gap-1.5 min-w-0 flex-1 h-full"
              >
                {!showNavPane && (
                  <button
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={() => setShowNavPane(true)}
                    onContextMenu={openPaneMenu}
                    className="p-1.5 rounded-[6px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] transition-colors shrink-0"
                    title="Show sidebar (right-click for panes)"
                  >
                    <IconPanelOpen className="w-[15px] h-[15px]" />
                  </button>
                )}
                <span className="text-[13px] text-zinc-100 truncate pointer-events-none">
                  {listPaneTitle}
                </span>
              </div>

              <div
                onMouseDown={(e) => e.stopPropagation()}
                className="flex items-center gap-1 shrink-0"
              >
                <button
                  onClick={openNewHostForm}
                  className="w-6 h-6 rounded-full bg-white/[0.08] hover:bg-white/[0.15] flex items-center justify-center text-zinc-200 transition-colors"
                  title="Host New Room"
                >
                  <IconPlus className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => {
                    if (!showCanvasPane) {
                      setShowCanvasPane(true);
                    } else {
                      togglePane("list");
                    }
                  }}
                  onContextMenu={openPaneMenu}
                  className="w-6 h-6 rounded-[6px] hover:bg-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-zinc-100 transition-colors"
                  title={!showCanvasPane ? "Show right panel (right-click for panes)" : "Hide centre list (right-click for panes)"}
                >
                  <IconColumns className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            {listIsRightmost && windowControls}
          </div>

          <FadeScroll className="px-3 pb-3 space-y-1.5 flex-1 flex flex-col">
            {nav === "active" && network && (
              <>
                <button
                  onClick={() => openCanvas("active", { kind: "room" })}
                  className={`w-full text-left px-3 py-2 rounded-[8px] transition-colors ${
                    focus.kind === "room" && showCanvasPane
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
                    onClick={() => openCanvas("active", { kind: "controls" })}
                    className={`w-full text-left px-3 py-2 rounded-[8px] transition-colors ${
                      focus.kind === "controls" && showCanvasPane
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
                  const active =
                    showCanvasPane &&
                    focus.kind === "peer" &&
                    focus.peerId === peer.peerId;
                  return (
                    <button
                      key={peer.peerId}
                      onClick={() =>
                        openCanvas("active", { kind: "peer", peerId: peer.peerId })
                      }
                      onContextMenu={(e) => openPeerMenu(e, peer)}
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
                {filteredRoomsPane.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center px-4 text-center text-[11.5px] leading-relaxed text-zinc-400/75">
                    No active or saved rooms. Use the sidebar to host or join.
                  </div>
                ) : (
                  filteredRoomsPane.map(renderRoomRow)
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
                  filteredRecent.map(renderRoomRow)
                )}
              </>
            )}

            {nav === "settings" && (
              <>
                {SETTINGS_TABS.map((item) => {
                  const active = showCanvasPane && currentSettingsTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() =>
                        openCanvas("settings", { kind: "settings", tab: item.id })
                      }
                      className={`w-full text-left px-3 py-2 rounded-[8px] transition-colors ${
                        active
                          ? "bg-white/[0.13] text-white"
                          : "hover:bg-white/[0.06] text-zinc-200"
                      }`}
                    >
                      <div className="text-[13px]">{item.label}</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5 truncate">
                        {item.subtitle}
                      </div>
                    </button>
                  );
                })}
              </>
            )}
          </FadeScroll>
        </div>

        {showListPane && !listIsRightmost && (
          <div
            onMouseDown={(e) => startResize("list", e.clientX)}
            className="absolute top-0 right-0 bottom-0 w-1.5 cursor-col-resize hover:bg-white/[0.12] transition-colors z-20"
          />
        )}
      </section>

      {showCanvasPane && (
        <main
          className={`flex-1 min-w-0 bg-[#26252A] flex flex-col overflow-hidden transition-[border-radius] duration-200 ${
            showNavPane || showListPane
              ? "rounded-l-[12px] border-l border-white/[0.06]"
              : ""
          }`}
        >
          <header
            data-tauri-drag-region
            className="h-10 shrink-0 flex items-start justify-between pl-4"
          >
            <div
              data-tauri-drag-region
              className="h-10 flex items-center gap-1 min-w-0 flex-1 overflow-hidden"
            >
              {!showNavPane && !showListPane && (
                <button
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => setShowNavPane(true)}
                  onContextMenu={openPaneMenu}
                  className="p-1.5 rounded-[6px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] transition-colors shrink-0"
                  title="Show sidebar (right-click for panes)"
                >
                  <IconPanelOpen className="w-[15px] h-[15px]" />
                </button>
              )}
              {!showListPane && (
                <button
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => setShowListPane(true)}
                  onContextMenu={openPaneMenu}
                  className="p-1.5 rounded-[6px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] transition-colors shrink-0"
                  title="Show centre list (right-click for panes)"
                >
                  <IconColumnsClosed className="w-[15px] h-[15px]" />
                </button>
              )}
              {network && (
                <div
                  onMouseDown={(e) => e.stopPropagation()}
                  className="ml-1 flex items-center gap-1 text-[11px] truncate"
                >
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
                    onClick={() => void handleStopNetwork()}
                    className={`px-2 py-1 rounded-md transition-all flex items-center gap-1.5 shrink-0 active:scale-[0.97] disabled:cursor-not-allowed ${
                      pendingKey === "stop"
                        ? "text-[#fca5a5] bg-[#452227]"
                        : "text-zinc-400 hover:text-[#fca5a5] hover:bg-[#452227]"
                    }`}
                  >
                    {pendingKey === "stop" ? <BtnSpinner /> : <IconPower className="w-3 h-3" />}
                    <span>
                      {pendingKey === "stop"
                        ? isHost
                          ? "Stopping..."
                          : "Leaving..."
                        : isHost
                          ? "Stop"
                          : "Leave"}
                    </span>
                  </button>
                </div>
              )}
            </div>

            {windowControls}
          </header>

          <FadeScroll className="flex-1 pt-4 pb-10">
            <div
              key={focus.kind === "settings" ? `settings-${focus.tab}` : focus.kind}
              className={`${
                stoppingRoom
                  ? "panel-exit"
                  : focus.kind === "room"
                    ? "panel-stage-in"
                    : "panel-enter"
              } w-full space-y-5`}
            >
              {focus.kind === "host" && (
                <form onSubmit={handleHost} className="px-5 sm:px-8 max-w-[560px] space-y-4">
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

                  <div className="flex flex-wrap justify-end items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSaveHostSetup()}
                      className="h-[30px] px-3.5 rounded-[7px] bg-white/[0.06] hover:bg-white/[0.11] text-zinc-200 text-[12px] inline-flex items-center gap-1.5 disabled:opacity-50 active:scale-[0.98] transition-all"
                    >
                      {pendingKey === "save-host-setup" && <BtnSpinner />}
                      {doneKey === "save-host-setup" && (
                        <IconCheck className="w-3.5 h-3.5 text-emerald-400" />
                      )}
                      <span>
                        {pendingKey === "save-host-setup"
                          ? "Saving..."
                          : doneKey === "save-host-setup"
                            ? "Saved"
                            : "Save Room"}
                      </span>
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="h-[30px] px-4 rounded-[7px] bg-zinc-100 hover:bg-white text-zinc-950 text-[12px] inline-flex items-center gap-1.5 disabled:opacity-60 active:scale-[0.98] transition-all"
                    >
                      {Boolean(
                        pendingKey && (pendingKey === "host" || pendingKey.startsWith("host-")),
                      ) && <BtnSpinner />}
                      <span>
                        {pendingKey && (pendingKey === "host" || pendingKey.startsWith("host-"))
                          ? "Starting..."
                          : "Create Room"}
                      </span>
                    </button>
                  </div>
                </form>
              )}

              {focus.kind === "join" && (
                <form onSubmit={handleJoin} className="px-5 sm:px-8 max-w-[560px] space-y-4">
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

                  <div className="flex justify-end pt-1">
                    <button
                      type="submit"
                      disabled={busy}
                      className="h-[30px] px-4 rounded-[7px] bg-zinc-100 hover:bg-white text-zinc-950 text-[12px] inline-flex items-center gap-1.5 disabled:opacity-60 active:scale-[0.98] transition-all"
                    >
                      {pendingKey === "join" && <BtnSpinner />}
                      <span>{pendingKey === "join" ? "Connecting..." : "Join Room"}</span>
                    </button>
                  </div>
                </form>
              )}

              {focus.kind === "room" && network && (
                <div className="space-y-5">
                  <div className="px-5 sm:px-8 flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <h1 className="text-[22px] font-medium tracking-[-0.02em] text-zinc-100 leading-tight truncate">
                          {network.roomName}
                        </h1>
                        {network.lobbyInfo.locked && (
                          <IconLock className="w-4 h-4 text-zinc-400 shrink-0" />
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

                    {(() => {
                      const savedEntry = state?.recentRooms.find(
                        (r) => r.lobbyId === network.lobbyInfo.lobbyId,
                      );
                      const isSaved = Boolean(savedEntry?.saved);
                      return (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            void (async () => {
                              const next = await runAction(
                                () =>
                                  savedEntry || !isHost
                                    ? api.setRoomSaved(network.lobbyInfo.lobbyId, !isSaved)
                                    : api.saveHostedRoom(
                                        network.lobbyInfo.lobbyId,
                                        network.roomName,
                                        network.lobbyInfo.maxPlayers,
                                        network.lobbyInfo.whitelistOnly,
                                      ),
                                "save-room",
                              );
                              if (next) {
                                notify("info", isSaved ? "Removed from saved rooms" : "Room saved");
                              }
                            })();
                          }}
                          className={`h-[28px] px-3 rounded-[7px] text-[12px] shrink-0 inline-flex items-center gap-1.5 disabled:opacity-50 active:scale-[0.98] transition-all ${
                            isSaved
                              ? "bg-white/[0.12] text-white hover:bg-white/[0.16]"
                              : "bg-white/[0.06] text-zinc-200 hover:bg-white/[0.11]"
                          }`}
                        >
                          {pendingKey === "save-room" ? (
                            <BtnSpinner />
                          ) : (
                            isSaved && <IconCheck className="w-3.5 h-3.5 text-emerald-400" />
                          )}
                          <span>
                            {pendingKey === "save-room"
                              ? "Saving..."
                              : isSaved
                                ? "Saved"
                                : "Save Room"}
                          </span>
                        </button>
                      );
                    })()}
                  </div>

                  {!network.isConnected && (
                    <div className="mx-5 sm:mx-8 flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-[7px] bg-[#452227] border border-[#6e343c] text-xs text-[#f8d7da]">
                      <span>
                        Disconnected: {network.disconnectReason ?? "Connection closed"}
                      </span>
                      <button
                        onClick={() =>
                          void runAction(() => api.leaveNetwork(network.lobbyInfo.lobbyId))
                        }
                        className="h-7 px-2.5 rounded bg-[#5c2c33] hover:bg-[#6d353d] text-white shrink-0"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}

                  {state?.driver.nicMode === "userspace" && state.driver.nicNote && (
                    <div className="mx-5 sm:mx-8 flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-xs text-zinc-300">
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
                    <div className="px-5 sm:px-8 max-w-[580px] space-y-1.5">
                      <div className="text-[11px] text-zinc-400">Invite Code</div>
                      <div className="flex items-center gap-2">
                        <div className="flex-1 min-w-0 h-[30px] px-3 flex items-center rounded-[7px] bg-[#1e1d22] border border-white/[0.08] overflow-hidden">
                          <code
                            style={{
                              maskImage:
                                "linear-gradient(to right, black calc(100% - 36px), transparent 100%)",
                              WebkitMaskImage:
                                "linear-gradient(to right, black calc(100% - 36px), transparent 100%)",
                            }}
                            className="block w-full whitespace-nowrap overflow-hidden text-xs font-mono text-zinc-300 select-all"
                          >
                            {network.inviteTicket}
                          </code>
                        </div>
                        <button
                          onClick={() => copyText("room-invite", network.inviteTicket!)}
                          className="h-[30px] px-3 rounded-[7px] bg-zinc-100 hover:bg-white text-zinc-950 text-xs shrink-0 inline-flex items-center gap-1.5"
                        >
                          {copiedKey === "room-invite" ? (
                            <>
                              <IconCheck className="w-3.5 h-3.5" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <IconCopy className="w-3.5 h-3.5" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {isHost && network.endpoints.length > 0 && (
                    <div className="px-5 sm:px-8 space-y-1">
                      <div className="text-[11px] text-zinc-400">Listening Endpoints</div>
                      <div className="flex flex-wrap gap-1.5">
                        {network.endpoints.map((ep) => (
                          <button
                            key={ep}
                            onClick={() => copyText(`ep-${ep}`, ep)}
                            className="h-6 px-2 rounded-[5px] bg-[#1e1d22] border border-white/[0.07] text-[11px] font-mono text-zinc-300 hover:text-white inline-flex items-center gap-1.5"
                            title="Copy endpoint"
                          >
                            <span>{ep}</span>
                            {copiedKey === `ep-${ep}` && (
                              <IconCheck className="w-3 h-3 text-emerald-400" />
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="px-5 sm:px-8 text-[11px] text-zinc-400">Online Peers</div>
                    <div className="divide-y divide-white/[0.06]">
                      {network.peers.map((peer) => (
                        <div
                          key={peer.peerId}
                          onClick={() =>
                            openCanvas("active", { kind: "peer", peerId: peer.peerId })
                          }
                          onContextMenu={(e) => openPeerMenu(e, peer)}
                          className="px-5 sm:px-8 py-2.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/[0.03] transition-colors"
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
                  <div className="px-5 sm:px-8">
                    <h1 className="text-[22px] font-medium tracking-[-0.02em] text-zinc-100 leading-tight">
                      {selectedPeer.displayName}
                    </h1>
                    <p className="text-[12px] text-zinc-400 mt-1">
                      {selectedPeer.isHost ? "Room Host" : "Connected Peer"} •{" "}
                      {formatNatPath(selectedPeer.natPath)}
                    </p>
                  </div>

                  <div className="divide-y divide-white/[0.06] text-[12.5px]">
                    <div className="px-5 sm:px-8 py-2.5 flex items-center justify-between gap-2">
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

                    <div className="px-5 sm:px-8 py-2.5 flex items-center justify-between gap-2">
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

                    <div className="px-5 sm:px-8 py-2.5 flex items-center justify-between">
                      <span className="text-zinc-400">Latency</span>
                      <span className="font-mono text-zinc-200">
                        {selectedPeer.pingMs != null ? `${selectedPeer.pingMs} ms` : "—"}
                      </span>
                    </div>

                    <div className="px-5 sm:px-8 py-2.5 flex items-center justify-between">
                      <span className="text-zinc-400">Traffic</span>
                      <span className="font-mono text-zinc-300">
                        {formatBytes(selectedPeer.rxBytes)} down •{" "}
                        {formatBytes(selectedPeer.txBytes)} up
                      </span>
                    </div>
                  </div>

                  {isHost && !selectedPeer.isHost && (
                    <div className="px-5 sm:px-8 flex items-center gap-2 pt-1">
                      <button
                        onClick={() =>
                          setModalPrompt({ kind: "kick", peer: selectedPeer })
                        }
                        className="h-[30px] inline-flex items-center gap-1.5 px-3.5 rounded-[7px] bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-zinc-200"
                      >
                        <IconKick className="w-3.5 h-3.5" />
                        <span>Kick</span>
                      </button>
                      <button
                        onClick={() =>
                          setModalPrompt({ kind: "block", peer: selectedPeer })
                        }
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
                  <div className="px-5 sm:px-8">
                    <h1 className="text-[22px] font-medium tracking-[-0.02em] text-zinc-100 leading-tight">
                      Room Controls
                    </h1>
                    <p className="text-[12px] text-zinc-400 mt-1">
                      Manage access, password, whitelist, and blocked peers live.
                    </p>
                  </div>

                  <div className="divide-y divide-white/[0.06] text-[12.5px]">
                    <div className="px-5 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-zinc-100">Password</div>
                        <div className="text-xs text-zinc-400">
                          {network.lobbyInfo.hasPassword ? "Protected" : "Open"}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                        <input
                          type="password"
                          value={newRoomPassword}
                          onChange={(e) => setNewRoomPassword(e.target.value)}
                          placeholder="New password"
                          className="h-[30px] flex-1 min-w-[140px] px-3 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/25"
                        />
                        <button
                          disabled={busy}
                          onClick={() => {
                            void runAction(
                              async () => {
                                const res = await api.hostSetPassword(
                                  newRoomPassword.trim() ? newRoomPassword : null,
                                  network.lobbyInfo.lobbyId,
                                );
                                setNewRoomPassword("");
                                return res;
                              },
                              "pwd-update",
                              "pwd-update",
                            );
                          }}
                          className="h-[30px] px-3 rounded-[7px] bg-zinc-100 hover:bg-white text-zinc-950 text-xs inline-flex items-center gap-1.5 disabled:opacity-50 active:scale-[0.98] transition-all"
                        >
                          {pendingKey === "pwd-update" && <BtnSpinner />}
                          {doneKey === "pwd-update" && <IconCheck className="w-3.5 h-3.5" />}
                          <span>
                            {pendingKey === "pwd-update"
                              ? "Updating..."
                              : doneKey === "pwd-update"
                                ? "Updated"
                                : "Update"}
                          </span>
                        </button>
                        {network.lobbyInfo.hasPassword && (
                          <button
                            disabled={busy}
                            onClick={() =>
                              void runAction(
                                () => api.hostSetPassword(null, network.lobbyInfo.lobbyId),
                                "pwd-clear",
                              )
                            }
                            className="h-[30px] px-3 rounded-[7px] bg-white/[0.06] hover:bg-white/[0.1] text-zinc-300 text-xs inline-flex items-center gap-1.5 disabled:opacity-50 active:scale-[0.98] transition-all"
                          >
                            {pendingKey === "pwd-clear" && <BtnSpinner />}
                            <span>{pendingKey === "pwd-clear" ? "Clearing..." : "Clear"}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="px-5 sm:px-8 py-3 flex items-center justify-between">
                      <div>
                        <div className="text-zinc-100">Lock Room</div>
                        <div className="text-xs text-zinc-400">Stop new joins</div>
                      </div>
                      <button
                        disabled={busy}
                        onClick={() =>
                          void runAction(
                            () =>
                              api.hostSetLocked(
                                !network.lobbyInfo.locked,
                                network.lobbyInfo.lobbyId,
                              ),
                            "lock-room",
                          )
                        }
                        className="h-[30px] inline-flex items-center gap-1.5 px-3 rounded-[7px] bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-200 disabled:opacity-50 active:scale-[0.98] transition-all"
                      >
                        {pendingKey === "lock-room" ? (
                          <BtnSpinner />
                        ) : network.lobbyInfo.locked ? (
                          <IconLock className="w-3.5 h-3.5" />
                        ) : (
                          <IconUnlock className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {pendingKey === "lock-room"
                            ? "Updating..."
                            : network.lobbyInfo.locked
                              ? "Locked"
                              : "Unlocked"}
                        </span>
                      </button>
                    </div>

                    <div
                      onClick={() =>
                        void runAction(() =>
                          api.hostSetWhitelistOnly(
                            !network.lobbyInfo.whitelistOnly,
                            network.lobbyInfo.lobbyId,
                          ),
                        )
                      }
                      className="px-5 sm:px-8 py-3 flex items-center justify-between gap-3 cursor-pointer"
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
                          void runAction(() =>
                            api.hostSetWhitelistOnly(next, network.lobbyInfo.lobbyId),
                          )
                        }
                      />
                    </div>
                  </div>

                  <div className="px-5 sm:px-8 max-w-[580px] space-y-2.5">
                    <div className="text-[11px] text-zinc-400">Whitelist</div>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={whitelistInput}
                        onChange={(e) => setWhitelistInput(e.target.value)}
                        placeholder="pb_..."
                        className="flex-1 min-w-[140px] h-[30px] px-3 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-xs font-mono text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/25"
                      />
                      <button
                        disabled={busy}
                        onClick={() => {
                          if (!whitelistInput.trim()) return;
                          void runAction(
                            async () => {
                              const res = await api.hostAddWhitelist(
                                whitelistInput.trim(),
                                network.lobbyInfo.lobbyId,
                              );
                              setWhitelistInput("");
                              return res;
                            },
                            "wl-add",
                            "wl-add",
                          );
                        }}
                        className="h-[30px] px-3.5 rounded-[7px] bg-white/[0.07] hover:bg-white/[0.12] text-xs text-zinc-200 inline-flex items-center gap-1.5 disabled:opacity-50 active:scale-[0.98] transition-all"
                      >
                        {pendingKey === "wl-add" && <BtnSpinner />}
                        {doneKey === "wl-add" && (
                          <IconCheck className="w-3.5 h-3.5 text-emerald-400" />
                        )}
                        <span>
                          {pendingKey === "wl-add"
                            ? "Adding..."
                            : doneKey === "wl-add"
                              ? "Added"
                              : "Add"}
                        </span>
                      </button>
                    </div>
                    {network.whitelist.map((pid) => (
                      <div
                        key={pid}
                        className="py-1 flex items-center justify-between text-xs gap-2"
                      >
                        <span className="font-mono text-zinc-300 truncate">{pid}</span>
                        <button
                          disabled={busy}
                          onClick={() =>
                            void runAction(
                              () =>
                                api.hostRemoveWhitelist(pid, network.lobbyInfo.lobbyId),
                              `wl-rm-${pid}`,
                            )
                          }
                          className="text-zinc-500 hover:text-zinc-200 shrink-0 disabled:opacity-50"
                        >
                          {pendingKey === `wl-rm-${pid}` ? "Removing..." : "Remove"}
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="px-5 sm:px-8 max-w-[580px] space-y-2">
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
                            disabled={busy}
                            onClick={() =>
                              void runAction(
                                () =>
                                  api.hostUnblockPeer(
                                    entry.peerId,
                                    network.lobbyInfo.lobbyId,
                                  ),
                                `unblock-${entry.peerId}`,
                              )
                            }
                            className="h-7 px-2.5 rounded-[6px] bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 shrink-0 inline-flex items-center gap-1.5 disabled:opacity-50 active:scale-[0.98] transition-all"
                          >
                            {pendingKey === `unblock-${entry.peerId}` && <BtnSpinner />}
                            <span>
                              {pendingKey === `unblock-${entry.peerId}`
                                ? "Unblocking..."
                                : "Unblock"}
                            </span>
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {focus.kind === "settings" && state && focus.tab === "identity" && (
                <div className="space-y-5">
                  <div className="px-5 sm:px-8">
                    <h1 className="text-[22px] font-medium tracking-[-0.02em] text-zinc-100 leading-tight">
                      Identity
                    </h1>
                    <p className="text-[12px] text-zinc-400 mt-1">
                      Manage your display name and Ed25519 Peer ID.
                    </p>
                  </div>

                  <div className="divide-y divide-white/[0.06] text-[12.5px]">
                    <div className="px-5 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-zinc-100">Display Name</div>
                        <div className="text-xs text-zinc-400">Visible to peers</div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
                        <input
                          type="text"
                          value={displayNameDraft}
                          onChange={(e) => setDisplayNameDraft(e.target.value)}
                          className="h-[30px] flex-1 min-w-[130px] max-w-full px-3 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-xs text-zinc-100 focus:outline-none focus:border-white/25"
                        />
                        <button
                          disabled={busy}
                          onClick={() =>
                            void runAction(
                              () => api.updateDisplayName(displayNameDraft),
                              "save-name",
                              "save-name",
                            )
                          }
                          className="h-[30px] px-3 rounded-[7px] bg-zinc-100 hover:bg-white text-zinc-950 text-xs inline-flex items-center gap-1.5 disabled:opacity-50 active:scale-[0.98] transition-all"
                        >
                          {pendingKey === "save-name" && <BtnSpinner />}
                          {doneKey === "save-name" && <IconCheck className="w-3.5 h-3.5" />}
                          <span>
                            {pendingKey === "save-name"
                              ? "Saving..."
                              : doneKey === "save-name"
                                ? "Saved"
                                : "Save"}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="px-5 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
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
                          <>
                            <IconCopy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="px-5 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-zinc-100">Regenerate Peer ID</div>
                        <div className="text-xs text-zinc-400">
                          Generates a fresh Ed25519 keypair
                        </div>
                      </div>
                      <button
                        onClick={() => setModalPrompt({ kind: "regenIdentity" })}
                        className="h-[30px] px-3 rounded-[7px] bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-200"
                      >
                        Regenerate
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {focus.kind === "settings" && state && focus.tab === "driver" && (
                <div className="space-y-5">
                  <div className="px-5 sm:px-8">
                    <h1 className="text-[22px] font-medium tracking-[-0.02em] text-zinc-100 leading-tight">
                      Adapter & Driver
                    </h1>
                    <p className="text-[12px] text-zinc-400 mt-1">
                      Configure Wintun virtual network interface and Windows firewall rules.
                    </p>
                  </div>

                  <div className="divide-y divide-white/[0.06] text-[12.5px]">
                    <div className="px-5 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-zinc-100">Wintun Driver</div>
                        <div className="text-xs font-mono text-zinc-400 truncate">
                          {state.driver.wintunPath ?? "Not installed"}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          disabled={busy}
                          onClick={() => void runAction(api.pickWintunDll, "wintun-browse")}
                          className="h-[30px] inline-flex items-center gap-1.5 px-3 rounded-[7px] bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-200 disabled:opacity-50 active:scale-[0.98] transition-all"
                        >
                          {pendingKey === "wintun-browse" ? (
                            <BtnSpinner />
                          ) : (
                            <IconFolder className="w-3.5 h-3.5" />
                          )}
                          <span>{pendingKey === "wintun-browse" ? "Opening..." : "Browse"}</span>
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

                    <div className="px-5 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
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

                    <div className="px-5 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-[120px] flex-1">
                        <div className="text-zinc-100">Adapter Name</div>
                        <div className="text-xs text-zinc-400">Interface name in Windows</div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[160px] justify-end">
                        <input
                          type="text"
                          value={adapterNameDraft}
                          onChange={(e) => setAdapterNameDraft(e.target.value)}
                          className="flex-1 min-w-[100px] max-w-[150px] h-[30px] px-3 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-xs text-zinc-100 focus:outline-none focus:border-white/25"
                        />
                        <button
                          disabled={busy}
                          onClick={() =>
                            void patchSettings(
                              { adapterName: adapterNameDraft },
                              "save-adapter",
                              "save-adapter",
                            )
                          }
                          className="h-[30px] px-3 rounded-[7px] bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-200 inline-flex items-center gap-1.5 disabled:opacity-50 active:scale-[0.98] transition-all"
                        >
                          {pendingKey === "save-adapter" && <BtnSpinner />}
                          {doneKey === "save-adapter" && (
                            <IconCheck className="w-3.5 h-3.5 text-emerald-400" />
                          )}
                          <span>
                            {pendingKey === "save-adapter"
                              ? "Applying..."
                              : doneKey === "save-adapter"
                                ? "Applied"
                                : "Apply"}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="px-5 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-zinc-100">Interface Metric</div>
                        <div className="text-xs text-zinc-400">
                          Lower priority prioritizes LAN broadcasts (5 recommended)
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={999}
                          value={metricDraft}
                          onChange={(e) => setMetricDraft(e.target.value)}
                          className="w-20 h-[30px] px-3 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-xs font-mono text-zinc-100 focus:outline-none focus:border-white/25"
                        />
                        <button
                          disabled={busy}
                          onClick={() =>
                            void patchSettings(
                              {
                                interfaceMetric: Math.max(
                                  1,
                                  Math.min(999, Number(metricDraft) || 5),
                                ),
                              },
                              "save-metric",
                              "save-metric",
                            )
                          }
                          className="h-[30px] px-3 rounded-[7px] bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-200 inline-flex items-center gap-1.5 disabled:opacity-50 active:scale-[0.98] transition-all"
                        >
                          {pendingKey === "save-metric" && <BtnSpinner />}
                          {doneKey === "save-metric" && (
                            <IconCheck className="w-3.5 h-3.5 text-emerald-400" />
                          )}
                          <span>
                            {pendingKey === "save-metric"
                              ? "Applying..."
                              : doneKey === "save-metric"
                                ? "Applied"
                                : "Apply"}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div
                      onClick={() =>
                        void patchSettings({
                          allowFirewallRule: !state.settings.allowFirewallRule,
                        })
                      }
                      className="px-5 sm:px-8 py-3 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div>
                        <div className="text-zinc-100">Virtual Subnet Firewall Rule</div>
                        <div className="text-xs text-zinc-400">
                          Automatically allow inbound traffic on PeerBus virtual LANs
                        </div>
                      </div>
                      <CustomCheckbox
                        checked={state.settings.allowFirewallRule}
                        onChange={(val) => void patchSettings({ allowFirewallRule: val })}
                      />
                    </div>
                  </div>
                </div>
              )}

              {focus.kind === "settings" && state && focus.tab === "network" && (
                <div className="space-y-5">
                  <div className="px-5 sm:px-8">
                    <h1 className="text-[22px] font-medium tracking-[-0.02em] text-zinc-100 leading-tight">
                      Network & NAT
                    </h1>
                    <p className="text-[12px] text-zinc-400 mt-1">
                      Configure NAT traversal, UDP port binding, and default room size.
                    </p>
                  </div>

                  <div className="divide-y divide-white/[0.06] text-[12.5px]">
                    <div
                      onClick={() =>
                        void patchSettings({ upnpEnabled: !state.settings.upnpEnabled })
                      }
                      className="px-5 sm:px-8 py-3 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div>
                        <div className="text-zinc-100">Auto UPnP Port Mapping</div>
                        <div className="text-xs text-zinc-400">
                          Forward UDP port on router automatically
                        </div>
                      </div>
                      <CustomCheckbox
                        checked={state.settings.upnpEnabled}
                        onChange={(val) => void patchSettings({ upnpEnabled: val })}
                      />
                    </div>

                    <div
                      onClick={() =>
                        void patchSettings({ stunEnabled: !state.settings.stunEnabled })
                      }
                      className="px-5 sm:px-8 py-3 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div>
                        <div className="text-zinc-100">STUN Public IP</div>
                        <div className="text-xs text-zinc-400">
                          Discover external UDP address for invites
                        </div>
                      </div>
                      <CustomCheckbox
                        checked={state.settings.stunEnabled}
                        onChange={(val) => void patchSettings({ stunEnabled: val })}
                      />
                    </div>

                    <div className="px-5 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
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
                          disabled={busy}
                          onClick={() =>
                            void patchSettings(
                              {
                                bindPort: Math.max(
                                  0,
                                  Math.min(65535, Number(bindPortDraft) || 0),
                                ),
                              },
                              "save-port",
                              "save-port",
                            )
                          }
                          className="h-[30px] px-3 rounded-[7px] bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-200 inline-flex items-center gap-1.5 disabled:opacity-50 active:scale-[0.98] transition-all"
                        >
                          {pendingKey === "save-port" && <BtnSpinner />}
                          {doneKey === "save-port" && (
                            <IconCheck className="w-3.5 h-3.5 text-emerald-400" />
                          )}
                          <span>
                            {pendingKey === "save-port"
                              ? "Applying..."
                              : doneKey === "save-port"
                                ? "Applied"
                                : "Apply"}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="px-5 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-zinc-100">Default Max Peers</div>
                        <div className="text-xs text-zinc-400">
                          Pre-selected capacity when hosting rooms
                        </div>
                      </div>
                      <div className="w-32">
                        <CustomSelect
                          value={state.settings.defaultMaxPlayers}
                          options={MAX_PEERS_OPTIONS}
                          onChange={(val) => {
                            setHostMaxPlayers(val);
                            void patchSettings({ defaultMaxPlayers: val });
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {focus.kind === "settings" && state && focus.tab === "appearance" && (
                <div className="space-y-5">
                  <div className="px-5 sm:px-8">
                    <h1 className="text-[22px] font-medium tracking-[-0.02em] text-zinc-100 leading-tight">
                      Appearance & Toasts
                    </h1>
                    <p className="text-[12px] text-zinc-400 mt-1">
                      Configure error pill notifications and saved room history.
                    </p>
                  </div>

                  <div className="divide-y divide-white/[0.06] text-[12.5px]">
                    <div
                      onClick={() =>
                        void patchSettings({ toastEnabled: !state.settings.toastEnabled })
                      }
                      className="px-5 sm:px-8 py-3 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div>
                        <div className="text-zinc-100">Error Pill Notifications</div>
                        <div className="text-xs text-zinc-400">
                          Show expandable top-center pill on errors
                        </div>
                      </div>
                      <CustomCheckbox
                        checked={state.settings.toastEnabled}
                        onChange={(val) => void patchSettings({ toastEnabled: val })}
                      />
                    </div>

                    <div className="px-5 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-zinc-100">Toast Auto-Dismiss</div>
                        <div className="text-xs text-zinc-400">
                          Delay before compact pill hides
                        </div>
                      </div>
                      <div className="w-36">
                        <CustomSelect
                          value={state.settings.toastDurationMs}
                          options={TOAST_DURATION_OPTIONS}
                          onChange={(val) => void patchSettings({ toastDurationMs: val })}
                        />
                      </div>
                    </div>

                    <div className="px-5 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-zinc-100">Preview Toast</div>
                        <div className="text-xs text-zinc-400">
                          Test drop-down pill and expanded view
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          notify(
                            "error",
                            "Sample error notification — click the pill to inspect longer messages cleanly.",
                            true,
                          )
                        }
                        className="h-[30px] px-3 rounded-[7px] bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-200"
                      >
                        Test Pill
                      </button>
                    </div>

                    <div className="px-5 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-zinc-100">Recent Rooms</div>
                        <div className="text-xs text-zinc-400">
                          {state.recentRooms.length} saved entries
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy || state.recentRooms.length === 0}
                        onClick={() =>
                          void runAction(api.clearRecentRooms, "clear-history", "clear-history")
                        }
                        className="h-[30px] px-3 rounded-[7px] bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-200 inline-flex items-center gap-1.5 disabled:opacity-40 active:scale-[0.98] transition-all"
                      >
                        {pendingKey === "clear-history" && <BtnSpinner />}
                        {doneKey === "clear-history" && (
                          <IconCheck className="w-3.5 h-3.5 text-emerald-400" />
                        )}
                        <span>
                          {pendingKey === "clear-history"
                            ? "Clearing..."
                            : doneKey === "clear-history"
                              ? "Cleared"
                              : "Clear History"}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {focus.kind === "settings" && state && focus.tab === "discord" && (
                <div className="space-y-5">
                  <div className="px-5 sm:px-8 flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h1 className="text-[22px] font-medium tracking-[-0.02em] text-zinc-100 leading-tight">
                        Discord RPC
                      </h1>
                      <p className="text-[12px] text-zinc-400 mt-1">
                        Show room activity on Discord and let friends join directly.
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1e1d22] border border-white/[0.08] text-[11px] text-zinc-300 max-w-full min-w-0">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          state.discordStatus.connected ? "bg-emerald-400" : "bg-zinc-500"
                        }`}
                      />
                      <span className="truncate">{state.discordStatus.message}</span>
                    </div>
                  </div>

                  <div className="divide-y divide-white/[0.06] text-[12.5px]">
                    <div
                      onClick={() =>
                        void patchSettings({
                          discordRpcEnabled: !state.settings.discordRpcEnabled,
                        })
                      }
                      className="px-5 sm:px-8 py-3 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div>
                        <div className="text-zinc-100">Enable Discord RPC</div>
                        <div className="text-xs text-zinc-400">
                          Broadcast presence to local Discord client
                        </div>
                      </div>
                      <CustomCheckbox
                        checked={state.settings.discordRpcEnabled}
                        onChange={(val) => void patchSettings({ discordRpcEnabled: val })}
                      />
                    </div>

                    <div
                      onClick={() =>
                        void patchSettings({
                          discordJoinButton: !state.settings.discordJoinButton,
                        })
                      }
                      className="px-5 sm:px-8 py-3 flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div>
                        <div className="text-zinc-100">Join Room Button</div>
                        <div className="text-xs text-zinc-400">
                          Allow friends to click Join in Discord to connect
                        </div>
                      </div>
                      <CustomCheckbox
                        checked={state.settings.discordJoinButton}
                        onChange={(val) => void patchSettings({ discordJoinButton: val })}
                      />
                    </div>

                    <div className="px-5 sm:px-8 py-3 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
                        <div className="flex-1 min-w-[130px]">
                          <div className="text-zinc-100">Title</div>
                          <div className="text-xs text-zinc-400">Top presence line</div>
                        </div>
                        <input
                          type="text"
                          value={discordTitleDraft}
                          onChange={(e) => setDiscordTitleDraft(e.target.value)}
                          placeholder="Hosting in PeerBus"
                          className="w-full max-w-full flex-1 basis-[210px] min-w-[160px] h-[30px] px-3 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/25"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
                        <div className="flex-1 min-w-[130px]">
                          <div className="text-zinc-100">Description</div>
                          <div className="text-xs text-zinc-400">Second presence line</div>
                        </div>
                        <input
                          type="text"
                          value={discordDescDraft}
                          onChange={(e) => setDiscordDescDraft(e.target.value)}
                          placeholder="Private virtual LAN"
                          className="w-full max-w-full flex-1 basis-[210px] min-w-[160px] h-[30px] px-3 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/25"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
                        <div className="flex-1 min-w-[130px]">
                          <div className="text-zinc-100">Image</div>
                          <div className="text-xs text-zinc-400">Image URL or asset key</div>
                        </div>
                        <input
                          type="text"
                          value={discordImageDraft}
                          onChange={(e) => setDiscordImageDraft(e.target.value)}
                          placeholder="https://... or asset key"
                          className="w-full max-w-full flex-1 basis-[210px] min-w-[160px] h-[30px] px-3 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/25"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
                        <div className="flex-1 min-w-[130px]">
                          <div className="text-zinc-100">Discord App ID</div>
                          <div className="text-xs text-zinc-400">
                            Client ID from Discord Developer Portal
                          </div>
                        </div>
                        <input
                          type="text"
                          value={discordAppIdDraft}
                          onChange={(e) => setDiscordAppIdDraft(e.target.value)}
                          placeholder="Paste PeerBus Discord App ID"
                          className="w-full max-w-full flex-1 basis-[210px] min-w-[160px] h-[30px] px-3 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-xs font-mono text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/25"
                        />
                      </div>

                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            void (async () => {
                              const next = await patchSettings(
                                {
                                  discordAppId: discordAppIdDraft,
                                  discordTitle: discordTitleDraft,
                                  discordDescription: discordDescDraft,
                                  discordImage: discordImageDraft,
                                },
                                "save-discord",
                                "save-discord",
                              );
                              if (next) notify("info", "Discord RPC updated");
                            })();
                          }}
                          className="h-[30px] px-3.5 rounded-[7px] bg-zinc-100 hover:bg-white text-zinc-950 text-xs inline-flex items-center gap-1.5 disabled:opacity-50 active:scale-[0.98] transition-all"
                        >
                          {pendingKey === "save-discord" && <BtnSpinner />}
                          {doneKey === "save-discord" && <IconCheck className="w-3.5 h-3.5" />}
                          <span>
                            {pendingKey === "save-discord"
                              ? "Saving..."
                              : doneKey === "save-discord"
                                ? "Saved"
                                : "Save"}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </FadeScroll>
        </main>
      )}

      <ConfirmModal
        open={modalPrompt !== null}
        title={
          modalPrompt?.kind === "block"
            ? `Block ${modalPrompt.peer.displayName}`
            : modalPrompt?.kind === "kick"
              ? `Kick ${modalPrompt.peer.displayName}`
              : modalPrompt?.kind === "discordPassword"
                ? "Enter Room Password"
                : "Regenerate Peer ID"
        }
        description={
          modalPrompt?.kind === "block"
            ? "Removes this peer immediately and prevents them from rejoining this room."
            : modalPrompt?.kind === "kick"
              ? "Disconnects this peer from the current session."
              : modalPrompt?.kind === "discordPassword"
                ? `Room ${modalPrompt.lobbyId} requires a password to join.`
                : "Creates a new Ed25519 keypair and closes any active room. You will need to be re-added to whitelists."
        }
        confirmLabel={
          modalPrompt?.kind === "block"
            ? "Block Peer"
            : modalPrompt?.kind === "kick"
              ? "Kick Peer"
              : modalPrompt?.kind === "discordPassword"
                ? "Join Room"
                : "Regenerate"
        }
        danger={modalPrompt?.kind === "block"}
        withInput={
          modalPrompt?.kind === "kick" ||
          modalPrompt?.kind === "block" ||
          modalPrompt?.kind === "discordPassword"
        }
        inputType={modalPrompt?.kind === "discordPassword" ? "password" : "text"}
        placeholder={
          modalPrompt?.kind === "discordPassword" ? "Room password" : "Reason (optional)"
        }
        onCancel={() => setModalPrompt(null)}
        onConfirm={(value) => {
          const prompt = modalPrompt;
          setModalPrompt(null);
          if (!prompt) return;
          if (prompt.kind === "regenIdentity") {
            void runAction(api.regenerateIdentity);
            return;
          }
          if (prompt.kind === "discordPassword") {
            void (async () => {
              const next = await runAction(() =>
                api.joinLobby(prompt.inviteCode, value || null),
              );
              const joined = next?.networks[next.networks.length - 1] ?? next?.network;
              if (joined) {
                setSelectedLobbyId(joined.lobbyInfo.lobbyId);
                openCanvas("active", { kind: "room" });
              }
            })();
            return;
          }
          void runAction(() =>
            prompt.kind === "block"
              ? api.hostBlockPeer(
                  prompt.peer.peerId,
                  value || undefined,
                  network?.lobbyInfo.lobbyId,
                )
              : api.hostKickPeer(
                  prompt.peer.peerId,
                  value || undefined,
                  network?.lobbyInfo.lobbyId,
                ),
          );
          setFocus({ kind: "room" });
        }}
      />
    </div>
  );
}
