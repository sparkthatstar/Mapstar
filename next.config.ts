
import type { NextConfig } from "next";

/**
 * Static CSP for the client app. Next.js App Router hydration scripts are
 * inline, so script-src/style-src keep 'unsafe-inline' until pages are
 * switched to nonce-based dynamic rendering. Everything else is allowlisted
 * to the origins the app actually uses: Supabase storage, Mapbox GL, Giphy
 * search, the Jitsi call iframe and the Google Maps embed iframe.
 */
function buildContentSecurityPolicy(): string {
  const isDev = process.env.NODE_ENV !== "production";

  let supabaseOrigin: string | null = null;
  let supabaseWsOrigin: string | null = null;
  try {
    const raw = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
    if (raw) {
      const parsed = new URL(raw);
      if (parsed.protocol === "https:") {
        supabaseOrigin = parsed.origin;
        supabaseWsOrigin = `wss://${parsed.host}`;
      }
    }
  } catch {
    // Ignore placeholder/invalid build-time URLs.
  }

  const supabaseSources = supabaseOrigin ? ` ${supabaseOrigin}` : "";
  const supabaseWsSource = supabaseWsOrigin ? ` ${supabaseWsOrigin}` : "";

  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' https://checkout.flutterwave.com https://*.flutterwave.com${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline' https://checkout.flutterwave.com https://*.flutterwave.com",
    `img-src 'self' data: blob: https://*.mapbox.com https://giphy.com https://*.giphy.com https://tenor.com https://*.tenor.com https://*.flutterwave.com${supabaseSources}`,
    `media-src 'self' data: blob:${supabaseSources}`,
    "font-src 'self' data: https://*.flutterwave.com",
    `connect-src 'self' https://api.mapbox.com https://events.mapbox.com https://*.mapbox.com https://api.giphy.com https://*.giphy.com https://api.flutterwave.com https://checkout.flutterwave.com https://*.flutterwave.com${supabaseSources}${supabaseWsSource}${isDev ? " ws:" : ""}`,
    "frame-src 'self' https://meet.jit.si https://maps.google.com https://www.google.com https://consent.google.com https://checkout.flutterwave.com https://checkout-v2.dev-flutterwave.com https://*.flutterwave.com",
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ];

  return directives.join("; ");
}

const contentSecurityPolicy = buildContentSecurityPolicy();

const nextConfig: NextConfig = {
  poweredByHeader: false,
  typescript: {
    ignoreBuildErrors: true,
  },
  serverExternalPackages: ["nodemailer"],
  reactStrictMode: false,
  // Next 16: eslint build config removed (lint runs separately); allowedDevOrigins is top-level.
  allowedDevOrigins: [
    "*.space-z.ai",
    "*.chatglm.cn",
  ],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(self), geolocation=(self), payment=(self), usb=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          { key: "X-DNS-Prefetch-Control", value: "off" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
        ],
      },
    ];
  },
};

export default nextConfig;
