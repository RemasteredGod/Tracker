"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

interface Toast {
  id: number;
  message: string;
  action?: { label: string; run: () => void | Promise<void> };
  tone?: "default" | "error";
}

type Show = (t: Omit<Toast, "id">) => void;

const ToastContext = createContext<Show>(() => {});

/** `const toast = useToast(); toast({ message, action: { label: "Undo", run } })` */
export function useToast(): Show {
  return useContext(ToastContext);
}

/** Holds one toast at a time, above the phone tab bar. Lives in the app layout so it survives navigation. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  const show = useCallback<Show>((t) => setToast({ ...t, id: ++seq.current }), []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast((cur) => (cur?.id === toast.id ? null : cur)), toast.action ? 6000 : 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(96px+env(safe-area-inset-bottom))] z-[60] flex justify-center px-4 sm:bottom-6">
        {toast && (
          <div
            key={toast.id}
            role="status"
            className="animate-sheet pointer-events-auto flex max-w-md min-w-0 items-center gap-3 rounded-xl border border-edge bg-raised py-2 pr-2 pl-4 text-[13px] shadow-[0_12px_32px_rgba(0,0,0,0.4)]"
          >
            <span className={`min-w-0 flex-1 truncate ${toast.tone === "error" ? "text-warn-ink" : "text-ink"}`}>{toast.message}</span>
            {toast.action && (
              <button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await toast.action!.run();
                    setToast(null);
                  } catch {
                    setToast({ id: ++seq.current, message: "Couldn’t undo. Try again.", tone: "error" });
                  } finally {
                    setBusy(false);
                  }
                }}
                className="h-8 shrink-0 rounded-lg px-3 font-semibold text-accent hover:bg-accent-soft disabled:opacity-60"
              >
                {busy ? "…" : toast.action.label}
              </button>
            )}
            <button onClick={() => setToast(null)} aria-label="Dismiss" className="flex size-8 shrink-0 items-center justify-center rounded-lg text-dim hover:text-ink">
              ×
            </button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
