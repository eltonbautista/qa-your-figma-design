import type { NextConfig } from "next";

// cacheComponents / partialPrefetching were removed: with them, an unknown
// /results/[slug] streams a 200 shell before notFound() runs, and
// `dynamicParams = false` is not allowed. All routes here are static.
const nextConfig: NextConfig = {};

export default nextConfig;
