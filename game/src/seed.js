// Deterministic random source for LANTERNWARD. One fixed seed drives every
// scattered tree, rock, spark and the synthesised wind noise, so the world
// layout and storyboard state are identical on every run.
export const WORLD_SEED = 20261224;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededRange(rand, lo, hi) {
  return lo + rand() * (hi - lo);
}
