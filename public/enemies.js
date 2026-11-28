// The enemies. A ship of the enemy holds a place in the two top rows and fires down its own lane: to hit it the ship
// has to stand under it, and to step aside when it lights up (e.arm — a moment before the shot). Each kind is a
// habit of its own; what flies down at the ship has `fall` (rows a second). `cost` is the price in the threat budget
// of a fight (encounters.js), `scrap` what the wreck drops.
import { LANES } from './base.js';

// arrived at its place? (it flies in from above)
const arrive = (e, dt) => { if (e.on) return true; e.y = Math.max(e.sy, e.y - 4 * dt); e.on = e.y <= e.sy; return false; };
// the charge before a shot: true on the step it fires; e.arm — it is about to (for `warn` seconds)
function charge(f, e, dt, period, warn) {
  e.cd -= dt * f.pace;
  e.arm = e.cd <= warn;
  if (e.cd > 0) return false;
  e.cd = period; e.arm = false;
  return true;
}
// every `period` seconds
const every = (f, e, dt, key, period) => { e[key] = (e[key] ?? period) - dt * f.pace; if (e[key] > 0) return false; e[key] = period; return true; };
const count = (f, kind) => { let n = 0; for (const q of f.enemies) if (q.kind === kind && !q.dead && !q.gone) n++; return n; };
const toShip = (f, e) => Math.sign(f.lane - e.lane);

export const ENEMIES = {
  // flies down its lane; rams
  gnat: { hp: 2, cost: 1, scrap: 1, touch: 1,
    init(f, e) { e.fall = 1.8; } },
  // a shot down its lane every two seconds
  gunner: { hp: 6, cost: 3, scrap: 3,
    init(f, e) { e.cd = 0.9 + f.rand() * 1.2; },
    tick(f, e, dt) { if (arrive(e, dt) && charge(f, e, dt, 2, 0.45)) f.bullet(e.lane, e.y - 0.4); } },
  // three lanes at once: its own and both beside
  fan: { hp: 9, cost: 4, scrap: 4,
    init(f, e) { e.cd = 1.2 + f.rand() * 1.5; },
    tick(f, e, dt) { if (arrive(e, dt) && charge(f, e, dt, 3.2, 0.55)) for (const d of [-1, 0, 1]) if (e.lane + d >= 0 && e.lane + d < LANES) f.bullet(e.lane + d, e.y - 0.4); } },
  // slides over to the ship's lane, lights up, and throws itself down it
  kamikaze: { hp: 4, cost: 3, scrap: 2, touch: 2,
    init(f, e) { e.st = 0; e.w = 0.7; },
    tick(f, e, dt) {
      if (!arrive(e, dt) || e.st === 2) return;
      e.w -= dt * f.pace;
      if (e.w > 0) return;
      if (e.st === 0) { if (e.lane !== f.lane && f.shift(e, toShip(f, e))) e.w = 0.22; else { e.st = 1; e.w = 0.6; e.arm = true; } return; }   // (blocked on the way: it dives from where it is)
      e.st = 2; e.fall = 9;
    } },
  // behind a shield that stops shots, the beam and drones; opens it only to fire. Blasts go through. Follows the ship.
  shielder: { hp: 10, cost: 5, scrap: 5,
    init(f, e) { e.cd = 1.5 + f.rand() * 1.5; e.guard = true; e.open = 0; e.burst = 0; },
    tick(f, e, dt) {
      if (!arrive(e, dt)) return;
      if (every(f, e, dt, 'mv', 1.8) && e.cd > 1) f.shift(e, toShip(f, e));
      if (e.burst > 0) { e.burst -= dt * f.pace; if (e.burst <= 0) f.bullet(e.lane, e.y - 0.4); }
      if (e.open > 0) e.open -= dt * f.pace;
      if (charge(f, e, dt, 3.4, 0.6)) { f.bullet(e.lane, e.y - 0.4); e.burst = 0.3; e.open = 0.7; }
      e.guard = !e.arm && e.open <= 0;
    } },
  // goes from side to side and leaves mines that fly down
  miner: { hp: 7, cost: 4, scrap: 4,
    init(f, e) { e.dir = f.int(2) ? 1 : -1; },
    tick(f, e, dt) {
      if (!arrive(e, dt)) return;
      if (every(f, e, dt, 'mv', 1.2) && !f.shift(e, e.dir)) { e.dir = -e.dir; f.shift(e, e.dir); }
      if (every(f, e, dt, 'drop', 2.4)) f.spawn('emine', e.lane, e.y - 0.5);
    } },
  // a mine: flies down; shot, it bursts and hits whoever is next to it
  emine: { hp: 1, cost: 0, scrap: 0, touch: 2, hazard: true,
    init(f, e) { e.fall = 1.3; },
    dead(f, e) {
      f.ev('boom', e.lane, e.y, { k: 'emine' });
      for (const q of [...f.enemies]) if (!q.dead && q !== e && Math.abs(q.lane - e.lane) <= 1 && Math.abs(q.y - e.y) <= 1) f.hurt(q, 3, 'blast');
    } },
  // comes over to the ship's lane, lights the whole lane up, and a second later fires down it through the shield
  sniper: { hp: 6, cost: 5, scrap: 5, top: true,
    init(f, e) { e.cd = 2.5 + f.rand() * 1.5; e.lit = false; },
    tick(f, e, dt) {
      if (!arrive(e, dt)) return;
      if (e.cd > 1.5 && every(f, e, dt, 'mv', 0.5)) f.shift(e, toShip(f, e));
      if (!e.lit && e.cd <= 0.9) { e.lit = true; f.beam(e.lane, 0.9 / f.pace, { pierce: true, owner: e.id }); }
      if (charge(f, e, dt, 4.4, 0.9)) e.lit = false;
    } },
  // big; lets gnats out
  carrier: { hp: 30, cost: 10, scrap: 8, big: true, top: true,
    init(f, e) { e.dir = f.int(2) ? 1 : -1; },
    tick(f, e, dt) {
      if (!arrive(e, dt)) return;
      if (every(f, e, dt, 'mv', 3) && !f.shift(e, e.dir)) e.dir = -e.dir;
      if (every(f, e, dt, 'bay', 3.6) && count(f, 'gnat') < 5) f.spawn('gnat', e.lane, e.y - 0.8);
    } },
  // a rock. A big one hits harder and no shot breaks it — only a blast: step out of its lane. An ore rock drops
  // scrap. Nobody's side.
  rock: { hp: 2, cost: 0, scrap: 0, touch: 1, neutral: true,
    init(f, e) { e.fall = 2.2 + f.rand(); if (e.big) { e.hp = e.hpMax = 6; e.touch = 2; e.guard = true; } },
    dead(f, e) { if (e.ore) f.drop(e.lane, e.y, e.big ? 5 : 3); } },
  // a drifting container full of scrap; harmless, but it stands in the lane
  wreck: { hp: 8, cost: 0, scrap: 6, neutral: true, soft: true, loot: true,
    tick(f, e, dt) { arrive(e, dt); } },
  // an elite ship: follows the ship's lane; a shot, a fan, a pair of gnats in turn
  ace: { hp: 60, cost: 0, scrap: 12, big: true, elite: true,
    init(f, e) { e.cd = 1.5; e.p = 0; },
    tick(f, e, dt) {
      if (!arrive(e, dt)) return;
      if (every(f, e, dt, 'mv', 0.9) && !e.arm) f.shift(e, toShip(f, e));
      if (!charge(f, e, dt, e.hp < e.hpMax / 2 ? 1.3 : 1.7, 0.45)) return;
      const p = e.p++ % 3;
      if (p === 0) f.bullet(e.lane, e.y - 0.5);
      else if (p === 1) { for (const d of [-1, 0, 1]) if (e.lane + d >= 0 && e.lane + d < LANES) f.bullet(e.lane + d, e.y - 0.5); }
      else if (count(f, 'gnat') < 4) for (const d of [-1, 1]) if (e.lane + d >= 0 && e.lane + d < LANES) f.spawn('gnat', e.lane + d, e.y - 0.6);
    } },
  // the boss: a core that nothing hurts while its turrets stand; it fires odd lanes and even in turn, and once open —
  // faster, with a line of fire on the ship's lane now and then
  core: { hp: 70, cost: 0, scrap: 15, big: true, boss: true,
    init(f, e) { e.armor = true; e.cd = 2.5; e.p = 0; },
    tick(f, e, dt) {
      if (!arrive(e, dt)) return;
      if (e.armor) {
        let parts = 0;
        for (const q of f.enemies) if (ENEMIES[q.kind].part && !q.dead) parts++;
        if (!parts) { e.armor = false; f.ev('open', e.lane, e.y); }
        if (f.sector >= 2 && every(f, e, dt, 'bay', 5) && count(f, 'gnat') < 3) f.spawn('gnat', f.int(LANES), e.y - 1.2);
      }
      if (!charge(f, e, dt, e.armor ? 2.8 : 1.6, 0.5)) return;
      const p = e.p++;
      // odd lanes and even in turn — and the ship's own every time: no lane is safe for good, two are always free
      const lanes = p % 2 ? [1, 3] : [0, 2, 4];
      if (!lanes.includes(f.lane)) lanes.push(f.lane);
      for (const lane of lanes) f.bullet(lane, e.y - 0.7);
      if (!e.armor && p % 3 === 2) f.beam(f.lane, 0.9 / f.pace, { owner: e.id });
    } },
  turret: { hp: 16, cost: 0, scrap: 4, part: true,
    init(f, e) { e.cd = 1 + 0.5 * e.lane; },
    tick(f, e, dt) { if (arrive(e, dt) && charge(f, e, dt, 2.3, 0.45)) f.bullet(e.lane, e.y - 0.4); } },
  lturret: { hp: 18, cost: 0, scrap: 4, part: true,
    init(f, e) { e.cd = 3; e.lit = false; },
    tick(f, e, dt) {
      if (!arrive(e, dt)) return;
      if (!e.lit && e.cd <= 0.9) { e.lit = true; f.beam(e.lane, 0.9 / f.pace, { pierce: true, owner: e.id }); }
      if (charge(f, e, dt, 4, 0.9)) e.lit = false;
    } },
};
export const ENEMY_KINDS = Object.keys(ENEMIES);
// who a fight of a sector is made of: the later sectors add kinds
export const POOLS = [['gnat', 'gunner', 'fan', 'kamikaze'], ['gnat', 'gunner', 'fan', 'kamikaze', 'shielder', 'miner'], ['gnat', 'gunner', 'fan', 'kamikaze', 'shielder', 'miner', 'sniper']];
