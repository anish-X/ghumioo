import type { NextConfig } from "next";

const demoPreview = process.env.GHUMIOO_DEMO_PRODUCTION_PREVIEW === "true";
const nextConfig: NextConfig = {
  env: {
    GHUMIOO_WEBSITE_CONTENT_BUILD_ENABLED: String(!process.env.VERCEL && process.env.GHUMIOO_WEBSITE_CONTENT_FIXTURES === "true"),
  },
  outputFileTracingIncludes: {
    "/supplier/*/listings": ["./public/images/supplier-tours/**/*", "./public/images/supplier-listings/**/*"],
    "/operations/foundation/tour-listings": ["./public/images/supplier-tours/**/*", "./public/images/supplier-listings/**/*"],
  },
  ...(process.env.GHUMIOO_LOCAL_DEMO === "true" && {
    devIndicators: false,
    distDir: demoPreview ? ".local-demo/preview" : ".local-demo/next",
    typescript: { tsconfigPath: demoPreview ? ".local-demo/preview-tsconfig.json" : ".local-demo/tsconfig.json" },
  }),
  logging: {
    serverFunctions: false,
    browserToTerminal: false,
    incomingRequests: { ignore: [/^\/(?:api\/(?:auth|account)|account|operations|supplier|partners\/(?:apply|application)|login|register|forgot-password|reset-password|verify-email|verify-phone)(?:[/?]|$)/] },
  },
  async headers() {
    return ["/account/:path*", "/operations/foundation/:path*", "/partners/apply", "/partners/application/:path*", "/supplier/:path*", "/login", "/register", "/forgot-password", "/reset-password", "/verify-email/:path*", "/verify-phone", "/api/auth/:path*"].map((source) => ({
      source,
      headers: [
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Cache-Control", value: "private, no-store" },
      ],
    }));
  },
};

export default nextConfig;
