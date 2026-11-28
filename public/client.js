// The page: screens and input. The rules of a fight are in core.js, of a run in run.js, the drawing in view.js. The
// shell (window, canvas, sound, saving, updates, languages, settings) comes from kit/.
//
// A run is saved whenever it changes (warp.run), so closing the game loses nothing but the fight being fought: that
// one starts again, the same.
import './lang.js';   // first: it puts the words into the page
import { initNav, toHub, IN_HUB } from './hubnav.js';
import { VERSION } from './version.js';
import { t } from './kit/i18n.js';
import { initShell, makeCanvas, loop, Quality, view as win } from './kit/shell.js';
import { initAudio, muffleMusic } from './kit/audio.js';
import { load, save, remove, loadSettings } from './kit/store.js';
import { initUpdate, home as updateHome } from './kit/update.js';
import { addIcons, icon } from './kit/icons.js';
import { $, on, langSheet, settingsSheet, sheet, doneButton, anySheetOpen, versionLabel } from './kit/ui.js';
import { perfStrip } from './kit/perf.js';
import { STEP } from './base.js';
import { Fight, START } from './core.js';
import { MODULES, MAX_LVL, TUNE } from './modules.js';
import * as R from './run.js';
import { createView } from './view.js';
import { modulePicture, emptyPicture, scrapPicture, nodePicture, slotPicture } from './art.js';
import { sfx } from './sounds.js';

addIcons({
  trophy: 'M19 5h-2V3H7v2H5a2 2 0 0 0-2 2v1c0 2.55 1.92 4.63 4.39 4.94A5 5 0 0 0 11 15.9V19H7v2h10v-2h-4v-3.1a5 5 0 0 0 3.61-2.96C19.08 12.63 21 10.55 21 8V7a2 2 0 0 0-2-2zM5 8V7h2v3.82C5.84 10.4 5 9.3 5 8zm14 0c0 1.3-.84 2.4-2 2.82V7h2z',
  speed: 'M20.38 8.57l-1.23 1.85a8 8 0 0 1-.22 7.58H5.07A8 8 0 0 1 15.58 6.85l1.85-1.23A10 10 0 0 0 3.35 19a2 2 0 0 0 1.72 1h13.85a2 2 0 0 0 1.74-1 10 10 0 0 0-.27-10.44zm-9.79 6.84a2 2 0 0 0 2.83 0l5.66-8.49-8.49 5.66a2 2 0 0 0 0 2.83z',
  jump: 'M7.41 18.41 12 13.83l4.59 4.58L18 17l-6-6-6 6zM7.41 11.41 12 6.83l4.59 4.58L18 10l-6-6-6 6z',
  wrench: 'M22.7 19l-9.1-9.1c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4z',
  up: 'M4 12l1.41 1.41L11 7.83V20h2V7.83l5.58 5.59L20 12l-8-8-8 8z',
});
const SET_KEY = 'warp.settings', SAVE_KEY = 'warp.save', RUN_KEY = 'warp.run';
const settings = loadSettings(SET_KEY, { vol: 0.6, music: 0.4, haptic: true, sens: 0.5 });   // sens: 0..1, 0.5 — the ship moves as far as the finger
// wins, runs: counted; best: the furthest sector reached (1…); fights: fights fought in all (for the first hints)
const progress = { wins: 0, runs: 0, best: 1, fights: 0, ...load(SAVE_KEY, 1, {}) };
const saveSettings = () => save(SET_KEY, settings);
const saveProgress = () => save(SAVE_KEY, progress);
initAudio(settings);
const query = new URLSearchParams(location.search);
const sensK = () => 0.5 + settings.sens;   // ×0.5…×1.5

// ---------- the game ----------
// home; map, reward, yard, over — the screens between the fights; fight; pause (only in a fight: its menu has no
// "start over" — a run is a quarter of an hour, not to be lost by a slip of the finger)
let mode = 'home', run = null, fight = null, acc = 0, time = 0, bot = null, hint = 0, steered = false, shown = {};
const goodRun = (r) => r && r.v === 1 && r.slots && r.map && ['map', 'fight', 'reward', 'yard'].includes(r.phase) ? r : null;
run = goodRun(load(RUN_KEY, 1, null));
const saveRun = () => { if (run && !solo) save(RUN_KEY, run); };
const newSeed = () => (query.has('seed') ? Number(query.get('seed')) : Math.floor(Math.random() * 4294967296)) >>> 0;
if (query.has('bot')) import('./bot.js').then((m) => { bot = m.makeBot(query.get('bot') || 'ace'); });
// ?fight=<kind>&depth=N&build=<module ids, a slot's level after a dot>: one fight with a given ship, for the checks
let solo = null;
if (query.has('fight')) {
  const ship = { weapon: { ...START.weapon }, engine: { ...START.engine }, shield: { ...START.shield }, aux: [] };
  for (const part of (query.get('build') || '').split(',').filter(Boolean)) {
    const [id, lvl] = part.split('.');
    if (!MODULES[id]) continue;
    const m = { id, lvl: Math.min(MAX_LVL, Number(lvl) || 1) };
    if (MODULES[id].slot === 'aux') ship.aux.push(m); else ship[MODULES[id].slot] = m;
  }
  solo = { seed: newSeed(), type: query.get('fight'), depth: Number(query.get('depth')) || 0, ship };
}
const lookOf = () => {
  const s = fight ? { weapon: fight.ship.weapon, engine: fight.ship.engine, shield: fight.ship.shield } : run ? run.slots : START;
  return { weapon: s.weapon.id, weaponLvl: s.weapon.lvl, engine: s.engine.id, shield: s.shield.id };
};

// ---------- screen ----------
let c = null, unit = 40;
const view = createView();
const quality = new Quality();
let mapLines = () => {};
function resize() {
  c = makeCanvas(document.body, c, { quality: quality.value });
  unit = view.layout(c, win).unit;
  requestAnimationFrame(() => mapLines());
}
initShell({ resize });
const perf = perfStrip();
for (const id of ['nutHud', 'nutMap', 'nutSkip', 'nutYard']) $(id).src = scrapPicture(64);

// hull and shield cells: <i> blocks, rebuilt only when the numbers change
function pips(el, hull, hullMax, cells = 0, max = 0) {
  const key = `${hull}/${hullMax}/${cells}/${max}`;
  if (el.dataset.k === key) return;
  el.dataset.k = key;
  let h = '';
  for (let i = 0; i < hullMax; i++) h += `<i class="${i < hull ? 'h' : ''}"></i>`;
  if (max) { h += '<i class="gap"></i>'; for (let i = 0; i < max; i++) h += `<i class="${i < cells ? 's' : ''}"></i>`; }
  el.innerHTML = h;
  el.setAttribute('aria-label', `${t('a11y.hull')} ${hull}/${hullMax}` + (max ? `, ${t('a11y.shield')} ${cells}/${max}` : ''));
}
function hud() {
  const s = fight.ship, e = s.engine;
  pips($('pips'), s.hull, s.hullMax, s.shield.cells, s.shield.max);
  if (fight.scrap !== shown.scrap) { shown.scrap = fight.scrap; $('scrapN').textContent = String(fight.scrap); }
  const p = Math.round(fight.progress() * 200) / 200;
  if (p !== shown.p) { shown.p = p; $('barFill').style.width = p * 100 + '%'; }
  const cd = e.act > 0 ? 1 : Math.round((e.cd / shown.cdMax) * 40) / 40;
  if (cd !== shown.cd) { shown.cd = cd; $('btnAct').style.setProperty('--cd', String(cd)); $('btnAct').classList.toggle('ready', cd === 0); }
  const can = fight.canLeave();
  if (can !== shown.jump) { shown.jump = can; $('btnJump').hidden = !can; }
}
function update(dt) {
  time += dt;
  if (mode !== 'fight') return;
  acc = Math.min(acc + dt, 0.1);
  while (acc >= STEP && fight && !fight.over) {
    acc -= STEP;
    if (bot) bot(fight);
    fight.step();
    for (const e of fight.events) { view.onEvent(e); sfx[e.type]?.(e); }
  }
  hud();
  hint += ((progress.fights < 2 && !steered && fight.t > 0.6 ? 1 : 0) - hint) * Math.min(1, dt * 6);
  if (fight.over) endFight();
}
loop((dt, now) => {
  const t0 = performance.now();
  update(dt);
  const live = mode === 'fight' || mode === 'pause';
  view.draw(c, live ? fight : null, mode === 'pause' ? 0 : dt, { time, look: mode === 'map' ? null : lookOf(), hint: live ? hint : 0, idleY: mode === 'home' ? 6.2 : 2.2 });
  if (perf) perf.draw(c.ctx, c.W, c.H, c.dpr, 'v' + VERSION);
  const work = performance.now() - t0;
  if (perf) perf.frame(now, work);
  if (mode === 'fight' && quality.watch(now - (loop.prev ?? now), work)) resize();
  loop.prev = now;
});

// ---------- input: a finger anywhere drags the ship as far as it moves; a second finger (or the button, or the
// space bar) is the maneuver; the arrows or WASD on a keyboard ----------
let drag = null;
const act = () => { if (mode === 'fight' && fight.act()) steered = true; };
document.addEventListener('pointerdown', (e) => {
  if (mode !== 'fight' || e.target !== c.cv) return;
  if (e.pointerType === 'mouse' && e.button === 2) { act(); return; }   // the right button of a mouse
  if (drag) { act(); return; }
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
document.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id || mode !== 'fight') return;
  fight.steer(((e.clientX - drag.x) / unit) * sensK(), (-(e.clientY - drag.y) / unit) * sensK());
  drag.x = e.clientX; drag.y = e.clientY;
  steered = true;
});
for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, (e) => { if (drag && e.pointerId === drag.id) drag = null; });
$('btnAct').addEventListener('pointerdown', (e) => { e.preventDefault(); act(); });
// (no maneuver on `contextmenu`: on Android a finger held still fires it, and that is how one flies)
document.addEventListener('contextmenu', (e) => { if (mode === 'fight') e.preventDefault(); });
const keys = { left: false, right: false, up: false, down: false };
const KEY = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down' };
const holdKeys = () => { if (fight && mode === 'fight') fight.hold((keys.right ? 1 : 0) - (keys.left ? 1 : 0), (keys.up ? 1 : 0) - (keys.down ? 1 : 0)); };
document.addEventListener('keydown', (e) => {
  if (KEY[e.code]) { keys[KEY[e.code]] = true; holdKeys(); steered = true; return; }
  if (e.repeat || anySheetOpen()) return;
  if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'fight') pause(); else if (mode === 'pause') resume(); }
  else if (e.code === 'Space' || e.code === 'Enter') {
    if (mode === 'fight') { e.preventDefault(); act(); return; }
    if (document.activeElement?.tagName === 'BUTTON') return;   // the button takes it
    if (mode === 'home') play(); else if (mode === 'pause') resume();
  }
});
document.addEventListener('keyup', (e) => { if (KEY[e.code]) { keys[KEY[e.code]] = false; holdKeys(); } });
// a key let go while the window was away never reports it: all keys are up whenever the game stops looking
function dropKeys() { for (const k in keys) keys[k] = false; if (fight) fight.hold(0, 0); }
addEventListener('blur', dropKeys);
function sensRow() {
  const l = document.createElement('label');
  l.className = 'sl';
  l.innerHTML = `${icon('speed')}<input type="range" min="0" max="100" step="5" aria-label="${t('a11y.sens')}">`;
  const input = l.querySelector('input');
  input.value = String(Math.round(settings.sens * 100));
  input.addEventListener('input', () => { settings.sens = Number(input.value) / 100; });
  input.addEventListener('change', saveSettings);
  return l;
}

// ---------- the ship's modules on the screens ----------
const lvDots = (lvl) => `<span class="lv">${Array.from({ length: MAX_LVL }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('')}</span>`;
const modName = (id) => t('m.' + id);
// the ship's row: a tile and the slot's level for each of the five slots; a tap on a tile tells about the module
function shipRow(el) {
  el.innerHTML = '';
  for (const key of R.SLOT_KEYS) {
    const s = run.slots[key], b = document.createElement('button');
    b.className = 'slot';
    b.setAttribute('aria-label', s.id ? modName(s.id) : t('slot.aux'));
    b.innerHTML = `<img alt="" src="${s.id ? modulePicture(s.id) : emptyPicture()}">${lvDots(s.lvl)}`;
    if (s.id) b.addEventListener('click', () => { sfx.tap(); showInfo(s.id, s.lvl); }); else b.disabled = true;
    el.append(b);
  }
}
const infoSheet = sheet('infoSheet', { cls: 'info' });
function showInfo(id, lvl) {
  const card = infoSheet.card;
  card.innerHTML = `<img class="big" alt="" src="${modulePicture(id, 192)}"><h2>${modName(id)}</h2><span class="sub">${t('slot.' + MODULES[id].slot)}</span>
    <p>${t(`m.${id}.d`)}</p><p class="l2">${lvDots(lvl >= 2 ? 2 : 1)} ${lvl >= 2 ? t(`m.${id}.2`) : ''}</p>`;
  card.append(doneButton(() => infoSheet.close()));
  infoSheet.show();
}
// a row about a module: its tile, name, slot and what it does; `more` — an element at its right
function modRow(id, { tag = 'div', sub = '', text = null, more = null } = {}) {
  const el = document.createElement(tag);
  el.className = 'mod';
  el.innerHTML = `<img alt="" src="${modulePicture(id)}"><span class="tx"><span class="sub">${sub || t('slot.' + MODULES[id].slot)}</span><b>${modName(id)}</b><small>${text ?? t(`m.${id}.d`)}</small></span>`;
  if (more) el.append(more);
  return el;
}
const nut = () => `<img alt="" src="${scrapPicture(64)}">`;
function shake(el) { sfx.no(); el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }
// which auxiliary a new one replaces when both slots are taken: the one tapped in a small sheet
const auxSheet = sheet('auxSheet', {});
function pickAux(id, then) {
  if (MODULES[id].slot !== 'aux' || !run.slots.aux0.id || !run.slots.aux1.id) { then(0); return; }
  const card = auxSheet.card;
  card.innerHTML = `<h2>${modName(id)} ⇄</h2>`;
  [0, 1].forEach((i) => {
    const b = modRow(run.slots['aux' + i].id, { tag: 'button' });
    b.addEventListener('click', () => { auxSheet.close(); then(i); });
    card.append(b);
  });
  auxSheet.show();
}

// ---------- screens ----------
const screens = ['home', 'map', 'reward', 'yard', 'pause', 'over'];
function show(id) {
  for (const s of screens) $(s).hidden = s !== id;
  const live = id === null || id === 'pause';
  $('hud').hidden = !live; $('bar').hidden = !live; $('btnAct').hidden = !live;
  if (!live) { $('btnJump').hidden = true; $('goal').hidden = true; }
}
function showHome() {
  mode = 'home'; fight = null; drag = null;
  show('home');
  $('winsN').textContent = String(progress.wins);
  $('bestN').textContent = String(progress.best);
  $('btnNew').hidden = !run;
  muffleMusic(false);
  updateHome();
}
// where the run is: the screen for it
function route() {
  if (!run) { showHome(); return; }
  saveRun();
  const reached = run.phase === 'won' ? R.SECTORS : Math.min(R.SECTORS, run.sector + 1);
  if (reached > progress.best) { progress.best = reached; saveProgress(); }
  if (run.phase === 'map') showMap();
  else if (run.phase === 'fight') startFight(R.fightSpec(run));
  else if (run.phase === 'reward') showReward();
  else if (run.phase === 'yard') showYard();
  else showOver();
}
function play() {
  if (solo) { startFight({ ...solo }); return; }
  if (!run) { run = R.newRun(newSeed()); progress.runs++; saveProgress(); }
  route();
}
function newRun() { run = null; remove(RUN_KEY); play(); }

function showMap() {
  mode = 'map'; fight = null;
  show('map');
  $('mapSector').textContent = `${t('sector')} ${run.sector + 1}/${R.SECTORS}`;
  $('mapScrap').textContent = String(run.scrap);
  pips($('mapPips'), run.hull, run.hullMax);
  shipRow($('mapShip'));
  const host = $('mapNodes'), can = R.options(run);
  host.innerHTML = '';
  const els = [];   // [column][index] → the node's button
  const node = (type, cls, reward, label) => {
    const b = document.createElement('button');
    b.className = 'node ' + cls;
    let rw = '';
    if (reward?.kind === 'scrap') rw = `<img class="rw x2" alt="" src="${scrapPicture(64)}">`;
    else if (reward?.id) rw = `<img class="rw" alt="" src="${modulePicture(reward.id)}">`;
    else if (reward?.slot) rw = `<img class="rw" alt="" src="${slotPicture(reward.slot)}">`;
    b.innerHTML = `<span class="pic"><img alt="" src="${nodePicture(type)}">${rw}</span><span>${t('node.' + type)}</span>`;
    if (label) b.setAttribute('aria-label', label);
    return b;
  };
  run.map.forEach((col, ci) => {
    const row = document.createElement('div');
    row.className = 'mrow';
    els.push(col.map((q, i) => {
      const open = ci === run.col + 1 && can.includes(i), here = ci === run.col && i === run.at;
      // what the node gives is the badge on it: scrap twice, a module for a slot (its colour), or the very module of an elite
      const b = node(q.type, open ? 'can' : here ? 'here' : '', q.reward, q.reward.slot ? `${t('node.' + q.type)} · ${t('slot.' + q.reward.slot)}` : q.reward.id ? `${t('node.' + q.type)} · ${modName(q.reward.id)}` : null);
      b.disabled = !open;
      if (open) b.addEventListener('click', () => { sfx.jump(); startFight(R.enter(run, i)); saveRun(); });
      row.append(b);
      return b;
    }));
    host.append(row);
  });
  for (const type of ['yard', 'boss']) {
    const row = document.createElement('div');
    row.className = 'mrow';
    const b = node(type, '', null);
    b.disabled = true;
    row.append(b); host.append(row);
    els.push([b]);
  }
  // the ways between the nodes, drawn once the buttons have their places, and again when the window changes
  mapLines = () => {
    if (mode !== 'map' || !host.isConnected) return;
    host.querySelector('svg')?.remove();
    const box = host.getBoundingClientRect(), mid = (el) => { const r = el.querySelector('.pic').getBoundingClientRect(); return [r.left + r.width / 2 - box.left, r.top + r.height / 2 - box.top]; };
    let lines = '';
    const link = (a, b, cls) => { const [x1, y1] = mid(a), [x2, y2] = mid(b), d = Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2) || 1, k = 34 / d; lines += `<line class="${cls}" x1="${x1 + (x2 - x1) * k}" y1="${y1 + (y2 - y1) * k}" x2="${x2 - (x2 - x1) * k}" y2="${y2 - (y2 - y1) * k}"/>`; };
    run.map.forEach((col, ci) => col.forEach((q, i) => {
      if (ci + 1 < run.map.length) for (const j of q.next) link(els[ci][i], els[ci + 1][j], ci === run.col && i === run.at ? 'on' : '');
      else link(els[ci][i], els[ci + 1][0], '');
    }));
    link(els[run.map.length][0], els[run.map.length + 1][0], '');
    host.insertAdjacentHTML('afterbegin', `<svg>${lines}</svg>`);
  };
  requestAnimationFrame(() => mapLines());
}

function startFight(spec) {
  if (!spec) return;
  mode = 'fight'; fight = new Fight(spec); acc = 0; drag = null; steered = false; shown = { cdMax: 1 };
  view.clear(); holdKeys();
  shown.cdMax = Math.max(0.1, TUNE[fight.ship.engine.id].cd[fight.ship.engine.lvl - 1]);
  $('actPic').src = modulePicture(fight.ship.engine.id);
  $('bar').classList.toggle('boss', spec.type === 'boss' || spec.type === 'elite');
  $('bar').style.visibility = spec.type === 'salvage' ? 'hidden' : '';
  show(null);
  const goal = $('goal');
  goal.textContent = t('goal.' + spec.type);
  goal.hidden = true; void goal.offsetWidth; goal.hidden = false;
  hud();
}
function endFight() {
  const res = fight.result();
  progress.fights++;
  if (solo) { saveProgress(); showHome(); return; }
  R.finish(run, res);
  if (run.phase === 'won') { progress.wins++; sfx.victory(); }
  saveProgress();
  route();
}

function showReward() {
  mode = 'reward'; fight = null;
  show('reward');
  const host = $('offers');
  host.innerHTML = '';
  for (const id of run.offers) {
    const key = R.slotFor(run, id), old = run.slots[key].id;
    const b = modRow(id, { tag: 'button', sub: `${t('slot.' + MODULES[id].slot)}${old && MODULES[id].slot !== 'aux' ? ' · ⇄ ' + modName(old) : ''}` });
    b.addEventListener('click', () => pickAux(id, (aux) => { sfx.fit(); R.take(run, id, aux); route(); }));
    host.append(b);
  }
  $('skipN').textContent = '+' + R.PRICE.skip;
}
on('btnSkip', () => { sfx.buy(); R.take(run, null); route(); });

function showYard() {
  mode = 'yard'; fight = null;
  show('yard');
  drawYard();
}
function drawYard() {
  $('yardScrap').textContent = String(run.scrap);
  pips($('yardPips'), run.hull, run.hullMax);
  $('repairN').innerHTML = `${nut()}${R.PRICE.repair}`;
  $('btnRepair').disabled = run.hull >= run.hullMax;
  const buyBtn = (price, label, ic, go) => {
    const b = document.createElement('button');
    b.className = 'buy'; b.setAttribute('aria-label', label);
    b.innerHTML = `${ic ? icon(ic) : ''}${nut()}${price}`;
    b.addEventListener('click', (e) => { e.stopPropagation(); if (go()) { sfx.buy(); saveRun(); drawYard(); } else shake(b); });
    return b;
  };
  const slots = $('yardSlots');
  slots.innerHTML = '';
  for (const key of R.SLOT_KEYS) {
    const s = run.slots[key];
    if (!s.id) continue;
    const price = R.levelPrice(run, key);
    const row = modRow(s.id, { sub: `${t('slot.' + R.slotOf(key))} ${lvDots(s.lvl)}`, text: price ? `→ ${t(`m.${s.id}.2`)}` : t(`m.${s.id}.2`), more: price ? buyBtn(price, t('a11y.upgrade'), 'up', () => R.buyLevel(run, key)) : null });
    slots.append(row);
  }
  const stock = $('yardStock');
  stock.innerHTML = '';
  for (const id of run.stock) {   // (a third auxiliary asks first which one it replaces)
    const b = document.createElement('button');
    b.className = 'buy'; b.setAttribute('aria-label', modName(id));
    b.innerHTML = `${nut()}${R.PRICE.module}`;
    b.addEventListener('click', () => {
      if (run.scrap < R.PRICE.module) { shake(b); return; }
      pickAux(id, (aux) => { if (R.buyModule(run, id, aux)) { sfx.fit(); saveRun(); drawYard(); } });
    });
    stock.append(modRow(id, { more: b }));
  }
}
$('btnRepair').addEventListener('click', () => { if (R.repair(run)) { sfx.buy(); saveRun(); drawYard(); } else shake($('btnRepair')); });
on('btnReroll', () => { if (R.reroll(run)) { sfx.tap(); saveRun(); drawYard(); } else shake($('btnReroll')); });
on('btnBoss', () => { sfx.jump(); startFight(R.toBoss(run)); saveRun(); });

function showOver() {
  mode = 'over'; fight = null;
  show('over');
  const won = run.phase === 'won';
  $('over').classList.toggle('won', won);
  $('overTitle').textContent = t(won ? 'over.won' : 'over.lost');
  $('overSector').textContent = `${t('sector')} ${Math.min(R.SECTORS, run.sector + 1)}/${R.SECTORS}`;
  $('overWins').textContent = String(progress.wins);
  shipRow($('overShip'));
  remove(RUN_KEY);   // the run is over: the next "play" starts a new one
}
function pause() {
  dropKeys();
  if (mode !== 'fight') return;
  mode = 'pause'; drag = null; show('pause');
}
function resume() { mode = 'fight'; acc = 0; holdKeys(); show(null); $('btnJump').hidden = !fight.canLeave(); }
// home: the run stays saved (the fight being fought starts again when one comes back)
function goHome() { if (mode === 'over') run = null; showHome(); }
on('btnPlay', play);
// a new run throws the saved one away: the first tap only arms the button (it turns red for three seconds)
let armed = 0;
on('btnNew', () => {
  const b = $('btnNew');
  if (b.classList.contains('arm')) { clearTimeout(armed); b.classList.remove('arm'); newRun(); return; }
  shake(b); b.classList.add('arm');
  armed = setTimeout(() => b.classList.remove('arm'), 3000);
});
on('btnPause', pause);
on('btnResume', resume);
on('btnHome', goHome);
on('btnMapHome', goHome);
on('btnYardHome', goHome);
on('btnOverAgain', () => { run = null; play(); });
on('btnOverHome', goHome);
on('btnJump', () => { if (fight) { fight.leave(); sfx.jump(); } });
const langs = langSheet({ beforeReload: () => { saveProgress(); saveRun(); } });
const sets = settingsSheet(settings, { save: saveSettings, preview: sfx.tap, rows: [sensRow] });
on('btnLang', () => langs.open());
on('btnSet', () => sets.open());
on('btnPauseSet', () => sets.open());
// opened inside the hub: a button back to it; the phone's "back" (hubnav.js): in a fight — the pause, on the screens
// between the fights — the game's home screen (the run is saved), on the home screen — out to the hub
$('btnHub').hidden = !IN_HUB;
$('btnHub').addEventListener('click', (e) => { e.preventDefault(); toHub(); });
initNav({ inside: () => mode !== 'home', back: () => { if (mode === 'fight') pause(); else if (mode !== 'pause') goHome(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
initUpdate({ button: $('btnUpdate'), idle: () => mode === 'home' && !anySheetOpen() });
versionLabel($('home'), VERSION);
document.title = t('app.name');
showHome();
// for the browser checks
window.__warp = { get mode() { return mode; }, get run() { return run; }, get fight() { return fight; }, progress, R, save: saveRun, get unit() { return unit; } };
