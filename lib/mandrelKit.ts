/** Benders that take a mandrel only after adding the maker's own bolt-on kit. Shown wherever we show the mandrel; never changes points. */
export const MANDREL_KITS: Record<string, { short: string; text: string; mandrelUrl: string; kitUrl: string }> = {
  "roguefab-m601": {
    short: "after an $80–$90 kit",
    text: "The M601 doesn't take a mandrel as sold. You first add RogueFab's bolt-on HD parts (a sleeve, a pin and a spring), about $80 to $90. The mandrel attachment is sold separately, and none of this is in the prices we show.",
    mandrelUrl: "https://www.roguefab.com/product/mandrel/",
    kitUrl: "https://www.roguefab.com/product/m600-hd-kit/",
  },
};
