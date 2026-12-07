import { GALLERY_MEDIA, type GallerySpot } from "./media";

/**
 * Gallery photos, from the CMS (lib/media.ts): each tile's photo (cropped to
 * 1600×900, 900×1600 or 960×1200 by its shape in lib/media.spots.json), its
 * name (the alt text, hover label and viewer caption) and, on most, a short
 * clip (`video`, 960×540, 540×960 or 768×960, played forwards then backwards
 * so it loops without a jump, muted, no sound track) with the photo as its
 * poster. The grid places tiles by id, so the set of tiles is fixed here.
 */
export type Photo = { id: string; src: string; alt: string; width: number; height: number; video?: string };

/** Every tile, in reading order of the grid. The viewer steps through them in this order. */
const ORDER = [
  "garden",
  "journal-archive-family",
  "shopfront",
  "friends",
  "trays",
  "journal-karaoke",
  "summer",
  "then-and-now",
  "spaghetti",
  "journal-private-hire",
  "dining-room",
  "buffet",
  "bar",
  "family-album",
  "shopfront-1987",
  "karaoke-room",
  "singing",
  "journal-brunch",
  "journal-garden",
] as const satisfies readonly GallerySpot[];

export type PhotoId = (typeof ORDER)[number];

export const PHOTOS: readonly (Photo & { id: PhotoId })[] = ORDER.map((id) => {
  const { src, width, height, name, video } = GALLERY_MEDIA[id];
  return { id, src, alt: name, width, height, ...(video ? { video } : {}) };
});

/**
 * Where each photo sits in the bento grid. Wide screens: six square columns,
 * each photo placed at `col`/`row` spanning `w` × `h` cells, six rows with no
 * holes (landscape photos mostly 2 × 1, portrait 1 × 2, two 2 × 2 features).
 * Phones: two square columns, spans `pw` × `ph`, placed in order (no
 * back-filling, so the reading and focus order is the visual order), also
 * without holes.
 */
export type Tile = { col: number; row: number; w: 1 | 2; h: 1 | 2; pw: 1 | 2; ph: 1 | 2 };

export const BENTO: Record<PhotoId, Tile> = {
  garden: { col: 1, row: 1, w: 2, h: 2, pw: 2, ph: 1 },
  "journal-archive-family": { col: 3, row: 1, w: 1, h: 1, pw: 1, ph: 2 },
  shopfront: { col: 4, row: 1, w: 1, h: 2, pw: 1, ph: 2 },
  friends: { col: 5, row: 1, w: 2, h: 1, pw: 2, ph: 1 },
  trays: { col: 3, row: 2, w: 1, h: 1, pw: 1, ph: 1 },
  "journal-karaoke": { col: 5, row: 2, w: 1, h: 1, pw: 1, ph: 1 },
  summer: { col: 6, row: 2, w: 1, h: 1, pw: 2, ph: 1 },
  "then-and-now": { col: 1, row: 3, w: 1, h: 2, pw: 1, ph: 2 },
  spaghetti: { col: 2, row: 3, w: 2, h: 1, pw: 1, ph: 1 },
  "journal-private-hire": { col: 4, row: 3, w: 2, h: 2, pw: 1, ph: 1 },
  "dining-room": { col: 6, row: 3, w: 1, h: 2, pw: 1, ph: 2 },
  buffet: { col: 2, row: 4, w: 2, h: 1, pw: 1, ph: 1 },
  bar: { col: 1, row: 5, w: 2, h: 1, pw: 1, ph: 1 },
  "family-album": { col: 3, row: 5, w: 1, h: 2, pw: 1, ph: 2 },
  "shopfront-1987": { col: 4, row: 5, w: 1, h: 2, pw: 1, ph: 2 },
  "karaoke-room": { col: 5, row: 5, w: 2, h: 1, pw: 2, ph: 1 },
  singing: { col: 1, row: 6, w: 2, h: 1, pw: 2, ph: 1 },
  "journal-brunch": { col: 5, row: 6, w: 1, h: 1, pw: 1, ph: 1 },
  "journal-garden": { col: 6, row: 6, w: 1, h: 1, pw: 1, ph: 1 },
};
