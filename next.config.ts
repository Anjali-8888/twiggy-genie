import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page is private to one user, so page caching is left off.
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
