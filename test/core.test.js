// The rules of a fight (public/core.js and what it uses): node --test test/*.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { STEP, ROOMS } from '../public/base.js';
import { Fight, HULL, REPAIR, START } from '../public/core.js';
import { MODULES, MODULE_IDS, TUNE, MAX_LVL, L } from '../public/modules.js';
import { FOES, POOLS, foeSpec } from '../public/ships.js';
import { FIGHT_TYPES } from '../public/encounters.js';
import { playFight, makeBot } from '../public/bot.js';

const run = (f, sec) => { for (let i = 0; i < Math.round(sec / STEP) && !f.over; i++) f.step(); return f; };
// a target that never fires, with a given shield; the player's ship as given
function drill(ship = {}, { shield = 0, engine = 0 } = {}) {
  const f = new Fight({ seed: 1, type: 'drill', depth: 0, ship });
  const s = f.foe;
  s.rooms.shield.cap = s.want.shield = shield; s.rooms.engine.cap = s.want.engine = engine; s.rooms.reactor.cap = shield + engine;
  run(f, STEP); s.layers = f.layerCap(s);
  return f;
}
const charge = (f) => { for (const w of f.me.weps) w.charge = w.cd; };
const state = (f) => JSON.stringify([f.t.toFixed(4), f.me.hull, f.foe.hull, f.me.layers, f.foe.layers, ROOMS.map((r) => [f.me.rooms[r].dmg, f.foe.rooms[r].dmg]), f.shots.length]);

test('a fight is the same for the same seed and the same player, another for another seed; a copy goes on the same', () => {
  const play = (seed) => state(playFight(Fight, { seed, type: 'patrol', depth: 2 }, 'mid'));
  assert.equal(play(7), play(7));
  assert.notEqual(play(7), play(8));
  const f = new Fight({ seed: 3, type: 'asteroids', depth: 1 }), bot = makeBot('smart');
  for (let i = 0; i < 600; i++) { bot(f); f.step(); }
  const c = f.clone(), b2 = makeBot('smart');
  for (let i = 0; i < 900; i++) { bot(f); f.step(); b2(c); c.step(); }
  assert.equal(state(f), state(c));
});

test('every kind of fight of the first sector is won by the smart player with the starting ship, in a sane time', () => {
  for (const type of FIGHT_TYPES) for (const depth of [0, 2, 3]) for (const seed of [1, 2]) {
    if (type === 'elite' && depth < 2) continue;   // (the first sector's elites come only in its last column)
    const r = playFight(Fight, { seed, type, depth }, 'smart').result();
    assert.ok(r.won, `${type} depth ${depth} seed ${seed}: lost`);
    assert.ok(r.time > 10 && r.time < 150, `${type} depth ${depth} seed ${seed}: ${r.time.toFixed(0)} s`);
  }
});

test('a held weapon keeps its charge and does not fire; aimed, it fires at every charge', () => {
  const f = drill();
  run(f, 12);
  assert.ok(f.me.weps.every((w) => w.charge >= w.cd), 'charged');
  assert.equal(f.foe.hull, FOES.dummy.hull, 'nothing fired while held');
  f.aim(0, 'weapons');
  run(f, 2);
  const after = f.foe.hull;
  assert.equal(after, FOES.dummy.hull - L(TUNE.laser.shots, 2), 'a volley of the laser landed');
  run(f, f.me.weps[0].cd + 1);
  assert.ok(f.foe.hull < after, 'and it fired again at the next charge');
  assert.ok(f.me.weps[1].charge >= f.me.weps[1].cd && f.me.weps[1].tg === null, 'the held ion still waits');
});

test('a shield layer stops one shot and comes back: one by one the shots do nothing, a volley breaks through', () => {
  const ship = { weapons: [{ id: 'laser', lvl: 1 }, { id: 'laser', lvl: 1 }] };
  // one laser of two shots against two layers: nothing gets through, and the layers come back
  const a = drill(ship, { shield: 2 });
  charge(a); a.aim(0, 'weapons');
  run(a, 1.2); a.aim(0, null);
  assert.equal(a.foe.hull, FOES.dummy.hull);
  run(a, 5);
  assert.equal(a.foe.layers, 2, 'the layers came back');
  // both lasers together: four shots against two layers — two hits
  const b = drill(ship, { shield: 2 });
  charge(b); b.aim(0, 'reactor'); b.aim(1, 'reactor');
  run(b, 1.5); b.aim(0, null); b.aim(1, null);
  assert.equal(b.foe.hull, FOES.dummy.hull - 2);
  assert.equal(b.foe.rooms.reactor.dmg, 2, 'the room hit is broken');
});

test('missiles fly through shields and cost a missile; the ion takes a layer and stops the shield; the beam is weakened by layers', () => {
  const m = drill({ weapons: [{ id: 'missile', lvl: 1 }], missiles: 1 }, { shield: 3 });
  charge(m); m.aim(0, 'engine');
  run(m, 2);
  assert.equal(m.foe.hull, FOES.dummy.hull - L(TUNE.missile.dmg, 1));
  assert.equal(m.me.ammo, 0);
  run(m, 15);
  assert.equal(m.foe.hull, FOES.dummy.hull - L(TUNE.missile.dmg, 1), 'no missiles, no shot');
  const i = drill({ weapons: [{ id: 'ion', lvl: 1 }] }, { shield: 2 });
  charge(i); i.aim(0, 'shield');
  run(i, 1.0); i.aim(0, null);
  assert.equal(i.foe.layers, 1);
  assert.ok(i.foe.rooms.shield.ion > 0, 'the shield stopped');
  run(i, L(TUNE.ion.ion, 1) - 0.2);
  assert.equal(i.foe.layers, 1, 'no recharge while ionized');
  run(i, 3);
  assert.equal(i.foe.layers, 2);
  const b = drill({ weapons: [{ id: 'beam', lvl: 1 }] }, { shield: 1 });
  charge(b); b.aim(0, 'weapons');
  run(b, 0.5); b.aim(0, null);
  assert.equal(b.foe.hull, FOES.dummy.hull - (L(TUNE.beam.power, 1) - 1));
  assert.equal(b.foe.layers, 1, 'the beam takes no layer down');
});

test('an ion through no shield stops the room it hits: stopped weapons do not charge', () => {
  const f = new Fight({ seed: 2, type: 'patrol', depth: 0, ship: { weapons: [{ id: 'ion', lvl: 1 }] } });
  f.foe.layers = 0; f.foe.rooms.shield.cap = 0; f.foe.want.shield = 0;
  for (const w of f.foe.weps) w.charge = 1;
  charge(f); f.aim(0, 'weapons');
  run(f, 1.0); f.aim(0, null);
  assert.ok(f.foe.rooms.weapons.ion > 0);
  const c = f.foe.weps.map((w) => w.charge);
  run(f, 0.5);
  assert.deepEqual(f.foe.weps.map((w) => w.charge), c);
});

test('power: the reactor is shared out; a wish beyond it is refused; a broken room holds less and mends by itself', () => {
  const f = drill({ engine: { id: 'thrusters', lvl: 2 } });
  const me = f.me;
  assert.equal(me.rooms.reactor.cap, START.reactor);
  assert.deepEqual([me.pow.shield, me.pow.weapons, me.pow.engine], [2, 2, 1], 'what does not fit is off from the start');
  assert.ok(!f.power('engine', 1), 'the reactor is full');
  assert.ok(f.power('shield', -1) && f.power('engine', 1));
  assert.deepEqual([me.pow.shield, me.pow.engine], [1, 2]);
  run(f, STEP); assert.equal(me.layers, 1, 'a layer less');
  assert.ok(f.toggle(1) && f.power('shield', 1), 'a weapon off gives its power back');
  assert.ok(!me.weps[1].pow);
  assert.ok(!f.toggle(1), 'no free cell to turn it back on');
  assert.ok(f.power('engine', -1) && f.toggle(1));
  // a hit on the reactor: the engine loses its power first, then the weapons; the shield keeps it
  me.rooms.reactor.dmg = 2; f.step();
  assert.deepEqual([me.pow.shield, me.pow.weapons, me.pow.engine], [2, 1, 0]);
  run(f, REPAIR * 2 + 0.2);
  assert.equal(me.rooms.reactor.dmg, 0, 'mended');
  assert.deepEqual([me.pow.shield, me.pow.weapons, me.pow.engine], [2, 2, 1], 'and the power is back where it was wanted');
  // a reactor too small for everything: the engine keeps a cell (the jump drive must charge), the weapons theirs,
  // the shield gets the rest
  const g = drill({ shield: { id: 'barrier', lvl: 2 } });
  assert.deepEqual([g.me.pow.shield, g.me.pow.weapons, g.me.pow.engine], [2, 2, 1]);
});

test('the engine makes shots miss; the cloak lets nothing hit; the afterburner most', () => {
  const tries = (eng, press) => {
    let hits = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const f = new Fight({ seed, type: 'drill', depth: 0, ship: { engine: eng, aux: [{ id: 'cloak', lvl: 1 }], reactor: 8 } });
      f.me.layers = 0; f.me.rooms.shield.cap = 0; f.me.want.shield = 0;
      if (press) f.press(press);
      f.shoot(1, 0, 'laser', 'weapons', { dmg: 1 });
      run(f, 1.2);
      hits += HULL - f.me.hull;
    }
    return hits;
  };
  const plain = tries({ id: 'thrusters', lvl: 1 }), fast = tries({ id: 'thrusters', lvl: 3 });
  assert.ok(plain > fast, `${plain} hits at one cell of the engine, ${fast} at three`);
  assert.equal(tries({ id: 'thrusters', lvl: 1 }, 'cloak'), 0);
  assert.ok(tries({ id: 'afterburner', lvl: 1 }, 'afterburner') < 15);
});

test('the jump drive charges with the engine and ends the fight: a chase is won by it, elsewhere it is a retreat; no jump from a boss', () => {
  const c = new Fight({ seed: 1, type: 'chase', depth: 0 });
  assert.ok(!c.jump());
  c.me.jump = 1;
  assert.ok(c.jump());
  run(c, 2);
  assert.ok(c.over && c.won && c.fled && c.result().scrap > 0);
  const p = new Fight({ seed: 1, type: 'patrol', depth: 0 });
  p.me.jump = 1; p.jump(); run(p, 2);
  const r = p.result();
  assert.ok(r.fled && !r.won && r.scrap === 0);
  const b = new Fight({ seed: 1, type: 'boss', depth: 3 });
  run(b, 60);
  assert.ok(b.me.jump === 0 && !b.canJump());
  const fast = new Fight({ seed: 1, type: 'patrol', depth: 0, ship: { engine: { id: 'warpcore', lvl: 1 } } }), slow = new Fight({ seed: 1, type: 'patrol', depth: 0 });
  run(fast, 10); run(slow, 10);
  assert.ok(fast.me.jump > slow.me.jump * 1.5);
});

test('the boss brings more weapons online as its hull goes down', () => {
  const f = new Fight({ seed: 1, type: 'boss', depth: 3 });
  const n = f.foe.weps.length;
  f.foe.hull = Math.floor(f.foe.hullMax * 0.6); f.step();
  assert.equal(f.foe.weps.length, n + 1);
  f.foe.hull = Math.floor(f.foe.hullMax * 0.3); f.step();
  assert.equal(f.foe.weps.length, n + 2);
  assert.ok(f.foe.rooms.shield.cap > FOES.flagship.shield);
});

test('modules: every one has a slot and numbers; a weapon has a cost and a charge; levels change something', () => {
  for (const id of MODULE_IDS) {
    assert.ok(['weapon', 'engine', 'shield', 'aux'].includes(MODULES[id].slot), id);
    assert.ok(TUNE[id], id);
    if (MODULES[id].slot === 'weapon') assert.ok(TUNE[id].cost >= 1 && TUNE[id].cd, id);
    assert.ok(Object.values(TUNE[id]).some((v) => Array.isArray(v) && v.length === MAX_LVL && v[0] !== v[MAX_LVL - 1]), `${id}: levels change nothing`);
  }
  for (const pool of POOLS) for (const k of pool) assert.ok(FOES[k] && foeSpec(k, 0).weapons.every((w) => MODULES[w.id]?.slot === 'weapon'), k);
});

test('the smart player loses less hull than the lazy one', () => {
  const lost = { smart: 0, lazy: 0 };
  for (const skill of ['smart', 'lazy']) for (let seed = 1; seed <= 8; seed++) for (const type of ['patrol', 'nebula']) {
    const r = playFight(Fight, { seed, type, depth: seed % 4 }, skill).result();
    lost[skill] += HULL - r.hull;
  }
  assert.ok(lost.smart < lost.lazy * 0.75, `hull lost: smart ${lost.smart}, lazy ${lost.lazy}`);
});
