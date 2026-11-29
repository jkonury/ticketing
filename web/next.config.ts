import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output:
    process.env.TICKETING_WEB_STANDALONE === '1' ? 'standalone' : undefined,
  allowedDevOrigins: process.env.WEB_ORIGIN
    ? [new URL(process.env.WEB_ORIGIN).hostname]
    : [],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
