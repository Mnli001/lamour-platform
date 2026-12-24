import type { NextConfig } from "next";

// Security headers (CSP, HSTS, framing, permissions) and the cross-site request check live in src/proxy.ts.
const nextConfig: NextConfig = {
  poweredByHeader: false,
  // `next dev` only: a phone on the same Wi-Fi (or the computer on the phone's hotspot) may open the test server.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.20.10.*", "172.16.*.*"],
  // Avoid spinning up Sharp / Next image optimizer workers on Railway (reduces RAM spikes).
  images: {
    unoptimized: true,
  },
  // The site has a name of its own now. Pages opened at the address Railway gave it move there, gifts and QR cards too.
  // /api stays where it is asked: the payment provider and the Telegram bot may still call the old address.
  async redirects() {
    return [
      {
        source: "/:path((?!api/|_next/|.*\\.[a-z0-9]+$).*)",
        has: [{ type: "host", value: "lamour-platform-production.up.railway.app" }],
        destination: "https://lamour-museum.com/:path",
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/videos/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" },
        ],
      },
      {
        source: "/assets/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=86400" },
        ],
      },
      {
        source: "/templates/engine/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
        ],
      },
      {
        source: "/templates/:file(.*\\.html)",
        headers: [
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
        ],
      },
      {
        source: "/:file(lamour-logo\\.svg|favicon\\.ico|icon\\.svg|apple-icon\\.png)",
        headers: [
          { key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" },
        ],
      },
    ];
  },
};

export default nextConfig;
