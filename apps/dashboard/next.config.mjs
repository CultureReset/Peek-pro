/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The domain, data and design-system packages ship as TypeScript source so the
  // monorepo stays editable end-to-end without a build step between packages.
  transpilePackages: ['@peek/core', '@peek/data', '@peek/ui'],
  eslint: { ignoreDuringBuilds: true },
  experimental: {
    optimizePackageImports: ['lucide-react'],
  },
};

export default nextConfig;
