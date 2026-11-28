"""The game in Chromium: pwpy e2e/play.py [game-kit checkout]

- the home screen; play opens the sector's map with nodes to fly to; a node starts its fight;
- a fight by turns, with taps: a tap on another lane flies there for energy, a tap on the ship's own lane fires, the
  maneuver button works and recharges, the end of the turn lets the enemy do what it showed; the first fights show
  the hints; pause holds everything; the bot (?bot) fights with no errors, with every module on the ship;
- every kind of enemy is drawn with no errors (all of them put into one fight);
- a run through the real screens (the fights are ended by the check): the reward card installs a module, the
  shipyard sells a level and a repair, the boss leads into the next sector; a reload in the middle goes on from the
  same place; a lost fight shows the card and the next run starts clean;
- the field fits a phone on its side and a tablet.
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
WIN = '__warp.fight.win()'


def main():
    c = Check('warp: play')
    with sync_playwright() as p, serve(GAME) as base:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True)
        page = ctx.new_page()
        errors = watch_errors(page)
        mode = lambda: page.evaluate('__warp.mode')  # noqa: E731
        ready = lambda: page.wait_for_function('__warp.mode === "fight" && !__warp.waiting', timeout=8000)  # noqa: E731

        def settle(want=None):
            page.wait_for_function('__warp.mode !== "fight"' if not want else f'__warp.mode === "{want}"', timeout=8000)
            page.wait_for_timeout(350)

        def tap(lane):
            x, y = page.evaluate(f'__warp.spot({lane})')
            page.mouse.click(x, y)
            page.wait_for_timeout(120)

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
        c.ok(page.is_visible('#infoSheet') and 'Blaster' in page.inner_text('#infoSheet'), 'map: a tap on a module tells about it')
        page.click('#infoSheet .ob')
        page.click('.node.can >> nth=0')
        ready()
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / 'fight.png'))
        c.ok(page.is_visible('#goal') and len(page.inner_text('#goal')) > 5, 'fight: the goal is told')
        c.ok(page.is_visible('#hint') and page.locator('#hint span').count() == 3, 'fight: the first fights show how to play')
        # an empty field with one target, to try the controls on
        page.evaluate('''(() => { const f = __warp.fight; f.enemies = []; f.marks = []; f.type = 'drill'; f.enc = {};
          const e = f.spawn('wreck', 3, 5, { hp: 50, hpMax: 50 }); window.__target = e; })()''')
        lane0 = page.evaluate('__warp.fight.lane')
        tap(lane0)
        c.ok(page.evaluate('__warp.fight.energy') == 3, 'fight: a tap on the own lane with nothing in it does not fire')
        tap(3)
        c.ok(page.evaluate('[__warp.fight.lane, __warp.fight.energy]') == [3, 2], 'fight: a tap on another lane flies there for a point of energy')
        tap(3)
        c.ok(page.evaluate('[__target.hp, __warp.fight.energy]') == [48, 1], 'fight: a tap on the own lane fires')
        page.dispatch_event('#btnFire', 'pointerdown')
        c.ok(page.evaluate('[__target.hp, __warp.fight.energy]') == [46, 0], 'fight: so does the fire button')
        page.dispatch_event('#btnAct', 'pointerdown')
        tap(0)
        c.ok(page.evaluate('[__warp.fight.lane, __warp.fight.energy, __warp.fight.engine.cd > 0]') == [0, 0, True], 'fight: the maneuver (a dash) makes the next move free and recharges')
        page.wait_for_function('__warp.fight.turn === 2 && !__warp.waiting', timeout=4000)
        c.ok(page.evaluate('__warp.fight.energy') == 3, 'fight: with nothing left to do the turn ends by itself')
        page.dispatch_event('#btnEnd', 'pointerdown')
        page.wait_for_function('__warp.fight.turn === 3 && !__warp.waiting', timeout=4000)
        page.click('#btnPause')
        c.ok(mode() == 'pause', 'pause')
        page.click('#btnResume')
        page.keyboard.press('ArrowRight')
        c.ok(mode() == 'fight' and page.evaluate('__warp.fight.lane') == 1, 'fight: resumed; the arrow keys fly too')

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
        c.ok(page.evaluate('[__warp.run.hull, __warp.run.slots.weapon.lvl, __warp.run.scrap]') == [5, 2, 100 - 12 - 60], 'shipyard: a repair and a level are bought')
        page.screenshot(path=str(OUT / 'yard.png'))
        page.click('#yardSlots .buy >> nth=0'); page.wait_for_timeout(150)
        c.ok(page.evaluate('__warp.run.scrap') == 28, 'shipyard: nothing is sold for scrap one has not got')
        page.click('#btnBoss'); page.wait_for_function('__warp.mode === "fight" && __warp.fight.type === "boss"')
        ready(); page.wait_for_timeout(500)
        page.screenshot(path=str(OUT / 'boss.png'))
        page.evaluate(WIN); settle('reward')
        c.ok(page.locator('#offers button').count() == 3 and page.evaluate('__warp.run.hull') == 6, 'boss: three modules to choose from, the hull patched up')
        page.click('#btnSkip'); settle('map')
        c.ok(page.inner_text('#mapSector').endswith('2/3'), 'the next sector opens')
        page.click('.node.can >> nth=0'); ready()
        page.evaluate('(() => { const f = __warp.fight; f.shield.cells = 0; f.hull = 1; f.hitShip(9, { body: true }); })()')
        settle('over')
        page.screenshot(path=str(OUT / 'over.png'))
        c.ok(page.inner_text('#overTitle') == 'Ship lost', 'a lost fight shows the card')
        page.click('#btnOverHome'); page.wait_for_selector('#home:not([hidden])')
        c.ok(page.is_hidden('#btnNew') and page.inner_text('#bestN') == '2', 'home: the run is over, the furthest sector is kept')

        # ---- fights by the bot with every module, every kind of enemy drawn ----
        for i, build in enumerate(['missiles.2,chrono,nova,drones,mines', 'beam.2,ram,mirror,pd,tractor', 'blaster.2,dash.2,accu.2']):
            page.goto(base + f'/?seed={3 + i}&bot=ace&fight=fleet&depth=6&build={build}')
            page.wait_for_selector('#home:not([hidden])'); page.click('#btnPlay')
            page.wait_for_function('__warp.mode !== "fight" || __warp.fight.turn >= 4', timeout=30000)
            page.screenshot(path=str(OUT / f'bot{i}.png'))
            c.ok(page.evaluate('__warp.fight ? __warp.fight.kills : 1') > 0, f'the bot fights with {build}')
        page.goto(base + '/?seed=4&fight=chase&depth=9')
        page.wait_for_selector('#home:not([hidden])'); page.click('#btnPlay')
        ready()
        page.evaluate('''(async () => { const { ENEMIES } = await import('./enemies.js'); const f = __warp.fight; let i = 0;
          for (const k of Object.keys(ENEMIES)) { f.spawn(k, i % 5, 2 + Math.floor(i / 5), { big: true, ore: true }); i++; }
          f.plan(); })()''')
        page.wait_for_timeout(900)
        page.screenshot(path=str(OUT / 'all.png'))
        for name, vp in [('landscape', {'width': 844, 'height': 390}), ('tablet', {'width': 820, 'height': 1180})]:
            page.set_viewport_size(vp); page.wait_for_timeout(700)
            page.screenshot(path=str(OUT / f'{name}.png'))
            x, y = page.evaluate('__warp.spot(4, 6)')
            c.ok(0 < x < vp['width'] and 0 < y < vp['height'], f'{name}: the field is on the screen')
        c.ok(not errors, f'no errors on the page ({errors[:3]})')
        b.close()
    c.done()


main()
