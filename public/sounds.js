// The game's sounds, made of the kit's notes and noise (kit/audio.js), one for each thing the rules report (the
// names are the events' types). The ship fires all the time, so its own shots are short, soft and thinned out; what
// matters is loud: a hit on the ship, a lane lighting up.
import { note, burst, knock, semi, vary, haptic } from './kit/audio.js';
import { W } from './base.js';

const pan = (x) => (x / W - 0.5) * 0.8;
let hitAt = 0, pickN = 0, pickAt = 0, shotAt = 0, efAt = 0;
const now = () => performance.now() / 1000;
const quiet = (last, gap) => now() - last < gap;

export const sfx = {
  shot(e) {
    if (e.k !== 'missiles' && quiet(shotAt, 0.12)) return;
    shotAt = now();
    if (e.k === 'blaster') note(880 * vary(0.03), { type: 'triangle', vol: 0.09, a: 0.003, dur: 0.07, to: 520, lp: 2600, pan: pan(e.x) });
    else if (e.k === 'beam') note(392, { type: 'sawtooth', vol: 0.06, a: 0.01, dur: 0.18, to: 587, lp: 1600, pan: pan(e.x) });
    else if (e.k === 'drone') note(1320 * vary(0.05), { type: 'triangle', vol: 0.04, dur: 0.05, to: 900, pan: pan(e.x) });
    else if (e.k === 'ram') { burst({ type: 'lowpass', f0: 500, f1: 1500, vol: 0.2, dur: 0.25 }); knock(1, { f: 160 }); }
    else if (e.k === 'reflect') note(1320, { type: 'triangle', vol: 0.1, dur: 0.12, to: 1760 });
    else burst({ type: 'bandpass', f0: 900, f1: 300, q: 0.8, vol: 0.12, dur: 0.22, pan: pan(e.x) });
  },
  eshot(e) { if (quiet(efAt, 0.08)) return; efAt = now(); note(300 * vary(0.05), { type: 'square', vol: 0.04, dur: 0.08, to: 180, lp: 1400, pan: pan(e.x) }); },
  warn(e) { note(740, { type: 'square', vol: 0.06, dur: 0.09, lp: 2200, pan: pan(e.x) }); note(740, { type: 'square', vol: 0.06, dur: 0.09, delay: 0.16, lp: 2200, pan: pan(e.x) }); },
  laser(e) { burst({ type: 'bandpass', f0: 2600, f1: 900, q: 2, vol: 0.18, dur: 0.28, pan: pan(e.x) }); },
  actEnd(e) { if (e.k === 'chrono') note(150, { type: 'sine', vol: 0.12, a: 0.02, dur: 0.3, to: 440, lp: 1500 }); },
  move() { note(520, { type: 'triangle', vol: 0.045, a: 0.004, dur: 0.05, to: 700, lp: 2200 }); },
  pd(e) { note(1800 * vary(0.05), { type: 'sine', vol: 0.08, dur: 0.06, pan: pan(e.x) }); },
  nova() { burst({ type: 'lowpass', f0: 1200, f1: 100, vol: 0.3, dur: 0.5 }); },
  miss() { note(200, { type: 'sine', vol: 0.04, dur: 0.08, to: 140 }); },
  ehit(e) { if (quiet(hitAt, 0.06)) return; hitAt = now(); knock(0.35, { f: 420 * vary(0.1), pan: pan(e.x) }); },
  block(e) { if (quiet(hitAt, 0.08)) return; hitAt = now(); note(1500 * vary(0.05), { type: 'sine', vol: 0.05, dur: 0.05, pan: pan(e.x) }); },
  kill(e) {
    burst({ type: 'lowpass', f0: 1400 - e.r * 500, f1: 200, vol: 0.12 + e.r * 0.12, dur: 0.16 + e.r * 0.2, pan: pan(e.x) });
    if (e.r > 0.7) { note(110, { type: 'triangle', vol: 0.22, dur: 0.5, to: 50, lp: 700 }); haptic(20); }
  },
  boom(e) { burst({ type: 'lowpass', f0: 900, f1: 120, vol: 0.2, dur: 0.3, pan: pan(e.x) }); note(140, { type: 'triangle', vol: 0.14, dur: 0.3, to: 60, lp: 600, pan: pan(e.x) }); },
  pick(e) {
    if (now() - pickAt > 0.8) pickN = 0;
    pickAt = now();
    note(semi(784, [0, 2, 4, 7, 9, 12][Math.min(5, pickN++)]), { type: 'sine', vol: 0.09, dur: 0.1, pan: pan(e.x) });
  },
  shield() { note(660, { type: 'sine', vol: 0.2, dur: 0.25, to: 330, lp: 3000 }); burst({ type: 'highpass', f0: 2000, f1: 4000, vol: 0.08, dur: 0.12 }); haptic(15); },
  hull() { burst({ type: 'lowpass', f0: 700, f1: 100, vol: 0.34, dur: 0.35 }); note(180, { type: 'sawtooth', vol: 0.16, dur: 0.3, to: 70, lp: 900 }); haptic([30, 40, 30]); },
  charged() { note(523, { type: 'sine', vol: 0.07, dur: 0.12 }); note(784, { type: 'sine', vol: 0.07, dur: 0.16, delay: 0.07 }); },
  act(e) {
    if (e.k === 'dash') burst({ type: 'bandpass', f0: 600, f1: 2400, q: 1.2, vol: 0.2, dur: 0.16 });
    else if (e.k === 'chrono') note(440, { type: 'sine', vol: 0.16, a: 0.02, dur: 0.6, to: 150, lp: 1500 });
    else { burst({ type: 'lowpass', f0: 500, f1: 1500, vol: 0.2, dur: 0.4 }); note(160, { type: 'sawtooth', vol: 0.1, dur: 0.4, to: 260, lp: 900 }); }
    haptic(10);
  },
  open() { note(220, { type: 'triangle', vol: 0.2, dur: 0.5, to: 660, lp: 2000 }); },
  wave() { note(392, { type: 'triangle', vol: 0.08, dur: 0.12, lp: 1800 }); },
  win() { for (const [i, n] of [0, 4, 7, 12].entries()) note(semi(523, n), { type: 'triangle', vol: 0.14, dur: 0.22, delay: i * 0.09, lp: 2800 }); },
  lose() { note(300, { type: 'sawtooth', vol: 0.2, a: 0.01, dur: 0.9, to: 50, lp: 900 }); burst({ type: 'lowpass', f0: 800, f1: 60, vol: 0.34, dur: 0.8 }); haptic(80); },
  // the screens between the fights
  tap() { note(660, { type: 'triangle', vol: 0.1, dur: 0.07, lp: 2400 }); },
  no() { note(180, { type: 'square', vol: 0.08, dur: 0.12, lp: 900 }); },
  buy() { note(523, { type: 'triangle', vol: 0.13, dur: 0.1, lp: 2600 }); note(784, { type: 'triangle', vol: 0.13, dur: 0.16, delay: 0.08, lp: 2600 }); },
  fit() { knock(0.8, { f: 200 }); note(392, { type: 'triangle', vol: 0.12, dur: 0.14, delay: 0.05, lp: 2000 }); },
  jump() { burst({ type: 'bandpass', f0: 300, f1: 3000, q: 1, vol: 0.2, dur: 0.5 }); },
  victory() { for (const [i, n] of [0, 4, 7, 12, 16, 19].entries()) note(semi(392, n), { type: 'triangle', vol: 0.15, dur: 0.3, delay: i * 0.11, lp: 2800 }); },
};
