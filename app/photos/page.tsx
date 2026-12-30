import { pageMeta } from "../../lib/pageMeta";
import PhotoForm from "../../components/PhotoForm";
import { getAllTubeBendersWithOverlay } from "../../lib/catalogOverlay";
import { selectPublicModels } from "../../lib/completeness";
import { slugForProduct, titleOf } from "../../lib/ids";
import { hasPhoto } from "../../lib/productImages";

export const revalidate = 3600;

export const metadata = pageMeta({
  title: "Send a Photo of Your Tube Bender",
  description:
    "Own one of the tube benders we compare? Send a photo from your shop and get credited for it.",
  path: "/photos",
});

export default async function PhotosPage() {
  const models = selectPublicModels(await getAllTubeBendersWithOverlay()).visible
    .map((p) => ({ name: titleOf(p as any), needed: !hasPhoto(slugForProduct(p as any)) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="mx-auto max-w-2xl py-4">
      <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100">Got one of these in your shop?</h1>
      <p className="mt-3 text-lg text-gray-800 dark:text-gray-200">
        We won&apos;t copy makers&apos; photos without permission, so {models.filter((m) => m.needed).length} of our {models.length} benders have no picture. A phone photo of a real one is exactly what we want. It takes about a minute.
      </p>
      <ul className="my-5 list-disc space-y-1 pl-5 text-gray-800 dark:text-gray-200">
        <li>Hold the phone sideways and get the whole machine in.</li>
        <li>A used, dirty bender in a real shop is fine. No need to clean up.</li>
        <li>Leave out faces, license plates and customer jobs.</li>
      </ul>
      <PhotoForm models={models} />
      <p className="mt-4 text-sm text-gray-600 dark:text-gray-400">
        Photos never change a score. This site is published by Joseph Gambino, who owns RogueFab, one of the brands compared here.
      </p>
    </div>
  );
}
