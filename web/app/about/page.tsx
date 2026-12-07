import type { Metadata } from "next";
import { ogImage, pageMeta } from "@/lib/seo";
import { PHOTOS_BY_SPOT } from "@/lib/media";
import { AboutPage } from "@/components/AboutPage";

export const metadata: Metadata = pageMeta({
  path: "/about",
  title: "About London’s oldest Filipino restaurant",
  description:
    "The story of Bintang, London’s oldest Filipino restaurant: the same kitchen on Kentish Town Road since 1987, cooking Filipino food made to share.",
  image: ogImage(PHOTOS_BY_SPOT.historyBambooDiningRoom),
});

export default function Page() {
  return <AboutPage />;
}
