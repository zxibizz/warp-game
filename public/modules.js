// The ship's modules. A module changes what the ship does, never just a number: a weapon is a way to shoot, an engine
// a maneuver, a shield a way to take a hit, an auxiliary something that works by itself. The level belongs to the
// slot, not to the module (run.js): a module put into a level 2 slot works at level 2.
import { LANES, STEP } from './base.js';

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
  blaster: { every: 0.25, dmg: [1, 1.6], speed: 14 },               // shots up the ship's lane (two barrels at level 2)
  beam: { from: 2.5, to: [7, 10.5], ramp: 2 },                      // damage a second into the first enemy of the lane, growing
  missiles: { every: [1.1, 1.3], n: [1, 2], dmg: 3, splash: 1.5, speed: 7 },   // find an enemy in any lane; the blast goes through shields
  dash: { cd: [5, 3.5], t: 0.8 },                                   // for a moment nothing can hit the ship
  chrono: { cd: [12, 12], t: [2.5, 3.5], slow: 0.35 },              // the world slows down, the ship does not
  ram: { cd: [8, 8], t: 1.5, wide: [0, 1] },                        // a shield ahead (level 2: over the lanes beside too) that burns what flies in
  accu: { cells: [2, 3], wait: 1.5, per: 1.5 },                     // cells come back one by one: the first 3 s after a hit
  mirror: { cells: [1, 1], wait: [2.6, 1.6], dmg: 4 },              // the shot it took flies back up the lane
  nova: { cells: [2, 2], wait: [8, 8], reach: [1, LANES], dmg: 4 }, // broken: the shots around are wiped, everyone is hit
  drones: { every: 0.9, dmg: 0.7, own: [false, true] },             // fire up the lanes beside (a third up the ship's own)
  mines: { every: [2, 1.3], dmg: 5, splash: 2, life: 9 },           // stay in the lane where they were left
  pd: { cd: [2.5, 1.5], range: 2.4 },                               // shoots down a shot coming down the ship's lane
  tractor: { reach: [1, 2], gain: [1.25, 1.5] },                    // scrap from the lanes beside
};
export const L = (v, lvl) => (Array.isArray(v) ? v[Math.min(v.length, lvl) - 1] : v);

// the state of a module in a fight (plain data)
export function modState({ id, lvl = 1 }) {
  const m = { id, lvl, cd: 0 };
  const slot = MODULES[id].slot;
  if (slot === 'weapon') { m.ramp = 0; m.tg = 0; m.on = false; m.by = 0; m.blocked = false; }
  if (slot === 'engine') m.act = 0;
  if (slot === 'shield') { m.max = L(TUNE[id].cells, lvl); m.cells = m.max; m.wait = 0; m.prog = 0; }
  if (id === 'mines') m.cd = 1;
  return m;
}
const close = (a, lane, y) => Math.abs(a.lane - lane) <= 1 && Math.abs(a.y - y) <= 1;

// ---------- weapons: fire by themselves ----------
const WEAPON = {
  blaster(f, w) {
    const T = TUNE.blaster;
    w.cd -= STEP;
    if (w.cd > 0) return;
    w.cd += T.every;
    f.pb.push({ k: 'shot', lane: f.lane, x: f.lane, y: 0.5, v: T.speed, dmg: L(T.dmg, w.lvl) });
    f.ev('shot', f.lane, 0, { k: 'blaster' });
  },
  // a steady beam into the first enemy of the lane: the longer it stays on one target, the harder it burns
  beam(f, w) {
    const T = TUNE.beam, e = f.first(f.lane);
    w.on = !!e;
    if (!e) { w.tg = 0; w.ramp = Math.max(0, w.ramp - STEP); return; }
    if (e.id !== w.tg) { w.tg = e.id; w.ramp *= 0.5; }   // a new target: half the heat is kept
    w.by = e.y;
    w.blocked = !!(e.guard || e.armor);
    if (w.blocked) return;
    w.ramp = Math.min(1, w.ramp + STEP / T.ramp);
    f.hurt(e, (T.from + (L(T.to, w.lvl) - T.from) * w.ramp) * STEP, 'beam');
    w.cd -= STEP;
    if (w.cd <= 0) { w.cd = 0.14; f.ev('shot', f.lane, e.y, { k: 'beam' }); }
  },
  // homing missiles with a blast: they find an enemy in any lane
  missiles(f, w) {
    const T = TUNE.missiles;
    w.cd -= STEP;
    if (w.cd > 0) return;
    const tg = f.lowest();
    if (!tg) { w.cd = 0.2; return; }   // nothing to chase: hold the fire
    w.cd += L(T.every, w.lvl);
    const n = L(T.n, w.lvl);
    for (let i = 0; i < n; i++) f.pb.push({ k: 'missile', lane: f.lane, x: f.lane + (i - (n - 1) / 2) * 0.4, y: 0.4, v: T.speed, dmg: T.dmg, tg: tg.id });
    f.ev('shot', f.lane, 0, { k: 'missiles' });
  },
};
// a missile has arrived
export function missileBlast(f, p) {
  const lane = Math.round(p.x);
  f.ev('boom', lane, p.y, { k: 'missile' });
  let direct = null;
  for (const e of f.enemies) if (!e.dead && e.id === p.tg && close(e, lane, p.y)) direct = e;
  if (direct) f.hurt(direct, p.dmg, 'blast');
  for (const e of [...f.enemies]) if (!e.dead && e !== direct && close(e, lane, p.y)) f.hurt(e, TUNE.missiles.splash, 'blast');
}

// ---------- engines: the maneuver on the button ----------
export function engineAct(f) {
  const e = f.engine, T = TUNE[e.id];
  if (e.cd > 0 || e.act > 0) return false;
  e.cd = L(T.cd, e.lvl);
  e.act = L(T.t, e.lvl);
  f.ev('act', f.lane, 0, { k: e.id });
  return true;
}
function engineTick(f) {
  const e = f.engine;
  if (e.act > 0) {
    e.act -= STEP;
    if (e.id === 'chrono') f.slow = TUNE.chrono.slow;
    if (e.act <= 0) f.ev('actEnd', f.lane, 0, { k: e.id });
  } else e.cd = Math.max(0, e.cd - STEP);
}
// nothing can hit the ship now (the dash)
export const phased = (f) => f.engine.id === 'dash' && f.engine.act > 0;
// the ram's shield covers this lane now
export const rammed = (f, lane) => f.engine.id === 'ram' && f.engine.act > 0 && Math.abs(lane - f.lane) <= L(TUNE.ram.wide, f.engine.lvl);

// ---------- shields: cells that come back in the fight ----------
function shieldTick(f) {
  const sh = f.shield, T = TUNE[sh.id];
  if (sh.cells >= sh.max) return;
  sh.wait -= STEP;
  if (sh.wait > 0) return;
  if (sh.id !== 'accu') { sh.cells = sh.max; f.ev('charged', f.lane, 0); return; }   // (the mirror's one cell, the nova's two at once)
  sh.prog += STEP / T.per;
  if (sh.prog >= 1) { sh.prog = 0; sh.cells++; f.ev('charged', f.lane, 0); }
}
// the shield takes a hit (shot: it was a shot, not a hull)
export function shieldHit(f, shot) {
  const sh = f.shield, T = TUNE[sh.id];
  sh.cells--; sh.prog = 0; sh.wait = L(T.wait, sh.lvl);
  f.ev('shield', f.lane, 0, { k: sh.id, left: sh.cells });
  if (sh.id === 'mirror' && shot) f.pb.push({ k: 'reflect', lane: f.lane, x: f.lane, y: 0.5, v: 12, dmg: T.dmg });
  if (sh.id === 'nova' && sh.cells === 0) {
    const reach = L(T.reach, sh.lvl);
    for (const b of f.eb) if (Math.abs(b.lane - f.lane) <= reach) b.dead = true;
    f.ev('nova', f.lane, 0, { reach });
    for (const e of [...f.enemies]) if (!e.dead) f.hurt(e, T.dmg, 'blast');
  }
}

// ---------- auxiliaries: work by themselves ----------
const AUX = {
  drones(f, a) {
    const T = TUNE.drones;
    a.cd -= STEP;
    if (a.cd > 0) return;
    a.cd += T.every;
    const lanes = [f.lane - 1, f.lane + 1];
    if (L(T.own, a.lvl)) lanes.push(f.lane);
    for (const lane of lanes) if (lane >= 0 && lane < LANES && f.first(lane)) { f.pb.push({ k: 'drone', lane, x: lane, y: 0.5, v: 12, dmg: T.dmg }); f.ev('shot', lane, 0, { k: 'drone' }); }
  },
  mines(f, a) {
    const T = TUNE.mines;
    a.cd -= STEP;
    if (a.cd > 0) return;
    if (f.mines.some((m) => m.lane === f.lane)) { a.cd = 0.2; return; }   // one a lane
    a.cd = L(T.every, a.lvl);
    f.mines.push({ id: f.nextId++, lane: f.lane, y: 0.9, life: T.life });
  },
  // shoots down the lowest shot coming down the ship's lane
  pd(f, a) {
    a.cd -= STEP;
    if (a.cd > 0) return;
    let best = null;
    for (const b of f.eb) if (!b.dead && b.lane === f.lane && b.y < TUNE.pd.range && (!best || b.y < best.y)) best = b;
    if (!best) { a.cd = 0; return; }
    best.dead = true;
    a.cd = L(TUNE.pd.cd, a.lvl);
    f.ev('pd', best.lane, best.y);
  },
  tractor() {},
};
// the ship's mines: one goes off when something comes down onto it
export function minesTick(f) {
  const T = TUNE.mines;
  for (const m of f.mines) {
    m.life -= STEP;
    if (m.life <= 0) { m.dead = true; continue; }
    for (const e of f.enemies) {
      if (e.dead || e.gone || e.lane !== m.lane || e.y > m.y + 0.35 || e.y < m.y - 0.5) continue;
      m.dead = true;
      f.ev('boom', m.lane, m.y, { k: 'mine' });
      f.hurt(e, T.dmg, 'blast');
      for (const q of [...f.enemies]) if (!q.dead && q !== e && close(q, m.lane, m.y)) f.hurt(q, T.splash, 'blast');
      break;
    }
  }
  f.mines = f.mines.filter((m) => !m.dead);
}
export function tractorOf(f) {
  const a = f.aux.find((q) => q.id === 'tractor');
  return a ? { reach: L(TUNE.tractor.reach, a.lvl), gain: L(TUNE.tractor.gain, a.lvl) } : { reach: 0, gain: 1 };
}
export function modulesTick(f) {
  engineTick(f);
  shieldTick(f);
  if (f.winning) { f.weapon.on = false; return; }
  WEAPON[f.weapon.id](f, f.weapon);
  for (const a of f.aux) AUX[a.id](f, a);
  minesTick(f);
}
