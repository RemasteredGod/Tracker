import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

/*
 * Content-Security-Policy. The browser only ever talks to this site: the
 * database, Google Calendar and push services are all reached from the server.
 * 'unsafe-inline' for scripts is needed by Next's inline hydration data (no
 * nonce setup); everything else is locked to 'self'. Production only, because
 * the dev server needs eval and a websocket.
 */
// The booking captcha (Cloudflare Turnstile) is the one exception, and only
// when its keys are set; otherwise the built-in captcha keeps everything 'self'.
const turnstile = process.env.TURNSTILE_SITE_KEY?.trim() && process.env.TURNSTILE_SECRET_KEY?.trim()
  ? " https://challenges.cloudflare.com"
  : "";

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${turnstile}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self'${turnstile}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  turnstile ? `frame-src${turnstile}` : "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "upgrade-insecure-requests",
].join("; ");

const securityHeaders = [
  ...(isProd ? [{ key: "Content-Security-Policy", value: csp }] : []),
  // Nobody can put the app in a frame (clickjacking).
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Task IDs and filters in URLs never leak to other sites.
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Dev only: let `next dev -H 0.0.0.0` be opened from 127.0.0.1 and from a
  // phone or tablet on the same Wi-Fi (private LAN addresses). No effect on Vercel.
  allowedDevOrigins: ["127.0.0.1", "192.168.*.*", "10.*.*.*", "172.*.*.*"],
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Personal data: never store pages or exports in shared caches.
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
      // The service worker must always be re-checked so fixes roll out.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }, { key: "Service-Worker-Allowed", value: "/" }] },
    ];
  },
};

export default nextConfig;
