import type { Metadata } from "next";
import { ogImage, pageMeta } from "@/lib/seo";
import { PHOTOS_BY_SPOT } from "@/lib/media";
import { PrivateHirePage } from "@/components/PrivateHirePage";

export const metadata: Metadata = pageMeta({
  path: "/contact/private-hire",
  title: "Private hire & large group bookings in Kentish Town",
  description:
    "Hire Bintang’s room with karaoke from £1,000 minimum spend, or bring up to 26 guests for a £47 per head Filipino sharing menu. 93 Kentish Town Road, near Camden Town.",
  image: ogImage(PHOTOS_BY_SPOT.privateHireRoom),
});

export default function Page() {
  return <PrivateHirePage />;
}
