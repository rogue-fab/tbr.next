// Notes to ourselves that were typed into the highlights. Readers should never see them.
const INTERNAL = /test data|placeholder|admin overlay|overlay should|fill in |to be documented|key comparison point|frequently cross-shopped|appears in many/i;

/** The highlights as separate lines. Some models have several saved as one line, split by bullets. */
export function publicHighlights(raw: unknown): string[] {
  return (Array.isArray(raw) ? raw : [raw ?? ""])
    .flatMap((h) => String(h).split(/[•\n]/))
    .map((h) => h.trim())
    .filter((h) => h && !INTERNAL.test(h));
}
