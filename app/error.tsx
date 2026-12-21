// app/error.tsx
"use client";

// Shown only if a page can't render at all (for example the database is down and
// this server has no cached copy yet). Never print raw error text to visitors.
export default function Error({ reset }: { error: unknown; reset: () => void }) {
  return (
    <div className="mx-auto max-w-xl p-8 text-center">
      <h2 className="text-xl font-semibold">We're refreshing our data</h2>
      <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
        This page couldn't load its comparison data just now. Please try again in a
        minute. Our scoring methodology and About pages are still available.
      </p>
      <div className="mt-5 flex justify-center gap-3">
        <button
          type="button"
          className="rounded-md border px-3 py-1.5 text-sm hover:bg-gray-50 dark:hover:bg-gray-800"
          onClick={() => reset()}
        >
          Try again
        </button>
        <a href="/about" className="rounded-md border px-3 py-1.5 text-sm hover:bg-gray-50 dark:hover:bg-gray-800">
          About
        </a>
      </div>
    </div>
  );
}
