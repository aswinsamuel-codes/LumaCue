import type { NextConfig } from "next";
import path from "node:path";
import { readFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync(path.join(__dirname, "package.json"), "utf8")) as { version: string };

const nextConfig: NextConfig = {
  reactCompiler: false,
  // Shown in the top bar, so it always matches the release.
  env: { NEXT_PUBLIC_LUMACUE_VERSION: version },
  // `npm run dev:test` builds into its own folder so it can run next to `npm run dev`.
  distDir: process.env.LUMACUE_DIST_DIR || ".next",
  // A self-contained server in .next/standalone with only the files it needs at runtime.
  // The desktop app and the Docker image ship this instead of the full node_modules.
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname),
  // Same hardening headers the desktop shell sends, for `npm run dev`, `npm start` and Docker too:
  // no framing by other sites (clickjacking a BLACKOUT or a flash), no MIME sniffing, no referrer.
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "no-referrer" },
      ],
    }];
  },
};

export default nextConfig;
