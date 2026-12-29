// lib/productImages.ts
//
// Small display versions of product photos. The originals in
// /public/images/products are kept for social previews and structured data, but
// pages show these: a 480px thumbnail or a 1200px large version, both WebP.
//
// Models without a permitted photo all share ONE placeholder file, so a browser
// downloads it once instead of once per model.
//
// To add a photo: put {slug}-480.webp and {slug}-1200.webp in
// /public/images/products and add the slug here.
const HAS_PHOTO = new Set(["roguefab-m601", "roguefab-m605", "roguefab-m625"]);

export const hasPhoto = (slug: string) => HAS_PHOTO.has(slug);

export function displayImage(pathOrSlug: string | null | undefined, size: 480 | 1200): string {
  const name = (pathOrSlug ?? "").split("/").pop()!.replace(/\.(jpe?g|png|webp)$/i, "");
  return `/images/products/${HAS_PHOTO.has(name) ? name : "placeholder"}-${size}.webp`;
}
