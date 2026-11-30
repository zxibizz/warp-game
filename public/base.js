// What every part of the rules shares: the field, the step, the seeded generator and a few vector helpers. The rules
// (core.js and the files it uses) have no drawing and no browser in them: a fight runs in fixed steps of STEP seconds
// from a seed, so it is the same on every device and a bot can play it in the tests. Only + − × ÷ and Math.sqrt are
// used in the rules (they give the same bits everywhere); no trigonometry, no Math.hypot.
//
// A fight is «Ricochet»: the ship is the shell. The player pulls in the strip under the field and lets go; the ship
// dashes the other way, bounces off the edges, the rocks and the enemies that survive the ram, and rams everything on
// its way.
export const STEP = 1 / 60;
export const FIELD = { W: 9, H: 14 };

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
export const len = (x, y) => Math.sqrt(x * x + y * y);
export const sq = (v) => v * v;   // (not v ** 2: pow may round otherwise on another engine)
// a unit vector along (x, y); (0, −1) for a zero one
export function unit(x, y) { const l = len(x, y); return l > 1e-9 ? [x / l, y / l] : [0, -1]; }
// (x, y) turned towards (tx, ty) (both unit) by k ∈ [0, 1] of the way, kept unit: a turn without trigonometry
export function turn(x, y, tx, ty, k) { return unit(x + (tx - x) * k, y + (ty - y) * k); }
// (x, y) turned by a small step sideways: k > 0 — clockwise on the screen (y points down)
export function spin(x, y, k) { return unit(x - y * k, y + x * k); }
// the unit vectors of a ring of n directions, n ∈ {4, 6, 8, 12} (fixed numbers, the same on every device)
const S3 = 0.8660254037844386, S2 = 0.7071067811865476;
export const RING = {
  4: [[1, 0], [0, 1], [-1, 0], [0, -1]],
  6: [[1, 0], [0.5, S3], [-0.5, S3], [-1, 0], [-0.5, -S3], [0.5, -S3]],
  8: [[1, 0], [S2, S2], [0, 1], [-S2, S2], [-1, 0], [-S2, -S2], [0, -1], [S2, -S2]],
  12: [[1, 0], [S3, 0.5], [0.5, S3], [0, 1], [-0.5, S3], [-S3, 0.5], [-1, 0], [-S3, -0.5], [-0.5, -S3], [0, -1], [0.5, -S3], [S3, -0.5]],
};
