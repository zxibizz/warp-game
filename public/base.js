// What every part of the rules shares: the step and the seeded generator. The rules (core.js and the files it uses)
// have no drawing and no browser in them: a fight runs in fixed steps of STEP seconds from a seed, so it is the same
// on every device and a bot can play it in the tests.
//
// A fight is a duel of two ships that stand facing each other: nobody dodges by hand. Each ship has four rooms that
// can be aimed at — the shield, the weapons, the engine and the reactor — and the reactor's power is shared out
// between the systems.
export const STEP = 1 / 60;
export const ROOMS = ['shield', 'weapons', 'engine', 'reactor'];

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
