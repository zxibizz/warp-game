// Drawing a fight: space behind (faint stars), the field with its rocks, the enemies, their few slow shots, the
// ship. While the player aims, the field turns a little blue (time is slowed) and the aim line shows where the dash
// goes: its bounces as rings, the enemies it would ram marked. Calm on purpose: no shaking, no flashes over the whole
// screen except a soft glow at the edges for a hit on the own hull. The shapes are the ones of the mockups.
import { FIELD, STEP } from './base.js';
import { SHIP_R } from './core.js';
import { dronesOf } from './core.js';
import { beamEnd, FOES } from './enemies.js';
import { TUNE, L } from './modules.js';

const TAU = Math.PI * 2;
const INK = '#0d1630', HOT = '#ff6a55', GOLD = '#ffcf4a', ION = '#7fd7ff', LIT = '#a6f06e';
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const LOOK = {
  midge: ['#ff9ac8', '#c2508a'], shooter: ['#ffb27a', '#d06a2a'], gunship: ['#b99cff', '#7454d8'], shieldbearer: ['#b8bccb', '#6b7088'],
  beamer: ['#ffe08a', '#c9a020'], miner: ['#9fe8b8', '#3aa868'], carrier: ['#d79bff', '#8a3fd0'], flagship: ['#d79bff', '#8a3fd0'],
};

export function createView() {
  let Wp = 0, Hp = 0, dpr = 1, u = 1, ox = 0, oy = 0, back = null, frame = null;
  const parts = [], rings = [], texts = [], arcs = [];
  let flash = 0, endFx = null;

  // the field between the bar at the top (top: CSS px) and the strip at the bottom (strip: its top, CSS px from the
  // top of the window), as large as fits
  function layout(c, win, stripTop) {
    Wp = c.W; Hp = c.H; dpr = c.dpr;
    const top = (win.insets.t + 54) * dpr, bottom = (stripTop - 6) * dpr, h = Math.max(100, bottom - top);
    const side = Math.max(win.insets.l, win.insets.r) * dpr;
    u = Math.min((Wp - 2 * side - 12 * dpr) / FIELD.W, h / FIELD.H);
    ox = Math.round((Wp - FIELD.W * u) / 2); oy = Math.round(top + (h - FIELD.H * u) / 2);
    back = document.createElement('canvas'); back.width = Wp; back.height = Hp;
    const b = back.getContext('2d'), g = b.createLinearGradient(0, 0, 0, Hp);
    g.addColorStop(0, '#070a1c'); g.addColorStop(1, '#121833');
    b.fillStyle = g; b.fillRect(0, 0, Wp, Hp);
    for (const [cx, cy, r, col] of [[0.78, 0.28, 0.7, 'rgba(120, 80, 200, .2)'], [0.15, 0.62, 0.8, 'rgba(60, 140, 220, .15)']]) {
      const rg = b.createRadialGradient(Wp * cx, Hp * cy, 0, Wp * cx, Hp * cy, Hp * r * 0.6);
      rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)');
      b.fillStyle = rg; b.fillRect(0, 0, Wp, Hp);
    }
    for (let i = 0; i < 170; i++) {
      b.globalAlpha = 0.25 + 0.5 * hash(i * 3.1);
      b.fillStyle = hash(i * 7.7) < 0.3 ? '#bcd0ff' : '#ffffff';
      const r = Math.max(1, (hash(i * 1.3) < 0.85 ? 1 : 1.8) * dpr);
      b.fillRect(hash(i * 12.9) * Wp, hash(i * 78.2) * Hp, r, r);
    }
    b.globalAlpha = 1;
    // the edge of the field: a faint frame (the ship bounces off it)
    frame = [ox, oy, FIELD.W * u, FIELD.H * u];
  }
  const X = (x) => ox + x * u, Y = (y) => oy + y * u;
  // a point of the field on the screen, CSS px (for the checks)
  const spot = (x, y) => [X(x) / dpr, Y(y) / dpr];
  function clear() { parts.length = rings.length = texts.length = arcs.length = 0; flash = 0; endFx = null; }
  function spark(x, y, n, color, speed = 2, r = 0.05) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = speed * (0.3 + Math.random() * 0.7);
      parts.push({ x: X(x), y: Y(y), vx: Math.cos(a) * v * u, vy: Math.sin(a) * v * u, life: 0, max: 0.3 + Math.random() * 0.35, color, r: r * u * (0.6 + Math.random() * 0.8) });
    }
    if (parts.length > 260) parts.splice(0, parts.length - 260);
  }
  const ring = (x, y, r, color, max = 0.4, w = 0.07) => { rings.push({ x: X(x), y: Y(y), r: r * u, color, life: 0, max, w: w * u }); if (rings.length > 40) rings.shift(); };
  const text = (x, y, s, color) => { texts.push({ x: X(x), y: Y(y), s, color, life: 0, max: 0.9 }); if (texts.length > 20) texts.shift(); };
  function onEvent(e) {
    const t = e.type;
    if (t === 'hit') { spark(e.x, e.y, 6 + 3 * e.d, '#ffb38a', 3, 0.06); text(e.x, e.y - 0.6, '−' + e.d, e.src === 'ram' ? '#fff' : GOLD); }
    else if (t === 'kill') { spark(e.x, e.y, 18 + e.r * 20, '#ffb38a', 4, 0.08); ring(e.x, e.y, e.r * 2.2, '#fff', 0.45, 0.1); }
    else if (t === 'bounce') { ring(e.x, e.y, 0.5, '#bfe6ff', 0.35, 0.06); spark(e.x, e.y, 5, '#bfe6ff', 2, 0.04); }
    else if (t === 'block') { ring(e.x, e.y, 0.6, '#6fe3c8', 0.4, 0.08); spark(e.x, e.y, 6, '#d8fbff', 2, 0.04); }
    else if (t === 'boom') { ring(e.x, e.y, e.r, 'rgba(255, 190, 120, .9)', 0.35, 0.12); spark(e.x, e.y, 14, '#ffd08a', 4, 0.07); }
    else if (t === 'hurt') { flash = Math.min(1, flash + 0.6); spark(e.x, e.y, 10, HOT, 3, 0.07); }
    else if (t === 'absorb') { ring(e.x, e.y, 0.9, '#6fe3c8', 0.4, 0.08); }
    else if (t === 'arc') arcs.push({ pts: e.pts, life: 0 });
    else if (t === 'ore') { spark(e.x, e.y, 8, GOLD, 2, 0.06); text(e.x, e.y - 0.8, '+2', GOLD); }
    else if (t === 'reflect' || t === 'fizz') spark(e.x, e.y, 4, '#fff', 1.5, 0.04);
    else if (t === 'well') ring(e.x, e.y, 2, 'rgba(200, 170, 255, .7)', 0.5, 0.06);
    else if (t === 'win') endFx = { k: 'win', t: 0 };
    else if (t === 'lose') endFx = { k: 'lose', t: 0 };
  }

  // ---------- shapes (in field units, at the origin) ----------
  function outline(ctx, w = 0.07) { ctx.lineWidth = w * u; ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.stroke(); }
  function poly(ctx, pts) { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * u, y * u) : ctx.moveTo(x * u, y * u))); ctx.closePath(); }
  function at(ctx, x, y, a, f) { ctx.save(); ctx.translate(X(x), Y(y)); if (a) ctx.rotate(a); f(); ctx.restore(); }
  function drawShip(ctx, s, x, y, ax, ay, time) {
    const a = Math.atan2(ax, -ay);
    at(ctx, x, y, a, () => {
      const boost = s.dash ? 2 : 1;
      const fl = ctx.createRadialGradient(0, 0.55 * u, 0, 0, 0.55 * u, 0.45 * u * boost);
      fl.addColorStop(0, 'rgba(160, 220, 255, .95)'); fl.addColorStop(1, 'rgba(80, 160, 255, 0)');
      ctx.fillStyle = fl; ctx.beginPath(); ctx.ellipse(0, 0.6 * u, 0.22 * u, (0.35 + 0.05 * Math.sin(time * 30)) * u * boost, 0, 0, TAU); ctx.fill();
      if (s.dash || s.inv > 0) {
        const k = s.dash ? 0.85 : 0.35 + 0.3 * Math.sin(time * 20);
        ctx.beginPath(); ctx.arc(0, 0, 0.6 * u, 0, TAU); ctx.strokeStyle = `rgba(160, 230, 255, ${k})`; ctx.lineWidth = 0.07 * u; ctx.stroke();
        ctx.fillStyle = `rgba(160, 230, 255, ${k * 0.14})`; ctx.fill();
      }
      const S = 0.5 / 22;
      poly(ctx, [[0, -22 * S], [9 * S, -6 * S], [18 * S, 12 * S], [7 * S, 10 * S], [0, 16 * S], [-7 * S, 10 * S], [-18 * S, 12 * S], [-9 * S, -6 * S]]);
      ctx.fillStyle = '#e9f0ff'; ctx.fill(); outline(ctx, 0.065);
      poly(ctx, [[0, -12 * S], [5 * S, 2 * S], [0, 6 * S], [-5 * S, 2 * S]]); ctx.fillStyle = '#3d8be0'; ctx.fill(); outline(ctx, 0.04);
      poly(ctx, [[-6 * S, -16 * S], [0, -27 * S], [6 * S, -16 * S]]); ctx.fillStyle = GOLD; ctx.fill(); outline(ctx, 0.045);
    });
    for (let i = 0; i < s.layers; i++) { ctx.beginPath(); ctx.arc(X(x), Y(y), (0.78 + 0.1 * i) * u, 0, TAU); ctx.lineWidth = 0.05 * u; ctx.strokeStyle = 'rgba(111, 227, 200, .55)'; ctx.stroke(); }
  }
  function drawFoe(ctx, e, time) {
    const [col, trim] = LOOK[e.kind], R = e.r;
    if (e.warm > 0) ctx.globalAlpha = Math.max(0.2, 1 - e.warm / 0.8);
    at(ctx, e.x, e.y, 0, () => {
      const k = e.elite ? 1.25 : 1, s = (v) => v * k;
      if (e.elite) { ctx.beginPath(); ctx.arc(0, 0, R * 1.35 * u, 0, TAU); ctx.fillStyle = 'rgba(255, 207, 74, .16)'; ctx.fill(); ctx.strokeStyle = 'rgba(255, 207, 74, .8)'; ctx.lineWidth = 0.05 * u; ctx.stroke(); }
      if (e.kind === 'midge') {
        const a = Math.atan2(e.fy, e.fx) - Math.PI / 2;
        ctx.rotate(a);
        poly(ctx, [[0, s(0.36)], [s(0.28), s(-0.22)], [0, s(-0.08)], [s(-0.28), s(-0.22)]]); ctx.fillStyle = col; ctx.fill(); outline(ctx, 0.06);
      } else if (e.kind === 'shooter') {
        poly(ctx, [[s(-0.36), s(-0.22)], [s(0.36), s(-0.22)], [s(0.2), s(0.3)], [s(-0.2), s(0.3)]]); ctx.fillStyle = col; ctx.fill(); outline(ctx);
        ctx.beginPath(); ctx.arc(0, s(0.16) * u, s(0.1) * u, 0, TAU); ctx.fillStyle = HOT; ctx.fill();
      } else if (e.kind === 'gunship') {
        poly(ctx, [[s(-0.45), s(-0.22)], [s(0.45), s(-0.22)], [s(0.54), s(0.09)], [s(0.18), s(0.31)], [0, s(0.45)], [s(-0.18), s(0.31)], [s(-0.54), s(0.09)]]); ctx.fillStyle = col; ctx.fill(); outline(ctx);
        ctx.beginPath(); ctx.roundRect(s(-0.09) * u, s(0.22) * u, s(0.18) * u, s(0.3) * u, 0.05 * u); ctx.fillStyle = trim; ctx.fill(); outline(ctx, 0.04);
      } else if (e.kind === 'shieldbearer') {
        ctx.beginPath(); ctx.roundRect(s(-0.45) * u, s(-0.4) * u, s(0.9) * u, s(0.7) * u, 0.18 * u); ctx.fillStyle = col; ctx.fill(); outline(ctx);
        ctx.beginPath(); ctx.arc(0, 0, s(0.12) * u, 0, TAU); ctx.fillStyle = trim; ctx.fill();
        // the shield: an arc on its front, turned with it
        const a = Math.atan2(e.fy, e.fx), half = Math.acos(FOES.shieldbearer.front);
        ctx.beginPath(); ctx.arc(0, 0, (R + 0.18) * u, a - half, a + half); ctx.strokeStyle = INK; ctx.lineWidth = 0.2 * u; ctx.lineCap = 'round'; ctx.stroke();
        ctx.strokeStyle = '#6fe3c8'; ctx.lineWidth = 0.11 * u; ctx.stroke(); ctx.lineCap = 'butt';
      } else if (e.kind === 'beamer') {
        poly(ctx, [[s(-0.36), s(-0.27)], [s(0.36), s(-0.27)], [s(0.27), s(0.18)], [0, s(0.36)], [s(-0.27), s(0.18)]]); ctx.fillStyle = col; ctx.fill(); outline(ctx);
        ctx.beginPath(); ctx.arc(0, s(0.15) * u, s(0.11) * u, 0, TAU); ctx.fillStyle = e.lock > 0 || e.burn > 0 ? '#fff' : HOT; ctx.fill(); outline(ctx, 0.04);
      } else if (e.kind === 'miner') {
        ctx.beginPath(); ctx.ellipse(0, 0, s(0.45) * u, s(0.3) * u, 0, 0, TAU); ctx.fillStyle = col; ctx.fill(); outline(ctx);
        for (const dx of [-0.2, 0.2]) { ctx.beginPath(); ctx.arc(s(dx) * u, s(0.05) * u, s(0.08) * u, 0, TAU); ctx.fillStyle = trim; ctx.fill(); }
      } else if (e.kind === 'carrier') {
        ctx.beginPath(); ctx.roundRect(-R * u, -R * 0.45 * u, 2 * R * u, R * 0.9 * u, 0.3 * u); ctx.fillStyle = col; ctx.fill(); outline(ctx, 0.08);
        for (const dx of [-0.5, 0, 0.5]) { ctx.beginPath(); ctx.roundRect((dx * R - 0.15) * u, R * 0.2 * u, 0.3 * u, 0.25 * u, 0.06 * u); ctx.fillStyle = trim; ctx.fill(); outline(ctx, 0.04); }
      } else if (e.kind === 'flagship') {
        ctx.beginPath(); ctx.arc(0, 0, R * 0.78 * u, 0, TAU); ctx.fillStyle = col; ctx.fill(); outline(ctx, 0.09);
        ctx.beginPath(); ctx.arc(0, 0, R * 0.32 * u, 0, TAU); ctx.fillStyle = trim; ctx.fill(); outline(ctx, 0.05);
        const a = Math.atan2(e.fy, e.fx), half = Math.acos(FOES.flagship.gap);
        ctx.beginPath(); ctx.arc(0, 0, (R + 0.05) * u, a + half, a + TAU - half); ctx.strokeStyle = INK; ctx.lineWidth = 0.26 * u; ctx.stroke();
        ctx.strokeStyle = '#6fe3c8'; ctx.lineWidth = 0.15 * u; ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, (R + 0.05) * u, a - half, a + half); ctx.strokeStyle = `rgba(255, 207, 74, ${0.5 + 0.3 * Math.sin(time * 6)})`; ctx.lineWidth = 0.08 * u; ctx.setLineDash([0.1 * u, 0.12 * u]); ctx.stroke(); ctx.setLineDash([]);
      }
    });
    ctx.globalAlpha = 1;
    // the ring before a shot
    if (e.tell > 0) {
      const K = FOES[e.kind], k = 1 - e.tell / K.tell;
      ctx.beginPath(); ctx.arc(X(e.x), Y(e.y), (R + 0.25) * u, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.strokeStyle = HOT; ctx.lineWidth = 0.08 * u; ctx.stroke();
    }
    // hp: small pips under it (only for more than one)
    if (e.hpMax > 1 && e.hp < e.hpMax) {
      const n = Math.min(e.hpMax, 14), w = Math.min(0.18, (2 * R + 0.4) / n) * u, x0 = X(e.x) - (n * w) / 2, y = Y(e.y + R + 0.18), k = Math.ceil((e.hp / e.hpMax) * n);
      for (let i = 0; i < n; i++) { ctx.fillStyle = i < k ? '#ff8f7a' : 'rgba(255, 255, 255, .18)'; ctx.fillRect(x0 + i * w + 1, y, w - 2, 0.1 * u); }
    }
  }
  function drawRock(ctx, r, i) {
    at(ctx, r.x, r.y, i * 0.7, () => {
      ctx.beginPath();
      for (let k = 0; k < 11; k++) { const a = (k / 11) * TAU, rr = r.r * (0.9 + 0.14 * hash(i * 13 + k)) * u; ctx[k ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr); }
      ctx.closePath(); ctx.fillStyle = '#6d6478'; ctx.fill(); outline(ctx);
      ctx.fillStyle = '#58506a';
      ctx.beginPath(); ctx.arc(-r.r * 0.3 * u, -r.r * 0.2 * u, r.r * 0.22 * u, 0, TAU); ctx.fill();
      if (r.ore > 0) for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc((hash(i + k) - 0.5) * r.r * u, (hash(i * 3 + k) - 0.5) * r.r * u, 0.07 * u, 0, TAU); ctx.fillStyle = GOLD; ctx.fill(); }
    });
  }
  function drawMine(ctx, m, time) {
    at(ctx, m.x, m.y, 0, () => {
      if (m.mine) { ctx.beginPath(); ctx.arc(0, 0, 0.2 * u, 0, TAU); ctx.fillStyle = '#cfe3ff'; ctx.fill(); outline(ctx, 0.05); ctx.beginPath(); ctx.arc(0, 0, 0.08 * u, 0, TAU); ctx.fillStyle = '#3d8be0'; ctx.fill(); return; }
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 0.22 * u, Math.sin(a) * 0.22 * u); ctx.lineTo(Math.cos(a) * 0.36 * u, Math.sin(a) * 0.36 * u); ctx.strokeStyle = INK; ctx.lineWidth = 0.08 * u; ctx.stroke(); }
      ctx.beginPath(); ctx.arc(0, 0, 0.24 * u, 0, TAU); ctx.fillStyle = '#8f8a9e'; ctx.fill(); outline(ctx, 0.06);
      ctx.beginPath(); ctx.arc(0, 0, 0.09 * u, 0, TAU); ctx.fillStyle = m.arm > 0 ? '#5b6178' : 0.5 + 0.5 * Math.sin(time * 6) > 0.5 ? HOT : '#a33'; ctx.fill();
    });
  }
  function line(ctx, x0, y0, x1, y1) { ctx.beginPath(); ctx.moveTo(X(x0), Y(y0)); ctx.lineTo(X(x1), Y(y1)); ctx.stroke(); }
  // the aim line: dots along the way, rings at the bounces, an arrow at the end, the enemies it rams marked
  function drawAim(ctx, f, aim) {
    const pts = aim.pts;
    ctx.save(); ctx.lineCap = 'round'; ctx.setLineDash([0.04 * u, 0.24 * u]); ctx.lineWidth = 0.13 * u; ctx.strokeStyle = 'rgba(255, 255, 255, .95)';
    ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1])))); ctx.stroke(); ctx.restore();
    for (const p of pts) {
      if (p[2] === 'wall' || p[2] === 'rock' || p[2] === 'bounce') { ctx.beginPath(); ctx.arc(X(p[0]), Y(p[1]), 0.18 * u, 0, TAU); ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.06 * u; ctx.stroke(); }
      if (p[2] === 'block') { ctx.beginPath(); ctx.arc(X(p[0]), Y(p[1]), 0.18 * u, 0, TAU); ctx.strokeStyle = '#6fe3c8'; ctx.lineWidth = 0.06 * u; ctx.stroke(); }
    }
    const [ax, ay] = pts[pts.length - 1], [bx, by] = pts[pts.length - 2] ?? pts[0];
    const a = Math.atan2(ay - by, ax - bx);
    if (pts.length >= 2 && (ax - bx) ** 2 + (ay - by) ** 2 > 1e-6) at(ctx, ax, ay, a, () => { poly(ctx, [[0.16, 0], [-0.2, -0.17], [-0.2, 0.17]]); ctx.fillStyle = '#fff'; ctx.fill(); });
    for (const id of aim.hits) {
      const e = f.foes.find((q) => q.id === id);
      if (!e) continue;
      ctx.beginPath(); ctx.arc(X(e.x), Y(e.y), (e.r + 0.14) * u, 0, TAU); ctx.strokeStyle = GOLD; ctx.lineWidth = 0.06 * u; ctx.setLineDash([0.12 * u, 0.1 * u]); ctx.stroke(); ctx.setLineDash([]);
    }
  }

  // lead: seconds not yet stepped (the view moves the fast things on by their speed so a slowed fight stays smooth)
  function draw(c, f, dt, { time = 0, aim = null, slow = false, lead = 0, drag = null } = {}) {
    const ctx = c.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (back) ctx.drawImage(back, 0, 0); else { ctx.fillStyle = '#0b1022'; ctx.fillRect(0, 0, Wp, Hp); }
    if (!f) return;
    const [fx0, fy0, fw, fh] = frame;
    ctx.strokeStyle = 'rgba(160, 190, 255, .18)'; ctx.lineWidth = Math.max(1, dpr); ctx.strokeRect(fx0, fy0, fw, fh);
    // the wells, the trail, the rocks, the mines
    for (const w of f.wells) {
      const R = TUNE.well.r * u, g = ctx.createRadialGradient(X(w.x), Y(w.y), 2, X(w.x), Y(w.y), R);
      g.addColorStop(0, 'rgba(10, 4, 30, .95)'); g.addColorStop(0.35, 'rgba(120, 70, 220, .4)'); g.addColorStop(1, 'rgba(120, 70, 220, 0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(X(w.x), Y(w.y), R, 0, TAU); ctx.fill();
      ctx.save(); ctx.translate(X(w.x), Y(w.y)); ctx.rotate(time * 2);
      for (let i = 0; i < 4; i++) { ctx.rotate(TAU / 4); ctx.beginPath(); for (let t = 0; t < 1; t += 0.06) { const rr = R * (1 - t) * 0.85, a = t * 4; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } ctx.strokeStyle = 'rgba(200, 170, 255, .5)'; ctx.lineWidth = 0.05 * u; ctx.stroke(); }
      ctx.restore();
    }
    if (f.trail.length > 1) {
      ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(255, 150, 80, .45)'; ctx.lineWidth = 0.4 * u;
      ctx.beginPath(); f.trail.forEach((p, i) => (i ? ctx.lineTo(X(p.x), Y(p.y)) : ctx.moveTo(X(p.x), Y(p.y)))); ctx.stroke(); ctx.restore();
    }
    f.rocks.forEach((r, i) => drawRock(ctx, r, i));
    for (const m of f.mines) drawMine(ctx, m, time);
    // beams: a dashed line while locked, a burning one while it fires
    for (const e of f.foes) {
      if (!(e.lock > 0) && !(e.burn > 0)) continue;
      const [x1, y1] = beamEnd(e);
      ctx.save(); ctx.lineCap = 'round';
      if (e.burn > 0) {
        for (const [w, col] of [[0.6, 'rgba(255,106,85,.22)'], [0.3, 'rgba(255,106,85,.65)'], [0.1, '#fff2ea']]) { ctx.strokeStyle = col; ctx.lineWidth = w * u; line(ctx, e.x, e.y, x1, y1); }
      } else {
        const k = 1 - e.lock / FOES.beamer.lock;
        ctx.setLineDash([0.35 * u, 0.25 * u]); ctx.strokeStyle = `rgba(255, 106, 85, ${0.35 + 0.5 * k})`; ctx.lineWidth = (0.05 + 0.05 * k) * u; line(ctx, e.x, e.y, x1, y1);
      }
      ctx.restore();
    }
    for (const e of f.foes) drawFoe(ctx, e, time);
    // shots: the enemy's coral and round, the ship's pale
    for (const q of f.shots) {
      const x = q.x + q.vx * lead, y = q.y + q.vy * lead;
      if (q.mine) { ctx.beginPath(); ctx.arc(X(x), Y(y), 0.1 * u, 0, TAU); ctx.fillStyle = '#cfe3ff'; ctx.fill(); continue; }
      ctx.beginPath(); ctx.arc(X(x), Y(y), q.r * u * 1.15, 0, TAU); ctx.fillStyle = HOT; ctx.fill(); outline(ctx, 0.04);
      ctx.beginPath(); ctx.arc(X(x), Y(y), q.r * u * 0.45, 0, TAU); ctx.fillStyle = '#ffe2d8'; ctx.fill();
    }
    // the ship and its drones
    const s = f.ship;
    let sx = s.x, sy = s.y, ax = 0, ay = -1;
    if (s.dash) {   // (moved on no further than the dash goes, nor past an edge)
      const d = s.dash, r = SHIP_R;
      let k = Math.min(lead * d.speed, d.left);
      if (d.dx > 0) k = Math.min(k, (FIELD.W - r - s.x) / d.dx); else if (d.dx < 0) k = Math.min(k, (r - s.x) / d.dx);
      if (d.dy > 0) k = Math.min(k, (FIELD.H - r - s.y) / d.dy); else if (d.dy < 0) k = Math.min(k, (r - s.y) / d.dy);
      k = Math.max(0, k);
      sx += d.dx * k; sy += d.dy * k; ax = d.dx; ay = d.dy;
    }
    else { sx += s.vx * lead; sy += s.vy * lead; if (s.vx * s.vx + s.vy * s.vy > 0.05) { const l = Math.sqrt(s.vx * s.vx + s.vy * s.vy); ax = s.vx / l; ay = s.vy / l; } }
    if (aim) { const p = aim.pts[1] ?? aim.pts[0]; const dx = p[0] - s.x, dy = p[1] - s.y, l = Math.sqrt(dx * dx + dy * dy); if (l > 1e-6) { ax = dx / l; ay = dy / l; } }
    else if (!s.dash && lastDir) { [ax, ay] = s.vx * s.vx + s.vy * s.vy > 0.05 ? [ax, ay] : lastDir; }
    lastDir = [ax, ay];
    for (const [x, y] of dronesOf(f)) { ctx.beginPath(); ctx.arc(X(x), Y(y), 0.18 * u, 0, TAU); ctx.fillStyle = LIT; ctx.fill(); outline(ctx, 0.05); ctx.beginPath(); ctx.arc(X(x), Y(y), 0.06 * u, 0, TAU); ctx.fillStyle = INK; ctx.fill(); }
    if (f.ship.hull > 0 || !endFx) drawShip(ctx, s, sx, sy, ax, ay, time);
    // arcs of lightning
    for (const a of arcs) {
      a.life += dt;
      ctx.save(); ctx.lineJoin = 'round'; ctx.globalAlpha = Math.max(0, 1 - a.life / 0.35);
      for (const [w, col] of [[0.25, 'rgba(127,215,255,.3)'], [0.1, ION], [0.04, '#fff']]) {
        ctx.strokeStyle = col; ctx.lineWidth = w * u; ctx.beginPath();
        for (let i = 0; i < a.pts.length - 1; i++) {
          const [x0, y0] = a.pts[i], [x1, y1] = a.pts[i + 1];
          if (!i) ctx.moveTo(X(x0), Y(y0));
          for (let k = 1; k <= 4; k++) { const t = k / 5, j = (hash(i * 7 + k + Math.floor(a.life * 30)) - 0.5) * 0.5; ctx.lineTo(X(x0 + (x1 - x0) * t - (y1 - y0) * j * 0.2), Y(y0 + (y1 - y0) * t + (x1 - x0) * j * 0.2)); }
          ctx.lineTo(X(x1), Y(y1));
        }
        ctx.stroke();
      }
      ctx.restore();
    }
    for (let i = arcs.length - 1; i >= 0; i--) if (arcs[i].life > 0.35) arcs.splice(i, 1);
    // time slowed: the field turns blue; the aim line on top
    if (slow) {
      ctx.fillStyle = 'rgba(40, 90, 200, .14)'; ctx.fillRect(fx0, fy0, fw, fh);
    }
    if (aim) drawAim(ctx, f, aim);
    // the finger's pull in the strip: where it touched and where it is (CSS px → device px)
    if (drag) {
      const [x0, y0, x1, y1] = drag.map((v) => v * dpr);
      ctx.beginPath(); ctx.arc(x0, y0, 12 * dpr, 0, TAU); ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 2.5 * dpr; ctx.stroke();
      ctx.save(); ctx.setLineDash([4 * dpr, 5 * dpr]); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.restore();
      ctx.beginPath(); ctx.arc(x1, y1, 7 * dpr, 0, TAU); ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fill();
    }
    // particles, rings, numbers
    for (const p of parts) { p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy *= 0.94; }
    for (let i = parts.length - 1; i >= 0; i--) if (parts[i].life >= parts[i].max) parts.splice(i, 1);
    for (const p of parts) { ctx.globalAlpha = 1 - p.life / p.max; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill(); }
    for (const r of rings) { r.life += dt; const k = r.life / r.max; ctx.globalAlpha = Math.max(0, 1 - k); ctx.beginPath(); ctx.arc(r.x, r.y, r.r * (0.5 + 0.6 * k), 0, TAU); ctx.strokeStyle = r.color; ctx.lineWidth = r.w; ctx.stroke(); }
    for (let i = rings.length - 1; i >= 0; i--) if (rings[i].life >= rings[i].max) rings.splice(i, 1);
    ctx.font = `900 ${Math.round(0.42 * u)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const t of texts) { t.life += dt; const k = t.life / t.max; ctx.globalAlpha = Math.max(0, 1 - k * k); ctx.lineWidth = 0.1 * u; ctx.strokeStyle = INK; ctx.strokeText(t.s, t.x, t.y - k * 0.6 * u); ctx.fillStyle = t.color; ctx.fillText(t.s, t.x, t.y - k * 0.6 * u); }
    for (let i = texts.length - 1; i >= 0; i--) if (texts[i].life >= texts[i].max) texts.splice(i, 1);
    ctx.globalAlpha = 1;
    // a hit on the own hull: a soft glow at the edges, no shaking
    if (flash > 0) {
      const g = ctx.createRadialGradient(Wp / 2, Hp / 2, Math.min(Wp, Hp) * 0.35, Wp / 2, Hp / 2, Math.max(Wp, Hp) * 0.75);
      g.addColorStop(0, 'rgba(255, 80, 60, 0)'); g.addColorStop(1, `rgba(255, 80, 60, ${0.35 * flash})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, Wp, Hp);
      flash = Math.max(0, flash - dt * 2.2);
    }
    if (endFx) endFx.t += dt;
  }
  let lastDir = null;
  // idle: the space alone (the screens between the fights)
  function idle(c) { const ctx = c.ctx; ctx.setTransform(1, 0, 0, 1, 0, 0); if (back) ctx.drawImage(back, 0, 0); }
  return { layout, draw, idle, onEvent, clear, spot, get u() { return u; } };
}
export { STEP, SHIP_R, L };
