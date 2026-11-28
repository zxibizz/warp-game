// The enemies. Each kind attacks in a way of its own, and what it is about to do is always shown before the ship's
// turn (e.aim: the lanes it will hit after the turn, how hard, and whether a turn later): the player answers what he
// sees. `cost` is the price in the threat budget of a fight (encounters.js), `scrap` what the wreck drops, `speed`
// the rows a thing flies down in a turn (it hits the ship if it ends in the ship's lane).
// Those who aim bracket the ship (f.aimLane()): the first to aim in a turn takes the ship's lane, the next two the
// lanes beside it, the rest double up on the ship's lane. A lane no shot will hit is always left within two steps
// (f.gap(), core.js).
import { LANES, TOP } from './base.js';

// its turn to act? (every `period`-th turn)
const due = (e, period) => { if (--e.cd > 0) return false; e.cd = period; return true; };
const around = (lane) => [lane - 1, lane, lane + 1].filter((l) => l >= 0 && l < LANES);
const count = (f, kind) => { let n = 0; for (const q of f.enemies) if (q.kind === kind && !q.dead && !q.gone) n++; return n; };

export const ENEMIES = {
  // flies down its lane, a row a turn; rams
  gnat: { hp: 2, cost: 1, scrap: 1, speed: 1, touch: 1 },
  // an aimed shot every turn: step aside, or take it and keep firing
  gunner: { hp: 4, cost: 3, scrap: 3,
    plan(f, e) { e.aim = { lanes: [f.aimLane()], dmg: 1 }; } },
  // three lanes at once, around the ship, every second turn: two steps aside
  fan: { hp: 5, cost: 4, scrap: 4,
    init(f, e) { e.cd = 1 + f.int(2); },
    plan(f, e) { if (due(e, 2)) { e.aim = { lanes: around(f.lane), dmg: 1 }; f.claim(e.aim.lanes); } } },
  // picks the ship's lane, and a turn later throws itself down it
  kamikaze: { hp: 3, cost: 3, scrap: 2,
    plan(f, e) { if (!e.aim) e.aim = { lanes: [f.lane], dmg: 2, delay: 1, self: true }; } },
  // behind a shield that stops shots, beams and drones; opens it only on the turn it fires. Blasts and the ram go through.
  shielder: { hp: 6, cost: 5, scrap: 5,
    init(f, e) { e.cd = 1 + f.int(2); e.guard = true; },
    plan(f, e) { e.guard = !due(e, 2); if (!e.guard) e.aim = { lanes: [f.aimLane()], dmg: 1 }; } },
  // goes from side to side and leaves mines that fly down
  miner: { hp: 5, cost: 4, scrap: 4,
    init(f, e) { e.dir = f.int(2) ? 1 : -1; e.cd = 1; },
    move(f, e) { if (!f.shift(e, e.dir)) { e.dir = -e.dir; f.shift(e, e.dir); } },
    after(f, e) { if (due(e, 2)) f.spawn('emine', e.lane, e.row - 1); } },
  // a mine: flies down; shot, it bursts and hits whoever is next to it
  emine: { hp: 1, cost: 0, scrap: 0, speed: 1, touch: 2, hazard: true,
    dead(f, e) {
      f.ev('boom', e.lane, e.row, { k: 'emine' });
      for (const q of [...f.enemies]) if (!q.dead && q !== e && Math.abs(q.lane - e.lane) + Math.abs(q.row - e.row) === 1) f.hurt(q, 2, 'blast');
    } },
  // fires down its own lane every second turn, through the shield: not a lane to stand in
  sniper: { hp: 4, cost: 5, scrap: 5, top: true,
    init(f, e) { e.cd = 1 + f.int(2); },
    plan(f, e) { if (due(e, 2)) e.aim = { lanes: [e.lane], dmg: 1, pierce: true }; } },
  // big; lets gnats out
  carrier: { hp: 14, cost: 10, scrap: 8, big: true, top: true,
    init(f, e) { e.cd = 1; e.dir = f.int(2) ? 1 : -1; },
    move(f, e) { if (f.turn % 2 === 0 && !f.shift(e, e.dir)) e.dir = -e.dir; },
    after(f, e) { if (due(e, 2) && count(f, 'gnat') < 4) f.spawn('gnat', e.lane, e.row - 1); } },
  // a rock, two rows a turn. A big one hits harder and no shot breaks it — only a blast or the ram: step out of
  // its lane. An ore rock drops scrap. Nobody's side.
  rock: { hp: 2, cost: 0, scrap: 0, speed: 2, touch: 1, neutral: true,
    init(f, e) { if (e.big) { e.hp = e.hpMax = 4; e.touch = 2; e.guard = true; } },
    dead(f, e) { if (e.ore) f.drop(e.lane, e.row, e.big ? 5 : 3); } },
  // a drifting container full of scrap; harmless, but it stands in the lane
  wreck: { hp: 4, cost: 0, scrap: 6, neutral: true, soft: true, loot: true },
  // an elite ship: follows the ship's lane; an aimed heavy shot, a fan, a pair of gnats in turn
  ace: { hp: 28, cost: 0, scrap: 12, big: true, elite: true,
    init(f, e) { e.p = 0; },
    move(f, e) { if (e.lane !== f.lane) f.shift(e, Math.sign(f.lane - e.lane)); },
    plan(f, e) {
      const p = e.p++ % 3;
      if (p === 1) { e.aim = { lanes: around(f.lane), dmg: 1 }; f.claim(e.aim.lanes); }
      else e.aim = { lanes: [f.aimLane()], dmg: p ? 1 : 2 };
    },
    after(f, e) { if (e.p % 3 === 0 && count(f, 'gnat') < 4) for (const d of [-1, 1]) if (e.lane + d >= 0 && e.lane + d < LANES) f.spawn('gnat', e.lane + d, e.row - 1); } },
  // the boss: a core that nothing hurts while its turrets stand; then it fires every turn, odd lanes and even in turn
  core: { hp: 32, cost: 0, scrap: 15, big: true, boss: true,
    init(f, e) { e.armor = true; e.cd = 2; e.p = 0; },
    plan(f, e) {
      let turrets = 0;
      for (const q of f.enemies) if (ENEMIES[q.kind].part && !q.dead) turrets++;
      if (e.armor && turrets === 0) { e.armor = false; e.cd = 1; f.ev('open', e.lane, e.row); }
      if (!due(e, e.armor ? 2 : 1)) return;
      const p = e.p++;
      e.aim = { lanes: p % 2 ? [1, 3] : [0, 2, 4], dmg: 1 };
      if (!e.armor && p % 3 === 2 && !e.aim.lanes.includes(f.lane)) e.aim.lanes.push(f.lane);
      f.claim(e.aim.lanes);
    },
    after(f, e) { if (e.armor && f.sector >= 2 && f.turn % 3 === 0 && count(f, 'gnat') < 3) f.spawn('gnat', f.int(LANES), e.row - 2); } },
  turret: { hp: 7, cost: 0, scrap: 4, part: true,
    plan(f, e) { e.aim = { lanes: [f.aimLane()], dmg: 1 }; } },
  lturret: { hp: 9, cost: 0, scrap: 4, part: true,
    init(f, e) { e.cd = 2; },
    plan(f, e) { if (due(e, 2)) e.aim = { lanes: [e.lane], dmg: 1, pierce: true }; } },
};
export const ENEMY_KINDS = Object.keys(ENEMIES);
// who a fight of a sector is made of: the later sectors add kinds
export const POOLS = [['gnat', 'gunner', 'fan', 'kamikaze'], ['gnat', 'gunner', 'fan', 'kamikaze', 'shielder', 'miner'], ['gnat', 'gunner', 'fan', 'kamikaze', 'shielder', 'miner', 'sniper']];
