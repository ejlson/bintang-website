import type { NextConfig } from "next";
import archive from "./lib/journal.archive.json";
import securityHeaders from "./lib/security-headers.json";

/** Set by the Cloudflare (OpenNext) build (open-next.config.ts), never by `npm run build`. */
const preview = process.env.BINTANG_PREVIEW === "1";

const nextConfig: NextConfig = {
  /* Off in the Cloudflare preview build: OpenNext does not support Cache
     Components yet (opennextjs-cloudflare PR #1318), and with them on the
     Worker hangs on every request. Every page here is prerendered anyway. */
  cacheComponents: !preview,
  partialPrefetching: !preview,
  // Hide the on-screen route indicator in dev; errors still surface.
  devIndicators: false,
  // No `X-Powered-By: Next.js` on responses.
  poweredByHeader: false,
  // Lets a phone on the same Wi-Fi load the dev server from the Mac's LAN
  // address (dev only; ignored by builds). Update if the Mac's IP changes.
  allowedDevOrigins: ["192.168.1.149"],
  // 301s from the old Squarespace site's URLs, so links and search rankings carry over.
  redirects: async () => [
    // The bare domain goes to www, the site's one address (SITE_URL in lib/seo.ts),
    // as it did on Squarespace. Static files never reach Next, so they skip this.
    {
      source: "/:path*",
      has: [{ type: "host", value: "bintangrestaurant\\.co\\.uk" }],
      destination: "https://www.bintangrestaurant.co.uk/:path*",
      permanent: true,
    },
    { source: "/home", destination: "/", permanent: true },
    { source: "/menus0", destination: "/menu", permanent: true },
    { source: "/menus", destination: "/menu", permanent: true },
    { source: "/reservations", destination: "/contact", permanent: true },
    // Private hire and large groups share one page; the old large-group page lands on its section.
    { source: "/large-group-bookings", destination: "/contact/private-hire#large-groups", permanent: true },
    { source: "/karaoke", destination: "/contact/karaoke", permanent: true },
    { source: "/private-hires", destination: "/contact/private-hire", permanent: true },
    {
      source: "/blog/2023/9/11/londons-best-new-cocktail-bintangs-clarified-ube-colada",
      destination: "/journal/bintang-clarified-ube-colada",
      permanent: true,
    },
    // The old blog's evergreen posts, ported in full (lib/journal.ts). Before the catch-all.
    ...archive.posts.map((p) => ({ source: p.oldPath, destination: `/journal/${p.slug}`, permanent: true })),
    // Everything else from the old blog (seasonal offers, tag and category pages).
    { source: "/blog/:path*", destination: "/journal", permanent: true },
  ],
  // The workers.dev address (and its version previews) must never be indexed;
  // the real domain must be. Static files get the same rule from
  // scripts/preview-noindex.mjs.
  headers: async () => [
    {
      source: "/:path*",
      has: [{ type: "host", value: ".*\\.workers\\.dev" }],
      headers: [{ key: "X-Robots-Tag", value: "noindex" }],
    },
    // Security headers on every page, every host (lib/security-headers.json).
    // HSTS has no includeSubDomains, so other subdomains are not forced to
    // https. Static files get the same list from scripts/preview-noindex.mjs.
    { source: "/:path*", headers: securityHeaders },
  ],
};

export default nextConfig;
