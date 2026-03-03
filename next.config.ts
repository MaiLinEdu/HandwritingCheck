import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Aliyun SDK uses some Node.js APIs that need server-side only
  serverExternalPackages: ["@alicloud/ocr-api20210707", "pdf-parse"],
};

export default nextConfig;
