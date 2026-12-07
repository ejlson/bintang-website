import type { Metadata } from "next";
import { jsonLdHtml, menuJsonLd, ogImage, pageMeta } from "@/lib/seo";
import { GALLERY_MEDIA } from "@/lib/media";
import { MenuPage } from "@/components/MenuPage";

export const metadata: Metadata = pageMeta({
  path: "/menu",
  title: "Filipino menu & weekend brunch in Kentish Town",
  description:
    "Bintang’s Filipino menu in Kentish Town, London: sharing plates like kare-kare and sisig, weekend brunch with silogs and bottomless drinks, and ube desserts.",
  image: ogImage(GALLERY_MEDIA.trays),
});

export default function Page() {
  return (
    <>
      <MenuPage />
      {/* Every menu, not only the open tab, so search engines can read them all. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdHtml(menuJsonLd())} />
    </>
  );
}
