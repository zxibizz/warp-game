// A player for the tests, the balance runs and ?bot. Three skills:
// - smart: holds its weapons until all are charged and fires them as one volley (the ion and the lasers at the
//   shield while it stands, then at the weapons), presses the cloak or the afterburner as a volley is about to land,
//   jumps away from a lost cause;
// - mid: the same aims, but every weapon fires the moment it is charged (no volleys);
// - lazy: every weapon aimed once at a room of its own and left to fire, no buttons, no power touched.
import { ROOMS } from './base.js';
import { TUNE, L } from './modules.js';

export const SKILLS = ['smart', 'mid', 'lazy'];

// where a weapon goes now
function target(f, w) {
  const foe = f.foe, shieldUp = foe.rooms.shield.cap - foe.rooms.shield.dmg > 0;
  if (w.id === 'ion') return 'shield';
  if (w.id === 'missile') return foe.rooms.shield.cap >= 2 && shieldUp ? 'shield' : 'weapons';
  if (w.id === 'beam') return 'weapons';
  return shieldUp ? 'shield' : 'weapons';
}

export function makeBot(skill = 'smart') {
  return function bot(f) {
    if (!f.live()) return;
    const me = f.me;
    me.weps.forEach((w, i) => {
      if (skill === 'lazy') { if (!w.tg) f.aim(i, ROOMS[i % ROOMS.length]); return; }
      if (skill === 'mid') { f.aim(i, target(f, w)); return; }
      f.aim(i, null);
    });
    // the smart one: a weapon that gets through the shield by itself fires at once; the rest wait until the charged
    // ones together take more layers than the shield has (or until all are charged)
    if (skill === 'smart') {
      const layers = f.foe.layers, shots = (w) => L(TUNE[w.id].shots ?? 0, w.lvl);
      const ws = me.weps.filter((w) => w.pow && !(w.id === 'missile' && me.ammo <= 0)), ready = ws.filter((w) => w.charge >= w.cd);
      const alone = (w) => w.id === 'missile' || (w.id === 'beam' && L(TUNE.beam.power, w.lvl) > layers) || ((w.id === 'laser' || w.id === 'flak') && shots(w) > layers) || (w.id === 'ion' && layers === 0);
      const pops = ready.reduce((n, w) => n + (w.id === 'ion' ? 1 : w.id === 'laser' || w.id === 'flak' ? shots(w) : 0), 0);
      const all = ready.length === ws.length || pops > layers;
      me.weps.forEach((w, i) => { if (ready.includes(w) && (all || alone(w))) f.aim(i, target(f, w)); });
    }
    if (skill !== 'lazy') f.aimHack('shield');
    // the buttons: a volley of two or more about to land
    if (skill !== 'lazy') {
      let soon = 0;
      for (const q of f.shots) if (q.to === 0 && q.at - f.t < 0.35 && q.at - f.t > 0) soon += q.k === 'beam' ? q.power : q.k === 'missile' ? 2 : 1;
      if (soon >= 2) { f.press('cloak') || f.press('afterburner'); }
    }
    // the jump: a chase is escaped; elsewhere the smart one flees when the hull is nearly gone
    if (f.canJump()) {
      const foeLeft = f.foe.hull / f.foe.hullMax;
      if (f.type === 'chase' && (skill !== 'smart' || foeLeft > 0.2)) f.jump();
      else if (skill === 'smart' && me.hull <= 3 && foeLeft > 0.25) f.jump();
    }
  };
}
// a whole fight played by the bot
export function playFight(Fight, spec, skill = 'smart') {
  const f = new Fight(spec), bot = makeBot(skill);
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
        while (run.hull < run.hullMax - (spend === 'repair' ? 0 : 4) && R.repair(run));
        if (spend === 'levels') {
          R.buyReactor(run);
          for (const key of ['shield', 'w0', 'engine', 'w1', 'w2', 'aux0', 'aux1']) if (run.slots[key].id) R.buyLevel(run, key);
          if (run.missiles < 4) R.buyMissiles(run);
        }
        while (R.repair(run));
      }
      fight(R.toBoss(run));
    } else break;
  }
  return run;
}
