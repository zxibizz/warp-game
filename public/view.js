// Drawing a fight: space behind (three layers of faint stars), the five lanes, the lines of fire being lit, scrap,
// the enemies (a ring closes on one about to fire), the shots, the ship, and a strip under the field where the finger
// steers. What is behind is dim and small; what can hurt is one bright coral with a white core. No shaking of the
// screen: on a phone it reads as lag.
import { LANES, ROWS } from './base.js';
import { ENEMIES } from './enemies.js';

const TAU = Math.PI * 2;
const INK = '#0d1630', HOT = '#ff6a55', GOLD = '#ffcf4a', SHOT = '#8fdcff';
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const SHIELD_COLOR = { accu: '#6fc3ff', mirror: '#e9f1ff', nova: '#ffb347' };
const FLAME = { dash: '#7fe3ff', chrono: '#c9a0ff', ram: '#ffb347' };

function poly(ctx, pts) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 2) ctx[i ? 'lineTo' : 'moveTo'](pts[i], pts[i + 1]);
  ctx.closePath();
}
const paint = (ctx, color, w = 0.07) => { ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = w; ctx.strokeStyle = INK; ctx.stroke(); };

// The ship, nose up, about a unit wide, at the origin of a y-up transform. look: { weapon, engine, shield, lvl… }
export function drawShip(ctx, look, t, { flame = 1, ghost = false } = {}) {
  const fl = FLAME[look.engine] || FLAME.dash, k = 0.75 + 0.25 * Math.sin(t * 40);
  ctx.globalAlpha = ghost ? 0.45 : 1;
  for (const x of look.engine === 'ram' ? [0] : [-0.16, 0.16]) {   // the engine's flame
    const w = look.engine === 'ram' ? 0.2 : 0.09;
    poly(ctx, [x - w, -0.3, x + w, -0.3, x, -0.3 - (0.35 + 0.2 * k) * flame * (look.engine === 'ram' ? 1.3 : 1)]);
    ctx.fillStyle = fl; ctx.fill();
  }
  poly(ctx, [0, 0.56, 0.2, 0.05, 0.47, -0.36, 0.17, -0.24, 0, -0.32, -0.17, -0.24, -0.47, -0.36, -0.2, 0.05]);
  paint(ctx, '#eef4ff');
  ctx.beginPath(); ctx.ellipse(0, 0.08, 0.09, 0.16, 0, 0, TAU); ctx.fillStyle = '#3d8be0'; ctx.fill();
  if (look.weapon === 'beam') { ctx.beginPath(); ctx.arc(0, 0.5, 0.11, 0, TAU); paint(ctx, '#ffe9a8', 0.05); }
  else if (look.weapon === 'missiles') for (const x of [-0.36, 0.36]) { ctx.beginPath(); ctx.roundRect(x - 0.07, -0.3, 0.14, 0.34, 0.06); paint(ctx, '#ff9d7a', 0.05); }
  else for (const x of look.weaponLvl >= 2 ? [-0.24, 0.24] : [0]) { ctx.beginPath(); ctx.roundRect(x - 0.05, x ? 0 : 0.36, 0.1, 0.32, 0.04); paint(ctx, '#ff9d7a', 0.05); }
  ctx.globalAlpha = 1;
}

const DRAW = {
  gnat(ctx) { poly(ctx, [0, -0.36, 0.3, 0.26, 0, 0.1, -0.3, 0.26]); paint(ctx, '#ff7ab0'); },
  gunner(ctx) { ctx.beginPath(); ctx.roundRect(-0.07, -0.56, 0.14, 0.3, 0.04); paint(ctx, '#8d6be8'); ctx.beginPath(); ctx.arc(0, 0, 0.4, 0, TAU); paint(ctx, '#b99cff'); ctx.beginPath(); ctx.arc(0, 0.04, 0.15, 0, TAU); ctx.fillStyle = INK; ctx.fill(); },
  fan(ctx) { poly(ctx, [-0.56, 0.2, -0.3, -0.34, 0, -0.44, 0.3, -0.34, 0.56, 0.2, 0, 0.36]); paint(ctx, '#ff8fd0'); for (const x of [-0.28, 0, 0.28]) { ctx.beginPath(); ctx.arc(x, -0.2, 0.08, 0, TAU); ctx.fillStyle = INK; ctx.fill(); } },
  kamikaze(ctx, e, t) { poly(ctx, [0, -0.46, 0.22, 0.0, 0.34, 0.34, 0, 0.18, -0.34, 0.34, -0.22, 0.0]); paint(ctx, e.arm && Math.sin(t * 30) > 0 ? '#fff' : '#ff8b4a'); },
  shielder(ctx, e) {
    poly(ctx, [0, -0.46, 0.44, -0.22, 0.44, 0.24, 0, 0.46, -0.44, 0.24, -0.44, -0.22]); paint(ctx, '#7fb2d9');
    if (!e.guard) return;
    ctx.beginPath(); ctx.arc(0, 0, 0.72, Math.PI * 1.15, Math.PI * 1.85); ctx.lineWidth = 0.13; ctx.strokeStyle = '#b8f1ff'; ctx.stroke();
  },
  miner(ctx) { ctx.beginPath(); ctx.roundRect(-0.46, -0.3, 0.92, 0.6, 0.12); paint(ctx, '#e8c46a'); ctx.fillStyle = INK; for (const x of [-0.24, 0, 0.24]) ctx.fillRect(x - 0.05, -0.3, 0.1, 0.6); },
  emine(ctx, e, t) {
    ctx.lineWidth = 0.08; ctx.strokeStyle = INK; ctx.beginPath();
    for (let i = 0; i < 6; i++) { const a = (i * TAU) / 6 + e.ph; ctx.moveTo(Math.cos(a) * 0.2, Math.sin(a) * 0.2); ctx.lineTo(Math.cos(a) * 0.4, Math.sin(a) * 0.4); }
    ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 0.24, 0, TAU); paint(ctx, '#5b6178');
    ctx.beginPath(); ctx.arc(0, 0, 0.09, 0, TAU); ctx.fillStyle = Math.sin(t * 9 + e.ph) > 0 ? HOT : '#7a2a22'; ctx.fill();
  },
  sniper(ctx) { poly(ctx, [0, -0.6, 0.16, -0.1, 0.4, 0.3, 0, 0.2, -0.4, 0.3, -0.16, -0.1]); paint(ctx, '#d0b3ff'); ctx.beginPath(); ctx.arc(0, -0.34, 0.08, 0, TAU); ctx.fillStyle = HOT; ctx.fill(); },
  carrier(ctx) {
    ctx.beginPath(); ctx.roundRect(-1.3, -0.62, 2.6, 1.24, 0.3); paint(ctx, '#9a7fe0', 0.09);
    ctx.fillStyle = INK; for (const x of [-0.85, 0.85]) { ctx.beginPath(); ctx.roundRect(x - 0.24, -0.62, 0.48, 0.34, 0.08); ctx.fill(); }
    ctx.beginPath(); ctx.roundRect(-0.4, -0.1, 0.8, 0.4, 0.12); paint(ctx, '#cbb8ff', 0.06);
  },
  rock(ctx, e) {
    ctx.rotate(e.t * e.spin + e.ph);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i * TAU) / 8, r = e.r * (0.8 + 0.3 * hash(e.ph * 31 + i)); ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    ctx.closePath(); paint(ctx, e.ore ? '#b9a27a' : '#8f8a9e', 0.07);
    if (!e.ore) return;
    ctx.fillStyle = GOLD;
    for (let i = 0; i < 3; i++) { const a = hash(e.ph + i) * TAU, r = e.r * 0.45; ctx.beginPath(); ctx.arc(Math.cos(a) * r, Math.sin(a) * r, e.r * 0.16, 0, TAU); ctx.fill(); }
  },
  wreck(ctx, e) {
    ctx.rotate(Math.sin(e.t * 0.6 + e.ph) * 0.25);
    ctx.beginPath(); ctx.roundRect(-0.5, -0.4, 1, 0.8, 0.1); paint(ctx, GOLD, 0.08);
    ctx.fillStyle = INK; ctx.fillRect(-0.5, -0.06, 1, 0.12); ctx.beginPath(); ctx.roundRect(-0.12, -0.14, 0.24, 0.28, 0.05); ctx.fill();
  },
  ace(ctx) {
    poly(ctx, [0, -0.9, 0.3, -0.2, 0.95, 0.1, 0.8, 0.55, 0.25, 0.4, 0, 0.7, -0.25, 0.4, -0.8, 0.55, -0.95, 0.1, -0.3, -0.2]); paint(ctx, '#ff5c6c', 0.09);
    poly(ctx, [0, -0.5, 0.16, 0.1, 0, 0.3, -0.16, 0.1]); ctx.fillStyle = GOLD; ctx.fill();
  },
  core(ctx, e, t) {
    poly(ctx, [-4.1, 1.3, -3.6, -0.5, -1.6, -1.0, 1.6, -1.0, 3.6, -0.5, 4.1, 1.3]); paint(ctx, '#5a4a8a', 0.1);   // the hull behind the turrets
    ctx.beginPath(); ctx.arc(0, 0, 1.25, 0, TAU); paint(ctx, e.armor ? '#7d74a8' : '#c46bff', 0.1);
    ctx.beginPath(); ctx.arc(0, 0, 0.55 + (e.armor ? 0 : 0.08 * Math.sin(t * 6)), 0, TAU); ctx.fillStyle = e.armor ? '#4a4370' : HOT; ctx.fill();
    if (!e.armor) return;
    ctx.beginPath(); ctx.arc(0, 0, 1.45, 0, TAU); ctx.setLineDash([0.3, 0.2]); ctx.lineWidth = 0.09; ctx.strokeStyle = '#b8f1ff'; ctx.stroke(); ctx.setLineDash([]);
  },
  turret(ctx) { ctx.beginPath(); ctx.roundRect(-0.1, -0.7, 0.2, 0.5, 0.05); paint(ctx, '#8d6be8'); ctx.beginPath(); ctx.arc(0, 0, 0.46, 0, TAU); paint(ctx, '#e09cff'); },
  lturret(ctx) { ctx.beginPath(); ctx.arc(0, 0, 0.48, 0, TAU); paint(ctx, '#ffd0a8'); ctx.beginPath(); ctx.arc(0, -0.1, 0.2, 0, TAU); ctx.fillStyle = HOT; ctx.fill(); },
};

// how big a kind is drawn, in lanes (the pictures above are drawn about a unit wide)
const SCALE = { fan: 0.75, shielder: 0.85, miner: 0.8, sniper: 0.8, carrier: 0.36, wreck: 0.75, ace: 0.5, core: 0.52, turret: 0.85, lturret: 0.85 };

export function createView() {
  let cell = 1, ox = 0, bottom = 0, strip = 0, Hp = 0, Wp = 0, dpr = 1, back = null, stars = [], flash = 0, shipX = 2;
  const laneOf = new Map();   // where an enemy is drawn across the lanes, by id: it glides to its lane
  const parts = [], rings = [], texts = [];
  const X = (lane) => ox + (lane + 0.5) * cell, Y = (row) => bottom - (row + 0.5) * cell;
  const at = (ctx, lane, row, k = 1) => ctx.setTransform(cell * k, 0, 0, -cell * k, X(lane), Y(row));   // y up, a unit is a lane

  // The field: LANES lanes across the screen, ROWS rows up from the button at the bottom. Space behind is drawn once.
  function layout(c, win) {
    Wp = c.W; Hp = c.H; dpr = c.dpr;
    const top = (win.insets.t + 104) * dpr, low = (win.insets.b + 96) * dpr;
    cell = Math.min(Wp / LANES, (Hp - top - low) / ROWS);
    ox = (Wp - cell * LANES) / 2; bottom = Hp - low; strip = bottom + 52 * dpr;
    back = document.createElement('canvas'); back.width = Wp; back.height = Hp;
    const b = back.getContext('2d'), g = b.createLinearGradient(0, 0, 0, Hp);
    g.addColorStop(0, '#070a1c'); g.addColorStop(1, '#131a3a');
    b.fillStyle = g; b.fillRect(0, 0, Wp, Hp);
    for (const [cx, cy, r, col] of [[0.2, 0.25, 0.7, 'rgba(110, 70, 190, .22)'], [0.85, 0.7, 0.8, 'rgba(40, 110, 190, .2)']]) {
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
  // the lane under a point of the screen (CSS px): the nearest one
  const laneAt = (x) => Math.max(0, Math.min(LANES - 1, Math.floor((x * dpr - ox) / cell)));
  // where a place of the field is on the screen, CSS px (for the checks)
  const spot = (lane, row) => [X(lane) / dpr, Y(row) / dpr];
  function clear() { laneOf.clear(); parts.length = rings.length = texts.length = 0; flash = 0; shipX = 2; }
  function spark(lane, row, n, color, speed = 2, r = 0.05) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = speed * (0.3 + Math.random() * 0.7);
      parts.push({ x: lane, y: row, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 0.25 + Math.random() * 0.3, color, r: r * (0.6 + Math.random() * 0.8) });
    }
    if (parts.length > 200) parts.splice(0, parts.length - 200);
  }
  const ring = (lane, row, r, color, max = 0.35, w = 0.07) => { rings.push({ x: lane, y: row, r, color, life: 0, max, w }); if (rings.length > 30) rings.shift(); };
  const text = (lane, row, s, color) => { texts.push({ x: lane, y: row, s, color, life: 0, max: 0.8 }); if (texts.length > 20) texts.shift(); };
  function onEvent(e) {
    const t = e.type;
    if (t === 'ehit') spark(e.lane, e.y - 0.3, 2, '#ffffff', 2, 0.04);
    else if (t === 'block') spark(e.lane, e.y - 0.35, 2, '#b8f1ff', 2, 0.04);
    else if (t === 'kill') { spark(e.lane, e.y, 8 + Math.round(e.r * 8), e.k === 'rock' ? '#a8a4b5' : '#ffb38a', 2.5 + e.r * 2, 0.07); ring(e.lane, e.y, 0.5 + e.r * 0.6, '#ffffff', 0.3); }
    else if (t === 'boom') { ring(e.lane, e.y, 1.1, e.k === 'emine' ? HOT : '#ffe9a8', 0.4, 0.12); spark(e.lane, e.y, 8, '#ffd9a0', 3, 0.06); }
    else if (t === 'shield') { ring(e.lane, 0, 0.7, SHIELD_COLOR[e.k], 0.35, 0.09); spark(e.lane, 0, 8, SHIELD_COLOR[e.k], 2.5); }
    else if (t === 'hull') { spark(e.lane, 0, 16, HOT, 3.5, 0.07); ring(e.lane, 0, 0.9, HOT, 0.4, 0.12); flash = 1; }
    else if (t === 'nova') ring(e.lane, 0, ROWS, '#ffb347', 0.6, 0.2);
    else if (t === 'pd') { ring(e.lane, e.y, 0.3, '#d9c8ff', 0.25, 0.06); spark(e.lane, e.y, 3, '#d9c8ff', 1.5, 0.04); }
    else if (t === 'pick') { spark(e.lane, 0.3, 4, GOLD, 1.5, 0.05); text(e.lane, 0.7, '+' + e.v, GOLD); }
    else if (t === 'act') ring(e.lane, 0, 0.8, FLAME[e.k], 0.35, 0.08);
    else if (t === 'charged') ring(e.lane, 0, 0.6, '#6fc3ff', 0.3, 0.04);
    else if (t === 'open') ring(e.lane, e.y, 1.6, '#b8f1ff', 0.6, 0.12);
    else if (t === 'win') ring(e.lane, 0, 2, '#ffffff', 0.6);
    else if (t === 'lose') { spark(e.lane, 0, 40, '#ffb38a', 4.5, 0.09); ring(e.lane, 0, 2, HOT, 0.7, 0.16); }
  }

  // look: what the ship is made of; f: the fight, or null — only space and the ship (no ship without a look)
  function draw(c, f, dt, { time = 0, look, idleY = 0.3 } = {}) {
    const ctx = c.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(back, 0, 0);
    for (let i = 0; i < 3; i++) {
      const off = (time * [20, 45, 90][i] * dpr) % Hp;
      ctx.drawImage(stars[i], 0, off); ctx.drawImage(stars[i], 0, off - Hp);
    }
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (!f) {
      if (!look) return;
      ctx.setTransform(cell * 1.5, 0, 0, -cell * 1.5, Wp / 2, Hp * (1 - idleY) + Math.sin(time * 1.3) * cell * 0.08);
      drawShip(ctx, look, time);
      return;
    }
    shipX += (f.lane - shipX) * Math.min(1, dt * 28);
    // the lanes: faint lines between them, the ship's own a little lighter
    const top = bottom - cell * ROWS;
    ctx.fillStyle = 'rgba(255, 255, 255, .05)';
    ctx.fillRect(ox + f.lane * cell, top, cell, cell * (ROWS + 0.5));
    ctx.fillStyle = 'rgba(255, 255, 255, .1)';
    for (let l = 0; l <= LANES; l++) ctx.fillRect(ox + l * cell - dpr / 2, top, dpr, cell * (ROWS + 0.5));
    // the lines of fire: a lit lane first, then the strike
    for (const b of f.beams) {
      const x0 = ox + b.lane * cell;
      if (b.warn > 0) {
        const k = 1 - b.warn / b.warn0;
        ctx.fillStyle = `rgba(255, 106, 85, ${0.1 + 0.3 * k})`; ctx.fillRect(x0, top, cell, cell * (ROWS + 0.5));
        ctx.fillStyle = `rgba(255, 106, 85, ${0.6 + 0.4 * Math.sin(time * 30)})`;
        ctx.fillRect(x0, top, 2 * dpr, cell * (ROWS + 0.5)); ctx.fillRect(x0 + cell - 2 * dpr, top, 2 * dpr, cell * (ROWS + 0.5));
      } else { ctx.fillStyle = HOT; ctx.fillRect(x0 + cell * 0.12, top, cell * 0.76, cell * (ROWS + 0.5)); ctx.fillStyle = '#fff'; ctx.fillRect(x0 + cell * 0.32, top, cell * 0.36, cell * (ROWS + 0.5)); }
    }
    // a chase: the dreadnought's bow under the ship
    if (f.type === 'chase') {
      at(ctx, 2, -1.95, 0.45);   // (below the finger's strip)
      poly(ctx, [-4.5, -1.2, -3.4, 0.9, -1.2, 1.5, 1.2, 1.5, 3.4, 0.9, 4.5, -1.2]); paint(ctx, '#5a4a8a', 0.1);
      ctx.fillStyle = HOT; for (const x of [-2.4, 0, 2.4]) { ctx.beginPath(); ctx.arc(x, 0.7, 0.22 + 0.04 * Math.sin(time * 8 + x), 0, TAU); ctx.fill(); }
    }
    // the finger's strip: a mark for each lane, the ship's lane lit
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let l = 0; l < LANES; l++) {
      ctx.fillStyle = l === f.lane ? 'rgba(127, 227, 255, .75)' : 'rgba(255, 255, 255, .16)';
      ctx.beginPath(); ctx.roundRect(X(l) - cell * 0.3, strip - 3 * dpr, cell * 0.6, 6 * dpr, 3 * dpr); ctx.fill();
    }
    // scrap and the ship's mines
    for (const p of f.drops) {
      at(ctx, p.lane, p.y);
      ctx.rotate(time * 3 + p.id);
      const r = 0.1 + 0.012 * p.v;
      poly(ctx, [r, 0, r / 2, r * 0.87, -r / 2, r * 0.87, -r, 0, -r / 2, -r * 0.87, r / 2, -r * 0.87]); paint(ctx, GOLD, 0.03);
    }
    for (const m of f.mines) {
      at(ctx, m.lane, m.y);
      ctx.beginPath(); ctx.arc(0, 0, 0.13, 0, TAU); paint(ctx, '#5aa0e8', 0.03);
      ctx.beginPath(); ctx.arc(0, 0, 0.05, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill();
    }
    // the enemies, the big ones first (the smaller are drawn over them); a ship changing lanes glides
    const seen = new Set();
    const order = [...f.enemies].sort((a, b) => (ENEMIES[b.kind].big ? 1 : 0) - (ENEMIES[a.kind].big ? 1 : 0) || b.y - a.y);
    for (const e of order) {
      if (e.dead || e.gone) continue;
      seen.add(e.id);
      const x = laneOf.has(e.id) ? laneOf.get(e.id) + (e.lane - laneOf.get(e.id)) * Math.min(1, dt * 14) : e.lane;
      laneOf.set(e.id, x);
      const E = ENEMIES[e.kind], k = SCALE[e.kind] || 0.9;
      at(ctx, x, e.y, k);
      ctx.save();
      DRAW[e.kind](ctx, { ...e, t: time, ph: e.id * 1.7, spin: (hash(e.id) - 0.5) * 2, r: e.big ? 0.44 : 0.3, arm: e.arm }, time);
      ctx.restore();
      if (e.kind === 'rock' && e.guard) { ctx.beginPath(); ctx.arc(0, 0, 0.5, 0, TAU); ctx.lineWidth = 0.05; ctx.strokeStyle = '#b8f1ff'; ctx.setLineDash([0.16, 0.12]); ctx.stroke(); ctx.setLineDash([]); }
      if (e.flash > 0) { ctx.globalAlpha = 0.55; ctx.beginPath(); ctx.arc(0, 0, E.big ? 1 : 0.42, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill(); ctx.globalAlpha = 1; }
      at(ctx, x, e.y);
      if (e.arm) {   // about to fire: a ring closing in, and a mark down its lane
        ctx.beginPath(); ctx.arc(0, 0, 0.5 + 0.06 * Math.sin(time * 40), 0, TAU); ctx.lineWidth = 0.06; ctx.strokeStyle = HOT; ctx.stroke();
        poly(ctx, [-0.12, -0.5, 0.12, -0.5, 0, -0.68]); ctx.fillStyle = HOT; ctx.fill();
      }
      if (e.hp < e.hpMax && (E.big || E.part)) {   // the big ones show their hulls
        ctx.fillStyle = 'rgba(13, 22, 48, .75)'; ctx.fillRect(-0.4, 0.5, 0.8, 0.07);
        ctx.fillStyle = HOT; ctx.fillRect(-0.4, 0.5, 0.8 * Math.max(0, e.hp / e.hpMax), 0.07);
      }
    }
    for (const id of laneOf.keys()) if (!seen.has(id)) laneOf.delete(id);
    // the ship's shots
    for (const p of f.pb) {
      at(ctx, p.x, p.y);
      if (p.k === 'missile') { ctx.beginPath(); ctx.arc(0, 0, 0.1, 0, TAU); paint(ctx, '#fff', 0.03); ctx.beginPath(); ctx.arc(0, -0.14, 0.06, 0, TAU); ctx.fillStyle = '#ffb347'; ctx.fill(); continue; }
      ctx.beginPath(); ctx.roundRect(-0.04, -0.16, 0.08, p.k === 'drone' ? 0.2 : 0.32, 0.04);
      ctx.fillStyle = p.k === 'reflect' ? '#ffffff' : p.k === 'drone' ? '#d9c8ff' : SHOT; ctx.fill();
    }
    const w = f.weapon;
    if (w.id === 'beam' && w.on && !f.lost) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.beginPath(); ctx.moveTo(X(shipX), Y(0.45)); ctx.lineTo(X(shipX), Y(w.by - 0.3));
      ctx.strokeStyle = w.blocked ? 'rgba(184, 241, 255, .5)' : '#ffe9a8'; ctx.lineWidth = (0.06 + 0.1 * w.ramp) * cell; ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.03 * cell; ctx.stroke();
    }
    // the enemy's shots: one colour, a white core
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = HOT; ctx.beginPath();
    for (const q of f.eb) { const x = X(q.lane), y = Y(q.y), r = 0.16 * cell; ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); }
    ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath();
    for (const q of f.eb) { const x = X(q.lane), y = Y(q.y), r = 0.075 * cell; ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); }
    ctx.fill();
    // the ship
    if (!f.lost) {
      const e = f.engine;
      for (const a of f.aux) if (a.id === 'drones') for (const [dx, dy] of a.lvl >= 2 ? [[-0.42, 0.28], [0.42, 0.28], [0, 0.72]] : [[-0.42, 0.28], [0.42, 0.28]]) { at(ctx, shipX + dx, dy, 0.85); poly(ctx, [0, 0.16, 0.12, -0.1, -0.12, -0.1]); paint(ctx, '#d9c8ff', 0.04); }   // (a third at level 2)
      at(ctx, shipX, 0, 0.85);
      if (e.id === 'ram' && e.act > 0) { ctx.beginPath(); ctx.arc(0, 0.2, 0.75, Math.PI * 0.1, Math.PI * 0.9); ctx.lineWidth = 0.14; ctx.strokeStyle = '#ffb347'; ctx.stroke(); ctx.lineWidth = 0.05; ctx.strokeStyle = '#fff'; ctx.stroke(); }
      const blink = f.inv > 0 && Math.sin(time * 50) > 0;
      drawShip(ctx, look, time, { flame: f.winning ? 2.2 : 1, ghost: blink || (e.id === 'dash' && e.act > 0) });
      const sh = f.shield;
      if (sh.cells > 0) {
        ctx.beginPath(); ctx.arc(0, 0.05, 0.6, 0, TAU);
        ctx.strokeStyle = SHIELD_COLOR[sh.id]; ctx.globalAlpha = 0.4 + 0.3 * (sh.cells / sh.max); ctx.lineWidth = 0.04 + 0.025 * sh.cells;
        if (sh.id === 'nova') ctx.setLineDash([0.2, 0.12]);
        ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      }
    }
    // sparks, rings, numbers
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life += dt;
      if (p.life >= p.max) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      ctx.globalAlpha = 1 - p.life / p.max; ctx.fillStyle = p.color;
      const r = p.r * cell;
      ctx.fillRect(X(p.x) - r, Y(p.y) - r, r * 2, r * 2);
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.life += dt;
      if (r.life >= r.max) { rings.splice(i, 1); continue; }
      const k = r.life / r.max;
      ctx.globalAlpha = 1 - k; ctx.strokeStyle = r.color; ctx.lineWidth = r.w * cell * (1 - k * 0.5);
      ctx.beginPath(); ctx.arc(X(r.x), Y(r.y), r.r * (0.3 + 0.7 * k) * cell, 0, TAU); ctx.stroke();
    }
    ctx.font = `800 ${Math.round(cell * 0.26)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = texts.length - 1; i >= 0; i--) {
      const t = texts[i];
      t.life += dt;
      if (t.life >= t.max) { texts.splice(i, 1); continue; }
      ctx.globalAlpha = 1 - (t.life / t.max) ** 2; ctx.fillStyle = t.color;
      ctx.fillText(t.s, X(t.x), Y(t.y + t.life * 0.5));
    }
    ctx.globalAlpha = 1;
    if (f.slow < 1) { ctx.fillStyle = 'rgba(150, 110, 255, .13)'; ctx.fillRect(0, 0, Wp, Hp); }   // the world slowed down
    if (flash > 0) {   // a hit on the hull: the edges of the screen glow for a moment
      flash = Math.max(0, flash - dt * 3);
      const g = ctx.createRadialGradient(Wp / 2, Hp / 2, Hp * 0.3, Wp / 2, Hp / 2, Hp * 0.75);
      g.addColorStop(0, 'rgba(255, 106, 85, 0)'); g.addColorStop(1, `rgba(255, 106, 85, ${0.45 * flash})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, Wp, Hp);
    }
  }
  return { layout, draw, onEvent, clear, laneAt, spot };
}
