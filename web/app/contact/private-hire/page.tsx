import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { PrivateHirePage } from "@/components/PrivateHirePage";

export const metadata: Metadata = pageMeta({
  path: "/contact/private-hire",
  title: "Private hire & large group bookings in Kentish Town",
  description:
    "Hire Bintang’s room with karaoke from £1,000 minimum spend, or bring up to 26 guests for a £47 per head Filipino sharing menu. 93 Kentish Town Road, near Camden Town.",
  image: { url: "/media/gallery/karaoke-room.jpg", width: 1600, height: 900, alt: "Guests singing karaoke at Bintang" },
});

export default function Page() {
  return <PrivateHirePage />;
}
