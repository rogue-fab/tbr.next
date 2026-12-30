import Link from "next/link";

/** Says who owns what, near the top of every comparison. */
export default function OwnerNote({ makes = "some of the benders on this page" }: { /** What RogueFab makes here. Null when it isn't on the page. */ makes?: string | null }) {
  return (
    <p data-owner="" className="mt-4 text-sm text-gray-700 dark:text-gray-300">
      <strong className="text-gray-900 dark:text-gray-100">Who&apos;s scoring this:</strong> Joseph Gambino publishes this site and owns RogueFab, which {makes ? `makes ${makes}` : "competes with the benders on this page"}.{" "}
      <Link href="/about#fairness" className="underline">How we keep that fair</Link>
    </p>
  );
}
