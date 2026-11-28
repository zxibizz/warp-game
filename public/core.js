// A fight, with no drawing and no browser: the ship follows the finger and fires by itself, the player steers and
// has one maneuver. Fixed steps of STEP seconds from a seed (base.js). What the ship can do is in modules.js, who it
// meets in enemies.js, what the fight asks in encounters.js; the run around the fights is run.js.
//
// Health comes in whole cells: any bullet takes one, a collision or a mine two. The shield's cells come back during
// the fight, the hull's do not come back at all (only at the shipyard). A hit the shield takes costs one cell
// whatever it was.
import { W, H, STEP, TAU, rng, clamp, len } from './base.js';
import { modState, shipModules, modulesTick, engineAct, shieldHit, TUNE } from './modules.js';
import { ENEMIES } from './enemies.js';
import { ENCOUNTERS } from './encounters.js';

export const HULL = 6;          // hull cells of a new ship
export const VMAX = 30;         // the ship follows the finger at up to this speed, units/s: one to one in practice
export const KEY_V = 9;         // … and flies this fast on a keyboard
export const SHIP_R = 0.2;      // what a bullet has to touch: a quarter of the ship's width
export const BODY_R = 0.36;     // … and what a hull has to touch
export const START = { weapon: { id: 'blaster', lvl: 1 }, engine: { id: 'dash', lvl: 1 }, shield: { id: 'accu', lvl: 1 }, aux: [] };
const MAX_EB = 220, MAX_ENEMIES = 70;
export const PACE = 0.35, TOUGH = 0.2;   // a sector adds this much to the enemies' rate of fire and to their hulls

export class Fight {
  constructor({ seed = 1, type = 'fleet', depth = 0, ship = {}, carries = null } = {}) {
    this.seed = seed >>> 0; this.rand = rng(this.seed);
    this.type = type; this.depth = depth; this.sector = Math.floor(depth / 4); this.carries = carries;
    this.pace = 1 + PACE * this.sector;   // how much more often the enemies fire in the later sectors
    this.t = 0; this.slow = 1; this.events = [];
    this.enemies = []; this.eb = []; this.pb = []; this.picks = []; this.lasers = [];
    this.scrapF = 0; this.kills = 0; this.hits = 0;
    this.over = false; this.won = false; this.winning = false; this.lost = false; this.left = false; this.endT = 0;
    this.bounds = { x0: 0.45, x1: W - 0.45, y0: 0.7, y1: 12.5 };
    const hullMax = ship.hullMax ?? HULL;
    const s = this.ship = {
      x: W / 2, y: 2.6, tx: W / 2, ty: 2.6, kx: 0, ky: 0, mvx: 0, mvy: 0, mvT: 0, inv: 0, ramR: 0,
      hull: ship.hull ?? hullMax, hullMax,
      weapon: modState(ship.weapon ?? START.weapon), engine: modState(ship.engine ?? START.engine), shield: modState(ship.shield ?? START.shield),
      aux: (ship.aux ?? []).filter((a) => a && a.id).map(modState),
    };
    shipModules(s);
    this.enc = ENCOUNTERS[type](this);
  }

  // ---------- the player ----------
  steer(dx, dy) { const s = this.ship, b = this.bounds; s.tx = clamp(s.tx + dx, b.x0, b.x1); s.ty = clamp(s.ty + dy, b.y0, b.y1); }
  hold(kx, ky) { this.ship.kx = kx; this.ship.ky = ky; }
  act() { return !this.lost && !this.winning && engineAct(this, this.ship); }
  canLeave() { return !!this.enc.canLeave && this.enc.canLeave(this) && !this.lost && !this.winning; }
  leave() { if (this.canLeave()) this.left = true; }
  progress() { return clamp(this.enc.progress(this), 0, 1); }
  get scrap() { return Math.floor(this.scrapF + 1e-6); }
  result() { return { won: this.won, hull: Math.max(0, this.ship.hull), scrap: this.scrap, time: this.t, kills: this.kills, hits: this.hits }; }

  // ---------- what the modules, the enemies and the fights use ----------
  ev(type, x, y, more) { const e = { type, x, y }; if (more) Object.assign(e, more); this.events.push(e); }
  shot(k, x, y, vx, vy, dmg) { this.pb.push({ k, x, y, vx, vy, r: k === 'drone' ? 0.1 : 0.13, dmg, life: 1.6 }); }
  boss() { for (const e of this.enemies) if (!e.dead && (e.kind === 'core' || e.kind === 'ace')) return e; return null; }
  // the nearest enemy from a point, within a cone around "up" (Math.PI — all around). Rocks and wrecks only when
  // nothing that fights is nearer by far; an armored one only when there is nothing else.
  nearest(x, y, range, cone) {
    let best = null, bd = 1e9;
    for (const e of this.enemies) {
      if (e.dead || e.gone || e.y > H + 0.8) continue;
      const dx = e.x - x, dy = e.y - y;
      let d = len(dx, dy);
      if (d > range + e.r) continue;
      if (cone < Math.PI && (dy <= 0 || Math.abs(Math.atan2(dx, dy)) > cone)) continue;
      const E = ENEMIES[e.kind];
      if (E.neutral) d = E.loot || e.ore ? d * 1.2 + 1 : d * 1.6 + 2;
      if (e.armor) d += 50; else if (e.guard) d = d * 1.3 + 1;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
  spawn(kind, x, y, o) {
    if (this.enemies.length >= MAX_ENEMIES) return null;
    const E = ENEMIES[kind];
    const k = E.neutral || E.hazard ? 1 : 1 + (E.boss || E.elite ? TOUGH * 1.5 : TOUGH) * this.sector;
    const e = { kind, x, y, r: E.r, hp: E.hp * k, hpMax: 0, t: 0, ph: this.rand() * TAU, sx: x, sy: y, on: false, flash: 0, dead: false, gone: false, guard: false, armor: false };
    if (o) Object.assign(e, o);
    E.init(this, e);
    if (!e.hpMax) e.hpMax = e.hp;
    e.vx ??= 0; e.vy ??= 0;
    this.enemies.push(e);
    return e;
  }
  hurt(e, dmg, src) {
    if (e.dead || e.gone || e.armor) return false;
    if (e.guard && src !== 'blast' && src !== 'ram') return false;
    e.hp -= dmg; e.flash = 0.1;
    if (e.hp <= 0) this.kill(e);
    return true;
  }
  kill(e) {
    if (e.dead) return;
    const E = ENEMIES[e.kind];
    e.dead = true;
    if (!E.neutral && !E.hazard) this.kills++;
    this.ev('kill', e.x, e.y, { k: e.kind, r: e.r });
    if (E.scrap) this.drop(e.x, e.y, E.scrap * (1 + 0.25 * this.sector));
    if (E.dead) E.dead(this, e);
  }
  drop(x, y, value) {
    let n = Math.floor(value) + (this.rand() < value - Math.floor(value) ? 1 : 0);
    while (n > 0) {
      const v = Math.min(3, n);
      n -= v;
      this.picks.push({ x: clamp(x + (this.rand() - 0.5) * 0.8, 0.3, W - 0.3), y, vx: (this.rand() - 0.5) * 2, vy: 1.5 + this.rand(), v });
    }
  }
  // the ship's blast: goes through shields
  blast(x, y, r, dmg, k) {
    this.ev('boom', x, y, { r, k });
    for (let i = 0, n = this.enemies.length; i < n; i++) {
      const e = this.enemies[i];
      if (!e.dead && len(e.x - x, e.y - y) < r + e.r * 0.5) this.hurt(e, dmg, 'blast');
    }
  }
  // an enemy mine going off: hurts the ship and whoever is near, sets off the mines around
  mineBoom(m) {
    const R = 1.25;
    this.ev('boom', m.x, m.y, { r: R, k: 'mine' });
    const s = this.ship;
    if (len(s.x - m.x, s.y - m.y) < R + 0.2) this.hitShip(2, 'blast');
    for (let i = 0, n = this.enemies.length; i < n; i++) {
      const e = this.enemies[i];
      if (e !== m && !e.dead && len(e.x - m.x, e.y - m.y) < R + e.r * 0.5) this.hurt(e, 4, 'blast');
    }
  }
  // (the enemy's bullets fly a little faster in every next sector)
  bullet(x, y, vx, vy) { const k = 1 + 0.08 * this.sector; if (this.eb.length < MAX_EB) this.eb.push({ x, y, vx: vx * k, vy: vy * k, r: 0.16, dead: false }); }
  aimed(e, speed) { this.fan(e, 1, 0, speed); }
  // n bullets `spread` apart around an angle (at the ship when none is given)
  fan(e, n, spread, speed, angle) {
    const s = this.ship, y0 = e.y - e.r * 0.6;
    const a0 = angle ?? Math.atan2(s.y - y0, s.x - e.x);
    for (let i = 0; i < n; i++) {
      const a = a0 + (i - (n - 1) / 2) * spread;
      this.bullet(e.x, y0, Math.cos(a) * speed, Math.sin(a) * speed);
    }
    this.ev('efire', e.x, y0);
  }
  // a line up the whole field at x: lit for `warn` seconds, then deadly for `fire`
  laser(x, hw, warn, fire, owner) {
    this.lasers.push({ x: clamp(x, hw, W - hw), hw, warn, fire, owner, fired: false, warn0: warn });
    this.ev('warn', x, 0);
  }
  // a hit on the ship: the shield takes it if it has a cell, else the hull does
  hitShip(dmg, kind) {
    const s = this.ship;
    if (s.inv > 0 || this.lost || this.winning) return false;
    this.hits++;
    if (s.shield.cells > 0) {
      s.inv = 0.25;   // (short: the next bullet of a burst at a ship standing still lands too)
      this.ev('shield', s.x, s.y, { k: s.shield.id, left: s.shield.cells - 1 });
      shieldHit(this, s, kind);
      return true;
    }
    s.hull -= dmg; s.inv = 1;
    s.shield.wait = Math.max(s.shield.wait, 1.5);
    this.ev('hull', s.x, s.y, { left: s.hull });
    if (s.hull <= 0) { s.hull = 0; this.lost = true; this.endT = 1.3; this.ev('lose', s.x, s.y); }
    return true;
  }

  // ---------- a step ----------
  step() {
    this.events.length = 0;
    if (this.over) return;
    const s = this.ship;
    this.t += STEP;
    if (this.lost || this.winning) {
      this.endT -= STEP;
      if (this.endT <= 0) { this.over = true; this.won = this.winning; return; }
    }
    this.slow = 1;
    if (!this.lost) {
      // the ship: towards where the finger has put it
      const b = this.bounds;
      if (s.kx || s.ky) { s.tx = clamp(s.tx + s.kx * KEY_V * STEP, b.x0, b.x1); s.ty = clamp(s.ty + s.ky * KEY_V * STEP, b.y0, b.y1); }
      const dx = s.tx - s.x, dy = s.ty - s.y, d = len(dx, dy), m = VMAX * STEP;
      if (d > 1e-6) {
        const k = d > m ? m / d : 1;
        s.x += dx * k; s.y += dy * k;
        if ((d * k) / STEP > 2) { s.mvx = (dx * k) / STEP; s.mvy = (dy * k) / STEP; s.mvT = 0.4; }
      }
      if (s.mvT > 0) { s.mvT -= STEP; if (s.mvT <= 0) s.mvx = s.mvy = 0; }
      s.inv = Math.max(0, s.inv - STEP);
      modulesTick(this, s);
    }
    const dt = STEP * this.slow;

    if (!this.winning && !this.lost) {
      this.enc.update(this, dt);
      if (this.enc.done(this)) this.win();
    }
    // the enemies
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.dead || e.gone) continue;
      if (e.flash > 0) e.flash -= STEP;
      ENEMIES[e.kind].tick(this, e, dt);
    }
    // the ship's shots
    for (const p of this.pb) this.shotStep(p);
    // the enemy's bullets and lines
    for (const q of this.eb) {
      if (q.dead) continue;
      q.x += q.vx * dt; q.y += q.vy * dt;
      if (q.y < -0.5 || q.y > H + 6 || q.x < -0.5 || q.x > W + 0.5) { q.dead = true; continue; }
      if (this.lost) continue;
      if (s.ramR > 0 && q.y > s.y - 0.1 && len(q.x - s.x, q.y - s.y - 0.3) < s.ramR) { q.dead = true; continue; }
      if (len(q.x - s.x, q.y - s.y) < SHIP_R + q.r && this.hitShip(1, 'bullet')) q.dead = true;
    }
    for (const l of this.lasers) {
      if (l.owner && l.owner.dead && !l.fired) { l.fire = 0; continue; }
      if (l.warn > 0) { l.warn -= dt; continue; }
      if (!l.fired) { l.fired = true; this.ev('laser', l.x, 0); }
      l.fire -= dt;
      if (Math.abs(s.x - l.x) < l.hw + 0.1) this.hitShip(1, 'laser');
    }
    // hulls against the ship
    if (!this.lost && !this.winning) {
      for (let i = 0, n = this.enemies.length; i < n; i++) {
        const e = this.enemies[i];
        if (e.dead || e.gone) continue;
        const E = ENEMIES[e.kind];
        if (s.ramR > 0 && len(e.x - s.x, e.y - s.y - 0.3) < s.ramR + e.r) { this.hurt(e, TUNE.ram.dps * STEP, 'ram'); continue; }
        if (E.soft || s.inv > 0 || len(e.x - s.x, e.y - s.y) >= BODY_R + e.r * 0.9) continue;
        if (!this.hitShip(e.touch ?? E.touch ?? 2, 'body')) continue;
        if (E.frail || E.hazard) this.kill(e); else this.hurt(e, 3, 'ram');
      }
    }
    // scrap: falls, and flies to the ship when near (all of it once the fight is won)
    for (const p of this.picks) {
      const dx = s.x - p.x, dy = s.y - p.y, d = len(dx, dy);
      if (!this.lost && (this.winning || d < s.magnet)) {
        const v = this.winning ? 22 : 11;
        p.x += (dx / (d || 1)) * v * STEP; p.y += (dy / (d || 1)) * v * STEP;
        if (d < 0.5) { p.dead = true; this.scrapF += p.v * s.gain; this.ev('pick', p.x, p.y, { v: p.v }); }
        continue;
      }
      p.vy = Math.max(-2.4, p.vy - 5 * dt); p.vx *= 1 - 2 * dt;
      p.x = clamp(p.x + p.vx * dt, 0.2, W - 0.2); p.y += p.vy * dt;
      if (p.y < -0.6) p.dead = true;
    }
    sweep(this.enemies, (e) => e.dead || e.gone);
    sweep(this.pb, (p) => p.dead);
    sweep(this.eb, (q) => q.dead);
    sweep(this.picks, (p) => p.dead);
    sweep(this.lasers, (l) => l.fire <= 0);
  }

  // The fight is won. The escorts of a beaten boss blow up with it (and drop their scrap); when the ship has flown
  // through or jumped away, whoever was left stays behind — with everything they carried.
  win() {
    this.winning = true; this.endT = 1.5;
    this.eb.length = 0; this.lasers.length = 0;
    const away = this.left || this.enc.timed;
    for (const e of this.enemies) { if (away || ENEMIES[e.kind].neutral || ENEMIES[e.kind].hazard) e.gone = true; else this.kill(e); }
    this.ev('win', this.ship.x, this.ship.y);
  }

  shotStep(p) {
    if (p.dead) return;
    p.life -= STEP;
    if (p.k === 'pmine') {   // lies where it was left, goes off when an enemy comes near
      p.arm -= STEP; p.y += p.vy * STEP;
      if (p.life <= 0 || p.y < -0.5) { p.dead = true; return; }
      if (p.arm > 0) return;
      for (const e of this.enemies) {
        if (e.dead || e.gone || ENEMIES[e.kind].soft || len(e.x - p.x, e.y - p.y) > 0.7 + e.r) continue;
        p.dead = true; this.blast(p.x, p.y, p.blast, p.bdmg, 'mine');
        return;
      }
      return;
    }
    if (p.turn) {   // homing: turns towards the nearest enemy
      const tg = this.nearest(p.x, p.y, 30, Math.PI);
      if (tg) {
        const want = Math.atan2(tg.y - p.y, tg.x - p.x), have = Math.atan2(p.vy, p.vx);
        let da = want - have;
        while (da > Math.PI) da -= TAU;
        while (da < -Math.PI) da += TAU;
        const a = have + clamp(da, -p.turn * STEP, p.turn * STEP);
        p.vx = Math.cos(a) * p.sp; p.vy = Math.sin(a) * p.sp;
      }
    }
    p.x += p.vx * STEP; p.y += p.vy * STEP;
    if (p.life <= 0 || p.y > H + 4 || p.y < -1 || p.x < -1 || p.x > W + 1) {
      p.dead = true;
      if (p.k === 'missile' && p.life <= 0) this.blast(p.x, p.y, p.blast, p.bdmg, 'missile');
      return;
    }
    for (let i = 0, n = this.enemies.length; i < n; i++) {
      const e = this.enemies[i];
      if (e.dead || e.gone || len(e.x - p.x, e.y - p.y) > e.r + p.r) continue;
      p.dead = true;
      if (p.k === 'missile') { this.hurt(e, p.dmg, 'blast'); this.blast(p.x, p.y, p.blast, p.bdmg, 'missile'); }
      else if (!this.hurt(e, p.dmg, p.k)) this.ev('block', p.x, p.y);
      else this.ev('ehit', p.x, p.y);
      return;
    }
  }
}
function sweep(a, gone) {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (!gone(a[i])) a[n++] = a[i];
  a.length = n;
}
