// The page: screens and input. The rules of a fight are in core.js, of a run in run.js, the drawing in view.js. The
// shell (window, canvas, sound, saving, updates, languages, settings) comes from kit/.
//
// A fight is «Ricochet»: the field above, the strip under it. A finger put down in the strip and pulled shows the
// aim line and slows time tenfold; let go — the ship dashes the opposite way, as far as it was pulled. The finger
// never has to be over the field: the strip keeps the pull (pointer capture) even if the finger slides out of it, a
// cancel (the system taking the touch, the app going away) drops the aim with no dash, a second finger is ignored.
// The round button is the pause. A run is saved whenever it changes (warp.run); a fight interrupted by closing the
// game starts again, the same.
import './lang.js';   // first: it puts the words into the page
import { initNav, toHub, IN_HUB } from './hubnav.js';
import { VERSION } from './version.js';
import { t, has } from './kit/i18n.js';
import { initShell, makeCanvas, loop, Quality, view as win } from './kit/shell.js';
import { initAudio, muffleMusic } from './kit/audio.js';
import { load, save, remove, loadSettings } from './kit/store.js';
import { initUpdate, home as updateHome } from './kit/update.js';
import { addIcons, icon } from './kit/icons.js';
import { $, on, langSheet, settingsSheet, sheet, doneButton, anySheetOpen, versionLabel } from './kit/ui.js';
import { perfStrip } from './kit/perf.js';
import { STEP } from './base.js';
import { Fight, START } from './core.js';
import { MODULES, MAX_LVL, TUNE, L } from './modules.js';
import * as R from './run.js';
import { createView } from './view.js';
import { modulePicture, emptyPicture, scrapPicture, nodePicture, slotPicture } from './art.js';
import { sfx } from './sounds.js';

addIcons({
  trophy: 'M19 5h-2V3H7v2H5a2 2 0 0 0-2 2v1c0 2.55 1.92 4.63 4.39 4.94A5 5 0 0 0 11 15.9V19H7v2h10v-2h-4v-3.1a5 5 0 0 0 3.61-2.96C19.08 12.63 21 10.55 21 8V7a2 2 0 0 0-2-2zM5 8V7h2v3.82C5.84 10.4 5 9.3 5 8zm14 0c0 1.3-.84 2.4-2 2.82V7h2z',
  wrench: 'M22.7 19l-9.1-9.1c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4z',
  up: 'M4 12l1.41 1.41L11 7.83V20h2V7.83l5.58 5.59L20 12l-8-8-8 8z',
});
const SET_KEY = 'warp.settings', SAVE_KEY = 'warp.save', RUN_KEY = 'warp.run';
const settings = loadSettings(SET_KEY, { vol: 0.6, music: 0.4, haptic: true });
// wins, runs: counted; best: the furthest sector reached (1…); fights: fights fought in all (for the first hints)
const progress = { wins: 0, runs: 0, best: 1, fights: 0, ...load(SAVE_KEY, 1, {}) };
const saveSettings = () => save(SET_KEY, settings);
const saveProgress = () => save(SAVE_KEY, progress);
initAudio(settings);
const query = new URLSearchParams(location.search);

// ---------- the game ----------
// home; map, reward, yard, over — the screens between the fights; fight; pause (the menu; only in a fight: it has
// no "start over" — a run is a quarter of an hour, not to be lost by a slip of the finger)
let mode = 'home', run = null, fight = null, time = 0, acc = 0, bot = null, shown = {}, hint = 0, aimed = false;
// the aim: { id (the pointer), x0, y0 (where it touched, CSS px), x, y (where it is) } while a finger pulls in the strip
let aim = null;
const SLOW = 0.1;           // time while aiming
const PULL_PX = 110;     // a pull this long (CSS px) is a dash at full strength
const goodRun = (r) => r && r.v === 3 && r.slots && r.map && ['map', 'fight', 'reward', 'yard'].includes(r.phase) ? r : null;
run = goodRun(load(RUN_KEY, 1, null));
const saveRun = () => { if (run && !solo) save(RUN_KEY, run); };
const newSeed = () => (query.has('seed') ? Number(query.get('seed')) : Math.floor(Math.random() * 4294967296)) >>> 0;
if (query.has('bot')) import('./bot.js').then((m) => { bot = m.makeBot(query.get('bot') || 'smart'); });
// ?fight=<kind>&depth=N&build=<module ids, a slot's level after a dot>: one fight with a given ship, for the checks
let solo = null;
if (query.has('fight')) {
  const ship = { weapons: [], shield: { ...START.shield }, engine: { ...START.engine }, aux: [] };
  for (const part of (query.get('build') || '').split(',').filter(Boolean)) {
    const [id, lvl] = part.split('.');
    if (!MODULES[id]) continue;
    const m = { id, lvl: Math.min(MAX_LVL, Number(lvl) || 1) }, slot = MODULES[id].slot;
    if (slot === 'aux') ship.aux.push(m); else if (slot === 'weapon') ship.weapons.push(m); else ship[slot] = m;
  }
  if (!ship.weapons.length) ship.weapons = START.weapons.map((w) => ({ ...w }));
  solo = { seed: newSeed(), type: query.get('fight'), depth: Number(query.get('depth')) || 0, ship };
}

// ---------- screen ----------
let c = null;
const view = createView();
const quality = new Quality();
let mapLines = () => {};
// the strip: 128 CSS px, less on a short window (a phone on its side)
const stripH = () => Math.round(Math.max(84, Math.min(128, win.h * 0.16)));
function resize() {
  c = makeCanvas(document.body, c, { quality: quality.value });
  document.documentElement.style.setProperty('--strip', stripH() + 'px');
  const r = $('strip').hidden ? { top: win.h - win.insets.b - 8 - stripH() } : $('strip').getBoundingClientRect();
  view.layout(c, win, r.top);
  requestAnimationFrame(() => mapLines());
}
initShell({ resize });
const perf = perfStrip();
for (const id of ['nutHud', 'nutMap', 'nutSkip', 'nutYard']) $(id).src = scrapPicture(64);

// hull cells: <i> blocks, rebuilt only when the numbers change
function pips(el, hull, hullMax) {
  const key = `${hull}/${hullMax}`;
  if (el.dataset.k === key) return;
  el.dataset.k = key;
  let h = '';
  for (let i = 0; i < hullMax; i++) h += `<i class="${i < hull ? 'h' : ''}"></i>`;
  el.innerHTML = h;
  el.setAttribute('aria-label', `${t('a11y.hull')} ${hull}/${hullMax}`);
}

// ---------- the fight's bar and strip ----------
function setCls(el, cls, on) { if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on); }
// what the bar and the strip show, updated every frame (only what has changed is written)
function hud() {
  const s = fight.me;
  pips($('hudPips'), Math.max(0, s.hull), s.hullMax);
  const key = `${s.charges}/${s.max}/${Math.round((s.chargeT / s.recharge) * 24)}`;
  if (shown.ch !== key) {
    shown.ch = key;
    const host = $('charges');
    if (host.children.length !== s.max) host.innerHTML = '<i></i>'.repeat(s.max);
    [...host.children].forEach((el, i) => { setCls(el, 'on', i < s.charges); el.style.setProperty('--k', i === s.charges ? String(s.chargeT / s.recharge) : '0'); });
  }
  const lmax = s.mods.barrier ? L(TUNE.barrier.layers, s.mods.barrier) : 0, lk = `${s.layers}/${lmax}`;
  if (shown.ly !== lk) { shown.ly = lk; $('layers').innerHTML = Array.from({ length: lmax }, (_, i) => `<i class="${i < s.layers ? 'on' : ''}"></i>`).join(''); }
  const scrap = (run && !solo ? run.scrap : 0) + fight.scrap;
  if (shown.scrap !== scrap) { shown.scrap = scrap; $('scrapN').textContent = String(scrap); }
  setCls($('strip'), 'aiming', !!aim);
}
// what the rules have just reported: drawn and heard
function flush() {
  for (const e of fight.events) { view.onEvent(e); sfx[e.type]?.(e); }
  fight.events.length = 0;
}
// the pull of the aim: the finger's way in the strip (CSS px) and its strength
const pullOf = (a) => { const dx = a.x - a.x0, dy = a.y - a.y0; return [dx, dy, Math.min(1, Math.sqrt(dx * dx + dy * dy) / PULL_PX)]; };
const slowed = () => !!aim && fight && fight.canDash();
function update(dt) {
  time += dt;
  if (mode !== 'fight') return;
  acc = Math.min(acc + dt * (slowed() ? SLOW : 1), 0.1);
  while (acc >= STEP && fight && !fight.over) {
    acc -= STEP;
    if (bot) bot(fight);
    flush();
    fight.step();
    flush();
  }
  hud();
  hint += ((progress.fights < 2 && !aimed && !bot ? 1 : 0) - hint) * Math.min(1, dt * 4);
  $('hint').style.opacity = String(hint);
  if (fight.over) endFight();
}
loop((dt, now) => {
  const t0 = performance.now();
  if (mode !== 'pause') update(dt);
  const live = mode === 'fight' || mode === 'pause';
  if (!live) view.idle(c);
  else {
    let shot = null, drag = null;
    if (aim && mode === 'fight' && fight.live()) {
      const [dx, dy, k] = pullOf(aim);
      shot = fight.preview(dx, dy, k);
      drag = [aim.x0, aim.y0, aim.x, aim.y];
    }
    view.draw(c, fight, mode === 'pause' ? 0 : dt, { time, aim: shot, slow: slowed(), lead: mode === 'pause' ? 0 : acc, drag });
  }
  if (perf) perf.draw(c.ctx, c.W, c.H, c.dpr, 'v' + VERSION);
  const work = performance.now() - t0;
  if (perf) perf.frame(now, work);
  if (mode === 'fight' && quality.watch(now - (loop.prev ?? now), work)) resize();
  loop.prev = now;
});

// ---------- input ----------
const playing = () => mode === 'fight' && !fight.over && !fight.ending;
const strip = $('strip');
function dropAim() { if (!aim) return; try { strip.releasePointerCapture(aim.id); } catch { /* (already gone) */ } aim = null; }
strip.addEventListener('pointerdown', (e) => {
  if (!playing() || aim || bot || e.button > 0) return;   // (a second finger, another mouse button: ignored)
  e.preventDefault();
  aim = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
  try { strip.setPointerCapture(e.pointerId); } catch { /* (a synthetic pointer) */ }
  sfx.tap();
});
strip.addEventListener('pointermove', (e) => { if (aim && e.pointerId === aim.id) { aim.x = e.clientX; aim.y = e.clientY; } });
strip.addEventListener('pointerup', (e) => {
  if (!aim || e.pointerId !== aim.id) return;
  aim.x = e.clientX; aim.y = e.clientY;
  const [dx, dy, k] = pullOf(aim);
  dropAim();
  if (playing() && fight.launch(dx, dy, k)) { aimed = true; flush(); }
});
// the system took the touch, or the capture was lost: no dash
for (const ev of ['pointercancel', 'lostpointercapture']) strip.addEventListener(ev, (e) => { if (aim && e.pointerId === aim.id) aim = null; });
document.addEventListener('contextmenu', (e) => { if (mode === 'fight') e.preventDefault(); });
// on a keyboard: the space bar or Esc pauses (the pull is a mouse drag in the strip)
document.addEventListener('keydown', (e) => {
  if (anySheetOpen()) return;
  if (mode === 'fight') {
    if (e.code === 'Space' || e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); if (!e.repeat) pause(); }
    return;
  }
  if (e.repeat) return;
  if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'pause') resume(); }
  else if (e.code === 'Space' || e.code === 'Enter') {
    if (document.activeElement?.tagName === 'BUTTON') return;   // the button takes it
    if (mode === 'home') play(); else if (mode === 'pause') resume();
  }
});

// ---------- the ship's modules on the screens ----------
const lvDots = (lvl) => `<span class="lv">${Array.from({ length: MAX_LVL }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('')}</span>`;
const modName = (id) => t('m.' + id);
// the ship's row: a tile and the slot's level for each of the seven slots; a tap on a tile tells about the module
function shipRow(el) {
  el.innerHTML = '';
  for (const key of R.SLOT_KEYS) {
    const s = run.slots[key], b = document.createElement('button');
    b.className = 'slot';
    b.setAttribute('aria-label', s.id ? modName(s.id) : t('slot.' + R.slotOf(key)));
    b.innerHTML = `<img alt="" src="${s.id ? modulePicture(s.id) : emptyPicture()}">${lvDots(s.lvl)}`;
    if (s.id) b.addEventListener('click', () => { sfx.tap(); showInfo(s.id, s.lvl); }); else b.disabled = true;
    el.append(b);
  }
}
const infoSheet = sheet('infoSheet', { cls: 'info' });
function showInfo(id, lvl) {
  const card = infoSheet.card;
  card.innerHTML = `<img class="big" alt="" src="${modulePicture(id, 192)}"><h2>${modName(id)}</h2><span class="sub">${t('slot.' + MODULES[id].slot)}</span>
    <p>${t(`m.${id}.d`)}</p><p class="l2">${lvDots(MAX_LVL)} ${t(`m.${id}.2`)}</p>`;
  card.querySelector('.l2').classList.toggle('have', lvl >= 2);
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
function shakeEl(el) { sfx.no(); el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }
// which module a new one replaces when all the slots of its kind are taken: the one tapped in a small sheet
const auxSheet = sheet('auxSheet', {});
function pickSlot(id, then) {
  if (!R.mustReplace(run, id)) { then(0); return; }
  const card = auxSheet.card;
  card.innerHTML = `<h2>${modName(id)} ⇄</h2>`;
  R.KEYS_OF[MODULES[id].slot].forEach((key, i) => {
    const b = modRow(run.slots[key].id, { tag: 'button' });
    b.addEventListener('click', () => { auxSheet.close(); then(i); });
    card.append(b);
  });
  auxSheet.show();
}

// ---------- screens ----------
const screens = ['home', 'map', 'reward', 'yard', 'pause', 'over'];
function showScreen(id) {
  for (const s of screens) $(s).hidden = s !== id;
  const live = id === null || id === 'pause';
  for (const el of ['hud', 'strip']) $(el).hidden = !live;
  if (!live) dropAim();
  $('hint').hidden = !live || progress.fights >= 2 || !!bot;
  if (!live) $('goal').hidden = true;
}
function showHome() {
  mode = 'home'; fight = null;
  showScreen('home');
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
  showScreen('map');
  $('mapSector').textContent = `${t('sector')} ${run.sector + 1}/${R.SECTORS}`;
  $('mapScrap').textContent = String(run.scrap);
  pips($('mapPips'), run.hull, run.hullMax);
  shipRow($('mapShip'));
  const host = $('mapNodes'), open = R.options(run);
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
      const go = ci === run.col + 1 && open.includes(i), here = ci === run.col && i === run.at;
      // what the node gives is the badge on it: scrap twice, a module for a slot (its colour), or the very module of an elite
      const b = node(q.type, go ? 'can' : here ? 'here' : '', q.reward, q.reward.slot ? `${t('node.' + q.type)} · ${t('slot.' + q.reward.slot)}` : q.reward.id ? `${t('node.' + q.type)} · ${modName(q.reward.id)}` : null);
      b.disabled = !go;
      if (go) b.addEventListener('click', () => { sfx.jump(); startFight(R.enter(run, i)); saveRun(); });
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
  mode = 'fight'; fight = new Fight(spec); acc = 0; aim = null; aimed = false; shown = {};
  view.clear();
  showScreen(null);
  resize();
  const goal = $('goal');
  goal.textContent = has('goal.' + spec.type) ? t('goal.' + spec.type) : '';
  goal.hidden = true; void goal.offsetWidth; goal.hidden = !goal.textContent;
  hud();
}
function endFight() {
  const res = fight.result();
  progress.fights++;
  aim = null;
  if (solo) { saveProgress(); showHome(); return; }
  R.finish(run, res);
  if (run.phase === 'won') { progress.wins++; sfx.victory(); }
  saveProgress();
  route();
}

function showReward() {
  mode = 'reward'; fight = null;
  showScreen('reward');
  const host = $('offers');
  host.innerHTML = '';
  for (const id of run.offers) {
    const key = R.slotFor(run, id), old = run.slots[key].id, one = R.KEYS_OF[MODULES[id].slot].length === 1;
    const b = modRow(id, { tag: 'button', sub: `${t('slot.' + MODULES[id].slot)}${old && one ? ' · ⇄ ' + modName(old) : ''}` });
    b.addEventListener('click', () => pickSlot(id, (which) => { sfx.fit(); R.take(run, id, which); route(); }));
    host.append(b);
  }
  $('skipN').textContent = '+' + R.PRICE.skip;
}
on('btnSkip', () => { sfx.buy(); R.take(run, null); route(); });

function showYard() {
  mode = 'yard'; fight = null;
  showScreen('yard');
  drawYard();
}
function drawYard() {
  $('yardScrap').textContent = String(run.scrap);
  pips($('yardPips'), run.hull, run.hullMax);
  $('repairN').innerHTML = `${nut()}${R.PRICE.repair}`;
  $('btnRepair').disabled = run.hull >= run.hullMax;
  const slots = $('yardSlots');
  slots.innerHTML = '';
  for (const key of R.SLOT_KEYS) {
    const s = run.slots[key];
    if (!s.id) continue;
    const price = R.levelPrice(run, key);
    let more = null;
    if (price) {
      more = document.createElement('button');
      more.className = 'buy'; more.setAttribute('aria-label', t('a11y.upgrade'));
      more.innerHTML = `${icon('up')}${nut()}${price}`;
      more.addEventListener('click', () => { if (R.buyLevel(run, key)) { sfx.buy(); saveRun(); drawYard(); } else shakeEl(more); });
    }
    slots.append(modRow(s.id, { sub: `${t('slot.' + R.slotOf(key))} ${lvDots(s.lvl)}`, text: price ? `→ ${t(`m.${s.id}.2`)}` : t(`m.${s.id}.2`), more }));
  }
  const stock = $('yardStock');
  stock.innerHTML = '';
  for (const id of run.stock) {   // (a module whose slots are all taken asks first which one it replaces)
    const b = document.createElement('button');
    b.className = 'buy'; b.setAttribute('aria-label', modName(id));
    b.innerHTML = `${nut()}${R.PRICE.module}`;
    b.addEventListener('click', () => {
      if (run.scrap < R.PRICE.module) { shakeEl(b); return; }
      pickSlot(id, (which) => { if (R.buyModule(run, id, which)) { sfx.fit(); saveRun(); drawYard(); } });
    });
    stock.append(modRow(id, { more: b }));
  }
}
$('btnRepair').addEventListener('click', () => { if (R.repair(run)) { sfx.buy(); saveRun(); drawYard(); } else shakeEl($('btnRepair')); });
on('btnReroll', () => { if (R.reroll(run)) { sfx.tap(); saveRun(); drawYard(); } else shakeEl($('btnReroll')); });
on('btnBoss', () => { sfx.jump(); startFight(R.toBoss(run)); saveRun(); });

function showOver() {
  mode = 'over'; fight = null;
  showScreen('over');
  const won = run.phase === 'won';
  $('over').classList.toggle('won', won);
  $('overTitle').textContent = t(won ? 'over.won' : 'over.lost');
  $('overSector').textContent = `${t('sector')} ${Math.min(R.SECTORS, run.sector + 1)}/${R.SECTORS}`;
  $('overWins').textContent = String(progress.wins);
  shipRow($('overShip'));
  remove(RUN_KEY);   // the run is over: the next "play" starts a new one
}
function pause() {
  if (mode !== 'fight') return;
  mode = 'pause'; dropAim(); showScreen('pause');
}
function resume() { mode = 'fight'; acc = 0; showScreen(null); shown = {}; resize(); }
// home: the run stays saved (the fight being fought starts again when one comes back)
function goHome() { if (mode === 'over') run = null; showHome(); }
on('btnPlay', play);
// a new run throws the saved one away: the first tap only arms the button (it turns red for three seconds)
let armed = 0;
on('btnNew', () => {
  const b = $('btnNew');
  if (b.classList.contains('arm')) { clearTimeout(armed); b.classList.remove('arm'); newRun(); return; }
  shakeEl(b); b.classList.add('arm');
  armed = setTimeout(() => b.classList.remove('arm'), 3000);
});
on('btnPause', pause);
on('btnResume', resume);
on('btnHome', goHome);
on('btnMapHome', goHome);
on('btnYardHome', goHome);
on('btnOverAgain', () => { run = null; play(); });
on('btnOverHome', goHome);
const langs = langSheet({ beforeReload: () => { saveProgress(); saveRun(); } });
const sets = settingsSheet(settings, { save: saveSettings, preview: sfx.tap });
on('btnLang', () => langs.open());
on('btnSet', () => sets.open());
on('btnPauseSet', () => sets.open());
$('hint').innerHTML = ['hint.aim', 'hint.bounce', 'hint.pause'].map((k) => `<span>${k === 'hint.pause' ? icon('pause') + ' ' : ''}${t(k)}</span>`).join('');
// opened inside the hub: a button back to it; the phone's "back" (hubnav.js): in a fight — the menu, on the screens
// between the fights — the game's home screen (the run is saved), on the home screen — out to the hub
$('btnHub').hidden = !IN_HUB;
$('btnHub').addEventListener('click', (e) => { e.preventDefault(); toHub(); });
initNav({ inside: () => mode !== 'home', back: () => { if (mode === 'fight') pause(); else if (mode !== 'pause') goHome(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden) { aim = null; pause(); } });
initUpdate({ button: $('btnUpdate'), idle: () => mode === 'home' && !anySheetOpen() });
versionLabel($('home'), VERSION);
document.title = t('app.name');
showHome();
// for the browser checks
window.__warp = { get mode() { return mode; }, get run() { return run; }, get fight() { return fight; }, get aim() { return aim; }, get slowed() { return slowed(); }, progress, R, save: saveRun, spot: (x, y) => view.spot(x, y), strip: () => { const r = strip.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; } };
