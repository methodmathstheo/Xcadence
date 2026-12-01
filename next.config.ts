import type { NextConfig } from "next";

// STATIC_EXPORT=1 npm run build  → static site in ./out (used for previews)
// While the private upload endpoint is switched on (INGEST_KEY set), the page may also fetch from Instagram's media hosts.
const ingestSources = process.env.INGEST_KEY ? " https://*.cdninstagram.com https://*.fbcdn.net" : "";

// Sent with every response. The site has no logins or forms; these stop it being framed, sniffed or downgraded.
// The only outside content allowed is the SoundCloud player.
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  {
    key: "Content-Security-Policy",
    value:
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'self'" + ingestSources + "; frame-src https://w.soundcloud.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  ...(process.env.STATIC_EXPORT ? {} : { headers: async () => [{ source: "/:path*", headers: securityHeaders }] }),
  output: process.env.STATIC_EXPORT ? "export" : undefined,
  trailingSlash: !!process.env.STATIC_EXPORT,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
