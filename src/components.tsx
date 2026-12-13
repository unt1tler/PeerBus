import { useEffect, useRef, useState } from "react";
import { IconArrowDown, IconCheck } from "./icons";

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
      <IconCheck className="w-2.5 h-2.5" />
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

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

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
        <div className="panel-enter absolute left-0 right-0 top-[calc(100%+4px)] z-50 rounded-[8px] bg-[#2f2e34] border border-white/[0.1] shadow-xl py-1">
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
                className={`w-full px-2.5 py-1.5 text-[12px] font-normal flex items-center justify-between transition-colors ${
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
        </div>
      )}
    </div>
  );
}
