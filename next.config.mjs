/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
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
};

export default nextConfig;
