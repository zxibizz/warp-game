// A pilot for the tests, the balance runs and ?bot. For every lane it counts what will arrive there and when (shots
// flying down, lines of fire being lit, things falling), and steps towards the lane it can stand in — one that also
// has something to shoot at or scrap coming down. Three skills: an ace sees a shot at once and steps ten times a
// second; a novice notices it 0.4 s late, steps four times a second and looks less far ahead.
import { LANES, STEP } from './base.js';
import { ENEMIES } from './enemies.js';

export const SKILLS = {
  ace: { react: 0.05, move: 0.1, look: 1.5 },
  mid: { react: 0.22, move: 0.17, look: 1.2 },
  novice: { react: 0.4, move: 0.25, look: 0.9 },
};

// when things arrive in each lane: lists of [from, to] seconds from now
function arrivals(f, S) {
  const at = [[], [], [], [], []];
  for (const b of f.eb) if (!b.dead && f.t - b.born >= S.react) { const t = (b.y - 0.4) / (b.v * f.slow); at[b.lane].push([t - 0.03, t + 0.8 / (b.v * f.slow)]); }
  for (const e of f.enemies) {
    if (e.dead || e.gone) continue;
    if (e.fall) { const t = (e.y - 0.45) / (e.fall * f.slow); at[e.lane].push([t - 0.03, t + 1.15 / (e.fall * f.slow)]); }
    else if (e.kind === 'kamikaze' && e.st === 1) { const t = e.w / (f.pace * f.slow) + (e.y - 0.45) / (9 * f.slow); at[e.lane].push([t - 0.1, t + 0.3 / f.slow]); }
  }
  for (const b of f.beams) if (b.warn0 - b.warn >= S.react || b.warn <= 0) at[b.lane].push([Math.max(0, b.warn) / f.slow - 0.03, (Math.max(0, b.warn) + b.fire) / f.slow + 0.03]);
  return at;
}
// how many of a lane's arrivals fall into the time the ship is there
const hitsIn = (list, from, to) => { let n = 0; for (const [a, b] of list) if (a < to && b > from) n++; return n; };

export function makeBot(skill = 'ace', { greed = 30 } = {}) {
  const S = SKILLS[skill] ?? SKILLS.ace;
  let moveAt = 0, thinkAt = 0, goal = 2, last = null;
  return function bot(f) {
    if (f !== last) { last = f; moveAt = thinkAt = 0; goal = f.lane; }   // (a new fight starts its clock at 0)
    if (f.lost || f.winning) return;
    if (f.t >= thinkAt) {
      thinkAt = f.t + 0.05;
      const at = arrivals(f, S);
      let best = f.lane, bs = 1e9, here = 0;
      for (let lane = 0; lane < LANES; lane++) {
        // the way there: each lane on the way for one step's time, the last one until the end of the look ahead
        const d = Math.abs(lane - f.lane), dir = Math.sign(lane - f.lane);
        // (in the lane it ends in only what comes at once counts as a hit: from what comes later it can still step
        // away — but a lane with less coming is the better one)
        // The first step is made at once, each next one a step's time later.
        let cost = 0;
        const from = Math.max(0, d - 1) * S.move, stay = from + S.move + S.react + 0.12;
        for (let k = 1; k < d; k++) cost += 10 * hitsIn(at[f.lane + dir * k], (k - 1) * S.move - 0.02, k * S.move + 0.05);
        cost += 10 * hitsIn(at[lane], from - 0.02, stay) + 0.8 * hitsIn(at[lane], stay, S.look);
        if (lane === f.lane) here = cost;
        cost += 0.4 * d;
        const e = f.first(lane);
        if (e && !e.armor && !e.guard && f.weapon.id !== 'missiles') cost -= ENEMIES[e.kind].neutral ? (e.ore || ENEMIES[e.kind].loot ? 1 : 0.2) : 2.5;
        for (const p of f.drops) if (p.lane === lane && p.y / 2.2 > d * S.move) cost -= 1.5;
        if (cost < bs) { bs = cost; best = lane; }
      }
      goal = best;
      // the maneuver: when a hit is coming whatever it does
      if (bs >= 10 && here >= 10 && f.engine.cd <= 0 && f.engine.act <= 0) {
        let soon = 9;
        for (const x of at[f.lane]) soon = Math.min(soon, x[0]);
        if (soon < 0.3) f.act();
      }
      if (f.canLeave() && (f.t > greed || f.hull <= 2)) f.leave();
    }
    if (goal !== f.lane && f.t >= moveAt) { f.go(Math.sign(goal - f.lane)); moveAt = f.t + S.move; }
  };
}
// a whole fight played by the bot
export function playFight(Fight, spec, skill = 'ace', opts) {
  const f = new Fight(spec), bot = makeBot(skill, opts);
  for (let guard = 0; !f.over && guard < 400 / STEP; guard++) { bot(f); f.step(); }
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
