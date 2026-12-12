/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },
  devIndicators: false,
  allowedDevOrigins: [
    'ais-dev-je4sccqgfrsl6emhnwiwrh-833837847338.asia-southeast1.run.app',
    'ais-pre-je4sccqgfrsl6emhnwiwrh-833837847338.asia-southeast1.run.app',
    '**.run.app',
    '**.googleusercontent.com',
    'localhost',
    '127.0.0.1',
  ],
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate',
          },
          {
            key: 'Content-Type',
            value: 'application/javascript; charset=utf-8',
          },
        ],
      },
      {
        source: '/chunk-guard.js',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate',
          },
          {
            key: 'Content-Type',
            value: 'application/javascript; charset=utf-8',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
