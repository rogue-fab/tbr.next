// components/MadeInBadge.tsx
//
// Compact origin badge for the compare/list views: the maker's claim
// with its qualifier on the same line, e.g. "Made in USA (qualified)". Both USA
// buckets share one style; the wording carries the difference. Presentation only (see
// lib/originDisplay).

import { classifyOrigin } from "../lib/originDisplay";

export default function MadeInBadge({ country }: { country?: string | null }) {
  const { primary, qualifier, usa } = classifyOrigin(country);

  return (
    <div className="leading-tight">
      <div
        className={
          usa
            ? "text-sm font-semibold text-gray-900 dark:text-gray-100"
            : "text-sm text-gray-500 dark:text-gray-400"
        }
      >
        {primary}
        {qualifier ? <span className="font-normal"> ({qualifier})</span> : null}
      </div>
    </div>
  );
}
