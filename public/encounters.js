// The kinds of fights. Each asks something else of the ship: a fleet — damage, the meteors — moving, a chase — a
// shield and a maneuver, the salvage — the pilot's greed, an elite and a boss — damage into one target.
// A kind is { init(f), update(f, dt), done(f), progress(f) (0..1) }; its state is plain data in f.enc.
// timed: true — it is won by lasting it out (whoever is left then stays behind).
import { LANES, TOP } from './base.js';
import { ENEMIES, POOLS } from './enemies.js';

export const FIGHT_TYPES = ['fleet', 'meteors', 'chase', 'salvage', 'elite', 'boss'];
export const threats = (f) => { let n = 0; for (const e of f.enemies) if (!e.dead && !e.gone && !ENEMIES[e.kind].neutral && !ENEMIES[e.kind].hazard) n++; return n; };
// the ships that hold a place (not what flies down)
export const holders = (f) => { let n = 0; for (const e of f.enemies) if (!e.dead && !e.gone && !e.fall && !ENEMIES[e.kind].neutral) n++; return n; };
const lanesShuffled = (f) => { const a = [0, 1, 2, 3, 4]; for (let i = a.length - 1; i > 0; i--) { const j = f.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// a wave bought for a budget out of the sector's kinds: ships take free places in the two top rows, gnats come in twos
export function wave(f, budget) {
  const pool = POOLS[Math.min(POOLS.length - 1, f.sector)];
  let left = budget, n = 0;
  while (left >= 1 && n < 6) {
    const cells = f.freeCells();
    const can = pool.filter((k) => ENEMIES[k].cost <= left && (k === 'gnat' || cells.length));
    if (!can.length) break;
    const kind = can[f.int(can.length)];
    left -= ENEMIES[kind].cost; n++;
    if (kind === 'gnat') {
      const lane = f.int(LANES), more = left >= 1 ? 1 : 0;
      left -= more;
      for (let i = 0; i <= more; i++) f.spawn('gnat', lane, TOP + 1 + i * 0.9);
      continue;
    }
    const top = cells.filter((c) => c[1] === TOP), from = ENEMIES[kind].top && top.length ? top : cells;
    const [lane, sy] = from[f.int(from.length)];
    f.spawn(kind, lane, TOP + 1.5, { sy });
  }
}
function rock(f) {
  const big = f.rand() < 0.3;
  f.spawn('rock', f.int(LANES), TOP + 1, { big, ore: !big && f.rand() < 0.4 });
}
// every `period` seconds (jittered)
const due = (f, c, key, dt, period) => { c[key] -= dt; if (c[key] > 0) return false; c[key] = period * (0.7 + 0.6 * f.rand()); return true; };

export const ENCOUNTERS = {
  // an empty field that never ends: for the checks (not one of FIGHT_TYPES)
  drill: { init(f) { f.enc = {}; }, update() {}, done: () => false, progress: () => 0 },
  // four waves; the next comes when this one is nearly gone, or after nine seconds
  fleet: {
    init(f) { f.enc = { i: 0, since: 99, waves: 4, budget: 7 + 1.5 * f.depth }; },
    update(f, dt) {
      const c = f.enc;
      c.since += dt;
      if (c.i >= c.waves || (c.i > 0 && holders(f) > 1 && c.since < 9)) return;
      wave(f, c.budget);
      if (c.i === c.waves - 1 && f.depth >= 2) { const top = f.freeCells().filter((q) => q[1] === TOP); if (top.length) f.spawn('carrier', top[0][0], TOP + 1.5, { sy: TOP }); }
      c.i++; c.since = 0;
      f.ev('wave', 2, TOP, { n: c.i, of: c.waves });
    },
    done: (f) => f.enc.i >= f.enc.waves && threats(f) === 0,
    progress: (f) => Math.max(0, f.enc.i - (threats(f) ? 0.5 : 0)) / f.enc.waves,
  },
  // rocks all the way: step out of their lanes or shoot the small ones (some carry ore)
  meteors: {
    timed: true,
    init(f) { f.enc = { T: 40, rock: 0.3, wave: 10 }; },
    update(f, dt) {
      const c = f.enc;
      if (f.t >= c.T) return;
      if (due(f, c, 'rock', dt, Math.max(0.4, 0.75 - 0.03 * f.depth))) rock(f);
      if (f.depth >= 2 && due(f, c, 'wave', dt, 10)) wave(f, 1 + 0.5 * f.depth);
    },
    done: (f) => f.t >= f.enc.T,
    progress: (f) => f.t / f.enc.T,
  },
  // run from a dreadnought: it lights the ship's lane and one beside it (both, deeper in) and a moment later fires
  // up them from below
  chase: {
    timed: true,
    init(f) { f.enc = { T: 40, fire: 2, rock: 1, wave: 8 }; },
    update(f, dt) {
      const c = f.enc;
      if (f.t >= c.T) return;
      if (due(f, c, 'fire', dt, Math.max(1.6, 2.6 - 0.08 * f.depth))) {
        const side = f.int(2) ? 1 : -1;
        for (const lane of [f.lane, f.lane + side, f.lane - side].filter((l) => l >= 0 && l < LANES).slice(0, f.depth >= 4 ? 3 : 2)) f.beam(lane, 0.9, { below: true });
      }
      if (due(f, c, 'rock', dt, 1.4)) rock(f);
      if (due(f, c, 'wave', dt, 11)) wave(f, 2 + 0.6 * f.depth);
    },
    done: (f) => f.t >= f.enc.T,
    progress: (f) => f.t / f.enc.T,
  },
  // wrecks full of scrap, and the enemy's reinforcements growing with every wave: stay as long as you dare
  // (f.leave() — the jump out — is the win)
  salvage: {
    init(f) {
      f.enc = { k: 0, wreck: 6, wave: 7 };
      for (const lane of lanesShuffled(f).slice(0, 3)) f.spawn('wreck', lane, TOP + 1, { sy: 3 + f.rand() * 1.5 });
    },
    canLeave: (f) => f.t > 4,
    update(f, dt) {
      const c = f.enc;
      if (due(f, c, 'wreck', dt, 6)) {
        const lane = lanesShuffled(f).find((l) => !f.enemies.some((e) => e.kind === 'wreck' && !e.dead && e.lane === l));
        if (lane !== undefined && f.enemies.filter((e) => e.kind === 'wreck' && !e.dead).length < 4) f.spawn('wreck', lane, TOP + 1, { sy: 3 + f.rand() * 1.5 });
      }
      if (due(f, c, 'wave', dt, 8)) { wave(f, 4 + 2 * c.k + f.depth); c.k++; f.ev('wave', 2, TOP, { n: c.k, of: 0 }); }
    },
    done: (f) => f.left,
    progress: () => 0,
  },
  // one strong ship; escorts come every twelve seconds (not while three of the last ones still stand)
  elite: {
    init(f) { f.enc = { wave: 1.5 }; f.spawn('ace', 2, TOP + 1.5, { sy: TOP, carries: f.carries }); },
    update(f, dt) { if (due(f, f.enc, 'wave', dt, 12) && f.boss() && holders(f) <= 3) wave(f, 3 + 0.7 * f.depth); },   // (the ace and up to two escorts)
    done: (f) => !f.boss(),
    progress: (f) => { const b = f.boss(); return b ? 1 - b.hp / b.hpMax : 1; },
  },
  // the boss: turrets first — a turret shot off fires no more — then the core
  boss: {
    init(f) {
      f.spawn('core', 2, TOP + 2, { sy: TOP });
      for (const lane of f.sector >= 2 ? [0, 1, 3, 4] : [0, 4]) f.spawn('turret', lane, TOP + 1.5, { sy: TOP - 1 });
      if (f.sector >= 1) f.spawn('lturret', 2, TOP + 1.5, { sy: TOP - 1 });
      let all = 0;
      for (const e of f.enemies) all += e.hpMax;
      f.enc = { all };
    },
    update() {},
    done: (f) => !f.boss(),
    progress: (f) => { let hp = 0; for (const e of f.enemies) if (!e.dead && (ENEMIES[e.kind].part || e.kind === 'core')) hp += e.hp; return 1 - hp / f.enc.all; },
  },
};
