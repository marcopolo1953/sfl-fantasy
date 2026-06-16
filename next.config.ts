import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pin the workspace root to this project. Without this, Next can infer the
  // wrong root when an unrelated lockfile exists higher up (e.g. in $HOME).
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
