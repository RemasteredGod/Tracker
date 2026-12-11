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

// Paddle checkout (Register on the landing page): Paddle.js from cdn.paddle.com,
// the checkout frame on buy.paddle.com (sandbox-buy.paddle.com in sandbox) and its API calls.
const paddle = " https://cdn.paddle.com https://*.paddle.com";

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${turnstile}${paddle}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://cdn.paddle.com",
  // data: is for the fonts inlined in the landing page (public/yearlong-landing.html).
  "font-src 'self' data:",
  `connect-src 'self'${turnstile}${paddle}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  `frame-src${turnstile}${paddle}`,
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
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self \"https://buy.paddle.com\" \"https://sandbox-buy.paddle.com\"), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
];

/*
 * Claude and ChatGPT run the connector sign-in in a popup, and COOP
 * `same-origin` severs window.opener, which can leave the client waiting for
 * ever after the callback. So /login and /oauth/* get the same headers with
 * `unsafe-none` instead. Those two pages embed nothing third-party, keep
 * X-Frame-Options: DENY and CSP frame-ancestors 'none', and hold no data
 * beyond the form. See SECURITY.md.
 */
const popupHeaders = securityHeaders.map((h) =>
  h.key === "Cross-Origin-Opener-Policy" ? { key: h.key, value: "unsafe-none" } : h,
);

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Dev only: let `next dev -H 0.0.0.0` be opened from 127.0.0.1 and from a
  // phone or tablet on the same Wi-Fi (private LAN addresses). No effect on Vercel.
  allowedDevOrigins: ["127.0.0.1", "192.168.*.*", "10.*.*.*", "172.*.*.*"],
  // OAuth discovery for the MCP connector. Clients try both the plain and the
  // path-suffixed forms (e.g. /.well-known/oauth-protected-resource/api/mcp);
  // the suffix is passed on as ?res= so the route can refuse to claim a
  // resource that doesn't exist.
  async rewrites() {
    return [
      { source: "/.well-known/oauth-protected-resource", destination: "/api/oauth/resource" },
      { source: "/.well-known/oauth-protected-resource/:path*", destination: "/api/oauth/resource?res=:path*" },
      { source: "/.well-known/oauth-authorization-server", destination: "/api/oauth/metadata" },
      { source: "/.well-known/oauth-authorization-server/:path*", destination: "/api/oauth/metadata" },
      { source: "/.well-known/openid-configuration", destination: "/api/oauth/metadata" },
      { source: "/.well-known/openid-configuration/:path*", destination: "/api/oauth/metadata" },
    ];
  },
  async headers() {
    return [
      // Everything except the two pages a connector may open in a popup.
      { source: "/((?!login$|oauth/).*)", headers: securityHeaders },
      { source: "/login", headers: popupHeaders },
      { source: "/oauth/:path*", headers: popupHeaders },
      // Personal data: never store pages or exports in shared caches.
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
      // Discovery documents carry the issuer, which depends on the request host.
      { source: "/.well-known/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
      // Static assets from public/ are not fingerprinted, so a long (not immutable) cache with revalidation.
      { source: "/icons/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=86400" }] },
      { source: "/fonts/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, stale-while-revalidate=86400" }] },
      { source: "/og-image.png", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },      // The service worker must always be re-checked so fixes roll out.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }, { key: "Service-Worker-Allowed", value: "/" }] },
    ];
  },
};

export default nextConfig;
