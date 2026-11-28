// The enemy's ships. A ship is its hull, the power of its shield (a layer a cell) and of its engine, and its
// weapons; the reactor feeds all of them. Each kind is a different question to the player's ship: a scout is hard
// to hit, a gunship fires two lasers at once, a raider carries missiles that go through any shield, an ionizer
// takes the shield down, a fortress sits behind thick layers, a beamer and a flak ship come in the later sectors.
// `scrap` — what the wreck gives, `ammo` — missiles found in it.
export const FOES = {
  dummy: { hull: 999, shield: 0, engine: 0, weps: [], scrap: 0 },   // (for the checks: a target that never fires)
  scout: { hull: 7, shield: 1, engine: 3, weps: ['laser'], scrap: 12, ammo: 1 },
  gunship: { hull: 9, shield: 1, engine: 1, weps: ['laser', 'laser'], scrap: 14, ammo: 1 },
  raider: { hull: 9, shield: 1, engine: 1, weps: ['laser', 'missile'], scrap: 14, ammo: 2, missiles: 3 },
  ionizer: { hull: 9, shield: 1, engine: 1, weps: ['ion', 'laser'], scrap: 14, ammo: 1 },
  fortress: { hull: 12, shield: 2, engine: 0, weps: ['laser'], scrap: 16, ammo: 1 },
  beamer: { hull: 10, shield: 1, engine: 1, weps: ['ion', 'beam'], scrap: 16, ammo: 1 },
  flakker: { hull: 11, shield: 2, engine: 1, weps: ['flak'], scrap: 16, ammo: 1 },
  // the boss: more weapons come online as its hull goes down (at 2/3 and 1/3), and its shield grows at the last
  flagship: { hull: 22, shield: 1, engine: 1, weps: ['laser', 'ion'], scrap: 30, ammo: 3, volley: true,
    phases: [{ at: 2 / 3, add: 'missile' }, { at: 1 / 3, add: 'beam', shield: 1 }] },
};
// who a fight of a sector is fought against: the later sectors add kinds
export const POOLS = [['scout', 'gunship', 'raider', 'ionizer'], ['scout', 'gunship', 'raider', 'ionizer', 'fortress', 'beamer'], ['gunship', 'raider', 'ionizer', 'fortress', 'beamer', 'flakker']];
export const SECTOR_HULL = 0.35;   // a sector adds this much to a hull
export const PACE = 0.08;          // … and to how fast the weapons charge
// The ship of a kind in a sector, as the spec of a ship (core.js). elite: a stronger one with a weapon more;
// harder: one sector harder (the chase).
export function foeSpec(kind, sector, { elite = false, harder = false } = {}) {
  const K = FOES[kind], s = sector + (harder ? 1 : 0);
  const lvl = Math.min(3, 1 + Math.floor((s + (elite ? 1 : 0)) / 2));
  const weps = [...K.weps];
  if (elite) weps.push(sector >= 1 ? 'missile' : 'laser');
  let shield = K.shield + (s >= 1 && K.shield <= 1 ? 1 : 0) + (s >= 2 && K.shield >= 2 ? 1 : 0) + (elite && sector >= 1 ? 1 : 0);
  if (kind === 'dummy') shield = 0;
  return {
    kind, hull: Math.round(K.hull * (1 + SECTOR_HULL * s) * (elite ? 1.6 : 1)), shield: Math.min(4, shield), engine: K.engine,
    weapons: weps.map((id) => ({ id, lvl })), missiles: (K.missiles ?? 0) + (weps.includes('missile') ? 2 + 2 * s : 0),
    scrap: Math.round(K.scrap * (1 + 0.3 * sector) * (elite ? 1.5 : 1)), ammo: K.ammo ?? 0, volley: !!K.volley || elite, phases: K.phases ?? [], lvl,
  };
}
