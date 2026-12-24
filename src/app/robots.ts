import type { MetadataRoute } from "next";

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://lamour-museum.com").replace(/\/$/, "");

// Gifts and the editor are private; only the landing and terms pages belong in search.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/create", "/s/", "/api/", "/admin", "/renew/", "/naiz/"] },
    host: APP_URL,
    sitemap: `${APP_URL}/sitemap.xml`,
  };
}
