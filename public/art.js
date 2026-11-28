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
  blaster(c) { for (const y of [22, 50]) { c.beginPath(); c.roundRect(42, y, 16, 22, 8); fill(c, '#fff'); ink(c, 5); } line(c, [[36, 84], [64, 84]]); ink(c, 9); },
  beam(c) { c.beginPath(); c.roundRect(44, 14, 12, 56, 6); fill(c, '#fff'); ink(c, 5); disc(c, 50, 80, 11); fill(c, '#ffe9a8'); ink(c, 5); },
  missiles(c) { line(c, [[50, 14], [62, 34], [62, 66], [72, 82], [28, 82], [38, 66], [38, 34]], true); fill(c, '#fff'); ink(c, 5); disc(c, 50, 44, 6); fill(c, INK); },
  dash(c) { for (const y of [54, 26]) { line(c, [[26, y + 20], [50, y], [74, y + 20]]); c.strokeStyle = INK; c.lineWidth = 15; c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 7; c.stroke(); } },
  chrono(c) { disc(c, 50, 52, 30); fill(c, '#fff'); ink(c, 6); line(c, [[50, 34], [50, 52], [64, 60]]); ink(c, 6); line(c, [[42, 14], [58, 14]]); ink(c, 7); },
  ram(c) { c.beginPath(); c.arc(50, 64, 36, Math.PI * 1.15, Math.PI * 1.85); c.strokeStyle = INK; c.lineWidth = 16; c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 8; c.stroke(); line(c, [[50, 50], [66, 84], [50, 76], [34, 84]], true); fill(c, '#fff'); ink(c, 5); },
  accu(c) { c.beginPath(); c.roundRect(26, 24, 48, 60, 10); fill(c, '#fff'); ink(c, 6); c.beginPath(); c.roundRect(40, 14, 20, 12, 4); fill(c, INK); for (const y of [32, 48, 64]) { c.beginPath(); c.roundRect(34, y, 32, 12, 4); fill(c, '#2fc7a4'); } },
  mirror(c) { line(c, [[20, 28], [80, 28]]); ink(c, 12); line(c, [[20, 28], [80, 28]]); c.strokeStyle = '#fff'; c.lineWidth = 5; c.stroke(); line(c, [[30, 84], [50, 40], [70, 84]]); ink(c, 7); line(c, [[58, 82], [71, 86], [74, 72]]); ink(c, 6); },
  nova(c) { c.beginPath(); for (let i = 0; i < 16; i++) { const a = (i * TAU) / 16, r = i % 2 ? 16 : 36; c[i ? 'lineTo' : 'moveTo'](50 + Math.cos(a) * r, 50 + Math.sin(a) * r); } c.closePath(); fill(c, '#fff'); ink(c, 5); disc(c, 50, 50, 8); fill(c, '#ffb347'); },
  drones(c) { for (const [x, y] of [[32, 36], [68, 64]]) { line(c, [[x, y - 16], [x + 14, y + 12], [x - 14, y + 12]], true); fill(c, '#fff'); ink(c, 5); } },
  mines(c) { for (let i = 0; i < 8; i++) { const a = (i * TAU) / 8; line(c, [[50 + Math.cos(a) * 20, 50 + Math.sin(a) * 20], [50 + Math.cos(a) * 36, 50 + Math.sin(a) * 36]]); ink(c, 8); } disc(c, 50, 50, 22); fill(c, '#fff'); ink(c, 6); disc(c, 50, 50, 7); fill(c, '#ff6a55'); },
  pd(c) { disc(c, 50, 50, 28); ink(c, 7); for (const [a, b] of [[[50, 12], [50, 32]], [[50, 68], [50, 88]], [[12, 50], [32, 50]], [[68, 50], [88, 50]]]) { line(c, [a, b]); ink(c, 7); } disc(c, 50, 50, 9); fill(c, '#fff'); ink(c, 4); },
  tractor(c) { c.beginPath(); c.arc(50, 48, 26, Math.PI, 0); c.lineTo(76, 82); c.lineTo(60, 82); c.lineTo(60, 48); c.arc(50, 48, 10, 0, Math.PI, true); c.lineTo(40, 82); c.lineTo(24, 82); c.closePath(); fill(c, '#fff'); ink(c, 5); c.fillStyle = INK; c.fillRect(24, 70, 16, 5); c.fillRect(60, 70, 16, 5); },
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
  fleet(c) { for (const [x, y] of [[50, 30], [28, 62], [72, 62]]) { line(c, [[x, y + 18], [x + 16, y - 12], [x - 16, y - 12]], true); fill(c, '#ff7ab0'); ink(c, 5); } },
  meteors(c) { line(c, [[30, 22], [62, 16], [84, 40], [74, 74], [42, 86], [16, 60]], true); fill(c, '#a8a4b5'); ink(c, 6); disc(c, 44, 44, 8); fill(c, '#7d7990'); disc(c, 62, 62, 5); fill(c, '#7d7990'); },
  chase(c) { line(c, [[50, 10], [70, 40], [58, 40], [58, 58], [42, 58], [42, 40], [30, 40]], true); fill(c, '#fff'); ink(c, 5); line(c, [[14, 92], [26, 70], [74, 70], [86, 92]], true); fill(c, '#ff6a55'); ink(c, 6); },
  salvage(c) { c.beginPath(); c.roundRect(18, 26, 64, 52, 8); fill(c, '#ffcf4a'); ink(c, 6); line(c, [[18, 46], [82, 46]]); ink(c, 5); c.beginPath(); c.roundRect(42, 40, 16, 14, 3); fill(c, INK); },
  elite(c) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * TAU) / 10, r = i % 2 ? 18 : 40; c[i ? 'lineTo' : 'moveTo'](50 + Math.cos(a) * r, 52 + Math.sin(a) * r); } c.closePath(); fill(c, '#ff5c6c'); ink(c, 6); },
  boss(c) { line(c, [[10, 30], [90, 30], [80, 60], [62, 60], [50, 86], [38, 60], [20, 60]], true); fill(c, '#c46bff'); ink(c, 6); for (const x of [28, 72]) { disc(c, x, 44, 7); fill(c, INK); } disc(c, 50, 48, 9); fill(c, '#ff6a55'); ink(c, 4); },
  yard(c) { c.beginPath(); c.arc(34, 34, 20, Math.PI * 0.35, Math.PI * 1.65); c.lineTo(34, 34); c.closePath(); fill(c, '#dfe7f5'); ink(c, 6); line(c, [[40, 40], [78, 78]]); ink(c, 20); line(c, [[40, 40], [78, 78]]); c.strokeStyle = '#dfe7f5'; c.lineWidth = 9; c.stroke(); },
};
export function nodePicture(type, size = 96) {
  return pic('n:' + type, size, (c) => NODE[type](c));
}
