"""The game in Chromium: pwpy e2e/play.py [game-kit checkout]

- the home screen; play opens the sector's map with nodes to fly to; a node starts its fight;
- in a fight a drag moves the ship as far as the finger, the maneuver button works and recharges, pause stops the
  world; the bot (?bot) fights for a while with no errors, with every module on the ship;
- every kind of enemy, shot and line is drawn with no errors (all of them put into one fight);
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

        def settle(want=None):
            page.wait_for_function('__warp.mode !== "fight"' if not want else f'__warp.mode === "{want}"', timeout=8000)
            page.wait_for_timeout(350)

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
        page.wait_for_function('__warp.mode === "fight"')
        page.wait_for_timeout(700)
        c.ok(page.is_visible('#goal') and len(page.inner_text('#goal')) > 5, 'fight: the goal is told')
        x0, y0 = page.evaluate('[__warp.fight.ship.x, __warp.fight.ship.y]')
        page.mouse.move(150, 600); page.mouse.down(); page.mouse.move(210, 560, steps=4)
        page.wait_for_timeout(250)
        x1, y1 = page.evaluate('[__warp.fight.ship.x, __warp.fight.ship.y]')
        unit = page.evaluate('__warp.unit')
        c.ok(abs((x1 - x0) - 60 / unit) < 0.05 and abs((y1 - y0) - 40 / unit) < 0.05, f'fight: the ship moves as far as the finger ({x1 - x0:.2f}, {y1 - y0:.2f} units for 60, 40 px)')
        page.mouse.up()
        page.dispatch_event('#btnAct', 'pointerdown')
        page.wait_for_timeout(200)
        c.ok(page.evaluate('__warp.fight.ship.engine.cd') > 0, 'fight: the maneuver button fires the engine')
        page.screenshot(path=str(OUT / 'fight.png'))
        page.click('#btnPause')
        t0 = page.evaluate('__warp.fight.t'); page.wait_for_timeout(400)
        c.ok(mode() == 'pause' and page.evaluate('__warp.fight.t') == t0, 'pause stops the world')
        page.click('#btnResume')
        page.keyboard.press('Space')
        c.ok(mode() == 'fight', 'fight: resumed')

        # ---- a run through the screens ----
        seen = set()
        for _ in range(12):
            m = mode()
            seen.add(m)
            if m == 'fight':
                page.evaluate(WIN); settle()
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
        page.wait_for_timeout(5000)
        page.screenshot(path=str(OUT / 'boss.png'))
        page.evaluate(WIN); settle('reward')
        c.ok(page.locator('#offers button').count() == 3 and page.evaluate('__warp.run.hull') == 6, 'boss: three modules to choose from, the hull patched up')
        page.click('#btnSkip'); settle('map')
        c.ok(page.inner_text('#mapSector').endswith('2/3'), 'the next sector opens')
        page.click('.node.can >> nth=0'); page.wait_for_function('__warp.mode === "fight"')
        page.evaluate('(() => { const f = __warp.fight; f.ship.shield.cells = 0; f.ship.inv = 0; f.hitShip(99, "body"); })()')
        settle('over')
        page.screenshot(path=str(OUT / 'over.png'))
        c.ok(page.inner_text('#overTitle') == 'Ship lost', 'a lost fight shows the card')
        page.click('#btnOverHome'); page.wait_for_selector('#home:not([hidden])')
        c.ok(page.is_hidden('#btnNew') and page.inner_text('#bestN') == '2', 'home: the run is over, the furthest sector is kept')

        # ---- a fight by the bot with every module, every kind of enemy drawn ----
        page.goto(base + '/?seed=3&bot=ace&fight=fleet&depth=6&build=missiles.2,chrono,nova,drones,mines')
        page.wait_for_selector('#home:not([hidden])'); page.click('#btnPlay')
        page.wait_for_timeout(7000)
        page.screenshot(path=str(OUT / 'bot.png'))
        c.ok(mode() == 'fight' and page.evaluate('__warp.fight.kills') > 0, 'the bot fights')
        for i, build in enumerate(['beam.2,ram,mirror,pd,tractor', 'blaster.2,dash.2,accu.2']):
            page.goto(base + f'/?seed=4&bot=mid&fight=elite&depth=9&build={build}')
            page.wait_for_selector('#home:not([hidden])'); page.click('#btnPlay')
            page.wait_for_timeout(1500)
            page.evaluate('''(async () => { const { ENEMIES } = await import('./enemies.js'); const f = __warp.fight; let i = 0;
              for (const k of Object.keys(ENEMIES)) { const x = 1 + (i % 5) * 1.7, y = 7 + Math.floor(i / 5) * 2.2; f.spawn(k, x, y, { sx: x, sy: y, size: 3, ore: true }); i++; }
              f.laser(2, 0.4, 0.8, 0.3, null); f.act(); })()''')
            page.wait_for_timeout(1300)
            page.screenshot(path=str(OUT / f'all{i}.png'))
        for name, vp in [('landscape', {'width': 844, 'height': 390}), ('tablet', {'width': 820, 'height': 1180})]:
            page.set_viewport_size(vp); page.wait_for_timeout(700)
            page.screenshot(path=str(OUT / f'{name}.png'))
            c.ok(page.evaluate('__warp.unit') > 10, f'{name}: the field is laid out')
        c.ok(not errors, f'no errors on the page ({errors[:3]})')
        b.close()
    c.done()


main()
