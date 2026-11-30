// The game's sounds, made of the kit's notes and noise (kit/audio.js), one for each thing the rules report (the
// names are the events' types). The dash whooshes, a bounce rings higher with every bounce of the same dash, a ram
// knocks, a kill booms; a hit on the own hull is the loudest thing. The enemies' warnings are soft and clear: a
// rising note for a ring, a hum for a locked beam.
import { note, burst, knock, semi, vary, haptic } from './kit/audio.js';

let chain = 0, lastAt = 0;
const now = () => performance.now() / 1000;
const xpan = (e) => (e && e.x != null ? Math.max(-0.6, Math.min(0.6, (e.x - 4.5) / 6)) : 0);

export const sfx = {
  dash(e) { chain = 0; burst({ type: 'bandpass', f0: 500, f1: 2400, q: 1.1, vol: 0.16, dur: 0.28, pan: xpan(e) }); haptic(8); },
  bounce(e) { chain++; note(semi(660, Math.min(12, chain * 2)) * vary(0.01), { type: 'triangle', vol: 0.09, dur: 0.12, lp: 3000, pan: xpan(e) }); },
  block(e) { note(1100 * vary(0.04), { type: 'sine', vol: 0.08, dur: 0.14, to: 800, pan: xpan(e) }); },
  hit(e) {
    if (now() - lastAt < 0.03) return;
    lastAt = now();
    if (e.src === 'ram') { chain++; knock(0.8, { f: 240 * vary(0.08), pan: xpan(e) }); note(semi(523, Math.min(12, chain * 2)), { type: 'triangle', vol: 0.1, dur: 0.1, lp: 2600, pan: xpan(e) }); }
    else note(990 * vary(0.06), { type: 'triangle', vol: 0.05, dur: 0.06, to: 700, pan: xpan(e) });
  },
  kill(e) { burst({ type: 'lowpass', f0: 1100, f1: 90, vol: e.r > 0.8 ? 0.3 : 0.18, dur: e.r > 0.8 ? 0.8 : 0.4, pan: xpan(e) }); if (e.r > 0.8) haptic(25); },
  boom(e) { burst({ type: 'lowpass', f0: 900, f1: 120, vol: 0.14, dur: 0.3, pan: xpan(e) }); },
  arc() { note(1760 * vary(0.05), { type: 'square', vol: 0.03, dur: 0.08, to: 1200, lp: 3200 }); },
  hurt() { burst({ type: 'lowpass', f0: 700, f1: 100, vol: 0.3, dur: 0.35 }); note(160, { type: 'sawtooth', vol: 0.12, dur: 0.3, to: 70, lp: 900 }); haptic([25, 30, 25]); },
  absorb() { note(880, { type: 'sine', vol: 0.1, dur: 0.2, to: 1320 }); },
  tell(e) { note(392 * vary(0.02), { type: 'sine', vol: 0.035, a: 0.05, dur: 0.4, to: 523, pan: xpan(e) }); },
  fire() { note(330 * vary(0.04), { type: 'triangle', vol: 0.05, dur: 0.1, to: 220, lp: 1800 }); },
  lock() { note(220, { type: 'sawtooth', vol: 0.035, a: 0.2, dur: 1.2, to: 330, lp: 900 }); },
  beam() { burst({ type: 'bandpass', f0: 1200, f1: 600, q: 2, vol: 0.12, dur: 0.35 }); },
  charge() { note(784, { type: 'sine', vol: 0.04, dur: 0.08 }); },
  layer() { note(587, { type: 'sine', vol: 0.05, dur: 0.12, to: 880 }); },
  ore() { note(1047, { type: 'triangle', vol: 0.08, dur: 0.1 }); note(1319, { type: 'triangle', vol: 0.08, dur: 0.12, delay: 0.07 }); },
  reflect() { note(1500 * vary(0.05), { type: 'sine', vol: 0.05, dur: 0.08 }); },
  well() { note(110, { type: 'sine', vol: 0.12, a: 0.05, dur: 0.6, to: 70 }); },
  wave(e) { if (e.n > 1) { note(440, { type: 'sine', vol: 0.06, dur: 0.15 }); note(587, { type: 'sine', vol: 0.06, dur: 0.2, delay: 0.1 }); } },
  phase() { note(110, { type: 'triangle', vol: 0.2, dur: 0.6, to: 220, lp: 900 }); },
  win() { for (const [i, n] of [0, 4, 7, 12].entries()) note(semi(523, n), { type: 'triangle', vol: 0.13, dur: 0.24, delay: 0.3 + i * 0.1, lp: 2800 }); },
  lose() { note(300, { type: 'sawtooth', vol: 0.2, a: 0.01, dur: 0.9, to: 50, lp: 900 }); burst({ type: 'lowpass', f0: 800, f1: 60, vol: 0.34, dur: 0.8 }); haptic(80); },
  // the screens between the fights and the controls
  tap() { note(660, { type: 'triangle', vol: 0.1, dur: 0.07, lp: 2400 }); },
  no() { note(180, { type: 'square', vol: 0.08, dur: 0.12, lp: 900 }); },
  buy() { note(523, { type: 'triangle', vol: 0.13, dur: 0.1, lp: 2600 }); note(784, { type: 'triangle', vol: 0.13, dur: 0.16, delay: 0.08, lp: 2600 }); },
  fit() { knock(0.8, { f: 200 }); note(392, { type: 'triangle', vol: 0.12, dur: 0.14, delay: 0.05, lp: 2000 }); },
  jump() { burst({ type: 'bandpass', f0: 300, f1: 3000, q: 1, vol: 0.2, dur: 0.5 }); },
  victory() { for (const [i, n] of [0, 4, 7, 12, 16, 19].entries()) note(semi(392, n), { type: 'triangle', vol: 0.15, dur: 0.3, delay: i * 0.11, lp: 2800 }); },
};
