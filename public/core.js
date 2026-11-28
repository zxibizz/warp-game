// A fight in real time on five lanes, with no drawing and no browser. The ship stands in one lane and fires up it by
// itself; the player steps from lane to lane and has one maneuver. The enemy's ships fire down their own lanes and
// light up before a shot, so what is coming is always seen: a shot flying down a lane, a lane lit before a line of
// fire, a rock on its way. Fixed steps of STEP seconds from a seed (base.js); the whole state is plain data.
//
// Health comes in whole cells: a shot takes one, a collision as much as the thing weighs. The shield's cells come
// back during the fight, the hull's do not come back at all (only at the shipyard).
import { LANES, TOP, STEP, W, rngStep } from './base.js';
import { modState, modulesTick, engineAct, shieldHit, missileBlast, phased, rammed, tractorOf } from './modules.js';
import { ENEMIES } from './enemies.js';
import { ENCOUNTERS } from './encounters.js';

export const HULL = 6;          // hull cells of a new ship
export const TOUGH = 0.25;      // a sector adds this much to the enemies' hulls
export const PACE = 0.2;        // … and to how often they fire
export const SHOT_V = 4.5;      // an enemy's shot flies this many rows a second (a little faster in every next sector)
export const START = { weapon: { id: 'blaster', lvl: 1 }, engine: { id: 'dash', lvl: 1 }, shield: { id: 'accu', lvl: 1 }, aux: [] };
const MAX_EB = 120, MAX_ENEMIES = 40;

export class Fight {
  constructor(spec) {
    if (!spec) return;   // (clone() fills it in)
    const { seed = 1, type = 'fleet', depth = 0, ship = {}, carries = null } = spec;
    this.seed = seed >>> 0; this.rs = this.seed;
    this.type = type; this.depth = depth; this.sector = Math.floor(depth / 4); this.carries = carries;
    this.pace = 1 + PACE * this.sector;
    this.t = 0; this.slow = 1; this.lane = 2; this.inv = 0;
    this.hullMax = ship.hullMax ?? HULL; this.hull = ship.hull ?? this.hullMax;
    this.weapon = modState(ship.weapon ?? START.weapon); this.engine = modState(ship.engine ?? START.engine); this.shield = modState(ship.shield ?? START.shield);
    this.aux = (ship.aux ?? []).filter((a) => a && a.id).map(modState);
    this.enemies = []; this.eb = []; this.pb = []; this.mines = []; this.drops = []; this.beams = [];
    this.nextId = 1; this.scrapF = 0; this.kills = 0; this.hits = 0;
    this.over = false; this.won = false; this.winning = false; this.lost = false; this.left = false; this.endT = 0;
    this.events = []; this.enc = {};
    ENCOUNTERS[type].init(this);
  }
  clone() {
    const c = new Fight(), ev = this.events;
    this.events = [];
    Object.assign(c, structuredClone({ ...this }));
    this.events = ev;
    return c;
  }
  get scrap() { return Math.floor(this.scrapF + 1e-6); }
  result() { return { won: this.won, hull: Math.max(0, this.hull), scrap: this.scrap, time: this.t, kills: this.kills, hits: this.hits }; }
  progress() { return Math.min(1, Math.max(0, ENCOUNTERS[this.type].progress(this))); }

  // ---------- the player ----------
  // a step to the next lane (dir: −1 or 1)
  go(dir) {
    const lane = this.lane + dir;
    if (this.lost || this.winning || lane < 0 || lane >= LANES) return false;
    this.lane = lane;
    this.ev('move', lane, 0);
    return true;
  }
  act() { return !this.lost && !this.winning && engineAct(this); }
  canLeave() { const E = ENCOUNTERS[this.type]; return !this.lost && !this.winning && !!E.canLeave && E.canLeave(this); }
  leave() { if (!this.canLeave()) return false; this.left = true; return true; }

  // ---------- what the modules, the enemies and the fights use ----------
  rand() { const [s, v] = rngStep(this.rs); this.rs = s; return v; }
  int(n) { return Math.floor(this.rand() * n); }
  ev(type, lane, y, more) { const e = { type, lane, y, x: ((lane + 0.5) * W) / LANES }; if (more) Object.assign(e, more); this.events.push(e); }
  // the first enemy up a lane (the one a shot up it would hit)
  first(lane) {
    let best = null;
    for (const e of this.enemies) if (!e.dead && !e.gone && e.lane === lane && e.y > 0.3 && e.y < TOP + 0.6 && (!best || e.y < best.y)) best = e;
    return best;
  }
  // the lowest enemy a missile may chase: one that fights before a rock or a wreck, never an armored one
  lowest() {
    let best = null, bs = 1e9;
    for (const e of this.enemies) {
      if (e.dead || e.gone || e.armor || e.y > TOP + 0.6 || e.y < 0.3) continue;
      const s = e.y + (ENEMIES[e.kind].neutral ? 20 : 0);
      if (s < bs) { bs = s; best = e; }
    }
    return best;
  }
  boss() { for (const e of this.enemies) if (!e.dead && (e.kind === 'core' || e.kind === 'ace')) return e; return null; }
  // the free places of the two top rows, [lane, row]
  freeCells() {
    const out = [];
    for (let row = TOP - 1; row <= TOP; row++) for (let lane = 0; lane < LANES; lane++) if (!this.holder(lane, row)) out.push([lane, row]);
    return out;
  }
  holder(lane, row) { return this.enemies.find((e) => !e.dead && !e.gone && !e.fall && e.lane === lane && e.sy === row); }
  // a ship of the top rows steps a lane aside, if the place is free
  shift(e, d) {
    const lane = e.lane + d;
    if (!d || lane < 0 || lane >= LANES || this.holder(lane, e.sy)) return false;
    e.lane = lane;
    return true;
  }
  spawn(kind, lane, y, o) {
    if (this.enemies.length >= MAX_ENEMIES) return null;
    const E = ENEMIES[kind];
    const hp = Math.round(E.hp * (E.neutral || E.hazard ? 1 : 1 + TOUGH * this.sector));
    const e = { id: this.nextId++, kind, lane, y, sy: y, hp, hpMax: hp, cd: 0, fall: 0, arm: false, on: false, guard: false, armor: false, flash: 0, dead: false, gone: false };
    if (o) Object.assign(e, o);
    if (E.init) E.init(this, e);
    this.enemies.push(e);
    return e;
  }
  hurt(e, dmg, src) {
    if (e.dead || e.gone) return false;
    if (e.armor || (e.guard && src !== 'blast')) { if (src !== 'beam') this.ev('block', e.lane, e.y); return false; }
    e.hp -= dmg; e.flash = 0.1;
    if (e.hp <= 0) this.kill(e);
    return true;
  }
  kill(e) {
    if (e.dead) return;
    const E = ENEMIES[e.kind];
    e.dead = true;
    if (!E.neutral && !E.hazard) this.kills++;
    this.ev('kill', e.lane, e.y, { k: e.kind, r: E.big ? 1 : 0.4 });
    if (E.scrap) this.drop(e.lane, e.y, Math.round(E.scrap * (1 + 0.25 * this.sector)));
    if (E.dead) E.dead(this, e);
  }
  drop(lane, y, v) { this.drops.push({ id: this.nextId++, lane, y, v }); }
  take(d) { d.dead = true; this.scrapF += d.v * tractorOf(this).gain; this.ev('pick', d.lane, 0, { v: d.v }); }
  // a shot down a lane
  bullet(lane, y) {
    if (this.eb.length >= MAX_EB) return;
    this.eb.push({ lane, y, v: SHOT_V * (1 + 0.08 * this.sector), born: this.t, dead: false });
    this.ev('eshot', lane, y);
  }
  // a line of fire along a whole lane: lit for `warn` seconds, then it strikes (below: it comes from under the ship)
  beam(lane, warn, { pierce = false, owner = 0, below = false } = {}) {
    this.beams.push({ lane, warn, warn0: warn, fire: 0.25, pierce, owner, below, fired: false });
    this.ev('warn', lane, 0);
  }
  // a hit on the ship: the shield takes it if it has a cell (unless the hit goes through shields), else the hull does
  hitShip(dmg, { pierce = false, shot = false } = {}) {
    if (this.inv > 0 || this.lost || this.winning || phased(this)) return false;
    this.hits++;
    if (!pierce && this.shield.cells > 0) { this.inv = 0.4; shieldHit(this, shot); return true; }
    this.hull -= dmg; this.inv = 1;
    this.shield.wait = Math.max(this.shield.wait, 1.5);
    this.ev('hull', this.lane, 0, { left: this.hull });
    if (this.hull <= 0) { this.hull = 0; this.lost = true; this.endT = 1.2; this.ev('lose', this.lane, 0); }
    return true;
  }
  // The fight is won. When the ship has flown through or jumped away, whoever was left stays behind; the escorts of
  // a beaten boss blow up with it. The scrap still flying is taken along.
  win() {
    this.winning = true; this.endT = 1.2;
    this.eb.length = 0; this.beams.length = 0;
    const away = this.left || ENCOUNTERS[this.type].timed;
    for (const e of this.enemies) { if (away || ENEMIES[e.kind].neutral || ENEMIES[e.kind].hazard) e.gone = true; else this.kill(e); }
    for (const d of this.drops) this.take(d);
    this.drops = [];
    this.ev('win', this.lane, 0);
  }

  // ---------- a step ----------
  step() {
    this.events.length = 0;
    if (this.over) return;
    this.t += STEP;
    if (this.lost || this.winning) {
      this.endT -= STEP;
      if (this.endT <= 0) { this.over = true; this.won = this.winning; }
      return;
    }
    this.slow = 1;
    this.inv = Math.max(0, this.inv - STEP);
    modulesTick(this);
    const dt = STEP * this.slow;
    const E = ENCOUNTERS[this.type];
    E.update(this, dt);
    if (this.left || E.done(this)) { this.win(); return; }
    // the enemies: the ships of the top rows act, the rest flies down
    for (let i = 0, n = this.enemies.length; i < n; i++) {
      const e = this.enemies[i];
      if (e.dead || e.gone) continue;
      if (e.flash > 0) e.flash -= STEP;
      const K = ENEMIES[e.kind];
      if (K.tick) K.tick(this, e, dt);
      if (!e.fall) continue;
      e.y -= e.fall * dt;
      if (e.y > 0.45) continue;
      if (e.y < -0.7) { e.gone = true; continue; }
      if (e.lane !== this.lane && !rammed(this, e.lane)) continue;
      if (rammed(this, e.lane)) { this.ev('boom', e.lane, e.y, { k: 'ram' }); this.kill(e); e.gone = true; continue; }
      if (this.hitShip(e.touch ?? K.touch ?? 1)) e.gone = true;   // (spent on the ship: no kill, no scrap — only the ram's burn counts)
    }
    // the ship's shots
    for (const p of this.pb) {
      if (p.k === 'missile') {
        const tg = this.enemies.find((e) => e.id === p.tg && !e.dead && !e.gone) || this.lowest();
        if (!tg) { p.dead = true; continue; }
        p.tg = tg.id;
        const dx = tg.lane - p.x, dy = tg.y - p.y, d = Math.sqrt(dx * dx + dy * dy), m = p.v * STEP;
        if (d <= m + 0.2) { p.x = tg.lane; p.y = tg.y; p.dead = true; missileBlast(this, p); continue; }
        p.x += (dx / d) * m; p.y += (dy / d) * m;
        continue;
      }
      p.y += p.v * STEP;
      if (p.y > TOP + 1) { p.dead = true; continue; }
      const e = this.first(p.lane);
      if (!e || e.y - 0.35 > p.y) continue;
      p.dead = true;
      if (this.hurt(e, p.dmg, p.k)) this.ev('ehit', e.lane, e.y);
    }
    // the enemy's shots and lines of fire
    for (const q of this.eb) {
      if (q.dead) continue;
      q.y -= q.v * dt;
      if (q.y < -0.7) { q.dead = true; continue; }
      if (q.y > 1.3 || (q.lane !== this.lane && !rammed(this, q.lane))) continue;
      if (rammed(this, q.lane)) { q.dead = true; continue; }
      if (q.y < 0.4 && q.y > -0.4 && this.hitShip(1, { shot: true })) q.dead = true;
    }
    for (const b of this.beams) {
      if (b.owner && !b.fired && !this.enemies.some((e) => e.id === b.owner && !e.dead)) { b.fire = 0; continue; }
      if (b.warn > 0) { b.warn -= dt; continue; }
      if (!b.fired) { b.fired = true; this.ev('laser', b.lane, 0); }
      b.fire -= dt;
      if (b.lane === this.lane) this.hitShip(1, { pierce: b.pierce });
    }
    // scrap falls down its lane: taken in that lane (or near enough for a tractor)
    const reach = tractorOf(this).reach;
    for (const d of this.drops) {
      d.y -= 2.2 * dt;
      if (d.y > 0.5) continue;
      if (Math.abs(d.lane - this.lane) <= reach) this.take(d);
      else if (d.y < -0.6) { d.dead = true; this.ev('miss', d.lane, 0); }
    }
    sweep(this.enemies, (e) => e.dead || e.gone);
    sweep(this.pb, (p) => p.dead);
    sweep(this.eb, (q) => q.dead);
    sweep(this.drops, (d) => d.dead);
    sweep(this.beams, (b) => b.fire <= 0);
  }
}
function sweep(a, gone) {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (!gone(a[i])) a[n++] = a[i];
  a.length = n;
}
