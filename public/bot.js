// A player for the tests, the balance runs and ?bot. Before its turn it tries every plan of the kind "fire a times,
// step to a lane, fire b times" (with the maneuver at the start, before the step or not at all) on a copy of the
// fight, lets the enemy answer, and takes the plan that leaves things best. An ace judges exactly; the weaker ones
// misjudge by more and more (`noise`), which is how a person who does not count every lane plays.
import { LANES } from './base.js';
import { ENEMIES } from './enemies.js';

export const SKILLS = { ace: { noise: 0 }, mid: { noise: 12 }, novice: { noise: 30 } };

// how good a fight looks after the enemy's turn
function score(f, greed) {
  if (f.lost) return -1000;
  let s = f.hull * 12 + f.shield.cells * 4 + f.scrapF * 0.35;
  if (f.won) return s + 500;
  // an enemy alive is damage to come: one shot down is worth a cell of the shield
  for (const e of f.enemies) {
    const E = ENEMIES[e.kind];
    s -= E.neutral ? (E.loot ? 0.2 : 0.05) * e.hp : 1.2 * e.hp + (E.hazard ? 1 : 5);
  }
  // what already hangs over the lane the ship ends in
  for (const t of f.threats()) if (t.lane === f.lane) s -= (t.pierce || t.body ? 9 : 4) * t.dmg;
  // a place to fire from next turn
  const tg = f.first(f.lane);
  if (tg && !tg.armor && !ENEMIES[tg.kind].neutral) s += 3;
  if (f.canLeave() && (f.turn > greed || f.hull <= 2)) s -= 50;   // (time to go)
  return s;
}
// the plans of a turn: lists of actions — 'F' fire, 'A' the maneuver, a number — a step to that lane
function plans(f) {
  const out = [];
  for (const act of [0, 1, 2]) for (let lane = 0; lane < LANES; lane++) for (let a = 0; a <= 5; a++) for (let b = 0; b <= 5 - a; b++) {
    if (lane === f.lane && b > 0) continue;
    const p = [];
    if (act === 1) p.push('A');
    for (let i = 0; i < a; i++) p.push('F');
    if (act === 2) p.push('A');
    if (lane !== f.lane) p.push(lane);
    for (let i = 0; i < b; i++) p.push('F');
    out.push(p);
  }
  return out;
}
function run(f, plan) {
  for (const x of plan) {
    const ok = x === 'F' ? f.fire() : x === 'A' ? f.act() : f.move(x);
    if (!ok) return false;
    if (f.over) return true;
  }
  return true;
}
export function makeBot(skill = 'ace', { greed = 6 } = {}) {
  const S = SKILLS[skill] ?? SKILLS.ace;
  let seed = 12345;
  const noise = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296 - 0.5; };
  // the plan for this turn
  return function choose(f) {
    let best = [], bs = -1e9;
    if (f.canLeave() && (f.turn > greed || f.hull <= 2)) return ['L'];
    for (const p of plans(f)) {
      const c = f.clone();
      if (!run(c, p)) continue;
      if (!c.over) c.endTurn();
      const s = score(c, greed) + noise() * S.noise;
      if (s > bs) { bs = s; best = p; }
    }
    return best;
  };
}
export function apply(f, plan) {
  for (const x of plan) {
    if (x === 'L') f.leave(); else if (x === 'F') f.fire(); else if (x === 'A') f.act(); else f.move(x);
    if (f.over) return;
  }
}
// a whole fight played by the bot
export function playFight(Fight, spec, skill = 'ace', opts) {
  const f = new Fight(spec), bot = makeBot(skill, opts);
  for (let guard = 0; !f.over && guard < 80; guard++) {
    apply(f, bot(f));
    if (!f.over) f.endTurn();
    f.events.length = 0;
  }
  return f;
}

// A whole run played by a bot (R: the functions of run.js): fights with a pilot of `skill`, and between the fights
// does what `plan` says — { route: 'risk' | 'safe' | 'any' (elites: sought, avoided, as it comes), take: true |
// false (the offered modules, or scrap instead), spend: 'levels' | 'repair' | 'none' (at the shipyard) }.
export function playRun(Fight, R, seed, skill = 'mid', plan = {}) {
  const { route = 'any', take = true, spend = 'levels' } = plan;
  const run = R.newRun(seed);
  let guard = 0, pickN = seed;
  const fight = (spec) => { const f = playFight(Fight, spec, skill); R.finish(run, f.result()); };
  while (run.phase !== 'won' && run.phase !== 'over' && guard++ < 200) {
    if (run.phase === 'map') {
      const opts = R.options(run), nodes = opts.map((i) => run.map[run.col + 1][i]);
      let i = opts[pickN++ % opts.length];
      const elite = nodes.findIndex((q) => q.type === 'elite');
      if (route === 'risk' && elite >= 0) i = opts[elite];
      if (route === 'safe' && elite >= 0 && opts.length > 1) i = opts[(elite + 1) % opts.length];
      fight(R.enter(run, i));
    } else if (run.phase === 'reward') R.take(run, take ? run.offers[0] : null, pickN++ % 2);
    else if (run.phase === 'yard') {
      if (spend !== 'none') {
        while (run.hull < run.hullMax - (spend === 'repair' ? 0 : 2) && R.repair(run));
        if (spend === 'levels') for (const key of ['weapon', 'shield', 'engine', 'aux0', 'aux1']) if (run.slots[key].id) R.buyLevel(run, key);
        while (R.repair(run));
      }
      fight(R.toBoss(run));
    } else break;
  }
  return run;
}
