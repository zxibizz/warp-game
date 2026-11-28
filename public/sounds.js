// The game's sounds, made of the kit's notes and noise (kit/audio.js), one for each thing the rules report (the
// names are the events' types; side 0 — the player's ship, 1 — the enemy's). Calm on purpose: a fight is a duel of
// timers, not a shower of bullets, so a volley is a few clean notes and a hit on the own hull is the loudest thing.
import { note, burst, knock, semi, vary, haptic } from './kit/audio.js';

const pan = (side) => (side ? 0.15 : -0.15);
let blockAt = 0;
const now = () => performance.now() / 1000;

export const sfx = {
  fire(e) {
    const p = pan(e.side), mine = e.side === 0, k = e.k;
    if (k === 'laser') { note((mine ? 880 : 520) * vary(0.03), { type: 'triangle', vol: 0.1, a: 0.003, dur: 0.12, to: mine ? 520 : 300, lp: 2600, pan: p }); note((mine ? 880 : 520) * 0.98, { type: 'triangle', vol: 0.07, dur: 0.1, delay: 0.18, to: 500, lp: 2600, pan: p }); }
    else if (k === 'ion') note(mine ? 660 : 440, { type: 'sine', vol: 0.12, a: 0.02, dur: 0.35, to: mine ? 990 : 660, pan: p });
    else if (k === 'missile') { burst({ type: 'bandpass', f0: 400, f1: 1600, q: 1, vol: 0.16, dur: 0.5, pan: p }); }
    else if (k === 'beam') note(mine ? 392 : 262, { type: 'sawtooth', vol: 0.08, a: 0.02, dur: 0.4, to: mine ? 587 : 392, lp: 1600, pan: p });
    else if (k === 'flak') for (let i = 0; i < 3; i++) knock(0.3, { f: 300 * vary(0.1), delay: i * 0.1, pan: p });
    else if (k === 'drone') note(1320 * vary(0.05), { type: 'triangle', vol: 0.05, dur: 0.06, to: 900, pan: p });
  },
  hit(e) {
    if (e.side === 1) { knock(0.6, { f: 260 * vary(0.1), pan: pan(1) }); burst({ type: 'lowpass', f0: 900, f1: 200, vol: 0.12, dur: 0.2, pan: pan(1) }); return; }
    burst({ type: 'lowpass', f0: 700, f1: 100, vol: 0.3, dur: 0.35 }); note(160, { type: 'sawtooth', vol: 0.12, dur: 0.3, to: 70, lp: 900 }); haptic([25, 30, 25]);
  },
  block(e) { if (now() - blockAt < 0.06) return; blockAt = now(); note((e.side ? 1500 : 1100) * vary(0.04), { type: 'sine', vol: 0.07, dur: 0.12, to: e.side ? 1200 : 800, pan: pan(e.side) }); },
  miss(e) { note(320, { type: 'sine', vol: 0.04, dur: 0.12, to: 200, pan: pan(e.side) }); },
  down() { note(1800 * vary(0.05), { type: 'sine', vol: 0.08, dur: 0.06 }); },
  ion(e) { note(1200, { type: 'sine', vol: 0.06, a: 0.01, dur: 0.3, to: 600, pan: pan(e.side) }); },
  hack(e) { note(990, { type: 'square', vol: 0.04, dur: 0.06, lp: 2000, pan: pan(e.side) }); note(660, { type: 'square', vol: 0.04, dur: 0.06, delay: 0.08, lp: 2000, pan: pan(e.side) }); },
  ready(e) {
    if (e.side !== 0) return;
    if (e.k === 'jump') { note(392, { type: 'sine', vol: 0.1, dur: 0.2 }); note(587, { type: 'sine', vol: 0.1, dur: 0.3, delay: 0.12 }); return; }
    note(784, { type: 'sine', vol: 0.05, dur: 0.1 });
  },
  boost() { burst({ type: 'bandpass', f0: 500, f1: 2000, q: 1.2, vol: 0.18, dur: 0.3 }); haptic(10); },
  cloak() { note(440, { type: 'sine', vol: 0.14, a: 0.05, dur: 0.6, to: 220, lp: 1500 }); },
  phase() { note(110, { type: 'triangle', vol: 0.2, dur: 0.6, to: 220, lp: 900 }); },
  kill(e) {
    if (e.side === 1) { burst({ type: 'lowpass', f0: 1200, f1: 80, vol: 0.32, dur: 0.8 }); note(110, { type: 'triangle', vol: 0.22, dur: 0.6, to: 45, lp: 700 }); haptic(25); }
  },
  win() { for (const [i, n] of [0, 4, 7, 12].entries()) note(semi(523, n), { type: 'triangle', vol: 0.13, dur: 0.24, delay: 0.3 + i * 0.1, lp: 2800 }); },
  lose() { note(300, { type: 'sawtooth', vol: 0.2, a: 0.01, dur: 0.9, to: 50, lp: 900 }); burst({ type: 'lowpass', f0: 800, f1: 60, vol: 0.34, dur: 0.8 }); haptic(80); },
  // the screens between the fights and the controls
  tap() { note(660, { type: 'triangle', vol: 0.1, dur: 0.07, lp: 2400 }); },
  aim() { note(880, { type: 'triangle', vol: 0.09, dur: 0.06, lp: 2600 }); note(1175, { type: 'triangle', vol: 0.08, dur: 0.08, delay: 0.05, lp: 2600 }); },
  power(up) { note(up ? 587 : 440, { type: 'triangle', vol: 0.08, dur: 0.06, to: up ? 700 : 360, lp: 2200 }); },
  hold(on) { note(on ? 330 : 494, { type: 'sine', vol: 0.09, dur: 0.12, lp: 2000 }); },
  no() { note(180, { type: 'square', vol: 0.08, dur: 0.12, lp: 900 }); },
  buy() { note(523, { type: 'triangle', vol: 0.13, dur: 0.1, lp: 2600 }); note(784, { type: 'triangle', vol: 0.13, dur: 0.16, delay: 0.08, lp: 2600 }); },
  fit() { knock(0.8, { f: 200 }); note(392, { type: 'triangle', vol: 0.12, dur: 0.14, delay: 0.05, lp: 2000 }); },
  jump() { burst({ type: 'bandpass', f0: 300, f1: 3000, q: 1, vol: 0.2, dur: 0.5 }); },
  victory() { for (const [i, n] of [0, 4, 7, 12, 16, 19].entries()) note(semi(392, n), { type: 'triangle', vol: 0.15, dur: 0.3, delay: i * 0.11, lp: 2800 }); },
};
