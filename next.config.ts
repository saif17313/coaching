import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Page titles and descriptions always go in <head> (search engines and PageSpeed read them there).
  htmlLimitedBots: /.*/,
  // HarfBuzz (text shaping for question-paper PDFs) loads its own WASM; keep it as a native Node package.
  serverExternalPackages: ["harfbuzzjs"],
  reactStrictMode: true,
  // Exam stack (ported from Shifat's Tales): pdfjs-dist's optional Node canvas is never used in the
  // browser, and the question-cutting and paper actions send up to a few MB.
  turbopack: { resolveAlias: { canvas: "./src/lib/empty-module.ts" } },
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  outputFileTracingIncludes: {
    "/api/v1/*/payments/*/receipt": ["./public/fonts/pdf/*.ttf", "./public/brand/icon-192.png", "./public/brand/bm-logo-white.png", "./node_modules/harfbuzzjs/dist/*"],
    "/api/v1/*/demo-workspace/receipts/*": ["./public/fonts/pdf/*.ttf", "./public/brand/icon-192.png", "./public/brand/bm-logo-white.png", "./node_modules/harfbuzzjs/dist/*"],
    "/api/v1/teacher/papers/*/pdf": ["./public/fonts/pdf/*.ttf", "./node_modules/harfbuzzjs/dist/*"],
  },
  async headers() {
    return [
      // Baseline security headers for every page and API response. Camera stays allowed for this site only
      // (ID-card QR scanning); the website may be framed only by itself (Website Admin live preview).
      { source: "/:path*", headers: [
        { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'; upgrade-insecure-requests" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      ] },
      { source: "/verify/:path*", headers: [
        { key: "Cache-Control", value: "private, no-store" },
        { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
        { key: "Referrer-Policy", value: "no-referrer" },
      ] },
      { source: "/exams/sets/verify/:path*", headers: [
        { key: "Cache-Control", value: "private, no-store" },
        { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
        { key: "Referrer-Policy", value: "no-referrer" },
      ] },
      { source: "/share/:path*", headers: [
        { key: "Cache-Control", value: "private, no-store" },
        { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
        { key: "Referrer-Policy", value: "no-referrer" },
      ] },
      // Self-hosted OCR engine and language models: public, versioned by package, cached for a week.
      { source: "/ocr/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }] },
    ];
  },
};

export default nextConfig;
