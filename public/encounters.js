// The kinds of fights. Each asks something else of the ship: a fleet — damage, the meteors — moving, a chase — a
// shield and a maneuver, the salvage — the pilot's greed, an elite and a boss — damage into one target.
// A kind is { init(f), update(f) (after every turn of the enemy), plan(f) (before the ship's turn), done(f),
// progress(f) (0..1) }; its state is plain data in f.enc. timed: true — it is won by lasting it out.
import { LANES, TOP } from './base.js';
import { ENEMIES, POOLS } from './enemies.js';

export const FIGHT_TYPES = ['fleet', 'meteors', 'chase', 'salvage', 'elite', 'boss'];
export const threats = (f) => { let n = 0; for (const e of f.enemies) if (!e.dead && !e.gone && !ENEMIES[e.kind].neutral && !ENEMIES[e.kind].hazard) n++; return n; };
const holders = (f) => { let n = 0; for (const e of f.enemies) if (!e.dead && !e.gone && !ENEMIES[e.kind].speed && !ENEMIES[e.kind].neutral) n++; return n; };
const lanesShuffled = (f) => { const a = [0, 1, 2, 3, 4]; for (let i = a.length - 1; i > 0; i--) { const j = f.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// a wave bought for a budget out of the sector's kinds: ships take free places in the two top rows, gnats come in twos
export function wave(f, budget) {
  const pool = POOLS[Math.min(POOLS.length - 1, f.sector)];
  let left = budget, n = 0;
  while (left >= 1 && n < 6) {
    const cells = f.freeCells();
    const can = pool.filter((k) => ENEMIES[k].cost <= left && (ENEMIES[k].speed || cells.length));
    if (!can.length) break;
    const kind = can[f.int(can.length)];
    left -= ENEMIES[kind].cost; n++;
    if (kind === 'gnat') {
      const lane = f.int(LANES), more = left >= 1 ? 1 : 0;
      left -= more;
      for (let i = 0; i <= more; i++) f.spawn('gnat', lane, 3 + i);
      continue;
    }
    const top = cells.filter((c) => c[1] === TOP), from = ENEMIES[kind].top && top.length ? top : cells;
    const [lane, row] = from[f.int(from.length)];
    f.spawn(kind, lane, row);
  }
}
function rocks(f, n, row = TOP) {
  for (const lane of lanesShuffled(f).slice(0, n)) { const big = f.rand() < 0.35; f.spawn('rock', lane, row, { big, ore: !big && f.rand() < 0.4 }); }
}

export const ENCOUNTERS = {
  // an empty field that never ends: for the checks (not one of FIGHT_TYPES)
  drill: { init(f) { f.enc = {}; }, update() {}, done: () => false, progress: () => 0 },
  // Waves by the clock, every second turn, whether the last one is beaten or not: whoever only dodges soon has
  // several guns on its lane and both lanes beside it under fire. The pace is the ship's own: about as much hull
  // arrives a turn as it can shoot.
  fleet: {
    init(f) { f.enc = { i: 1, since: 0, waves: 3, budget: 8 + 1.7 * f.depth }; wave(f, f.enc.budget); },
    update(f) {
      const c = f.enc;
      c.since++;
      if (c.i >= c.waves || (holders(f) > 0 && c.since < 2)) return;
      wave(f, c.budget);
      if (c.i === c.waves - 1 && f.depth >= 2 && f.freeCells().length) { const top = f.freeCells().filter((q) => q[1] === TOP); if (top.length) f.spawn('carrier', ...top[f.int(top.length)]); }
      c.i++; c.since = 0;
      f.ev('wave', 2, TOP, { n: c.i, of: c.waves });
    },
    done: (f) => f.enc.i >= f.enc.waves && threats(f) === 0,
    progress: (f) => (f.enc.i - (threats(f) ? 0.5 : 0)) / f.enc.waves,
  },
  // rocks all the way, two rows a turn: step out of their lanes or shoot them (some carry ore)
  meteors: {
    timed: true,
    init(f) { f.enc = { t: 0, T: 8 + f.sector }; rocks(f, 2, 4); rocks(f, 2, TOP); },
    update(f) {
      const c = f.enc;
      c.t++;
      if (c.t >= c.T) return;
      rocks(f, 2 + (f.rand() < 0.3 + 0.05 * f.depth ? 1 : 0));
      if (f.depth >= 2 && c.t % 3 === 0) wave(f, 1 + 0.6 * f.depth);
    },
    done: (f) => f.enc.t >= f.enc.T,
    progress: (f) => f.enc.t / f.enc.T,
  },
  // run from a dreadnought: every turn it lights the ship's lane and one next to it (both, deeper in) and fires up
  // them
  chase: {
    timed: true, chaser: true,
    init(f) { f.enc = { t: 0, T: 8 + f.sector }; rocks(f, 1, 4); },
    plan(f) {   // (its own lanes, whoever else has aimed: the ship's, one beside it, deeper in — both)
      const side = f.turn % 2 ? 1 : -1;
      const lanes = [f.lane, f.lane + side, f.lane - side].filter((l) => l >= 0 && l < LANES).slice(0, f.depth >= 4 ? 3 : 2);
      f.marks.push({ lanes, dmg: 1, delay: 0 });
    },
    update(f) {
      const c = f.enc;
      c.t++;
      if (c.t >= c.T) return;
      rocks(f, 1);
      if (c.t % 3 === 0) wave(f, 2 + 0.8 * f.depth);
    },
    done: (f) => f.enc.t >= f.enc.T,
    progress: (f) => f.enc.t / f.enc.T,
  },
  // wrecks full of scrap, and the enemy's reinforcements growing with every wave: stay as long as you dare
  // (f.leave() — the jump out — is the win)
  salvage: {
    init(f) { f.enc = { t: 0, k: 0 }; for (const lane of lanesShuffled(f).slice(0, 3)) f.spawn('wreck', lane, 3 + f.int(2)); },
    canLeave: (f) => f.enc.t >= 1,
    update(f) {
      const c = f.enc;
      c.t++;
      let wrecks = 0;
      for (const e of f.enemies) if (e.kind === 'wreck' && !e.dead) wrecks++;
      if (c.t % 2 === 0 && wrecks < 4) {
        const lane = lanesShuffled(f).find((l) => !f.enemies.some((e) => e.kind === 'wreck' && !e.dead && e.lane === l));
        if (lane !== undefined) f.spawn('wreck', lane, 3 + f.int(2));
      }
      if (c.t % 2 === 0) { wave(f, 4 + 2 * c.k + f.depth); c.k++; f.ev('wave', 2, TOP, { n: c.k, of: 0 }); }
    },
    done: (f) => f.left,
    progress: () => 0,
  },
  // one strong ship; escorts come every fourth turn (not while three of the last ones still stand: a fight where the
  // ship only dodges must not grow without end)
  elite: {
    init(f) { f.enc = { t: 0 }; f.spawn('ace', 2, TOP, { carries: f.carries }); wave(f, 3 + 0.8 * f.depth); },
    update(f) { const c = f.enc; c.t++; if (c.t % 4 === 0 && f.boss() && holders(f) <= 3) wave(f, 3 + 0.8 * f.depth); },
    done: (f) => !f.boss(),
    progress: (f) => { const b = f.boss(); return b ? 1 - b.hp / b.hpMax : 1; },
  },
  // the boss: turrets first — a turret shot off fires no more — then the core
  boss: {
    init(f) {
      f.spawn('core', 2, TOP);
      f.spawn('turret', 0, TOP - 1); f.spawn('turret', LANES - 1, TOP - 1);
      if (f.sector >= 1) f.spawn('lturret', 2, TOP - 1);
      if (f.sector >= 2) { f.spawn('turret', 1, TOP - 1); f.spawn('turret', 3, TOP - 1); }
      let all = 0;
      for (const e of f.enemies) all += e.hpMax;
      f.enc = { all };
    },
    update() {},
    done: (f) => !f.boss(),
    progress: (f) => { let hp = 0; for (const e of f.enemies) if (!e.dead && (ENEMIES[e.kind].part || e.kind === 'core')) hp += e.hp; return 1 - hp / f.enc.all; },
  },
};
