// The ship's modules. A module changes what the ship does in its turn, never just a number: a weapon is a way to
// spend energy on damage, an engine a maneuver with a recharge, a shield a way to take a hit, an auxiliary something
// that works by itself. The level belongs to the slot, not to the module (run.js).
import { LANES, TOP } from './base.js';

export const SLOTS = ['weapon', 'engine', 'shield', 'aux'];
export const MAX_LVL = 2;
export const MODULES = {
  blaster: { slot: 'weapon' }, beam: { slot: 'weapon' }, missiles: { slot: 'weapon' },
  dash: { slot: 'engine' }, chrono: { slot: 'engine' }, ram: { slot: 'engine' },
  accu: { slot: 'shield' }, mirror: { slot: 'shield' }, nova: { slot: 'shield' },
  drones: { slot: 'aux' }, mines: { slot: 'aux' }, pd: { slot: 'aux' }, tractor: { slot: 'aux' },
};
export const MODULE_IDS = Object.keys(MODULES);
export const idsOf = (slot) => MODULE_IDS.filter((id) => MODULES[id].slot === slot);

// The numbers, by level (index 0 — level 1), set with the bot (bot.js; the README says how far that went).
export const TUNE = {
  blaster: { dmg: [2, 3] },                     // a shot: the first enemy in the ship's lane
  beam: { base: [1, 2], cap: [4, 5] },          // … the same, each next hit on one target a point stronger
  missiles: { dmg: 3, splash: 1, per: [1, 2] }, // finds an enemy in any lane, so many a turn; the blast goes through shields
  dash: { cd: [3, 2] },                         // the next move of the turn is free, any distance
  chrono: { cd: [4, 3], energy: 2 },            // more energy this turn
  ram: { cd: [3, 3], dmg: [4, 6], cost: 1 },    // a blow at the first enemy in the lane, through shields
  accu: { cells: [3, 4] },                      // a battery: the most cells, full again only at the next fight
  mirror: { cells: [1, 1], dmg: [2, 4] },       // one cell that comes back after a turn without hits; the shot it took
                                                // goes back at the one who fired
  nova: { cells: [2, 2], wait: [3, 2], dmg: [2, 2] },   // broken: the rest of the enemy's attacks are off, everyone is hit
  drones: { dmg: 1, own: [false, true] },       // after the turn: the first enemies of the lanes beside (and of the ship's)
  mines: { every: [2, 1], dmg: 3, splash: 1 },  // a mine drifts up the lane and goes off at the first enemy
  pd: { cd: [2, 1] },                           // shoots one shot down, then recharges
  tractor: { reach: [1, 2], gain: [1.25, 1.5] },// scrap from the lanes beside
};
export const L = (v, lvl) => (Array.isArray(v) ? v[Math.min(v.length, lvl) - 1] : v);
export const ENERGY = 3;

// the state of a module in a fight (plain data)
export function modState({ id, lvl = 1 }) {
  const m = { id, lvl, cd: 0 };
  const slot = MODULES[id].slot;
  if (slot === 'weapon') { m.used = 0; m.heat = 0; m.heatId = 0; }
  if (slot === 'engine') m.on = false;
  if (slot === 'shield') { m.max = L(TUNE[id].cells, lvl); m.cells = m.max; m.wait = 0; }
  if (id === 'mines') m.cd = 1;
  return m;
}
const near = (a, b) => Math.abs(a.lane - b.lane) + Math.abs(a.row - b.row) === 1;

// ---------- weapons ----------
// who the weapon would hit now, and how hard: { e, dmg, blocked } or null
export function aimOf(f) {
  const w = f.weapon, T = TUNE[w.id];
  if (w.id === 'missiles') {
    let best = null, bs = 1e9;
    for (const e of f.enemies) {
      if (e.dead || e.armor || e.row < 1) continue;
      const s = e.row * 10 + Math.abs(e.lane - f.lane) + (f.kindOf(e).neutral ? 100 : 0);
      if (s < bs) { bs = s; best = e; }
    }
    return best && { e: best, dmg: T.dmg, blocked: false };
  }
  const e = f.first(f.lane);
  if (!e) return null;
  const dmg = w.id === 'beam' ? Math.min(L(T.cap, w.lvl), L(T.base, w.lvl) + (w.heatId === e.id ? w.heat : 0)) : L(T.dmg, w.lvl);
  return { e, dmg, blocked: !!(e.armor || e.guard) };
}
export function canFire(f) {
  const w = f.weapon;
  return f.energy >= 1 && (w.id !== 'missiles' || w.used < L(TUNE.missiles.per, w.lvl)) && !!aimOf(f);
}
export function fire(f) {
  const w = f.weapon, a = aimOf(f), e = a.e;
  f.energy--; w.used++;
  f.ev('shot', e.lane, e.row, { k: w.id, from: f.lane, id: e.id });
  if (w.id === 'missiles') {
    f.hurt(e, a.dmg, 'blast');
    for (const q of [...f.enemies]) if (!q.dead && q !== e && near(q, e)) f.hurt(q, TUNE.missiles.splash, 'blast');
    return;
  }
  if (w.id === 'beam') {
    if (w.heatId !== e.id) { w.heatId = e.id; w.heat = 0; }
    if (f.hurt(e, a.dmg, 'beam')) w.heat++;
    if (e.dead) { w.heatId = 0; w.heat = 0; }
    return;
  }
  f.hurt(e, a.dmg, 'shot');
}

// ---------- engines: the maneuver on the button ----------
export function canAct(f) {
  const e = f.engine;
  if (e.cd > 0 || e.on) return false;
  if (e.id === 'ram') return f.energy >= TUNE.ram.cost && !!f.first(f.lane);
  return true;
}
export function act(f) {
  const e = f.engine, T = TUNE[e.id];
  e.cd = L(T.cd, e.lvl);
  f.ev('act', f.lane, 0, { k: e.id });
  if (e.id === 'dash') e.on = true;
  else if (e.id === 'chrono') f.energy += T.energy;
  else {
    const tg = f.first(f.lane);
    f.energy -= T.cost;
    f.ev('shot', tg.lane, tg.row, { k: 'ram', from: f.lane, id: tg.id });
    f.hurt(tg, L(T.dmg, e.lvl), 'ram');
  }
}

// ---------- shields ----------
// the shield takes a hit (from: the enemy who fired, if any); true when the rest of the enemy's attacks are off
export function shieldHit(f, from) {
  const sh = f.shield, T = TUNE[sh.id];
  sh.cells--;
  f.ev('shield', f.lane, 0, { k: sh.id, left: sh.cells });
  if (sh.id === 'mirror' && from && !from.dead) { f.ev('shot', from.lane, from.row, { k: 'reflect', from: f.lane, id: from.id }); f.hurt(from, L(T.dmg, sh.lvl), 'blast'); }
  if (sh.id === 'nova' && sh.cells === 0) {
    sh.wait = L(T.wait, sh.lvl);
    f.ev('nova', f.lane, 0);
    for (const e of [...f.enemies]) if (!e.dead) f.hurt(e, L(T.dmg, sh.lvl), 'blast');
    return true;
  }
  return false;
}
// a new turn: what comes back
export function shieldTurn(f) {
  const sh = f.shield;
  if (sh.id === 'nova') { if (sh.cells === 0 && --sh.wait <= 0) { sh.cells = sh.max; f.ev('charged', f.lane, 0); } return; }
  if (sh.id === 'mirror' && !f.hitLast && sh.cells < sh.max) { sh.cells++; f.ev('charged', f.lane, 0); }
}

// ---------- auxiliaries: after the ship's turn ----------
export function auxEnd(f) {
  for (const a of f.aux) {
    if (a.id === 'drones') {
      const lanes = [f.lane - 1, f.lane + 1];
      if (L(TUNE.drones.own, a.lvl)) lanes.push(f.lane);
      for (const lane of lanes) {
        const e = lane >= 0 && lane < LANES ? f.first(lane) : null;
        if (!e) continue;
        f.ev('shot', e.lane, e.row, { k: 'drone', from: lane, id: e.id });
        f.hurt(e, TUNE.drones.dmg, 'drone');
      }
    } else if (a.id === 'mines') {
      if (--a.cd > 0) continue;
      a.cd = L(TUNE.mines.every, a.lvl);
      if (!f.mines.some((m) => m.lane === f.lane && m.row <= 1)) f.mines.push({ id: f.nextId++, lane: f.lane, row: 0 });
    }
  }
}
// the ship's mines drift up; one goes off at the first enemy it meets (now or when the enemy comes down onto it)
export function minesStep(f, move) {
  const T = TUNE.mines;
  for (const m of f.mines) {
    if (m.dead) continue;
    if (move) m.row++;
    let hit = null;
    for (const e of f.enemies) if (!e.dead && !e.gone && e.lane === m.lane && e.row >= 1 && e.row <= m.row && !f.kindOf(e).soft && (!hit || e.row > hit.row)) hit = e;
    if (hit) {
      m.dead = true;
      f.ev('boom', hit.lane, hit.row, { k: 'mine' });
      f.hurt(hit, T.dmg, 'blast');
      for (const q of [...f.enemies]) if (!q.dead && q !== hit && near(q, hit)) f.hurt(q, T.splash, 'blast');
    } else if (m.row > TOP) m.dead = true;
  }
  f.mines = f.mines.filter((m) => !m.dead);
}
export const pdOf = (f) => f.aux.find((a) => a.id === 'pd');
export function tractorOf(f) {
  const a = f.aux.find((q) => q.id === 'tractor');
  return a ? { reach: L(TUNE.tractor.reach, a.lvl), gain: L(TUNE.tractor.gain, a.lvl) } : { reach: 0, gain: 1 };
}
