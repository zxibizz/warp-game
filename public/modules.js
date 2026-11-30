// The ship's modules. A module changes what a dash does (the thrusters alone are mostly numbers: charges and how
// fast they come back): a weapon is something that happens when the ship rams, bounces or stops; the engine is how
// the ship dashes; the shield is how it takes a hit; an auxiliary works by itself. The level belongs to the slot, not to the module (run.js): a module put into a level 2
// slot works at level 2.
export const SLOTS = ['weapon', 'engine', 'shield', 'aux'];
export const MAX_LVL = 3;
export const MODULES = {
  spikes: { slot: 'weapon' }, arc: { slot: 'weapon' }, blast: { slot: 'weapon' }, shrapnel: { slot: 'weapon' }, well: { slot: 'weapon' },
  thrusters: { slot: 'engine' }, spring: { slot: 'engine' }, comet: { slot: 'engine' },
  barrier: { slot: 'shield' }, reflector: { slot: 'shield' }, phase: { slot: 'shield' },
  drones: { slot: 'aux' }, mines: { slot: 'aux' }, capacitor: { slot: 'aux' }, scope: { slot: 'aux' }, homing: { slot: 'aux' }, repair: { slot: 'aux' },
};
export const MODULE_IDS = Object.keys(MODULES);
export const idsOf = (slot) => MODULE_IDS.filter((id) => MODULES[id].slot === slot);

// The numbers, by level (index 0 — level 1).
export const TUNE = {
  spikes: { dmg: [0, 1, 2] },                                  // the ship goes through everything it rams; more ram damage
  arc: { n: [1, 2, 3], dmg: 1, range: 3.2 },                   // a ram hit jumps to the n nearest other enemies
  blast: { r: [1.2, 1.5, 1.8], dmg: [1, 2, 2] },               // a bounce off an edge or a rock explodes
  shrapnel: { n: [4, 6, 8], dmg: 1, speed: 7, life: 0.6 },     // where a dash ends, shards fly out
  well: { every: [3, 3, 2], t: [3, 4, 5], r: 2.2, pull: 2.6 },  // every n-th bounce leaves a gravity well
  thrusters: { charges: [2, 3, 3], recharge: [2, 1.7, 1.4] },
  spring: { refund: [1.5, 2, 2.5], cap: [3, 5, 7] },          // a bounce gives back this much of the dash (cap: in all, a dash)
  comet: { speed: 1.35, t: [1.5, 2, 2.5], dmg: 1, tick: 0.5 },  // a faster dash; its trail burns
  barrier: { layers: [1, 1, 2], recharge: [7, 6, 5] },         // a layer takes a hit and comes back
  reflector: { after: [0.4, 0.7, 1], dmg: 2 },                 // shots touched in a dash (and a moment after) fly back
  phase: { inv: [2, 2.5, 3] },                                 // a hit: long untouchable, a charge back
  drones: { n: [1, 2, 3], dmg: 1, lag: 0.14, every: 0.4 },     // they fly the ship's path behind it and ram what they touch
  mines: { n: [2, 3, 4], dmg: 2, r: 1.2, max: 8 },             // a dash drops mines along its way
  capacitor: { refund: [0.25, 0.35, 0.5] },                    // a kill gives back part of a charge
  scope: { extra: [1, 2, 3] },                                 // the aim line shows this many bounces more
  homing: { k: [0.05, 0.08, 0.12], range: 5, cone: 0.5 },      // the dash bends towards the nearest enemy ahead
  repair: { hull: [1, 1, 2] },                                 // after a won fight
};
export const L = (v, lvl) => (Array.isArray(v) ? v[Math.min(v.length, lvl) - 1] : v);
