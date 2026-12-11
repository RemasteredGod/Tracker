import type { MetadataRoute } from "next";

// Only the public pages. Everything else is behind the sign-in.
// shortcut: lastModified is the build time; set a fixed date per page if crawl budget ever matters.
export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return [
    { url: "https://useyearlong.com/", lastModified, changeFrequency: "weekly", priority: 1 },
    { url: "https://useyearlong.com/day", lastModified, changeFrequency: "daily", priority: 0.3 },
    { url: "https://useyearlong.com/pricing", lastModified, changeFrequency: "monthly", priority: 0.8 },
    { url: "https://useyearlong.com/plan", lastModified, changeFrequency: "weekly", priority: 0.7 },
    { url: "https://useyearlong.com/terms", lastModified, changeFrequency: "yearly", priority: 0.3 },
    { url: "https://useyearlong.com/privacy", lastModified, changeFrequency: "yearly", priority: 0.3 },
    { url: "https://useyearlong.com/refunds", lastModified, changeFrequency: "yearly", priority: 0.3 },
    { url: "https://useyearlong.com/contact", lastModified, changeFrequency: "yearly", priority: 0.3 },
  ];
}