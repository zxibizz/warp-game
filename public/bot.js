// A player for the tests, the balance runs and ?bot. It aims as a person would: it tries directions and pulls through
// the same tracer the aim line uses, scores what each dash would ram, and then lets go — with an error of its own.
// Three skills:
// - smart: 48 directions × 3 pulls, a 2° hand, reacts in 0.15 s, waits for a good dash, dashes away from a shot, a
//   beam or a midge about to land;
// - mid: 24 directions × 2 pulls, a 7° hand, reacts in 0.5 s, dashes whenever it has a charge;
// - lazy: dashes straight at the nearest enemy whenever it can, never looks at what is coming.
import { STEP, rng, mix, unit } from './base.js';
import { beamTouches } from './enemies.js';

export const SKILLS = ['smart', 'mid', 'lazy'];
const SKILL = {
  smart: { n: 48, pulls: [0.45, 0.75, 1], err: 2, react: 0.15, wait: true, dodge: true },
  mid: { n: 24, pulls: [0.7, 1], err: 7, react: 0.5, wait: false, dodge: false },
};
const DEG = Math.PI / 180;

// what is about to hit the ship (seconds), or Infinity
function danger(f) {
  const s = f.ship;
  let soon = Infinity;
  for (const q of f.shots) {
    if (q.mine) continue;
    const rx = q.x - s.x, ry = q.y - s.y, vv = q.vx * q.vx + q.vy * q.vy;
    const t = vv > 0 ? -(rx * q.vx + ry * q.vy) / vv : 0;
    if (t < 0) continue;
    const mx = rx + q.vx * t, my = ry + q.vy * t;
    if (mx * mx + my * my < (s.r + q.r + 0.25) ** 2) soon = Math.min(soon, t);
  }
  for (const e of f.foes) {
    if (e.lock > 0 && beamTouches(e, s.x, s.y, s.r + 0.2)) soon = Math.min(soon, e.lock);
    if (e.kind === 'midge' && (e.x - s.x) ** 2 + (e.y - s.y) ** 2 < 1.4 * 1.4) soon = Math.min(soon, 0.3);
  }
  for (const m of f.mines) if (!m.mine && (m.x - s.x) ** 2 + (m.y - s.y) ** 2 < 0.9 * 0.9) soon = Math.min(soon, 0.3);
  return soon;
}
// how good a dash would be: what it rams, where it ends
function score(f, pts) {
  let v = 0;
  for (const p of pts) v += p[2] === 'hit' ? 4 : p[2] === 'bounce' ? 2.5 : p[2] === 'block' ? -1 : 0;
  const [ex, ey] = pts[pts.length - 1];
  for (const e of f.foes) {
    const dd = (e.x - ex) ** 2 + (e.y - ey) ** 2;
    if (e.kind === 'midge' && dd < 1.5 * 1.5) v -= 1.5;
    if (e.lock > 0 && beamTouches(e, ex, ey, 0.6)) v -= 3;
  }
  for (const m of f.mines) if (!m.mine && (m.x - ex) ** 2 + (m.y - ey) ** 2 < 0.8 * 0.8) v -= 2;
  return v + ey * 0.05;   // (a little: rather end lower, further from the shooters)
}

export function makeBot(skill = 'smart', seed = 1) {
  if (!SKILL[skill] && skill !== 'lazy') skill = 'smart';
  const rand = rng(mix(seed, 991)), S = SKILL[skill];
  let wait = 0;
  const gauss = () => { let u = 0, v = 0; while (u === 0) u = rand(); while (v === 0) v = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const go = (f, dx, dy, pull, err) => {
    const a = Math.atan2(dy, dx) + gauss() * err * DEG;
    return f.launch(-Math.cos(a), -Math.sin(a), pull);   // (the pull is opposite to the way)
  };
  return function bot(f) {
    if (!f.live() || f.ship.dash || !f.canDash()) return;
    const s = f.ship;
    if (skill === 'lazy') {
      let tg = null, bd = Infinity;
      for (const e of f.foes) { const dd = (e.x - s.x) ** 2 + (e.y - s.y) ** 2; if (dd < bd) { bd = dd; tg = e; } }
      if (!tg) return;
      const [dx, dy] = unit(tg.x - s.x, tg.y - s.y);
      go(f, dx, dy, 0.8, 4);
      return;
    }
    if (wait > 0) { wait -= STEP; return; }
    const soon = S.dodge ? danger(f) : Infinity;
    // try the directions
    let best = null, bv = -Infinity;
    for (let i = 0; i < S.n; i++) {
      const a = (i / S.n) * 2 * Math.PI, dx = Math.cos(a), dy = Math.sin(a);
      for (const pull of S.pulls) {
        const v = score(f, f.trace(-dx, -dy, pull));
        if (v > bv) { bv = v; best = [dx, dy, pull]; }
      }
    }
    if (!best) return;
    const full = s.charges >= s.max;
    if (S.wait && bv < 4 && !full && soon > 0.45) { wait = S.react; return; }
    go(f, best[0], best[1], best[2], S.err);
    wait = S.react;
  };
}
// a whole fight played by the bot
export function playFight(Fight, spec, skill = 'smart') {
  const f = new Fight(spec), bot = makeBot(skill, spec.seed ?? 1);
  for (let guard = 0; !f.over && guard < 60 * 400; guard++) { bot(f); f.step(); }
  return f;
}

// A whole run played by a bot (R: the functions of run.js): fights with `skill`, and between the fights does what
// `plan` says — { route: 'risk' | 'safe' | 'any' (elites: sought, avoided, as it comes), take: true | false (the
// offered modules, or scrap instead), spend: 'levels' | 'repair' | 'none' (at the shipyard) }.
export function playRun(Fight, R, seed, skill = 'smart', plan = {}) {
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
    } else if (run.phase === 'reward') {
      const id = take ? run.offers[0] : null;
      R.take(run, id, id ? R.freeOrWeakest(run, id) : 0);
    } else if (run.phase === 'yard') {
      if (spend !== 'none') {
        while (run.hull < run.hullMax - (spend === 'repair' ? 0 : 3) && R.repair(run));
        if (spend === 'levels') for (const key of ['engine', 'w0', 'shield', 'w1', 'aux0', 'aux1']) if (run.slots[key].id) R.buyLevel(run, key);
        while (R.repair(run));
      }
      fight(R.toBoss(run));
    } else break;
  }
  return run;
}
