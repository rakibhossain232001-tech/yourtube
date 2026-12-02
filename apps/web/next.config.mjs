const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL || apiUrl;

function originOf(value) {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

const httpOrigins = [...new Set([originOf(apiUrl), originOf(socketUrl)].filter(Boolean))];
const wsOrigins = httpOrigins.map((origin) => origin.replace(/^http/, 'ws'));

const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com https://www.gstatic.com https://apis.google.com",
  "style-src 'self' 'unsafe-inline' https://checkout.razorpay.com",
  "img-src 'self' data: blob: https://res.cloudinary.com https://*.googleusercontent.com https://*.razorpay.com",
  "media-src 'self' blob: https://res.cloudinary.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  [
    "connect-src 'self'",
    ...httpOrigins,
    ...wsOrigins,
    'ws://localhost:*',
    'wss://localhost:*',
    'https://*.googleapis.com',
    'https://*.gstatic.com',
    'https://checkout.razorpay.com',
    'https://api.razorpay.com',
    'https://lumberjack.razorpay.com',
    'https://api.cloudinary.com',
    'https://res.cloudinary.com',
  ].join(' '),
  "frame-src 'self' https://checkout.razorpay.com https://api.razorpay.com https://*.firebaseapp.com https://accounts.google.com",
].join('; ');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: contentSecurityPolicy },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(self), microphone=(self), display-capture=(self), geolocation=()',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
