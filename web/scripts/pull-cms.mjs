/* Pull the Journal and the menus from the Maginhawa Group's shared Sanity CMS.
 *
 * Asks for every post that mentions Bintang (tagged "bintang", or the word
 * in its title, summary or text), downloads each post's main photo into
 * public/cms/, and writes lib/journal.snapshot.json, which lib/journal.ts
 * reads. Same arrangement as the group site's and BUNSO's pull scripts.
 *
 * Also fetches Bintang's four menu documents (cms.menus.ids, published only)
 * into lib/menu.snapshot.json, which lib/menu.ts turns back into the shapes
 * the menu page uses. Every one must be there and well formed, or nothing is
 * written.
 *
 * Also pulls every photo and film on the site's pages (the bintangMedia
 * document) into public/cms-media/ and lib/media.snapshot.json, cropping the
 * photos and re-encoding the films: see pull-media.mjs.
 *
 * The snapshots and photos are committed, so the site, its tests and `next
 * dev` work offline and visitors never touch Sanity. `npm run build` pulls
 * first so a deploy carries the latest posts and menus; it fails loudly if
 * the CMS can't be reached rather than shipping old ones without saying so.
 *
 * Only downloads from Sanity's image host for this project, only WebP/JPEG,
 * only up to MAX_BYTES, never follows a redirect, and names every file after
 * Sanity's content hash, so nothing typed in the Studio picks a URL or path.
 *
 *   npm run pull-cms
 *   SKIP_CMS_PULL=1 npm run build    builds from the committed snapshot (Sanity down)
 */
import fs from "node:fs/promises";
import path from "node:path";
import cms from "../lib/cms.json" with { type: "json" };
import { cleanupMedia, prepareMedia } from "./pull-media.mjs";
import { query } from "./sanity-query.mjs";

if (process.env.SKIP_CMS_PULL === "1") {
  console.log("pull-cms: SKIP_CMS_PULL=1, using the committed snapshot.");
  process.exit(0);
}

const ROOT = path.resolve(import.meta.dirname, "..");
const IMAGE_DIR = path.join(ROOT, cms.imageDir);
// Photos land here and replace the old set only once every one has arrived.
const WORK_DIR = `${IMAGE_DIR}.partial`;
const SNAPSHOT = path.join(ROOT, cms.snapshot);
const MENU_SNAPSHOT = path.join(ROOT, cms.menus.snapshot);
const CDN = `https://cdn.sanity.io/images/${cms.project}/${cms.dataset}/`;
const MAX_BYTES = 15 * 1024 * 1024;
const TYPES = { "image/webp": "webp", "image/jpeg": "jpg" };
/** Saved width; next/image resizes from here. */
const WIDTH = 1600;

/** "image-374db48…-1600x1067-jpg" -> "374db48…". Anything else is refused. */
function hashOf(asset) {
  const m = /^image-([a-f0-9]{20,64})-\d+x\d+-[a-z]+$/.exec(asset?._id ?? "");
  if (!m) throw new Error(`pull-cms: unexpected image id ${JSON.stringify(asset?._id)}`);
  if (!asset.url?.startsWith(CDN)) throw new Error(`pull-cms: image not on ${CDN}: ${asset.url}`);
  return m[1];
}

const images = new Map();
async function localImage(asset) {
  if (images.has(asset._id)) return images.get(asset._id);
  const hash = hashOf(asset);
  // Never wider than the original: Sanity would upscale.
  const w = Math.min(WIDTH, asset.w);
  const url = `${asset.url}?${new URLSearchParams({ w: String(w), fm: "webp", q: "80" })}`;
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`pull-cms: ${res.status} for ${url}`);
  if (Number(res.headers.get("content-length")) > MAX_BYTES) throw new Error(`pull-cms: ${url} is too large`);
  const ext = TYPES[(res.headers.get("content-type") ?? "").split(";")[0]];
  if (!ext) throw new Error(`pull-cms: ${url} is ${res.headers.get("content-type")}, not WebP/JPEG`);
  const body = Buffer.from(await res.arrayBuffer());
  if (body.length > MAX_BYTES) throw new Error(`pull-cms: ${url} is ${body.length} bytes`);
  const file = `${hash}.${ext}`;
  await fs.writeFile(path.join(WORK_DIR, file), body);
  const image = { src: `${cms.imagePath}/${file}`, width: w, height: Math.round((asset.h * w) / asset.w) };
  images.set(asset._id, image);
  return image;
}

const KINDS = new Set(["ours", "press", "link"]);
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Everything lib/journal.ts relies on, checked before anything on disk changes. */
function check(p) {
  const where = `pull-cms: "${p.slug}"`;
  if (!SLUG.test(p.slug ?? "")) throw new Error(`pull-cms: bad slug ${JSON.stringify(p.slug)}`);
  if (!DATE.test(p.date ?? "")) throw new Error(`${where} has no YYYY-MM-DD date`);
  if (!p.title?.trim()) throw new Error(`${where} has no title`);
  if (!p.summary?.trim()) throw new Error(`${where} has no summary`);
  if (!KINDS.has(p.kind)) throw new Error(`${where} has unknown kind ${JSON.stringify(p.kind)}`);
  if (p.kind !== "ours" && !p.url?.startsWith("https://")) throw new Error(`${where} has no https link`);
  if (p.kind === "press" && !p.outlet) throw new Error(`${where} has no publication`);
  hashOf(p.image?.asset);
}

/* ---------- Menus ---------- */

const DIETARY = new Set(["v", "gf", "ve", "pn"]);
const isText = (v) => typeof v === "string" && v.trim() !== "";
const optText = (v) => v == null || typeof v === "string";
const optBool = (v) => v == null || typeof v === "boolean";
/** Drop the nulls GROQ gives for fields an editor left empty, and empty strings. */
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== ""));

/** Everything lib/menu.ts relies on, checked before anything on disk changes. */
function checkMenu(m) {
  const where = `pull-cms: menu "${m.id}"`;
  if (m.restaurant !== "bintang") throw new Error(`${where} belongs to ${JSON.stringify(m.restaurant)}, not bintang`);
  if (!Array.isArray(m.sections) || m.sections.length === 0) throw new Error(`${where} has no sections`);
  /* The printed sheets this site has a karaoke line and legal notes for
     (SHEETS in lib/menu.ts, which a test keeps in step with cms.json). */
  const parts = cms.menus.parts[m.id] ?? [];
  m.sections.forEach((s, si) => {
    const at = `${where}, section ${si + 1} (${JSON.stringify(s?.title)})`;
    if (!isText(s?.part)) throw new Error(`${at} has no part`);
    if (!parts.includes(s.part)) throw new Error(`${at} is in part ${JSON.stringify(s.part)}; this site knows ${parts.join(", ")}`);
    if (!isText(s.title)) throw new Error(`${at} has no heading`);
    for (const f of ["subtitle", "intro", "priceLabel", "foot"]) if (!optText(s[f])) throw new Error(`${at}: ${f} is not text`);
    for (const f of ["boxed", "wide"]) if (!optBool(s[f])) throw new Error(`${at}: ${f} is not true/false`);
    if (!Array.isArray(s.items)) throw new Error(`${at} has no dishes`);
    s.items.forEach((i, ii) => {
      const it = `${at}, dish ${ii + 1} (${JSON.stringify(i?.name)})`;
      if (!isText(i?.name)) throw new Error(`${it} has no name`);
      for (const f of ["price", "description", "note"]) if (!optText(i[f])) throw new Error(`${it}: ${f} is not text`);
      if (!optBool(i.hide)) throw new Error(`${it}: hide is not true/false`);
      if (i.dietary != null && !(Array.isArray(i.dietary) && i.dietary.every((d) => DIETARY.has(d))))
        throw new Error(`${it} has unknown marks ${JSON.stringify(i.dietary)}`);
    });
  });
  /* Each sheet keeps a visible dish: the allergen, halal and service-charge
     notes and the karaoke line hang off a sheet, and an empty sheet is not
     printed, so hiding all of one would silently drop them. */
  for (const part of parts) {
    const shown = m.sections.some((s) => s.part === part && s.items.some((i) => !i.hide));
    if (!shown) throw new Error(`${where}: every dish on its ${JSON.stringify(part)} sheet is hidden. Show at least one.`);
  }
}

/** The four menus, in cms.menus.ids order, as plain JSON for lib/menu.ts. */
async function pullMenus() {
  const { ids } = cms.menus;
  const docs = await query(cms.menus.query, { ids });
  if (!Array.isArray(docs)) throw new Error("pull-cms: the menu query did not return a list.");
  const missing = ids.filter((id) => !docs.some((d) => d?.id === id));
  if (missing.length) throw new Error(`pull-cms: menus missing from the CMS (or not published): ${missing.join(", ")}`);
  return ids.map((id) => {
    const m = docs.find((d) => d.id === id);
    checkMenu(m);
    return {
      id: m.id,
      title: m.title,
      /* A dish ticked "Hide for now" never reaches the snapshot: it is
         committed and the menu ships in the page's public JavaScript, where a
         hidden dish would be readable. A section left empty goes too. */
      sections: m.sections
        .map((s) => ({ ...s, items: s.items.filter((i) => !i.hide) }))
        .filter((s) => s.items.length > 0)
        .map((s) =>
          clean({
            part: s.part,
            title: s.title,
            subtitle: s.subtitle,
            intro: s.intro,
            priceLabel: s.priceLabel,
            foot: s.foot,
            boxed: s.boxed || undefined,
            wide: s.wide || undefined,
            items: s.items.map((i) =>
              clean({
                name: i.name,
                price: i.price,
                description: i.description,
                note: i.note,
                dietary: i.dietary?.length ? i.dietary : undefined,
              }),
            ),
          }),
        ),
    };
  });
}

/* ---------- Pull ---------- */

async function pull() {
  // Menus first: a bad or missing menu stops the pull before anything on disk changes.
  const menus = await pullMenus();
  const posts = await query(cms.query);
  /* An empty answer is far more likely a broken query or a private dataset
     than a journal with nothing in it, and an empty snapshot also fails
     `next build` (the post route must prerender at least one page). */
  if (!Array.isArray(posts) || posts.length === 0) throw new Error("pull-cms: the CMS returned no posts; keeping the last snapshot.");
  posts.forEach(check);
  await fs.rm(WORK_DIR, { recursive: true, force: true });
  await fs.mkdir(WORK_DIR, { recursive: true });

  const shaped = [];
  for (const p of posts) {
    shaped.push({
      kind: p.kind,
      slug: p.slug,
      title: p.title,
      date: p.date,
      summary: p.summary,
      restaurants: p.restaurants ?? [],
      category: p.category ?? null,
      url: p.url ?? null,
      outlet: p.outlet ?? null,
      image: { ...(await localImage(p.image.asset)), alt: p.image.alt ?? "" },
    });
  }

  // The site's photos and films, prepared beside the last good set.
  const media = await prepareMedia(query);

  // Write the new snapshots beside the old ones first, so the swap below is quick renames.
  await fs.writeFile(`${SNAPSHOT}.partial`, `${JSON.stringify({ posts: shaped }, null, 2)}\n`);
  await fs.writeFile(`${MENU_SNAPSHOT}.partial`, `${JSON.stringify({ menus }, null, 2)}\n`);
  // The media first: its swap can put the last good set back, so a failure there changes nothing.
  await media.swap();
  await fs.rm(IMAGE_DIR, { recursive: true, force: true });
  await fs.rename(WORK_DIR, IMAGE_DIR);
  await fs.rename(`${SNAPSHOT}.partial`, SNAPSHOT);
  await fs.rename(`${MENU_SNAPSHOT}.partial`, MENU_SNAPSHOT);
  console.log(`pull-cms: ${shaped.length} posts, ${images.size} photos -> ${cms.imageDir}`);
  const sections = menus.reduce((n, m) => n + m.sections.length, 0);
  console.log(`pull-cms: ${menus.length} menus, ${sections} sections -> ${cms.menus.snapshot}`);
  console.log(`pull-cms: ${media.summary}`);
}

try {
  await pull();
} finally {
  // A failed pull leaves the last good set alone and nothing half-written in public/.
  await fs.rm(WORK_DIR, { recursive: true, force: true });
  await fs.rm(`${SNAPSHOT}.partial`, { force: true });
  await fs.rm(`${MENU_SNAPSHOT}.partial`, { force: true });
  await cleanupMedia();
}
