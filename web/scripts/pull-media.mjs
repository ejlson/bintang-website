/* Pull the site's photos and films from the CMS (the one fixed document
 * "Bintang – site photos & films", bintangMedia) into public/cms-media/ and
 * lib/media.snapshot.json, which lib/media.ts reads. Called by pull-cms.mjs;
 * `npm run pull-media` runs it alone.
 *
 * Photos: each spot is cropped to its size (lib/media.spots.json) around the
 * editor's hotspot, inside their crop, by Sanity's image service, and saved as
 * WebP (and JPEG for link previews). Never upscaled.
 *
 * Films: downloaded as uploaded, then trimmed (start, length), cropped to the
 * spot's size around the middle, capped at 30 fps and re-encoded as H.264
 * with no sound by ffmpeg (ffmpeg-static, so Cloudflare's build has it).
 * Gallery clips play their moment forwards then backwards, so they loop
 * without a jump. A poster comes from the editor's upload, or else the film's
 * first frame.
 *
 * Every output is named after the input and the recipe, so an unchanged spot
 * reuses the committed file: no download, no encode. Same rules as the
 * Journal photos: only Sanity's hosts for this project, no redirects, size
 * limits, file names from Sanity's content hash, and all-or-nothing: any
 * problem stops the pull and leaves the last good set in place.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import cms from "../lib/cms.json" with { type: "json" };
import spots from "../lib/media.spots.json" with { type: "json" };

/** Bump to re-encode every film and re-crop every photo (a changed recipe). */
const RECIPE = 1;

const ROOT = path.resolve(import.meta.dirname, "..");
const { id: DOC_ID, snapshot, dir, path: PUBLIC_PATH } = cms.media;
const MEDIA_DIR = path.join(ROOT, dir);
const WORK_DIR = `${MEDIA_DIR}.partial`;
const SNAPSHOT = path.join(ROOT, snapshot);
const IMAGES_CDN = `https://cdn.sanity.io/images/${cms.project}/${cms.dataset}/`;
const FILES_CDN = `https://cdn.sanity.io/files/${cms.project}/${cms.dataset}/`;
const MB = 1024 * 1024;
const { limits } = spots;
const MAX_PHOTO_BYTES = 15 * MB;
const IMAGE_TYPES = { "image/webp": "webp", "image/jpeg": "jpg" };

/* ---------- The query ---------- */

const IMAGE = `{ crop, hotspot, "asset": asset->{ _id, url, "w": metadata.dimensions.width, "h": metadata.dimensions.height } }`;
const FILE = `asset->{ _id, url, size }`;
const PHOTO = `{ alt, crop, hotspot, "asset": asset->{ _id, url, "w": metadata.dimensions.width, "h": metadata.dimensions.height } }`;
const FILM = `{ start, length, "file": file.${FILE}, "poster": poster${IMAGE} }`;
const TILE = `{ name, "image": image${IMAGE}, "clip": clip{ start, length, "file": file.${FILE} } }`;

export const MEDIA_QUERY = `*[_id == $id][0]{ ${[
  ...Object.keys(spots.films).map((f) => `${f}${FILM}`),
  ...Object.keys(spots.photos).map((f) => `${f}${PHOTO}`),
  ...Object.values(spots.gallery).map((g) => `${g.field}${TILE}`),
].join(", ")} }`;

/* ---------- Checks ---------- */

const fail = (message) => {
  throw new Error(`pull-media: ${message}`);
};
const isText = (v) => typeof v === "string" && v.trim() !== "";
const optSeconds = (v) => v == null || (typeof v === "number" && Number.isFinite(v) && v >= 0);

/** "image-<hash>-1600x900-jpg" -> hash; the URL must be this project's. */
function imageHash(asset, where) {
  const m = /^image-([a-f0-9]{20,64})-\d+x\d+-[a-z]+$/.exec(asset?._id ?? "");
  if (!m) fail(`${where}: no photo (or an unexpected id ${JSON.stringify(asset?._id)})`);
  if (!asset.url?.startsWith(IMAGES_CDN)) fail(`${where}: photo not on ${IMAGES_CDN}`);
  if (!(asset.w > 0 && asset.h > 0)) fail(`${where}: photo has no size`);
  return m[1];
}

/** "file-<hash>-mp4" -> hash; MP4 or MOV only, this project's, within the upload limit. */
function fileHash(asset, where) {
  const m = /^file-([a-f0-9]{20,64})-(mp4|mov)$/.exec(asset?._id ?? "");
  if (!m) fail(`${where}: no MP4/MOV film (or an unexpected id ${JSON.stringify(asset?._id)})`);
  if (asset.url !== `${FILES_CDN}${m[1]}.${m[2]}`) fail(`${where}: film not on ${FILES_CDN}`);
  if (typeof asset.size === "number" && asset.size > limits.uploadMaxMB * MB) {
    fail(`${where}: film is ${Math.round(asset.size / MB)} MB; the limit is ${limits.uploadMaxMB}`);
  }
  return m[1];
}

/** Everything the site relies on, checked before anything is fetched or encoded. */
export function checkDoc(doc) {
  if (!doc || typeof doc !== "object") fail(`"${DOC_ID}" is not in the CMS (or not published)`);
  for (const field of Object.keys(spots.films)) {
    const f = doc[field];
    const where = `"${field}"`;
    fileHash(f?.file, where);
    if (!optSeconds(f.start)) fail(`${where}: start is not a number of seconds`);
    if (f.length != null && !(optSeconds(f.length) && f.length >= 1 && f.length <= limits.filmMaxSeconds)) {
      fail(`${where}: length must be 1–${limits.filmMaxSeconds} seconds`);
    }
    if (f.poster?.asset) imageHash(f.poster.asset, `${where}'s poster`);
  }
  for (const field of Object.keys(spots.photos)) {
    const p = doc[field];
    imageHash(p?.asset, `"${field}"`);
    if (!isText(p.alt)) fail(`"${field}" has no description`);
  }
  for (const [id, { field }] of Object.entries(spots.gallery)) {
    const t = doc[field];
    const where = `gallery "${field}" (${id})`;
    imageHash(t?.image?.asset, where);
    if (!isText(t.name)) fail(`${where} has no name`);
    /* A clip whose film was removed in the Studio comes back as {} or times
       alone: that tile is a photo. */
    if (t.clip?.file) {
      fileHash(t.clip.file, `${where}'s clip`);
      if (!optSeconds(t.clip.start)) fail(`${where}'s clip: start is not a number of seconds`);
      const { length } = t.clip;
      if (length != null && !(typeof length === "number" && length >= limits.clipMinSeconds && length <= limits.clipMaxSeconds)) {
        fail(`${where}'s clip: length must be ${limits.clipMinSeconds}–${limits.clipMaxSeconds} seconds`);
      }
    }
  }
}

/* ---------- Photos ---------- */

const key = (...parts) => createHash("sha256").update(JSON.stringify([RECIPE, ...parts])).digest("hex").slice(0, 16);
const fileExists = (p) => fs.stat(p).then((s) => s.isFile(), () => false);

/** A file from the last good set, if it is there: copied, not fetched again. */
async function reuse(name) {
  if (!(await fileExists(path.join(MEDIA_DIR, name)))) return false;
  await fs.copyFile(path.join(MEDIA_DIR, name), path.join(WORK_DIR, name));
  return true;
}

/**
 * The part of the photo a width×height spot shows: the largest box of that
 * shape inside the editor's crop, centred on their hotspot as far as it can
 * be. The same rule as Sanity's own image-url builder. Pixels of the original.
 */
export function cropRect(img, width, height) {
  const { w, h } = img.asset;
  const c = { top: 0, bottom: 0, left: 0, right: 0, ...img.crop };
  const cx = c.left * w;
  const cy = c.top * h;
  const cw = w * (1 - c.left - c.right);
  const ch = h * (1 - c.top - c.bottom);
  const aspect = width / height;
  const bw = cw / ch > aspect ? ch * aspect : cw;
  const bh = bw / aspect;
  const hx = (img.hotspot?.x ?? 0.5) * w;
  const hy = (img.hotspot?.y ?? 0.5) * h;
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  // Rounded first, then placed, so the box can't spill a pixel past the crop.
  const rw = Math.max(1, Math.min(Math.round(bw), Math.floor(cx + cw) - Math.ceil(cx)));
  const rh = Math.max(1, Math.min(Math.round(bh), Math.floor(cy + ch) - Math.ceil(cy)));
  const x = Math.round(clamp(hx - rw / 2, Math.ceil(cx), Math.floor(cx + cw) - rw));
  const y = Math.round(clamp(hy - rh / 2, Math.ceil(cy), Math.floor(cy + ch) - rh));
  return [x, y, rw, rh];
}

async function fetchImage(url, name) {
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(60_000) });
  if (!res.ok) fail(`${res.status} for ${url}`);
  const type = (res.headers.get("content-type") ?? "").split(";")[0];
  if (!IMAGE_TYPES[type]) fail(`${url} is ${type}, not WebP/JPEG`);
  if (Number(res.headers.get("content-length")) > MAX_PHOTO_BYTES) fail(`${url} is too large`);
  const body = Buffer.from(await res.arrayBuffer());
  if (body.length > MAX_PHOTO_BYTES) fail(`${url} is ${body.length} bytes`);
  await fs.writeFile(path.join(WORK_DIR, name), body);
}

/** A photo cropped to width×height (never upscaled): WebP, plus JPEG when `og`. */
async function photo(img, width, height, og, where) {
  const hash = imageHash(img.asset, where);
  const rect = cropRect(img, width, height);
  // Never wider than the part of the original it comes from: Sanity would upscale.
  const w = Math.min(width, rect[2]);
  const h = Math.round((w * height) / width);
  const base = `${hash.slice(0, 16)}-${key(hash, rect, w, h)}`;
  const out = { src: `${PUBLIC_PATH}/${base}.webp`, width: w, height: h };
  const formats = og ? ["webp", "jpg"] : ["webp"];
  for (const fm of formats) {
    const name = `${base}.${fm}`;
    if (await reuse(name)) continue;
    const params = new URLSearchParams({ rect: rect.join(","), w: String(w), h: String(h), fm, q: "80" });
    await fetchImage(`${img.asset.url}?${params}`, name);
  }
  if (og) out.jpg = `${PUBLIC_PATH}/${base}.jpg`;
  return out;
}

/* ---------- Films ---------- */

let ffmpegPath;
/** Runs ffmpeg; resolves with what it printed to stdout. */
async function ffmpeg(args) {
  ffmpegPath ??= (await import("ffmpeg-static")).default;
  if (!ffmpegPath) fail("ffmpeg-static has no binary for this machine");
  if (!(await fileExists(ffmpegPath))) fail(`ffmpeg isn't installed at ${ffmpegPath} (ffmpeg-static's install script didn't run or couldn't download it)`);
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`pull-media: ffmpeg failed (${code}): ${err.trim().slice(-500)}`))));
  });
}

/**
 * One line in the build log saying whether ffmpeg runs here. Never fails the
 * build: a build where no film changed doesn't need it. But when it can't
 * run, changing a film in the Studio will fail the build, so say so up front.
 */
export async function ffmpegStatus() {
  try {
    const version = (await ffmpeg(["-version"])).split("\n")[0].trim();
    return `pull-media: ffmpeg runs here (${version})`;
  } catch (err) {
    const why = String(err?.message ?? err).replace(/^pull-media: /, "");
    return `pull-media: WARNING ffmpeg can't run here: ${why}. Photos still update; a changed film or clip will fail this build until it's fixed (or run \`npm run pull-media\` on a Mac and push).`;
  }
}

/** How many video frames a file holds; 0 when it has no video stream. Any
 *  other failure (ffmpeg missing, a broken file) is thrown as it is, never
 *  read as "no frames". The frames are decoded, not stream-copied: ffmpeg 7.0
 *  (what Cloudflare's build has) prints no "frame=" progress for a copy, so a
 *  copy always read as 0 there. */
async function frames(file) {
  try {
    const out = await ffmpeg(["-i", file, "-map", "0:v:0", "-f", "null", "-progress", "pipe:1", "-"]);
    return Number([...out.matchAll(/^frame=(\d+)$/gm)].at(-1)?.[1] ?? 0);
  } catch (err) {
    if (/matches no streams|does not contain any stream/.test(String(err?.message))) return 0;
    throw err;
  }
}

/* Per pull (reset by prepareMedia): the films downloaded so far, and where. */
let downloads;
let TMP;
/** The uploaded film on disk (once per asset), within the upload limit. */
function download(asset, where) {
  const hash = fileHash(asset, where);
  if (!downloads.has(hash)) {
    downloads.set(
      hash,
      (async () => {
        const res = await fetch(asset.url, { redirect: "error", signal: AbortSignal.timeout(10 * 60_000) });
        if (!res.ok || !res.body) fail(`${res.status} for ${asset.url}`);
        if (Number(res.headers.get("content-length")) > limits.uploadMaxMB * MB) fail(`${where}: film is too large`);
        const file = path.join(TMP, `${hash}${path.extname(asset.url)}`);
        const out = createWriteStream(file);
        let bytes = 0;
        try {
          for await (const chunk of res.body) {
            bytes += chunk.length;
            if (bytes > limits.uploadMaxMB * MB) fail(`${where}: film is over ${limits.uploadMaxMB} MB`);
            if (!out.write(chunk)) await new Promise((r) => out.once("drain", r));
          }
        } finally {
          await new Promise((r) => out.end(r));
        }
        return file;
      })(),
    );
  }
  return downloads.get(hash);
}

const H264 = ["-c:v", "libx264", "-preset", "medium", "-crf", "23", "-profile:v", "high", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an"];
const cover = (w, h) => `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1`;

/** Checks a film encoded in this pull. Reused files were checked when they
 *  were encoded, so a build where no film changed never needs ffmpeg. */
async function checkOutput(name, where, start) {
  /* ffmpeg succeeds with an empty file when "Start at" is past the film's end. */
  if ((await frames(path.join(WORK_DIR, name))) === 0) {
    fail(`${where}: the encoded film has no frames. Is "Start at" (${start} s) past the end of the film?`);
  }
  const { size } = await fs.stat(path.join(WORK_DIR, name));
  if (size > limits.outputMaxMB * MB) {
    fail(`${where}: the encoded film is ${(size / MB).toFixed(1)} MB, over ${limits.outputMaxMB} MB. Set a shorter "Play for" in the Studio.`);
  }
}

/** A page film: trimmed, cropped, no sound, ≤ 30 s and 30 fps; poster uploaded or its first frame. */
async function film(field, f) {
  const { width, height, og } = spots.films[field];
  const where = `"${field}"`;
  const hash = fileHash(f.file, where);
  const start = f.start ?? 0;
  const length = Math.min(f.length ?? limits.filmMaxSeconds, limits.filmMaxSeconds);
  const base = `film-${hash.slice(0, 12)}-${key(hash, width, height, start, length, limits.filmMaxFps)}`;
  if (!(await reuse(`${base}.mp4`))) {
    const src = await download(f.file, where);
    await ffmpeg([
      "-ss", String(start), "-t", String(length), "-i", src,
      "-vf", cover(width, height), "-fpsmax", String(limits.filmMaxFps), ...H264,
      path.join(WORK_DIR, `${base}.mp4`),
    ]);
    await checkOutput(`${base}.mp4`, where, start);
  }
  let poster;
  if (f.poster?.asset) {
    poster = await photo(f.poster, width, height, og, `${where}'s poster`);
  } else {
    const formats = [["webp", ["-c:v", "libwebp", "-quality", "80"]], ["jpg", ["-q:v", "3"]]];
    for (const [ext, codec] of og ? formats : formats.slice(0, 1)) {
      const name = `${base}.${ext}`;
      if (await reuse(name)) continue;
      await ffmpeg(["-i", path.join(WORK_DIR, `${base}.mp4`), "-frames:v", "1", ...codec, path.join(WORK_DIR, name)]);
    }
    poster = { src: `${PUBLIC_PATH}/${base}.webp`, width, height, ...(og ? { jpg: `${PUBLIC_PATH}/${base}.jpg` } : {}) };
  }
  return { src: `${PUBLIC_PATH}/${base}.mp4`, width, height, poster };
}

/** A gallery clip: its moment forwards, then backwards, at 25 fps, no sound. */
async function clip(id, shape, c) {
  const [width, height] = spots.shapes[shape].clip;
  const where = `gallery "${id}"'s clip`;
  const hash = fileHash(c.file, where);
  const start = c.start ?? 0;
  const length = c.length ?? limits.clipDefaultSeconds;
  const base = `clip-${hash.slice(0, 12)}-${key(hash, width, height, start, length, limits.clipFps)}`;
  if (!(await reuse(`${base}.mp4`))) {
    const src = await download(c.file, where);
    await ffmpeg([
      "-ss", String(start), "-t", String(length), "-i", src,
      "-filter_complex", `[0:v]fps=${limits.clipFps},${cover(width, height)},split[f][b];[b]reverse[r];[f][r]concat=n=2:v=1:a=0[v]`,
      "-map", "[v]", ...H264,
      path.join(WORK_DIR, `${base}.mp4`),
    ]);
    await checkOutput(`${base}.mp4`, where, start);
  }
  return `${PUBLIC_PATH}/${base}.mp4`;
}

/* ---------- Pull ---------- */

/**
 * Fetches, checks and prepares everything beside the last good set. Returns
 * `swap`, which puts it in place (quick renames), so pull-cms.mjs can swap
 * the media, Journal and menus together once all of them are ready.
 */
export async function prepareMedia(query) {
  console.log(await ffmpegStatus());
  const doc = await query(MEDIA_QUERY, { id: DOC_ID });
  checkDoc(doc);
  await fs.rm(WORK_DIR, { recursive: true, force: true });
  await fs.mkdir(WORK_DIR, { recursive: true });
  downloads = new Map();
  TMP = await fs.mkdtemp(path.join(os.tmpdir(), "bintang-media-"));
  try {
    const films = {};
    for (const field of Object.keys(spots.films)) films[field] = await film(field, doc[field]);
    const photos = {};
    for (const [field, s] of Object.entries(spots.photos)) {
      photos[field] = { ...(await photo(doc[field], s.width, s.height, s.og, `"${field}"`)), alt: doc[field].alt.trim() };
    }
    const gallery = {};
    for (const [id, { field, shape, og }] of Object.entries(spots.gallery)) {
      const t = doc[field];
      const [w, h] = spots.shapes[shape].photo;
      gallery[id] = {
        ...(await photo(t.image, w, h, og, `gallery "${field}"`)),
        name: t.name.trim(),
        ...(t.clip?.file ? { video: await clip(id, shape, t.clip) } : {}),
      };
    }
    const snap = { films, photos, gallery };
    await fs.writeFile(`${SNAPSHOT}.partial`, `${JSON.stringify(snap, null, 2)}\n`);
    const files = (await fs.readdir(WORK_DIR)).length;
    return {
      summary: `${Object.keys(films).length} films, ${Object.keys(photos).length} photos, ${Object.keys(gallery).length} gallery tiles (${files} files) -> ${dir}`,
      /* The last good set is moved aside, not deleted, until the new one is
         in place: a failed rename puts it back rather than leaving no media. */
      async swap() {
        const old = `${MEDIA_DIR}.old`;
        await fs.rm(old, { recursive: true, force: true });
        const hadOld = await fs.rename(MEDIA_DIR, old).then(() => true, () => false);
        try {
          await fs.rename(WORK_DIR, MEDIA_DIR);
        } catch (err) {
          if (hadOld) await fs.rename(old, MEDIA_DIR);
          throw err;
        }
        await fs.rename(`${SNAPSHOT}.partial`, SNAPSHOT);
        await fs.rm(old, { recursive: true, force: true });
      },
    };
  } finally {
    await fs.rm(TMP, { recursive: true, force: true });
  }
}

/** Removes anything a failed pull left half-written. */
export async function cleanupMedia() {
  await fs.rm(WORK_DIR, { recursive: true, force: true });
  await fs.rm(`${MEDIA_DIR}.old`, { recursive: true, force: true });
  await fs.rm(`${SNAPSHOT}.partial`, { force: true });
}

/* `npm run pull-media`: the media alone. */
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { query } = await import("./sanity-query.mjs");
  try {
    const media = await prepareMedia(query);
    await media.swap();
    console.log(`pull-media: ${media.summary}`);
  } finally {
    await cleanupMedia();
  }
}
