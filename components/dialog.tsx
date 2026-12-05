"use client";

import { useEffect, useRef } from "react";
import { IconClose } from "@/components/icons";

/** Modal: bottom sheet on phones, centred card on larger screens. */
export function Dialog({
  open, onClose, title, children, wide = false,
}: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    ref.current?.querySelector<HTMLElement>("input,textarea,select,button[data-autofocus]")?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-start sm:pt-[10vh]" onMouseDown={onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        className={`animate-sheet flex max-h-[90dvh] w-full flex-col gap-4 overflow-y-auto rounded-t-2xl border border-edge bg-panel p-5 pb-[max(20px,env(safe-area-inset-bottom))] text-sm sm:rounded-2xl ${wide ? "max-w-xl" : "max-w-md"}`}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="-mr-2 flex size-10 items-center justify-center rounded-lg text-muted hover:bg-raised">
            <IconClose size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Label({ children, text }: { children: React.ReactNode; text: string }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[13px] font-medium text-muted">{text}</span>
      {children}
    </label>
  );
}
