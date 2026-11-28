// A fight, by turns, with no drawing and no browser. The ship stands in one of LANES lanes. In its turn it has
// ENERGY points: a step to the next lane costs one, a shot one; the engine's maneuver is on a button and recharges.
// Then the enemy does what it showed it would (e.aim, f.marks): the player always answers what he sees.
//
// Health comes in whole cells: a shot takes one, a collision as much as the thing weighs. The shield is full again
// at every fight (how it holds during one is the shield module's own way), the hull is mended only at the shipyard.
// The whole state is plain data: clone() copies a fight, so a bot can try a turn before making it.
import { LANES, TOP, W, rngStep } from './base.js';
import { ENERGY, TUNE, L, modState, aimOf, canFire, fire, canAct, act, shieldHit, shieldTurn, auxEnd, minesStep, pdOf, tractorOf } from './modules.js';
import { ENEMIES } from './enemies.js';
import { ENCOUNTERS } from './encounters.js';

export const HULL = 6;          // hull cells of a new ship
export const TOUGH = 0.3;       // a sector adds this much to the enemies' hulls
export const START = { weapon: { id: 'blaster', lvl: 1 }, engine: { id: 'dash', lvl: 1 }, shield: { id: 'accu', lvl: 1 }, aux: [] };
export { ENERGY };

export class Fight {
  constructor(spec) {
    if (!spec) return;   // (clone() fills it in)
    const { seed = 1, type = 'fleet', depth = 0, ship = {}, carries = null } = spec;
    this.seed = seed >>> 0; this.rs = this.seed;
    this.type = type; this.depth = depth; this.sector = Math.floor(depth / 4); this.carries = carries;
    this.turn = 1; this.energy = ENERGY; this.lane = 2;
    this.hullMax = ship.hullMax ?? HULL; this.hull = ship.hull ?? this.hullMax;
    this.weapon = modState(ship.weapon ?? START.weapon); this.engine = modState(ship.engine ?? START.engine); this.shield = modState(ship.shield ?? START.shield);
    this.aux = (ship.aux ?? []).filter((a) => a && a.id).map(modState);
    this.enemies = []; this.mines = []; this.drops = []; this.marks = [];
    this.nextId = 1; this.scrapF = 0; this.kills = 0; this.hits = 0;
    this.hitLast = false; this.cancel = false; this.over = false; this.won = false; this.lost = false; this.left = false;
    this.events = []; this.enc = {}; this.claimed = [];
    ENCOUNTERS[type].init(this);
    this.plan();
  }
  clone() {
    const c = new Fight(), ev = this.events;
    this.events = [];
    Object.assign(c, structuredClone({ ...this }));
    this.events = ev;
    return c;
  }
  get scrap() { return Math.floor(this.scrapF + 1e-6); }
  result() { return { won: this.won, hull: Math.max(0, this.hull), scrap: this.scrap, time: this.turn, kills: this.kills, hits: this.hits }; }
  progress() { return Math.min(1, Math.max(0, ENCOUNTERS[this.type].progress(this))); }

  // ---------- what the modules, the enemies and the fights use ----------
  rand() { const [s, v] = rngStep(this.rs); this.rs = s; return v; }
  int(n) { return Math.floor(this.rand() * n); }
  kindOf(e) { return ENEMIES[e.kind]; }
  ev(type, lane, row, more) { const e = { type, lane, row, x: ((lane + 0.5) * W) / LANES }; if (more) Object.assign(e, more); this.events.push(e); }
  // the first enemy up a lane
  first(lane) {
    let best = null;
    for (const e of this.enemies) if (!e.dead && !e.gone && e.lane === lane && e.row >= 1 && (!best || e.row < best.row)) best = e;
    return best;
  }
  boss() { for (const e of this.enemies) if (!e.dead && (e.kind === 'core' || e.kind === 'ace')) return e; return null; }
  // the free places of the two top rows, [lane, row]
  freeCells() {
    const out = [];
    for (let row = TOP - 1; row <= TOP; row++) for (let lane = 0; lane < LANES; lane++) if (!this.holder(lane, row)) out.push([lane, row]);
    return out;
  }
  holder(lane, row) { return this.enemies.find((e) => !e.dead && !e.gone && e.lane === lane && e.row === row && !ENEMIES[e.kind].speed); }
  // a ship of the top rows steps a lane aside, if the place is free
  shift(e, d) {
    const lane = e.lane + d;
    if (!d || lane < 0 || lane >= LANES || this.holder(lane, e.row)) return false;
    e.lane = lane;
    this.ev('step', e.lane, e.row, { id: e.id });
    return true;
  }
  spawn(kind, lane, row, o) {
    const E = ENEMIES[kind];
    const hp = Math.round(E.hp * (E.neutral || E.hazard ? 1 : 1 + TOUGH * this.sector));
    const e = { id: this.nextId++, kind, lane, row, hp, hpMax: hp, cd: 0, aim: null, guard: false, armor: false, dead: false, gone: false };
    if (o) Object.assign(e, o);
    if (E.init) E.init(this, e);
    this.enemies.push(e);
    this.ev('spawn', lane, row, { id: e.id });
    return e;
  }
  hurt(e, dmg, src) {
    if (e.dead || e.gone) return false;
    if (e.armor || (e.guard && src !== 'blast' && src !== 'ram')) { this.ev('block', e.lane, e.row, { id: e.id }); return false; }
    e.hp -= dmg;
    this.ev('ehit', e.lane, e.row, { id: e.id, dmg });
    if (e.hp <= 0) this.kill(e);
    return true;
  }
  kill(e) {
    if (e.dead) return;
    const E = ENEMIES[e.kind];
    e.dead = true;
    if (!E.neutral && !E.hazard) this.kills++;
    this.ev('kill', e.lane, e.row, { id: e.id, k: e.kind, r: E.big ? 1 : 0.4 });
    if (E.scrap) this.drop(e.lane, e.row, Math.round(E.scrap * (1 + 0.25 * this.sector)));
    if (E.dead) E.dead(this, e);
  }
  drop(lane, row, v) { this.drops.push({ id: this.nextId++, lane, row, v }); }
  take(d) { d.dead = true; this.scrapF += d.v * tractorOf(this).gain; this.ev('pick', d.lane, 0, { v: d.v }); }
  // a hit on the ship: the interceptor shoots a shot down, the shield takes a hit if it has a cell (unless the shot
  // goes through shields), else the hull does
  hitShip(dmg, { from = null, pierce = false, body = false } = {}) {
    if (this.lost) return;
    const pd = body ? null : pdOf(this);
    if (pd && pd.cd <= 0) { pd.cd = L(TUNE.pd.cd, pd.lvl) + 1; this.ev('pd', this.lane, 0); return; }
    this.hits++; this.hitLast = true;
    if (!pierce && this.shield.cells > 0) { if (shieldHit(this, from)) this.cancel = true; return; }
    this.hull -= dmg;
    this.ev('hull', this.lane, 0, { left: this.hull });
    if (this.hull <= 0) { this.hull = 0; this.lost = this.over = true; this.ev('lose', this.lane, 0); }
  }
  // what will come at each lane after the ship's turn: [{ lane, dmg, delay, pierce, body, from }]
  threats() {
    const out = [];
    for (const e of this.enemies) {
      if (e.dead || e.gone) continue;
      if (e.aim) for (const lane of e.aim.lanes) out.push({ lane, dmg: e.aim.dmg, delay: e.aim.delay || 0, pierce: !!e.aim.pierce, body: false, from: e.id });
      const E = ENEMIES[e.kind];
      if (E.speed && e.row - E.speed <= 0) out.push({ lane: e.lane, dmg: e.touch ?? E.touch ?? 1, delay: 0, pierce: false, body: true, from: e.id });
    }
    for (const m of this.marks) for (const lane of m.lanes) out.push({ lane, dmg: m.dmg, delay: m.delay || 0, pierce: false, body: false, from: 0 });
    return out;
  }

  // Aiming brackets the ship: the ship's lane for the first who aims in a turn, the lanes next to it for the next
  // two (the side by turns); whoever aims after them fires at the ship's lane too — staying there costs more, but
  // the bracket is never wider than three lanes.
  aimLane() {
    for (const d of [0, 1]) for (const s of this.turn % 2 ? [1, -1] : [-1, 1]) {
      const lane = this.lane + d * s;
      if (lane >= 0 && lane < LANES && !this.claimed.includes(lane)) { this.claimed.push(lane); return lane; }
    }
    return this.lane;
  }
  claim(lanes) { for (const l of lanes) if (!this.claimed.includes(l)) this.claimed.push(l); }

  // ---------- the ship's turn ----------
  aim() { return this.over ? null : aimOf(this); }
  moveCost(lane) { return this.engine.on ? 0 : Math.abs(lane - this.lane); }
  canMove(lane) { return !this.over && lane >= 0 && lane < LANES && lane !== this.lane && this.energy >= this.moveCost(lane); }
  move(lane) {
    if (!this.canMove(lane)) return false;
    this.energy -= this.moveCost(lane);
    this.engine.on = false;
    this.ev('move', lane, 0, { from: this.lane });
    this.lane = lane;
    return true;
  }
  canFire() { return !this.over && canFire(this); }
  fire() { if (!this.canFire()) return false; fire(this); this.settle(); return true; }
  canAct() { return !this.over && canAct(this); }
  act() { if (!this.canAct()) return false; act(this); this.settle(); return true; }
  canLeave() { const E = ENCOUNTERS[this.type]; return !this.over && !!E.canLeave && E.canLeave(this); }
  leave() { if (!this.canLeave()) return false; this.left = true; this.settle(); return true; }
  // anything left to do this turn? (else the turn may end by itself)
  idle() {
    if (this.over) return false;
    if (this.canFire() || this.canAct() || this.canLeave()) return false;   // (a fight one can jump out of never ends a turn by itself)
    for (let l = 0; l < LANES; l++) if (this.canMove(l)) return false;
    return true;
  }
  settle() {
    this.enemies = this.enemies.filter((e) => !e.dead && !e.gone);
    this.drops = this.drops.filter((d) => !d.dead);
    if (!this.over && ENCOUNTERS[this.type].done(this)) this.win();
    return this.over;
  }
  // The fight is won: the scrap still flying is taken along.
  win() {
    this.over = this.won = true;
    for (const d of this.drops) this.take(d);
    this.drops = [];
    this.ev('win', this.lane, 0);
  }
  strike(aim, e) {
    for (const lane of aim.lanes) {
      const hit = lane === this.lane && !this.cancel;
      this.ev('eshot', lane, 0, { from: e ? e.id : 0, fl: e ? e.lane : lane, fr: e ? e.row : -1, hit, self: !!aim.self });
      if (hit) this.hitShip(aim.dmg, { from: e, pierce: aim.pierce });
    }
  }

  // ---------- the enemy's turn ----------
  endTurn() {
    if (this.over) return;
    auxEnd(this);
    if (this.settle()) return;
    this.hitLast = false; this.cancel = false;
    // what was shown is done
    for (const e of [...this.enemies]) {
      if (e.dead || !e.aim) continue;
      if (e.aim.delay > 0) { e.aim.delay--; continue; }
      const aim = e.aim;
      e.aim = null;
      this.strike(aim, e);
      if (aim.self) e.gone = true;
      if (this.lost) return;
    }
    for (const m of this.marks) { if (m.delay > 0) { m.delay--; continue; } m.done = true; this.strike(m, null); if (this.lost) return; }
    this.marks = this.marks.filter((m) => !m.done);
    // everything moves: the ship's mines up, the flying things down, the ships of the top rows aside
    minesStep(this, true);
    for (const e of [...this.enemies]) {
      if (e.dead || e.gone) continue;
      const E = ENEMIES[e.kind];
      if (!E.speed) { if (E.move) E.move(this, e); continue; }
      e.row -= E.speed;
      if (e.row > 0) { this.ev('step', e.lane, e.row, { id: e.id }); continue; }
      e.gone = true;
      this.ev('pass', e.lane, 0, { id: e.id, hit: e.lane === this.lane && !this.cancel });
      if (e.lane === this.lane && !this.cancel) this.hitShip(e.touch ?? E.touch ?? 1, { body: true });   // (a broken nova stops these too)
      if (this.lost) return;
    }
    minesStep(this, false);
    for (const e of [...this.enemies]) if (!e.dead && !e.gone && ENEMIES[e.kind].after) ENEMIES[e.kind].after(this, e);
    ENCOUNTERS[this.type].update(this);
    // scrap falls two rows a turn; what lands in the ship's lane (or near enough for a tractor) is taken
    const reach = tractorOf(this).reach;
    for (const d of this.drops) {
      d.row -= 2;
      if (d.row > 0) continue;
      if (Math.abs(d.lane - this.lane) <= reach) this.take(d); else { d.dead = true; this.ev('miss', d.lane, 0); }
    }
    if (this.settle()) return;
    // a new turn
    this.turn++;
    this.energy = ENERGY;
    this.weapon.used = 0;
    this.engine.cd = Math.max(0, this.engine.cd - 1); this.engine.on = false;
    shieldTurn(this);
    for (const a of this.aux) if (a.id === 'pd' && a.cd > 0) a.cd--;
    this.plan();
    this.ev('turn', this.lane, 0, { n: this.turn });
  }
  // the enemy decides what it will do after the ship's turn — and shows it
  plan() {
    this.claimed = [];
    for (const e of this.enemies) if (!e.dead && e.aim) this.claim(e.aim.lanes);   // (what was aimed a turn ago stands)
    for (const e of this.enemies) if (!e.dead && !e.gone && ENEMIES[e.kind].plan) ENEMIES[e.kind].plan(this, e);
    const E = ENCOUNTERS[this.type];
    if (E.plan) E.plan(this);
    this.gap();
  }
  // A way out is always left: a lane no further than two steps from the ship that no shot will hit this turn. When
  // the enemy's fire has taken them all, the one with the fewest guns on it (the further one of equals, and not one
  // something is flying down) is let go: whoever aimed there holds their fire. What flies down a lane — a rock, a
  // gnat, a kamikaze that picked the lane a turn ago — is no shot: it is seen ahead, and is not taken away.
  gap() {
    const guns = [], body = [];
    const count = (lanes, delay) => { if (!delay) for (const l of lanes) guns[l] = (guns[l] || 0) + 1; };
    for (const e of this.enemies) {
      if (e.dead || e.gone) continue;
      if (e.aim && e.aim.self) { if (!e.aim.delay) for (const l of e.aim.lanes) body[l] = true; } else if (e.aim) count(e.aim.lanes, e.aim.delay);
      const E = ENEMIES[e.kind];
      if (E.speed && e.row - E.speed <= 0) body[e.lane] = true;
    }
    for (const m of this.marks) count(m.lanes, m.delay);
    const near = [];
    for (let l = Math.max(0, this.lane - 2); l <= Math.min(LANES - 1, this.lane + 2); l++) near.push(l);
    if (near.some((l) => !guns[l] && !body[l])) return;
    const open = near.filter((l) => !body[l]);
    if (!open.length) return;
    open.sort((a, b) => guns[a] - guns[b] || Math.abs(b - this.lane) - Math.abs(a - this.lane));
    const free = open[0];
    for (const e of this.enemies) {
      if (!e.aim || e.aim.delay || e.aim.self) continue;
      e.aim.lanes = e.aim.lanes.filter((l) => l !== free);
      if (!e.aim.lanes.length) e.aim = null;   // (holds its fire this turn)
    }
    for (const m of this.marks) if (!m.delay) m.lanes = m.lanes.filter((l) => l !== free);
  }
}
