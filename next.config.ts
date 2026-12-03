import type { NextConfig } from "next";
import { scannerApiOrigin } from "./lib/hosting";

const nextConfig: NextConfig = {
  // Keep the public website on Vercel and the durable queue/worker on one host.
  async rewrites() {
    const origin = scannerApiOrigin();
    return { beforeFiles: origin ? [
      { source: "/api/scans", destination: `${origin}/api/scans` },
      { source: "/api/scans/:path*", destination: `${origin}/api/scans/:path*` },
    ] : [] };
  },
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ["@axe-core/playwright", "playwright", "axe-core"],
};

export default nextConfig;
