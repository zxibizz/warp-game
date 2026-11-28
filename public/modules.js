// The ship's modules. A module changes what the ship does, never just a number: a weapon is a way to shoot, an engine
// a maneuver, a shield a way to take a hit, an auxiliary something that works by itself. The level belongs to the
// slot, not to the module (run.js): a module put into a level 2 slot works at level 2.
import { STEP, TAU, clamp, lerp, len } from './base.js';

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
  blaster: { rate: [5.5, 5.5], dmg: [1, 0.85], speed: 20 },                       // level 2: two barrels
  beam: { range: 11.5, cone: 0.61, from: 4.5, to: [8, 11.5], ramp: [2, 2.6] },   // damage a second, growing on one target
  missiles: { every: [0.9, 1.2], n: [1, 2], dmg: 2.5, blast: 1.3, bdmg: 2, speed: 9.5, turn: 5.5, life: 3.2 },
  dash: { cd: [3, 2], far: 2.5, t: 0.12, inv: 0.35 },
  chrono: { cd: [9, 9], t: [2.2, 3.2], slow: 0.35 },
  ram: { cd: [6.5, 6.5], t: [1.3, 1.6], r: [0.9, 1.25], dps: 16 },
  accu: { cells: [2, 3], wait: [3, 3], per: 2 },
  mirror: { cells: [1, 1], wait: [2.6, 1.6], per: [1.6, 1], dmg: 5 },
  nova: { cells: [2, 2], wait: [7, 6], r: [3.3, 4.4], dmg: 6 },
  drones: { n: [2, 3], every: 0.9, dmg: 0.8, range: 7.5, speed: 16 },
  mines: { every: [2.2, 1.5], max: 7, blast: 1.35, dmg: 5, life: 10, arm: 0.35 },
  pd: { every: [1.5, 0.9], range: 2.3 },
  tractor: { magnet: [4.5, 7], gain: [1.25, 1.5] },
};
const L = (v, lvl) => (Array.isArray(v) ? v[Math.min(v.length, lvl) - 1] : v);
export const MAGNET = 1.4;   // how far the ship pulls scrap in without a tractor

// the state of a module in a fight
export function modState({ id, lvl = 1 }) {
  const m = { id, lvl, cd: 0, act: 0 };
  if (MODULES[id].slot === 'shield') { m.max = L(TUNE[id].cells, lvl); m.cells = m.max; m.wait = 0; m.prog = 0; }
  if (id === 'beam') { m.ramp = 0; m.tg = null; m.on = false; m.bx = 0; m.by = 0; m.blocked = false; }
  if (id === 'drones') { m.ang = 0; m.next = 0; m.n = L(TUNE.drones.n, lvl); }
  return m;
}
export const dronePos = (s, a, i) => {
  const ang = a.ang + (i * TAU) / a.n;
  return [s.x + Math.cos(ang) * 1.05, s.y + Math.sin(ang) * 0.8];
};

// ---------- weapons: fire by themselves ----------
const WEAPON = {
  blaster(f, s, w) {
    const T = TUNE.blaster;
    w.cd -= STEP;
    if (w.cd > 0) return;
    w.cd += 1 / L(T.rate, w.lvl);
    const dmg = L(T.dmg, w.lvl);
    if (w.lvl >= 2) { f.shot('shot', s.x - 0.24, s.y + 0.42, 0, T.speed, dmg); f.shot('shot', s.x + 0.24, s.y + 0.42, 0, T.speed, dmg); }
    else f.shot('shot', s.x, s.y + 0.5, 0, T.speed, dmg);
    f.ev('shot', s.x, s.y, { k: 'blaster' });
  },
  // a steady beam at the nearest enemy in a cone ahead: the longer it stays on one target, the harder it burns
  beam(f, s, w) {
    const T = TUNE.beam;
    let tg = w.tg;
    if (tg && (tg.dead || tg.gone || tg.armor || tg.guard || !inCone(s, tg, T))) tg = null;   // (never stays on one it cannot hurt)
    if (!tg) { tg = f.nearest(s.x, s.y + 0.4, T.range, T.cone); if (tg !== w.tg) w.ramp *= 0.5; }   // a new target: half the heat is kept
    w.tg = tg; w.on = !!tg;
    if (!tg) { w.tg = null; w.ramp = Math.max(0, w.ramp - STEP * 2); return; }
    w.bx = tg.x; w.by = tg.y;
    w.blocked = !!(tg.guard || tg.armor);
    if (w.blocked) return;
    w.ramp = Math.min(1, w.ramp + STEP / L(T.ramp, w.lvl));
    f.hurt(tg, lerp(T.from, L(T.to, w.lvl), w.ramp) * STEP, 'beam');
    w.cd -= STEP;
    if (w.cd <= 0) { w.cd = 0.12; f.ev('shot', tg.x, tg.y, { k: 'beam', ramp: w.ramp }); }
  },
  // slow homing missiles with a blast: no aiming, the pilot only dodges
  missiles(f, s, w) {
    const T = TUNE.missiles;
    w.cd -= STEP;
    if (w.cd > 0) return;
    if (!f.nearest(s.x, s.y, 30, Math.PI)) { w.cd = 0.15; return; }   // nothing to chase: hold the fire
    w.cd += L(T.every, w.lvl);
    const n = L(T.n, w.lvl);
    for (let i = 0; i < n; i++) {
      const side = i - (n - 1) / 2;
      f.pb.push({ k: 'missile', x: s.x + side * 0.5, y: s.y + 0.3, vx: side * 3.5, vy: 6, r: 0.16, dmg: T.dmg, blast: T.blast, bdmg: T.bdmg, life: T.life, sp: T.speed, turn: T.turn });
    }
    f.ev('shot', s.x, s.y, { k: 'missiles' });
  },
};
function inCone(s, e, T) {
  const dx = e.x - s.x, dy = e.y - (s.y + 0.4), d = len(dx, dy);
  return d <= T.range + e.r && dy > 0 && Math.abs(Math.atan2(dx, dy)) <= T.cone + 0.08;
}

// ---------- engines: the maneuver on the button ----------
export function engineAct(f, s) {
  const e = s.engine, T = TUNE[e.id];
  if (e.cd > 0 || e.act > 0 || f.over) return false;
  e.cd = L(T.cd, e.lvl);
  if (e.id === 'dash') {   // a leap the way the ship is going (up when it stands), nothing can hit it on the way
    const v = len(s.mvx, s.mvy), ux = v > 1 ? s.mvx / v : 0, uy = v > 1 ? s.mvy / v : 1;
    e.act = T.t; e.vx = (ux * T.far) / T.t; e.vy = (uy * T.far) / T.t;
    s.inv = Math.max(s.inv, T.inv);
  } else e.act = L(T.t, e.lvl);
  f.ev('act', s.x, s.y, { k: e.id });
  return true;
}
function engineTick(f, s) {
  const e = s.engine;
  e.cd = Math.max(0, e.cd - STEP);
  s.ramR = 0;
  if (e.act <= 0) return;
  const dt = Math.min(STEP, e.act);
  e.act -= STEP;
  if (e.id === 'dash') {
    s.x = clamp(s.x + e.vx * dt, f.bounds.x0, f.bounds.x1); s.y = clamp(s.y + e.vy * dt, f.bounds.y0, f.bounds.y1);
    s.tx = s.x; s.ty = s.y;
  } else if (e.id === 'chrono') f.slow = TUNE.chrono.slow;      // the world slows down, the ship does not
  else if (e.id === 'ram') s.ramR = L(TUNE.ram.r, e.lvl);      // a shield ahead that burns what it touches
  if (e.act <= 0) f.ev('actEnd', s.x, s.y, { k: e.id });
}

// ---------- shields: cells that come back in the fight ----------
function shieldTick(f, s) {
  const sh = s.shield, T = TUNE[sh.id];
  if (sh.cells >= sh.max) return;
  sh.wait -= STEP;
  if (sh.wait > 0) return;
  if (sh.id === 'nova') { sh.cells = sh.max; f.ev('charged', s.x, s.y); return; }   // all at once
  sh.prog += STEP / L(T.per, sh.lvl);
  if (sh.prog >= 1) { sh.prog = 0; sh.cells++; if (sh.cells === sh.max) f.ev('charged', s.x, s.y); }
}
// a hit the shield took (from: the bullet, if it was one)
export function shieldHit(f, s, kind) {
  const sh = s.shield, T = TUNE[sh.id];
  sh.cells--; sh.prog = 0; sh.wait = L(T.wait, sh.lvl);
  if (sh.id === 'mirror' && kind === 'bullet') {   // the bullet flies back at the nearest enemy
    f.pb.push({ k: 'reflect', x: s.x, y: s.y + 0.4, vx: 0, vy: 14, r: 0.2, dmg: T.dmg, life: 2.5, sp: 14, turn: 9 });
    f.ev('reflect', s.x, s.y);
  }
  if (sh.id === 'nova' && sh.cells === 0) {         // broken: a wave that wipes the bullets around and hits the enemies
    const r = L(T.r, sh.lvl);
    for (const b of f.eb) if (len(b.x - s.x, b.y - s.y) < r) b.dead = true;
    f.blast(s.x, s.y, r, T.dmg, 'nova');
  }
}

// ---------- auxiliaries: work by themselves ----------
const AUX = {
  drones(f, s, a) {
    const T = TUNE.drones;
    a.ang += 2.2 * STEP;
    a.cd -= STEP;
    if (a.cd > 0) return;
    a.cd += T.every / a.n;
    const [x, y] = dronePos(s, a, a.next);
    a.next = (a.next + 1) % a.n;
    const tg = f.nearest(x, y, T.range, Math.PI);
    if (!tg) return;
    const dx = tg.x - x, dy = tg.y - y, d = len(dx, dy) || 1;
    f.shot('drone', x, y, (dx / d) * T.speed, (dy / d) * T.speed, T.dmg);
  },
  mines(f, s, a) {
    const T = TUNE.mines;
    a.cd -= STEP;
    if (a.cd > 0) return;
    a.cd += L(T.every, a.lvl);
    let n = 0, old = null;
    for (const b of f.pb) if (b.k === 'pmine') { n++; if (!old) old = b; }
    if (n >= T.max) old.life = 0;
    f.pb.push({ k: 'pmine', x: s.x, y: s.y - 0.3, vx: 0, vy: -0.35, r: 0.22, dmg: 0, blast: T.blast, bdmg: T.dmg, life: T.life, arm: T.arm });
  },
  // shoots down the nearest bullet coming at the ship
  pd(f, s, a) {
    const T = TUNE.pd;
    a.cd -= STEP;
    if (a.cd > 0) return;
    let best = null, bd = T.range;
    for (const b of f.eb) {
      if (b.dead) continue;
      const d = len(b.x - s.x, b.y - s.y);
      if (d < bd && (b.x - s.x) * b.vx + (b.y - s.y) * b.vy < 0) { bd = d; best = b; }
    }
    if (!best) { a.cd = 0; return; }
    best.dead = true;
    a.cd = L(T.every, a.lvl);
    f.ev('zap', s.x, s.y, { x2: best.x, y2: best.y });
  },
  tractor() {},   // its pull and gain are the ship's own numbers, set when the fight starts
};

export function shipModules(s) {
  s.magnet = MAGNET; s.gain = 1;
  for (const a of s.aux) if (a.id === 'tractor') { s.magnet = L(TUNE.tractor.magnet, a.lvl); s.gain = L(TUNE.tractor.gain, a.lvl); }
}
export function modulesTick(f, s) {
  engineTick(f, s);
  shieldTick(f, s);
  if (f.winning) { if (s.weapon.id === 'beam') s.weapon.on = false; return; }
  WEAPON[s.weapon.id](f, s, s.weapon);
  for (const a of s.aux) AUX[a.id](f, s, a);
}
