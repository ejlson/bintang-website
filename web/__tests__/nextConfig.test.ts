import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NextConfig } from "next";
import { matchHas } from "next/dist/shared/lib/router/utils/prepare-destination";
import archive from "@/lib/journal.archive.json";

type Has = NonNullable<Awaited<ReturnType<NonNullable<NextConfig["redirects"]>>>[number]["has"]>;

const WORKERS_DEV = "bintang-website.rough-pine-59be.workers.dev";
const VERSION_PREVIEW = `abc123-${WORKERS_DEV}`;
const WWW = "www.bintangrestaurant.co.uk";
const APEX = "bintangrestaurant.co.uk";

/** Load next.config.ts fresh, with BINTANG_PREVIEW set as given (or unset). */
async function loadConfig(previewEnv?: string): Promise<NextConfig> {
  vi.resetModules();
  if (previewEnv === undefined) vi.stubEnv("BINTANG_PREVIEW", undefined as unknown as string);
  else vi.stubEnv("BINTANG_PREVIEW", previewEnv);
  return (await import("../next.config")).default;
}

/** Whether a `has` list matches a request to the given Host, using Next's own matcher. */
const hostMatches = (has: Has | undefined, host: string) =>
  matchHas({ headers: { host } } as never, {}, has, []) !== false;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("next.config headers()", () => {
  it.each([[undefined], ["1"]])("has exactly one noindex rule, scoped to workers.dev hosts (BINTANG_PREVIEW=%s)", async (env) => {
    const config = await loadConfig(env);
    expect(config.headers).toBeTypeOf("function");
    const rules = await config.headers!();
    expect(rules).toEqual([
      {
        source: "/:path*",
        has: [{ type: "host", value: ".*\\.workers\\.dev" }],
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
    ]);
  });

  it("every rule sending X-Robots-Tag carries a host condition", async () => {
    const rules = await (await loadConfig()).headers!();
    const robots = rules.filter((r) => r.headers.some((h) => h.key.toLowerCase() === "x-robots-tag"));
    expect(robots.length).toBeGreaterThan(0);
    for (const r of robots) expect(r.has?.some((h) => h.type === "host")).toBe(true);
  });

  it.each([WORKERS_DEV, VERSION_PREVIEW, `${WORKERS_DEV}:443`, WORKERS_DEV.toUpperCase()])(
    "noindex applies on %s",
    async (host) => {
      const [rule] = await (await loadConfig()).headers!();
      expect(hostMatches(rule.has, host)).toBe(true);
    },
  );

  it.each([WWW, APEX, "localhost", "workers.dev.example.com", `${WWW}.evil`])(
    "noindex does not apply on %s",
    async (host) => {
      const [rule] = await (await loadConfig()).headers!();
      expect(hostMatches(rule.has, host)).toBe(false);
    },
  );
});

describe("next.config redirects()", () => {
  it("sends the bare domain to www first, as a permanent redirect keeping the path", async () => {
    const [first] = await (await loadConfig()).redirects!();
    expect(first).toEqual({
      source: "/:path*",
      has: [{ type: "host", value: "bintangrestaurant\\.co\\.uk" }],
      destination: "https://www.bintangrestaurant.co.uk/:path*",
      permanent: true,
    });
  });

  it("the apex rule matches only the bare domain", async () => {
    const [first] = await (await loadConfig()).redirects!();
    expect(hostMatches(first.has, APEX)).toBe(true);
    expect(hostMatches(first.has, `${APEX}:443`)).toBe(true);
    expect(hostMatches(first.has, WWW)).toBe(false);
    expect(hostMatches(first.has, WORKERS_DEV)).toBe(false);
    expect(hostMatches(first.has, VERSION_PREVIEW)).toBe(false);
  });

  it("only the apex rule is host-conditional", async () => {
    const rules = await (await loadConfig()).redirects!();
    expect(rules.filter((r) => r.has).length).toBe(1);
  });

  it("keeps the old Squarespace redirects, all permanent", async () => {
    const rules = await (await loadConfig()).redirects!();
    const map = Object.fromEntries(rules.slice(1).map((r) => [r.source, r.destination]));
    expect(map).toMatchObject({
      "/home": "/",
      "/menus0": "/menu",
      "/menus": "/menu",
      "/reservations": "/contact",
      "/large-group-bookings": "/contact/private-hire#large-groups",
      "/karaoke": "/contact/karaoke",
      "/private-hires": "/contact/private-hire",
      "/blog/2023/9/11/londons-best-new-cocktail-bintangs-clarified-ube-colada": "/journal/bintang-clarified-ube-colada",
      "/blog/:path*": "/journal",
    });
    for (const p of archive.posts) expect(map[p.oldPath]).toBe(`/journal/${p.slug}`);
    expect(rules.every((r) => r.permanent === true)).toBe(true);
    // The blog catch-all stays last, after the ported posts.
    expect(rules.at(-1)!.source).toBe("/blog/:path*");
  });
});

describe("scripts/preview-noindex.mjs", () => {
  const script = path.resolve(__dirname, "..", "scripts", "preview-noindex.mjs");
  let tmp: string | undefined;

  afterEach(() => {
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
    tmp = undefined;
  });

  /** Copy the script into a throwaway tree so it writes there, not into the real .open-next. */
  function sandbox(withAssets: boolean) {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bintang-noindex-"));
    fs.mkdirSync(path.join(tmp, "scripts"));
    fs.copyFileSync(script, path.join(tmp, "scripts", "preview-noindex.mjs"));
    const assets = path.join(tmp, ".open-next", "assets");
    if (withAssets) fs.mkdirSync(assets, { recursive: true });
    const run = () => execFileSync(process.execPath, [path.join(tmp!, "scripts", "preview-noindex.mjs")], { stdio: "pipe" });
    return { assets, run };
  }

  /** Cloudflare `_headers` URL pattern to a RegExp: one `*` splat, `:name`
   *  placeholders matching within a host label (as Cloudflare's own matcher does),
   *  and more than one `*` rejected, as wrangler rejects it. */
  const patternToRegExp = (p: string) => {
    if ((p.match(/\*/g) ?? []).length > 1) throw new Error(`more than one * in ${p}`);
    const esc = p.replace(/[.+?^${}()|[\]\\/]/g, "\\$&");
    return new RegExp(`^${esc.replace(/\*/g, ".*").replace(/:\w+/g, "[^./]+")}$`);
  };

  it("writes noindex rules for the workers.dev hosts only", () => {
    const { assets, run } = sandbox(true);
    run();
    const out = fs.readFileSync(path.join(assets, "_headers"), "utf8");
    expect(out).toBe(
      `https://${WORKERS_DEV}/*\n  X-Robots-Tag: noindex\n` +
        `https://:version-${WORKERS_DEV}/*\n  X-Robots-Tag: noindex\n`,
    );

    const res = out.split("\n").filter((l) => l.startsWith("https://")).map(patternToRegExp);
    const hit = (url: string) => res.some((re) => re.test(url));
    expect(hit(`https://${WORKERS_DEV}/media/hero.jpg`)).toBe(true);
    expect(hit(`https://${VERSION_PREVIEW}/_next/static/x.js`)).toBe(true);
    expect(hit(`https://${WWW}/media/hero.jpg`)).toBe(false);
    expect(hit(`https://${APEX}/media/hero.jpg`)).toBe(false);
  });

  it("fails when there is no .open-next/assets", () => {
    const { assets, run } = sandbox(false);
    expect(run).toThrow(/no \.open-next\/assets/);
    expect(fs.existsSync(path.join(assets, "_headers"))).toBe(false);
  });
});
