"""The game in Chromium: pwpy e2e/play.py [game-kit checkout]

- the home screen; play opens the sector's map with nodes to fly to; a node starts its fight;
- a fight is «Ricochet»: a finger put down in the strip under the field and pulled slows time and shows the aim
  line; let go — the ship dashes the opposite way; a cancelled touch is no dash and gives time back; a second finger
  is ignored; a pull let go outside the strip still dashes; the menu stops everything; the first fights show the
  hints; the bot (?bot) fights with every module;
- every kind of enemy is drawn with no errors;
- a run through the real screens (the fights are ended by the check): the reward card installs a module, the
  shipyard sells a repair and a level; the boss leads into the next sector; a reload in the middle goes on from the
  same place; a save of the old duel (0.4) is dropped cleanly; a lost fight shows the card and the next run starts
  clean;
- the field and the strip fit a phone on its side and a tablet.
The shell itself (offline, update, iPhone window, languages) is checked by game-kit's e2e/shell.py.
Screenshots: ~/tmp/e2e/warp/.
"""
import pathlib
import sys

KIT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parents[2] / 'game-kit')
sys.path.insert(0, str(KIT / 'e2e'))
from common import Check, serve, shots, watch_errors  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

GAME = pathlib.Path(__file__).resolve().parents[1]
OUT = shots(GAME)
WIN = '__warp.fight.finish(true)'


def main():
    c = Check('warp: play')
    with sync_playwright() as p, serve(GAME) as base:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True)
        page = ctx.new_page()
        errors = watch_errors(page)
        mode = lambda: page.evaluate('__warp.mode')  # noqa: E731
        ready = lambda: page.wait_for_function('__warp.mode === "fight"', timeout=8000)  # noqa: E731

        def settle(want=None):
            page.wait_for_function('__warp.mode !== "fight"' if not want else f'__warp.mode === "{want}"', timeout=8000)
            page.wait_for_timeout(350)

        cdp = ctx.new_cdp_session(page)

        def touch(kind, pts):   # a real touch: the points still down after the event
            cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [{'x': x, 'y': y, 'id': i} for i, (x, y) in pts]})

        # ---- home, map, a fight ----
        page.goto(base + '/?seed=5')
        page.wait_for_selector('#home:not([hidden])')
        page.wait_for_timeout(400)
        page.screenshot(path=str(OUT / 'home.png'))
        c.ok(page.is_hidden('#btnNew'), 'home: no "new run" button before a run')
        page.click('#btnPlay')
        settle('map')
        page.screenshot(path=str(OUT / 'map.png'))
        c.ok(page.locator('.node.can').count() == 2, 'map: two nodes to fly to at the start')
        c.ok(page.locator('#mapNodes svg line').count() >= 6, 'map: the ways between the nodes are drawn')
        page.click('#mapShip .slot >> nth=0')
        c.ok(page.is_visible('#infoSheet') and 'Blast' in page.inner_text('#infoSheet'), 'map: a tap on a module tells about it')
        page.click('#infoSheet .ob')
        page.click('.node.can >> nth=0')
        ready()
        page.wait_for_timeout(600)
        page.screenshot(path=str(OUT / 'fight.png'))
        c.ok(page.is_visible('#goal') and len(page.inner_text('#goal')) > 5, 'fight: the goal is told')
        c.ok(page.is_visible('#hint') and page.locator('#hint span').count() == 3, 'fight: the first fights show how to play')
        c.ok(page.is_visible('#strip') and page.locator('#charges i.on').count() == 2, 'fight: the strip under the field, two dash charges')
        # enemies that neither move nor fire, to try the controls on
        page.evaluate('(() => { const f = __warp.fight; for (const e of f.foes) { e.still = true; e.hp = e.hpMax = 99; } f.shots.length = 0; f.waves.length = f.wave; })()')
        sx, sy, sw, sh = page.evaluate('__warp.strip()')
        px, py = sx + sw / 2, sy + sh * 0.35
        t0 = page.evaluate('__warp.fight.t')
        touch('touchStart', [(0, (px, py))]); touch('touchMove', [(0, (px + 10, py + 60))])
        page.wait_for_timeout(500)
        dt = page.evaluate('__warp.fight.t') - t0
        c.ok(page.evaluate('__warp.slowed') and dt < 0.15, f'fight: while a finger pulls in the strip, time is slowed ({dt:.2f} s of the fight in 0.5 s)')
        page.screenshot(path=str(OUT / 'aim.png'))
        # a second finger (DevTools cannot lift one finger of two: its pointer is made by hand) is ignored
        page.evaluate("""(() => { const s = document.getElementById('strip'), o = { pointerId: 99, pointerType: 'touch', isPrimary: false, bubbles: true, clientX: 60, clientY: s.getBoundingClientRect().top + 30 };
          s.dispatchEvent(new PointerEvent('pointerdown', o)); s.dispatchEvent(new PointerEvent('pointermove', { ...o, clientX: 20 })); s.dispatchEvent(new PointerEvent('pointerup', o)); })()""")
        c.ok(page.evaluate('!!__warp.aim && __warp.aim.x0 > 100 && !__warp.fight.ship.dash'), 'fight: a second finger is ignored')
        touch('touchEnd', [])
        page.wait_for_timeout(60)
        d = page.evaluate('__warp.fight.ship.dash')
        c.ok(d is not None and d['dy'] < -0.9, 'fight: let go — the ship dashes opposite to the pull (pulled down: up)')
        c.ok(page.locator('#charges i.on').count() == 1, 'fight: the dash took a charge')
        page.wait_for_function('!__warp.fight.ship.dash', timeout=4000)
        charges = page.evaluate('__warp.fight.ship.charges')
        touch('touchStart', [(0, (px, py))]); touch('touchMove', [(0, (px - 40, py + 40))]); touch('touchCancel', [])
        page.wait_for_timeout(100)
        c.ok(not page.evaluate('__warp.aim') and not page.evaluate('__warp.slowed') and not page.evaluate('__warp.fight.ship.dash') and page.evaluate('__warp.fight.ship.charges') >= charges,
             'fight: a cancelled touch is no dash, and time runs again')
        page.wait_for_function('__warp.fight.ship.charges >= 1', timeout=4000)
        page.mouse.move(px, py); page.mouse.down(); page.mouse.move(px, py + 40, steps=3); page.mouse.move(px - 60, sy - 200, steps=4)
        page.mouse.up(); page.wait_for_timeout(60)
        c.ok(page.evaluate('!!__warp.fight.ship.dash'), 'fight: a pull let go outside the strip still dashes')
        page.screenshot(path=str(OUT / 'dash.png'))
        page.click('#btnPause')
        t0 = page.evaluate('__warp.fight.t'); page.wait_for_timeout(400)
        c.ok(mode() == 'pause' and page.evaluate('__warp.fight.t') == t0, 'the menu stops the world')
        page.click('#btnResume')
        page.wait_for_timeout(200)
        c.ok(mode() == 'fight' and page.evaluate('__warp.fight.t') > t0, 'fight: resumed')

        # ---- a run through the screens ----
        seen = set()
        for _ in range(12):
            m = mode()
            seen.add(m)
            if m == 'fight':
                ready(); page.evaluate(WIN); settle()
            elif m == 'reward':
                page.screenshot(path=str(OUT / 'reward.png'))
                want = page.evaluate('__warp.run.offers[0]')
                page.click('#offers button >> nth=0')
                page.wait_for_timeout(300)
                c.ok(want in page.evaluate('Object.values(__warp.run.slots).map((s) => s.id)'), f'reward: {want} is installed')
            elif m == 'map':
                c.ok(page.locator('.node.can').count() >= 1, 'map: a way on')
                page.click('.node.can >> nth=0'); page.wait_for_function('__warp.mode === "fight"')
            elif m == 'yard':
                break
        c.ok(mode() == 'yard' and 'reward' in seen, f'the first sector leads to the shipyard (seen: {sorted(seen)})')
        page.evaluate('__warp.run.scrap = 100; __warp.run.hull = 4; __warp.save()')
        page.reload(); page.wait_for_selector('#home:not([hidden])')
        c.ok(page.is_visible('#btnNew'), 'home: a run is saved — "new run" is offered')
        page.click('#btnNew'); page.wait_for_timeout(200)
        c.ok(mode() == 'home' and page.evaluate('__warp.run.scrap') == 100, 'home: one tap on "new run" does not throw the run away')
        page.wait_for_timeout(3100)
        page.click('#btnPlay'); settle('yard')
        c.ok(page.evaluate('__warp.run.scrap') == 100, 'a reload goes on from the shipyard')
        page.click('#btnRepair'); page.wait_for_timeout(150)
        page.click('#yardSlots .buy >> nth=0'); page.wait_for_timeout(250)
        price = page.evaluate('[__warp.R.PRICE.repair, __warp.R.PRICE.level[2], __warp.R.PRICE.level[3]]')
        c.ok(page.evaluate('[__warp.run.hull, __warp.run.slots.w0.lvl, __warp.run.scrap]') == [5, 2, 100 - price[0] - price[1]], 'shipyard: a repair and a level are bought')
        page.screenshot(path=str(OUT / 'yard.png'))
        left = page.evaluate('__warp.run.scrap')
        page.click('#yardSlots .buy >> nth=0'); page.wait_for_timeout(150)
        c.ok(left < price[2] and page.evaluate('__warp.run.scrap') == left, 'shipyard: nothing is sold for scrap one has not got')
        page.click('#btnBoss'); page.wait_for_function('__warp.mode === "fight" && __warp.fight.type === "boss"')
        page.wait_for_timeout(2500)
        page.screenshot(path=str(OUT / 'boss.png'))
        page.evaluate(WIN); settle('reward')
        c.ok(page.locator('#offers button').count() == 3 and page.evaluate('__warp.run.hull') == 5 + page.evaluate('__warp.R.BOSS_REPAIR'), 'boss: three modules to choose from, the hull patched up')
        page.click('#btnSkip'); settle('map')
        c.ok(page.inner_text('#mapSector').endswith('2/3'), 'the next sector opens')
        page.click('.node.can >> nth=0'); ready()
        page.evaluate('__warp.fight.finish(false)')
        settle('over')
        page.screenshot(path=str(OUT / 'over.png'))
        c.ok(page.inner_text('#overTitle') == 'Ship lost', 'a lost fight shows the card')
        page.click('#btnOverHome'); page.wait_for_selector('#home:not([hidden])')
        c.ok(page.is_hidden('#btnNew') and page.inner_text('#bestN') == '2', 'home: the run is over, the furthest sector is kept')
        # a run saved by the duel (0.4) cannot be played on: it is dropped, play starts a new one
        page.evaluate("localStorage.setItem('warp.run', JSON.stringify({ f: 1, v: { v: 2, seed: 9, phase: 'map', slots: { w0: { id: 'laser', lvl: 2 } }, map: [[]], reactor: 5, missiles: 4 } }))")
        page.reload(); page.wait_for_selector('#home:not([hidden])')
        c.ok(page.is_hidden('#btnNew'), 'home: an old save of the duel is not offered')
        page.click('#btnPlay'); settle('map')
        c.ok(page.evaluate('__warp.run.v') == 3 and page.evaluate('__warp.run.slots.w0.id') == 'blast', 'an old save is dropped: a new run starts')

        # ---- fights by the bot with every module, every kind of enemy drawn ----
        for i, build in enumerate(['spikes.2,arc,thrusters.2,barrier,drones.2,mines', 'blast.3,shrapnel,spring,reflector,capacitor,scope', 'well.3,comet.2,phase,homing.2,repair']):
            page.goto(base + f'/?seed={3 + i}&bot=smart&fight=patrol&depth=5&build={build}')
            page.wait_for_selector('#home:not([hidden])'); page.click('#btnPlay')
            page.wait_for_function('__warp.mode !== "fight" || __warp.fight.t >= 12', timeout=40000)
            page.screenshot(path=str(OUT / f'bot{i}.png'))
            c.ok(page.evaluate('__warp.fight ? __warp.fight.kills > 0 : true'), f'the bot fights with {build}')
        page.goto(base + '/?seed=4&fight=boss&depth=9')
        page.wait_for_selector('#home:not([hidden])'); page.click('#btnPlay')
        ready()
        page.evaluate("""(() => { const f = __warp.fight; let x = 1;
          for (const k of ['midge', 'shooter', 'gunship', 'shieldbearer', 'beamer', 'miner', 'carrier']) { const e = f.addFoe(k, x, 7.5); e.warm = 0; x += 1.15; }
          for (const e of f.foes) { if (e.kind === 'beamer') { e.bx = 0; e.by = 1; e.lock = 1; } if (e.kind === 'shooter') e.tell = 0.3; }
          f.mines.push({ x: 2, y: 10, r: 0.3, mine: false, arm: 0 }, { x: 3, y: 10, r: 0.25, mine: true, arm: 0 }); f.wells.push({ x: 6, y: 10, t: 3 });
          f.shots.push({ x: 4, y: 9, vx: 0, vy: 1, r: 0.16, dmg: 1, mine: false, life: 3 }); })()""")
        page.wait_for_timeout(500)
        page.screenshot(path=str(OUT / 'all.png'))
        for name, vp in [('landscape', {'width': 844, 'height': 390}), ('tablet', {'width': 820, 'height': 1180})]:
            page.set_viewport_size(vp); page.wait_for_timeout(700)
            page.screenshot(path=str(OUT / f'{name}.png'))
            x0, y0 = page.evaluate('__warp.spot(0, 0)'); x1, y1 = page.evaluate('__warp.spot(9, 14)')
            sx, sy, sw, sh = page.evaluate('__warp.strip()')
            c.ok(0 <= x0 < x1 <= vp['width'] and 0 <= y0 < y1 <= sy and sy + sh <= vp['height'], f'{name}: the field and the strip under it are on the screen')
        # (Chrome's note on the touches DevTools makes: they come non-cancelable; not an error of the game)
        errors[:] = [e for e in errors if 'Ignored attempt to cancel a touch' not in e]
        c.ok(not errors, f'no errors on the page ({errors[:3]})')
        b.close()
    c.done()


main()
