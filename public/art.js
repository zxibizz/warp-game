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
  laser(c) { for (const x of [36, 64]) { c.beginPath(); c.roundRect(x - 7, 18, 14, 50, 7); fill(c, '#fff'); ink(c, 5); } line(c, [[28, 82], [72, 82]]); ink(c, 9); },
  ion(c) { disc(c, 50, 50, 26); fill(c, '#9fe0ff'); ink(c, 6); for (let i = 0; i < 3; i++) { c.beginPath(); c.ellipse(50, 50, 36, 12, (i * Math.PI) / 3, 0, TAU); c.strokeStyle = INK; c.lineWidth = 4; c.stroke(); } },
  missile(c) { line(c, [[50, 12], [64, 32], [64, 66], [74, 84], [26, 84], [36, 66], [36, 32]], true); fill(c, '#fff'); ink(c, 5); disc(c, 50, 44, 6); fill(c, INK); },
  beam(c) { c.beginPath(); c.roundRect(42, 12, 16, 60, 8); fill(c, '#ffe9a8'); ink(c, 5); disc(c, 50, 80, 12); fill(c, '#fff'); ink(c, 5); },
  flak(c) { for (const [x, y, r] of [[30, 34, 10], [62, 24, 8], [70, 56, 11], [40, 66, 9], [50, 44, 7]]) { disc(c, x, y, r); fill(c, '#fff'); ink(c, 5); } },
  barrier(c) { c.beginPath(); c.arc(50, 70, 38, Math.PI * 1.1, Math.PI * 1.9); c.strokeStyle = INK; c.lineWidth = 16; c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 8; c.stroke(); c.beginPath(); c.arc(50, 70, 22, Math.PI * 1.1, Math.PI * 1.9); c.strokeStyle = INK; c.lineWidth = 14; c.stroke(); c.strokeStyle = '#bff3e6'; c.lineWidth = 6; c.stroke(); },
  mirror(c) { line(c, [[20, 30], [80, 30]]); ink(c, 12); line(c, [[20, 30], [80, 30]]); c.strokeStyle = '#fff'; c.lineWidth = 5; c.stroke(); line(c, [[30, 84], [50, 40], [70, 84]]); ink(c, 7); line(c, [[58, 82], [71, 86], [74, 72]]); ink(c, 6); },
  bastion(c) { line(c, [[50, 12], [82, 24], [78, 58], [50, 88], [22, 58], [18, 24]], true); fill(c, '#fff'); ink(c, 6); line(c, [[50, 28], [68, 35], [65, 56], [50, 72], [35, 56], [32, 35]], true); fill(c, '#2fc7a4'); },
  thrusters(c) { for (const y of [54, 26]) { line(c, [[26, y + 20], [50, y], [74, y + 20]]); c.strokeStyle = INK; c.lineWidth = 15; c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 7; c.stroke(); } },
  afterburner(c) { line(c, [[50, 10], [70, 50], [58, 50], [66, 90], [32, 44], [46, 44], [38, 10]], true); fill(c, '#ffcf4a'); ink(c, 6); },
  warpcore(c) { disc(c, 50, 50, 30); fill(c, '#fff'); ink(c, 6); disc(c, 50, 50, 16); fill(c, '#c9a0ff'); ink(c, 4); disc(c, 50, 50, 5); fill(c, INK); },
  repair(c) { c.beginPath(); c.arc(34, 34, 20, Math.PI * 0.35, Math.PI * 1.65); c.lineTo(34, 34); c.closePath(); fill(c, '#fff'); ink(c, 6); line(c, [[40, 40], [78, 78]]); ink(c, 20); line(c, [[40, 40], [78, 78]]); c.strokeStyle = '#fff'; c.lineWidth = 9; c.stroke(); },
  drone(c) { line(c, [[50, 18], [74, 70], [50, 58], [26, 70]], true); fill(c, '#fff'); ink(c, 6); disc(c, 50, 44, 6); fill(c, '#ff7a59'); },
  defense(c) { disc(c, 50, 50, 28); ink(c, 7); for (const [a, b] of [[[50, 12], [50, 32]], [[50, 68], [50, 88]], [[12, 50], [32, 50]], [[68, 50], [88, 50]]]) { line(c, [a, b]); ink(c, 7); } disc(c, 50, 50, 9); fill(c, '#fff'); ink(c, 4); },
  cloak(c) { c.beginPath(); c.ellipse(50, 52, 36, 22, 0, 0, TAU); fill(c, 'rgba(255,255,255,.35)'); c.setLineDash([10, 8]); ink(c, 6); c.setLineDash([]); disc(c, 50, 52, 10); fill(c, '#fff'); ink(c, 5); },
  hack(c) { c.beginPath(); c.roundRect(20, 24, 60, 46, 8); fill(c, '#fff'); ink(c, 6); line(c, [[32, 40], [42, 48], [32, 56]]); ink(c, 5); line(c, [[48, 58], [64, 58]]); ink(c, 5); line(c, [[40, 84], [60, 84]]); ink(c, 8); },
};
// the four rooms of a ship: a sign each (on the ships, on the weapons' cards, by the power buttons)
export const ROOM_GLYPH = {
  shield(c, col = '#fff') { c.beginPath(); c.arc(50, 74, 40, Math.PI * 1.12, Math.PI * 1.88); c.strokeStyle = col; c.lineWidth = 14; c.stroke(); c.beginPath(); c.arc(50, 74, 18, Math.PI * 1.12, Math.PI * 1.88); c.lineWidth = 12; c.stroke(); },
  weapons(c, col = '#fff') { c.fillStyle = col; c.beginPath(); c.roundRect(40, 12, 20, 56, 6); c.fill(); c.beginPath(); c.roundRect(22, 62, 56, 22, 8); c.fill(); },
  engine(c, col = '#fff') { c.fillStyle = col; c.beginPath(); c.moveTo(50, 10); c.lineTo(80, 64); c.lineTo(50, 50); c.lineTo(20, 64); c.closePath(); c.fill(); c.beginPath(); c.moveTo(36, 72); c.lineTo(64, 72); c.lineTo(50, 92); c.closePath(); c.fill(); },
  reactor(c, col = '#fff') { c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 7; for (let i = 0; i < 3; i++) { c.beginPath(); c.ellipse(50, 50, 38, 13, (i * Math.PI) / 3, 0, TAU); c.stroke(); } c.beginPath(); c.arc(50, 50, 9, 0, TAU); c.fill(); },
};
export function roomPicture(room, size = 64, col = '#fff') {
  return pic('r:' + room + col, size, (c) => ROOM_GLYPH[room](c, col));
}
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
  chase(c) { line(c, [[50, 10], [70, 40], [58, 40], [58, 58], [42, 58], [42, 40], [30, 40]], true); fill(c, '#fff'); ink(c, 5); line(c, [[14, 92], [26, 70], [74, 70], [86, 92]], true); fill(c, '#ff6a55'); ink(c, 6); },
  nebula(c) { for (const [x, y, r, col] of [[40, 46, 30, '#8f7be8'], [62, 58, 26, '#d07be8'], [52, 36, 18, '#b8a8ff']]) { disc(c, x, y, r); fill(c, col); } disc(c, 50, 50, 8); fill(c, '#fff'); },
  elite(c) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * TAU) / 10, r = i % 2 ? 18 : 40; c[i ? 'lineTo' : 'moveTo'](50 + Math.cos(a) * r, 52 + Math.sin(a) * r); } c.closePath(); fill(c, '#ff5c6c'); ink(c, 6); },
  boss(c) { line(c, [[10, 30], [90, 30], [80, 60], [62, 60], [50, 86], [38, 60], [20, 60]], true); fill(c, '#c46bff'); ink(c, 6); for (const x of [28, 72]) { disc(c, x, 44, 7); fill(c, INK); } disc(c, 50, 48, 9); fill(c, '#ff6a55'); ink(c, 4); },
  yard(c) { c.beginPath(); c.arc(34, 34, 20, Math.PI * 0.35, Math.PI * 1.65); c.lineTo(34, 34); c.closePath(); fill(c, '#dfe7f5'); ink(c, 6); line(c, [[40, 40], [78, 78]]); ink(c, 20); line(c, [[40, 40], [78, 78]]); c.strokeStyle = '#dfe7f5'; c.lineWidth = 9; c.stroke(); },
};
export function nodePicture(type, size = 96) {
  return pic('n:' + type, size, (c) => NODE[type](c));
}
