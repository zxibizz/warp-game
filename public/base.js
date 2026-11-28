// What every part of the rules shares: the field, the step, the seeded generator. The rules (core.js and the files it
// uses) have no drawing and no browser in them: a fight runs in fixed steps of STEP seconds from a seed, so it is the
// same on every device and a bot can play it in the tests.
export const W = 9;             // the field's width, in units (the ship is about one unit wide)
export const H = 16;            // … and the height the rules count on; a tall phone only sees further up
export const STEP = 1 / 120;
export const TAU = Math.PI * 2;

export function rng(seed) {   // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// a seed of its own for a part of a run: the same run seed and numbers give the same seed everywhere
export function mix(seed, ...ns) {
  let h = seed >>> 0;
  for (const n of ns) { h = Math.imul(h ^ (n + 0x9e3779b9), 0x85ebca6b) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0; h ^= h >>> 16; }
  return h >>> 0;
}
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, k) => a + (b - a) * k;
export const len = (x, y) => Math.sqrt(x * x + y * y);   // (not Math.hypot: engines round it differently)
