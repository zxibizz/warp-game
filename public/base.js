// What every part of the rules shares: the field, the step, the seeded generator. The rules (core.js and the files it
// uses) have no drawing and no browser in them: a fight runs in fixed steps of STEP seconds from a seed, so it is the
// same on every device and a bot can play it in the tests.
//
// The field is LANES lanes wide and ROWS rows deep. The ship stands in row 0 and only changes lanes; the enemy's
// ships hold the two top rows and fire down their own lanes; what flies at the ship crosses the rows between.
export const LANES = 5;
export const ROWS = 7;
export const TOP = ROWS - 1;
export const STEP = 1 / 60;
export const W = 9;             // (the width of the field for the sounds' left and right)

// mulberry32, one step: the state is a number kept by the caller
export function rngStep(state) {
  const a = (state + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [a, ((t ^ (t >>> 14)) >>> 0) / 4294967296];
}
export function rng(seed) {
  let a = seed >>> 0;
  return () => { const [s, v] = rngStep(a); a = s; return v; };
}
// a seed of its own for a part of a run: the same run seed and numbers give the same seed everywhere
export function mix(seed, ...ns) {
  let h = seed >>> 0;
  for (const n of ns) { h = Math.imul(h ^ (n + 0x9e3779b9), 0x85ebca6b) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0; h ^= h >>> 16; }
  return h >>> 0;
}
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
