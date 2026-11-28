// The kinds of fights. Each is a duel with something of its own: a patrol — a plain one; asteroids — rocks hit both
// ships now and then (shields flicker, rooms break); a chase — a stronger ship, and the fight is won by getting the
// jump drive charged and jumping away (more power to the engine charges it faster); a nebula — no shield holds more
// than one layer, on both sides; an elite — a strong ship that carries a module; the boss — weapons come online as
// its hull goes down. A kind is { init(f), update(f, dt) }; its state is plain data in f.enc.
import { ROOMS } from './base.js';
import { POOLS } from './ships.js';

export const FIGHT_TYPES = ['patrol', 'asteroids', 'chase', 'nebula', 'elite', 'boss'];
const poolOf = (f) => POOLS[Math.min(POOLS.length - 1, f.sector)];
const anyFoe = (f) => { const p = poolOf(f); return p[f.int(p.length)]; };
// every `period` seconds (jittered)
const due = (f, c, key, dt, period) => { c[key] -= dt; if (c[key] > 0) return false; c[key] = period * (0.7 + 0.6 * f.rand()); return true; };

export const ENCOUNTERS = {
  // a target that never fires: for the checks (not one of FIGHT_TYPES)
  drill: { init(f) { f.setFoe('dummy'); }, update() {} },
  patrol: { init(f) { f.setFoe(anyFoe(f)); }, update() {} },
  asteroids: {
    init(f) { f.setFoe(anyFoe(f)); f.enc = { rock: 4 }; },
    update(f, dt) { if (due(f, f.enc, 'rock', dt, 6)) f.shoot(-1, f.int(2), 'rock', ROOMS[f.int(ROOMS.length)], { dmg: 1 }); },
  },
  chase: { init(f) { f.setFoe(anyFoe(f), { harder: true }); }, update() {} },
  nebula: { init(f) { f.setFoe(anyFoe(f)); f.nebula = true; }, update() {} },
  elite: { init(f) { f.setFoe(anyFoe(f), { elite: true }); }, update() {} },
  // the boss: at 2/3 and 1/3 of its hull another weapon comes online (and at the last its shield grows)
  boss: {
    init(f) { f.setFoe('flagship'); },
    update(f) {
      const s = f.foe;
      for (const p of s.phases) {
        if (p.done || s.hull > s.hullMax * p.at) continue;
        p.done = true;
        f.addWeapon(s, p.add);
        if (p.shield) { s.rooms.shield.cap += p.shield; s.rooms.reactor.cap += p.shield; s.want.shield += p.shield; }
        f.ev('phase', 1, { k: p.add });
      }
    },
  },
};
