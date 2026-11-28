// The ship's modules. A module changes what the ship does, never just a number: a weapon is a way to get through a
// shield, a shield a way to take a volley, an engine a way to be missed, an auxiliary something that works by itself
// or a button. The level belongs to the slot, not to the module (run.js): a module put into a level 2 slot works at
// level 2. A shield's and an engine's level is also how much power their room can take.
export const SLOTS = ['weapon', 'shield', 'engine', 'aux'];
export const MAX_LVL = 3;
export const MODULES = {
  laser: { slot: 'weapon' }, ion: { slot: 'weapon' }, missile: { slot: 'weapon' }, beam: { slot: 'weapon' }, flak: { slot: 'weapon' },
  barrier: { slot: 'shield' }, mirror: { slot: 'shield' }, bastion: { slot: 'shield' },
  thrusters: { slot: 'engine' }, afterburner: { slot: 'engine' }, warpcore: { slot: 'engine' },
  repair: { slot: 'aux' }, drone: { slot: 'aux' }, defense: { slot: 'aux' }, cloak: { slot: 'aux', button: true }, hack: { slot: 'aux', aim: true },
};
export const MODULE_IDS = Object.keys(MODULES);
export const idsOf = (slot) => MODULE_IDS.filter((id) => MODULES[id].slot === slot);
export const WEAPONS = idsOf('weapon');

// The numbers, by level (index 0 — level 1). cost — the power a weapon takes; cd — seconds to charge; shots — how
// many fly in one volley; a shot of a laser or a flak takes one shield layer or, through none, deals `dmg`.
export const TUNE = {
  laser: { cost: 1, cd: [9, 8, 7], shots: [2, 3, 3], dmg: 1, gap: 0.18 },
  ion: { cost: 1, cd: [8, 7, 6], shots: 1, ion: [1.5, 2, 3] },                 // takes a layer and stops the shield's recharge; through none, the room stops
  missile: { cost: 1, cd: [11, 10, 9], shots: 1, dmg: [2, 3, 3], ammo: 1 },  // flies through shields; costs a missile
  beam: { cost: 2, cd: [12, 11, 10], power: [2, 3, 4] },                     // never misses; each shield layer takes 1 of its power, none is taken down
  flak: { cost: 2, cd: [13, 12, 11], shots: [3, 4, 5], dmg: 1, gap: 0.12 },  // a spray: every piece hits a room of its own
  barrier: { cap: [2, 3, 4], recharge: [0.9, 0.8, 0.7] },                      // a layer for every power cell; layers come back one by one
  mirror: { cap: [2, 3, 4], recharge: [1.6, 1.4, 1.2], back: 1 },              // slower; a shot it takes flies back at the enemy's weapons
  bastion: { cap: [2, 3, 4], recharge: [2.6, 2.3, 2], extra: 1 },          // a layer more than its power; slow to come back
  thrusters: { cap: [1, 2, 3], dodge: 0.1 },                                 // a miss chance for every power cell
  afterburner: { cap: [1, 2, 3], dodge: 0.05, boost: 0.6, t: 3, cd: [20, 17, 14] },   // a button: for t seconds most shots miss
  warpcore: { cap: [1, 2, 3], dodge: 0.05, jump: 2.2 },                      // the jump drive charges this much faster
  repair: { every: [3.5, 2.8, 2], hull: [1, 2, 3] },                       // rooms are mended faster; after a won fight the hull too
  drone: { every: [7, 5.5, 4], dmg: 1 },                                     // a laser shot at a room of the enemy now and then
  defense: { every: [9, 7, 5] },                                             // shoots down a shot flying at the ship (a missile first)
  cloak: { t: [3, 4, 5], cd: [24, 21, 18] },                                 // a button: nothing hits the ship (its weapons keep charging)
  hack: { t: [4, 5, 6], cd: [18, 16, 14] },                                  // aimed like a weapon: the room it is aimed at stops, through shields
};
export const L = (v, lvl) => (Array.isArray(v) ? v[Math.min(v.length, lvl) - 1] : v);
// the power a slot's module lets its room take
export const capOf = (m) => (m ? L(TUNE[m.id].cap, m.lvl) : 0);
