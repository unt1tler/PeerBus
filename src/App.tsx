import { useCallback, useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Ban,
  Check,
  Clock,
  Copy,
  Download,
  FolderOpen,
  Lock,
  Minus,
  Network,
  Plus,
  Power,
  Settings,
  Shield,
  SlidersHorizontal,
  Square,
  Trash2,
  Unlock,
  UserMinus,
  Users,
  X,
} from "lucide-react";
import { api } from "./api";
import type { AppStateSnapshot, ConnectedPeerInfo, RecentRoom } from "./types";

type Tab = "network" | "controls" | "recent" | "settings";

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
  const [tab, setTab] = useState<Tab>("network");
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
  }, [state?.identity.displayName, state?.settings.stunEnabled, state?.settings.upnpEnabled, state?.settings.bindPort]);

  useEffect(() => {
    if (tab === "controls" && state?.network?.mode !== "host") {
      setTab("network");
    }
  }, [tab, state?.network?.mode]);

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
    } catch (e) {
      setError(typeof e === "string" ? e : String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleHost = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAction(() =>
      api.hostLobby(
        hostName,
        hostPassword.trim() ? hostPassword : null,
        hostMaxPlayers,
        hostWhitelistOnly,
      ),
    );
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinInvite.trim()) {
      setError("Paste an invite code first.");
      return;
    }
    await runAction(() =>
      api.joinLobby(joinInvite.trim(), joinPassword.trim() ? joinPassword : null),
    );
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

  const handleJoinRecent = (room: RecentRoom) => {
    if (room.role === "host") {
      setHostName(room.name);
      setTab("network");
      return;
    }
    if (room.inviteTicket) {
      setJoinInvite(room.inviteTicket);
      setTab("network");
    }
  };

  const appWindow = getCurrentWindow();
  const network = state?.network ?? null;
  const isHost = network?.mode === "host";
  const online = Boolean(network && network.isConnected);

  return (
    <div className="h-screen w-screen flex overflow-hidden rounded-[10px] border border-white/[0.08] bg-[#161618] text-zinc-100 select-none">
      <aside className="w-[216px] shrink-0 flex flex-col justify-between bg-[#25262a]/70 backdrop-blur-2xl border-r border-white/[0.07]">
        <div>
          <div
            data-tauri-drag-region
            className="h-12 px-4 flex items-center gap-2.5 border-b border-white/[0.06]"
          >
            <div className="w-5 h-5 rounded-md bg-white/[0.08] border border-white/[0.1] flex items-center justify-center pointer-events-none">
              <Network className="w-3 h-3 text-zinc-200" />
            </div>
            <span className="text-[13px] font-medium tracking-tight text-zinc-100 pointer-events-none">
              PeerBus
            </span>
          </div>

          <nav className="p-2.5 space-y-1">
            <button
              onClick={() => setTab("network")}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${
                tab === "network"
                  ? "bg-white/[0.09] text-white"
                  : "text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Users className="w-4 h-4" />
                <span>Network</span>
              </span>
              {network && (
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    online ? "bg-emerald-400" : "bg-zinc-500"
                  }`}
                />
              )}
            </button>

            {isHost && (
              <button
                onClick={() => setTab("controls")}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${
                  tab === "controls"
                    ? "bg-white/[0.09] text-white"
                    : "text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]"
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span>Room Controls</span>
              </button>
            )}

            <button
              onClick={() => setTab("recent")}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${
                tab === "recent"
                  ? "bg-white/[0.09] text-white"
                  : "text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]"
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>Recent</span>
            </button>

            <button
              onClick={() => setTab("settings")}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${
                tab === "settings"
                  ? "bg-white/[0.09] text-white"
                  : "text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Settings className="w-4 h-4" />
                <span>Settings</span>
              </span>
              {state && (!state.driver.wintunFound || !state.driver.isAdmin) && (
                <span className="w-1.5 h-1.5 rounded-full bg-zinc-400" />
              )}
            </button>
          </nav>
        </div>

        <div className="p-3 border-t border-white/[0.06] space-y-2">
          <div className="px-2.5 py-2 rounded-lg bg-black/20 border border-white/[0.06]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-200 truncate">
                {state?.identity.displayName ?? "Player"}
              </span>
              <span
                className={`text-[11px] font-mono ${
                  online ? "text-emerald-400" : "text-zinc-500"
                }`}
              >
                {online ? network?.virtualIp : "Offline"}
              </span>
            </div>
            {state?.identity.peerId && (
              <button
                onClick={() => copyText("self-id", state.identity.peerId)}
                className="mt-1 flex items-center gap-1.5 text-[11px] font-mono text-zinc-500 hover:text-zinc-300 transition-colors"
                title="Copy your Peer ID"
              >
                <span>{shortenPeerId(state.identity.peerId)}</span>
                {copiedKey === "self-id" ? (
                  <Check className="w-3 h-3 text-emerald-400" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
              </button>
            )}
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 bg-[#161618]">
        <header
          data-tauri-drag-region
          className="h-12 shrink-0 flex items-center justify-between pl-6 pr-2 border-b border-white/[0.06]"
        >
          <span className="text-xs font-medium text-zinc-400 pointer-events-none">
            {tab === "network" && (network ? network.roomName : "Virtual LAN")}
            {tab === "controls" && "Room Controls"}
            {tab === "recent" && "Recent Rooms"}
            {tab === "settings" && "Settings"}
          </span>

          <div className="flex items-center">
            <button
              onClick={() => void appWindow.minimize()}
              className="w-9 h-8 rounded-md flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors"
              title="Minimize"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => void appWindow.toggleMaximize()}
              className="w-9 h-8 rounded-md flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors"
              title="Maximize"
            >
              <Square className="w-3 h-3" />
            </button>
            <button
              onClick={() => void appWindow.close()}
              className="w-9 h-8 rounded-md flex items-center justify-center text-zinc-400 hover:text-white hover:bg-red-500/80 transition-colors"
              title="Close"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6">
          <div className="max-w-3xl mx-auto space-y-5">
            {error && (
              <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg bg-red-500/10 border border-red-500/20 text-xs text-red-300">
                <span>{error}</span>
                <button
                  onClick={() => setError(null)}
                  className="text-red-300/70 hover:text-red-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {tab === "network" && !network && (
              <div className="space-y-5">
                {state && (!state.driver.wintunFound || !state.driver.isAdmin) && (
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#1d1e21] border border-white/[0.07] text-xs">
                    <div className="text-zinc-300">
                      {!state.driver.wintunFound
                        ? "Wintun virtual adapter driver is not installed yet."
                        : "Run PeerBus as Administrator to create the virtual LAN adapter."}
                    </div>
                    <div className="flex items-center gap-2">
                      {!state.driver.wintunFound && (
                        <button
                          disabled={downloadingWintun}
                          onClick={() => void handleDownloadWintun()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 text-zinc-950 hover:bg-white font-medium disabled:opacity-50 transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{downloadingWintun ? "Installing..." : "Install Wintun"}</span>
                        </button>
                      )}
                      {state.driver.wintunFound && !state.driver.isAdmin && (
                        <button
                          onClick={() => void handleRelaunchAdmin()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 text-zinc-950 hover:bg-white font-medium transition-colors"
                        >
                          <Shield className="w-3.5 h-3.5" />
                          <span>Restart as Admin</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <form
                    onSubmit={handleHost}
                    className="p-5 rounded-xl bg-[#1c1d20] border border-white/[0.07] flex flex-col justify-between space-y-5"
                  >
                    <div className="space-y-4">
                      <div>
                        <h2 className="text-sm font-medium text-zinc-100">Host Network</h2>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          Start a private VPN room on your PC and share the invite.
                        </p>
                      </div>

                      <div className="space-y-3">
                        <div>
                          <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                            Room Name
                          </label>
                          <input
                            type="text"
                            value={hostName}
                            onChange={(e) => setHostName(e.target.value)}
                            placeholder={`${state?.identity.displayName ?? "My"}'s Room`}
                            className="w-full px-3 py-2 rounded-lg bg-[#141416] border border-white/[0.08] text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-500"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                              Password (Optional)
                            </label>
                            <input
                              type="password"
                              value={hostPassword}
                              onChange={(e) => setHostPassword(e.target.value)}
                              placeholder="None"
                              className="w-full px-3 py-2 rounded-lg bg-[#141416] border border-white/[0.08] text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-500"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                              Max Peers
                            </label>
                            <select
                              value={hostMaxPlayers}
                              onChange={(e) => setHostMaxPlayers(Number(e.target.value))}
                              className="w-full px-3 py-2 rounded-lg bg-[#141416] border border-white/[0.08] text-xs text-zinc-100 focus:outline-none focus:border-zinc-500"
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

                        <label className="flex items-center justify-between pt-1 cursor-pointer">
                          <span className="text-xs text-zinc-400">Whitelist only</span>
                          <input
                            type="checkbox"
                            checked={hostWhitelistOnly}
                            onChange={(e) => setHostWhitelistOnly(e.target.checked)}
                            className="rounded border-white/20 bg-[#141416] accent-zinc-200"
                          />
                        </label>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium disabled:opacity-50 transition-colors"
                    >
                      {busy ? "Starting..." : "Create Room"}
                    </button>
                  </form>

                  <form
                    onSubmit={handleJoin}
                    className="p-5 rounded-xl bg-[#1c1d20] border border-white/[0.07] flex flex-col justify-between space-y-5"
                  >
                    <div className="space-y-4">
                      <div>
                        <h2 className="text-sm font-medium text-zinc-100">Join Network</h2>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          Paste a <span className="font-mono text-zinc-300">pb1:</span> invite code from the host.
                        </p>
                      </div>

                      <div className="space-y-3">
                        <div>
                          <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                            Invite Code
                          </label>
                          <textarea
                            rows={3}
                            value={joinInvite}
                            onChange={(e) => setJoinInvite(e.target.value)}
                            placeholder="pb1:eyJ..."
                            className="w-full px-3 py-2 rounded-lg bg-[#141416] border border-white/[0.08] text-xs font-mono text-zinc-100 placeholder-zinc-600 resize-none focus:outline-none focus:border-zinc-500"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                            Password (If Required)
                          </label>
                          <input
                            type="password"
                            value={joinPassword}
                            onChange={(e) => setJoinPassword(e.target.value)}
                            placeholder="Room password"
                            className="w-full px-3 py-2 rounded-lg bg-[#141416] border border-white/[0.08] text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-500"
                          />
                        </div>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full py-2 rounded-lg bg-[#26272b] hover:bg-[#2f3035] border border-white/[0.08] text-zinc-100 text-xs font-medium disabled:opacity-50 transition-colors"
                    >
                      {busy ? "Connecting..." : "Join Room"}
                    </button>
                  </form>
                </div>
              </div>
            )}

            {tab === "network" && network && (
              <div className="space-y-5">
                {!network.isConnected && (
                  <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-200">
                    <span>
                      Disconnected: {network.disconnectReason ?? "Connection closed"}
                    </span>
                    <button
                      onClick={() => void runAction(api.leaveNetwork)}
                      className="px-3 py-1 rounded-md bg-white/10 hover:bg-white/15 text-white font-medium"
                    >
                      Close
                    </button>
                  </div>
                )}

                {state?.driver.nicMode === "userspace" && state.driver.nicNote && (
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[#1d1e21] border border-white/[0.07] text-xs text-zinc-400">
                    <span>{state.driver.nicNote}</span>
                    <div className="flex items-center gap-2">
                      {!state.driver.wintunFound ? (
                        <button
                          disabled={downloadingWintun}
                          onClick={() => void handleDownloadWintun()}
                          className="px-2.5 py-1 rounded-md bg-zinc-100 text-zinc-950 font-medium"
                        >
                          {downloadingWintun ? "Installing..." : "Install Wintun"}
                        </button>
                      ) : (
                        !state.driver.isAdmin && (
                          <button
                            onClick={() => void handleRelaunchAdmin()}
                            className="px-2.5 py-1 rounded-md bg-zinc-100 text-zinc-950 font-medium"
                          >
                            Restart as Admin
                          </button>
                        )
                      )}
                    </div>
                  </div>
                )}

                <div className="p-5 rounded-xl bg-[#1c1d20] border border-white/[0.07] flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          network.isConnected ? "bg-emerald-400" : "bg-zinc-500"
                        }`}
                      />
                      <h2 className="text-base font-medium text-white">{network.roomName}</h2>
                      <span className="px-2 py-0.5 rounded-md text-[11px] bg-white/[0.07] text-zinc-300">
                        {isHost ? "Host" : "Peer"}
                      </span>
                      {network.lobbyInfo.locked && (
                        <Lock className="w-3.5 h-3.5 text-zinc-400" />
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-400">
                      <button
                        onClick={() => copyText("my-ip", network.virtualIp)}
                        className="inline-flex items-center gap-1.5 font-mono text-zinc-200 hover:text-white transition-colors"
                      >
                        <span>{network.virtualIp}</span>
                        {copiedKey === "my-ip" ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-zinc-500" />
                        )}
                      </button>
                      <span>
                        {network.peers.length}/{network.lobbyInfo.maxPlayers} peers
                      </span>
                      {!isHost && network.pingMs != null && (
                        <span className="font-mono">{network.pingMs} ms</span>
                      )}
                      <span>
                        {state?.driver.nicMode === "wintun" ? "Wintun NIC" : "Userspace"}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {isHost && network.inviteTicket && (
                      <button
                        onClick={() => copyText("invite", network.inviteTicket!)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium transition-colors"
                      >
                        {copiedKey === "invite" ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedKey === "invite" ? "Copied Invite" : "Copy Invite"}</span>
                      </button>
                    )}

                    <button
                      disabled={busy}
                      onClick={() => void runAction(api.leaveNetwork)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#26272b] hover:bg-[#313237] border border-white/[0.08] text-zinc-200 text-xs font-medium transition-colors"
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{isHost ? "Stop" : "Leave"}</span>
                    </button>
                  </div>
                </div>

                <div className="rounded-xl bg-[#1c1d20] border border-white/[0.07] overflow-hidden">
                  <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between">
                    <span className="text-xs font-medium text-zinc-300">Connected Peers</span>
                    <span className="text-[11px] font-mono text-zinc-500">100.88.0.0/24</span>
                  </div>

                  <div className="divide-y divide-white/[0.05]">
                    {network.peers.map((peer) => {
                      const isSelf = peer.peerId === state?.identity.peerId;
                      return (
                        <div
                          key={peer.peerId}
                          className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-white/[0.02] transition-colors"
                        >
                          <div className="min-w-0 flex items-center gap-3">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-medium text-zinc-100 truncate">
                                  {peer.displayName}
                                </span>
                                {peer.isHost && (
                                  <span className="px-1.5 py-0.5 rounded bg-white/[0.07] text-[10px] text-zinc-300">
                                    Host
                                  </span>
                                )}
                                {isSelf && !peer.isHost && (
                                  <span className="px-1.5 py-0.5 rounded bg-white/[0.05] text-[10px] text-zinc-400">
                                    You
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-mono text-zinc-500 mt-0.5">
                                {shortenPeerId(peer.peerId)}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-5 shrink-0">
                            <button
                              onClick={() => copyText(`ip-${peer.peerId}`, peer.virtualIp)}
                              className="inline-flex items-center gap-1.5 text-xs font-mono text-zinc-300 hover:text-white transition-colors"
                              title="Copy Virtual IP"
                            >
                              <span>{peer.virtualIp}</span>
                              {copiedKey === `ip-${peer.peerId}` ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3 text-zinc-600" />
                              )}
                            </button>

                            <span className="w-14 text-right text-xs font-mono text-zinc-400">
                              {peer.pingMs != null ? `${peer.pingMs} ms` : "—"}
                            </span>

                            <span className="hidden sm:inline-block w-14 text-right text-[11px] text-zinc-500">
                              {formatNatPath(peer.natPath)}
                            </span>

                            {!peer.isHost && (
                              <span className="hidden md:inline-block w-24 text-right text-[11px] font-mono text-zinc-500">
                                {formatBytes(peer.rxBytes + peer.txBytes)}
                              </span>
                            )}

                            {isHost && !peer.isHost && (
                              <div className="flex items-center gap-1">
                                <button
                                  onClick={() => void runAction(() => api.hostKickPeer(peer.peerId))}
                                  className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.07] transition-colors"
                                  title="Kick Peer"
                                >
                                  <UserMinus className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() =>
                                    void runAction(() => api.hostBlockPeer(peer.peerId))
                                  }
                                  className="p-1.5 rounded-md text-zinc-400 hover:text-red-300 hover:bg-red-500/15 transition-colors"
                                  title="Block Peer"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {tab === "controls" && isHost && network && (
              <div className="space-y-5">
                <div className="rounded-xl bg-[#1c1d20] border border-white/[0.07] divide-y divide-white/[0.06]">
                  <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-medium text-zinc-100">Room Password</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        {network.lobbyInfo.hasPassword
                          ? "Password protected for new joins."
                          : "Currently open without a password."}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="password"
                        value={newRoomPassword}
                        onChange={(e) => setNewRoomPassword(e.target.value)}
                        placeholder="New password"
                        className="px-3 py-1.5 rounded-lg bg-[#141416] border border-white/[0.08] text-xs text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-500"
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
                        className="px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium transition-colors"
                      >
                        Update
                      </button>
                      {network.lobbyInfo.hasPassword && (
                        <button
                          onClick={() => void runAction(() => api.hostSetPassword(null))}
                          className="px-3 py-1.5 rounded-lg bg-[#26272b] hover:bg-[#313237] border border-white/[0.08] text-zinc-300 text-xs"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-medium text-zinc-100">Lock Room</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        Reject all new joins while keeping current peers connected.
                      </div>
                    </div>
                    <button
                      onClick={() =>
                        void runAction(() => api.hostSetLocked(!network.lobbyInfo.locked))
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        network.lobbyInfo.locked
                          ? "bg-zinc-100 text-zinc-950 border-white"
                          : "bg-[#26272b] text-zinc-200 border-white/[0.08]"
                      }`}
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

                  <div className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-medium text-zinc-100">Whitelist Only</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        Allow only approved Peer IDs to join this room.
                      </div>
                    </div>
                    <button
                      onClick={() =>
                        void runAction(() =>
                          api.hostSetWhitelistOnly(!network.lobbyInfo.whitelistOnly),
                        )
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        network.lobbyInfo.whitelistOnly
                          ? "bg-zinc-100 text-zinc-950 border-white"
                          : "bg-[#26272b] text-zinc-200 border-white/[0.08]"
                      }`}
                    >
                      {network.lobbyInfo.whitelistOnly ? "Enabled" : "Disabled"}
                    </button>
                  </div>
                </div>

                <div className="rounded-xl bg-[#1c1d20] border border-white/[0.07] p-4 space-y-3">
                  <div className="text-xs font-medium text-zinc-100">Whitelist</div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={whitelistInput}
                      onChange={(e) => setWhitelistInput(e.target.value)}
                      placeholder="pb_..."
                      className="flex-1 px-3 py-1.5 rounded-lg bg-[#141416] border border-white/[0.08] text-xs font-mono text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-500"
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
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#26272b] hover:bg-[#313237] border border-white/[0.08] text-xs text-zinc-200"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add</span>
                    </button>
                  </div>

                  {network.whitelist.length === 0 ? (
                    <div className="text-xs text-zinc-500">No whitelisted peers.</div>
                  ) : (
                    <div className="divide-y divide-white/[0.05]">
                      {network.whitelist.map((pid) => (
                        <div key={pid} className="py-2 flex items-center justify-between text-xs">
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
                  )}
                </div>

                <div className="rounded-xl bg-[#1c1d20] border border-white/[0.07] p-4 space-y-3">
                  <div className="text-xs font-medium text-zinc-100">Blocked Peers</div>
                  {network.blocklist.length === 0 ? (
                    <div className="text-xs text-zinc-500">No blocked peers.</div>
                  ) : (
                    <div className="divide-y divide-white/[0.05]">
                      {network.blocklist.map((entry) => (
                        <div
                          key={entry.peerId}
                          className="py-2 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="text-zinc-200 font-medium truncate">
                              {entry.displayName}
                            </div>
                            <div className="font-mono text-[11px] text-zinc-500">
                              {entry.peerId}
                            </div>
                          </div>
                          <button
                            onClick={() =>
                              void runAction(() => api.hostUnblockPeer(entry.peerId))
                            }
                            className="px-2.5 py-1 rounded-md bg-[#26272b] hover:bg-[#313237] border border-white/[0.08] text-zinc-200"
                          >
                            Unblock
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === "recent" && (
              <div className="rounded-xl bg-[#1c1d20] border border-white/[0.07] overflow-hidden">
                {!state || state.recentRooms.length === 0 ? (
                  <div className="p-8 text-center text-xs text-zinc-500">
                    No recent rooms yet.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.05]">
                    {state.recentRooms.map((room) => (
                      <div
                        key={room.lobbyId}
                        className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-white/[0.02]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-medium text-zinc-100 truncate">
                              {room.name}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-[10px] text-zinc-400">
                              {room.role}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-zinc-500 mt-0.5">
                            {room.lobbyId}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            onClick={() => handleJoinRecent(room)}
                            className="px-3 py-1.5 rounded-lg bg-[#26272b] hover:bg-[#313237] border border-white/[0.08] text-xs text-zinc-200"
                          >
                            {room.role === "host" ? "Use Name" : "Load Invite"}
                          </button>
                          <button
                            onClick={() =>
                              void runAction(() => api.removeRecentRoom(room.lobbyId))
                            }
                            className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05]"
                            title="Remove"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === "settings" && state && (
              <div className="space-y-5">
                <div className="rounded-xl bg-[#1c1d20] border border-white/[0.07] divide-y divide-white/[0.06]">
                  <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-medium text-zinc-100">Display Name</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        Shown to peers when hosting or joining rooms.
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={displayNameDraft}
                        onChange={(e) => setDisplayNameDraft(e.target.value)}
                        className="px-3 py-1.5 rounded-lg bg-[#141416] border border-white/[0.08] text-xs text-zinc-100 focus:outline-none focus:border-zinc-500"
                      />
                      <button
                        onClick={() =>
                          void runAction(() => api.updateDisplayName(displayNameDraft))
                        }
                        className="px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium"
                      >
                        Save
                      </button>
                    </div>
                  </div>

                  <div className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-medium text-zinc-100">Your Peer ID</div>
                      <div className="text-[11px] font-mono text-zinc-400 mt-0.5">
                        {state.identity.peerId}
                      </div>
                    </div>
                    <button
                      onClick={() => copyText("settings-pid", state.identity.peerId)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#26272b] hover:bg-[#313237] border border-white/[0.08] text-xs text-zinc-200"
                    >
                      {copiedKey === "settings-pid" ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>Copy</span>
                    </button>
                  </div>
                </div>

                <div className="rounded-xl bg-[#1c1d20] border border-white/[0.07] divide-y divide-white/[0.06]">
                  <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-zinc-100">
                        Wintun Virtual Adapter
                      </div>
                      <div className="text-[11px] font-mono text-zinc-400 truncate mt-0.5">
                        {state.driver.wintunPath ?? "Not installed"}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => void runAction(api.pickWintunDll)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#26272b] hover:bg-[#313237] border border-white/[0.08] text-xs text-zinc-200"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>Browse .dll</span>
                      </button>
                      <button
                        disabled={downloadingWintun}
                        onClick={() => void handleDownloadWintun()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{downloadingWintun ? "Downloading..." : "Install Wintun"}</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-medium text-zinc-100">Administrator Privileges</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        {state.driver.isAdmin
                          ? "Running elevated — virtual network adapter creation enabled."
                          : "Required on Windows to attach the PeerBus virtual adapter."}
                      </div>
                    </div>
                    {!state.driver.isAdmin && (
                      <button
                        onClick={() => void handleRelaunchAdmin()}
                        className="px-3 py-1.5 rounded-lg bg-[#26272b] hover:bg-[#313237] border border-white/[0.08] text-xs text-zinc-200"
                      >
                        Restart as Admin
                      </button>
                    )}
                  </div>
                </div>

                <div className="rounded-xl bg-[#1c1d20] border border-white/[0.07] divide-y divide-white/[0.06]">
                  <label className="p-4 flex items-center justify-between cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-zinc-100">Auto UPnP Port Mapping</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        Opens UDP port automatically on compatible routers when hosting.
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
                      className="rounded border-white/20 bg-[#141416] accent-zinc-200"
                    />
                  </label>

                  <label className="p-4 flex items-center justify-between cursor-pointer">
                    <div>
                      <div className="text-xs font-medium text-zinc-100">STUN Public IP Discovery</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        Detects your external UDP endpoint for invites.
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
                      className="rounded border-white/20 bg-[#141416] accent-zinc-200"
                    />
                  </label>

                  <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-medium text-zinc-100">UDP Host Port</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        Set 0 to automatically choose an available port.
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={65535}
                        value={bindPortDraft}
                        onChange={(e) => setBindPortDraft(e.target.value)}
                        className="w-24 px-3 py-1.5 rounded-lg bg-[#141416] border border-white/[0.08] text-xs font-mono text-zinc-100 focus:outline-none focus:border-zinc-500"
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
                        className="px-3 py-1.5 rounded-lg bg-[#26272b] hover:bg-[#313237] border border-white/[0.08] text-xs text-zinc-200"
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
