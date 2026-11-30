// The enemies. Each is a circle with a way of its own to threaten the ship — few threats, slow, and every one shown
// before it lands: a ring before a shot, a line before a beam. None of them is about dodging a hail of shots; each is
// a question of where to ram from.
// - midge: small, flies at the ship and rams it;
// - shooter: hovers, a ring, then one slow shot at the ship;
// - gunship: a ring, then three slow shots in a fan;
// - shieldbearer: a shield in front that turns slowly after the ship — ram it from the side or the back;
// - beamer: locks a line at the ship, a moment later a beam burns along it across the field;
// - miner: crosses the field leaving mines;
// - carrier: big and slow, lets out midges;
// - flagship (the boss): a ring of shield with one gap that turns; more comes out as it breaks.
// hp, r — the circle; scrap — what its wreck gives; cost — its weight in a wave (encounters.js).
import { STEP, FIELD, unit, turn, spin, len } from './base.js';

export const FOES = {
  midge: { hp: 1, r: 0.28, scrap: 1, cost: 1, speed: 1.5 },
  shooter: { hp: 3, r: 0.4, scrap: 3, cost: 2, every: 2.6, tell: 0.6 },
  gunship: { hp: 6, r: 0.5, scrap: 4, cost: 3, every: 3.4, tell: 0.7 },
  shieldbearer: { hp: 5, r: 0.5, scrap: 5, cost: 3, every: 3.8, tell: 0.6, turn: 0.025, front: 0.35 },
  beamer: { hp: 4, r: 0.45, scrap: 5, cost: 3, every: 3.2, lock: 1.4, burn: 0.35 },
  miner: { hp: 4, r: 0.45, scrap: 4, cost: 3, every: 1.7, max: 5 },
  carrier: { hp: 14, r: 0.9, scrap: 10, cost: 6, every: 5, max: 6 },
  flagship: { hp: 40, r: 1.3, scrap: 30, cost: 99, every: 2.8, tell: 0.6, gap: 0.8 },
};
export const SHOT = { speed: 2.6, r: 0.16 };
export const SECTOR_HP = 0.45;   // a sector adds this much to an enemy's hp
export const BEAM_W = 0.18;      // half the width of a beam

// An enemy as plain data, at (x, y), in a sector; elite: bigger and tougher, fires more often
export function makeFoe(id, kind, x, y, sector, { elite = false } = {}) {
  const K = FOES[kind], hp = Math.max(1, Math.round(K.hp * (1 + SECTOR_HP * sector) * (elite ? 1.8 : 1)));
  return {
    id, kind, x, y, vx: 0, vy: 0, r: K.r * (elite ? 1.25 : 1), hp, hpMax: hp, elite,
    t: 0, cd: (K.every ?? 1) * 0.6, tell: 0, fx: 0, fy: 1,   // fx, fy — where it faces (a shieldbearer's shield, a gap)
    lock: 0, burn: 0, bx: 0, by: 1, made: 0, home: x, dir: 1, phase: 0, hitCd: 0, warm: 0.8, scrap: Math.round(K.scrap * (1 + 0.3 * sector) * (elite ? 1.5 : 1)),
  };
}

// The front of a shieldbearer covers a contact from (nx, ny) (the unit vector from it to the ship)
export const shieldCovers = (e, nx, ny) => e.kind === 'shieldbearer' && e.fx * nx + e.fy * ny > FOES.shieldbearer.front;
// The flagship's ring lets a contact through only at its gap
export const gapOpen = (e, nx, ny) => e.fx * nx + e.fy * ny > FOES.flagship.gap;

// a shot from an enemy at (x, y) along the unit (dx, dy)
function shoot(f, e, dx, dy, dmg = 1) {
  if (f.shots.length >= 40) return;
  f.shots.push({ x: e.x + dx * (e.r + 0.1), y: e.y + dy * (e.r + 0.1), vx: dx * SHOT.speed, vy: dy * SHOT.speed, r: SHOT.r, dmg, mine: false, life: 9 });
}
const toShip = (f, e) => unit(f.ship.x - e.x, f.ship.y - e.y);
// a slow sideways wander in the upper part of the field
function hover(e, dt, speed = 0.5) {
  e.x += e.dir * speed * dt;
  if (e.x < e.home - 1.2 || e.x < e.r + 0.3) e.dir = 1;
  if (e.x > e.home + 1.2 || e.x > FIELD.W - e.r - 0.3) e.dir = -1;
}
// a ring, then a shot: the cycle of a shooter, a gunship, a shieldbearer, the flagship
function cycle(f, e, K, dt, fire) {
  if (e.tell > 0) { e.tell -= dt; if (e.tell <= 0) { e.tell = 0; fire(); } return; }
  e.cd -= dt * f.pace * (e.elite ? 1.3 : 1);
  if (e.cd <= 0) { e.cd = K.every * (0.85 + 0.3 * f.rand()); e.tell = K.tell; f.ev('tell', { id: e.id }); }
}

export const BEHAVIOUR = {
  midge(f, e, dt) {
    const [dx, dy] = toShip(f, e), [nx, ny] = turn(e.fx, e.fy, dx, dy, 0.04);
    e.fx = nx; e.fy = ny;
    const sp = FOES.midge.speed * f.pace;
    e.x += nx * sp * dt; e.y += ny * sp * dt;
  },
  shooter(f, e, dt) {
    hover(e, dt);
    cycle(f, e, FOES.shooter, dt, () => { const [dx, dy] = toShip(f, e); shoot(f, e, dx, dy); f.ev('fire', { id: e.id }); });
  },
  gunship(f, e, dt) {
    hover(e, dt, 0.35);
    cycle(f, e, FOES.gunship, dt, () => {
      const [dx, dy] = toShip(f, e);
      shoot(f, e, dx, dy);
      const [ax, ay] = spin(dx, dy, 0.32), [bx, by] = spin(dx, dy, -0.32);
      shoot(f, e, ax, ay); shoot(f, e, bx, by);
      f.ev('fire', { id: e.id });
    });
  },
  shieldbearer(f, e, dt) {
    hover(e, dt, 0.3);
    const [dx, dy] = toShip(f, e), [nx, ny] = turn(e.fx, e.fy, dx, dy, FOES.shieldbearer.turn);
    e.fx = nx; e.fy = ny;
    cycle(f, e, FOES.shieldbearer, dt, () => { const [sx, sy] = toShip(f, e); shoot(f, e, sx, sy); f.ev('fire', { id: e.id }); });
  },
  beamer(f, e, dt) {
    const K = FOES.beamer;
    if (e.burn > 0) { e.burn -= dt; if (e.burn <= 0) e.burn = 0; return; }
    if (e.lock > 0) {
      e.lock -= dt;
      if (e.lock <= 0) { e.lock = 0; e.burn = K.burn; e.hitDone = false; f.ev('beam', { id: e.id }); }
      return;
    }
    hover(e, dt, 0.4);
    e.cd -= dt * f.pace * (e.elite ? 1.3 : 1);
    if (e.cd <= 0) {
      e.cd = K.every * (0.85 + 0.3 * f.rand());
      const [dx, dy] = toShip(f, e);
      e.bx = dx; e.by = dy; e.lock = K.lock;
      f.ev('lock', { id: e.id });
    }
  },
  miner(f, e, dt) {
    e.x += e.dir * 1.1 * dt;
    if (e.x < e.r + 0.2) e.dir = 1;
    if (e.x > FIELD.W - e.r - 0.2) e.dir = -1;
    e.cd -= dt * f.pace;
    if (e.cd <= 0) {
      e.cd = FOES.miner.every;
      if (e.made < FOES.miner.max + (e.elite ? 3 : 0) && f.mines.length < 24) {
        e.made++;
        f.mines.push({ x: e.x, y: e.y + e.r + 0.2, r: 0.3, mine: false, arm: 0.6 });
        f.ev('drop', { id: e.id });
      }
    }
  },
  carrier(f, e, dt) {
    hover(e, dt, 0.25);
    e.cd -= dt * f.pace;
    if (e.cd <= 0) {
      e.cd = FOES.carrier.every;
      const alive = f.foes.filter((q) => q.kind === 'midge' && q.from === e.id).length;
      for (let i = 0; i < 2 && alive + i < FOES.carrier.max; i++) {
        const m = f.addFoe('midge', e.x + (i ? 0.7 : -0.7), e.y + e.r * 0.8);
        m.from = e.id; m.warm = 0.3;
      }
      f.ev('spawn', { id: e.id });
    }
  },
  flagship(f, e, dt) {
    const K = FOES.flagship, left = e.hp / e.hpMax;
    const phase = left > 2 / 3 ? 0 : left > 1 / 3 ? 1 : 2;
    if (phase !== e.phase) { e.phase = phase; f.ev('phase', { id: e.id, n: phase }); }
    hover(e, dt, 0.3);
    const [gx, gy] = spin(e.fx, e.fy, (0.012 + 0.006 * phase) * (dt / STEP));
    e.fx = gx; e.fy = gy;
    cycle(f, e, K, dt, () => {
      const [dx, dy] = toShip(f, e);
      for (const k of [-0.3, 0, 0.3]) { const [ax, ay] = k ? spin(dx, dy, k) : [dx, dy]; shoot(f, e, ax, ay); }
      f.ev('fire', { id: e.id });
    });
    if (phase >= 1) {   // a beam too
      if (e.burn > 0) { e.burn -= dt; if (e.burn <= 0) e.burn = 0; }
      else if (e.lock > 0) { e.lock -= dt; if (e.lock <= 0) { e.lock = 0; e.burn = FOES.beamer.burn; e.hitDone = false; f.ev('beam', { id: e.id }); } }
      else { e.made -= dt; if (e.made <= -6) { e.made = 0; const [dx, dy] = toShip(f, e); e.bx = dx; e.by = dy; e.lock = FOES.beamer.lock; f.ev('lock', { id: e.id }); } }
    }
    if (phase === 2) {   // and midges
      e.hitCd -= dt;
      if (e.hitCd <= -5 && f.foes.filter((q) => q.kind === 'midge').length < 6) { e.hitCd = 0; const m = f.addFoe('midge', e.x, e.y + e.r + 0.3); m.warm = 0.3; f.ev('spawn', { id: e.id }); }
    }
  },
};

// Does the beam of e (from its centre along bx, by to the edge of the field) touch a circle at (x, y) of radius r?
export function beamTouches(e, x, y, r) {
  const px = x - e.x, py = y - e.y, along = px * e.bx + py * e.by;
  if (along < 0) return false;
  const side = px * e.by - py * e.bx;
  return (side < 0 ? -side : side) <= r + BEAM_W;
}
// where a beam ends: the edge of the field (for the drawing and the aim line of the bot)
export function beamEnd(e) {
  let t = 99;
  if (e.bx > 1e-9) t = Math.min(t, (FIELD.W - e.x) / e.bx); else if (e.bx < -1e-9) t = Math.min(t, -e.x / e.bx);
  if (e.by > 1e-9) t = Math.min(t, (FIELD.H - e.y) / e.by); else if (e.by < -1e-9) t = Math.min(t, -e.y / e.by);
  return [e.x + e.bx * t, e.y + e.by * t];
}
export { len };
