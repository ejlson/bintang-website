/**
 * The site's photos and films, from the CMS document "Bintang – site photos &
 * films" (bintangMedia). scripts/pull-media.mjs writes the snapshot at build
 * time (cropped photos, re-encoded films, all in public/cms-media/); it is
 * committed, so dev and tests work offline. Spots and sizes:
 * lib/media.spots.json.
 */
import snapshot from "./media.snapshot.json";
import spots from "./media.spots.json";

export type MediaImage = { src: string; width: number; height: number; /** For link previews. */ jpg?: string };
export type MediaPhoto = MediaImage & { alt: string };
export type MediaFilm = { src: string; width: number; height: number; poster: MediaImage };
export type GalleryMedia = MediaImage & { name: string; video?: string };

export type FilmSpot = keyof typeof spots.films;
export type PhotoSpot = keyof typeof spots.photos;
export type GallerySpot = keyof typeof spots.gallery;

type Snapshot = {
  films: Record<FilmSpot, MediaFilm>;
  photos: Record<PhotoSpot, MediaPhoto>;
  gallery: Record<GallerySpot, GalleryMedia>;
};

const media = snapshot as Snapshot;

export const FILMS = media.films;
export const PHOTOS_BY_SPOT = media.photos;
export const GALLERY_MEDIA = media.gallery;

/** The JPEG of a spot saved for link previews (`og` in media.spots.json). */
export function ogJpg(image: MediaImage): string {
  if (!image.jpg) throw new Error(`No link-preview JPEG for ${image.src}`);
  return image.jpg;
}
