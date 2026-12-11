import type { MetadataRoute } from "next";

// Crawlers may read the landing page, the public day page, and the pricing and legal pages. Everything behind the sign-in,
// the API and the OAuth screens stay out. /today and /public are old aliases of /day.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/day", "/pricing", "/terms", "/privacy", "/refunds", "/contact"],
      disallow: [
        "/api/", "/oauth/", "/login", "/today", "/public",
        "/tracker", "/tasks", "/calendar", "/goals", "/growth", "/settings",
      ],
    },
    sitemap: "https://useyearlong.com/sitemap.xml",
    host: "https://useyearlong.com",
  };
}