// The pictures of the interface, drawn by the game itself (no image files): a tile for every module in the colour of
// its slot, a sign for every kind of node on the map. Drawn once into a data URL and kept.
import { MODULES } from './modules.js';

export const SLOT_COLOR = { weapon: '#ff7a59', engine: '#4aa8ff', shield: '#2fc7a4', aux: '#a98bff' };
export const INK = '#0d1630';
const TAU = Math.PI * 2, cache = new Map();

function pic(key, size, draw) {
  const k = key + '@' + size;
  if (cache.has(k)) return cache.get(k);
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  ctx.scale(size / 100, size / 100);   // every picture is drawn in a 100 × 100 box
  ctx.lineJoin = ctx.lineCap = 'round';
  draw(ctx);
  const url = cv.toDataURL('image/png');
  cache.set(k, url);
  return url;
}
const line = (ctx, pts, close) => { ctx.beginPath(); pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y)); if (close) ctx.closePath(); };
const ink = (ctx, w = 7) => { ctx.strokeStyle = INK; ctx.lineWidth = w; ctx.stroke(); };
const fill = (ctx, c) => { ctx.fillStyle = c; ctx.fill(); };
const disc = (ctx, x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); };

const GLYPH = {
  // weapons: what happens on a ram, a bounce, the end of a dash
  spikes(c) { line(c, [[50, 14], [62, 40], [86, 50], [62, 60], [50, 86], [38, 60], [14, 50], [38, 40]], true); fill(c, '#fff'); ink(c, 6); disc(c, 50, 50, 9); fill(c, '#ff7a59'); },
  arc(c) { line(c, [[56, 12], [30, 54], [50, 54], [40, 88], [72, 42], [52, 42]], true); fill(c, '#bfeaff'); ink(c, 6); },
  blast(c) { c.beginPath(); for (let i = 0; i < 16; i++) { const a = (i * TAU) / 16, r = i % 2 ? 22 : 38; c[i ? 'lineTo' : 'moveTo'](50 + Math.cos(a) * r, 50 + Math.sin(a) * r); } c.closePath(); fill(c, '#ffe08a'); ink(c, 6); disc(c, 50, 50, 10); fill(c, '#fff'); },
  shrapnel(c) { for (const [x, y, r] of [[30, 30, 8], [70, 30, 8], [30, 70, 8], [70, 70, 8], [50, 50, 12]]) { disc(c, x, y, r); fill(c, '#fff'); ink(c, 5); } },
  well(c) { disc(c, 50, 50, 36); fill(c, '#7a5ad8'); ink(c, 6); c.beginPath(); for (let t = 0; t < 1; t += 0.03) { const r = 30 * (1 - t), a = t * 10; c.lineTo(50 + Math.cos(a) * r, 50 + Math.sin(a) * r); } c.strokeStyle = '#e0d0ff'; c.lineWidth = 5; c.stroke(); disc(c, 50, 50, 6); fill(c, INK); },
  // engine: how the ship dashes
  thrusters(c) { for (const y of [54, 26]) { line(c, [[26, y + 20], [50, y], [74, y + 20]]); c.strokeStyle = INK; c.lineWidth = 15; c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 7; c.stroke(); } },
  spring(c) { line(c, [[20, 80], [80, 70], [20, 60], [80, 50], [20, 40], [80, 30], [20, 20]]); c.strokeStyle = INK; c.lineWidth = 13; c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 6; c.stroke(); },
  comet(c) { for (const [x0, y0, x1, y1] of [[16, 84, 50, 46], [28, 90, 56, 56], [10, 72, 44, 40]]) { line(c, [[x0, y0], [x1, y1]]); c.strokeStyle = '#ffcf4a'; c.lineWidth = 7; c.stroke(); } disc(c, 62, 38, 20); fill(c, '#fff'); ink(c, 6); },
  // shield: how the ship takes a hit
  barrier(c) { c.beginPath(); c.arc(50, 70, 38, Math.PI * 1.1, Math.PI * 1.9); c.strokeStyle = INK; c.lineWidth = 16; c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 8; c.stroke(); c.beginPath(); c.arc(50, 70, 22, Math.PI * 1.1, Math.PI * 1.9); c.strokeStyle = INK; c.lineWidth = 14; c.stroke(); c.strokeStyle = '#bff3e6'; c.lineWidth = 6; c.stroke(); },
  reflector(c) { line(c, [[20, 30], [80, 30]]); ink(c, 12); line(c, [[20, 30], [80, 30]]); c.strokeStyle = '#fff'; c.lineWidth = 5; c.stroke(); line(c, [[30, 84], [50, 40], [70, 84]]); ink(c, 7); line(c, [[58, 82], [71, 86], [74, 72]]); ink(c, 6); },
  phase(c) { c.beginPath(); c.ellipse(50, 52, 36, 22, 0, 0, TAU); fill(c, 'rgba(255,255,255,.35)'); c.setLineDash([10, 8]); ink(c, 6); c.setLineDash([]); line(c, [[50, 30], [50, 74]]); ink(c, 6); line(c, [[38, 42], [50, 30], [62, 42]]); ink(c, 6); },
  // auxiliaries: they work by themselves
  drones(c) { for (const [x, y, r] of [[30, 70, 11], [50, 50, 13], [70, 30, 11]]) { disc(c, x, y, r); fill(c, '#c8f59a'); ink(c, 5); disc(c, x, y, 4); fill(c, INK); } },
  mines(c) { for (const [x, y] of [[32, 66], [66, 34]]) { for (let i = 0; i < 6; i++) { const a = (i * TAU) / 6; line(c, [[x + Math.cos(a) * 12, y + Math.sin(a) * 12], [x + Math.cos(a) * 20, y + Math.sin(a) * 20]]); ink(c, 5); } disc(c, x, y, 12); fill(c, '#fff'); ink(c, 5); disc(c, x, y, 4); fill(c, '#3d8be0'); } },
  capacitor(c) { c.beginPath(); c.roundRect(28, 16, 44, 70, 10); fill(c, '#fff'); ink(c, 6); c.beginPath(); c.roundRect(40, 8, 20, 10, 3); fill(c, '#fff'); ink(c, 5); line(c, [[54, 26], [40, 52], [52, 52], [46, 76], [62, 46], [50, 46]], true); fill(c, '#ffcf4a'); ink(c, 4); },
  scope(c) { disc(c, 50, 50, 30); fill(c, '#fff'); ink(c, 6); disc(c, 50, 50, 12); ink(c, 5); for (const [a, b] of [[[50, 8], [50, 30]], [[50, 70], [50, 92]], [[8, 50], [30, 50]], [[70, 50], [92, 50]]]) { line(c, [a, b]); ink(c, 6); } },
  homing(c) { line(c, [[16, 84], [30, 56], [56, 40], [78, 34]]); c.strokeStyle = INK; c.lineWidth = 12; c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 5; c.stroke(); line(c, [[68, 22], [86, 32], [72, 46]], true); fill(c, '#fff'); ink(c, 5); disc(c, 80, 72, 10); fill(c, '#ff7a59'); ink(c, 5); },
  repair(c) { c.beginPath(); c.arc(34, 34, 20, Math.PI * 0.35, Math.PI * 1.65); c.lineTo(34, 34); c.closePath(); fill(c, '#fff'); ink(c, 6); line(c, [[40, 40], [78, 78]]); ink(c, 20); line(c, [[40, 40], [78, 78]]); c.strokeStyle = '#fff'; c.lineWidth = 9; c.stroke(); },
};
// a rounded tile in the slot's colour with the module's sign
export function modulePicture(id, size = 96) {
  return pic('m:' + id, size, (c) => {
    c.beginPath(); c.roundRect(4, 4, 92, 92, 24);
    fill(c, SLOT_COLOR[MODULES[id].slot]); ink(c, 6);
    GLYPH[id](c);
  });
}
// "a module for this slot": a tile in the slot's colour with a question mark (the map's sign of a reward)
export function slotPicture(slot, size = 96) {
  return pic('s:' + slot, size, (c) => {
    c.beginPath(); c.roundRect(4, 4, 92, 92, 24);
    fill(c, SLOT_COLOR[slot]); ink(c, 6);
    c.font = '900 64px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 9; c.strokeStyle = INK; c.strokeText('?', 50, 54); c.fillStyle = '#fff'; c.fillText('?', 50, 54);
  });
}
// an empty auxiliary slot
export function emptyPicture(size = 96) {
  return pic('empty', size, (c) => { c.beginPath(); c.roundRect(6, 6, 88, 88, 24); c.setLineDash([10, 10]); c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 5; c.stroke(); });
}
// scrap: a golden nut
export function scrapPicture(size = 64) {
  return pic('scrap', size, (c) => { c.beginPath(); for (let i = 0; i < 6; i++) { const a = (i * TAU) / 6; c[i ? 'lineTo' : 'moveTo'](50 + Math.cos(a) * 40, 50 + Math.sin(a) * 40); } c.closePath(); fill(c, '#ffcf4a'); ink(c, 8); disc(c, 50, 50, 14); fill(c, INK); });
}
const NODE = {
  patrol(c) { for (const [x, y] of [[50, 30], [28, 62], [72, 62]]) { line(c, [[x, y + 18], [x + 16, y - 12], [x - 16, y - 12]], true); fill(c, '#ff7ab0'); ink(c, 5); } },
  asteroids(c) { line(c, [[30, 22], [62, 16], [84, 40], [74, 74], [42, 86], [16, 60]], true); fill(c, '#a8a4b5'); ink(c, 6); disc(c, 44, 44, 8); fill(c, '#7d7990'); disc(c, 62, 62, 5); fill(c, '#7d7990'); },
  swarm(c) { for (const [x, y, k] of [[30, 30, 0.8], [62, 24, 0.7], [44, 56, 1], [74, 58, 0.8], [26, 74, 0.7], [58, 82, 0.6]]) { line(c, [[x, y + 14 * k], [x + 12 * k, y - 8 * k], [x - 12 * k, y - 8 * k]], true); fill(c, '#ff9ac8'); ink(c, 4); } },
  minefield(c) { for (const [x, y] of [[32, 34], [68, 40], [46, 70]]) { for (let i = 0; i < 6; i++) { const a = (i * TAU) / 6; line(c, [[x + Math.cos(a) * 11, y + Math.sin(a) * 11], [x + Math.cos(a) * 18, y + Math.sin(a) * 18]]); ink(c, 5); } disc(c, x, y, 12); fill(c, '#a8a4b5'); ink(c, 5); disc(c, x, y, 4); fill(c, '#ff6a55'); } },
  elite(c) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * TAU) / 10, r = i % 2 ? 18 : 40; c[i ? 'lineTo' : 'moveTo'](50 + Math.cos(a) * r, 52 + Math.sin(a) * r); } c.closePath(); fill(c, '#ff5c6c'); ink(c, 6); },
  boss(c) { line(c, [[10, 30], [90, 30], [80, 60], [62, 60], [50, 86], [38, 60], [20, 60]], true); fill(c, '#c46bff'); ink(c, 6); for (const x of [28, 72]) { disc(c, x, 44, 7); fill(c, INK); } disc(c, 50, 48, 9); fill(c, '#ff6a55'); ink(c, 4); },
  yard(c) { c.beginPath(); c.arc(34, 34, 20, Math.PI * 0.35, Math.PI * 1.65); c.lineTo(34, 34); c.closePath(); fill(c, '#dfe7f5'); ink(c, 6); line(c, [[40, 40], [78, 78]]); ink(c, 20); line(c, [[40, 40], [78, 78]]); c.strokeStyle = '#dfe7f5'; c.lineWidth = 9; c.stroke(); },
};
export function nodePicture(type, size = 96) {
  return pic('n:' + type, size, (c) => NODE[type](c));
}
