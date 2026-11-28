// A pilot for the tests, the balance runs and ?bot: looks at a few places around the ship, counts how close the
// bullets, hulls and lines will come to each in the next moments, and flies to the safest one that still lets the
// weapon work and picks up scrap. Three skills: an ace decides thirty times a second and sees the whole field; a
// novice five times, flies slower and only minds what is right next to the ship (`see`, units), misjudges where a bullet
// is (`err`, units) and now and then does not look at all (`lapse`, the share of its decisions).
import { W, STEP, len, clamp } from './base.js';
import { ENEMIES } from './enemies.js';

export const SKILLS = {
  ace: { every: 4, speed: 12, look: 10, noise: 0, see: 99, err: 0, lapse: 0 },
  mid: { every: 12, speed: 9, look: 7, noise: 0.3, see: 2.8, err: 0.3, lapse: 0.25 },
  novice: { every: 24, speed: 6, look: 5, noise: 0.9, see: 2.2, err: 0.45, lapse: 0.35 },
};
const DIRS = 12, DT = 0.07;

export function makeBot(skill = 'ace', { greed = 40 } = {}) {
  const S = SKILLS[skill];
  let n = 0, goal = null, seed = 12345;
  const noise = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296 - 0.5; };
  // how bad it is to be on the way from the ship to (cx, cy)
  function danger(f, cx, cy) {
    const s = f.ship;
    let bad = 0;
    const dx = cx - s.x, dy = cy - s.y, d = len(dx, dy);
    for (let k = 1; k <= S.look; k++) {
      const t = k * DT, go = Math.min(1, d > 0 ? (S.speed * t) / d : 1), x = s.x + dx * go, y = s.y + dy * go, w = 1.2 - k / (S.look * 1.4), te = t * f.slow;
      for (const b of f.eb) {
        if (Math.abs(b.x - s.x) > S.see || Math.abs(b.y - s.y) > S.see) continue;
        const q = len(b.x + b.vx * te - x + (S.err ? noise() * 2 * S.err : 0), b.y + b.vy * te - y);
        if (q < 0.5) bad += 6 * w; else if (q < 0.95) bad += 1.2 * w * (0.95 - q);
      }
      for (const e of f.enemies) {
        const E = ENEMIES[e.kind];
        if (e.dead || E.soft || Math.abs(e.x - s.x) > S.see + 1 || Math.abs(e.y - s.y) > S.see + 1) continue;
        const q = len(e.x + e.vx * te - x, e.y + e.vy * te - y) - e.r - (E.hazard ? 0.9 : 0);
        if (q < 0.55) bad += 7 * w; else if (q < 1.1) bad += 1.5 * w * (1.1 - q);
      }
      for (const l of f.lasers) if (l.warn < te + 0.15 && Math.abs(l.x - x) < l.hw + 0.35) bad += 7 * w;
    }
    return bad;
  }
  return function bot(f) {
    const s = f.ship;
    if (f.lost || f.winning) return;
    if (n++ % S.every === 0 && !(S.lapse && noise() + 0.5 < S.lapse)) {
      // what to shoot at: the lowest enemy that can be hurt
      let tg = null;
      for (const e of f.enemies) {
        const E = ENEMIES[e.kind];
        if (e.dead || e.armor || e.y > 15.5 || (E.neutral && !E.loot && !e.ore)) continue;
        if (!tg || (e.guard ? 1 : 0) - (tg.guard ? 1 : 0) < 0 || (!!e.guard === !!tg.guard && e.y < tg.y)) tg = e;
      }
      const aims = s.weapon.id !== 'missiles';
      let pick = null;
      for (const p of f.picks) if (!pick || len(p.x - s.x, p.y - s.y) < len(pick.x - s.x, pick.y - s.y)) pick = p;
      let best = null, bs = -1e9;
      for (let i = -1; i < DIRS * 2 + 1; i++) {
        let cx = s.x, cy = s.y;
        if (i >= DIRS * 2) { if (!tg) continue; cx = tg.x; cy = Math.min(s.y, 4); }
        else if (i >= 0) { const a = (i % DIRS) * (Math.PI * 2 / DIRS), r = i < DIRS ? 0.8 : 1.9; cx += Math.cos(a) * r; cy += Math.sin(a) * r; }
        cx = clamp(cx, f.bounds.x0, f.bounds.x1); cy = clamp(cy, f.bounds.y0, Math.min(f.bounds.y1, 8));
        let score = -danger(f, cx, cy) - 0.03 * (cy - f.bounds.y0 - 1.8) * (cy - f.bounds.y0 - 1.8) - 0.02 * Math.abs(cx - W / 2);
        if (tg && aims) score += 1.4 * Math.max(0, 1 - Math.abs(cx - tg.x) / 1.6);
        if (pick) score += 0.9 * Math.max(0, 1 - len(pick.x - cx, pick.y - cy) / 4);
        score += noise() * S.noise;
        if (score > bs) { bs = score; best = [cx, cy]; }
      }
      goal = best;
      // the maneuver: when even the best place is bad (a ram: when there is a hull right ahead)
      const e = s.engine;
      if (e.cd <= 0 && e.act <= 0) {
        if (e.id === 'ram') { if (tg && !ENEMIES[tg.kind].neutral && Math.abs(tg.x - s.x) < 1 && tg.y - s.y < 2.2 && tg.y > s.y) f.act(); }
        else if (-bs > 5 || danger(f, s.x, s.y) > 9) f.act();
      }
      if (f.canLeave() && (f.t > greed || s.hull <= 2)) f.leave();
    }
    if (!goal) return;
    const dx = goal[0] - s.tx, dy = goal[1] - s.ty, d = len(dx, dy), m = S.speed * STEP;
    if (d > 1e-6) f.steer(d > m ? (dx / d) * m : dx, d > m ? (dy / d) * m : dy);
  };
}
// a whole fight played by the bot
export function playFight(Fight, spec, skill = 'ace', opts) {
  const f = new Fight(spec), bot = makeBot(skill, opts);
  let guard = 0;
  while (!f.over && guard++ < 120 * 400) { bot(f); f.step(); }
  return f;
}

// A whole run played by a bot (run: the functions of run.js): flies the fights with a pilot of `skill`, and between
// them does what `plan` says — { route: 'risk' | 'safe' | 'any' (elites: sought, avoided, as it comes), take: true |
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
