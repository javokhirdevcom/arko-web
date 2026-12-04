/** @type {import('next').NextConfig} */

// The browser only ever talks to this Next.js app; /api/* is proxied to the Express backend.
// That keeps the JWT cookie first-party (no third-party cookie / CORS issues on mobile Safari).
// NOTE: rewrites are resolved at build time, so BACKEND_URL must be set when running `next build`
// (on Vercel: Project → Settings → Environment Variables, then Redeploy).
const backendUrl = (process.env.BACKEND_URL || 'http://localhost:4000').replace(/\/+$/, '');

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${backendUrl}/api/:path*` }];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'geolocation=(self), camera=(), microphone=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
