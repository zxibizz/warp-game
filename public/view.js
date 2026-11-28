// Drawing a fight: space behind (three layers of faint stars), the lanes, what the enemy is about to do (a lane it
// will hit is red, with the damage under it; amber — a turn later), the enemies with their hulls in numbers, the
// ship, and what just happened (shots, sparks, numbers flying up). What is behind is dim and small; what can hurt is
// one bright coral. No shaking of the screen: on a phone it reads as lag.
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
const SHOT_COLOR = { blaster: SHOT, beam: '#ffe9a8', missiles: '#ffffff', drone: '#d9c8ff', ram: '#ffb347', reflect: '#ffffff' };

export function createView() {
  let cell = 1, ox = 0, bottom = 0, Hp = 0, Wp = 0, dpr = 1, back = null, stars = [], flash = 0, frozen = 0, now = 0, shipX = 2;
  const disp = new Map();   // what is on the field, by id: where it is drawn (it glides to where it is)
  const parts = [], rings = [], lines = [], texts = [];
  const X = (lane) => ox + (lane + 0.5) * cell, Y = (row) => bottom - (row + 0.5) * cell;
  const at = (ctx, lane, row, k = 1) => ctx.setTransform(cell * k, 0, 0, -cell * k, X(lane), Y(row));   // y up, a unit is a lane

  // The field: LANES lanes across the screen, ROWS rows up from the buttons at the bottom. Space behind is drawn once.
  function layout(c, win) {
    Wp = c.W; Hp = c.H; dpr = c.dpr;
    const top = (win.insets.t + 104) * dpr, low = (win.insets.b + 124) * dpr;
    cell = Math.min(Wp / LANES, (Hp - top - low) / ROWS);
    ox = (Wp - cell * LANES) / 2; bottom = Hp - low;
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
  // the lane under a point of the screen (CSS px), or -1 outside the field
  function laneAt(x, y) {
    const px = x * dpr, py = y * dpr;
    if (py > bottom + cell * 0.2 || py < bottom - cell * ROWS) return -1;
    const lane = Math.floor((px - ox) / cell);
    return lane >= 0 && lane < LANES ? lane : -1;
  }
  function clear() { disp.clear(); parts.length = rings.length = lines.length = texts.length = 0; flash = 0; frozen = 0; shipX = 2; }
  // the field stands still for a moment: the enemy's shots are shown before anything moves
  function freeze(sec) { frozen = now + sec; }
  function spark(lane, row, n, color, speed = 2, r = 0.05) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = speed * (0.3 + Math.random() * 0.7);
      parts.push({ x: lane, y: row, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 0.25 + Math.random() * 0.3, color, r: r * (0.6 + Math.random() * 0.8) });
    }
    if (parts.length > 200) parts.splice(0, parts.length - 200);
  }
  const ring = (lane, row, r, color, max = 0.35, w = 0.07) => { rings.push({ x: lane, y: row, r, color, life: 0, max, w }); if (rings.length > 30) rings.shift(); };
  const line = (x1, y1, x2, y2, color, w, max) => { lines.push({ x1, y1, x2, y2, color, w, life: 0, max }); if (lines.length > 40) lines.shift(); };
  const text = (lane, row, s, color) => { texts.push({ x: lane, y: row, s, color, life: 0, max: 0.8 }); if (texts.length > 30) texts.shift(); };
  function onEvent(e) {
    const t = e.type;
    if (t === 'shot') line(e.from, e.k === 'drone' ? 0.3 : 0.5, e.lane, e.row, SHOT_COLOR[e.k] || SHOT, e.k === 'beam' || e.k === 'ram' ? 0.14 : 0.08, 0.2);
    else if (t === 'ehit') { spark(e.lane, e.row, 4, '#ffffff', 2, 0.04); text(e.lane, e.row + 0.35, '−' + e.dmg, '#ffffff'); }
    else if (t === 'block') { spark(e.lane, e.row - 0.3, 4, '#b8f1ff', 2, 0.04); text(e.lane, e.row + 0.35, '×', '#b8f1ff'); }
    else if (t === 'kill') { spark(e.lane, e.row, 8 + Math.round(e.r * 8), e.k === 'rock' ? '#a8a4b5' : '#ffb38a', 2.5 + e.r * 2, 0.07); ring(e.lane, e.row, 0.5 + e.r * 0.6, '#ffffff', 0.3); }
    else if (t === 'boom') { ring(e.lane, e.row, 1.1, e.k === 'emine' ? HOT : '#ffe9a8', 0.4, 0.12); spark(e.lane, e.row, 8, '#ffd9a0', 3, 0.06); }
    else if (t === 'eshot') {
      if (e.fr < 0) line(e.lane, -0.9, e.lane, ROWS - 0.5, HOT, 0.5, 0.3);          // the dreadnought, from below
      else line(e.fl, e.fr - 0.3, e.lane, 0, HOT, e.self ? 0.3 : 0.12, 0.28);
      if (!e.hit) spark(e.lane, -0.2, 3, HOT, 1.5, 0.04);
    } else if (t === 'shield') { ring(e.lane, 0, 0.7, SHIELD_COLOR[e.k], 0.35, 0.09); spark(e.lane, 0, 8, SHIELD_COLOR[e.k], 2.5); }
    else if (t === 'hull') { spark(e.lane, 0, 16, HOT, 3.5, 0.07); ring(e.lane, 0, 0.9, HOT, 0.4, 0.12); flash = 1; }
    else if (t === 'nova') ring(e.lane, 0, ROWS, '#ffb347', 0.6, 0.2);
    else if (t === 'pd') { ring(e.lane, 0.6, 0.4, '#d9c8ff', 0.3, 0.06); text(e.lane, 0.9, '×', '#d9c8ff'); }
    else if (t === 'pick') { spark(e.lane, 0.3, 4, GOLD, 1.5, 0.05); text(e.lane, 0.6, '+' + e.v, GOLD); }
    else if (t === 'miss') spark(e.lane, -0.2, 3, '#8a7a3a', 1, 0.04);
    else if (t === 'pass') { if (!e.hit) spark(e.lane, -0.2, 4, '#a8a4b5', 1.5, 0.04); }
    else if (t === 'act') ring(e.lane, 0, 0.8, FLAME[e.k], 0.35, 0.08);
    else if (t === 'charged') ring(e.lane, 0, 0.6, '#6fc3ff', 0.3, 0.04);
    else if (t === 'open') ring(e.lane, e.row, 1.6, '#b8f1ff', 0.6, 0.12);
    else if (t === 'win') ring(e.lane, 0, 2, '#ffffff', 0.6);
    else if (t === 'lose') { spark(e.lane, 0, 40, '#ffb38a', 4.5, 0.09); ring(e.lane, 0, 2, HOT, 0.7, 0.16); }
  }
  // what is on the field glides to where the rules have put it; a new thing comes in from above
  function sync(f, dt) {
    const k = Math.min(1, dt * 12);
    const seen = new Set();
    const put = (id, lane, row) => {
      seen.add(id);
      let d = disp.get(id);
      if (!d) { d = { x: lane, y: row + 0.7, a: 0 }; disp.set(id, d); }
      d.x += (lane - d.x) * k; d.y += (row - d.y) * k; d.a = Math.min(1, d.a + dt * 6);
      return d;
    };
    for (const e of f.enemies) if (!e.dead && !e.gone) put(e.id, e.lane, e.row);
    for (const m of f.mines) put(m.id, m.lane, m.row);
    for (const p of f.drops) put(p.id, p.lane, Math.max(0, p.row));
    for (const id of disp.keys()) if (!seen.has(id)) disp.delete(id);
    shipX += (f.lane - shipX) * Math.min(1, dt * 16);
  }
  function label(ctx, lane, row, s, color, size = 0.26, bg = 'rgba(13, 22, 48, .82)') {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = `800 ${Math.round(cell * size)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const x = X(lane), y = Y(row), w = ctx.measureText(s).width + cell * 0.14, h = cell * size * 1.25;
    if (bg) { ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2); ctx.fill(); }
    ctx.fillStyle = color; ctx.fillText(s, x, y + cell * 0.01);
  }

  // look: what the ship is made of; f: the fight, or null — only space and the ship (no ship without a look);
  // o.turn: it is the player's turn (what the enemy will do and what the weapon would hit are shown)
  function draw(c, f, dt, { time = 0, look, idleY = 0.3, turn = false } = {}) {
    const ctx = c.ctx;
    now = time;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(back, 0, 0);
    for (let i = 0; i < 3; i++) {
      const off = (time * [6, 14, 30][i] * dpr) % Hp;
      ctx.drawImage(stars[i], 0, off); ctx.drawImage(stars[i], 0, off - Hp);
    }
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (!f) {
      if (!look) return;
      ctx.setTransform(cell * 1.5, 0, 0, -cell * 1.5, Wp / 2, Hp * (1 - idleY) + Math.sin(time * 1.3) * cell * 0.08);
      drawShip(ctx, look, time);
      return;
    }
    if (time >= frozen) sync(f, dt);
    // the lanes: faint lines between them, the ship's own a little lighter
    const top = bottom - cell * ROWS;
    ctx.fillStyle = 'rgba(255, 255, 255, .05)';
    ctx.fillRect(ox + Math.round(shipX) * cell, top, cell, cell * ROWS);
    ctx.fillStyle = 'rgba(255, 255, 255, .1)';
    for (let l = 0; l <= LANES; l++) ctx.fillRect(ox + l * cell - dpr / 2, top, dpr, cell * ROWS);
    // what will come down each lane after this turn: red — now, amber — a turn later (the numbers are drawn last)
    const sum = [], late = [], hard = [];
    if (turn) {
      for (const t of f.threats()) {
        if (t.delay > 0) late[t.lane] = (late[t.lane] || 0) + t.dmg;
        else { sum[t.lane] = (sum[t.lane] || 0) + t.dmg; if (t.pierce) hard[t.lane] = true; }
      }
      for (let l = 0; l < LANES; l++) {
        if (late[l] && !sum[l]) {
          ctx.fillStyle = 'rgba(255, 190, 80, .1)'; ctx.fillRect(ox + l * cell, top, cell, cell * ROWS);
          ctx.setLineDash([cell * 0.12, cell * 0.1]); ctx.strokeStyle = 'rgba(255, 190, 80, .7)'; ctx.lineWidth = 2 * dpr;
          ctx.strokeRect(ox + l * cell + dpr, top, cell - 2 * dpr, cell * ROWS); ctx.setLineDash([]);
        }
        if (!sum[l]) continue;
        const pulse = 0.2 + 0.06 * Math.sin(time * 5);
        ctx.fillStyle = `rgba(255, 106, 85, ${pulse})`; ctx.fillRect(ox + l * cell, top, cell, cell * ROWS);
        ctx.fillStyle = HOT; ctx.fillRect(ox + l * cell, bottom - cell * 0.07, cell, cell * 0.07);
      }
      // who aims where: a thin line from each one to its lane
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.strokeStyle = 'rgba(255, 106, 85, .35)'; ctx.lineWidth = 1.5 * dpr;
      for (const e of f.enemies) {
        const d = disp.get(e.id);
        if (!e.aim || !d) continue;
        for (const lane of e.aim.lanes) { ctx.beginPath(); ctx.moveTo(X(d.x), Y(d.y - 0.35)); ctx.lineTo(X(lane), Y(0.55)); ctx.stroke(); }
      }
    }
    // a chase: the dreadnought's bow under the ship
    if (f.type === 'chase') {
      at(ctx, 2, -1.25, 0.56);
      poly(ctx, [-4.5, -1.2, -3.4, 0.9, -1.2, 1.5, 1.2, 1.5, 3.4, 0.9, 4.5, -1.2]); paint(ctx, '#5a4a8a', 0.1);
      ctx.fillStyle = HOT; for (const x of [-2.4, 0, 2.4]) { ctx.beginPath(); ctx.arc(x, 0.7, 0.22 + 0.04 * Math.sin(time * 8 + x), 0, TAU); ctx.fill(); }
    }
    // scrap and the ship's mines
    for (const p of f.drops) {
      const d = disp.get(p.id);
      if (!d) continue;
      at(ctx, d.x, d.y);
      ctx.rotate(time * 3 + p.id);
      const r = 0.1 + 0.012 * p.v;
      poly(ctx, [r, 0, r / 2, r * 0.87, -r / 2, r * 0.87, -r, 0, -r / 2, -r * 0.87, r / 2, -r * 0.87]); paint(ctx, GOLD, 0.03);
    }
    for (const m of f.mines) {
      const d = disp.get(m.id);
      if (!d) continue;
      at(ctx, d.x, d.y);
      ctx.beginPath(); ctx.arc(0, 0, 0.13, 0, TAU); paint(ctx, '#5aa0e8', 0.03);
      ctx.beginPath(); ctx.arc(0, 0, 0.05, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill();
    }
    // the enemies, the big ones first (the smaller are drawn over them)
    const order = [...f.enemies].sort((a, b) => (ENEMIES[b.kind].big ? 1 : 0) - (ENEMIES[a.kind].big ? 1 : 0) || b.row - a.row);
    for (const e of order) {
      const d = disp.get(e.id);
      if (!d) continue;
      const E = ENEMIES[e.kind];
      at(ctx, d.x, d.y, SCALE[e.kind] || 0.9);
      ctx.globalAlpha = d.a;
      ctx.save();
      DRAW[e.kind](ctx, { ...e, t: time, ph: e.id * 1.7, spin: (hash(e.id) - 0.5) * 2, r: e.big ? 0.44 : 0.3, arm: !!e.aim }, time);
      ctx.restore();
      if (e.kind === 'rock' && e.guard) { ctx.beginPath(); ctx.arc(0, 0, 0.5, 0, TAU); ctx.lineWidth = 0.05; ctx.strokeStyle = '#b8f1ff'; ctx.setLineDash([0.16, 0.12]); ctx.stroke(); ctx.setLineDash([]); }
      ctx.globalAlpha = 1;
      if (E.speed) {   // flying down: an arrow under it
        at(ctx, d.x, d.y);
        poly(ctx, [-0.1, -0.36, 0.1, -0.36, 0, -0.48]); ctx.fillStyle = 'rgba(255, 255, 255, .55)'; ctx.fill();
      }
      label(ctx, d.x + 0.3, d.y - (E.big ? 0.05 : 0.3), String(Math.ceil(e.hp)), e.guard || e.armor ? '#b8f1ff' : '#fff', 0.2);
    }
    // what the weapon would hit now
    const aim = turn ? f.aim() : null;
    if (aim) {
      const d = disp.get(aim.e.id);
      if (d) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.setLineDash([cell * 0.06, cell * 0.1]); ctx.strokeStyle = aim.blocked ? 'rgba(184, 241, 255, .6)' : 'rgba(143, 220, 255, .75)'; ctx.lineWidth = 1.5 * dpr;
        ctx.beginPath(); ctx.moveTo(X(shipX), Y(0.5)); ctx.lineTo(X(d.x), Y(d.y - 0.35)); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(X(d.x), Y(d.y), cell * 0.46, 0, TAU); ctx.stroke();
      }
    }
    // the ship
    if (!f.lost) {
      at(ctx, shipX, 0, 0.85);
      drawShip(ctx, look, time, { flame: f.won ? 2.2 : 1, ghost: f.engine.on });
      for (const a of f.aux) if (a.id === 'drones') for (const s of [-1, 1]) { at(ctx, shipX + s * 0.42, 0.28, 0.85); poly(ctx, [0, 0.16, 0.12, -0.1, -0.12, -0.1]); paint(ctx, '#d9c8ff', 0.04); }
      const sh = f.shield;
      if (sh.cells > 0) {
        at(ctx, shipX, 0, 0.85);
        ctx.beginPath(); ctx.arc(0, 0.05, 0.6, 0, TAU);
        ctx.strokeStyle = SHIELD_COLOR[sh.id]; ctx.globalAlpha = 0.4 + 0.3 * (sh.cells / sh.max); ctx.lineWidth = 0.04 + 0.025 * sh.cells;
        if (sh.id === 'nova') ctx.setLineDash([0.2, 0.12]);
        ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      }
    }
    for (let l = 0; l < LANES; l++) {
      if (sum[l]) label(ctx, l, -0.4, (hard[l] ? '⚡' : '') + '−' + sum[l], '#fff', 0.24, HOT);
      else if (late[l]) label(ctx, l, -0.4, '…' + late[l], '#ffcf8a', 0.22);
    }
    // shots, sparks, rings, numbers
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = lines.length - 1; i >= 0; i--) {
      const l = lines[i];
      l.life += dt;
      if (l.life >= l.max) { lines.splice(i, 1); continue; }
      ctx.globalAlpha = 1 - l.life / l.max; ctx.strokeStyle = l.color; ctx.lineWidth = l.w * cell;
      ctx.beginPath(); ctx.moveTo(X(l.x1), Y(l.y1)); ctx.lineTo(X(l.x2), Y(l.y2)); ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = l.w * cell * 0.35; ctx.stroke();
    }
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
    ctx.globalAlpha = 1;
    for (let i = texts.length - 1; i >= 0; i--) {
      const t = texts[i];
      t.life += dt;
      if (t.life >= t.max) { texts.splice(i, 1); continue; }
      ctx.globalAlpha = 1 - (t.life / t.max) ** 2;
      label(ctx, t.x, t.y + t.life * 0.5, t.s, t.color, 0.26, null);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    if (flash > 0) {   // a hit on the hull: the edges of the screen glow for a moment
      flash = Math.max(0, flash - dt * 3);
      const g = ctx.createRadialGradient(Wp / 2, Hp / 2, Hp * 0.3, Wp / 2, Hp / 2, Hp * 0.75);
      g.addColorStop(0, 'rgba(255, 106, 85, 0)'); g.addColorStop(1, `rgba(255, 106, 85, ${0.45 * flash})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, Wp, Hp);
    }
  }
  // where a place of the field is on the screen, CSS px (for the checks)
  const spot = (lane, row) => [X(lane) / dpr, Y(row) / dpr];
  return { layout, draw, onEvent, clear, laneAt, freeze, spot };
}
