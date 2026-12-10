import type { MetadataRoute } from "next";

// Only the public pages. Everything else is behind the sign-in.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: "https://useyearlong.com/", changeFrequency: "weekly", priority: 1 },
    { url: "https://useyearlong.com/day", changeFrequency: "daily", priority: 0.3 },
  ];
}
