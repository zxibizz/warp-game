// The rules of a run (public/run.js): the map, the rewards, the shipyard; whole runs played by the bot.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Fight, HULL } from '../public/core.js';
import { MODULES, MODULE_IDS } from '../public/modules.js';
import { FIGHT_TYPES } from '../public/encounters.js';
import * as R from '../public/run.js';
import { playRun } from '../public/bot.js';
import en from '../public/lang/en.js';

const won = (run, scrap = 30) => R.finish(run, { won: true, hull: run.hull, scrap, time: 9, kills: 1 });

test('the map: every node can be reached and leads on; a column has no kind twice; elites come late', () => {
  for (let seed = 1; seed <= 300; seed++) for (let sector = 0; sector < R.SECTORS; sector++) {
    const run = R.newRun(seed);
    run.sector = sector;
    const map = R.genSector(run);
    assert.deepEqual(map.map((c) => c.length), R.COLS);
    map.forEach((col, c) => {
      assert.equal(new Set(col.map((q) => q.type)).size, col.length, `seed ${seed}: a kind twice in column ${c}`);
      col.forEach((q, i) => {
        assert.ok(FIGHT_TYPES.includes(q.type) && q.type !== 'boss');
        if (q.type === 'elite') { assert.ok(c >= (sector === 0 ? R.COLS.length - 1 : 1), `seed ${seed}: an elite too early`); assert.ok(MODULES[q.reward.id]); }
        if (c === 0) assert.ok(['patrol', 'asteroids'].includes(q.type));
        if (c + 1 < map.length) { assert.ok(q.next.length >= 1 && q.next.every((j) => j >= 0 && j < map[c + 1].length)); }
        if (c > 0) assert.ok(map[c - 1].some((p) => p.next.includes(i)), `seed ${seed}: no way to node ${i} of column ${c}`);
      });
    });
  }
});

test('a run goes map → fight → reward → … → shipyard → boss → the next sector, and is won after the last boss', () => {
  const run = R.newRun(5);
  let fights = 0;
  for (let guard = 0; guard < 60 && run.phase !== 'won'; guard++) {
    if (run.phase === 'map') {
      const opts = R.options(run);
      assert.ok(opts.length >= 1);
      assert.equal(R.enter(run, 99), null, 'a node one cannot fly to');
      const spec = R.enter(run, opts[0]);
      assert.deepEqual(spec, R.fightSpec(run), 'the fight of a node is the same however often it is asked for');
      assert.equal(spec.depth, run.sector * 4 + run.col);
      fights++; won(run);
    } else if (run.phase === 'reward') {
      assert.ok(run.offers.length >= 1 && run.offers.every((id) => !R.installed(run).includes(id)));
      assert.ok(R.take(run, run.offers[0], 1));
    } else if (run.phase === 'yard') { const spec = R.toBoss(run); assert.equal(spec.type, 'boss'); fights++; won(run); }
  }
  assert.equal(run.phase, 'won');
  assert.equal(fights, R.SECTORS * (R.COLS.length + 1));
});

test('rewards: scrap counts twice at a scrap node; a module can be left for scrap; a boss repairs', () => {
  const run = R.newRun(3);
  const i = R.options(run)[0], node = run.map[0][i];
  R.enter(run, i); run.hull = 3; won(run, 10);
  assert.equal(run.scrap, node.reward.kind === 'scrap' ? 20 : 10);
  if (run.phase === 'reward') { const s = run.scrap; assert.ok(R.take(run, null)); assert.equal(run.scrap, s + R.PRICE.skip); }
  while (run.phase !== 'yard') { if (run.phase === 'map') { R.enter(run, R.options(run)[0]); won(run, 0); } else R.take(run, null); }
  R.toBoss(run); won(run, 0);
  assert.equal(run.hull, 3 + R.BOSS_REPAIR);
  assert.equal(run.offers.length, 3);
  // the last boss: nothing more to choose, the run is won at once
  R.take(run, null); run.sector = R.SECTORS - 1; run.phase = 'yard';
  R.toBoss(run); won(run, 0);
  assert.equal(run.phase, 'won');
});

test('the shipyard: levels belong to the slots, everything costs scrap, the hull is repaired point by point', () => {
  const run = R.newRun(9);
  run.phase = 'yard'; run.scrap = 0; run.hull = HULL - 2; run.stock = ['arc', 'drones'];
  assert.ok(!R.buyLevel(run, 'w0') && !R.repair(run) && !R.buyModule(run, 'arc') && !R.reroll(run));
  run.scrap = 500;
  assert.ok(R.buyLevel(run, 'w0') && R.buyLevel(run, 'w0'));
  assert.ok(!R.buyLevel(run, 'w0'), 'no level above the last');
  assert.ok(!R.buyLevel(run, 'w1'), 'no level for an empty slot');
  assert.ok(R.buyModule(run, 'arc'));
  assert.deepEqual(run.slots.w1, { id: 'arc', lvl: 1 }, 'a new weapon goes into the free weapon slot');
  assert.ok(R.repair(run) && R.repair(run) && !R.repair(run));
  assert.equal(run.hull, HULL);
  assert.ok(R.buyModule(run, 'drones'));
  assert.equal(run.slots.aux0.id, 'drones');
  assert.equal(run.scrap, 500 - R.PRICE.level[2] - R.PRICE.level[3] - 2 * R.PRICE.module - 2 * R.PRICE.repair);
  const before = run.stock.join();
  assert.ok(R.reroll(run));
  assert.ok(run.stock.every((id) => !R.installed(run).includes(id)) && (run.stock.join() !== before || run.stock.length > 0));
});

test('a module whose slots are all taken replaces the one asked for, keeping that slot\'s level', () => {
  const run = R.newRun(2);
  run.slots.aux0.id = 'drones'; run.slots.aux1.id = 'mines'; run.slots.aux1.lvl = 2;
  run.phase = 'reward'; run.offers = ['repair']; run.col = 0;
  assert.ok(R.mustReplace(run, 'repair'));
  assert.ok(R.take(run, 'repair', 1));
  assert.deepEqual([run.slots.aux0.id, run.slots.aux1], ['drones', { id: 'repair', lvl: 2 }]);
  run.slots.w1.id = 'arc'; run.phase = 'reward'; run.offers = ['shrapnel'];
  assert.ok(R.take(run, 'shrapnel', 0));
  assert.equal(run.slots.w0.id, 'shrapnel');
  assert.ok(!R.mustReplace(run, 'reflector'), 'the one shield slot is simply replaced');
});

test('a lost fight ends the run; a saved run goes on the same', () => {
  const a = R.newRun(11);
  R.enter(a, R.options(a)[0]); won(a);
  const b = JSON.parse(JSON.stringify(a));
  for (const run of [a, b]) { if (run.phase === 'reward') R.take(run, run.offers[0]); R.enter(run, R.options(run)[0]); }
  assert.deepEqual(R.fightSpec(a), R.fightSpec(b));
  R.finish(a, { won: false, hull: 0, scrap: 3 });
  assert.equal(a.phase, 'over');
  assert.deepEqual(R.options(a), []);
});

test('the bot flies: the smart one wins most runs, the lazy one few', () => {
  const play = (skill) => Array.from({ length: 10 }, (_, k) => playRun(Fight, R, (k + 1) * 7919, skill));
  const smart = play('smart'), lazy = play('lazy'), wins = (rs) => rs.filter((r) => r.phase === 'won').length;
  assert.ok(wins(smart) >= 5, `the smart bot won ${wins(smart)} runs of 10`);
  assert.ok(wins(lazy) * 3 <= wins(smart), `the lazy bot won ${wins(lazy)}, the smart one ${wins(smart)}`);
  for (const r of smart.filter((q) => q.phase === 'won')) assert.ok(r.time > 200 && r.time < 1300, `${r.time.toFixed(0)} s of fights in a run`);
});

test('words: every module, kind of node and goal has its English words', () => {
  for (const id of MODULE_IDS) for (const k of [`m.${id}`, `m.${id}.d`, `m.${id}.2`]) assert.ok(en[k], k);
  for (const type of [...FIGHT_TYPES, 'yard']) assert.ok(en['node.' + type], type);
  for (const type of FIGHT_TYPES) assert.ok(en['goal.' + type], type);
  for (const slot of ['weapon', 'engine', 'shield', 'aux']) assert.ok(en['slot.' + slot], slot);
  for (const k of ['hint.aim', 'hint.bounce', 'hint.pause']) assert.ok(en[k], k);
  const page = readFileSync(new URL('../public/client.js', import.meta.url), 'utf8');
  for (const m of page.matchAll(/\bt\('([a-z0-9.]+)'\)/g)) assert.ok(en[m[1]] || /^(kit|lang)\./.test(m[1]), `client.js asks for ${m[1]}`);
});

test('words: the other languages translate the fight\'s words, not copy the English ones', async () => {
  const codes = ['ru', 'de', 'es', 'fr', 'it', 'ja', 'ko', 'nl', 'pl', 'pt', 'tr', 'zh'];
  const keys = Object.keys(en).filter((k) => /^(m\.|goal\.|hint\.|node\.)/.test(k));
  for (const code of codes) {
    const d = (await import(`../public/lang/${code}.js`)).default;
    const same = keys.filter((k) => d[k] === en[k]);
    assert.ok(same.length <= keys.length * 0.12, `${code}: ${same.length} of ${keys.length} words are the English ones: ${same.join(', ')}`);
  }
});
