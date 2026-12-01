/* Static files (photos, video, _next/static) on Cloudflare are served
 * straight from the assets binding and never reach Next, so its headers do not
 * apply to them. A `_headers` file in the built assets gives them:
 *
 *  - `X-Robots-Tag: noindex` on the workers.dev address only (and its version
 *    previews, `<version>-bintang-website...`), matching next.config.ts; on
 *    www.bintangrestaurant.co.uk they stay indexable.
 *  - the security headers (lib/security-headers.json) on every host, the same
 *    list next.config.ts sends with pages.
 *
 * Runs after `opennextjs-cloudflare build` (npm run preview:build); public/ and
 * `npm run build` are untouched.
 */
import fs from "node:fs";
import path from "node:path";
import securityHeaders from "../lib/security-headers.json" with { type: "json" };

const WORKERS_DEV_HOST = "bintang-website.rough-pine-59be.workers.dev";

const assets = path.resolve(import.meta.dirname, "..", ".open-next", "assets");
if (!fs.existsSync(assets)) throw new Error("preview-noindex: no .open-next/assets; run opennextjs-cloudflare build first");
// One `*` per rule is allowed, so the version-preview host takes a named placeholder.
const rule = (host) => `https://${host}/*\n  X-Robots-Tag: noindex\n`;
const security = `/*\n${securityHeaders.map((h) => `  ${h.key}: ${h.value}\n`).join("")}`;
fs.writeFileSync(
  path.join(assets, "_headers"),
  rule(WORKERS_DEV_HOST) + rule(`:version-${WORKERS_DEV_HOST}`) + security,
);
console.log("preview-noindex: wrote .open-next/assets/_headers");
