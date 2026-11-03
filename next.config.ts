import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  serverExternalPackages: ['@axe-core/playwright', 'axe-core', 'playwright', 'playwright-core', '@sparticuz/chromium'],
  outputFileTracingIncludes: {
    '/api/audit': [
      './node_modules/@sparticuz/chromium/bin/**/*',
      './node_modules/playwright-core/**/*',
      './node_modules/axe-core/axe.min.js',
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
