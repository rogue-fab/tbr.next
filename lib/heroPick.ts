export type HeroModel = { slug: string; name: string; brand: string; score: number; price: number | null; od: number; angle: number | null };
/** Sent to the table below when someone asks to see every match. */
export type HeroPick = { od: number; angle: number; budget: number | null };
export const HERO_EVENT = "tbr:hero-pick";

/** Which models can do it. A model whose maker gives no single bend angle only counts up to 90°. */
export const canBend = (m: { od: number; angle: number | null; price: number | null }, p: HeroPick) =>
  m.od + 0.001 >= p.od && (m.angle ?? 90) >= p.angle && (p.budget == null || (m.price != null && m.price <= p.budget));

