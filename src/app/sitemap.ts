import type { MetadataRoute } from "next";

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://lamour-museum.com").replace(/\/$/, "");

// Only public pages; gifts (/s/*) are private and stay out (see robots.ts).
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${APP_URL}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${APP_URL}/terms`, changeFrequency: "yearly", priority: 0.3 },
  ];
}
