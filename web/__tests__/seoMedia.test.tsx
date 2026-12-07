import { describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import type { Metadata } from "next";
import { FILMS, GALLERY_MEDIA, PHOTOS_BY_SPOT, type MediaImage } from "@/lib/media";
import { HOME_IMAGE, ogImage, pageMeta, SITE_URL } from "@/lib/seo";
import RootLayout, { metadata as layoutMeta } from "@/app/layout";
import { metadata as aboutMeta } from "@/app/about/page";
import { metadata as contactMeta } from "@/app/contact/page";
import { metadata as karaokeMeta } from "@/app/contact/karaoke/page";
import { metadata as privateHireMeta } from "@/app/contact/private-hire/page";
import { metadata as galleryMeta } from "@/app/gallery/page";
import { metadata as menuMeta } from "@/app/menu/page";

// next/font only works inside the Next compiler; the karaoke subtitles' effects core is optional.
vi.mock("next/font/google", () => ({ Yuji_Boku: () => ({ style: { fontFamily: "x" } }) }));
vi.mock("@/lib/sakuga", () => ({ loadSakuga: () => Promise.resolve(null) }));

/** Pixel size from a JPEG's first frame header. */
function jpegSize(file: string): [number, number] {
  const b = readFileSync(file);
  expect(b.readUInt16BE(0), file).toBe(0xffd8);
  for (let i = 2; i < b.length; i += 2 + b.readUInt16BE(i + 2)) {
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
  }
  throw new Error(`${file}: no JPEG frame header`);
}

/** The one Open Graph image of a page's metadata. */
const ogOf = (meta: Metadata) => {
  const images = meta.openGraph?.images;
  expect(Array.isArray(images) && images.length === 1).toBe(true);
  return (images as { url: string; width: number; height: number; alt: string }[])[0];
};

/** A link preview must be the snapshot's JPEG of that spot, at its real size, with alt text. */
function expectPreviewOf(og: { url: string; width: number; height: number; alt: string }, spot: MediaImage) {
  expect(spot.jpg).toBeDefined();
  expect(og.url).toBe(spot.jpg);
  expect(og.url).toMatch(/^\/cms-media\/[a-z0-9-]+\.jpg$/);
  expect([og.width, og.height]).toEqual([spot.width, spot.height]);
  const file = join(process.cwd(), "public", og.url);
  expect(existsSync(file), og.url).toBe(true);
  expect(jpegSize(file), og.url).toEqual([og.width, og.height]);
  expect(og.alt.trim()).not.toBe("");
}

describe("Link previews from the CMS media", () => {
  it("HOME_IMAGE is the Home film poster's JPEG, full HD", () => {
    expectPreviewOf(HOME_IMAGE, FILMS.heroFilm.poster);
    expect([HOME_IMAGE.width, HOME_IMAGE.height]).toEqual([1920, 1080]);
    expect(HOME_IMAGE.alt).toBe("The Bintang garden at golden hour");
  });

  it("the layout (and so every page without its own) shares HOME_IMAGE", () => {
    expect(ogOf(layoutMeta)).toEqual(HOME_IMAGE);
    expect(ogOf(pageMeta({ path: "/x", title: "X", description: "x" }))).toEqual(HOME_IMAGE);
  });

  it.each([
    ["about", () => aboutMeta, () => PHOTOS_BY_SPOT.historyBambooDiningRoom],
    ["contact", () => contactMeta, () => PHOTOS_BY_SPOT.historyHalloweenShopfront],
    ["contact/karaoke", () => karaokeMeta, () => FILMS.karaokeFilm.poster],
    ["contact/private-hire", () => privateHireMeta, () => PHOTOS_BY_SPOT.privateHireRoom],
    ["gallery", () => galleryMeta, () => GALLERY_MEDIA.garden],
    ["menu", () => menuMeta, () => GALLERY_MEDIA.trays],
  ])("/%s previews with its own CMS photo's JPEG at the right size", (_page, meta, spot) => {
    const og = ogOf(meta());
    expectPreviewOf(og, spot());
    expect(og.url).not.toBe(HOME_IMAGE.url);
  });

  it("ogImage takes the url and size from the spot and refuses one without a JPEG", () => {
    const p = PHOTOS_BY_SPOT.historyHalloweenShopfront;
    expect(ogImage(p, "Alt")).toEqual({ url: p.jpg, width: p.width, height: p.height, alt: "Alt" });
    expect(() => ogImage(PHOTOS_BY_SPOT.privateHireBuffet, "Alt")).toThrow(/No link-preview JPEG/);
  });

  it("the restaurant JSON-LD lists the CMS preview JPEGs as absolute URLs that exist", () => {
    const html = renderToString(<RootLayout params={Promise.resolve({})}>{null}</RootLayout>);
    const json = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1];
    expect(json).toBeDefined();
    const restaurant = (JSON.parse(json!) as { "@type": string; image?: string[] }[]).find((d) => d.image)!;
    expect(restaurant.image).toEqual([
      `${SITE_URL}${FILMS.heroFilm.poster.jpg}`,
      `${SITE_URL}${GALLERY_MEDIA.garden.jpg}`,
      `${SITE_URL}${PHOTOS_BY_SPOT.historyBambooDiningRoom.jpg}`,
    ]);
    for (const u of restaurant.image!) {
      expect(existsSync(join(process.cwd(), "public", u.slice(SITE_URL.length))), u).toBe(true);
    }
  });
});
