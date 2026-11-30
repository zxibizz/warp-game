// A fight, with no drawing and no browser: «Ricochet». The ship is the shell. The player pulls in the strip under the
// field and lets go: the ship dashes the other way — as far as it was pulled — bounces off the edges of the field,
// the rocks and the enemies that survive the ram, and rams everything on its way. In a dash nothing hurts it; after
// one it drifts and slows down, and that is when the enemies' few, slow, announced threats find it. Dashes are
// charges that come back one by one.
//
// The aim line (preview) is the same tracer the dash uses, run on the fight as it is: the walls, the rocks, the
// enemies where they stand — an enemy the ram would kill is passed through, one it would not is bounced off (the
// line counts the rams of its own way, so a second ram of the same enemy is foreseen). On still things the line and
// the dash are the same to the last bit; what the line does not foresee is what moves meanwhile and the damage of
// blasts and lightning on the way.
//
// Fixed steps of STEP seconds from a seed (base.js); the whole state is plain data (clone() is a structured copy).
import { STEP, FIELD, rngStep, clamp, len, unit, turn, RING, sq } from './base.js';
import { TUNE, L } from './modules.js';
import { FOES, BEHAVIOUR, makeFoe, shieldCovers, gapOpen, beamTouches, SHOT } from './enemies.js';
import { ENCOUNTERS, spawnWave } from './encounters.js';

export const HULL = 8;            // hull of a new ship
export const SHIP_R = 0.35;
export const DASH = { speed: 15, min: 4, max: 13, dmg: 2, drift: 3, drag: 3.5, pull: 0.16 };
export const INV_HIT = 1;         // untouchable after a hit, seconds
export const HURT = { shot: 1, beam: 2, mine: 2, ram: 1 };
export const BOOM = { r: 1.2, dmg: 2 };
export const START = { hull: HULL, weapons: [{ id: 'blast', lvl: 1 }], engine: { id: 'thrusters', lvl: 1 }, shield: { id: 'barrier', lvl: 1 }, aux: [] };
export const START_AT = [FIELD.W / 2, 11.5];
const BASE_CHARGES = 2, BASE_RECHARGE = 2.2, PATH_KEEP = 40;

// The mods of a ship spec as { id: level }
function modsOf(spec) {
  const m = {};
  for (const q of [...(spec.weapons ?? []), spec.engine, spec.shield, ...(spec.aux ?? [])]) if (q && q.id) m[q.id] = Math.max(m[q.id] ?? 0, q.lvl ?? 1);
  return m;
}

// ---------- the dash: one tracer for the aim line and for the dash itself ----------
// d: { x, y, dx, dy, left, speed, dmg, pierce, bounces, skip, passed: [ids], done }
// world: { foes: [{ id, x, y, r, hp, kind, fx, fy }], rocks: [{ x, y, r }] }
// hooks (optional, the fight's): wall(d), rock(d, rock), foe(d, e, nx, ny, out) — out ∈ 'pass' | 'bounce' | 'block'
const EPS = 1e-9;
// the enemy rammed at a contact from (nx, ny): what happens to the dash (d.dealt: the rams a traced way has dealt
// so far — the fight's own dash takes the damage for real)
export function contact(d, e, nx, ny) {
  if (shieldCovers(e, nx, ny) || (e.kind === 'flagship' && !gapOpen(e, nx, ny))) return 'block';
  if (d.pierce || e.hp - (d.dealt?.[e.id] ?? 0) - d.dmg <= 0) return 'pass';
  return 'bounce';
}
function reflect(d, nx, ny) { const k = 2 * (d.dx * nx + d.dy * ny); d.dx -= k * nx; d.dy -= k * ny; const [ux, uy] = unit(d.dx, d.dy); d.dx = ux; d.dy = uy; }
// the first t ≥ 0 at which the moving point meets a circle (c, R), or Infinity (moving away from it: never)
function hitCircle(d, cx, cy, R) {
  const px = d.x - cx, py = d.y - cy, b = px * d.dx + py * d.dy;
  if (b >= 0) return Infinity;
  const c = px * px + py * py - R * R, disc = b * b - c;
  if (disc < 0) return Infinity;
  const t = -b - Math.sqrt(disc);
  return t < 0 ? 0 : t;
}
// a spring gives a bounce back some of the dash, up to its cap in all
function refund(d, mods) {
  if (!mods.spring) return;
  const g = Math.min(L(TUNE.spring.refund, mods.spring), L(TUNE.spring.cap, mods.spring) - (d.refunded ?? 0));
  if (g > 0) { d.left += g; d.refunded = (d.refunded ?? 0) + g; }
}
// move the dash `dist` on along its way, bouncing; returns the points where it bounced or rammed
function sweep(d, world, dist, mods, hooks, pts) {
  let rem = dist;
  for (let guard = 0; rem > EPS && guard < 12; guard++) {
    let t = rem, what = null, obj = null;
    const r = SHIP_R;
    if (d.dx > EPS) { const q = (FIELD.W - r - d.x) / d.dx; if (q < t) { t = q < 0 ? 0 : q; what = 'wx'; } }
    if (d.dx < -EPS) { const q = (r - d.x) / d.dx; if (q < t) { t = q < 0 ? 0 : q; what = 'wx'; } }
    if (d.dy > EPS) { const q = (FIELD.H - r - d.y) / d.dy; if (q < t) { t = q < 0 ? 0 : q; what = 'wy'; } }
    if (d.dy < -EPS) { const q = (r - d.y) / d.dy; if (q < t) { t = q < 0 ? 0 : q; what = 'wy'; } }
    for (const k of world.rocks) { const q = hitCircle(d, k.x, k.y, k.r + r); if (q < t) { t = q; what = 'rock'; obj = k; } }
    for (const e of world.foes) {
      if (e.hp <= 0 || e.id === d.skip || d.passed.includes(e.id)) continue;
      const q = hitCircle(d, e.x, e.y, e.r + r);
      if (q < t) { t = q; what = 'foe'; obj = e; }
    }
    d.x += d.dx * t; d.y += d.dy * t; d.left -= t; rem -= t;
    if (!what) break;
    if (what === 'wx' || what === 'wy') {
      if (what === 'wx') d.dx = -d.dx; else d.dy = -d.dy;
      d.skip = null; d.bounces++;
      refund(d, mods);
      pts?.push([d.x, d.y, 'wall']);
      hooks?.wall(d);
    } else if (what === 'rock') {
      const [nx, ny] = unit(d.x - obj.x, d.y - obj.y);
      reflect(d, nx, ny); d.skip = null; d.bounces++;
      refund(d, mods);
      pts?.push([d.x, d.y, 'rock']);
      hooks?.rock(d, obj);
    } else {
      const [nx, ny] = unit(d.x - obj.x, d.y - obj.y), out = contact(d, obj, nx, ny);
      if (d.dealt && out !== 'block') d.dealt[obj.id] = (d.dealt[obj.id] ?? 0) + d.dmg;
      if (out === 'pass') d.passed.push(obj.id);
      else { reflect(d, nx, ny); d.skip = obj.id; d.bounces++; refund(d, mods); }
      pts?.push([d.x, d.y, out === 'pass' ? 'hit' : out]);
      hooks?.foe(d, obj, nx, ny, out);
    }
    if (d.left <= EPS) { d.left = 0; break; }
    if (rem > d.left) rem = d.left;
  }
}
// one step of a dash (the same for the aim line and the fight): the homing turn, then the move
function dashStep(d, world, mods, hooks, pts) {
  if (mods.homing) {
    const H = TUNE.homing;
    let best = null, bd = H.range * H.range;
    for (const e of world.foes) {
      if (e.hp <= 0 || d.passed.includes(e.id)) continue;
      const ex = e.x - d.x, ey = e.y - d.y, dd = ex * ex + ey * ey;
      if (dd >= bd) continue;
      const l = Math.sqrt(dd);
      if (l < EPS || (ex * d.dx + ey * d.dy) / l < H.cone) continue;
      best = e; bd = dd;
    }
    if (best) { const [tx, ty] = unit(best.x - d.x, best.y - d.y), [nx, ny] = turn(d.dx, d.dy, tx, ty, L(H.k, mods.homing)); d.dx = nx; d.dy = ny; }
  }
  sweep(d, world, Math.min(d.speed * STEP, d.left), mods, hooks, pts);
}
// a new dash from (x, y) pulled by (px, py) (the finger's way in the strip, any units) with strength pull ∈ [0, 1]
function newDash(x, y, px, py, pull, mods) {
  const [dx, dy] = unit(-px, -py), k = clamp((pull - DASH.pull) / (1 - DASH.pull), 0, 1);
  return {
    x, y, dx, dy, left: DASH.min + (DASH.max - DASH.min) * k, total: 0, speed: DASH.speed * (mods.comet ? TUNE.comet.speed : 1),
    dmg: DASH.dmg + (mods.spikes ? L(TUNE.spikes.dmg, mods.spikes) : 0), pierce: !!mods.spikes, bounces: 0, skip: null, passed: [], dropped: 0,
  };
}

export class Fight {
  constructor(spec) {
    if (!spec) return;   // (clone() fills it in)
    const { seed = 1, type = 'patrol', depth = 0, ship = {}, carries = null } = spec;
    this.seed = seed >>> 0; this.rs = this.seed;
    this.type = type; this.depth = depth; this.sector = Math.floor(depth / 4); this.carries = carries;
    this.pace = 1.1 + 0.2 * this.sector;
    this.t = 0; this.nextId = 1; this.over = false; this.won = false; this.ending = 0; this.endT = 0;
    this.events = []; this.foes = []; this.shots = []; this.mines = []; this.rocks = []; this.wells = []; this.trail = []; this.beams = 0;
    this.scrap = 0; this.kills = 0; this.wave = 0; this.waves = [];
    const sp = { ...START, ...ship }, mods = modsOf(sp);
    const engine = mods.thrusters ? TUNE.thrusters : null;
    this.ship = {
      x: START_AT[0], y: START_AT[1], vx: 0, vy: 0, r: SHIP_R, hull: sp.hull ?? HULL, hullMax: sp.hullMax ?? sp.hull ?? HULL, mods,
      charges: 0, max: engine ? L(engine.charges, mods.thrusters) : BASE_CHARGES, recharge: engine ? L(engine.recharge, mods.thrusters) : BASE_RECHARGE, chargeT: 0,
      inv: 0, dash: null, after: 0, layers: mods.barrier ? L(TUNE.barrier.layers, mods.barrier) : 0, layerT: 0, path: [], hitCd: {},
    };
    this.ship.charges = this.ship.max;
    ENCOUNTERS[type].init(this);
    this.nextWave();
  }
  get me() { return this.ship; }
  rand() { const [s, v] = rngStep(this.rs); this.rs = s; return v; }
  int(n) { return Math.floor(this.rand() * n); }
  ev(type, more) { const e = { type }; if (more) Object.assign(e, more); this.events.push(e); }
  addFoe(kind, x, y, opts) { const e = makeFoe(this.nextId++, kind, x, y, this.sector, opts); this.foes.push(e); return e; }
  nextWave() {
    if (this.wave >= this.waves.length) return false;
    spawnWave(this, this.waves[this.wave++]);
    this.ev('wave', { n: this.wave, of: this.waves.length });
    return true;
  }
  clone() {
    const c = new Fight(), ev = this.events;
    this.events = [];
    Object.assign(c, structuredClone({ ...this }));
    this.events = ev;
    return c;
  }
  result() {
    const s = this.ship, rep = s.mods.repair;
    const hull = Math.min(s.hullMax, Math.max(0, s.hull) + (this.won && rep && s.hull > 0 ? L(TUNE.repair.hull, rep) : 0));
    return { won: this.won, hull, scrap: this.won ? this.scrap : 0, time: this.t, kills: this.kills };
  }
  progress() { const n = this.waves.length; return n ? Math.min(1, (this.wave - 1 + (this.foes.length ? 0 : 1)) / n) : 0; }
  live() { return !this.over && !this.ending; }
  canDash() { return this.live() && this.ship.charges >= 1; }

  // ---------- the player ----------
  // let go: a dash opposite to the pull (px, py), as far as pull ∈ [0, 1] says; refused without a charge or too
  // short a pull
  launch(px, py, pull) {
    const s = this.ship;
    if (!this.canDash() || pull < DASH.pull || len(px, py) < EPS) return false;
    s.charges--;
    if (s.dash) endDash(this, s);   // (a dash let go in the middle of another: the first one ends as any dash does)
    s.dash = newDash(s.x, s.y, px, py, pull, s.mods);
    s.vx = s.vy = 0;
    this.ev('dash', { x: s.x, y: s.y });
    return true;
  }
  // the aim line for a pull: the points of the way (bounces, rams) up to the bounces the ship can see, and the ids
  // of the enemies it would ram
  preview(px, py, pull) {
    const s = this.ship;
    if (pull < DASH.pull || len(px, py) < EPS) return null;
    const d = newDash(s.x, s.y, px, py, pull, s.mods), see = 1 + (s.mods.scope ? L(TUNE.scope.extra, s.mods.scope) : 0);
    d.dealt = {};
    const world = { foes: this.foes, rocks: this.rocks }, pts = [[d.x, d.y, 'start']], hits = [];
    const hooks = { wall() {}, rock() {}, foe(dd, e, nx, ny, out) { if (out !== 'block') hits.push(e.id); } };
    let stub = -1;
    for (let guard = 0; d.left > EPS && guard < 2000; guard++) {
      dashStep(d, world, s.mods, hooks, pts);
      if (stub < 0 && d.bounces >= see) stub = 1.2;
      else if (stub >= 0) { stub -= d.speed * STEP; if (stub <= 0) break; }
      if (s.mods.homing) pts.push([d.x, d.y, 'way']);
    }
    pts.push([d.x, d.y, d.left > EPS ? 'more' : 'end']);
    return { pts, hits, bounces: Math.min(d.bounces, see) };
  }
  // the whole way of a dash on still things (for the checks: the line and the dash must agree)
  trace(px, py, pull) {
    const s = this.ship, d = newDash(s.x, s.y, px, py, pull, s.mods), pts = [[d.x, d.y, 'start']];
    d.dealt = {};
    for (let guard = 0; d.left > EPS && guard < 4000; guard++) dashStep(d, { foes: this.foes, rocks: this.rocks }, s.mods, null, pts);
    pts.push([d.x, d.y, 'end']);
    return pts;
  }

  // ---------- a step ----------
  step() {
    this.events.length = 0;
    const dt = STEP;
    this.t += dt;
    if (this.ending) {
      this.endT -= dt;
      for (const q of this.shots) { q.x += q.vx * dt; q.y += q.vy * dt; }
      if (this.endT <= 0) this.over = true;
      return;
    }
    const s = this.ship;
    // charges and the shield come back
    if (s.charges < s.max) { s.chargeT += dt; if (s.chargeT >= s.recharge) { s.chargeT = 0; s.charges++; this.ev('charge', { n: s.charges }); } }
    if (s.mods.barrier && s.layers < L(TUNE.barrier.layers, s.mods.barrier)) { s.layerT += dt; if (s.layerT >= L(TUNE.barrier.recharge, s.mods.barrier)) { s.layerT = 0; s.layers++; this.ev('layer'); } }
    if (s.inv > 0) s.inv = Math.max(0, s.inv - dt);
    if (s.after > 0) s.after = Math.max(0, s.after - dt);
    moveShip(this, s, dt);
    s.path.push([s.x, s.y]);
    if (s.path.length > PATH_KEEP) s.path.shift();
    // the enemies
    for (const e of this.foes) {
      if (e.hp <= 0) continue;
      e.t += dt;
      if (e.hitCd > 0 && e.kind !== 'flagship') e.hitCd -= dt;
      if (e.warm > 0) { e.warm -= dt; continue; }
      if (!e.still) BEHAVIOUR[e.kind](this, e, dt);
      e.x = clamp(e.x, e.r, FIELD.W - e.r); e.y = clamp(e.y, e.r, FIELD.H - e.r);
    }
    pullWells(this, dt);
    beams(this);
    moveShots(this, dt);
    touchMines(this);
    droneHits(this);
    burnTrail(this, dt);
    bodyContact(this);
    this.foes = this.foes.filter((e) => e.hp > 0);
    if (!this.ending && s.hull <= 0) this.finish(false);
    else if (!this.ending && !this.foes.length && !this.nextWave()) this.finish(true);
  }
  finish(won) {
    this.ending = 1; this.endT = won ? 1.3 : 1.6; this.won = won;
    this.shots = this.shots.filter((q) => q.mine);
    if (won) { for (const e of this.foes) e.hp = 0; this.foes.length = 0; this.ev('win', { scrap: this.scrap }); }
    else { this.ship.hull = 0; this.ev('lose'); }
  }

  // ---------- damage ----------
  // the ship is hit: nothing in a dash or while untouchable; a barrier's layer takes it first
  hurt(dmg, x, y, k) {
    const s = this.ship;
    if (s.dash || s.inv > 0 || this.ending) return false;
    if (s.layers > 0) { s.layers--; s.layerT = 0; s.inv = 0.5; this.ev('absorb', { x, y, k }); return true; }
    s.hull -= dmg;
    s.inv = s.mods.phase ? L(TUNE.phase.inv, s.mods.phase) : INV_HIT;
    if (s.mods.phase && s.charges < s.max) { s.charges++; s.chargeT = 0; }
    this.ev('hurt', { x, y, d: dmg, k, left: s.hull });
    return true;
  }
  // an enemy is hit; src: 'ram' | 'arc' | 'boom' | 'shot' | 'drone' | 'burn'
  hurtFoe(e, dmg, src) {
    if (e.hp <= 0) return false;
    e.hp -= dmg;
    this.ev('hit', { id: e.id, x: e.x, y: e.y, d: dmg, src });
    if (e.hp <= 0) {
      e.hp = 0; this.scrap += e.scrap; this.kills++;
      this.ev('kill', { id: e.id, x: e.x, y: e.y, kind: e.kind, r: e.r, scrap: e.scrap });
      const s = this.ship;
      if (s.mods.capacitor && s.charges < s.max) {
        s.chargeT += L(TUNE.capacitor.refund, s.mods.capacitor) * s.recharge;
        if (s.chargeT >= s.recharge) { s.chargeT -= s.recharge; s.charges++; this.ev('charge', { n: s.charges }); }
      }
    }
    return true;
  }
  boom(x, y, r, dmg, src = 'boom') {
    this.ev('boom', { x, y, r });
    for (const e of this.foes) { if (e.hp <= 0) continue; const dx = e.x - x, dy = e.y - y, R = r + e.r; if (dx * dx + dy * dy <= R * R) this.hurtFoe(e, dmg, src); }
  }
}

// the ship: a dash (with what its modules do on the way), or a drift that slows down
function moveShip(f, s, dt) {
  const d = s.dash;
  if (d) {
    const m = s.mods, before = d.left;
    const hooks = {
      wall: (dd) => onBounce(f, s, dd, dd.x, dd.y),
      rock: (dd, rock) => {
        onBounce(f, s, dd, dd.x, dd.y);
        if (rock.ore > 0) { rock.ore--; f.scrap += 2; f.ev('ore', { x: rock.x, y: rock.y }); }
      },
      foe: (dd, e, nx, ny, out) => {
        if (out === 'block') { f.ev('block', { x: dd.x - nx * s.r, y: dd.y - ny * s.r, id: e.id }); onBounce(f, s, dd, dd.x, dd.y, true); return; }
        f.hurtFoe(e, dd.dmg, 'ram');
        if (m.arc) arc(f, e);
        if (out === 'bounce') onBounce(f, s, dd, dd.x, dd.y, true);
      },
    };
    dashStep(d, { foes: f.foes, rocks: f.rocks }, m, hooks, null);
    d.total += before - d.left;
    s.x = d.x; s.y = d.y;
    if (m.comet) f.trail.push({ x: s.x, y: s.y, t: L(TUNE.comet.t, m.comet) });
    if (m.mines) dropMines(f, s, d);
    if (d.left <= EPS) endDash(f, s);
    return;
  }
  s.x += s.vx * dt; s.y += s.vy * dt;
  const k = Math.max(0, 1 - DASH.drag * dt);
  s.vx *= k; s.vy *= k;
  if (s.x < s.r) { s.x = s.r; s.vx = -s.vx; } else if (s.x > FIELD.W - s.r) { s.x = FIELD.W - s.r; s.vx = -s.vx; }
  if (s.y < s.r) { s.y = s.r; s.vy = -s.vy; } else if (s.y > FIELD.H - s.r) { s.y = FIELD.H - s.r; s.vy = -s.vy; }
  for (const rk of f.rocks) {
    const dx = s.x - rk.x, dy = s.y - rk.y, R = rk.r + s.r, dd = dx * dx + dy * dy;
    if (dd >= R * R) continue;
    const [nx, ny] = unit(dx, dy);
    s.x = rk.x + nx * R; s.y = rk.y + ny * R;
    const vn = s.vx * nx + s.vy * ny;
    if (vn < 0) { s.vx -= 2 * vn * nx; s.vy -= 2 * vn * ny; }
  }
}
function endDash(f, s) {
  const d = s.dash;
  s.dash = null;
  s.grace = { ids: d.passed, t: 0.4 };   // (an enemy gone through and still overlapped is left, not a bump)
  s.vx = d.dx * DASH.drift; s.vy = d.dy * DASH.drift;
  if (s.mods.reflector) s.after = L(TUNE.reflector.after, s.mods.reflector);
  if (s.mods.shrapnel) {
    const T = TUNE.shrapnel, n = L(T.n, s.mods.shrapnel);
    for (const [ux, uy] of RING[n]) f.shots.push({ x: s.x, y: s.y, vx: ux * T.speed, vy: uy * T.speed, r: 0.12, dmg: T.dmg, mine: true, life: T.life });
    f.ev('shards', { x: s.x, y: s.y });
  }
  f.ev('stop', { x: s.x, y: s.y });
}
function onBounce(f, s, d, x, y, quiet = false) {
  const m = s.mods;
  if (!quiet) f.ev('bounce', { x, y });
  if (m.blast && !quiet) f.boom(x, y, L(TUNE.blast.r, m.blast), L(TUNE.blast.dmg, m.blast), 'blast');
  if (m.well && d.bounces % L(TUNE.well.every, m.well) === 0) { f.wells.push({ x, y, t: L(TUNE.well.t, m.well) }); if (f.wells.length > 4) f.wells.shift(); f.ev('well', { x, y }); }
}
// lightning from a rammed enemy to the nearest others
function arc(f, from) {
  const T = TUNE.arc, n = L(T.n, f.ship.mods.arc), pts = [[from.x, from.y]];
  const near = f.foes.filter((e) => e !== from && e.hp > 0 && sq(e.x - from.x) + sq(e.y - from.y) < T.range * T.range)
    .sort((a, b) => (sq(a.x - from.x) + sq(a.y - from.y)) - (sq(b.x - from.x) + sq(b.y - from.y)) || a.id - b.id).slice(0, n);
  for (const e of near) { pts.push([e.x, e.y]); f.hurtFoe(e, T.dmg, 'arc'); }
  if (near.length) f.ev('arc', { pts });
}
function dropMines(f, s, d) {
  const T = TUNE.mines, n = L(T.n, s.mods.mines), whole = d.total + d.left;
  while (d.dropped < n && d.total >= (whole * (d.dropped + 1)) / (n + 1)) {
    d.dropped++;
    if (f.mines.filter((q) => q.mine).length >= T.max) { const i = f.mines.findIndex((q) => q.mine); f.mines.splice(i, 1); }
    f.mines.push({ x: s.x, y: s.y, r: 0.25, mine: true, arm: 0.3 });
  }
}
function pullWells(f, dt) {
  const T = TUNE.well;
  for (const w of f.wells) {
    w.t -= dt;
    for (const e of f.foes) {
      if (e.hp <= 0 || e.kind === 'flagship' || e.kind === 'carrier') continue;
      const dx = w.x - e.x, dy = w.y - e.y, dd = dx * dx + dy * dy;
      if (dd > T.r * T.r || dd < 0.04) continue;
      const [ux, uy] = unit(dx, dy);
      e.x += ux * T.pull * dt; e.y += uy * T.pull * dt;
    }
    f.shots = f.shots.filter((q) => q.mine || sq(q.x - w.x) + sq(q.y - w.y) > 0.6 * 0.6);
  }
  f.wells = f.wells.filter((w) => w.t > 0);
}
function beams(f) {
  const s = f.ship;
  for (const e of f.foes) {
    if (!(e.burn > 0) || e.hitDone) continue;
    if (beamTouches(e, s.x, s.y, s.r) && f.hurt(HURT.beam, s.x, s.y, 'beam')) e.hitDone = true;
  }
}
function moveShots(f, dt) {
  const s = f.ship, reflect = s.mods.reflector && (s.dash || s.after > 0);
  for (const q of f.shots) {
    q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt;
    if (q.x < -0.5 || q.x > FIELD.W + 0.5 || q.y < -0.5 || q.y > FIELD.H + 0.5) q.life = 0;
    if (q.life <= 0) continue;
    if (q.mine) {
      for (const e of f.foes) { if (e.hp > 0 && sq(e.x - q.x) + sq(e.y - q.y) < sq(e.r + q.r)) { f.hurtFoe(e, q.dmg, 'shot'); q.life = 0; break; } }
      continue;
    }
    for (const rk of f.rocks) if (sq(rk.x - q.x) + sq(rk.y - q.y) < sq(rk.r + q.r)) { q.life = 0; f.ev('fizz', { x: q.x, y: q.y }); break; }
    if (q.life <= 0) continue;
    const R = s.r + q.r;
    if (sq(s.x - q.x) + sq(s.y - q.y) < R * R) {
      if (reflect) {
        let tg = null, bd = Infinity;
        for (const e of f.foes) { const dd = sq(e.x - q.x) + sq(e.y - q.y); if (e.hp > 0 && dd < bd) { bd = dd; tg = e; } }
        const [ux, uy] = tg ? unit(tg.x - q.x, tg.y - q.y) : unit(-q.vx, -q.vy);
        q.vx = ux * SHOT.speed * 2.2; q.vy = uy * SHOT.speed * 2.2; q.mine = true; q.dmg = TUNE.reflector.dmg; q.life = 3;
        f.ev('reflect', { x: q.x, y: q.y });
      } else if (!s.dash && s.inv <= 0) { f.hurt(q.dmg, q.x, q.y, 'shot'); q.life = 0; }
    }
  }
  f.shots = f.shots.filter((q) => q.life > 0);
}
function touchMines(f) {
  const s = f.ship;
  for (const m of f.mines) {
    if (m.arm > 0) { m.arm -= STEP; continue; }
    if (m.mine) {
      if (f.foes.some((e) => e.hp > 0 && sq(e.x - m.x) + sq(e.y - m.y) < sq(e.r + m.r))) { m.gone = true; f.boom(m.x, m.y, TUNE.mines.r, TUNE.mines.dmg, 'mine'); }
      continue;
    }
    if (sq(s.x - m.x) + sq(s.y - m.y) < sq(s.r + m.r)) {
      m.gone = true;
      if (!s.dash) f.hurt(HURT.mine, m.x, m.y, 'mine');
      f.boom(m.x, m.y, BOOM.r, BOOM.dmg, 'mine');
      // a mine sets off the mines next to it
      for (const o of f.mines) if (!o.gone && !o.mine && sq(o.x - m.x) + sq(o.y - m.y) < sq(BOOM.r + o.r)) { o.gone = true; f.boom(o.x, o.y, BOOM.r, BOOM.dmg, 'mine'); }
    }
  }
  f.mines = f.mines.filter((m) => !m.gone);
}
// where the drones are: on the ship's way behind it
export function dronesOf(f) {
  const s = f.ship;
  if (!s.mods.drones) return [];
  const T = TUNE.drones, n = L(T.n, s.mods.drones), out = [];
  for (let i = 1; i <= n; i++) {
    const back = Math.round((T.lag * i) / STEP), p = s.path[Math.max(0, s.path.length - 1 - back)] ?? [s.x, s.y];
    out.push(p);
  }
  return out;
}
function droneHits(f) {
  const s = f.ship;
  if (!s.mods.drones) return;
  const T = TUNE.drones;
  for (const k in s.hitCd) { s.hitCd[k] -= STEP; if (s.hitCd[k] <= 0) delete s.hitCd[k]; }
  for (const [x, y] of dronesOf(f)) {
    for (const e of f.foes) {
      if (e.hp <= 0 || s.hitCd[e.id] > 0) continue;
      if (sq(e.x - x) + sq(e.y - y) < sq(e.r + 0.2)) { s.hitCd[e.id] = T.every; f.hurtFoe(e, T.dmg, 'drone'); }
    }
    for (const q of f.shots) if (!q.mine && sq(q.x - x) + sq(q.y - y) < sq(q.r + 0.22)) { q.life = 0; f.ev('fizz', { x: q.x, y: q.y }); }
  }
  f.shots = f.shots.filter((q) => q.life > 0);
}
function burnTrail(f, dt) {
  if (!f.trail.length) return;
  const T = TUNE.comet;
  for (const p of f.trail) p.t -= dt;
  f.trail = f.trail.filter((p) => p.t > 0);
  if (f.trail.length > 200) f.trail.splice(0, f.trail.length - 200);
  for (const e of f.foes) {
    if (e.hp <= 0) continue;
    e.burnCd = (e.burnCd ?? 0) - dt;
    if (e.burnCd > 0) continue;
    if (f.trail.some((p) => sq(p.x - e.x) + sq(p.y - e.y) < sq(e.r + 0.3))) { e.burnCd = T.tick; f.hurtFoe(e, T.dmg, 'burn'); }
  }
}
// the ship drifting into an enemy: a midge rams it (and is gone), anything else bumps it
function bodyContact(f) {
  const s = f.ship;
  if (s.dash) return;
  if (s.grace) { s.grace.t -= STEP; if (s.grace.t <= 0) s.grace = null; }
  for (const e of f.foes) {
    if (e.hp <= 0 || e.warm > 0) continue;
    const dx = s.x - e.x, dy = s.y - e.y, R = s.r + e.r;
    if (dx * dx + dy * dy >= R * R) continue;
    const [nx, ny] = unit(dx, dy);
    s.x = e.x + nx * R; s.y = e.y + ny * R; s.vx = nx * 3; s.vy = ny * 3;
    if (s.grace && s.grace.ids.includes(e.id)) continue;   // (just gone through it: set outside, no bump)
    if (e.kind === 'midge') { f.hurt(HURT.ram, s.x, s.y, 'ram'); f.hurtFoe(e, 99, 'crash'); }
    else f.hurt(HURT.ram, s.x, s.y, 'ram');
  }
}
export { FOES };
