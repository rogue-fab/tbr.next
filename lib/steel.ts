/** Steel shading across the tube. n runs from -1 (inside of the bend) to 1 (outside). */
export const steel = (n: number) => {
  const lit = 0.16 + 0.56 * Math.max(0, 0.5 * n + 0.87 * Math.sqrt(1 - n * n)) + 0.42 * Math.exp(-(((n - 0.4) / 0.15) ** 2)) + 0.16 * Math.exp(-(((n + 0.8) / 0.13) ** 2));
  const k = Math.min(1, lit), mix = (a: number, b: number) => Math.round(a + (b - a) * k);
  return `rgb(${mix(34, 250)},${mix(37, 252)},${mix(43, 255)})`;
};
export const BANDS = 26;
