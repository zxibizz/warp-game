// The page: screens and input. The rules of a fight are in core.js, of a run in run.js, the drawing in view.js. The
// shell (window, canvas, sound, saving, updates, languages, settings) comes from kit/.
//
// A fight goes by turns and is played with taps: a tap on another lane flies there, a tap on the ship's own lane
// fires; the maneuver, the fire and the end of the turn are also buttons under the field — the fingers never cover
// what happens. A run is saved whenever it changes (warp.run), so closing the game loses nothing but the fight being
// fought: that one starts again, the same.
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
import { LANES } from './base.js';
import { Fight, START } from './core.js';
import { MODULES, MAX_LVL, TUNE, L } from './modules.js';
import * as R from './run.js';
import { createView } from './view.js';
import { modulePicture, emptyPicture, scrapPicture, nodePicture, slotPicture } from './art.js';
import { sfx } from './sounds.js';

addIcons({
  trophy: 'M19 5h-2V3H7v2H5a2 2 0 0 0-2 2v1c0 2.55 1.92 4.63 4.39 4.94A5 5 0 0 0 11 15.9V19H7v2h10v-2h-4v-3.1a5 5 0 0 0 3.61-2.96C19.08 12.63 21 10.55 21 8V7a2 2 0 0 0-2-2zM5 8V7h2v3.82C5.84 10.4 5 9.3 5 8zm14 0c0 1.3-.84 2.4-2 2.82V7h2z',
  jump: 'M7.41 18.41 12 13.83l4.59 4.58L18 17l-6-6-6 6zM7.41 11.41 12 6.83l4.59 4.58L18 10l-6-6-6 6z',
  wrench: 'M22.7 19l-9.1-9.1c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.3-2.3c.5-.4.5-1.1.1-1.4z',
  up: 'M4 12l1.41 1.41L11 7.83V20h2V7.83l5.58 5.59L20 12l-8-8-8 8z',
  next: 'M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z',
  bolt: 'M7 2v11h3v9l7-12h-4l4-8z',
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
// home; map, reward, yard, over — the screens between the fights; fight; pause (only in a fight: its menu has no
// "start over" — a run is a quarter of an hour, not to be lost by a slip of the finger)
let mode = 'home', run = null, fight = null, time = 0, bot = null, botPlan = null, botAt = 0, shown = {};
// The enemy's turn is shown for a moment after the rules have already made it: until `busy` the player waits, and
// the hull and the shield on the screen (`seen`) follow the hits as they land.
let busy = 0, seen = null, endAt = 0;
const later = [];   // what is still to be shown: { at, fn }, in the game's own time (a pause holds it)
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
  const s = fight ? fight : run ? run.slots : START;
  return { weapon: s.weapon.id, weaponLvl: s.weapon.lvl, engine: s.engine.id, shield: s.shield.id };
};

// ---------- screen ----------
let c = null;
const view = createView();
const quality = new Quality();
let mapLines = () => {};
function resize() {
  c = makeCanvas(document.body, c, { quality: quality.value });
  view.layout(c, win);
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
const waiting = () => time < busy;
function hud() {
  const f = fight, e = f.engine, wait = waiting();
  const hp = wait && seen ? seen : { hull: f.hull, cells: f.shield.cells };
  pips($('pips'), hp.hull, f.hullMax, hp.cells, f.shield.max);
  if (f.scrap !== shown.scrap) { shown.scrap = f.scrap; $('scrapN').textContent = String(f.scrap); }
  const p = Math.round(f.progress() * 100) / 100;
  if (p !== shown.p) { shown.p = p; $('barFill').style.width = p * 100 + '%'; }
  if (f.energy !== shown.energy) {
    shown.energy = f.energy;
    $('energy').innerHTML = Array.from({ length: Math.max(3, f.energy) }, (_, i) => `<i class="${i < f.energy ? 'on' : ''}"></i>`).join('');
    $('energy').setAttribute('aria-label', `${t('a11y.energy')} ${f.energy}`);
  }
  const aim = f.aim(), fire = !wait && f.canFire(), act = !wait && f.canAct(), end = !wait && !f.over;
  const key = `${fire}|${aim ? aim.dmg : ''}|${aim && aim.blocked}|${act}|${e.cd}|${e.on}|${end}|${end && f.idle()}|${!wait && f.canLeave()}`;
  if (key === shown.key) return;
  shown.key = key;
  $('btnFire').classList.toggle('off', !fire);
  $('fireDmg').textContent = aim ? (aim.blocked ? '×' : String(aim.dmg)) : '';
  $('btnAct').classList.toggle('off', !act);
  $('btnAct').classList.toggle('on', e.on);
  $('actCd').textContent = e.cd > 0 && !e.on ? String(e.cd) : '';
  $('btnEnd').classList.toggle('off', !end);
  $('btnEnd').classList.toggle('go', end && f.idle());
  $('btnJump').hidden = wait || !f.canLeave();
}
// What the rules have just done is shown. After the ship's own action — at once. After the enemy's turn — in order:
// its shots one after another (and the hits with them), then everything that moved; the player waits meanwhile.
const AFTER = new Set(['step', 'pass', 'spawn', 'pick', 'miss', 'turn', 'wave', 'charged', 'open']);
function show(evs, enemy) {
  let at = 0, shots = 0, moved = false;
  for (const e of evs) {
    if (enemy) {
      if (e.type === 'eshot') at = 0.12 + 0.16 * shots++;
      else if (!moved && shots && AFTER.has(e.type)) { moved = true; at += 0.2; }
    }
    later.push({ at: time + at, fn: () => {
      view.onEvent(e); sfx[e.type]?.(e);
      if (!seen) return;
      if (e.type === 'hull') seen.hull = e.left;
      if (e.type === 'shield') seen.cells = e.left;
    } });
  }
  if (!enemy) return;
  view.freeze(shots ? 0.12 + 0.16 * shots : 0);
  busy = time + at + (shots ? 0.35 : 0.25);
}
function after() {
  show(fight.events.splice(0), false);
  if (fight.over) { busy = time + 0.9; return; }
  if (!bot && fight.idle()) endAt = time + 0.35;   // nothing left to do: the turn ends by itself
}
function endTurn() {
  if (mode !== 'fight' || waiting() || fight.over) return;
  endAt = 0;
  seen = { hull: fight.hull, cells: fight.shield.cells };
  fight.endTurn();
  show(fight.events.splice(0), true);
  if (fight.over) busy += fight.lost ? 0.9 : 0.6;
}
function tick() {
  for (let i = 0; i < later.length; i++) if (later[i].at <= time) { later[i].fn(); later.splice(i--, 1); }
  if (mode !== 'fight') return;
  hud();
  if (waiting()) return;
  seen = null;
  if (fight.over) { endFight(); return; }
  if (endAt && time >= endAt) { endTurn(); return; }
  if (!bot || time < botAt) return;
  // the bot: its plan for the turn, an action at a time
  if (!botPlan) botPlan = bot(fight).slice();
  botAt = time + 0.22;
  if (!botPlan.length) { botPlan = null; endTurn(); return; }
  const x = botPlan.shift();
  if (x === 'L') fight.leave(); else if (x === 'F') fight.fire(); else if (x === 'A') fight.act(); else fight.move(x);
  after();
}
loop((dt, now) => {
  const t0 = performance.now();
  if (mode !== 'pause') { time += dt; tick(); }
  const live = mode === 'fight' || mode === 'pause';
  view.draw(c, live ? fight : null, mode === 'pause' ? 0 : dt, { time, look: mode === 'map' ? null : lookOf(), idleY: mode === 'home' ? 0.38 : 0.14, turn: mode === 'fight' && !waiting() && !fight.over });
  if (perf) perf.draw(c.ctx, c.W, c.H, c.dpr, 'v' + VERSION);
  const work = performance.now() - t0;
  if (perf) perf.frame(now, work);
  if (mode === 'fight' && quality.watch(now - (loop.prev ?? now), work)) resize();
  loop.prev = now;
});

// ---------- input: a tap on a lane flies there, a tap on the ship's own lane fires; the buttons under the field;
// on a keyboard — the arrows or A and D, the space bar or W fires, S is the maneuver, Enter ends the turn ----------
const can = () => mode === 'fight' && !waiting() && !fight.over && !bot;
function refuse(el) { sfx.no(); if (el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); } }
function doMove(lane) { if (!can()) return; if (fight.move(lane)) after(); else refuse(); }
function doFire() { if (!can()) return; if (fight.fire()) after(); else refuse($('btnFire')); }
function doAct() { if (!can()) return; if (fight.act()) after(); else refuse($('btnAct')); }
function doEnd() { if (can()) endTurn(); }
document.addEventListener('pointerdown', (e) => {
  if (!can() || e.target !== c.cv) return;
  const lane = view.laneAt(e.clientX, e.clientY);
  if (lane < 0) return;
  if (lane === fight.lane) doFire(); else doMove(lane);
});
for (const [id, fn] of [['btnAct', doAct], ['btnFire', doFire], ['btnEnd', doEnd]]) $(id).addEventListener('pointerdown', (e) => { e.preventDefault(); fn(); });
document.addEventListener('contextmenu', (e) => { if (mode === 'fight') e.preventDefault(); });
document.addEventListener('keydown', (e) => {
  if (anySheetOpen()) return;
  if (mode === 'fight') {
    const k = e.code;
    if (k === 'ArrowLeft' || k === 'KeyA') doMove(fight.lane - 1);
    else if (k === 'ArrowRight' || k === 'KeyD') doMove(fight.lane + 1);
    else if (/^Digit[1-5]$/.test(k)) doMove(Number(k[5]) - 1);
    else if (k === 'Space' || k === 'ArrowUp' || k === 'KeyW') { e.preventDefault(); if (!e.repeat) doFire(); }
    else if (k === 'ArrowDown' || k === 'KeyS') { if (!e.repeat) doAct(); }
    else if (k === 'Enter' || k === 'KeyE') { e.preventDefault(); if (!e.repeat) doEnd(); }
    else if (k === 'Escape' || k === 'KeyP') pause();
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
    <p>${t(`m.${id}.d`)}</p><p class="l2">${lvDots(2)} ${t(`m.${id}.2`)}</p>`;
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
function showScreen(id) {
  for (const s of screens) $(s).hidden = s !== id;
  const live = id === null || id === 'pause';
  for (const el of ['hud', 'bar', 'acts']) $(el).hidden = !live;
  $('hint').hidden = !live || progress.fights >= 2 || !!bot;
  if (!live) $('goal').hidden = true;
}
function showHome() {
  mode = 'home'; fight = null; later.length = 0; endAt = 0;   // (nothing of the fight left behind is shown or heard any more)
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
  mode = 'fight'; fight = new Fight(spec); fight.events.length = 0;
  busy = time + 0.4; seen = null; endAt = 0; botPlan = null; botAt = time + 0.6; later.length = 0; shown = {};
  view.clear();
  $('actPic').src = modulePicture(fight.engine.id);
  $('firePic').src = modulePicture(fight.weapon.id);
  $('bar').classList.toggle('boss', spec.type === 'boss' || spec.type === 'elite');
  $('bar').style.visibility = spec.type === 'salvage' ? 'hidden' : '';
  showScreen(null);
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
  showScreen('reward');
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
      more.addEventListener('click', () => { if (R.buyLevel(run, key)) { sfx.buy(); saveRun(); drawYard(); } else shake(more); });
    }
    slots.append(modRow(s.id, { sub: `${t('slot.' + R.slotOf(key))} ${lvDots(s.lvl)}`, text: price ? `→ ${t(`m.${s.id}.2`)}` : t(`m.${s.id}.2`), more }));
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
  mode = 'pause'; showScreen('pause');
}
function resume() { mode = 'fight'; showScreen(null); shown = {}; }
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
on('btnJump', () => { if (can() && fight.leave()) { sfx.jump(); after(); } });
const langs = langSheet({ beforeReload: () => { saveProgress(); saveRun(); } });
const sets = settingsSheet(settings, { save: saveSettings, preview: sfx.tap });
on('btnLang', () => langs.open());
on('btnSet', () => sets.open());
on('btnPauseSet', () => sets.open());
$('hint').innerHTML = ['hint.move', 'hint.fire', 'hint.red'].map((k) => `<span>${t(k)}</span>`).join('');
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
window.__warp = { get mode() { return mode; }, get run() { return run; }, get fight() { return fight; }, get waiting() { return waiting(); }, progress, R, save: saveRun, lanes: LANES, spot: (lane, row = 2) => view.spot(lane, row), cdOf: (e) => L(TUNE[e.id].cd, e.lvl) };
