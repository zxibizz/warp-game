// A fight: a duel of two ships, with no drawing and no browser. The ships stand facing each other; nobody dodges by
// hand. A weapon charges by itself while it has power; aimed at a room of the enemy it fires the moment it is
// charged (and again at every charge), not aimed it keeps its charge — so a volley is gathered by holding the
// weapons and aiming them all at once. A shield layer stops one shot and comes back a moment later: one shot at a
// time does little, a volley breaks through. A hit takes hull and breaks the room it hit: a broken shield holds
// fewer layers, broken weapons less power, a broken engine dodges less, a broken reactor feeds less. Rooms mend by
// themselves; the hull only at the shipyard.
//
// The player shares out the reactor's power (the shield, the engine, each weapon on or off), aims, and presses the
// buttons of the modules that have one. The game may be paused at any moment and everything done in the pause.
// Fixed steps of STEP seconds from a seed (base.js); the whole state is plain data.
import { STEP, ROOMS, rngStep } from './base.js';
import { MODULES, TUNE, L, capOf } from './modules.js';
import { foeSpec, FOES } from './ships.js';
import { ENCOUNTERS } from './encounters.js';

export const HULL = 20;          // hull of a new ship
export const REPAIR = 6;          // a broken cell of a room mends in this many seconds (a hit does not set it back)
export const JUMP_T = 40;        // the jump drive charges in this many seconds at one cell of the engine's power
export const DODGE_MAX = 0.85;
export const FOE_PACE = [0.8, 0.12];   // how fast the enemy's weapons charge: in the first sector, and what each next one adds
export const FLY = { laser: 0.9, ion: 0.9, missile: 1.4, flak: 0.8, beam: 0.3, drone: 0.8, reflect: 0.7, rock: 1.1 };
export const START = {
  weapons: [{ id: 'laser', lvl: 2 }, { id: 'ion', lvl: 1 }], shield: { id: 'barrier', lvl: 1 }, engine: { id: 'thrusters', lvl: 1 },
  aux: [], reactor: 5, missiles: 4,
};
// what an AI aims at: the weights of the rooms
const AIM = { shield: 3, weapons: 3, engine: 2, reactor: 2 };

// A ship as plain data; the same for the player's (side 0) and the enemy's (side 1).
// spec: { hull, hullMax, weapons: [{ id, lvl }], shield: { id, lvl } | power, engine: { id, lvl } | power, aux, reactor, missiles }
function makeShip(side, spec) {
  const sh = typeof spec.shield === 'object' ? spec.shield : { id: 'barrier', lvl: 1, cap: spec.shield };
  const en = typeof spec.engine === 'object' ? spec.engine : { id: 'thrusters', lvl: 1, cap: spec.engine };
  const shCap = sh.cap ?? capOf(sh), enCap = en.cap ?? capOf(en);
  const weps = (spec.weapons ?? []).filter((w) => w && w.id).map((w) => ({ id: w.id, lvl: w.lvl ?? 1, cost: TUNE[w.id].cost, cd: L(TUNE[w.id].cd, w.lvl ?? 1), charge: 0, on: true, pow: false, tg: null }));
  const wCap = weps.reduce((n, w) => n + w.cost, 0);
  const room = (cap) => ({ cap, dmg: 0, ion: 0, rep: 0 });
  const s = {
    side, hull: spec.hull ?? HULL, hullMax: spec.hullMax ?? spec.hull ?? HULL,
    sh: { id: sh.id, lvl: sh.lvl ?? 1 }, en: { id: en.id, lvl: en.lvl ?? 1 },
    rooms: { shield: room(shCap), weapons: room(wCap), engine: room(enCap), reactor: room(spec.reactor ?? shCap + wCap + enCap) },
    want: { shield: shCap, engine: enCap }, weps,
    aux: (spec.aux ?? []).filter((a) => a && a.id).map((a) => ({ id: a.id, lvl: a.lvl ?? 1, cd: a.id === 'drone' ? 3 : 0, tg: null })),
    pow: { shield: 0, weapons: 0, engine: 0 }, layers: 0, layerT: 0,
    ammo: spec.missiles ?? 0, jump: 0, boost: 0, boostCd: 0, cloak: 0, hold: 0,
  };
  // the reactor may be smaller than all the rooms together: then the engine keeps one cell (or the jump drive would
  // never charge), the weapons in their order take what they need, the shield the rest; what does not fit is off
  let left = s.rooms.reactor.cap;
  const first = Math.min(enCap, left, 1);
  left -= first;
  for (const w of s.weps) { w.on = w.cost <= left; if (w.on) left -= w.cost; }
  s.want.shield = Math.min(shCap, left); left -= s.want.shield;
  s.want.engine = first + Math.min(enCap - first, left);
  return s;
}

export class Fight {
  constructor(spec) {
    if (!spec) return;   // (clone() fills it in)
    const { seed = 1, type = 'patrol', depth = 0, ship = {}, carries = null } = spec;
    this.seed = seed >>> 0; this.rs = this.seed;
    this.type = type; this.depth = depth; this.sector = Math.floor(depth / 4); this.carries = carries;
    this.t = 0; this.nextId = 1;
    this.over = false; this.won = false; this.fled = false; this.ending = 0; this.endT = 0;
    this.events = []; this.shots = []; this.enc = {}; this.nebula = false;
    this.ships = [makeShip(0, { ...START, ...ship }), null];
    ENCOUNTERS[type].init(this);   // (it puts the enemy's ship in: this.setFoe)
    for (const s of this.ships) { powerUp(this, s); s.layers = this.layerCap(s); }
  }
  get me() { return this.ships[0]; }
  get foe() { return this.ships[1]; }
  setFoe(kind, opts) {
    const F = foeSpec(kind, this.sector, opts);
    this.foeKind = kind; this.loot = { scrap: F.scrap, ammo: F.ammo };
    this.ships[1] = Object.assign(makeShip(1, F), { kind, volley: F.volley, phases: F.phases.map((p) => ({ ...p, done: false })), lvl: F.lvl, elite: !!opts?.elite });
  }
  clone() {
    const c = new Fight(), ev = this.events;
    this.events = [];
    Object.assign(c, structuredClone({ ...this }));
    this.events = ev;
    return c;
  }
  result() {
    const me = this.me, rep = me.aux.find((q) => q.id === 'repair');
    const hull = Math.min(me.hullMax, Math.max(0, me.hull) + (this.won && rep && me.hull > 0 ? L(TUNE.repair.hull, rep.lvl) : 0));
    return { won: this.won, fled: this.fled, hull, scrap: this.won ? this.scrapWon : 0, missiles: me.ammo + (this.won && !this.fled ? this.loot.ammo : 0), time: this.t, kills: this.won && !this.fled ? 1 : 0 };
  }
  get scrapWon() {
    if (!this.won) return 0;
    return this.fled ? Math.round(this.loot.scrap * 0.5) : this.loot.scrap;   // (a chase escaped: half)
  }
  progress() { const f = this.foe; return f ? Math.min(1, Math.max(0, 1 - f.hull / f.hullMax)) : 0; }
  live() { return !this.over && !this.ending; }

  // ---------- the player ----------
  // the power wanted in the shield or the engine; refused if the reactor has no free cell for it
  setPower(room, n) {
    const s = this.me;
    if (!this.live() || !(room in s.want)) return false;
    n = Math.max(0, Math.min(s.rooms[room].cap, n));
    if (n > s.want[room] && wantSum(s) - s.want[room] + n > s.rooms.reactor.cap) return false;
    if (n === s.want[room]) return false;
    s.want[room] = n;
    powerUp(this, s);
    return true;
  }
  power(room, d) { return this.setPower(room, this.me.want[room] + d); }
  // a weapon on or off (off: it gives its power back and slowly loses its charge)
  toggle(i) {
    const s = this.me, w = s.weps[i];
    if (!this.live() || !w) return false;
    if (!w.on && wantSum(s) + w.cost > s.rooms.reactor.cap) return false;
    w.on = !w.on;
    powerUp(this, s);
    return true;
  }
  // a weapon aimed at a room of the enemy (null: held — it keeps its charge)
  aim(i, room) {
    const w = this.me.weps[i];
    if (!this.live() || !w || (room !== null && !ROOMS.includes(room))) return false;
    w.tg = room;
    return true;
  }
  // the hack is aimed like a weapon
  aimHack(room) {
    const a = this.me.aux.find((q) => q.id === 'hack');
    if (!this.live() || !a || (room !== null && !ROOMS.includes(room))) return false;
    a.tg = room;
    return true;
  }
  // a module's button: the afterburner, the cloak
  press(id) {
    const s = this.me;
    if (!this.live()) return false;
    if (id === 'afterburner' && s.en.id === 'afterburner') {
      if (s.boostCd > 0 || s.rooms.engine.ion > 0 || s.pow.engine <= 0) return false;
      const T = TUNE.afterburner;
      s.boost = T.t; s.boostCd = L(T.cd, s.en.lvl);
      this.ev('boost', 0);
      return true;
    }
    const a = s.aux.find((q) => q.id === id && MODULES[id].button);
    if (!a || a.cd > 0) return false;
    if (id === 'cloak') { s.cloak = L(TUNE.cloak.t, a.lvl); a.cd = L(TUNE.cloak.cd, a.lvl); this.ev('cloak', 0); return true; }
    return false;
  }
  canJump() { return this.live() && this.type !== 'boss' && this.me.jump >= 1; }
  jump() {
    if (!this.canJump()) return false;
    this.fled = true; this.won = this.type === 'chase';   // (a chase is won by getting away; elsewhere it is a retreat)
    this.ending = 1; this.endT = 1.2; this.shots.length = 0;
    this.ev('jump', 0);
    return true;
  }
  // what a ship's shield can hold now (a nebula lets one layer at most)
  layerCap(s) {
    let n = s.pow.shield + (s.sh.id === 'bastion' && s.pow.shield > 0 ? TUNE.bastion.extra : 0);
    if (this.nebula) n = Math.min(1, n);
    return n;
  }
  dodge(s) {
    if (s.rooms.engine.ion > 0) return 0;
    const per = s.side === 0 ? TUNE[s.en.id].dodge : TUNE.thrusters.dodge;
    return Math.min(DODGE_MAX, s.pow.engine * per + (s.boost > 0 ? TUNE.afterburner.boost : 0));
  }

  // ---------- what the encounters use ----------
  rand() { const [st, v] = rngStep(this.rs); this.rs = st; return v; }
  int(n) { return Math.floor(this.rand() * n); }
  ev(type, side, more) { const e = { type, side }; if (more) Object.assign(e, more); this.events.push(e); }
  // a shot from a ship (or from nowhere: a rock) at a room of the other
  shoot(from, to, k, room, { dmg = 1, delay = 0, wi = -1, power = 0 } = {}) {
    const born = this.t + delay;
    this.shots.push({ id: this.nextId++, k, from, to, room, dmg, power, wi, born, at: born + FLY[k] });
  }
  // a weapon is added to a ship in the fight (the boss's phases): it gets the power it needs
  addWeapon(s, id) {
    const lvl = s.lvl ?? 1;
    s.weps.push({ id, lvl, cost: TUNE[id].cost, cd: L(TUNE[id].cd, lvl), charge: 0, on: true, pow: false, tg: null });
    s.rooms.weapons.cap += TUNE[id].cost; s.rooms.reactor.cap += TUNE[id].cost;
    if (id === 'missile') s.ammo += 4;
  }

  // ---------- a step ----------
  step() {
    this.events.length = 0;
    if (this.over) return;
    this.t += STEP;
    if (this.ending) {
      this.endT -= STEP;
      if (this.endT <= 0) this.over = true;
      return;
    }
    const E = ENCOUNTERS[this.type];
    for (const s of this.ships) {
      tickRooms(this, s);
      powerUp(this, s);
      tickShield(this, s);
      if (s.side === 1) think(this, s);
      tickWeapons(this, s);
      tickAux(this, s);
    }
    E.update(this, STEP);
    this.landShots();
    if (!this.ending && this.me.hull <= 0) this.finish(false);   // (both at once: the ship is lost all the same)
    else if (!this.ending && this.foe.hull <= 0) this.finish(true);
  }
  finish(won) {
    this.ending = 1; this.endT = won ? 1.4 : 1.6; this.won = won; this.shots.length = 0;
    if (won) { this.foe.hull = 0; this.ev('kill', 1, { scrap: this.scrapWon }); this.ev('win', 0); }
    else { this.me.hull = 0; this.ev('kill', 0); this.ev('lose', 0); }
  }
  landShots() {
    let n = 0;
    for (const q of this.shots) {
      if (this.t >= q.at) { if (!this.ending) land(this, q); }
      else this.shots[n++] = q;
    }
    this.shots.length = n;
  }
}

// the power all the wishes of a ship take together
export const wantSum = (s) => s.want.shield + s.want.engine + s.weps.reduce((n, w) => n + (w.on ? w.cost : 0), 0);
// The power each room gets now: the reactor's cells that are whole (an ionized reactor gives two less) go to the
// shield first, then the weapons in their order, then the engine; no room takes more than its whole cells.
function powerUp(f, s) {
  const R = s.rooms;
  let avail = Math.max(0, R.reactor.cap - R.reactor.dmg - (R.reactor.ion > 0 ? 2 : 0));
  const sh = Math.min(s.want.shield, R.shield.cap - R.shield.dmg, avail);
  avail -= sh;
  const wCap = Math.min(R.weapons.cap - R.weapons.dmg, avail);
  let used = 0;
  for (const w of s.weps) { w.pow = w.on && used + w.cost <= wCap; if (w.pow) used += w.cost; }
  avail -= used;
  s.pow.shield = sh; s.pow.weapons = used; s.pow.engine = Math.min(s.want.engine, R.engine.cap - R.engine.dmg, avail);
}
// broken cells mend one by one; an ionized room waits; the buttons' timers run
function tickRooms(f, s) {
  const rep = s.aux.find((a) => a.id === 'repair'), every = rep ? L(TUNE.repair.every, rep.lvl) : REPAIR;
  for (const k of ROOMS) {
    const R = s.rooms[k];
    if (R.ion > 0) { R.ion = Math.max(0, R.ion - STEP); if (R.ion === 0) f.ev('union', s.side, { room: k }); continue; }
    if (R.dmg <= 0) continue;
    R.rep += STEP;
    if (R.rep >= every) { R.rep = 0; R.dmg--; f.ev('mend', s.side, { room: k }); }
  }
  if (s.boost > 0) s.boost = Math.max(0, s.boost - STEP);
  if (s.boostCd > 0) s.boostCd = Math.max(0, s.boostCd - STEP);
  if (s.cloak > 0) { s.cloak = Math.max(0, s.cloak - STEP); if (s.cloak === 0) f.ev('uncloak', s.side); }
  // the jump drive: only the player's, it charges with the engine's power
  if (s.side === 0 && s.jump < 1 && s.rooms.engine.ion <= 0 && f.type !== 'boss') {
    const k = s.en.id === 'warpcore' ? TUNE.warpcore.jump : 1;
    s.jump = Math.min(1, s.jump + (STEP * s.pow.engine * k) / JUMP_T);
    if (s.jump >= 1) f.ev('ready', 0, { k: 'jump' });
  }
}
function tickShield(f, s) {
  const cap = f.layerCap(s);
  if (s.layers > cap) { s.layers = cap; s.layerT = 0; return; }
  if (s.layers >= cap || s.rooms.shield.ion > 0) return;
  s.layerT += STEP;
  if (s.layerT >= L(TUNE[s.sh.id].recharge, s.sh.lvl)) { s.layerT = 0; s.layers++; f.ev('layer', s.side); }
}
function tickWeapons(f, s) {
  const pace = s.side === 1 ? FOE_PACE[0] + FOE_PACE[1] * f.sector : 1, stopped = s.rooms.weapons.ion > 0;
  s.weps.forEach((w, i) => {
    if (!w.pow) { w.charge = Math.max(0, w.charge - 2 * STEP); return; }
    if (stopped) return;
    if (w.charge < w.cd) { w.charge = Math.min(w.cd, w.charge + STEP * pace); if (w.charge >= w.cd) f.ev('ready', s.side, { wi: i }); }
    if (w.charge >= w.cd && w.tg && (w.id !== 'missile' || s.ammo > 0)) fire(f, s, i, w);
  });
}
function fire(f, s, i, w) {
  const T = TUNE[w.id], to = 1 - s.side;
  w.charge = 0;
  if (w.id === 'missile') s.ammo--;
  if (w.id === 'beam') f.shoot(s.side, to, 'beam', w.tg, { power: L(T.power, w.lvl), wi: i });
  else {
    const n = L(T.shots, w.lvl);
    for (let k = 0; k < n; k++) {
      const room = w.id === 'flak' ? ROOMS[f.int(ROOMS.length)] : w.tg;
      f.shoot(s.side, to, w.id, room, { dmg: L(T.dmg ?? 0, w.lvl), delay: k * (T.gap ?? 0), wi: i });
    }
  }
  f.ev('fire', s.side, { k: w.id, wi: i, room: w.tg });
  if (s.side === 1) w.tg = null;   // (the enemy picks a room anew for every volley)
}
function tickAux(f, s) {
  for (const a of s.aux) {
    if (a.cd > 0) a.cd = Math.max(0, a.cd - STEP);
    if (a.id === 'drone' && a.cd <= 0) {
      a.cd = L(TUNE.drone.every, a.lvl);
      f.shoot(s.side, 1 - s.side, 'drone', ROOMS[f.int(ROOMS.length)], { dmg: TUNE.drone.dmg });
      f.ev('fire', s.side, { k: 'drone' });
    }
    if (a.id === 'hack' && a.cd <= 0 && a.tg) {
      const T = f.ships[1 - s.side];
      a.cd = L(TUNE.hack.cd, a.lvl);
      T.rooms[a.tg].ion = Math.max(T.rooms[a.tg].ion, L(TUNE.hack.t, a.lvl));
      if (a.tg === 'shield') { T.layers = 0; T.layerT = 0; }   // (a hacked shield drops and stays down)
      f.ev('hack', T.side, { room: a.tg });
    }
  }
}
// the enemy: every charged weapon picks a room; a ship that fires volleys waits for all its weapons (up to 3 s)
function think(f, s) {
  const ready = s.weps.filter((w) => w.pow && w.charge >= w.cd && !w.tg && (w.id !== 'missile' || s.ammo > 0));
  if (!ready.length) { s.hold = 0; return; }
  if (s.volley) {
    const all = s.weps.every((w) => !w.pow || w.charge >= w.cd || (w.id === 'missile' && s.ammo <= 0));
    s.hold += STEP;
    if (!all && s.hold < 3) return;
  }
  s.hold = 0;
  for (const w of ready) {
    let r = f.rand() * 10, room = 'shield';
    for (const k of ROOMS) { r -= AIM[k]; if (r < 0) { room = k; break; } }
    w.tg = room;
  }
}
// a shot arrives
function land(f, q) {
  const T = f.ships[q.to], S = q.from >= 0 ? f.ships[q.from] : null;
  if (!T || T.hull <= 0) return;
  const miss = () => f.ev('miss', T.side, { room: q.room, k: q.k });
  if (T.cloak > 0) { miss(); return; }
  if (q.k !== 'beam') {
    // the defense drone shoots down a shot: a missile first (an ordinary shot only if no missile is about to come)
    const d = T.aux.find((a) => a.id === 'defense' && a.cd <= 0);
    if (d && (q.k === 'missile' || !f.shots.some((o) => o.to === T.side && o.k === 'missile' && o.at - f.t < 1.2))) {
      d.cd = L(TUNE.defense.every, d.lvl);
      f.ev('down', T.side, { room: q.room, k: q.k });
      return;
    }
    if (f.rand() < f.dodge(T)) { miss(); return; }
  }
  if (q.k === 'missile') { hit(f, T, q.room, q.dmg, q.k); return; }
  if (q.k === 'beam') {
    const d = Math.max(0, q.power - T.layers);
    if (T.layers > 0) f.ev('block', T.side, { room: q.room, k: q.k });
    if (d > 0) hit(f, T, q.room, d, q.k);
    return;
  }
  if (T.layers > 0) {   // a layer stops it
    T.layers--; T.layerT = 0;
    f.ev('block', T.side, { room: q.room, k: q.k });
    if (q.k === 'ion') T.rooms.shield.ion = Math.max(T.rooms.shield.ion, L(TUNE.ion.ion, levelOf(S, 'ion')));
    if (T.sh.id === 'mirror' && S && q.k !== 'reflect' && q.k !== 'rock') f.shoot(T.side, S.side, 'reflect', 'weapons', { dmg: TUNE.mirror.back });
    return;
  }
  if (q.k === 'ion') {
    T.rooms[q.room].ion = Math.max(T.rooms[q.room].ion, L(TUNE.ion.ion, levelOf(S, 'ion')));
    f.ev('ion', T.side, { room: q.room });
    return;
  }
  hit(f, T, q.room, q.dmg, q.k);
}
const levelOf = (s, id) => (s ? s.weps.find((w) => w.id === id)?.lvl ?? 1 : 1);
function hit(f, T, room, d, k) {
  if (d <= 0 || T.hull <= 0) return;
  const R = T.rooms[room];
  T.hull = Math.max(0, T.hull - d);
  R.dmg = Math.min(R.cap, R.dmg + d);
  f.ev('hit', T.side, { room, d, k, left: T.hull });
}
export { FOES };
