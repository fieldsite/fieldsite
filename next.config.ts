import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: '/reset-password',
        headers: [
          { key: 'Cache-Control',   value: 'no-store, no-cache, must-revalidate, private' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Robots-Tag',   value: 'noindex, nofollow' },
        ],
      },
    ]
  },
};

export default nextConfig;
