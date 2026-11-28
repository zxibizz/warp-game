// The rules of a fight (public/core.js and what it uses): node --test test/*.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { W, STEP } from '../public/base.js';
import { Fight, HULL, SHIP_R } from '../public/core.js';
import { MODULES, MODULE_IDS, TUNE, MAX_LVL, MAGNET } from '../public/modules.js';
import { ENEMIES, POOLS } from '../public/enemies.js';
import { FIGHT_TYPES } from '../public/encounters.js';
import { playFight, makeBot } from '../public/bot.js';

const run = (f, sec) => { for (let i = 0; i < sec / STEP && !f.over; i++) f.step(); return f; };
// a fight with nothing in it but what the test puts there
const empty = (ship = {}, opts = {}) => {
  const f = new Fight({ seed: 1, type: 'meteors', depth: 0, ship, ...opts });
  f.enc = { update() {}, done: () => false, progress: () => 0 };
  return f;
};
const state = (f) => JSON.stringify([f.t, f.ship.x, f.ship.y, f.ship.hull, f.scrap, f.kills, f.enemies.length, f.eb.length]);

test('a fight is the same for the same seed and the same pilot, another for another seed', () => {
  const play = (seed) => state(playFight(Fight, { seed, type: 'fleet', depth: 2 }, 'mid'));
  assert.equal(play(7), play(7));
  assert.notEqual(play(7), play(8));
});

test('every kind of fight of the first sector is won by the ace with the starting ship, in a sane time', () => {
  for (const type of FIGHT_TYPES) for (const depth of [0, 2, 3]) for (const seed of [1, 2]) {
    const f = playFight(Fight, { seed, type, depth }, 'ace'), r = f.result();
    assert.ok(r.won, `${type} depth ${depth} seed ${seed}: lost`);
    assert.ok(r.time > 25 && r.time < 140, `${type} depth ${depth} seed ${seed}: ${r.time.toFixed(0)} s`);
  }
});

test('a ship that does not move does not get through the first sector, whatever it carries', () => {
  const ship = { weapon: { id: 'missiles', lvl: 2 }, engine: { id: 'dash', lvl: 2 }, shield: { id: 'accu', lvl: 2 }, aux: [{ id: 'drones', lvl: 2 }, { id: 'pd', lvl: 2 }] };
  for (const weapon of ['blaster', 'beam', 'missiles']) for (const seed of [1, 2, 3]) {
    const f = run(new Fight({ seed, type: 'boss', depth: 3, ship: { ...ship, weapon: { id: weapon, lvl: 2 } } }), 200);
    assert.ok(!f.won, `${weapon}, seed ${seed}: the boss is beaten standing still`);
  }
});

test('health: a bullet takes a shield cell, then hull cells; the hull does not come back, the shield does', () => {
  const f = empty();
  const hit = () => { f.bullet(f.ship.x, f.ship.y + 0.3, 0, -6); run(f, 0.2); f.ship.inv = 0; };
  hit(); hit();
  assert.deepEqual([f.ship.shield.cells, f.ship.hull], [0, HULL]);
  hit();
  assert.deepEqual([f.ship.shield.cells, f.ship.hull], [0, HULL - 1]);
  run(f, 12);
  assert.deepEqual([f.ship.shield.cells, f.ship.hull], [2, HULL - 1]);
  for (let i = 0; i < 9 && !f.lost; i++) { f.ship.shield.cells = 0; hit(); }
  run(f, 3);
  assert.ok(f.over && !f.won && f.ship.hull === 0);
});

test('the hit box is small: a bullet passing half a ship away does nothing', () => {
  const f = empty();
  f.bullet(f.ship.x + SHIP_R + 0.2, f.ship.y + 1, 0, -6);
  run(f, 0.5);
  assert.equal(f.hits, 0);
});

test('the ship follows the finger one to one and stays in the field', () => {
  const f = empty();
  f.steer(1.5, 2); run(f, 0.3);
  assert.ok(Math.abs(f.ship.x - (W / 2 + 1.5)) < 1e-6 && Math.abs(f.ship.y - 4.6) < 1e-6);
  f.steer(50, -50); run(f, 1);
  assert.ok(f.ship.x <= f.bounds.x1 && f.ship.y >= f.bounds.y0);
});

test('modules: every one has a slot, numbers, and a level 2 that differs from level 1', () => {
  for (const id of MODULE_IDS) {
    assert.ok(['weapon', 'engine', 'shield', 'aux'].includes(MODULES[id].slot), id);
    assert.ok(Object.values(TUNE[id]).some((v) => Array.isArray(v) && v.length === MAX_LVL && v[0] !== v[1]), `${id}: level 2 changes nothing`);
  }
});

const target = (f, kind = 'gunner', y = 9) => { const e = f.spawn(kind, f.ship.x, y, { sx: f.ship.x, sy: y }); e.on = true; e.cd = 99; return e; };
test('weapons: the blaster shoots straight (two barrels at level 2), the beam burns harder with time, the missiles home', () => {
  let f = empty({ weapon: { id: 'blaster', lvl: 2 } });
  run(f, 0.05);
  assert.equal(f.pb.length, 2);
  f = empty({ weapon: { id: 'beam', lvl: 1 } });
  const e = target(f, 'carrier'); e.cd = 99;
  run(f, 0.5); const d1 = e.hpMax - e.hp;
  run(f, 2); const before = e.hp; run(f, 0.5); const d2 = before - e.hp;
  assert.ok(d1 > 0 && d2 > d1 * 1.5, `the beam: ${d1.toFixed(2)} in the first half second, ${d2.toFixed(2)} later`);
  f = empty({ weapon: { id: 'missiles', lvl: 1 } });
  const side = f.spawn('gunner', 1, 10, { sx: 1, sy: 10 }); side.on = true; side.cd = 99;
  run(f, 4);
  assert.ok(side.hp < side.hpMax || side.dead, 'a missile reaches an enemy far to the side');
});

test('a shielder stops shots and the beam with its shield; a blast and the ram go through', () => {
  for (const [weapon, through] of [['blaster', false], ['beam', false], ['missiles', true]]) {
    const f = empty({ weapon: { id: weapon, lvl: 1 } });
    const e = f.spawn('shielder', f.ship.x, 9, {}); e.on = true;
    for (let i = 0; i < 2 / STEP; i++) { e.c = 0; f.step(); }   // (kept in the guarded part of its cycle)
    assert.equal(e.hp < e.hpMax, through, weapon);
  }
});

test('engines: a dash leaps through a bullet, the chrono slows the world, the ram burns what is ahead', () => {
  let f = empty();
  f.steer(0.5, 0); run(f, 0.05);
  const x0 = f.ship.x;
  assert.ok(f.act());
  f.bullet(f.ship.x + 1, f.ship.y, 0, 0);
  run(f, 0.2);
  assert.ok(Math.abs(f.ship.x - x0 - TUNE.dash.far) < 0.05 && f.hits === 0, 'the dash');
  assert.ok(!f.act(), 'not again before it recharges');
  f = empty({ engine: { id: 'chrono', lvl: 1 } });
  f.bullet(1, 10, 0, -4); f.act(); run(f, 1);
  assert.ok(Math.abs(f.eb[0].y - (10 - 4 * TUNE.chrono.slow)) < 0.05, 'the chrono');
  f = empty({ engine: { id: 'ram', lvl: 1 } });
  const e = target(f, 'gunner', f.ship.y + 0.9);
  f.act(); f.bullet(f.ship.x, f.ship.y + 0.7, 0, -1); run(f, 0.5);
  assert.ok(e.hp < e.hpMax && f.hits === 0 && f.eb.length === 0, 'the ram');
});

test('shields: the mirror sends the bullet back, the nova wipes the bullets around when it breaks', () => {
  let f = empty({ shield: { id: 'mirror', lvl: 1 } });
  const e = target(f);
  f.ship.weapon.cd = 99;
  f.bullet(f.ship.x, f.ship.y + 0.3, 0, -6); run(f, 1.5);
  assert.ok(e.hp < e.hpMax && f.ship.hull === HULL, 'the mirror');
  f = empty({ shield: { id: 'nova', lvl: 1 } });
  f.ship.shield.cells = 1; f.ship.shield.wait = 5;
  for (let i = 0; i < 6; i++) f.bullet(f.ship.x + 1 + i * 0.3, f.ship.y + 1, 0, 0);
  f.bullet(f.ship.x, f.ship.y + 0.3, 0, -6); run(f, 0.2);
  assert.equal(f.eb.length, 0, 'the nova');
});

test('auxiliaries: drones shoot, mines lie behind and go off, the interceptor shoots a bullet down, the tractor pulls', () => {
  let f = empty({ aux: [{ id: 'drones', lvl: 1 }] });
  f.ship.weapon.cd = 99;
  const e = target(f); run(f, 2);
  assert.ok(e.hp < e.hpMax, 'drones');
  f = empty({ aux: [{ id: 'mines', lvl: 1 }] });
  f.ship.weapon.cd = 99; run(f, 0.5);
  const mine = f.pb.find((p) => p.k === 'pmine');
  assert.ok(mine, 'a mine is left');
  const g = f.spawn('gnat', mine.x, mine.y + 2, {}); run(f, 1.2);
  assert.ok(g.dead, 'a mine goes off under a gnat');
  f = empty({ aux: [{ id: 'pd', lvl: 1 }] });
  f.bullet(f.ship.x, f.ship.y + 2, 0, -3); run(f, 0.3);
  assert.equal(f.eb.length, 0, 'the interceptor');
  f = empty({ aux: [{ id: 'tractor', lvl: 1 }] });
  assert.ok(f.ship.magnet > MAGNET && f.ship.gain > 1, 'the tractor');
  f.picks.push({ x: f.ship.x + 3, y: f.ship.y, vx: 0, vy: 0, v: 4 }); run(f, 1);
  assert.equal(f.scrap, 5);
});

test('the boss: its core cannot be hurt while a turret stands', () => {
  const f = new Fight({ seed: 1, type: 'boss', depth: 3 });
  run(f, 4);
  const core = f.boss();
  assert.ok(core.armor && !f.hurt(core, 5, 'blast'));
  for (const e of f.enemies) if (ENEMIES[e.kind].part) f.kill(e);
  run(f, 0.1);
  assert.ok(!core.armor && f.hurt(core, 5, 'shot'));
  assert.ok(f.progress() > 0 && f.progress() < 1);
});

test('the salvage: the jump out is the win, and only after a moment', () => {
  const f = new Fight({ seed: 1, type: 'salvage', depth: 1 });
  f.leave(); run(f, 1);
  assert.ok(!f.winning);
  const bot = makeBot('ace');
  for (let i = 0; i < 6 / STEP; i++) { bot(f); f.step(); }
  assert.ok(f.canLeave());
  for (let i = 0; i < 4 / STEP; i++) f.step();   // (the ship stands still: the first reinforcements arrive)
  const kills = f.kills, lying = f.picks.reduce((a, p) => a + p.v, 0), had = f.scrapF;
  assert.ok(f.enemies.some((e) => !ENEMIES[e.kind].neutral), 'enemies are there');
  f.leave(); run(f, 3);
  assert.ok(f.over && f.won);
  assert.equal(f.kills, kills, 'whoever is left behind is not counted as shot');
  assert.ok(f.scrapF <= had + lying + 1e-6, 'and gives nothing: only the scrap already lying about is taken along');
});

test('enemies: every kind of the sectors has a price and is drawn', async () => {
  for (const pool of POOLS) for (const k of pool) assert.ok(ENEMIES[k].cost >= 1 && ENEMIES[k].hp > 0, k);
  const src = (await import('node:fs')).readFileSync(new URL('../public/view.js', import.meta.url), 'utf8');
  for (const k of Object.keys(ENEMIES)) assert.ok(new RegExp(`\\n  ${k}\\(ctx`).test(src), `view.js draws no ${k}`);
});
