"use client";

import { useEffect, useState, useTransition } from "react";
import { removePushSubscription, savePushSubscription, sendTestPush } from "@/app/push-actions";
import { btn } from "@/components/ui";

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function deviceLabel(): string {
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : "Device";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return `${os} · ${br}`;
}

const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";

/** Turn on push for this device, send a test, list other devices. */
export function NotificationsPanel({
  publicKey, devices,
}: { publicKey: string | null; devices: { id: string; label: string | null; created_at: string }[] }) {
  const [state, setState] = useState<State>("loading");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        // iPhone/iPad only allow web push once the site is added to the home screen.
        return setState(isIOS() && !isStandalone() ? "ios-install" : "unsupported");
      }
      if (Notification.permission === "denied") return setState("denied");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  const enable = () =>
    startTransition(async () => {
      setMsg(null);
      try {
        if (!publicKey) return;
        const perm = await Notification.requestPermission();
        if (perm !== "granted") return setState(perm === "denied" ? "denied" : "off");
        const reg = await navigator.serviceWorker.ready;
        const sub = (await reg.pushManager.getSubscription()) ??
          (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) }));
        await savePushSubscription(sub.toJSON() as never, deviceLabel());
        setState("on");
        setMsg("Notifications are on for this device.");
      } catch (e) {
        // Private/incognito windows and some blockers refuse push registration.
        const detail = e instanceof Error ? e.message : "";
        setMsg(
          /denied|abort|registration/i.test(detail)
            ? "This browser refused to register for notifications. Private windows can’t receive them. Try a normal window or the installed app."
            : detail || "Couldn’t turn on notifications.",
        );
      }
    });

  const disable = () =>
    startTransition(async () => {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await removePushSubscription(sub.endpoint);
        await sub.unsubscribe();
      }
      setState("off");
      setMsg(null);
    });

  const test = () =>
    startTransition(async () => {
      const n = await sendTestPush();
      setMsg(n ? `Sent to ${n} ${n === 1 ? "device" : "devices"}.` : "No device received it. Turn notifications on first.");
    });

  if (!publicKey) {
    return (
      <p className="text-xs text-dim">
        Not set up. Add <span className="font-mono">VAPID_PUBLIC_KEY</span>, <span className="font-mono">VAPID_PRIVATE_KEY</span> and{" "}
        <span className="font-mono">CRON_SECRET</span> to your environment. See the README, “Reminders”.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {state === "on" && (
          <>
            <span className="text-[13px] font-semibold text-ink">On for this device</span>
            <button disabled={pending} onClick={test} className={btn.secondary}>Send test</button>
            <button disabled={pending} onClick={disable} className={btn.ghost}>Turn off</button>
          </>
        )}
        {state === "off" && <button disabled={pending} onClick={enable} className={btn.primary}>Turn on for this device</button>}
        {state === "denied" && <span className="text-xs text-warn-ink">Notifications are blocked for this site. Allow them in your browser’s site settings.</span>}
        {state === "ios-install" && (
          <span className="text-xs text-muted">On iPhone and iPad, first add Yearlong to your Home Screen (Share → Add to Home Screen), then open it from there and turn notifications on.</span>
        )}
        {state === "unsupported" && <span className="text-xs text-dim">This browser doesn’t support notifications.</span>}
        {state === "loading" && <span className="text-xs text-dim">Checking…</span>}
      </div>
      {msg && <p className="text-xs text-muted">{msg}</p>}
      {devices.length > 0 && (
        <ul className="flex flex-col gap-1">
          {devices.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2 rounded-lg bg-raised px-3 py-1.5 text-[13px]">
              <span className="min-w-0 truncate">
                {d.label ?? "Device"} <span className="text-xs text-dim">· added {d.created_at.slice(0, 10)}</span>
              </span>
              <button
                disabled={pending}
                onClick={() => startTransition(async () => {
                  await removePushSubscription(d.id);
                })}
                className="text-xs text-dim hover:text-warn-ink"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** "Install app" button (Chrome, Edge, Android) or instructions (iPhone, Safari). */
export function InstallApp() {
  const [evt, setEvt] = useState<BeforeInstallPromptEvent | null>(null);
  const [mode, setMode] = useState<"loading" | "installed" | "prompt" | "ios" | "manual">("loading");

  useEffect(() => {
    if (isStandalone()) return setMode("installed");
    setMode(isIOS() ? "ios" : "manual");
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as BeforeInstallPromptEvent);
      setMode("prompt");
    };
    const onInstalled = () => setMode("installed");
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (mode === "installed") return <span className="text-[13px] font-semibold text-ink">Installed</span>;
  if (mode === "prompt" && evt) {
    return (
      <button
        onClick={async () => {
          await evt.prompt();
          if ((await evt.userChoice).outcome === "accepted") setMode("installed");
        }}
        className={btn.primary}
      >
        Install app
      </button>
    );
  }
  if (mode === "ios") return <span className="text-xs text-muted">Share → Add to Home Screen</span>;
  if (mode === "manual") return <span className="text-xs text-muted">Browser menu → Install / Add to Home screen</span>;
  return null;
}
