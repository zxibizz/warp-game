// The kinds of fights. Each asks something else of a dash:
// - patrol: waves of the sector's enemies;
// - asteroids: a field full of rocks to bounce off (some of them ore: ram it for scrap), fewer enemies;
// - swarm: midges in numbers and, later, carriers that let out more;
// - minefield: mines scattered over the field — a dash sets them off harmlessly, and they hurt the enemies around;
// - elite: one strong enemy with an escort (it carries a module);
// - boss: the flagship, a ring of shield with a gap that turns.
// A kind gives the waves (lists of enemies) and puts the rocks and the mines; the next wave comes when the last enemy
// of the one before is gone; the fight is won when the last wave is.
import { FIELD, sq } from './base.js';
import { FOES } from './enemies.js';

export const FIGHT_TYPES = ['patrol', 'asteroids', 'swarm', 'minefield', 'elite', 'boss'];
export const POOLS = [
  ['midge', 'shooter', 'gunship', 'shieldbearer'],
  ['midge', 'shooter', 'gunship', 'shieldbearer', 'beamer', 'miner'],
  ['midge', 'shooter', 'gunship', 'shieldbearer', 'beamer', 'miner', 'carrier'],
];
const START_Y = 11.5;
const budgetOf = (f) => 6.5 + f.depth * 1.1;

// a free place for a circle of radius r in the band [y0, y1], away from everything placed and from the ship
function place(f, r, y0, y1, taken, gap = 0.6) {
  let bx = FIELD.W / 2, by = (y0 + y1) / 2, best = -Infinity;
  for (let k = 0; k < 60; k++) {
    const x = r + 0.4 + f.rand() * (FIELD.W - 2 * r - 0.8), y = y0 + f.rand() * (y1 - y0);
    const dsx = x - FIELD.W / 2, dsy = y - START_Y;
    // how clear of everything the place is (the ship's start too); the first clear one is taken, else the clearest
    let clear = Math.sqrt(dsx * dsx + dsy * dsy) - (r + 2.2);
    for (const q of taken) clear = Math.min(clear, Math.sqrt(sq(q.x - x) + sq(q.y - y)) - (q.r + r + gap));
    if (clear > best) { best = clear; bx = x; by = y; }
    if (clear > 0) break;
  }
  taken.push({ x: bx, y: by, r });
  return [bx, by];
}
// a wave on a budget out of a pool of kinds: [{ kind, elite }]
function wave(f, budget, pool, must = []) {
  const out = must.map((kind) => ({ kind }));
  let left = budget - must.reduce((n, k) => n + FOES[k].cost, 0);
  for (let guard = 0; left > 0 && guard < 30; guard++) {
    const can = pool.filter((k) => FOES[k].cost <= left + 0.5);
    if (!can.length) break;
    const kind = can[f.int(can.length)];
    out.push({ kind }); left -= FOES[kind].cost;
  }
  return out;
}
function rocks(f, n, ore = 0, y0 = 2.5) {
  const taken = f.rocks.map((q) => ({ ...q }));
  for (let i = 0; i < n; i++) {
    const r = 0.45 + f.rand() * 0.45, [x, y] = place(f, r, y0, 10.2, taken, 0.9);
    f.rocks.push({ x, y, r, ore: i < ore ? 2 : 0 });
  }
}
function mines(f, n) {
  const taken = [...f.rocks.map((q) => ({ ...q }))];
  for (let i = 0; i < n; i++) { const [x, y] = place(f, 0.3, 2, 9.5, taken, 0.8); f.mines.push({ x, y, r: 0.3, mine: false, arm: 0 }); }
}
const poolOf = (f) => POOLS[Math.min(POOLS.length - 1, f.sector)];

export const ENCOUNTERS = {
  // a target that never moves nor fires: for the checks (not one of FIGHT_TYPES)
  drill: { init(f) { f.waves = [[{ kind: 'gunship', still: true }]]; } },
  patrol: { init(f) { rocks(f, 2); const b = budgetOf(f); f.waves = [wave(f, b, poolOf(f)), wave(f, b, poolOf(f)), wave(f, b + 1, poolOf(f))]; } },
  asteroids: { init(f) { rocks(f, 7, 2); const b = budgetOf(f); f.waves = [wave(f, b, poolOf(f)), wave(f, b + 1, poolOf(f))]; } },
  swarm: {
    init(f) {
      rocks(f, 2);
      const n = 4 + Math.floor(f.depth / 2), carrier = f.sector >= 1 || f.depth >= 2;
      f.waves = [Array.from({ length: n }, () => ({ kind: 'midge' })), [...Array.from({ length: n - 2 }, () => ({ kind: 'midge' })), ...(carrier ? [{ kind: 'carrier' }] : [{ kind: 'shooter' }])], Array.from({ length: n + 2 }, () => ({ kind: 'midge' }))];
    },
  },
  minefield: {
    init(f) {
      rocks(f, 1); mines(f, 8 + f.sector * 2);
      const b = budgetOf(f), pool = poolOf(f).filter((k) => k !== 'midge');
      f.waves = [wave(f, b, pool, f.sector >= 1 ? ['miner'] : []), wave(f, b + 1, pool)];
    },
  },
  elite: {
    init(f) {
      rocks(f, 3);
      const pool = poolOf(f).filter((k) => k !== 'midge' && k !== 'carrier'), kind = pool[f.int(pool.length)];
      f.waves = [[{ kind, elite: true }, { kind: 'midge' }, { kind: 'midge' }], wave(f, budgetOf(f) * 0.6, poolOf(f))];
    },
  },
  boss: { init(f) { rocks(f, 2, 0, 6); f.waves = [[{ kind: 'flagship' }]]; } },
};

// the enemies of a wave put on the field
export function spawnWave(f, list) {
  const taken = [...f.rocks.map((q) => ({ ...q })), ...f.foes.map((q) => ({ x: q.x, y: q.y, r: q.r })), { x: f.ship.x, y: f.ship.y, r: 1.8 }];
  for (const q of list) {
    const r = FOES[q.kind].r * (q.elite ? 1.25 : 1);
    const [x, y] = q.kind === 'flagship' ? [FIELD.W / 2, 3.2] : place(f, r, 1.2, q.kind === 'midge' ? 5 : 6.5, taken);
    const e = f.addFoe(q.kind, x, y, { elite: !!q.elite });
    if (q.still) e.still = true;
  }
}
