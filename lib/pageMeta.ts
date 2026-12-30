import type { Metadata } from "next";
import { siteBase } from "./site";

/**
 * Title, description, canonical address and share image for one page.
 * The layout adds "| TubeBenderReviews" to the title. `share` names a picture drawn by app/share/[id].
 */
export function pageMeta({ title, description, path, share = "site", type = "website", index = true }: {
  title: string; description: string; path: string; share?: string; type?: "website" | "article"; index?: boolean;
}): Metadata {
  const url = `${siteBase()}${path}`;
  const image = { url: `${siteBase()}/share/${share}`, width: 1200, height: 630, alt: title };
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type, title, description, url, siteName: "TubeBenderReviews", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
    ...(index ? {} : { robots: { index: false, follow: true } }),
  };
}
