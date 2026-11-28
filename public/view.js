// Drawing a fight: space behind (faint stars drifting slowly), the enemy's ship at the top facing down, the player's
// at the bottom facing up. Each ship shows its four rooms with their power cells (lit — powered, dim — whole but
// unpowered, coral — broken; blue while ionized), its shield as layers of light around it, its weapons with the
// ring of their charge. Shots fly from a weapon to the room they were aimed at; a layer that stops one ripples.
// Calm on purpose: no shaking, no flashes over the whole screen except a soft glow at the edges for a hit on the own
// hull.
import { ROOMS } from './base.js';
import { ROOM_GLYPH, modulePicture } from './art.js';

const TAU = Math.PI * 2;
const INK = '#0d1630', HOT = '#ff6a55', GOLD = '#ffcf4a', ION = '#7fd7ff', LIT = '#a6f06e';
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
// where the rooms are on a ship, in the ship's own units (x across, y towards the other ship)
export const ROOM_X = { shield: -2.1, weapons: -0.7, reactor: 0.7, engine: 2.1 };
const ROOM_Y = -0.1, ROOM_R = 0.56;
// how each kind of ship looks: its colour and width
const LOOK = {
  me: { col: '#e9f0ff', trim: '#3d8be0', w: 1 },
  dummy: { col: '#8f8a9e', trim: '#5b6178', w: 0.9 },
  scout: { col: '#ff9ac8', trim: '#c2508a', w: 0.86 },
  gunship: { col: '#b99cff', trim: '#7454d8', w: 0.96 },
  raider: { col: '#ffb27a', trim: '#d06a2a', w: 0.94 },
  ionizer: { col: '#8fd8ff', trim: '#2f8fd0', w: 0.94 },
  fortress: { col: '#b8bccb', trim: '#6b7088', w: 1.06 },
  beamer: { col: '#ffe08a', trim: '#c9a020', w: 0.98 },
  flakker: { col: '#9fe8b8', trim: '#3aa868', w: 1.02 },
  flagship: { col: '#d79bff', trim: '#8a3fd0', w: 1.16 },
};
const HULL_PTS = [-3.2, -0.6, -2.9, 0.5, -1.6, 0.95, -0.6, 1.05, 0, 1.6, 0.6, 1.05, 1.6, 0.95, 2.9, 0.5, 3.2, -0.6, 2.4, -1.05, -2.4, -1.05];
function poly(ctx, pts) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 2) ctx[i ? 'lineTo' : 'moveTo'](pts[i], pts[i + 1]);
  ctx.closePath();
}
const imgs = new Map();
function modImg(id) {
  if (!imgs.has(id)) { const im = new Image(); im.src = modulePicture(id, 96); imgs.set(id, im); }
  return imgs.get(id);
}

export function createView() {
  let Hp = 0, Wp = 0, dpr = 1, u = 1, back = null, stars = [], flash = 0;
  let pos = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  const parts = [], rings = [], texts = [];
  let words = { miss: 'miss' }, endFx = null;

  // The field between the bar at the top and the panel at the bottom (panel: its height in CSS px)
  function layout(c, win, panel = 0) {
    Wp = c.W; Hp = c.H; dpr = c.dpr;
    const top = (win.insets.t + 60) * dpr, bottom = Hp - (panel + 6) * dpr, h = Math.max(100, bottom - top);
    u = Math.min(Wp / 7.6, h / 9.2);
    pos = [{ x: Wp / 2, y: top + h * 0.74 }, { x: Wp / 2, y: top + h * 0.25 }];
    back = document.createElement('canvas'); back.width = Wp; back.height = Hp;
    const b = back.getContext('2d'), g = b.createLinearGradient(0, 0, 0, Hp);
    g.addColorStop(0, '#070a1c'); g.addColorStop(1, '#121833');
    b.fillStyle = g; b.fillRect(0, 0, Wp, Hp);
    for (const [cx, cy, r, col] of [[0.18, 0.3, 0.7, 'rgba(110, 70, 190, .2)'], [0.86, 0.66, 0.8, 'rgba(40, 110, 190, .18)']]) {
      const rg = b.createRadialGradient(Wp * cx, Hp * cy, 0, Wp * cx, Hp * cy, Hp * r * 0.6);
      rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)');
      b.fillStyle = rg; b.fillRect(0, 0, Wp, Hp);
    }
    stars = [0, 1, 2].map((layer) => {
      const cv = document.createElement('canvas'); cv.width = Wp; cv.height = Hp;
      const s = cv.getContext('2d'), n = [70, 40, 18][layer];
      for (let i = 0; i < n; i++) {
        s.globalAlpha = [0.3, 0.45, 0.6][layer] * (0.5 + 0.5 * hash(i * 3.1 + layer));
        s.fillStyle = hash(i * 7.7 + layer) < 0.3 ? '#bcd0ff' : '#ffffff';
        const r = Math.max(1, [1, 1.4, 2][layer] * dpr * (0.7 + 0.6 * hash(i * 1.3 + layer * 9)));
        s.fillRect(hash(i * 12.9 + layer * 5) * Wp, hash(i * 78.2 + layer * 3) * Hp, r, r);
      }
      return cv;
    });
  }
  // a point of a ship (its own units) on the screen, device px
  const P = (side, x, y) => [pos[side].x + x * u, pos[side].y - (side === 0 ? 1 : -1) * y * u];
  const roomP = (side, room) => P(side, ROOM_X[room], ROOM_Y);
  const mountP = (side, i, n) => P(side, (i - (n - 1) / 2) * 1.5, 1.05);
  // the enemy's room under a point of the screen (CSS px), or null
  function roomAt(x, y) {
    x *= dpr; y *= dpr;
    let best = null, bd = (ROOM_R * 1.5 * u) ** 2;
    for (const r of ROOMS) { const [rx, ry] = roomP(1, r), d = (rx - x) ** 2 + (ry - y) ** 2; if (d < bd) { bd = d; best = r; } }
    return best;
  }
  // where a room is on the screen, CSS px (for the checks)
  const spot = (side, room) => { const [x, y] = roomP(side, room); return [x / dpr, y / dpr]; };
  function clear() { parts.length = rings.length = texts.length = 0; flash = 0; endFx = null; }
  function setWords(w) { words = { ...words, ...w }; }
  function spark(x, y, n, color, speed = 2, r = 0.05) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = speed * (0.3 + Math.random() * 0.7);
      parts.push({ x, y, vx: Math.cos(a) * v * u, vy: Math.sin(a) * v * u, life: 0, max: 0.3 + Math.random() * 0.35, color, r: r * u * (0.6 + Math.random() * 0.8) });
    }
    if (parts.length > 260) parts.splice(0, parts.length - 260);
  }
  const ring = (x, y, r, color, max = 0.4, w = 0.07) => { rings.push({ x, y, r: r * u, color, life: 0, max, w: w * u }); if (rings.length > 40) rings.shift(); };
  const text = (x, y, s, color) => { texts.push({ x, y, s, color, life: 0, max: 0.9 }); if (texts.length > 20) texts.shift(); };
  // where a shot coming from `from` meets the shield of `side`: the edge of the bubble on the way
  function bubbleHit(side, from) {
    const [tx, ty] = roomP(side, 'weapons'), fy = pos[from]?.y ?? ty - 3 * u;
    return [tx + (Math.random() - 0.5) * u, pos[side].y + Math.sign(fy - pos[side].y || -1) * 2.05 * u];
  }
  function onEvent(e) {
    const t = e.type, side = e.side;
    if (t === 'hit') {
      const [x, y] = roomP(side, e.room);
      spark(x, y, 8 + 3 * e.d, side ? '#ffb38a' : HOT, 3, 0.07); ring(x, y, 0.8, side ? '#fff' : HOT, 0.4, 0.1);
      if (side === 0) flash = Math.min(1, flash + 0.5 + 0.2 * e.d);
    } else if (t === 'block') { const [x, y] = bubbleHit(side, 1 - side); ring(x, y, 0.7, side ? '#b8f1ff' : '#6fe3c8', 0.45, 0.08); spark(x, y, 5, '#d8fbff', 2, 0.04); }
    else if (t === 'miss') { const [x, y] = roomP(side, e.room || 'weapons'); text(x, y - 0.9 * u, words.miss, 'rgba(255,255,255,.75)'); }
    else if (t === 'down') { const [x, y] = P(side, 0, 2.4); ring(x, y, 0.35, '#d9c8ff', 0.3, 0.06); spark(x, y, 4, '#d9c8ff', 1.5, 0.04); }
    else if (t === 'ion' || t === 'hack') { const [x, y] = roomP(side, e.room); ring(x, y, 0.9, ION, 0.5, 0.08); spark(x, y, 6, ION, 1.5, 0.04); }
    else if (t === 'layer') { const [x, y] = P(side, 0, 0); ring(x, y, 2.2, side ? 'rgba(184,241,255,.5)' : 'rgba(111,227,200,.5)', 0.4, 0.04); }
    else if (t === 'mend') { const [x, y] = roomP(side, e.room); ring(x, y, 0.65, LIT, 0.35, 0.05); }
    else if (t === 'phase') { const [x, y] = P(1, 0, 0); ring(x, y, 3, HOT, 0.7, 0.14); }
    else if (t === 'kill') { const [x, y] = P(side, 0, 0); spark(x, y, 60, '#ffb38a', 5, 0.1); ring(x, y, 3.2, '#fff', 0.8, 0.16); endFx = { k: 'kill', side, t: 0 }; }
    else if (t === 'jump') endFx = { k: 'jump', side: 0, t: 0 };
    else if (t === 'boost') { const [x, y] = P(0, 0, -1.2); ring(x, y, 1.2, GOLD, 0.4, 0.08); }
    else if (t === 'cloak') { const [x, y] = P(0, 0, 0); ring(x, y, 3, 'rgba(255,255,255,.6)', 0.6, 0.06); }
  }

  // a ship: its hull, flames, rooms, weapons, shield. s: the ship's state, or a look (for the screens between fights)
  function drawShip(ctx, side, s, kind, time, { sel = false, aims = null, alpha = 1, dx = 0, dy = 0 } = {}) {
    const L = LOOK[kind] || LOOK.me, dir = side === 0 ? -1 : 1, { x: cx, y: cy } = pos[side];
    ctx.globalAlpha = alpha;
    ctx.setTransform(u * L.w, 0, 0, u * dir, cx + dx, cy + dy);
    // flames at the back
    const boost = s && s.boost > 0 ? 1.8 : 1, k = 0.75 + 0.25 * Math.sin(time * 30 + side);
    ctx.fillStyle = side ? '#ff9a6a' : '#7fe3ff'; ctx.globalAlpha = alpha * 0.75;
    for (const x of [-1.6, 1.6]) { poly(ctx, [x - 0.22, -1.0, x + 0.22, -1.0, x, -1.0 - (0.35 + 0.25 * k) * boost]); ctx.fill(); }
    ctx.globalAlpha = alpha;
    poly(ctx, HULL_PTS); ctx.fillStyle = L.col; ctx.fill(); ctx.lineWidth = 0.09; ctx.strokeStyle = INK; ctx.stroke();
    poly(ctx, [-2.4, -0.85, 2.4, -0.85, 2.7, -0.4, -2.7, -0.4]); ctx.fillStyle = L.trim; ctx.globalAlpha = alpha * 0.55; ctx.fill(); ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.ellipse(0, 1.05, 0.28, 0.2, 0, 0, TAU); ctx.fillStyle = L.trim; ctx.fill();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (!s) { ctx.globalAlpha = 1; return; }
    // the rooms
    for (const r of ROOMS) {
      const [x, y] = roomP(side, r), R = s.rooms[r], w = ROOM_R * u;
      ctx.beginPath(); ctx.roundRect(x - w + dx, y - w + dy, 2 * w, 2 * w, 0.22 * u);
      ctx.fillStyle = R.ion > 0 ? '#1b4a6b' : R.dmg > 0 ? '#4a1e2a' : 'rgba(13, 22, 48, .88)'; ctx.fill();
      ctx.lineWidth = 0.05 * u; ctx.strokeStyle = INK; ctx.stroke();
      if (sel) { ctx.lineWidth = 0.08 * u; ctx.strokeStyle = `rgba(255, 207, 74, ${0.55 + 0.45 * Math.sin(time * 8)})`; ctx.stroke(); }
      ctx.save(); ctx.translate(x - w * 0.62 + dx, y - w * 0.62 + dy); ctx.scale((w * 1.24) / 100, (w * 1.24) / 100);
      ROOM_GLYPH[r](ctx, R.dmg >= R.cap && R.cap > 0 ? HOT : R.ion > 0 ? ION : '#dfe7f5');
      ctx.restore();
      // its cells: lit, dim, broken
      const used = r === 'reactor' ? s.pow.shield + s.pow.weapons + s.pow.engine : s.pow[r];
      const n = R.cap, cw = Math.min(0.26, 1.4 / Math.max(1, n)) * u, gap = 0.05 * u, x0 = x - (n * cw + (n - 1) * gap) / 2 + dx;
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = i >= n - R.dmg ? HOT : i < used ? (R.ion > 0 ? ION : LIT) : 'rgba(255, 255, 255, .22)';
        ctx.beginPath(); ctx.roundRect(x0 + i * (cw + gap), y + w + 0.1 * u + dy, cw, 0.16 * u, 0.05 * u); ctx.fill();
      }
      if (aims) {   // the player's weapons aimed at this room: a small numbered ring each
        const at = aims.filter((a) => a.room === r);
        at.forEach((a, j) => {
          ctx.beginPath(); ctx.arc(x + (j - (at.length - 1) / 2) * 0.42 * u + dx, y - w - 0.24 * u + dy, 0.17 * u, 0, TAU);
          ctx.fillStyle = a.ready ? GOLD : 'rgba(255, 207, 74, .45)'; ctx.fill(); ctx.lineWidth = 0.04 * u; ctx.strokeStyle = INK; ctx.stroke();
          ctx.fillStyle = INK; ctx.font = `800 ${Math.round(0.22 * u)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(String(a.i + 1), x + (j - (at.length - 1) / 2) * 0.42 * u + dx, y - w - 0.23 * u + dy);
        });
      }
    }
    // the weapons at the front, a ring of their charge around each
    s.weps.forEach((w, i) => {
      const [x, y] = mountP(side, i, s.weps.length), r = 0.36 * u, k = w.charge / w.cd;
      ctx.beginPath(); ctx.arc(x + dx, y + dy, r, 0, TAU); ctx.fillStyle = 'rgba(13, 22, 48, .85)'; ctx.fill();
      const im = modImg(w.id);
      if (im.complete) { ctx.globalAlpha = alpha * (w.pow ? 1 : 0.35); ctx.drawImage(im, x - r * 0.8 + dx, y - r * 0.8 + dy, r * 1.6, r * 1.6); ctx.globalAlpha = alpha; }
      ctx.beginPath(); ctx.arc(x + dx, y + dy, r + 0.07 * u, -Math.PI / 2, -Math.PI / 2 + TAU * k);
      ctx.lineWidth = 0.09 * u; ctx.strokeStyle = !w.pow ? 'rgba(255,255,255,.25)' : k >= 1 ? (side ? HOT : GOLD) : side ? '#ff9a7a' : '#bfe6ff'; ctx.stroke();
    });
    // the shield: a ring of light for every layer
    for (let i = 0; i < s.layers; i++) {
      ctx.beginPath(); ctx.ellipse(cx + dx, cy + dy, (3.75 + 0.16 * i) * u, (2.05 + 0.13 * i) * u, 0, 0, TAU);
      ctx.lineWidth = 0.07 * u; ctx.strokeStyle = side ? `rgba(160, 225, 255, ${0.55 - 0.08 * i})` : `rgba(111, 227, 200, ${0.6 - 0.08 * i})`; ctx.stroke();
    }
    if (s.rooms.shield.ion > 0) { ctx.beginPath(); ctx.ellipse(cx + dx, cy + dy, 3.75 * u, 2.05 * u, 0, 0, TAU); ctx.setLineDash([0.2 * u, 0.2 * u]); ctx.lineWidth = 0.05 * u; ctx.strokeStyle = ION; ctx.stroke(); ctx.setLineDash([]); }
    ctx.globalAlpha = 1;
  }
  // the hull: a bar of cells over the enemy's ship, under the player's
  function hullBar(ctx, side, s) {
    const n = s.hullMax, w = Math.min(5.6 * u, Wp * 0.8), cw = w / n, h = 0.2 * u;
    const [x0, y] = [pos[side].x - w / 2, pos[side].y + (side ? -2.65 : 2.5) * u];
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = i < s.hull ? (side ? '#ff8f7a' : '#f3f6ff') : 'rgba(255, 255, 255, .14)';
      ctx.fillRect(x0 + i * cw + (cw > 4 * dpr ? dpr / 2 : 0), y, Math.max(1, cw - (cw > 4 * dpr ? dpr : 0)), h);
    }
  }
  function drawShot(ctx, f, q) {
    if (f.t < q.born) return;
    const k = Math.min(1, (f.t - q.born) / (q.at - q.born));
    let [x0, y0] = q.from >= 0 ? (q.wi >= 0 ? mountP(q.from, q.wi, f.ships[q.from].weps.length) : P(q.from, 0, 1)) : [q.to ? -0.1 * Wp : 1.1 * Wp, pos[q.to].y + (q.to ? 3 : -3) * u];
    const [x1, y1] = roomP(q.to, q.room);
    const mine = q.from === 0;
    if (q.k === 'beam') {
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
      ctx.lineCap = 'round'; ctx.lineWidth = (0.12 + 0.06 * Math.sin(f.t * 40)) * u; ctx.strokeStyle = mine ? '#ffe9a8' : HOT; ctx.stroke();
      ctx.lineWidth = 0.04 * u; ctx.strokeStyle = '#fff'; ctx.stroke();
      return;
    }
    const bend = (q.id % 5 - 2) * 0.35 * u * Math.sin(Math.PI * k);
    const x = x0 + (x1 - x0) * k + bend, y = y0 + (y1 - y0) * k, ang = Math.atan2(y1 - y0, x1 - x0);
    ctx.setTransform(Math.cos(ang), Math.sin(ang), -Math.sin(ang), Math.cos(ang), x, y);
    if (q.k === 'laser' || q.k === 'reflect' || q.k === 'drone') {
      const len = (q.k === 'laser' ? 0.55 : 0.36) * u;
      ctx.fillStyle = q.k === 'reflect' ? '#fff' : mine ? '#8fdcff' : HOT; ctx.beginPath(); ctx.roundRect(-len / 2, -0.07 * u, len, 0.14 * u, 0.07 * u); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(-len / 3, -0.03 * u, len * 0.66, 0.06 * u, 0.03 * u); ctx.fill();
    } else if (q.k === 'ion') {
      ctx.beginPath(); ctx.arc(0, 0, 0.18 * u, 0, TAU); ctx.fillStyle = 'rgba(127, 215, 255, .5)'; ctx.fill();
      ctx.beginPath(); ctx.arc(0, 0, 0.09 * u, 0, TAU); ctx.fillStyle = '#e8f8ff'; ctx.fill();
    } else if (q.k === 'missile') {
      ctx.fillStyle = 'rgba(255, 179, 71, .6)'; ctx.beginPath(); ctx.moveTo(-0.2 * u, 0); ctx.lineTo(-0.6 * u, -0.08 * u); ctx.lineTo(-0.6 * u, 0.08 * u); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(-0.22 * u, -0.08 * u, 0.44 * u, 0.16 * u, 0.08 * u); ctx.fill(); ctx.lineWidth = 0.03 * u; ctx.strokeStyle = INK; ctx.stroke();
    } else if (q.k === 'flak') {
      ctx.fillStyle = mine ? '#cfe3ff' : '#ffc2b0'; ctx.beginPath(); ctx.arc(0, 0, 0.09 * u, 0, TAU); ctx.fill();
    } else if (q.k === 'rock') {
      ctx.rotate(f.t * 3 + q.id); ctx.beginPath();
      for (let i = 0; i < 7; i++) { const a = (i * TAU) / 7, r = 0.28 * u * (0.8 + 0.3 * hash(q.id * 3 + i)); ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath(); ctx.fillStyle = '#8f8a9e'; ctx.fill(); ctx.lineWidth = 0.04 * u; ctx.strokeStyle = INK; ctx.stroke();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  // f: the fight, or null — only space and the player's ship (no ship without a look). ui: { sel, held }
  function draw(c, f, dt, { time = 0, look = null, idleY = 0.42, sel = false, held = false } = {}) {
    const ctx = c.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(back, 0, 0);
    for (let i = 0; i < 3; i++) {
      const off = (time * [4, 9, 16][i] * dpr) % Hp;
      ctx.drawImage(stars[i], 0, off); ctx.drawImage(stars[i], 0, off - Hp);
    }
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (!f) {
      if (!look) return;
      const keep = pos[0];
      pos[0] = { x: Wp / 2, y: Hp * (1 - idleY) + Math.sin(time * 1.1) * u * 0.1 };
      drawShip(ctx, 0, null, 'me', time);
      pos[0] = keep;
      return;
    }
    if (endFx) endFx.t += dt;
    const me = f.me, foe = f.foe;
    // the enemy
    const foeGone = endFx?.k === 'kill' && endFx.side === 1;
    if (!foeGone || endFx.t < 0.15) {
      const aims = me.weps.map((w, i) => ({ i, room: w.tg, ready: w.pow && w.charge >= w.cd })).filter((a) => a.room);
      const hk = me.aux.find((a) => a.id === 'hack');
      if (hk?.tg) aims.push({ i: me.weps.length, room: hk.tg, ready: hk.cd <= 0 });
      drawShip(ctx, 1, foe, f.foeKind, time, { sel, aims });
      hullBar(ctx, 1, foe);
    }
    // the player's ship: fades while cloaked, flies off on a jump
    const meGone = endFx?.k === 'kill' && endFx.side === 0;
    if (!meGone || endFx.t < 0.15) {
      const j = endFx?.k === 'jump' ? endFx.t : 0;
      drawShip(ctx, 0, me, 'me', time, { alpha: me.cloak > 0 ? 0.4 : Math.max(0, 1 - j * 1.2), dy: -j * j * 30 * u });
      if (!j) hullBar(ctx, 0, me);
    }
    for (const q of f.shots) drawShot(ctx, f, q);
    // sparks, rings, words
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life += dt;
      if (p.life >= p.max) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      ctx.globalAlpha = 1 - p.life / p.max; ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.life += dt;
      if (r.life >= r.max) { rings.splice(i, 1); continue; }
      const k = r.life / r.max;
      ctx.globalAlpha = 1 - k; ctx.strokeStyle = r.color; ctx.lineWidth = r.w * (1 - k * 0.5);
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r * (0.3 + 0.7 * k), 0, TAU); ctx.stroke();
    }
    ctx.font = `700 ${Math.round(u * 0.3)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = texts.length - 1; i >= 0; i--) {
      const t = texts[i];
      t.life += dt;
      if (t.life >= t.max) { texts.splice(i, 1); continue; }
      ctx.globalAlpha = 1 - (t.life / t.max) ** 2; ctx.fillStyle = t.color;
      ctx.fillText(t.s, t.x, t.y - t.life * 0.4 * u);
    }
    ctx.globalAlpha = 1;
    if (held) { ctx.fillStyle = 'rgba(10, 16, 40, .28)'; ctx.fillRect(0, 0, Wp, Hp); }
    if (flash > 0) {   // a hit on the own hull: the edges of the screen glow for a moment
      flash = Math.max(0, flash - dt * 2.5);
      const g = ctx.createRadialGradient(Wp / 2, Hp / 2, Hp * 0.3, Wp / 2, Hp / 2, Hp * 0.75);
      g.addColorStop(0, 'rgba(255, 106, 85, 0)'); g.addColorStop(1, `rgba(255, 106, 85, ${0.35 * flash})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, Wp, Hp);
    }
  }
  return { layout, draw, onEvent, clear, roomAt, spot, setWords };
}
