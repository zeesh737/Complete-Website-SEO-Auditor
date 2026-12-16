const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Content-Security-Policy", value: [
    "default-src 'self'", "base-uri 'self'", "object-src 'none'", "frame-ancestors 'self'",
    "script-src 'self' 'unsafe-inline'" + (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""),
    "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob: https:",
    "font-src 'self' data:", "connect-src 'self'" + (process.env.NODE_ENV === "development" ? " ws: wss:" : ""),
    "worker-src 'self' blob:", "form-action 'self'"
  ].join("; ") }
];
module.exports = {
  output: "standalone",
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/", has: [{ type: "query", key: "view", value: "audit|accessibility" }], destination: "/legacy-audit-redirect" }
      ],
      afterFiles: [],
      fallback: []
    };
  },
  async headers() { return [{ source: "/:path*", headers: securityHeaders }]; }
};
