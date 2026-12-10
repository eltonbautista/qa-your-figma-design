import type { NextConfig } from "next";

// cacheComponents / partialPrefetching were removed: with them, an unknown
// /results/[slug] streams a 200 shell before notFound() runs, and
// `dynamicParams = false` is not allowed. All routes here are static.
const nextConfig: NextConfig = {
  // SPIKE (spike/vercel-chromium): serverless Chromium for /api/spike.
  serverExternalPackages: ["@sparticuz/chromium", "playwright-core"],
  outputFileTracingIncludes: {
    "/api/spike": [
      "./node_modules/@sparticuz/chromium/bin/**",
      "./fixtures/mainit-pa/**",
      "./assets/fonts/**",
    ],
  },
};

export default nextConfig;
