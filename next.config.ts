import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // CV uploads go one file per request; Vercel caps request bodies at about 4.5 MB.
  experimental: { serverActions: { bodySizeLimit: "4.5mb" } },
  // Secret Santa and event links: never cached, indexed or passed on as a referrer.
  async headers() {
    return ["/santa/:path*", "/e/:path*"].map((source) => ({
      source,
      headers: [
        { key: "Cache-Control", value: "private, no-store" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Robots-Tag", value: "noindex, nofollow" },
      ],
    }));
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
