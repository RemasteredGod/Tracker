"use client";

import { useEffect } from "react";

/** Registers the service worker (offline pages + push). On /login it clears saved pages. */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const url = process.env.NODE_ENV === "production" ? "/sw.js" : "/sw.js?dev=1";
    navigator.serviceWorker
      .register(url, { scope: "/" })
      .then((reg) => {
        if (location.pathname === "/login") (reg.active ?? reg.waiting ?? reg.installing)?.postMessage("clear-cache");
      })
      .catch(() => {});
  }, []);
  return null;
}
