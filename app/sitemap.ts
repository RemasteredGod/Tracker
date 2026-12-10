import type { MetadataRoute } from "next";

// Only the public pages. Everything else is behind the sign-in.
// shortcut: lastModified is the build time; set a fixed date per page if crawl budget ever matters.
export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return [
    { url: "https://useyearlong.com/", lastModified, changeFrequency: "weekly", priority: 1 },
    { url: "https://useyearlong.com/day", lastModified, changeFrequency: "daily", priority: 0.3 },
  ];
}