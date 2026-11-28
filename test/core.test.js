// The rules of a fight (public/core.js and what it uses): node --test test/*.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LANES, TOP, STEP } from '../public/base.js';
import { Fight, HULL } from '../public/core.js';
import { MODULES, MODULE_IDS, TUNE, MAX_LVL } from '../public/modules.js';
import { ENEMIES, POOLS } from '../public/enemies.js';
import { FIGHT_TYPES } from '../public/encounters.js';
import { playFight } from '../public/bot.js';

const run = (f, sec) => { for (let i = 0; i < Math.round(sec / STEP) && !f.over; i++) f.step(); return f; };
// an empty field with a given ship; dummy — a target that neither moves nor fires
const drill = (ship = {}, depth = 0) => new Fight({ seed: 1, type: 'drill', depth, ship });
const dummy = (f, lane, y = 4) => f.spawn('wreck', lane, y, { hp: 50, hpMax: 50 });
const quiet = (f) => { f.weapon.cd = 1e9; };   // (the weapon holds its fire)
const state = (f) => JSON.stringify([f.t.toFixed(4), f.lane, f.hull, f.shield.cells, f.scrap, f.kills, f.enemies.map((e) => [e.kind, e.lane, e.y.toFixed(3), e.hp])]);

test('a fight is the same for the same seed and the same pilot, another for another seed; a copy goes on the same', () => {
  const play = (seed) => state(playFight(Fight, { seed, type: 'fleet', depth: 2 }, 'mid'));
  assert.equal(play(7), play(7));
  assert.notEqual(play(7), play(8));
  const f = new Fight({ seed: 3, type: 'fleet', depth: 1 });
  run(f, 3);
  const c = f.clone();
  run(f, 4); run(c, 4);
  assert.equal(state(f), state(c));
});

test('every kind of fight of the first sector is won by the ace with the starting ship, in a sane time', () => {
  for (const type of FIGHT_TYPES) for (const depth of [0, 2, 3]) for (const seed of [1, 2]) {
    const r = playFight(Fight, { seed, type, depth }, 'ace').result();
    assert.ok(r.won, `${type} depth ${depth} seed ${seed}: lost`);
    assert.ok(r.time > 10 && r.time < 120, `${type} depth ${depth} seed ${seed}: ${r.time.toFixed(0)} s`);
  }
});

test('a ship that never moves does not beat the first boss, whatever its weapon', () => {
  for (const weapon of ['blaster', 'beam', 'missiles']) for (const seed of [1, 2]) {
    const f = run(new Fight({ seed, type: 'boss', depth: 3, ship: { weapon: { id: weapon, lvl: 1 } } }), 200);
    assert.ok(!f.won, `${weapon}, seed ${seed}: the boss is beaten standing still`);
  }
});

test('health: a shot takes a shield cell, then hull cells; the shield comes back, the hull does not', () => {
  const f = drill();
  const shot = () => { f.bullet(f.lane, 1.2); run(f, 0.6); };
  shot(); shot();
  assert.deepEqual([f.shield.cells, f.hull], [0, HULL]);
  shot();
  assert.deepEqual([f.shield.cells, f.hull], [0, HULL - 1]);
  run(f, 8);
  assert.deepEqual([f.shield.cells, f.hull], [2, HULL - 1]);
  for (let i = 0; i < 12 && !f.lost; i++) { f.shield.cells = 0; shot(); run(f, 0.6); }
  run(f, 2);
  assert.ok(f.over && !f.won && f.hull === 0);
});

test('a shot hits only its own lane: a step aside in time and it passes', () => {
  const f = drill();
  f.bullet(3, 1.2);
  run(f, 1);
  assert.equal(f.hits, 0, 'a shot down the next lane');
  f.bullet(2, 2);
  run(f, 0.1);
  assert.ok(f.go(1));
  run(f, 1);
  assert.equal(f.hits, 0, 'stepped out of the lane');
  const g = drill();
  assert.ok(g.go(1) && g.go(1) && !g.go(1), 'not off the field');
});

test('modules: every one has a slot, numbers, and a level 2 that differs from level 1', () => {
  for (const id of MODULE_IDS) {
    assert.ok(['weapon', 'engine', 'shield', 'aux'].includes(MODULES[id].slot), id);
    assert.ok(Object.values(TUNE[id]).some((v) => Array.isArray(v) && v.length === MAX_LVL && v[0] !== v[1]), `${id}: level 2 changes nothing`);
  }
});

test('weapons: the blaster hits the first up the lane, the beam burns harder with time, the missiles find any lane', () => {
  let f = drill();
  const far = dummy(f, 2, 6), near = dummy(f, 2, 3), side = dummy(f, 3, 3);
  run(f, 1);
  assert.ok(near.hp <= 47 && near.hp >= 45 && far.hp === 50 && side.hp === 50, `the blaster: ${50 - near.hp}`);
  f = drill({ weapon: { id: 'blaster', lvl: 2 } });
  const two = dummy(f, 2);
  run(f, 1);
  assert.ok(50 - two.hp > 5, 'level 2 hits harder');
  f = drill({ weapon: { id: 'beam', lvl: 1 } });
  const b = dummy(f, 2);
  run(f, 0.5); const d1 = 50 - b.hp;
  run(f, 2); const before = b.hp; run(f, 0.5); const d2 = before - b.hp;
  assert.ok(d1 > 0 && d2 > d1 * 2, `the beam: ${d1.toFixed(2)} in the first half second, ${d2.toFixed(2)} later`);
  f = drill({ weapon: { id: 'missiles', lvl: 1 } });
  const away = dummy(f, 0);
  run(f, 2);
  assert.ok(away.hp < 50, 'a missile reaches an enemy two lanes away');
});

test('a shield in front stops shots and the beam; a blast goes through. A big rock is the same', () => {
  for (const [weapon, through] of [['blaster', false], ['beam', false], ['missiles', true]]) {
    const f = drill({ weapon: { id: weapon, lvl: 1 } });
    const e = f.spawn('shielder', 2, 5);
    e.cd = 99;
    run(f, 2);
    assert.equal(e.hp < e.hpMax, through, weapon);
  }
  const f = drill();
  const rock = f.spawn('rock', 2, 6, { big: true });
  run(f, 1);
  assert.equal(rock.hp, rock.hpMax, 'a shot does not break a big rock');
  run(f, 3);
  assert.ok(f.hits === 1 && f.shield.cells === 1, 'it lands on the ship');
});

test('engines: the dash lets a shot through, the chrono slows the world, the ram burns what comes down; each recharges', () => {
  let f = drill();
  assert.ok(f.act());
  f.bullet(2, 0.6);
  run(f, 0.5);
  assert.equal(f.hits, 0, 'the dash');
  assert.ok(!f.act(), 'not again before it recharges');
  run(f, TUNE.dash.cd[0] + 1);
  assert.ok(f.act());
  f = drill({ engine: { id: 'chrono', lvl: 1 } });
  f.bullet(0, 5);
  f.act(); run(f, 1);
  assert.ok(Math.abs(f.eb[0].y - (5 - f.eb[0].v * TUNE.chrono.slow)) < 0.05, 'the chrono');
  f = drill({ engine: { id: 'ram', lvl: 1 } });
  quiet(f);
  f.act();
  const g = f.spawn('gnat', 2, 1.5);
  f.bullet(2, 1);
  run(f, 1);
  assert.ok(g.dead && f.hits === 0 && f.eb.length === 0, 'the ram');
});

test('shields: the mirror sends the shot back up the lane, the nova wipes the shots around when it breaks', () => {
  let f = drill({ shield: { id: 'mirror', lvl: 1 } });
  quiet(f);
  const e = f.spawn('gunner', 2, 5);
  e.cd = 99;
  f.bullet(2, 1);
  run(f, 2);
  assert.ok(e.hp < e.hpMax && f.hull === HULL, 'the mirror');
  f = drill({ shield: { id: 'nova', lvl: 1 } });
  f.shield.cells = 1; f.shield.wait = 5;   // (else it is full again at once)
  for (const lane of [1, 3]) f.bullet(lane, 2);
  f.bullet(2, 0.8);
  run(f, 0.2);
  assert.equal(f.eb.length, 0, 'the nova');
});

test('auxiliaries: drones fire up the lanes beside, a mine waits in its lane, the interceptor shoots a shot down, the tractor reaches', () => {
  let f = drill({ aux: [{ id: 'drones', lvl: 1 }] });
  quiet(f);
  const l = dummy(f, 1), own = dummy(f, 2), r = dummy(f, 3);
  run(f, 2);
  assert.ok(l.hp < 50 && r.hp < 50 && own.hp === 50, 'drones');
  f = drill({ aux: [{ id: 'mines', lvl: 1 }] });
  quiet(f);
  run(f, 1.1);
  assert.equal(f.mines.length, 1, 'a mine is left');
  f.go(1);
  const g = f.spawn('gnat', 2, 3);
  run(f, 2);
  assert.ok(g.dead && f.hits === 0, 'the mine goes off under a gnat');
  f = drill({ aux: [{ id: 'pd', lvl: 1 }] });
  f.bullet(2, 3);
  run(f, 1);
  assert.deepEqual([f.hits, f.eb.length], [0, 0], 'the interceptor');
  f = drill({ aux: [{ id: 'tractor', lvl: 1 }] });
  f.drop(3, 1, 4); f.drop(0, 1, 4);
  run(f, 1.5);
  assert.equal(f.scrap, 5, 'the lane beside is reached (and scrap is worth more), two lanes away is not');
});

test('scrap falls down the lane of the wreck: taken in that lane, lost in another; a won fight takes the rest', () => {
  const f = drill();
  f.spawn('gunner', 2, 3, { hp: 1, cd: 99 });
  run(f, 3);
  assert.equal(f.scrap, ENEMIES.gunner.scrap);
  const g = drill();
  g.spawn('gunner', 2, 3, { hp: 1, cd: 99 });
  run(g, 0.4); g.go(1); g.go(1);
  run(g, 3);
  assert.equal(g.scrap, 0);
  const h = new Fight({ seed: 1, type: 'elite', depth: 0 });
  h.drop(0, 5, 7);
  h.kill(h.boss()); h.step();
  assert.ok(h.winning && h.scrap >= 7 + ENEMIES.ace.scrap);
});

test('what flies down hits the ship in its lane, unless shot on the way', () => {
  const f = drill();
  quiet(f);
  f.spawn('gnat', 2, 2); f.spawn('gnat', 4, 2);
  run(f, 2);
  assert.equal(f.hits, 1);
  const g = drill();
  g.spawn('gnat', 2, 4);
  run(g, 3);
  assert.equal(g.hits, 0, 'shot down');
});

test('the boss: its core cannot be hurt while a turret stands', () => {
  const f = new Fight({ seed: 1, type: 'boss', depth: 3 });
  run(f, 2);
  const core = f.boss();
  assert.ok(core.armor && !f.hurt(core, 5, 'blast'));
  for (const e of f.enemies) if (ENEMIES[e.kind].part) f.kill(e);
  run(f, 0.1);
  assert.ok(!core.armor && f.hurt(core, 5, 'shot'));
  assert.ok(f.progress() > 0 && f.progress() < 1);
});

test('the salvage: the jump out is the win, after a moment; whoever is left behind gives nothing', () => {
  const f = new Fight({ seed: 1, type: 'salvage', depth: 1 });
  assert.ok(!f.leave());
  run(f, 10);
  const kills = f.kills;
  assert.ok(f.enemies.some((e) => !ENEMIES[e.kind].neutral), 'enemies are there');
  assert.ok(f.leave());
  run(f, 2);
  assert.ok(f.over && f.won && f.kills === kills);
});

test('the meteors and the chase are won by lasting them out', () => {
  for (const type of ['meteors', 'chase']) {
    const f = playFight(Fight, { seed: 4, type, depth: 1 }, 'ace');
    assert.ok(f.won && Math.abs(f.t - f.enc.T) < 2, `${type}: ${f.t.toFixed(1)} s of ${f.enc.T}`);
  }
});

test('enemies: every kind of the sectors has a price, a lane to stand in, and is drawn', () => {
  for (const pool of POOLS) for (const k of pool) assert.ok(ENEMIES[k].cost >= 1 && ENEMIES[k].hp > 0, k);
  const f = new Fight({ seed: 5, type: 'fleet', depth: 11 });
  for (let i = 0; i < 40 / STEP; i++) { f.step(); for (const e of f.enemies) assert.ok(e.lane >= 0 && e.lane < LANES && e.y <= TOP + 3, `${e.kind} off the field`); }
  const src = readFileSync(new URL('../public/view.js', import.meta.url), 'utf8');
  for (const k of Object.keys(ENEMIES)) assert.ok(new RegExp(`\\n  ${k}\\(ctx`).test(src), `view.js draws no ${k}`);
});
