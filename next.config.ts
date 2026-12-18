import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Authenticated CRM: every page reads cookies + live DB + IST "today".
  // Cache Components / PPR conflict with Date.now() and session reads, so keep
  // the app fully dynamic (no static shell that re-validates wall-clock time).
  experimental: {
    serverActions: { bodySizeLimit: "16mb" },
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
