import type { Metadata } from "next";
import { ogImage, pageMeta } from "@/lib/seo";
import { PHOTOS_BY_SPOT } from "@/lib/media";
import { ContactPage } from "@/components/ContactPage";

export const metadata: Metadata = pageMeta({
  path: "/contact",
  title: "Contact & book a table in Kentish Town",
  description:
    "Book a table at Bintang, the Filipino restaurant at 93 Kentish Town Road, NW1 8NY, a short walk from Camden Town station. Open Tuesday to Sunday.",
  image: ogImage(PHOTOS_BY_SPOT.historyHalloweenShopfront),
});

export default function Page() {
  return <ContactPage />;
}
