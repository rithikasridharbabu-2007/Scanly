import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ["@axe-core/playwright", "playwright", "axe-core"],
};

export default nextConfig;
