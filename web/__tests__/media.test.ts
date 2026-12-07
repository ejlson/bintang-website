import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import cms from "@/lib/cms.json";
import snapshot from "@/lib/media.snapshot.json";
import spots from "@/lib/media.spots.json";
import { FILMS, GALLERY_MEDIA, ogJpg, PHOTOS_BY_SPOT, type MediaImage } from "@/lib/media";
import { BENTO, PHOTOS } from "@/lib/gallery";
import { checkDoc, cropRect, MEDIA_QUERY } from "@/scripts/pull-media.mjs";

const ROOT = process.cwd();
const PUBLIC = join(ROOT, "public");
const onDisk = (url: string) => join(PUBLIC, url);
const MB = 1024 * 1024;

type Spot = { width: number; height: number; og?: boolean };
const filmSpots = spots.films as Record<string, Spot>;
const photoSpots = spots.photos as Record<string, Spot>;
const gallerySpots = spots.gallery as Record<string, { field: string; shape: keyof typeof spots.shapes; og?: boolean }>;
const snap = snapshot as unknown as {
  films: Record<string, { src: string; width: number; height: number; poster: MediaImage }>;
  photos: Record<string, MediaImage & { alt: string }>;
  gallery: Record<string, MediaImage & { name: string; video?: string }>;
};

/** Pixel size of a JPEG (first SOFn marker) or WebP (VP8, VP8L or VP8X), read from the file itself. */
function imageSize(file: string): [number, number] {
  const b = readFileSync(file);
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i < b.length) {
      if (b[i] !== 0xff) throw new Error(`${file}: bad JPEG marker at ${i}`);
      const marker = b[i + 1];
      const len = b.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      }
      i += 2 + len;
    }
    throw new Error(`${file}: no JPEG frame header`);
  }
  if (b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") {
    const chunk = b.toString("ascii", 12, 16);
    if (chunk === "VP8 ") return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    if (chunk === "VP8L") {
      const bits = b.readUInt32LE(21);
      return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
    }
    if (chunk === "VP8X") return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  }
  throw new Error(`${file}: not a JPEG or WebP`);
}

/**
 * A spot's saved size: exactly the spot's, or smaller in the same shape when the
 * original was too small (pull-media never upscales: w = min(spot, crop), h from the shape).
 */
function expectSpotSize(img: { width: number; height: number }, spot: { width: number; height: number }, where: string) {
  expect(img.width, where).toBeGreaterThan(0);
  expect(img.width, where).toBeLessThanOrEqual(spot.width);
  expect(img.height, where).toBe(Math.round((img.width * spot.height) / spot.width));
}

/** Every image in the snapshot, with where it came from and the spot it must fit. */
function allImages() {
  const out: { where: string; img: MediaImage; spot: Spot }[] = [];
  for (const [k, f] of Object.entries(snap.films)) out.push({ where: `films.${k}.poster`, img: f.poster, spot: filmSpots[k] });
  for (const [k, p] of Object.entries(snap.photos)) out.push({ where: `photos.${k}`, img: p, spot: photoSpots[k] });
  for (const [k, g] of Object.entries(snap.gallery)) {
    const [width, height] = spots.shapes[gallerySpots[k].shape].photo;
    out.push({ where: `gallery.${k}`, img: g, spot: { width, height, og: gallerySpots[k].og } });
  }
  return out;
}

describe("lib/media.snapshot.json against lib/media.spots.json", () => {
  it("has exactly the spots the spots file names, no more, no fewer", () => {
    expect(Object.keys(snap.films).sort()).toEqual(Object.keys(spots.films).sort());
    expect(Object.keys(snap.photos).sort()).toEqual(Object.keys(spots.photos).sort());
    expect(Object.keys(snap.gallery).sort()).toEqual(Object.keys(spots.gallery).sort());
  });

  it("is what lib/media.ts exports", () => {
    expect(FILMS).toEqual(snap.films);
    expect(PHOTOS_BY_SPOT).toEqual(snap.photos);
    expect(GALLERY_MEDIA).toEqual(snap.gallery);
  });

  it("saves every film at exactly its spot's size, from the CMS folder", () => {
    for (const [k, f] of Object.entries(snap.films)) {
      expect([f.width, f.height], k).toEqual([filmSpots[k].width, filmSpots[k].height]);
      expect(f.src, k).toMatch(new RegExp(`^${cms.media.path}/film-[a-f0-9]+-[a-f0-9]{16}\\.mp4$`));
    }
  });

  it("saves every photo and poster at its spot's size (smaller only in the same shape, never upscaled)", () => {
    for (const { where, img, spot } of allImages()) expectSpotSize(img, spot, where);
  });

  it("sizes each gallery clip's tile by its shape: landscape wide, portrait and tall upright", () => {
    for (const [id, g] of Object.entries(snap.gallery)) {
      const shape = gallerySpots[id].shape;
      if (shape === "landscape") expect(g.width, id).toBeGreaterThan(g.height);
      else expect(g.height, id).toBeGreaterThan(g.width);
    }
  });

  it("points every src, poster, jpg and video at a file under public/ that is really there", () => {
    const urls = JSON.stringify(snapshot).match(/"\/[^"]+"/g)!.map((s) => JSON.parse(s) as string);
    expect(urls.length).toBeGreaterThan(50);
    for (const u of urls) {
      expect(u, u).toMatch(new RegExp(`^${cms.media.path}/[a-z0-9-]+\\.(webp|jpg|mp4)$`));
      expect(existsSync(onDisk(u)) && statSync(onDisk(u)).size > 0, u).toBe(true);
    }
  });

  it("has a real file of the right type behind every reference, at the size the snapshot says", () => {
    for (const { where, img } of allImages()) {
      expect(img.src, where).toMatch(/\.webp$/);
      expect(imageSize(onDisk(img.src)), `${where} ${img.src}`).toEqual([img.width, img.height]);
      if (img.jpg) {
        expect(img.jpg, where).toMatch(/\.jpg$/);
        expect(imageSize(onDisk(img.jpg)), `${where} ${img.jpg}`).toEqual([img.width, img.height]);
      }
    }
    for (const u of [...Object.values(snap.films).map((f) => f.src), ...Object.values(snap.gallery).flatMap((g) => g.video ?? [])]) {
      const head = readFileSync(onDisk(u)).subarray(4, 8).toString("ascii");
      expect(head, u).toBe("ftyp");
      expect(statSync(onDisk(u)).size, u).toBeLessThanOrEqual(spots.limits.outputMaxMB * MB);
    }
  });

  it("keeps nothing in public/cms-media that the snapshot doesn't use", () => {
    const used = JSON.stringify(snapshot);
    const orphans = readdirSync(join(ROOT, cms.media.dir)).filter((f) => !used.includes(`"${cms.media.path}/${f}"`));
    expect(orphans).toEqual([]);
  });

  it("gives every og spot a link-preview JPEG of the same picture as its WebP", () => {
    for (const { where, img, spot } of allImages()) {
      if (spot.og) {
        expect(img.jpg, where).toBe(img.src.replace(/\.webp$/, ".jpg"));
        expect(ogJpg(img)).toBe(img.jpg);
      }
    }
    // The og spots are the ones the pages use for previews.
    expect(allImages().filter((i) => i.spot.og).map((i) => i.where).sort()).toEqual(
      [
        "films.heroFilm.poster",
        "films.karaokeFilm.poster",
        "gallery.garden",
        "gallery.trays",
        "photos.historyBambooDiningRoom",
        "photos.historyHalloweenShopfront",
        "photos.privateHireRoom",
      ].sort(),
    );
  });

  it("ogJpg refuses a spot that has no JPEG, naming it", () => {
    const noJpg = Object.values(snap.photos).find((p) => !p.jpg)!;
    expect(noJpg).toBeDefined();
    expect(() => ogJpg(noJpg)).toThrow(noJpg.src);
  });

  it("has a description on every photo and a name on every gallery tile, trimmed", () => {
    for (const [k, p] of Object.entries(snap.photos)) {
      expect(p.alt.trim(), k).not.toBe("");
      expect(p.alt, k).toBe(p.alt.trim());
    }
    for (const [k, g] of Object.entries(snap.gallery)) {
      expect(g.name.trim(), k).not.toBe("");
      expect(g.name, k).toBe(g.name.trim());
    }
  });

  it("names gallery clips as clips, in the CMS folder", () => {
    for (const [k, g] of Object.entries(snap.gallery)) {
      if (g.video) expect(g.video, k).toMatch(new RegExp(`^${cms.media.path}/clip-[a-f0-9]+-[a-f0-9]{16}\\.mp4$`));
    }
  });

  it("has the same gallery ids as lib/gallery.ts PHOTOS and BENTO", () => {
    const ids = Object.keys(spots.gallery).sort();
    expect(PHOTOS.map((p) => p.id).sort()).toEqual(ids);
    expect(Object.keys(BENTO).sort()).toEqual(ids);
  });

  it("gives every gallery tile its own Studio field, and only known shapes", () => {
    const fields = Object.values(gallerySpots).map((g) => g.field);
    expect(new Set(fields).size).toBe(fields.length);
    for (const g of Object.values(gallerySpots)) expect(Object.keys(spots.shapes)).toContain(g.shape);
    const all = [...Object.keys(spots.films), ...Object.keys(spots.photos), ...fields];
    expect(new Set(all).size).toBe(all.length);
  });
});

/* ---------- scripts/pull-media.mjs ---------- */

const IMAGES_CDN = `https://cdn.sanity.io/images/${cms.project}/${cms.dataset}/`;
const FILES_CDN = `https://cdn.sanity.io/files/${cms.project}/${cms.dataset}/`;
const hex = (n: number) => n.toString(16).padStart(40, "0");

let n = 0;
const imageAsset = (w = 3000, h = 3000) => {
  const hash = hex(++n);
  return { _id: `image-${hash}-${w}x${h}-jpg`, url: `${IMAGES_CDN}${hash}-${w}x${h}.jpg`, w, h };
};
const fileAsset = (ext: "mp4" | "mov" = "mp4", size = 50 * MB) => {
  const hash = hex(++n);
  return { _id: `file-${hash}-${ext}`, url: `${FILES_CDN}${hash}.${ext}`, size };
};

/** A document every spot of which is filled in properly, built from the spots file. */
function goodDoc() {
  const doc: Record<string, Record<string, unknown>> = {};
  for (const f of Object.keys(spots.films)) doc[f] = { start: 0, length: 10, file: fileAsset(), poster: { asset: imageAsset() } };
  for (const p of Object.keys(spots.photos)) doc[p] = { alt: `A photo for ${p}`, asset: imageAsset() };
  for (const { field } of Object.values(gallerySpots)) {
    doc[field] = { name: `Tile ${field}`, image: { asset: imageAsset() }, clip: { start: 1, length: 2, file: fileAsset("mov") } };
  }
  return doc;
}

const firstFilm = Object.keys(spots.films)[0];
const firstPhoto = Object.keys(spots.photos)[0];
const firstTile = Object.values(gallerySpots)[0].field;

describe("pull-media checkDoc", () => {
  it("accepts a well-formed document", () => {
    expect(() => checkDoc(goodDoc())).not.toThrow();
  });

  it("accepts films with no times and no poster (whole film up to the limit, first frame as poster)", () => {
    const doc = goodDoc();
    doc[firstFilm] = { file: fileAsset("mov") };
    expect(() => checkDoc(doc)).not.toThrow();
  });

  it("accepts the edges of the allowed lengths", () => {
    const doc = goodDoc();
    doc[firstFilm].length = 1;
    doc[Object.keys(spots.films)[1]].length = spots.limits.filmMaxSeconds;
    (doc[firstTile].clip as Record<string, unknown>).length = spots.limits.clipMinSeconds;
    (doc[Object.values(gallerySpots)[1].field].clip as Record<string, unknown>).length = spots.limits.clipMaxSeconds;
    expect(() => checkDoc(doc)).not.toThrow();
  });

  it("treats a clip whose film was removed ({} or times alone) as a photo tile", () => {
    const doc = goodDoc();
    doc[firstTile].clip = {};
    doc[Object.values(gallerySpots)[1].field].clip = { start: 3, length: 99 };
    delete doc[Object.values(gallerySpots)[2].field].clip;
    expect(() => checkDoc(doc)).not.toThrow();
  });

  it("refuses a missing (or unpublished) document", () => {
    expect(() => checkDoc(null)).toThrow(/pull-media: "bintangMedia" is not in the CMS/);
    expect(() => checkDoc(undefined)).toThrow(/not in the CMS/);
  });

  const refusals: [string, (doc: ReturnType<typeof goodDoc>) => void, RegExp][] = [
    ["a missing film", (d) => delete d[firstFilm], new RegExp(`"${firstFilm}": no MP4/MOV film`)],
    ["a photo with no asset", (d) => delete d[firstPhoto].asset, new RegExp(`"${firstPhoto}": no photo`)],
    ["a missing photo spot", (d) => delete d[firstPhoto], new RegExp(`"${firstPhoto}": no photo`)],
    [
      "a photo from another host",
      (d) => ((d[firstPhoto].asset as { url: string }).url = "https://evil.example/images/x.jpg"),
      /photo not on https:\/\/cdn\.sanity\.io\/images\//,
    ],
    [
      "a photo from another Sanity project",
      (d) => ((d[firstPhoto].asset as { url: string }).url = "https://cdn.sanity.io/images/otherproj/production/x.jpg"),
      /photo not on/,
    ],
    ["a photo with no size", (d) => ((d[firstPhoto].asset as { w: number }).w = 0), /photo has no size/],
    ["an unexpected photo id", (d) => ((d[firstPhoto].asset as { _id: string })._id = "image-xyz"), /unexpected id/],
    [
      "a poster from another host",
      (d) => (((d[firstFilm].poster as { asset: { url: string } }).asset.url = "https://example.com/p.jpg")),
      /poster: photo not on/,
    ],
    [
      "an .avi film",
      (d) => {
        const f = d[firstFilm].file as { _id: string; url: string };
        f._id = f._id.replace(/-mp4$/, "-avi");
        f.url = f.url.replace(/\.mp4$/, ".avi");
      },
      /no MP4\/MOV film \(or an unexpected id "file-[a-f0-9]+-avi"\)/,
    ],
    [
      "a film whose URL is not its id's",
      (d) => ((d[firstFilm].file as { url: string }).url = `${FILES_CDN}${hex(999)}.mp4`),
      /film not on https:\/\/cdn\.sanity\.io\/files\//,
    ],
    [
      "a film over the upload limit",
      (d) => ((d[firstFilm].file as { size: number }).size = (spots.limits.uploadMaxMB + 1) * MB),
      new RegExp(`film is ${spots.limits.uploadMaxMB + 1} MB; the limit is ${spots.limits.uploadMaxMB}`),
    ],
    ["a film 31 seconds long", (d) => (d[firstFilm].length = 31), /length must be 1–30 seconds/],
    ["a film under a second long", (d) => (d[firstFilm].length = 0.5), /length must be 1–30 seconds/],
    ["a film with a negative start", (d) => (d[firstFilm].start = -1), /start is not a number of seconds/],
    ["a film with a text start", (d) => (d[firstFilm].start = "5"), /start is not a number of seconds/],
    ["a clip 6 seconds long", (d) => ((d[firstTile].clip as { length: number }).length = 6), /clip: length must be 0\.5–5 seconds/],
    ["a clip too short", (d) => ((d[firstTile].clip as { length: number }).length = 0.1), /clip: length must be/],
    [
      "an .avi clip",
      (d) => ((d[firstTile].clip as { file: { _id: string } }).file._id = `file-${hex(5)}-avi`),
      /clip: no MP4\/MOV film/,
    ],
    [
      "a clip over the upload limit",
      (d) => ((d[firstTile].clip as { file: { size: number } }).file.size = 201 * MB),
      /clip: film is 201 MB/,
    ],
    ["a blank description", (d) => (d[firstPhoto].alt = "   "), new RegExp(`"${firstPhoto}" has no description`)],
    ["no description", (d) => delete d[firstPhoto].alt, /has no description/],
    ["a blank gallery name", (d) => (d[firstTile].name = ""), new RegExp(`gallery "${firstTile}" \\(.+\\) has no name`)],
    ["a gallery tile with no photo", (d) => delete d[firstTile].image, new RegExp(`gallery "${firstTile}".*no photo`)],
  ];

  for (const [what, spoil, message] of refusals) {
    it(`refuses ${what}`, () => {
      const doc = goodDoc();
      spoil(doc);
      expect(() => checkDoc(doc)).toThrow(message);
    });
  }
});

describe("pull-media cropRect", () => {
  const img = (w: number, h: number, extra: object = {}) => ({ asset: { w, h }, ...extra });
  /** The rect's shape is the target's, to within a pixel of rounding. */
  const expectShape = ([, , w, h]: number[], width: number, height: number) =>
    expect(Math.abs(w / h - width / height)).toBeLessThanOrEqual(1 / h + 1e-9);
  /** The rect lies inside the original (and the crop, when given). */
  const expectInside = ([x, y, w, h]: number[], box: { x: number; y: number; w: number; h: number }) => {
    expect(x).toBeGreaterThanOrEqual(box.x);
    expect(y).toBeGreaterThanOrEqual(box.y);
    expect(x + w).toBeLessThanOrEqual(box.x + box.w + 1);
    expect(y + h).toBeLessThanOrEqual(box.y + box.h + 1);
  };

  it("with no crop or hotspot, takes the largest box of the shape from the middle", () => {
    expect(cropRect(img(2000, 1000), 1600, 900)).toEqual([111, 0, 1778, 1000]);
    expect(cropRect(img(1000, 2000), 900, 1600)).toEqual([0, 111, 1000, 1778]);
    expect(cropRect(img(1000, 1000), 240, 240)).toEqual([0, 0, 1000, 1000]);
    // A landscape photo for a portrait spot: full height, centred across.
    const [x, y, w, h] = cropRect(img(1920, 1080), 608, 1080);
    expect([y, h]).toEqual([0, 1080]);
    expect(Math.abs(x + w / 2 - 960)).toBeLessThanOrEqual(1);
  });

  it("centres on the hotspot when there is room", () => {
    const [x, , w] = cropRect(img(4000, 1000, { hotspot: { x: 0.3, y: 0.5 } }), 1000, 1000);
    expect(x + w / 2).toBe(1200);
  });

  it("clamps a hotspot near an edge so the box stays inside the photo", () => {
    expect(cropRect(img(2000, 1000, { hotspot: { x: 0.98, y: 0.5 } }), 1600, 900)).toEqual([222, 0, 1778, 1000]);
    expect(cropRect(img(2000, 1000, { hotspot: { x: 0.01, y: 0.01 } }), 1600, 900)).toEqual([0, 0, 1778, 1000]);
    expect(cropRect(img(1000, 2000, { hotspot: { x: 0.5, y: 1 } }), 900, 1600)).toEqual([0, 222, 1000, 1778]);
  });

  it("keeps to the editor's crop, even with a hotspot outside it", () => {
    const crop = { left: 0.25, right: 0.25, top: 0.1, bottom: 0.2 };
    // Crop box: x 500–1500, y 100–800 of a 2000×1000 photo.
    const box = { x: 500, y: 100, w: 1000, h: 700 };
    const centred = cropRect(img(2000, 1000, { crop }), 1000, 700);
    expect(centred).toEqual([500, 100, 1000, 700]);
    const r = cropRect(img(2000, 1000, { crop, hotspot: { x: 0.05, y: 0.95 } }), 900, 1600);
    expectInside(r, box);
    expect(r[0]).toBe(500); // pushed right to the crop's left edge
    expect(r[1] + r[3]).toBe(800); // pushed up to the crop's bottom edge
    expectShape(r, 900, 1600);
    // A partial crop object fills the missing sides with 0.
    expect(cropRect(img(2000, 1000, { crop: { left: 0.5 } }), 1000, 1000)).toEqual([1000, 0, 1000, 1000]);
  });

  it("always returns a box of the target's shape, inside the photo", () => {
    const shapes = [
      ...Object.values(filmSpots).map((s) => [s.width, s.height]),
      ...Object.values(photoSpots).map((s) => [s.width, s.height]),
      ...Object.values(spots.shapes).flatMap((s) => [s.photo, s.clip]),
    ];
    const photos = [img(6000, 4000), img(3024, 4032, { hotspot: { x: 0.9, y: 0.1 } }), img(1200, 1200, { crop: { top: 0.3, left: 0.1 }, hotspot: { x: 0, y: 1 } })];
    for (const p of photos) {
      for (const [width, height] of shapes) {
        const r = cropRect(p, width, height);
        expectShape(r, width, height);
        expectInside(r, { x: 0, y: 0, w: p.asset.w, h: p.asset.h });
        expect(r.every((v) => Number.isInteger(v))).toBe(true);
      }
    }
  });
});

describe("pull-media MEDIA_QUERY", () => {
  it("asks for the one document by id", () => {
    expect(MEDIA_QUERY.startsWith("*[_id == $id][0]{")).toBe(true);
    expect(cms.media.id).toBe("bintangMedia");
  });

  it("names every Studio field in the spots file, each with the projection it needs", () => {
    for (const f of Object.keys(spots.films)) expect(MEDIA_QUERY, f).toMatch(new RegExp(`[{,] ${f}\\{ start, length, "file": file\\.asset->`));
    for (const p of Object.keys(spots.photos)) expect(MEDIA_QUERY, p).toMatch(new RegExp(`[{,] ${p}\\{ alt, crop, hotspot,`));
    for (const { field } of Object.values(gallerySpots)) {
      expect(MEDIA_QUERY, field).toMatch(new RegExp(`[{,] ${field}\\{ name, "image": image\\{ crop, hotspot,`));
    }
    const fields = [...MEDIA_QUERY.matchAll(/[{,] (\w+)\{ (?:start|alt|name),/g)].map((m) => m[1]);
    expect(fields.sort()).toEqual(
      [...Object.keys(spots.films), ...Object.keys(spots.photos), ...Object.values(gallerySpots).map((g) => g.field)].sort(),
    );
    // Sizes come back for the crop maths, and file sizes for the upload limit.
    expect(MEDIA_QUERY).toContain('"w": metadata.dimensions.width');
    expect(MEDIA_QUERY).toContain("asset->{ _id, url, size }");
  });
});

describe("importing pull-media.mjs", () => {
  it("only defines things: no fetch, no files written (its CLI runs only when executed directly)", () => {
    const script = resolve(ROOT, "scripts", "pull-media.mjs");
    const snapPath = join(ROOT, cms.media.snapshot);
    const before = statSync(snapPath).mtimeMs;
    // In a separate Node, with fetch and spawn that fail loudly if anything calls them.
    const probe = `
      globalThis.fetch = () => { throw new Error("fetch was called"); };
      const cp = await import("node:child_process");
      const fsp = (await import("node:fs/promises")).default;
      const calls = [];
      for (const k of ["writeFile", "rm", "mkdir", "rename", "copyFile", "mkdtemp"]) {
        const orig = fsp[k];
        fsp[k] = (...a) => { calls.push(k); return orig(...a); };
      }
      const m = await import(${JSON.stringify(pathToFileURL(script).href)});
      await new Promise((r) => setTimeout(r, 50));
      console.log(JSON.stringify({ exports: Object.keys(m).sort(), calls }));
    `;
    const out = execFileSync(process.execPath, ["--input-type=module", "-e", probe], { cwd: ROOT, encoding: "utf8" });
    expect(JSON.parse(out.trim().split("\n").at(-1)!)).toEqual({
      exports: ["MEDIA_QUERY", "checkDoc", "cleanupMedia", "cropRect", "ffmpegStatus", "prepareMedia"],
      calls: [],
    });
    expect(statSync(snapPath).mtimeMs).toBe(before);
    expect(existsSync(`${snapPath}.partial`)).toBe(false);
    expect(existsSync(join(ROOT, `${cms.media.dir}.partial`))).toBe(false);
  });

  it("ffmpegStatus reports one line and never throws, with or without a working ffmpeg", () => {
    const script = pathToFileURL(resolve(ROOT, "scripts", "pull-media.mjs")).href;
    // In a separate Node, so the second run can point ffmpeg-static at nothing.
    const run = (env: Record<string, string>) =>
      execFileSync(
        process.execPath,
        ["--input-type=module", "-e", `const m = await import(${JSON.stringify(script)}); console.log(await m.ffmpegStatus());`],
        { cwd: ROOT, encoding: "utf8", env: { ...process.env, ...env } },
      ).trim();
    expect(run({})).toMatch(/^pull-media: ffmpeg runs here \(ffmpeg version /);
    // ffmpeg-static honours FFMPEG_BIN, so this stands in for a machine where it didn't install.
    expect(run({ FFMPEG_BIN: join(ROOT, "no-such-ffmpeg") })).toMatch(/^pull-media: WARNING ffmpeg can't run here: ffmpeg isn't installed at .*no-such-ffmpeg/);
  });
});
