import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    root: process.cwd(),
  },
  async redirects() {
    return [
      // «صحة القائد» القديم انحذف — استبدله «صحتي وانضباطي»
      { source: "/leader-health", destination: "/health-discipline", permanent: true },
    ];
  },
};

export default nextConfig;
