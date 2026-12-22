import type { NextConfig } from "next";

// cacheComponents / partialPrefetching were removed: with them, an unknown
// /results/[slug] streams a 200 shell before notFound() runs, and
// `dynamicParams = false` is not allowed.
const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Only for scripts/standalone.sh, which tests the exact set of files a deployment gets.
  output: process.env.QA_STANDALONE ? "standalone" : undefined,
  // This checkout can sit inside another one (git worktrees), so say which folder is the project.
  turbopack: { root: __dirname },
  outputFileTracingRoot: __dirname,
  serverExternalPackages: ["@sparticuz/chromium", "playwright-core"],
  // Files the check function reads by path, which the bundler can't see.
  outputFileTracingIncludes: {
    "/api/check": ["./node_modules/@sparticuz/chromium/bin/**", "./node_modules/playwright-core/browsers.json", "./assets/fonts/*.ttf"],
  },
  async redirects() {
    return [{ source: "/run", destination: "/check", permanent: false }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
