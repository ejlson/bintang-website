import type { Metadata } from "next";
import { ogImage, pageMeta } from "@/lib/seo";
import { GALLERY_MEDIA } from "@/lib/media";
import { GalleryPage } from "@/components/GalleryPage";

export const metadata: Metadata = pageMeta({
  path: "/gallery",
  title: "Photos of our Filipino restaurant in Kentish Town",
  description:
    "Photos of Bintang, London’s oldest Filipino restaurant in Kentish Town: Filipino dishes, the garden, the karaoke room and the family album since 1987.",
  image: ogImage(GALLERY_MEDIA.garden),
});

export default function Page() {
  return <GalleryPage />;
}
