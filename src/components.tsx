import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import {
  IconArrowDown,
  IconBlock,
  IconCheck,
  IconClose,
  IconCopy,
  IconKick,
  IconPower,
  IconTrash,
} from "./icons";
import type { ConnectedPeerInfo, RecentRoom } from "./types";

function useDismissOnOutside(
  active: boolean,
  ref: RefObject<HTMLElement | null>,
  onClose: () => void,
) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!active) return;
    const onPointerDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onCloseRef.current();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    const onBlur = () => onCloseRef.current();
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("blur", onBlur);
    window.addEventListener("resize", onBlur);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("resize", onBlur);
    };
  }, [active, ref]);
}

interface FadeScrollProps {
  children: ReactNode;
  className?: string;
}

export function FadeScroll({ children, className = "" }: FadeScrollProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ top: false, bottom: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => {
      const top = el.scrollTop > 3;
      const bottom = el.scrollTop + el.clientHeight < el.scrollHeight - 3;
      setEdges((prev) =>
        prev.top === top && prev.bottom === bottom ? prev : { top, bottom },
      );
    };

    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    if (el.firstElementChild) {
      ro.observe(el.firstElementChild);
    }
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
    };
  }, [children]);

  const mask =
    edges.top && edges.bottom
      ? "linear-gradient(to bottom, transparent 0px, black 18px, black calc(100% - 22px), transparent 100%)"
      : edges.top
        ? "linear-gradient(to bottom, transparent 0px, black 18px, black 100%)"
        : edges.bottom
          ? "linear-gradient(to bottom, black 0px, black calc(100% - 22px), transparent 100%)"
          : undefined;

  return (
    <div
      ref={ref}
      style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
      className={`overflow-y-auto ${className}`}
    >
      {children}
    </div>
  );
}

interface CustomCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function CustomCheckbox({ checked, onChange }: CustomCheckboxProps) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={`w-[15px] h-[15px] rounded-[4px] border flex items-center justify-center transition-all duration-150 shrink-0 ${
        checked
          ? "bg-zinc-100 border-zinc-100 text-[#1d1c21]"
          : "bg-[#1e1d22] border-white/[0.18] hover:border-white/[0.34] text-transparent"
      }`}
    >
      <IconCheck className="w-3 h-3" />
    </button>
  );
}

export interface SelectOption<T extends string | number> {
  value: T;
  label: string;
}

interface CustomSelectProps<T extends string | number> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
}

export function CustomSelect<T extends string | number>({
  value,
  options,
  onChange,
}: CustomSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useDismissOnOutside(open, rootRef, () => setOpen(false));

  const active = options.find((o) => o.value === value) ?? options[0];

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full h-[30px] px-2.5 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] hover:border-white/[0.16] text-[12.5px] font-normal text-zinc-100 flex items-center justify-between gap-2 transition-colors focus:outline-none focus:border-white/25"
      >
        <span>{active?.label ?? String(value)}</span>
        <IconArrowDown
          className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div className="panel-enter absolute left-0 right-0 top-[calc(100%+4px)] z-50 rounded-[8px] bg-[#2f2e34] border border-white/[0.1] shadow-xl overflow-hidden">
          <FadeScroll className="max-h-[210px]">
            {options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full px-3 py-[7px] text-[12px] font-normal flex items-center justify-between transition-colors ${
                    isSelected
                      ? "bg-white/[0.1] text-white"
                      : "text-zinc-300 hover:bg-white/[0.06]"
                  }`}
                >
                  <span>{opt.label}</span>
                  {isSelected && <IconCheck className="w-3.5 h-3.5 text-zinc-100" />}
                </button>
              );
            })}
          </FadeScroll>
        </div>
      )}
    </div>
  );
}

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  withInput?: boolean;
  inputType?: "text" | "password";
  placeholder?: string;
  onCancel: () => void;
  onConfirm: (value: string) => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel,
  danger,
  withInput = false,
  inputType = "text",
  placeholder = "Reason (optional)",
  onCancel,
  onConfirm,
}: ConfirmModalProps) {
  const [inputValue, setInputValue] = useState("");

  useEffect(() => {
    if (!open) {
      setInputValue("");
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      onClick={onCancel}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(inputValue.trim());
        }}
        className="panel-enter w-full max-w-[360px] rounded-[10px] bg-[#26252A] border border-white/[0.1] p-5 space-y-4 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-[15px] font-medium text-zinc-100">{title}</h3>
            <p className="text-[12px] text-zinc-400 mt-1">{description}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 rounded-[5px] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08]"
          >
            <IconClose className="w-3.5 h-3.5" />
          </button>
        </div>

        {withInput && (
          <input
            type={inputType}
            autoFocus
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder={placeholder}
            className="w-full h-[30px] px-3 rounded-[7px] bg-[#1e1d22] border border-white/[0.08] text-[12.5px] text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/25"
          />
        )}

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-[30px] px-3 rounded-[7px] bg-white/[0.06] hover:bg-white/[0.1] text-[12px] text-zinc-300"
          >
            Cancel
          </button>
          <button
            type="submit"
            className={`h-[30px] px-3.5 rounded-[7px] text-[12px] transition-colors ${
              danger
                ? "bg-[#452227] hover:bg-[#572b31] border border-[#6e343c] text-[#f8d7da]"
                : "bg-zinc-100 hover:bg-white text-zinc-950"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}

export interface ToastNotice {
  id: number;
  kind: "error" | "info";
  message: string;
}

interface TopPillToastProps {
  toast: ToastNotice | null;
  durationMs: number;
  onDismiss: () => void;
}

export function TopPillToast({ toast, durationMs, onDismiss }: TopPillToastProps) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    setExpanded(false);
    setCopied(false);
  }, [toast?.id]);

  useEffect(() => {
    if (!toast || expanded) return;
    const timer = window.setTimeout(() => onDismissRef.current(), durationMs);
    return () => window.clearTimeout(timer);
  }, [toast?.id, expanded, durationMs]);

  if (!toast) return null;

  const isError = toast.kind === "error";

  return (
    <div className="toast-enter fixed top-2.5 left-1/2 -translate-x-1/2 z-[70] pointer-events-auto">
      {!expanded ? (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className={`h-7 max-w-[320px] px-3 rounded-full border shadow-xl flex items-center gap-2 text-[12px] transition-all cursor-pointer ${
            isError
              ? "bg-[#3d2024] hover:bg-[#49262b] border-[#6b343b] text-[#f6d5d8]"
              : "bg-[#2c2b31] hover:bg-[#34333a] border-white/[0.12] text-zinc-100"
          }`}
          title="Click for full details"
        >
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              isError ? "bg-[#f87171]" : "bg-emerald-400"
            }`}
          />
          <span className="truncate">{toast.message}</span>
        </button>
      ) : (
        <div
          className={`w-[360px] max-w-[90vw] rounded-[12px] border p-3.5 shadow-2xl space-y-2.5 ${
            isError
              ? "bg-[#3d2024] border-[#6b343b] text-[#f6d5d8]"
              : "bg-[#2c2b31] border-white/[0.12] text-zinc-100"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-[12px]">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isError ? "bg-[#f87171]" : "bg-emerald-400"
                }`}
              />
              <span>{isError ? "Error details" : "Notification"}</span>
            </div>
            <button
              type="button"
              onClick={onDismiss}
              className="p-0.5 rounded opacity-75 hover:opacity-100"
            >
              <IconClose className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="text-[12px] leading-relaxed break-words select-text opacity-95">
            {toast.message}
          </div>

          <div className="flex items-center justify-end gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(toast.message);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1200);
              }}
              className="h-6 px-2.5 rounded-[6px] bg-black/25 hover:bg-black/35 text-[11px] inline-flex items-center gap-1"
            >
              {copied ? (
                <IconCheck className="w-3 h-3 text-emerald-400" />
              ) : (
                <IconCopy className="w-3 h-3" />
              )}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="h-6 px-2.5 rounded-[6px] bg-black/25 hover:bg-black/35 text-[11px]"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface PaneContextMenuProps {
  position: { x: number; y: number } | null;
  showNavPane: boolean;
  showListPane: boolean;
  showCanvasPane: boolean;
  onTogglePane: (pane: "nav" | "list" | "canvas") => void;
  onResetLayout: () => void;
  onClose: () => void;
}

export function PaneContextMenu({
  position,
  showNavPane,
  showListPane,
  showCanvasPane,
  onTogglePane,
  onResetLayout,
  onClose,
}: PaneContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useDismissOnOutside(Boolean(position), menuRef, onClose);

  if (!position) return null;

  const openCount = Number(showNavPane) + Number(showListPane) + Number(showCanvasPane);
  const items: { key: "nav" | "list" | "canvas"; label: string; visible: boolean }[] = [
    { key: "nav", label: "Left Sidebar", visible: showNavPane },
    { key: "list", label: "Centre List", visible: showListPane },
    { key: "canvas", label: "Right Panel", visible: showCanvasPane },
  ];

  const left = Math.min(position.x, Math.max(8, window.innerWidth - 188));
  const top = Math.min(position.y, Math.max(8, window.innerHeight - 170));

  return (
    <div
      ref={menuRef}
      style={{ left, top }}
      className="panel-enter fixed z-[80] w-[178px] rounded-[8px] bg-[#2b2a30] border border-white/[0.1] shadow-2xl overflow-hidden"
    >
      {items.map((item) => {
        const disabled = item.visible && openCount <= 1;
        return (
          <button
            key={item.key}
            type="button"
            disabled={disabled}
            onClick={() => {
              onTogglePane(item.key);
              onClose();
            }}
            className={`w-full px-3 py-[7px] text-[12px] font-normal flex items-center justify-between transition-colors ${
              disabled
                ? "text-zinc-500 cursor-not-allowed"
                : "text-zinc-200 hover:bg-white/[0.08]"
            }`}
          >
            <span>{item.visible ? `Hide ${item.label}` : `Show ${item.label}`}</span>
            {item.visible && <IconCheck className="w-3.5 h-3.5 text-zinc-100" />}
          </button>
        );
      })}
      <div className="border-t border-white/[0.08]" />
      <button
        type="button"
        onClick={() => {
          onResetLayout();
          onClose();
        }}
        className="w-full px-3 py-[7px] text-[12px] font-normal text-left text-zinc-300 hover:bg-white/[0.08] transition-colors"
      >
        Reset Layout
      </button>
    </div>
  );
}

interface PeerContextMenuProps {
  menu: { x: number; y: number; peer: ConnectedPeerInfo } | null;
  isHost: boolean;
  isSelf: boolean;
  isWhitelisted: boolean;
  onOpenDetails: (peer: ConnectedPeerInfo) => void;
  onCopy: (key: string, value: string) => void;
  onToggleWhitelist: (peerId: string, whitelisted: boolean) => void;
  onKick: (peer: ConnectedPeerInfo) => void;
  onBlock: (peer: ConnectedPeerInfo) => void;
  onClose: () => void;
}

export function PeerContextMenu({
  menu,
  isHost,
  isSelf,
  isWhitelisted,
  onOpenDetails,
  onCopy,
  onToggleWhitelist,
  onKick,
  onBlock,
  onClose,
}: PeerContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useDismissOnOutside(Boolean(menu), menuRef, onClose);

  if (!menu) return null;

  const { peer } = menu;
  const canModerate = isHost && !peer.isHost && !isSelf;
  const estHeight = canModerate ? 250 : 140;
  const left = Math.min(menu.x, Math.max(8, window.innerWidth - 204));
  const top = Math.min(menu.y, Math.max(8, window.innerHeight - estHeight));

  return (
    <div
      ref={menuRef}
      style={{ left, top }}
      className="panel-enter fixed z-[80] w-[196px] rounded-[8px] bg-[#2b2a30] border border-white/[0.1] shadow-2xl overflow-hidden"
    >
      <button
        type="button"
        onClick={() => {
          onOpenDetails(peer);
          onClose();
        }}
        className="w-full px-3 py-[7px] text-[12px] font-normal text-left text-zinc-200 hover:bg-white/[0.08] transition-colors"
      >
        Open Details
      </button>
      <div className="border-t border-white/[0.08]" />
      <button
        type="button"
        onClick={() => {
          onCopy(`ctx-ip-${peer.peerId}`, peer.virtualIp);
          onClose();
        }}
        className="w-full px-3 py-[7px] text-[12px] font-normal text-zinc-200 hover:bg-white/[0.08] transition-colors flex items-center justify-between gap-2"
      >
        <span>Copy Virtual IP</span>
        <IconCopy className="w-3.5 h-3.5 text-zinc-400" />
      </button>
      <button
        type="button"
        onClick={() => {
          onCopy(`ctx-pid-${peer.peerId}`, peer.peerId);
          onClose();
        }}
        className="w-full px-3 py-[7px] text-[12px] font-normal text-zinc-200 hover:bg-white/[0.08] transition-colors flex items-center justify-between gap-2"
      >
        <span>Copy Peer ID</span>
        <IconCopy className="w-3.5 h-3.5 text-zinc-400" />
      </button>
      <button
        type="button"
        onClick={() => {
          onCopy(`ctx-name-${peer.peerId}`, peer.displayName);
          onClose();
        }}
        className="w-full px-3 py-[7px] text-[12px] font-normal text-zinc-200 hover:bg-white/[0.08] transition-colors flex items-center justify-between gap-2"
      >
        <span>Copy Name</span>
        <IconCopy className="w-3.5 h-3.5 text-zinc-400" />
      </button>

      {canModerate && (
        <>
          <div className="border-t border-white/[0.08]" />
          <button
            type="button"
            onClick={() => {
              onToggleWhitelist(peer.peerId, isWhitelisted);
              onClose();
            }}
            className="w-full px-3 py-[7px] text-[12px] font-normal text-zinc-200 hover:bg-white/[0.08] transition-colors flex items-center justify-between gap-2"
          >
            <span>{isWhitelisted ? "Remove Whitelist" : "Whitelist Peer"}</span>
            {isWhitelisted && <IconCheck className="w-3.5 h-3.5 text-zinc-100" />}
          </button>
          <button
            type="button"
            onClick={() => {
              onKick(peer);
              onClose();
            }}
            className="w-full px-3 py-[7px] text-[12px] font-normal text-zinc-200 hover:bg-white/[0.08] transition-colors flex items-center justify-between gap-2"
          >
            <span>Kick Peer</span>
            <IconKick className="w-3.5 h-3.5 text-zinc-400" />
          </button>
          <button
            type="button"
            onClick={() => {
              onBlock(peer);
              onClose();
            }}
            className="w-full px-3 py-[7px] text-[12px] font-normal text-[#fca5a5] hover:bg-[#452227] transition-colors flex items-center justify-between gap-2"
          >
            <span>Block Peer</span>
            <IconBlock className="w-3.5 h-3.5" />
          </button>
        </>
      )}
    </div>
  );
}

interface RoomContextMenuProps {
  menu: { x: number; y: number; room: RecentRoom } | null;
  isActiveHost: boolean;
  isActiveGuest: boolean;
  onStartHost: (room: RecentRoom) => void;
  onStopHost: () => void;
  onLeaveGuest: (room: RecentRoom) => void;
  onEditOrOpen: (room: RecentRoom) => void;
  onToggleSave: (room: RecentRoom) => void;
  onCopy: (key: string, value: string) => void;
  onDelete: (room: RecentRoom) => void;
  onClose: () => void;
}

export function RoomContextMenu({
  menu,
  isActiveHost,
  isActiveGuest,
  onStartHost,
  onStopHost,
  onLeaveGuest,
  onEditOrOpen,
  onToggleSave,
  onCopy,
  onDelete,
  onClose,
}: RoomContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useDismissOnOutside(Boolean(menu), menuRef, onClose);

  if (!menu) return null;

  const { room } = menu;
  const isHosted = room.role === "host";
  const estHeight = isHosted ? 245 : isActiveGuest ? 235 : 195;
  const left = Math.min(menu.x, Math.max(8, window.innerWidth - 208));
  const top = Math.min(menu.y, Math.max(8, window.innerHeight - estHeight));

  return (
    <div
      ref={menuRef}
      style={{ left, top }}
      className="panel-enter fixed z-[80] w-[200px] rounded-[8px] bg-[#2b2a30] border border-white/[0.1] shadow-2xl overflow-hidden"
    >
      {isHosted ? (
        <>
          {isActiveHost ? (
            <>
              <button
                type="button"
                onClick={() => {
                  onEditOrOpen(room);
                  onClose();
                }}
                className="w-full px-3 py-[7px] text-[12px] font-normal text-left text-zinc-200 hover:bg-white/[0.08] transition-colors"
              >
                Open Room
              </button>
              <button
                type="button"
                onClick={() => {
                  onStopHost();
                  onClose();
                }}
                className="w-full px-3 py-[7px] text-[12px] font-normal text-zinc-200 hover:bg-white/[0.08] transition-colors flex items-center justify-between gap-2"
              >
                <span>Stop Hosting</span>
                <IconPower className="w-3.5 h-3.5 text-zinc-400" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  onStartHost(room);
                  onClose();
                }}
                className="w-full px-3 py-[7px] text-[12px] font-normal text-left text-zinc-200 hover:bg-white/[0.08] transition-colors"
              >
                Host Room
              </button>
              <button
                type="button"
                onClick={() => {
                  onEditOrOpen(room);
                  onClose();
                }}
                className="w-full px-3 py-[7px] text-[12px] font-normal text-left text-zinc-200 hover:bg-white/[0.08] transition-colors"
              >
                Edit Setup
              </button>
            </>
          )}

          <div className="border-t border-white/[0.08]" />
          <button
            type="button"
            onClick={() => {
              onToggleSave(room);
              onClose();
            }}
            className="w-full px-3 py-[7px] text-[12px] font-normal text-zinc-200 hover:bg-white/[0.08] transition-colors flex items-center justify-between gap-2"
          >
            <span>{room.saved ? "Saved Room" : "Save Room"}</span>
            {room.saved && <IconCheck className="w-3.5 h-3.5 text-zinc-100" />}
          </button>
        </>
      ) : (
        <>
          {isActiveGuest ? (
            <>
              <button
                type="button"
                onClick={() => {
                  onEditOrOpen(room);
                  onClose();
                }}
                className="w-full px-3 py-[7px] text-[12px] font-normal text-left text-zinc-200 hover:bg-white/[0.08] transition-colors"
              >
                Open Room
              </button>
              <button
                type="button"
                onClick={() => {
                  onLeaveGuest(room);
                  onClose();
                }}
                className="w-full px-3 py-[7px] text-[12px] font-normal text-zinc-200 hover:bg-white/[0.08] transition-colors flex items-center justify-between gap-2"
              >
                <span>Leave Room</span>
                <IconPower className="w-3.5 h-3.5 text-zinc-400" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                onEditOrOpen(room);
                onClose();
              }}
              className="w-full px-3 py-[7px] text-[12px] font-normal text-left text-zinc-200 hover:bg-white/[0.08] transition-colors"
            >
              Open Join Setup
            </button>
          )}

          <div className="border-t border-white/[0.08]" />
          <button
            type="button"
            onClick={() => {
              onToggleSave(room);
              onClose();
            }}
            className="w-full px-3 py-[7px] text-[12px] font-normal text-zinc-200 hover:bg-white/[0.08] transition-colors flex items-center justify-between gap-2"
          >
            <span>{room.saved ? "Saved Room" : "Save Room"}</span>
            {room.saved && <IconCheck className="w-3.5 h-3.5 text-zinc-100" />}
          </button>
        </>
      )}

      {room.inviteTicket && (
        <button
          type="button"
          onClick={() => {
            onCopy(`room-ctx-inv-${room.lobbyId}`, room.inviteTicket!);
            onClose();
          }}
          className="w-full px-3 py-[7px] text-[12px] font-normal text-zinc-200 hover:bg-white/[0.08] transition-colors flex items-center justify-between gap-2"
        >
          <span>Copy Invite</span>
          <IconCopy className="w-3.5 h-3.5 text-zinc-400" />
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          onCopy(`room-ctx-id-${room.lobbyId}`, room.lobbyId);
          onClose();
        }}
        className="w-full px-3 py-[7px] text-[12px] font-normal text-zinc-200 hover:bg-white/[0.08] transition-colors flex items-center justify-between gap-2"
      >
        <span>Copy Lobby ID</span>
        <IconCopy className="w-3.5 h-3.5 text-zinc-400" />
      </button>

      <div className="border-t border-white/[0.08]" />
      <button
        type="button"
        onClick={() => {
          onDelete(room);
          onClose();
        }}
        className="w-full px-3 py-[7px] text-[12px] font-normal text-[#fca5a5] hover:bg-[#452227] transition-colors flex items-center justify-between gap-2"
      >
        <span>
          {isHosted
            ? isActiveHost
              ? "Stop & Delete Room"
              : "Delete Room"
            : "Remove from Recent"}
        </span>
        <IconTrash className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
