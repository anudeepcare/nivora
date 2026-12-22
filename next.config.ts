import type { NextConfig } from "next";
import { deploymentFor } from "./lib/deployment.ts";
const deployment = deploymentFor(process.env);
const config: NextConfig = {
  env: { NEXT_PUBLIC_AURYN_ENVIRONMENT: deployment.environment },
  reactStrictMode: true,
  devIndicators: false,
  outputFileTracingRoot: process.cwd(),
  // These imports are compile-time excluded in production routes. Do not ship
  // their source through Next's conservative file tracer either.
  outputFileTracingExcludes: {
    "/*": ["./tests/fixtures/**/*", "./components/v2/DesignPreview.tsx"],
  },
  poweredByHeader: false,
  async redirects() {
    return [
      { source: "/analyze", destination: "/research", permanent: false },
      {
        source: "/stock/:symbol",
        destination: "/research/:symbol",
        permanent: false,
      },
      { source: "/home", destination: "/overview", permanent: false },
      { source: "/saved", destination: "/watchlist", permanent: false },
      {
        source: "/personalization",
        destination: "/settings",
        permanent: false,
      },
      { source: "/profile", destination: "/settings", permanent: false },
      { source: "/faq", destination: "/help", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/auryn-release.json",
        headers: [{ key: "Cache-Control", value: "no-store, max-age=0" }],
      },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
        ],
      },
    ];
  },
};
export default config;
