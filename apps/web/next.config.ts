import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@chess/shared'],
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
};

export default nextConfig;
