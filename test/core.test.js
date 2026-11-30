// The rules of a fight (public/core.js and what it uses): node --test test/*.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { STEP, FIELD, unit } from '../public/base.js';
import { Fight, HULL, DASH, SHIP_R, START, START_AT, HURT, contact, dronesOf } from '../public/core.js';
import { MODULES, MODULE_IDS, TUNE, L, idsOf } from '../public/modules.js';
import { FOES, beamTouches } from '../public/enemies.js';
import { FIGHT_TYPES } from '../public/encounters.js';
import { playFight, makeBot } from '../public/bot.js';

const run = (f, sec) => { for (let i = 0; i < Math.round(sec / STEP) && !f.over; i++) f.step(); return f; };
// an empty field: no rocks, no enemies but what is put in; the ship at (x, y) with the given modules
function field({ mods = [], at = START_AT, foes = [], rocks = [] } = {}) {
  const ship = { weapons: mods.filter((m) => MODULES[m.id].slot === 'weapon'), engine: mods.find((m) => MODULES[m.id].slot === 'engine') ?? START.engine,
    shield: mods.find((m) => MODULES[m.id].slot === 'shield') ?? { id: null }, aux: mods.filter((m) => MODULES[m.id].slot === 'aux') };
  const f = new Fight({ seed: 1, type: 'drill', depth: 0, ship });
  f.foes.length = 0; f.rocks.length = 0; f.mines.length = 0; f.wave = f.waves.length;   // (no more waves either)
  f.ship.x = at[0]; f.ship.y = at[1];
  for (const q of rocks) f.rocks.push({ ore: 0, ...q });
  for (const q of foes) { const e = f.addFoe(q.kind, q.x, q.y, q); e.warm = 0; e.still = q.still ?? true; if (q.hp) e.hp = e.hpMax = q.hp; if (q.f) { e.fx = q.f[0]; e.fy = q.f[1]; } }
  f.finish = () => {};   // (an empty field is never won: the checks stop where they like)
  return f;
}
const dashOut = (f) => { for (let i = 0; i < 2000 && f.ship.dash; i++) f.step(); return f; };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

// ---------- 1a: the dash ----------
test('a dash goes opposite to the pull, as far as the pull says, and nothing hurts the ship in it', () => {
  const f = field({ at: [4.5, 12] });
  assert.equal(f.launch(0, 1, 1), true);   // pulled down: up the field
  assert.ok(f.ship.dash.dy < -0.999 && near(f.ship.dash.dx, 0));
  assert.equal(f.ship.dash.left, DASH.max);
  const g = field({ at: [4.5, 12] });
  g.launch(0, 1, DASH.pull);
  assert.equal(g.ship.dash.left, DASH.min);
  assert.equal(field().launch(0, 1, DASH.pull * 0.9), false, 'too short a pull is no dash');
  // untouchable in a dash
  f.shots.push({ x: f.ship.x, y: f.ship.y - 0.2, vx: 0, vy: 0, r: 0.16, dmg: 1, mine: false, life: 5 });
  f.step();
  assert.equal(f.ship.hull, HULL);
});

test('an edge sends the dash back at the mirrored angle, and the aim line is the dash to the last bit', () => {
  const f = field({ at: [4.5, 10] });
  const pts = f.trace(-1, 1, 1);   // pulled down-left: up-right
  const first = pts[1];
  assert.equal(first[2], 'wall');
  assert.ok(near(first[0], FIELD.W - SHIP_R, 1e-9));
  // in at 45°, out at 45°: the next leg goes up-left
  const a = unit(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]), b = unit(pts[2][0] - pts[1][0], pts[2][1] - pts[1][1]);
  assert.ok(near(a[0], -b[0], 1e-9) && near(a[1], b[1], 1e-9));
  // the dash ends exactly where the trace does (the same steps)
  f.rocks.push({ x: 2, y: 3, r: 0.7, ore: 0 });
  const tr = f.trace(-1, 1, 1), end = tr[tr.length - 1];
  f.launch(-1, 1, 1);
  dashOut(f);
  assert.ok(near(f.ship.x - f.ship.vx * 0, end[0], 1e-9) && near(f.ship.y, end[1], 1e-9), `${f.ship.x},${f.ship.y} vs ${end}`);
});

test('the aim line shows one bounce at first, a scope shows more', () => {
  const f = field({ at: [4.5, 12] });
  const p = f.preview(-1, 1, 1);
  assert.equal(p.bounces, 1);
  assert.equal(p.pts.filter((q) => q[2] === 'wall').length, 1);
  const g = field({ at: [4.5, 7], mods: [{ id: 'scope', lvl: 1 }] });
  assert.equal(field({ at: [4.5, 7] }).preview(-1, 0, 1).bounces, 1);
  assert.equal(g.preview(-1, 0, 1).bounces, 2);   // (across the field: two edges within one dash)
});

test('charges: a dash takes one, they come back one by one; none left — no dash', () => {
  const f = field();
  assert.equal(f.ship.charges, 2);
  assert.ok(f.launch(0, 1, 0.5)); assert.ok(f.launch(0, 1, 0.5));
  assert.equal(f.launch(0, 1, 0.5), false);
  run(f, f.ship.recharge + STEP * 2);
  assert.equal(f.ship.charges, 1);
  const g = field({ mods: [{ id: 'thrusters', lvl: 2 }] });
  assert.equal(g.ship.max, 3);
});

test('after a dash the ship drifts and stops; a hit makes it untouchable for a moment', () => {
  const f = field();
  f.launch(0, 1, 0.3);
  dashOut(f);
  assert.ok(f.ship.vy < 0);
  run(f, 2);
  assert.ok(Math.abs(f.ship.vy) < 0.05);
  f.ship.layers = 0;
  assert.ok(f.hurt(1, 0, 0, 'shot'));
  assert.equal(f.hurt(1, 0, 0, 'shot'), false);
  assert.equal(f.ship.hull, HULL - 1);
});

test('a fight is the same for the same seed and the same player; a copy goes on the same', () => {
  const state = (f) => JSON.stringify([f.t.toFixed(4), f.ship.x, f.ship.y, f.ship.hull, f.foes.map((e) => [e.x, e.y, e.hp]), f.shots.length, f.scrap]);
  const play = (seed) => state(playFight(Fight, { seed, type: 'patrol', depth: 2 }, 'mid'));
  assert.equal(play(7), play(7));
  assert.notEqual(play(7), play(8));
  const f = new Fight({ seed: 3, type: 'asteroids', depth: 1 }), bot = makeBot('smart', 3);
  for (let i = 0; i < 300; i++) { bot(f); f.step(); }
  const c = f.clone();
  for (let i = 0; i < 300; i++) { f.step(); c.step(); }
  assert.equal(state(c), state(f));
});

// ---------- 1b: the enemies ----------
test('a ram kills what it can and goes through; what it cannot it hits and bounces off', () => {
  const f = field({ at: [4.5, 12], foes: [{ kind: 'midge', x: 4.5, y: 9 }, { kind: 'gunship', x: 4.5, y: 5 }] });
  f.launch(0, 1, 1);
  dashOut(f);
  assert.equal(f.foes.find((e) => e.kind === 'midge'), undefined);
  const g = f.foes.find((e) => e.kind === 'gunship');
  assert.equal(g.hp, FOES.gunship.hp - DASH.dmg);
  assert.ok(f.ship.y > 5, 'bounced back down off the gunship');
});

test('a shieldbearer: rammed in the front the dash bounces off with no harm; from the back it is hit', () => {
  const front = field({ at: [4.5, 12], foes: [{ kind: 'shieldbearer', x: 4.5, y: 6, f: [0, 1] }] });
  front.launch(0, 1, 1); dashOut(front);
  assert.equal(front.foes[0].hp, FOES.shieldbearer.hp);
  const back = field({ at: [4.5, 2], foes: [{ kind: 'shieldbearer', x: 4.5, y: 6, f: [0, 1] }] });
  back.launch(0, -1, 0.4); dashOut(back);   // pulled up: down onto its back
  assert.equal(back.foes[0].hp, FOES.shieldbearer.hp - DASH.dmg);
  const e = front.foes[0];
  assert.equal(contact({ pierce: false, dmg: 2 }, e, 0, 1), 'block');
  assert.equal(contact({ pierce: false, dmg: 2 }, e, 1, 0), 'bounce');
});

test('a shooter announces its shot with a ring, the shot is slow and takes one hull', () => {
  const f = field({ at: [4.5, 11], foes: [{ kind: 'shooter', x: 4.5, y: 3, still: false }] });
  f.ship.layers = 0;
  let tell = -1, fire = -1;
  for (let i = 0; i < 60 * 8 && fire < 0; i++) { f.step(); for (const e of f.events) { if (e.type === 'tell' && tell < 0) tell = f.t; if (e.type === 'fire') fire = f.t; } }
  assert.ok(tell > 0 && fire - tell > FOES.shooter.tell - 0.05, 'the ring comes first');
  const q = f.shots[0];
  assert.ok(Math.sqrt(q.vx * q.vx + q.vy * q.vy) < 3, 'slow');
  run(f, 4);
  assert.equal(f.ship.hull, HULL - HURT.shot);
});

test('a beamer locks a line first; the beam burns only along it', () => {
  const f = field({ at: [2, 11], foes: [{ kind: 'beamer', x: 2, y: 3, still: false }] });
  f.ship.layers = 0;
  let locked = false;
  for (let i = 0; i < 60 * 6 && !locked; i++) { f.step(); locked = f.foes[0].lock > 0; }
  assert.ok(locked);
  const e = f.foes[0];
  assert.ok(beamTouches(e, f.ship.x, f.ship.y, SHIP_R));
  f.ship.x = 7;   // off the line before it burns
  run(f, FOES.beamer.lock + 0.5);
  assert.equal(f.ship.hull, HULL);
  assert.equal(beamTouches(e, 7, 11, SHIP_R), false);
});

test('a mine hurts a drifting ship, but a dash sets it off harmlessly and the blast hits the enemies near it', () => {
  const f = field({ at: [4.5, 12], foes: [{ kind: 'shooter', x: 5.4, y: 8 }] });
  f.mines.push({ x: 4.5, y: 8, r: 0.3, mine: false, arm: 0 });
  f.launch(0, 1, 0.4); dashOut(f);
  assert.equal(f.ship.hull, HULL);
  assert.equal(f.mines.length, 0);
  assert.ok(f.foes.length === 0 || f.foes[0].hp < FOES.shooter.hp);
  const g = field({ at: [4.5, 9] });
  g.ship.layers = 0;
  g.mines.push({ x: 4.5, y: 9, r: 0.3, mine: false, arm: 0 });
  g.step();
  assert.equal(g.ship.hull, HULL - HURT.mine);
});

test('a midge flies at the ship and rams it; a carrier lets midges out', () => {
  const f = field({ at: [4.5, 11], foes: [{ kind: 'midge', x: 4.5, y: 5, still: false }] });
  f.ship.layers = 0;
  run(f, 8);
  assert.equal(f.ship.hull, HULL - HURT.ram);
  assert.equal(f.foes.length, 0);
  const g = field({ foes: [{ kind: 'carrier', x: 4.5, y: 3, still: false }] });
  run(g, FOES.carrier.every + 1);
  assert.ok(g.foes.filter((e) => e.kind === 'midge').length >= 2);
});

// ---------- 1c: the kinds of fights ----------
test('every kind of fight starts with enemies and is won when the last wave is gone; the boss has a gap', () => {
  for (const type of FIGHT_TYPES) {
    for (const depth of [0, 5, 10]) {
      const f = new Fight({ seed: 11 + depth, type, depth });
      assert.ok(f.foes.length > 0, type);
      for (let g = 0; g < 20 && f.live(); g++) { for (const e of f.foes) f.hurtFoe(e, 999, 'ram'); f.step(); }
      assert.ok(f.won, `${type} @${depth}`);
    }
  }
  const b = new Fight({ seed: 2, type: 'boss', depth: 11 });
  const boss = b.foes[0];
  assert.equal(boss.kind, 'flagship');
  const fx = boss.fx;
  run(b, 1);
  assert.notEqual(boss.fx, fx, 'the gap turns');
  assert.equal(contact({ dmg: 2 }, boss, -boss.fx, -boss.fy), 'block');
  assert.equal(contact({ dmg: 2 }, boss, boss.fx, boss.fy), 'bounce');
});

test('asteroids: ore rocks give scrap when rammed', () => {
  const f = field({ at: [4.5, 12], rocks: [{ x: 4.5, y: 8, r: 0.6, ore: 2 }] });
  f.launch(0, 1, 0.5); dashOut(f);
  assert.equal(f.scrap, 2);
});

// ---------- 1d: the modules: each one changes what a dash does ----------
const ramLine = (mods, foes, pull = 1) => { const f = field({ at: [4.5, 12.5], mods, foes }); f.launch(0, 1, pull); dashOut(f); return f; };

test('spikes: the ship goes through what it cannot kill, and rams harder', () => {
  const f = ramLine([{ id: 'spikes', lvl: 2 }], [{ kind: 'gunship', x: 4.5, y: 8, hp: 9 }]);
  assert.equal(f.foes[0].hp, 9 - (DASH.dmg + L(TUNE.spikes.dmg, 2)));
  assert.ok(f.ship.y < 8, 'went through');
});
test('arc: a ram hit jumps to a neighbour', () => {
  const f = ramLine([{ id: 'arc', lvl: 1 }], [{ kind: 'gunship', x: 4.5, y: 8, hp: 9 }, { kind: 'gunship', x: 7, y: 8, hp: 9 }]);
  assert.equal(f.foes.find((e) => e.x === 7).hp, 9 - TUNE.arc.dmg);
});
test('blast: a bounce off an edge explodes', () => {
  const g = field({ at: [4.5, 6], mods: [{ id: 'blast', lvl: 1 }], foes: [{ kind: 'gunship', x: 8.3, y: 4.6, hp: 9 }] });
  g.launch(-1, 0, 0.5); dashOut(g);   // straight right into the edge just below the gunship
  assert.equal(g.foes[0].hp, 9 - L(TUNE.blast.dmg, 1));
});
test('shrapnel: where a dash ends, shards fly out', () => {
  const f = ramLine([{ id: 'shrapnel', lvl: 1 }], [], 0.2);
  assert.equal(f.shots.filter((q) => q.mine).length, TUNE.shrapnel.n[0]);
});
test('well: every third bounce leaves a well that pulls enemies', () => {
  const f = field({ at: [4.5, 7], mods: [{ id: 'well', lvl: 3 }], foes: [{ kind: 'shooter', x: 1.5, y: 1.5 }] });
  f.launch(-1, 0, 1); dashOut(f);   // right edge, left edge: the second bounce
  assert.equal(f.wells.length, 1);
  const w = f.wells[0], e = f.foes[0], d0 = (e.x - w.x) ** 2 + (e.y - w.y) ** 2;
  w.x = 2.5; w.y = 2.5;
  run(f, 0.5);
  assert.ok((e.x - w.x) ** 2 + (e.y - w.y) ** 2 < 2, `pulled (${d0})`);
});
test('spring: a bounce gives back distance', () => {
  const a = field({ at: [4.5, 7] }), b = field({ at: [4.5, 7], mods: [{ id: 'spring', lvl: 1 }] });
  const la = a.trace(-1, 0, 1), lb = b.trace(-1, 0, 1);
  const way = (pts) => pts.slice(1).reduce((n, p, i) => n + Math.sqrt((p[0] - pts[i][0]) ** 2 + (p[1] - pts[i][1]) ** 2), 0);
  assert.ok(way(lb) > way(la) + 1);
});
test('comet: a faster dash whose trail burns', () => {
  const f = field({ at: [4.5, 12], mods: [{ id: 'comet', lvl: 1 }], foes: [{ kind: 'gunship', x: 6, y: 8, hp: 9 }] });
  assert.ok(f.launch(0, 1, 0.5)); assert.equal(f.ship.dash.speed, DASH.speed * TUNE.comet.speed);
  dashOut(f);
  f.trail.push({ x: 6, y: 8, t: 1 });
  run(f, 0.1);
  assert.ok(f.foes[0].hp < 9);
});
test('barrier: a layer takes a hit and comes back', () => {
  const f = field({ mods: [{ id: 'barrier', lvl: 1 }] });
  assert.equal(f.ship.layers, 1);
  f.hurt(1, 0, 0, 'shot');
  assert.equal(f.ship.hull, HULL);
  run(f, TUNE.barrier.recharge[0] + 0.1);
  assert.equal(f.ship.layers, 1);
});
test('reflector: a shot touched in a dash flies back at the enemies', () => {
  const f = field({ at: [4.5, 12], mods: [{ id: 'reflector', lvl: 1 }], foes: [{ kind: 'gunship', x: 1, y: 2, hp: 9 }] });
  f.shots.push({ x: 4.5, y: 10, vx: 0, vy: 0, r: 0.16, dmg: 1, mine: false, life: 9 });
  f.launch(0, 1, 0.3);
  run(f, 0.2);
  assert.ok(f.shots.some((q) => q.mine && q.dmg === TUNE.reflector.dmg));
});
test('phase: a hit gives a long untouchable time and a charge back', () => {
  const f = field({ mods: [{ id: 'phase', lvl: 1 }] });
  f.launch(0, 1, 0.3); dashOut(f);
  const c = f.ship.charges;
  f.hurt(1, 0, 0, 'shot');
  assert.equal(f.ship.charges, c + 1);
  assert.equal(f.ship.inv, TUNE.phase.inv[0]);
});
test('drones: they fly the ship\'s way behind it and ram what they touch', () => {
  const f = field({ at: [4.5, 12], mods: [{ id: 'drones', lvl: 2 }] });
  f.launch(0, 1, 0.6);
  run(f, 0.3);
  const ds = dronesOf(f);
  assert.equal(ds.length, 2);
  assert.ok(ds[0][1] > f.ship.y && ds[1][1] > ds[0][1], 'behind, in a line');
  const g = field({ at: [4.5, 12], mods: [{ id: 'drones', lvl: 1 }], foes: [{ kind: 'gunship', x: 4.5, y: 9.5, hp: 9 }] });
  g.ship.path = [[4.5, 9.5]];
  g.step();
  assert.ok(g.foes[0].hp < 9);
});
test('mines: a dash leaves mines on its way; an enemy that touches one is blown', () => {
  const f = ramLine([{ id: 'mines', lvl: 1 }], [], 0.8);
  assert.equal(f.mines.filter((m) => m.mine).length, TUNE.mines.n[0]);
});
test('capacitor: a kill gives part of a charge back', () => {
  const f = ramLine([{ id: 'capacitor', lvl: 3 }], [{ kind: 'midge', x: 4.5, y: 10 }, { kind: 'midge', x: 4.5, y: 8 }]);
  assert.ok(f.ship.charges === f.ship.max || f.ship.chargeT >= f.ship.recharge * 0.99 - TUNE.capacitor.refund[2] * f.ship.recharge * 0);
  const g = field({ mods: [{ id: 'capacitor', lvl: 3 }], foes: [{ kind: 'midge', x: 1, y: 1 }] });
  g.ship.charges = 0; g.ship.chargeT = 0;
  g.hurtFoe(g.foes[0], 9, 'ram');
  assert.equal(g.ship.chargeT, TUNE.capacitor.refund[2] * g.ship.recharge);
});
test('homing: the dash bends towards an enemy ahead, and the aim line shows the bent way', () => {
  const foes = [{ kind: 'gunship', x: 6.5, y: 5, hp: 9 }];
  const plain = field({ at: [4.5, 12.5], foes }), bent = field({ at: [4.5, 12.5], foes, mods: [{ id: 'homing', lvl: 3 }] });
  const a = plain.preview(0, 1, 1), b = bent.preview(0, 1, 1);
  assert.equal(a.hits.length, 0);
  assert.equal(b.hits.length, 1);
  bent.launch(0, 1, 1); dashOut(bent);
  assert.ok(bent.foes[0].hp < 9, 'the dash went where the line said');
});
test('repair: a won fight gives hull back', () => {
  const f = field({ mods: [{ id: 'repair', lvl: 1 }] });
  f.ship.hull = 5; f.won = true;
  assert.equal(f.result().hull, 6);
});
test('every module is in a slot and has its numbers', () => {
  for (const id of MODULE_IDS) assert.ok(TUNE[id], id);
  assert.deepEqual(['weapon', 'engine', 'shield', 'aux'].map((s) => idsOf(s).length), [5, 3, 3, 6]);
});

test('the aim line foresees a second ram of the same enemy: it bounces first, then goes through, as the dash does', () => {
  const f = field({ at: [6, 7], foes: [{ kind: 'shooter', x: 3, y: 7, hp: 3 }] });
  const tr = f.trace(1, 0, 1), end = tr[tr.length - 1];
  assert.deepEqual(tr.slice(1, 4).map((p) => p[2]), ['bounce', 'wall', 'hit']);
  f.launch(1, 0, 1); dashOut(f);
  assert.equal(f.foes.length, 0);
  assert.ok(near(f.ship.y, end[1], 1e-9) && Math.abs(f.ship.x - end[0]) < 1e-9, `${f.ship.x} vs ${end[0]}`);
});
test('a dash let go in the middle of another ends the first as any dash ends', () => {
  const f = field({ at: [4.5, 12], mods: [{ id: 'shrapnel', lvl: 1 }] });
  f.launch(0, 1, 1); run(f, 0.2);
  f.launch(0, -1, 0.3);
  assert.equal(f.shots.filter((q) => q.mine).length, TUNE.shrapnel.n[0]);
});
test('a new wave does not appear on top of the ship', () => {
  for (let seed = 1; seed < 40; seed++) {
    const f = new Fight({ seed, type: 'patrol', depth: 6 });
    f.ship.x = 4.5; f.ship.y = 3.5;
    for (const e of f.foes) e.hp = 0;
    f.foes.length = 0; f.nextWave();
    for (const e of f.foes) assert.ok((e.x - 4.5) ** 2 + (e.y - 3.5) ** 2 > 1.8 ** 2, `seed ${seed}: ${e.kind} at ${e.x.toFixed(1)},${e.y.toFixed(1)}`);
  }
});
test('spring: what bounces give back is capped, so a dash among close rocks still ends soon', () => {
  const rocks = [];
  for (let y = 1.5; y < 13; y += 2.2) for (let x = 1.2; x < 8.5; x += 2.2) rocks.push({ x, y, r: 0.55 });
  const f = field({ at: [2.3, 12.7], rocks, mods: [{ id: 'spring', lvl: 3 }] });
  f.launch(0.37, 1, 1);
  let t = 0;
  for (; f.ship.dash && t < 10; t += STEP) f.step();
  assert.ok(t < (DASH.max + TUNE.spring.cap[2]) / DASH.speed + 0.1, `the dash lasted ${t.toFixed(2)} s`);
});
test('spikes: a dash that ends inside an enemy it went through costs no hull', () => {
  const f = field({ at: [4.5, 12], mods: [{ id: 'spikes', lvl: 1 }], foes: [{ kind: 'gunship', x: 4.5, y: 8, hp: 9 }] });
  f.ship.layers = 0;
  f.launch(0, 1, DASH.pull);
  dashOut(f); run(f, 0.5);
  assert.equal(f.ship.hull, HULL);
});
test('the rules use no pow and no trigonometry (the same bits on every device)', async () => {
  const fs = await import('node:fs');
  for (const name of ['base', 'core', 'enemies', 'encounters', 'modules']) {
    const src = fs.readFileSync(new URL(`../public/${name}.js`, import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
    assert.ok(!/\*\*|Math\.(sin|cos|tan|atan2?|hypot|pow|exp|log)\b/.test(src), `${name}.js`);
  }
});
