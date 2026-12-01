import type { NextConfig } from "next";

// Security headers (CSP, HSTS, framing, permissions) and the cross-site request check live in src/proxy.ts.
const nextConfig: NextConfig = {
  poweredByHeader: false,
};

export default nextConfig;
