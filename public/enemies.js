// The enemies: each kind moves and attacks in a way of its own (what the player has to do differs), and has a price
// in the threat budget of a fight (encounters.js). `scrap` is what a wreck drops, on average.
import { W, H, TAU, clamp, len } from './base.js';

const toStation = (e, dt, sp = 5.5) => {
  const dx = e.sx - e.x, dy = e.sy - e.y, d = len(dx, dy);
  if (d < 0.06) return true;
  const m = Math.min(d, sp * dt);
  e.x += (dx / d) * m; e.y += (dy / d) * m;
  return false;
};
const sway = (e, a = 0.6, w = 0.8) => { e.x = clamp(e.sx + Math.sin(e.t * w + e.ph) * a, 0.6, W - 0.6); };
// arrived at its station: from then on e.t runs
const stationed = (e, dt) => { if (!e.on) { e.on = toStation(e, dt); return false; } e.t += dt; return true; };

export const ENEMIES = {
  // flies down in a weaving line, does not shoot, rams
  gnat: { hp: 3, r: 0.32, cost: 1, scrap: 0.6, touch: 1, frail: true,
    init(f, e) { e.x0 = e.x; e.vy = -3.3; },
    tick(f, e, dt) {
      e.t += dt;
      e.x0 += clamp(f.ship.x - e.x0, -1, 1) * 0.5 * dt;
      const x = clamp(e.x0 + Math.sin(e.t * 2.4 + e.ph) * 1.1, 0.4, W - 0.4);
      e.vx = (x - e.x) / dt; e.x = x; e.y += e.vy * dt;
      if (e.y < -1) e.gone = true;
    } },
  // hangs above and fires single aimed shots
  gunner: { hp: 10, r: 0.42, cost: 3, scrap: 2,
    init(f, e) { e.cd = 0.8 + f.rand() * 1.2; },
    tick(f, e, dt) {
      if (!stationed(e, dt)) return;
      sway(e);
      e.cd -= dt * f.pace;
      if (e.cd <= 0) { e.n = (e.n || 0) + 1; e.cd = f.sector >= 1 && e.n % 2 ? 0.28 : 1.9; f.aimed(e, 5.6); }   // from the second sector on — in pairs
    } },
  // a slow fan of bullets downwards
  fan: { hp: 14, r: 0.5, cost: 4, scrap: 2.5,
    init(f, e) { e.cd = 1.2 + f.rand() * 1.5; },
    tick(f, e, dt) {
      if (!stationed(e, dt)) return;
      sway(e, 0.4, 0.6);
      e.cd -= dt * f.pace;
      if (e.cd <= 0) { e.cd = 2.6; f.fan(e, f.sector >= 1 ? 5 : 3, 0.3, 4.3); }
    } },
  // blinks, then throws itself at where the ship was
  kamikaze: { hp: 6, r: 0.36, cost: 3, scrap: 2, touch: 2, frail: true,
    init(f, e) { e.st = 0; e.w = 0.6 + f.rand() * 0.8; },
    tick(f, e, dt) {
      if (e.st === 0) { if (stationed(e, dt) && e.t > e.w) { e.st = 1; e.t = 0; f.ev('arm', e.x, e.y); } return; }
      e.t += dt;
      if (e.st === 1) {
        e.arm = true;
        if (e.t < 0.7) return;
        const dx = f.ship.x - e.x, dy = f.ship.y - e.y, d = len(dx, dy) || 1;
        e.vx = (dx / d) * 14; e.vy = (dy / d) * 14; e.st = 2;
      }
      e.x += e.vx * dt; e.y += e.vy * dt;
      if (e.y < -1 || e.x < -1 || e.x > W + 1 || e.y > H + 4) e.gone = true;
    } },
  // a shield in front: shots, beams and drones stop at it; it opens only to fire. Blasts and the ram go through.
  shielder: { hp: 16, r: 0.5, cost: 5, scrap: 3,
    init(f, e) { e.c = f.rand() * 2; e.guard = true; e.shots = 0; },
    tick(f, e, dt) {
      if (!stationed(e, dt)) return;
      sway(e, 0.5, 0.5);
      e.c += dt;
      const c = e.c % 4.2;
      e.guard = c < 2.7;
      if (e.guard) { e.shots = 0; return; }
      if (e.shots < 3 && c > 2.9 + e.shots * 0.4) { e.shots++; f.aimed(e, 5.8); }
    } },
  // crosses the field and leaves mines behind
  miner: { hp: 12, r: 0.45, cost: 4, scrap: 2.5,
    init(f, e) { e.dir = e.x < W / 2 ? 1 : -1; e.cd = 0.6; e.y = e.sy; e.vx = 0; },
    tick(f, e, dt) {
      e.t += dt;
      e.x += e.dir * 1.7 * dt;
      if ((e.dir > 0 && e.x > W - 0.8) || (e.dir < 0 && e.x < 0.8)) e.dir = -e.dir;
      e.cd -= dt * f.pace;
      if (e.cd <= 0 && e.x > 0.5 && e.x < W - 0.5) { e.cd = 1.5; f.spawn('mine', e.x, e.y - 0.4); }
    } },
  // drifts down; bursts when touched or shot, and the burst sets off its neighbours
  mine: { hp: 1, r: 0.3, cost: 0, scrap: 0, hazard: true,
    init(f, e) { e.vy = -1; },
    tick(f, e, dt) { e.t += dt; e.y += e.vy * dt; if (e.y < -1) e.gone = true; },
    dead(f, e) { f.mineBoom(e); } },
  // a line through the whole field: a second of warning, then the beam
  sniper: { hp: 10, r: 0.42, cost: 5, scrap: 3,
    init(f, e) { e.cd = 1.5 + f.rand() * 1.5; },
    tick(f, e, dt) {
      if (!stationed(e, dt)) return;
      sway(e, 0.3, 0.4);
      e.cd -= dt * f.pace;
      if (e.cd <= 0) { e.cd = 3.2; f.laser(f.ship.x, 0.33, 1, 0.28, e); }
    } },
  // big; lets gnats out
  carrier: { hp: 90, r: 1.2, cost: 12, scrap: 8, big: true,
    init(f, e) { e.cd = 2; e.sx = W / 2; },
    tick(f, e, dt) {
      if (!stationed(e, dt)) return;
      e.x = W / 2 + Math.sin(e.t * 0.35) * 2.2;
      e.cd -= dt * f.pace;
      if (e.cd > 0) return;
      e.cd = 4.6;
      let mine = 0;
      for (const q of f.enemies) if (q.kind === 'gnat' && !q.dead) mine++;
      if (mine < 6) for (const side of [-1, 1]) f.spawn('gnat', e.x + side * 0.9, e.y - 0.6);
    } },
  // a rock: the big ones split; an ore rock drops scrap. Nobody's side: it hurts whoever it meets.
  rock: { hp: 2, r: 0.35, cost: 0, scrap: 0, neutral: true,
    init(f, e) {
      const size = e.size || 1;
      e.size = size; e.r = [0, 0.36, 0.6, 0.9][size]; e.hp = e.hpMax = [0, 2, 5, 10][size]; e.touch = size > 1 ? 2 : 1;
      e.vx = e.vx ?? (f.rand() - 0.5) * 1.2; e.vy = e.vy ?? -(2.6 + f.rand() * 1.8); e.spin = (f.rand() - 0.5) * 3;
    },
    tick(f, e, dt) {
      e.t += dt; e.x += e.vx * dt; e.y += e.vy * dt;
      if (e.y < -1.5 || e.x < -2 || e.x > W + 2) e.gone = true;
    },
    dead(f, e) {
      if (e.ore) f.drop(e.x, e.y, 2 + e.size);
      if (e.size > 1) for (const side of [-1, 1]) f.spawn('rock', e.x + side * e.r * 0.4, e.y, { size: e.size - 1, vx: e.vx + side * (0.8 + f.rand() * 0.8), vy: e.vy * (0.9 + f.rand() * 0.3), ore: false });
    } },
  // a drifting container full of scrap; harmless
  wreck: { hp: 8, r: 0.55, cost: 0, scrap: 7, neutral: true, soft: true, loot: true,
    init(f, e) { e.vy = -0.9; },
    tick(f, e, dt) {
      e.t += dt;
      if (e.y > e.sy) e.y += e.vy * dt;
      e.x = clamp(e.sx + Math.sin(e.t * 0.5 + e.ph) * 0.5, 0.6, W - 0.6);
    } },
  // an elite ship: three attacks in turn, faster when it is half dead; carries the module it will drop
  ace: { hp: 120, r: 0.85, cost: 0, scrap: 12, big: true, elite: true,
    init(f, e) { e.cd = 1.5; e.p = 0; e.sx = W / 2; e.sy = 12.2; },
    tick(f, e, dt) {
      if (!stationed(e, dt)) return;
      e.x = W / 2 + Math.sin(e.t * 0.6) * 3;
      e.cd -= dt * f.pace;
      if (e.cd > 0) return;
      const p = e.p % 4;
      e.p++;
      e.cd = p === 0 ? 0.3 : e.hp < e.hpMax / 2 ? 1.3 : 1.9;   // (the aimed three comes twice in a row)
      if (p < 2) f.fan(e, 3, 0.16, 6);
      else if (p === 2) f.fan(e, 7 + 2 * f.sector, 0.25, 4.2, -Math.PI / 2);
      else { f.aimed(e, 6); for (const side of [-1, 1]) f.spawn('gnat', e.x + side * 0.8, e.y - 0.4); }
    } },
  // the boss: a core that nothing hurts while its turrets stand
  core: { hp: 200, r: 1.3, cost: 0, scrap: 20, big: true, boss: true,
    init(f, e) { e.cd = 2; e.cd2 = 3; e.cd3 = 4; e.ang = 0; e.armor = true; e.sx = W / 2; e.sy = 13.3; },
    tick(f, e, dt) {
      if (!stationed(e, dt, 3)) return;
      let turrets = 0;
      for (const q of f.enemies) if (ENEMIES[q.kind].part && !q.dead) turrets++;
      if (e.armor && turrets === 0) { e.armor = false; f.ev('open', e.x, e.y); }
      e.cd -= dt * f.pace; e.cd2 -= dt; e.cd3 -= dt;
      if (e.armor) {   // behind its turrets: a slow fan, and gnats in the last sector
        if (e.cd <= 0) { e.cd = 2.8; e.ang += 0.21; f.fan(e, 5, 0.42, 3.8, -Math.PI / 2 + Math.sin(e.ang * 3) * 0.3); }
        if (f.sector >= 2 && e.cd2 <= 0) {
          e.cd2 = 8;
          let gnats = 0;
          for (const q of f.enemies) if (q.kind === 'gnat' && !q.dead) gnats++;
          if (gnats < 4) for (const side of [-1, 1]) f.spawn('gnat', e.x + side * 2.6, e.y - 0.8);
        }
        return;
      }
      if (e.cd <= 0) { e.cd = 1.15; e.ang += 0.21; f.fan(e, 6 + f.sector, 0.33, 4.2, -Math.PI / 2 + Math.sin(e.ang * 3) * 0.3); }
      if (e.cd2 <= 0) { e.cd2 = 2.7; f.fan(e, 3, 0.14, 6.2); }
      if (e.hp < e.hpMax * 0.5 && e.cd3 <= 0) { e.cd3 = 3.2; f.laser(f.ship.x, 0.33, 1, 0.28, e); }
    } },
  turret: { hp: 40, r: 0.5, cost: 0, scrap: 4, part: true,
    init(f, e) { e.cd = 1 + f.rand() * 1.5; e.n = 0; },
    tick(f, e, dt) {
      if (!stationed(e, dt, 3)) return;
      e.cd -= dt * f.pace;
      if (e.cd > 0) return;
      f.aimed(e, 5.8);
      e.n++;
      e.cd = e.n % 3 ? 0.28 : 2.2;
    } },
  lturret: { hp: 45, r: 0.5, cost: 0, scrap: 4, part: true,
    init(f, e) { e.cd = 3; },
    tick(f, e, dt) {
      if (!stationed(e, dt, 3)) return;
      e.cd -= dt * f.pace;
      if (e.cd <= 0) { e.cd = 4.2; f.laser(f.ship.x, 0.33, 1.1, 0.28, e); }
    } },
};
export const ENEMY_KINDS = Object.keys(ENEMIES);
// who a fight of a sector is made of: the later sectors add kinds
export const POOLS = [['gnat', 'gunner', 'fan', 'kamikaze'], ['gnat', 'gunner', 'fan', 'kamikaze', 'shielder', 'miner'], ['gnat', 'gunner', 'fan', 'kamikaze', 'shielder', 'miner', 'sniper']];
