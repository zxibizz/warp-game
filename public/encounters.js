// The kinds of fights. Each asks something else of the ship: a fleet — a weapon for a crowd, the meteors — moving,
// a chase — a shield and a maneuver, the salvage — the pilot's greed, an elite — damage into one target.
// A fight is { update(f, dt), done(f), progress(f) }: what comes when, when it is won, how far along it is (0..1);
// timed: true — it is won by lasting it out (whoever is left then stays behind, core.js win()).
import { W, H } from './base.js';
import { ENEMIES, POOLS } from './enemies.js';

export const FIGHT_TYPES = ['fleet', 'meteors', 'chase', 'salvage', 'elite', 'boss'];
const threats = (f) => { let n = 0; for (const e of f.enemies) if (!e.dead && !ENEMIES[e.kind].neutral && !ENEMIES[e.kind].hazard) n++; return n; };

// a wave bought for a budget out of the sector's kinds; the stations spread over the top of the field
export function wave(f, budget) {
  const pool = POOLS[Math.min(POOLS.length - 1, f.sector)];
  const spots = [];
  for (const y of [10.2, 11.7, 13.2]) for (const x of [1.3, 2.9, 4.5, 6.1, 7.7]) spots.push([x + (f.rand() - 0.5) * 0.5, y + (f.rand() - 0.5) * 0.4]);
  let n = 0, left = budget;
  while (left >= 1 && n < 9) {
    const can = pool.filter((k) => ENEMIES[k].cost <= left);
    const kind = can[Math.floor(f.rand() * can.length)];
    left -= ENEMIES[kind].cost; n++;
    if (kind === 'gnat') {   // gnats come three in a line, for the price of what is left
      const x = 1 + f.rand() * (W - 2), more = Math.min(2, Math.floor(left));
      left -= more;
      for (let i = 0; i <= more; i++) f.spawn('gnat', x, H + 1.5 + i * 0.9, { ph: f.rand() * 6 });
      continue;
    }
    const [sx, sy] = spots.splice(Math.floor(f.rand() * spots.length), 1)[0];
    if (kind === 'miner') f.spawn('miner', f.rand() < 0.5 ? -1 : W + 1, sy, { sy });
    else f.spawn(kind, sx, H + 1.5 + f.rand() * 1.5, { sx, sy: kind === 'sniper' ? 13.4 + f.rand() : sy });
  }
}
const rock = (f, ore, big = 0.15) => {
  const r = f.rand(), size = r < big ? 3 : r < big + 0.35 ? 2 : 1;
  f.spawn('rock', 0.5 + f.rand() * (W - 1), H + 1.5, { size, ore });
};

export const ENCOUNTERS = {
  // waves of fighters, a carrier at the end; the next wave comes when this one is nearly gone
  fleet(f) {
    const waves = 5, budget = 12 + 2.4 * f.depth;
    let i = 0, wait = 0.8, since = 0;
    return {
      update(f, dt) {
        since += dt; wait -= dt;
        if (i >= waves || wait > 0 || (threats(f) > 1 && since < 14)) return;
        wave(f, budget);
        if (i === waves - 1 && f.depth >= 1) f.spawn('carrier', W / 2, H + 2, { sy: 12.6 });
        i++; since = 0; wait = 1.5;
        f.ev('wave', W / 2, H, { n: i, of: waves });
      },
      done: (f) => i >= waves && threats(f) === 0,
      progress: (f) => (i - (threats(f) ? 0.5 : 0)) / waves,
    };
  },
  // fly through: rocks all the way, some of them with ore
  meteors(f) {
    const T = 45, every = Math.max(0.2, 0.4 - 0.02 * f.depth);
    let next = 0.5, gn = 9;
    return {
      update(f, dt) {
        if (f.t > T) return;
        next -= dt;
        if (next <= 0) { next = every * (0.6 + f.rand() * 0.8); rock(f, f.rand() < 0.22); }
        if (f.depth < 2) return;
        gn -= dt;
        if (gn <= 0) { gn = 9; wave(f, 2 + f.depth); }
      },
      timed: true,
      done: (f) => f.t > T,
      progress: (f) => f.t / T,
    };
  },
  // run from a dreadnought: it fires up the field from below (a lane lights up first), wrecks and fighters come ahead
  chase(f) {
    const T = 50;
    let lane = 2.5, next = 1, wv = 5;
    f.bounds.y0 = 3;
    f.ship.y = f.ship.ty = 4;
    return {
      chaser: true, timed: true,
      update(f, dt) {
        if (f.t > T) return;
        lane -= dt; next -= dt; wv -= dt;
        if (lane <= 0) {
          lane = Math.max(1.2, 2 - 0.05 * f.depth);
          f.laser(f.ship.x + (f.rand() - 0.5) * 1.6, 0.7, 1.15, 0.4, null);
          if (f.depth >= 4) f.laser(f.rand() * W, 0.7, 1.15, 0.4, null);
        }
        if (next <= 0) { next = 0.7 * (0.6 + f.rand() * 0.8); rock(f, false, 0.08); }
        if (wv <= 0) { wv = 9; wave(f, 4 + 1.5 * f.depth); }
      },
      done: (f) => f.t > T,
      progress: (f) => f.t / T,
    };
  },
  // wrecks full of scrap, and the enemy's reinforcements growing with every wave: stay as long as you dare
  // (f.leave() — the jump out — is the win)
  salvage(f) {
    let wreck = 0.3, wv = 8, k = 0, n = 0;
    return {
      canLeave: (f) => f.t > 5,
      update(f, dt) {
        wreck -= dt; wv -= dt;
        let alive = 0;
        for (const e of f.enemies) if (e.kind === 'wreck' && !e.dead) alive++;
        if (wreck <= 0 && alive < 5) { wreck = n < 4 ? 0.7 : 6; n++; const sx = 1 + f.rand() * (W - 2); f.spawn('wreck', sx, H + 1.5, { sx, sy: 7.5 + f.rand() * 5 }); }
        if (wv <= 0) { wv = 8; wave(f, 5 + 4 * k + 2 * f.depth); k++; f.ev('wave', W / 2, H, { n: k, of: 0 }); }
      },
      done: (f) => f.left,
      progress: () => 0,
    };
  },
  // one strong ship and a few escorts
  elite(f) {
    let wv = 6;
    f.spawn('ace', W / 2, H + 2, { carries: f.carries });
    return {
      update(f, dt) { wv -= dt; if (wv <= 0 && f.boss()) { wv = 14; wave(f, 3 + f.depth); } },
      done: (f) => !f.boss(),
      progress: (f) => { const b = f.boss(); return b ? 1 - b.hp / b.hpMax : 1; },
    };
  },
  // the boss: turrets first — a turret shot off fires no more — then the core
  boss(f) {
    f.spawn('core', W / 2, H + 3);
    f.spawn('turret', 1.7, H + 2, { sx: 1.7, sy: 12.2 });
    f.spawn('turret', W - 1.7, H + 2, { sx: W - 1.7, sy: 12.2 });
    if (f.sector >= 1) f.spawn('lturret', W / 2, H + 1.5, { sx: W / 2, sy: 11.6 });
    if (f.sector >= 2) { f.spawn('turret', 3.1, H + 2, { sx: 3.1, sy: 11.4 }); f.spawn('turret', W - 3.1, H + 2, { sx: W - 3.1, sy: 11.4 }); }
    let all = 0;
    for (const e of f.enemies) all += e.hpMax;   // (the core and its turrets: nothing else is there yet)
    return {
      update() {},
      done: (f) => !f.boss(),
      progress: (f) => { let hp = 0; for (const e of f.enemies) if (!e.dead && (ENEMIES[e.kind].part || e.kind === 'core')) hp += e.hp; return 1 - hp / all; },
    };
  },
};
