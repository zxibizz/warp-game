// The rules of a fight (public/core.js and what it uses): node --test test/*.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LANES, TOP } from '../public/base.js';
import { Fight, HULL, ENERGY } from '../public/core.js';
import { MODULES, MODULE_IDS, TUNE, MAX_LVL } from '../public/modules.js';
import { ENEMIES, POOLS } from '../public/enemies.js';
import { FIGHT_TYPES } from '../public/encounters.js';
import { playFight, makeBot, apply } from '../public/bot.js';

// an empty field with a given ship; put(kind, lane, row) — an enemy that does nothing by itself
const drill = (ship = {}, depth = 0) => new Fight({ seed: 1, type: 'drill', depth, ship });
const put = (f, kind, lane, row = TOP, o = {}) => { const e = f.spawn(kind, lane, row, o); e.cd = 99; e.aim = null; return e; };
const dummy = (f, lane, row = TOP) => put(f, 'wreck', lane, row, { hp: 50, hpMax: 50 });
const state = (f) => JSON.stringify([f.turn, f.lane, f.hull, f.shield.cells, f.scrap, f.kills, f.enemies.map((e) => [e.kind, e.lane, e.row, e.hp])]);

test('a fight is the same for the same seed and the same player, another for another seed; a copy is a fight of its own', () => {
  const play = (seed) => state(playFight(Fight, { seed, type: 'fleet', depth: 2 }, 'mid'));
  assert.equal(play(7), play(7));
  assert.notEqual(play(7), play(8));
  const f = new Fight({ seed: 3, type: 'fleet', depth: 1 }), before = state(f), c = f.clone();
  c.fire(); c.move(0); c.endTurn(); c.endTurn();
  assert.equal(state(f), before);
  assert.notEqual(state(c), before);
  const d = f.clone();
  f.endTurn(); d.endTurn();
  assert.equal(state(f), state(d), 'a copy goes on exactly as the fight does');
});

test('every kind of fight of the first sector is won by the ace with the starting ship, in a sane number of turns', () => {
  for (const type of FIGHT_TYPES) for (const depth of [0, 2, 3]) for (const seed of [1, 2]) {
    const r = playFight(Fight, { seed, type, depth }, 'ace').result();
    assert.ok(r.won, `${type} depth ${depth} seed ${seed}: lost`);
    assert.ok(r.time >= 4 && r.time <= 20, `${type} depth ${depth} seed ${seed}: ${r.time} turns`);
  }
});

test('a ship that only stands and fires does not beat the first boss, whatever its weapon', () => {
  for (const weapon of ['blaster', 'beam', 'missiles']) for (const seed of [1, 2, 3]) {
    const f = new Fight({ seed, type: 'boss', depth: 3, ship: { weapon: { id: weapon, lvl: 1 }, aux: [{ id: 'drones', lvl: 1 }] } });
    for (let g = 0; !f.over && g < 60; g++) { while (f.canFire()) f.fire(); f.endTurn(); }
    assert.ok(!f.won, `${weapon}, seed ${seed}: the boss is beaten standing still`);
  }
});

test('a turn: three points of energy, a step a lane costs one, a shot one; the next turn they are back', () => {
  const f = drill();
  dummy(f, 2);
  assert.deepEqual([f.energy, f.lane], [ENERGY, 2]);
  assert.ok(f.fire() && f.energy === 2);
  assert.ok(!f.canMove(2) && !f.canMove(-1) && !f.canMove(LANES), 'not onto its own lane, not off the field');
  assert.ok(f.move(4) && f.energy === 0 && f.lane === 4, 'two lanes for two points');
  assert.ok(!f.move(3) && !f.fire());
  assert.ok(!f.idle(), 'the dash is still there');
  assert.ok(f.act() && f.move(0) && f.idle(), 'now nothing is left to do');
  f.endTurn();
  assert.deepEqual([f.turn, f.energy], [2, ENERGY]);
  assert.ok(f.canMove(3) && !f.canMove(4), 'four lanes away is too far');
});

test('what the enemy will do is shown, and done after the turn: stepping out of the lane saves the ship', () => {
  const f = drill();
  const g = f.spawn('gunner', 0, TOP);
  f.plan();
  assert.deepEqual(f.threats().map((t) => [t.lane, t.dmg, t.from]), [[2, 1, g.id]], 'the gunner aims at the ship\'s lane');
  f.endTurn();
  assert.deepEqual([f.shield.cells, f.hull], [2, HULL], 'a shot takes a shield cell');
  f.move(3); f.endTurn();
  assert.deepEqual([f.shield.cells, f.hull, f.hits], [2, HULL, 1], 'out of the lane: no hit; the battery does not recharge in a fight');
  f.endTurn(); f.endTurn(); f.endTurn();
  assert.deepEqual([f.shield.cells, f.hull], [0, HULL - 1], 'no cells left: the hull takes it');
  for (let i = 0; i < 9 && !f.over; i++) f.endTurn();
  assert.ok(f.over && f.lost && !f.won && f.hull === 0);
});

test('those who aim bracket the ship: its lane and the two beside it, never wider; more guns double up on its lane', () => {
  const f = drill();
  for (const lane of [0, 1, 3]) f.spawn('gunner', lane, TOP);
  f.plan();
  assert.deepEqual(f.threats().map((t) => t.lane).sort(), [1, 2, 3]);
  const g = drill();
  for (const lane of [0, 1, 2, 3, 4]) g.spawn('gunner', lane, TOP);
  g.plan();
  assert.deepEqual(g.threats().map((t) => t.lane).sort(), [1, 2, 2, 2, 3], 'five guns: three of them on the ship\'s lane');
});

test('a way out is always left: a lane within two steps that no shot will hit', () => {
  // whatever the enemy has, in every turn of fights played by the bot
  for (const type of ['fleet', 'chase', 'elite', 'boss', 'salvage']) for (const depth of [3, 7, 11]) {
    const f = new Fight({ seed: depth + 5, type, depth }), bot = makeBot('mid');
    for (let g = 0; !f.over && g < 25; g++) {
      const shot = new Set(f.threats().filter((t) => !t.body && !t.delay).map((t) => t.lane));
      const body = new Set(f.threats().filter((t) => t.body).map((t) => t.lane));
      const near = [0, 1, 2, 3, 4].filter((l) => Math.abs(l - f.lane) <= 2);
      if (near.some((l) => !body.has(l))) assert.ok(near.some((l) => !shot.has(l) && !body.has(l)), `${type} depth ${depth} turn ${f.turn}: every lane within two steps is under fire`);
      apply(f, bot(f)); if (!f.over) f.endTurn();
    }
  }
  // a kamikaze that picked its lane a turn ago still dives: it was seen coming, and is no shot to be called off
  const k = drill();
  const kam = k.spawn('kamikaze', 2, TOP);
  for (const lane of [3, 4]) { const e = k.spawn('sniper', lane, TOP); e.cd = 2; }
  k.plan(); k.move(4); k.endTurn();
  assert.ok(k.enemies.includes(kam) && kam.aim.lanes.length === 1, 'its lane is not taken away');
  k.move(2) || k.move(3); k.endTurn();
  assert.ok(!k.enemies.includes(kam) && k.events.some((e) => e.type === 'eshot' && e.self), 'it dives');
  // the fixed lines of fire too: a sniper in every lane leaves the ship a lane
  const f = drill();
  for (const lane of [0, 1, 2, 3, 4]) { const e = f.spawn('sniper', lane, TOP); e.cd = 1; }
  f.plan();
  assert.equal(new Set(f.threats().map((t) => t.lane)).size, 4);
});

test('modules: every one has a slot, numbers, and a level 2 that differs from level 1', () => {
  for (const id of MODULE_IDS) {
    assert.ok(['weapon', 'engine', 'shield', 'aux'].includes(MODULES[id].slot), id);
    assert.ok(Object.values(TUNE[id]).some((v) => Array.isArray(v) && v.length === MAX_LVL && v[0] !== v[1]), `${id}: level 2 changes nothing`);
  }
});

test('weapons: the blaster hits the first in the lane, the beam grows on one target, the missiles find any lane and splash', () => {
  let f = drill();
  const far = dummy(f, 2, TOP), near = dummy(f, 2, 3);
  f.fire();
  assert.deepEqual([near.hp, far.hp], [50 - TUNE.blaster.dmg[0], 50]);
  f = drill({ weapon: { id: 'blaster', lvl: 2 } });
  const a = dummy(f, 2);
  f.fire();
  assert.equal(a.hp, 50 - TUNE.blaster.dmg[1]);
  f = drill({ weapon: { id: 'beam', lvl: 1 } });
  const b = dummy(f, 2), other = dummy(f, 3);
  f.fire(); f.fire(); f.fire();
  assert.equal(50 - b.hp, 1 + 2 + 3, 'the beam: 1, 2, 3');
  f.endTurn(); f.fire();
  assert.equal(50 - b.hp, 10, '… and on into the next turn');
  f.move(3); f.fire();
  assert.equal(50 - other.hp, 1, 'a new target: from the start');
  f = drill({ weapon: { id: 'missiles', lvl: 1 } });
  const m = dummy(f, 1, 3), side = dummy(f, 0, 3), away = dummy(f, 4, 4);
  assert.ok(f.fire() && !f.canFire(), 'once a turn');
  assert.deepEqual([50 - m.hp, 50 - side.hp, 50 - away.hp], [TUNE.missiles.dmg, TUNE.missiles.splash, 0]);
  assert.equal(drill().canFire(), false, 'nothing to fire at');
});

test('a shield in front stops shots, the beam and drones; a blast and the ram go through. A big rock is the same', () => {
  for (const [ship, through] of [[{}, false], [{ weapon: { id: 'beam', lvl: 1 } }, false], [{ weapon: { id: 'missiles', lvl: 1 } }, true]]) {
    const f = drill(ship), e = put(f, 'shielder', 2);
    e.guard = true;
    f.fire();
    assert.equal(e.hp < e.hpMax, through, JSON.stringify(ship));
  }
  const f = drill({ engine: { id: 'ram', lvl: 1 } }), rock = put(f, 'rock', 2, 4, { big: true });
  f.fire();
  assert.equal(rock.hp, rock.hpMax, 'a shot does not break a big rock');
  assert.ok(f.act() && rock.dead, 'the ram does');
});

test('engines: the dash makes a move free, the chrono gives energy, the ram hits hard; each recharges', () => {
  let f = drill();
  assert.ok(f.act() && f.move(0) && f.energy === ENERGY && f.lane === 0, 'the dash: four lanes for nothing');
  assert.ok(f.move(1) && f.energy === ENERGY - 1 && !f.act(), 'only the one move; not again at once');
  for (let i = 0; i < TUNE.dash.cd[0]; i++) { assert.ok(!f.canAct()); f.endTurn(); }
  assert.ok(f.canAct());
  f = drill({ engine: { id: 'chrono', lvl: 1 } });
  f.act();
  assert.equal(f.energy, ENERGY + TUNE.chrono.energy);
  f = drill({ engine: { id: 'ram', lvl: 1 } });
  assert.ok(!f.canAct(), 'nothing to ram');
  const e = dummy(f, 2);
  f.act();
  assert.deepEqual([50 - e.hp, f.energy], [TUNE.ram.dmg[0], ENERGY - TUNE.ram.cost]);
});

test('shields: the mirror returns the shot and comes back, the nova stops the rest of the attacks and hits everyone', () => {
  let f = drill({ shield: { id: 'mirror', lvl: 1 } });
  const g = f.spawn('gunner', 2, TOP);
  f.plan(); f.endTurn();
  assert.deepEqual([f.shield.cells, g.hpMax - g.hp, f.hull], [0, TUNE.mirror.dmg[0], HULL]);
  f.endTurn();
  assert.deepEqual([f.shield.cells, f.hull], [0, HULL - 1], 'hit again at once: the cell had no turn to come back');
  f.move(0); f.endTurn();
  assert.equal(f.shield.cells, 1, 'a turn without hits: the cell is back');
  f = drill({ shield: { id: 'nova', lvl: 1 } });
  f.shield.cells = 1;
  const guns = [0, 1, 2, 3, 4].map((lane) => f.spawn('gunner', lane, TOP));
  for (const e of guns) e.aim = { lanes: [2], dmg: 1 };
  f.endTurn();
  assert.deepEqual([f.hits, f.hull], [1, HULL], 'one hit breaks it, the other four are off');
  assert.ok(guns.every((e) => e.hpMax - e.hp === TUNE.nova.dmg[0]));
  // … and what flies into the ship in that same turn
  const h = drill({ shield: { id: 'nova', lvl: 1 } });
  h.shield.cells = 1;
  h.spawn('gunner', 0, TOP).aim = { lanes: [2], dmg: 1 };
  put(h, 'rock', 2, 2, { big: true });
  h.endTurn();
  assert.deepEqual([h.hits, h.hull], [1, HULL], 'the rock does not land after the nova broke');
  for (let i = 1; i < TUNE.nova.wait[0]; i++) { for (const e of guns) e.aim = null; assert.equal(f.shield.cells, 0); f.move(f.lane ? 0 : 4); f.endTurn(); }
  assert.equal(f.shield.cells, 2, 'recharged, all at once');
});

test('auxiliaries: drones hit the lanes beside, a mine drifts up and goes off, the interceptor stops a shot, the tractor reaches', () => {
  let f = drill({ aux: [{ id: 'drones', lvl: 1 }] });
  const l = dummy(f, 1), own = dummy(f, 2), r = dummy(f, 3);
  f.endTurn();
  assert.deepEqual([50 - l.hp, 50 - own.hp, 50 - r.hp], [1, 0, 1]);
  f = drill({ aux: [{ id: 'mines', lvl: 2 }] });
  const e = put(f, 'gunner', 2, 3, { hp: 50, hpMax: 50 });
  f.endTurn();
  assert.equal(f.mines.length, 1);
  f.endTurn(); f.endTurn();
  assert.ok(50 - e.hp >= TUNE.mines.dmg && f.mines.length <= 1, 'the mine has reached the enemy');
  f = drill({ aux: [{ id: 'pd', lvl: 1 }] });
  f.spawn('gunner', 2, TOP);
  f.plan(); f.endTurn();
  assert.deepEqual([f.hits, f.shield.cells], [0, 3], 'shot down');
  f.endTurn();
  assert.equal(f.hits, 1, 'recharging: the next one lands');
  f = drill({ aux: [{ id: 'tractor', lvl: 1 }] });
  f.drop(3, 2, 4); f.drop(0, 2, 4);
  f.endTurn();
  assert.equal(f.scrap, 5, 'the lane beside is reached (and is worth more), two lanes away is not');
});

test('scrap falls down the lane it was dropped in: taken in that lane, lost in another; a won fight takes the rest', () => {
  const f = drill();
  const e = put(f, 'gunner', 2, 4);
  e.hp = 1;
  f.fire();
  assert.equal(f.drops.length, 1);
  f.endTurn(); f.endTurn();
  assert.equal(f.scrap, ENEMIES.gunner.scrap);
  const g = drill(), q = put(g, 'gunner', 2, 4);
  q.hp = 1; g.fire(); g.move(4); g.endTurn(); g.endTurn();
  assert.equal(g.scrap, 0);
  const h = new Fight({ seed: 1, type: 'elite', depth: 0 });
  for (const x of h.enemies) x.hp = 1;
  h.drop(0, 5, 7);
  h.enemies.filter((x) => x.kind !== 'ace').forEach((x) => h.kill(x));
  h.kill(h.boss()); h.settle();
  assert.ok(h.won && h.scrap >= 7 + ENEMIES.ace.scrap);
});

test('what flies down hits the ship in its lane; a gnat can be shot on the way', () => {
  const f = drill();
  f.spawn('gnat', 2, 2); f.spawn('gnat', 4, 1);
  f.endTurn();
  assert.equal(f.hits, 0);
  assert.ok(f.threats().some((t) => t.lane === 2 && t.body), 'the one about to arrive is shown');
  f.endTurn();
  assert.deepEqual([f.hits, f.enemies.length], [1, 0]);
});

test('the boss: its core cannot be hurt while a turret stands', () => {
  const f = new Fight({ seed: 1, type: 'boss', depth: 3 });
  const core = f.boss();
  assert.ok(core.armor && !f.hurt(core, 5, 'blast'));
  for (const e of f.enemies) if (ENEMIES[e.kind].part) f.kill(e);
  f.settle(); f.endTurn();
  assert.ok(!core.armor && f.hurt(core, 5, 'shot'));
  assert.ok(f.progress() > 0 && f.progress() < 1);
});

test('the salvage: the jump out is the win, after the first turn; whoever is left behind gives nothing', () => {
  const f = new Fight({ seed: 1, type: 'salvage', depth: 1 });
  assert.ok(!f.leave() && !f.over);
  f.endTurn(); f.endTurn();
  const kills = f.kills;
  f.energy = 0; f.engine.cd = 5;
  assert.ok(!f.idle(), 'a turn of a fight one can jump out of does not end by itself');
  assert.ok(f.canLeave() && f.leave());
  assert.ok(f.over && f.won && f.kills === kills);
});

test('the dreadnought of a chase hits a lane once, however many guns have taken the lanes before it', () => {
  const f = new Fight({ seed: 2, type: 'chase', depth: 5 });
  f.enemies = []; f.marks = [];
  for (const lane of [0, 1, 2, 3, 4]) f.spawn('gunner', lane, TOP);
  f.plan();
  for (const m of f.marks) assert.equal(new Set(m.lanes).size, m.lanes.length);
  const lit = new Set(f.threats().filter((t) => !t.from).map((t) => t.lane));
  assert.ok(f.marks.length === 1 && lit.size >= 2, 'it lights lanes of its own even when every gun has aimed');
});

test('the meteors and the chase are won by lasting them out', () => {
  for (const type of ['meteors', 'chase']) {
    const f = playFight(Fight, { seed: 4, type, depth: 1 }, 'ace');
    assert.ok(f.won && f.turn === f.enc.T, `${type}: ${f.turn} turns of ${f.enc.T}`);
  }
});

test('enemies: every kind of the sectors has a price and is drawn', () => {
  for (const pool of POOLS) for (const k of pool) assert.ok(ENEMIES[k].cost >= 1 && ENEMIES[k].hp > 0, k);
  const src = readFileSync(new URL('../public/view.js', import.meta.url), 'utf8');
  for (const k of Object.keys(ENEMIES)) assert.ok(new RegExp(`\\n  ${k}\\(ctx`).test(src), `view.js draws no ${k}`);
});
