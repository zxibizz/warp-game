// A run, with no drawing and no browser: SECTORS sectors, in each a map of fights to choose a way through (COLS
// columns of nodes, only forward), then the shipyard, then the boss. The map shows the kind of every fight and what
// it gives before the choice. The run's state is plain data: it is saved as it is and a bot can play it (bot.js).
//
// Levels belong to the slots: a module put into a level 2 slot works at level 2, so trying another one costs nothing.
// The ship has three weapon slots, a shield, an engine and two auxiliaries; the reactor and the missiles are the
// run's too.
import { rng, mix } from './base.js';
import { MODULES, MODULE_IDS, MAX_LVL, idsOf } from './modules.js';
import { HULL, START } from './core.js';

export const SECTORS = 3;
export const COLS = [2, 3, 2];          // nodes to choose from in each column of a sector
export const SLOT_KEYS = ['w0', 'w1', 'w2', 'shield', 'engine', 'aux0', 'aux1'];
export const KEYS_OF = { weapon: ['w0', 'w1', 'w2'], shield: ['shield'], engine: ['engine'], aux: ['aux0', 'aux1'] };
export const slotOf = (key) => (key[0] === 'w' ? 'weapon' : key.startsWith('aux') ? 'aux' : key);
export const REACTOR_MAX = 10;
// level: the price of level 2 and of level 3; repair: of a hull point; missiles: three of them
export const PRICE = { level: [0, 0, 40, 65], repair: 2, module: 45, reroll: 8, skip: 15, dup: 35, reactor: (lvl) => 20 + 8 * (lvl - 5), missiles: 10 };
export const BOSS_REPAIR = 6;           // hull a beaten boss gives back
const TYPES = ['patrol', 'asteroids', 'chase', 'nebula'];
const REWARD_SLOTS = ['weapon', 'weapon', 'shield', 'engine', 'aux', 'aux'];

export function newRun(seed = 1) {
  const run = {
    v: 2, seed: seed >>> 0, sector: 0, col: -1, at: 0, phase: 'map', map: null,
    hull: HULL, hullMax: HULL, scrap: 0, reactor: START.reactor, missiles: START.missiles,
    slots: { w0: { ...START.weapons[0] }, w1: { ...START.weapons[1] }, w2: { id: null, lvl: 1 }, shield: { ...START.shield }, engine: { ...START.engine }, aux0: { id: null, lvl: 1 }, aux1: { id: null, lvl: 1 } },
    offers: [], bonus: 0, stock: [], rerolls: 0, fights: 0, kills: 0, time: 0, got: 0,
  };
  run.map = genSector(run);
  return run;
}
export const installed = (run) => SLOT_KEYS.map((k) => run.slots[k].id).filter(Boolean);
const pickFrom = (rand, a) => a[Math.floor(rand() * a.length)];
function shuffle(rand, a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// The sector's map: columns of nodes, each { type, reward, next }. The first column is a plain fight; an elite only
// from the second column on (in the first sector only in the last one), one a column at most; the kinds in a column
// differ. reward: { kind: 'module', slot } — a choice of modules for that slot, { kind: 'scrap' } — the scrap
// picked up counts twice, an elite — { kind: 'module', id }: the module it carries.
export function genSector(run) {
  const rand = rng(mix(run.seed, 101, run.sector)), have = installed(run), cols = [];
  for (let c = 0; c < COLS.length; c++) {
    const pool = c === 0 ? ['patrol', 'asteroids'] : [...TYPES, ...(c >= (run.sector === 0 ? COLS.length - 1 : 1) ? ['elite'] : [])];
    const col = [];
    for (let i = 0; i < COLS[c]; i++) {
      let type;
      do type = pickFrom(rand, pool); while (col.some((q) => q.type === type));
      let reward;
      if (type === 'elite') reward = { kind: 'module', id: pickFrom(rand, MODULE_IDS.filter((id) => !have.includes(id))) };
      else if (type === 'nebula' || rand() < 0.45) reward = { kind: 'scrap' };
      else reward = { kind: 'module', slot: pickFrom(rand, REWARD_SLOTS) };
      col.push({ type, reward, next: [] });
    }
    cols.push(col);
  }
  for (let c = 0; c + 1 < cols.length; c++) {   // ways on: to the nearest node of the next column, often to a second one
    const a = cols[c], b = cols[c + 1];
    const near = (i, n, m) => Math.round((i / Math.max(1, n - 1)) * (m - 1));
    a.forEach((q, i) => {
      const j = near(i, a.length, b.length);
      q.next.push(j);
      if (rand() < 0.6) { const k = j + (rand() < 0.5 ? -1 : 1); if (k >= 0 && k < b.length) q.next.push(k); }
    });
    b.forEach((_, j) => { if (!a.some((q) => q.next.includes(j))) a[near(j, b.length, a.length)].next.push(j); });
    for (const q of a) q.next = [...new Set(q.next)].sort((x, y) => x - y);
  }
  return cols;
}
export const depthOf = (run) => run.sector * 4 + Math.min(run.col, COLS.length);
// the nodes one can fly to now
export function options(run) {
  if (run.phase !== 'map') return [];
  return run.col < 0 ? run.map[0].map((_, i) => i) : run.map[run.col][run.at].next;
}
export const nodeNow = (run) => (run.col >= COLS.length ? { type: 'boss', reward: { kind: 'boss' } } : run.map[run.col][run.at]);
export function shipOf(run) {
  const s = run.slots;
  return {
    hull: run.hull, hullMax: run.hullMax, reactor: run.reactor, missiles: run.missiles,
    weapons: KEYS_OF.weapon.map((k) => s[k]).filter((w) => w.id).map((w) => ({ ...w })), engine: { ...s.engine }, shield: { ...s.shield },
    aux: KEYS_OF.aux.map((k) => s[k]).filter((a) => a.id).map((a) => ({ ...a })),
  };
}
// what the fight of the current node is: the same for the same run, however often it is started
export function fightSpec(run) {
  const node = nodeNow(run);
  return { seed: mix(run.seed, 7, run.sector, run.col, run.at), type: node.type, depth: depthOf(run), ship: shipOf(run), carries: node.reward.id || null };
}
export function enter(run, i) {
  if (!options(run).includes(i)) return null;
  run.col++; run.at = i; run.phase = 'fight';
  return fightSpec(run);
}
// the fight is over: { won, fled, hull, scrap, missiles, time, kills }. Jumped away (not from a chase): the run goes on,
// with nothing gained.
export function finish(run, res) {
  if (run.phase !== 'fight') return;
  run.fights++; run.kills += res.kills || 0; run.time += res.time || 0;
  if (res.missiles != null) run.missiles = res.missiles;
  if (!res.won && !res.fled) { run.hull = 0; run.phase = 'over'; return; }
  run.hull = Math.max(1, res.hull);
  if (!res.won) { run.got = 0; run.offers = []; run.bonus = 0; advance(run); return; }
  const node = nodeNow(run), rw = node.reward, have = installed(run);
  const rand = rng(mix(run.seed, 13, run.sector, run.col, run.at));
  run.got = res.scrap * (rw.kind === 'scrap' ? 2 : 1);
  run.scrap += run.got;
  run.offers = []; run.bonus = 0;
  if (rw.kind === 'boss') {   // (after the last boss there is nothing to choose a module for: the run is won)
    run.hull = Math.min(run.hullMax, run.hull + BOSS_REPAIR);
    if (run.sector + 1 < SECTORS) run.offers = shuffle(rand, MODULE_IDS.filter((id) => !have.includes(id))).slice(0, 3);
  } else if (rw.kind === 'module') {
    if (rw.id) { if (have.includes(rw.id)) { run.bonus = PRICE.dup; run.scrap += PRICE.dup; } else run.offers = [rw.id]; }
    else run.offers = shuffle(rand, idsOf(rw.slot).filter((id) => !have.includes(id))).slice(0, 3);
  }
  if (run.offers.length) run.phase = 'reward'; else advance(run);
}
// where a module would go: its slot's key — the free one of its kind, or the one asked for (which: its index among
// the slots of the kind) when all are taken
export function slotFor(run, id, which = 0) {
  const keys = KEYS_OF[MODULES[id].slot], free = keys.find((k) => !run.slots[k].id);
  return free ?? keys[Math.min(keys.length - 1, which)];
}
// all the slots of a module's kind are taken: it must replace one of them
export const mustReplace = (run, id) => KEYS_OF[MODULES[id].slot].length > 1 && KEYS_OF[MODULES[id].slot].every((k) => run.slots[k].id);
// for the bot: a free slot, else the one with the lowest level
export function freeOrWeakest(run, id) {
  const keys = KEYS_OF[MODULES[id].slot];
  let best = 0;
  keys.forEach((k, i) => { if (run.slots[k].lvl < run.slots[keys[best]].lvl) best = i; });
  return best;
}
function install(run, id, which) { run.slots[slotFor(run, id, which)].id = id; }
// take one of the offered modules (aux: which slot of its kind to replace when all are taken), or none — for scrap
export function take(run, id, aux = 0) {
  if (run.phase !== 'reward') return false;
  if (id == null) run.scrap += PRICE.skip;
  else if (!run.offers.includes(id)) return false;
  else install(run, id, aux);
  run.offers = [];
  advance(run);
  return true;
}
function advance(run) {
  if (run.col >= COLS.length) {   // the boss is beaten
    run.sector++;
    if (run.sector >= SECTORS) { run.phase = 'won'; return; }
    run.col = -1; run.at = 0; run.map = genSector(run); run.phase = 'map';
  } else if (run.col === COLS.length - 1) { run.phase = 'yard'; run.rerolls = 0; restock(run); }
  else run.phase = 'map';
}
function restock(run) {
  const rand = rng(mix(run.seed, 17, run.sector, run.rerolls)), have = installed(run);
  run.stock = shuffle(rand, MODULE_IDS.filter((id) => !have.includes(id))).slice(0, 2);
}
// ---------- the shipyard ----------
export const levelPrice = (run, key) => (!run.slots[key].id || run.slots[key].lvl >= MAX_LVL ? 0 : PRICE.level[run.slots[key].lvl + 1]);
export function buyLevel(run, key) {
  const p = levelPrice(run, key);
  if (run.phase !== 'yard' || !p || run.scrap < p) return false;
  run.scrap -= p; run.slots[key].lvl++;
  return true;
}
export function repair(run) {
  if (run.phase !== 'yard' || run.hull >= run.hullMax || run.scrap < PRICE.repair) return false;
  run.scrap -= PRICE.repair; run.hull++;
  return true;
}
export const reactorPrice = (run) => (run.reactor >= REACTOR_MAX ? 0 : PRICE.reactor(run.reactor));
export function buyReactor(run) {
  const p = reactorPrice(run);
  if (run.phase !== 'yard' || !p || run.scrap < p) return false;
  run.scrap -= p; run.reactor++;
  return true;
}
export function buyMissiles(run) {
  if (run.phase !== 'yard' || run.scrap < PRICE.missiles) return false;
  run.scrap -= PRICE.missiles; run.missiles += 3;
  return true;
}
export function buyModule(run, id, aux = 0) {
  if (run.phase !== 'yard' || !run.stock.includes(id) || run.scrap < PRICE.module) return false;
  run.scrap -= PRICE.module; install(run, id, aux);
  run.stock = run.stock.filter((q) => q !== id);
  return true;
}
export function reroll(run) {
  if (run.phase !== 'yard' || run.scrap < PRICE.reroll) return false;
  run.scrap -= PRICE.reroll; run.rerolls++; restock(run);
  return true;
}
// out of the shipyard, to the boss
export function toBoss(run) {
  if (run.phase !== 'yard') return null;
  run.col = COLS.length; run.at = 0; run.phase = 'fight';
  return fightSpec(run);
}
