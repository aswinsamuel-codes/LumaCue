import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  reactCompiler: false,
  // `npm run dev:test` builds into its own folder so it can run next to `npm run dev`.
  distDir: process.env.LUMACUE_DIST_DIR || ".next",
  // A self-contained server in .next/standalone with only the files it needs at runtime.
  // The desktop app and the Docker image ship this instead of the full node_modules.
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname),
};

export default nextConfig;
