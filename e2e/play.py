"""The game in Chromium: pwpy e2e/play.py [game-kit checkout]

- the home screen; play opens the sector's map with nodes to fly to; a node starts its fight;
- a fight is a duel: a tap on a weapon's card, then on a room of the enemy aims it (it fires at every charge), a
  second tap on the picked card holds it; the bolt turns a weapon off; − and + move the reactor's power; the round
  button pauses the fight and aiming still works in the pause; 1–4 and Q W E R do the same on a keyboard; the menu
  stops everything; the first fights show the hints; the bot (?bot) fights with every module;
- every kind of enemy ship is drawn with no errors;
- a run through the real screens (the fights are ended by the check): the reward card installs a module, the
  shipyard sells a repair, a level, the reactor and missiles; the boss leads into the next sector; a reload in the
  middle goes on from the same place; a lost fight shows the card and the next run starts clean;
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

        def room(name):   # a room of the enemy's ship on the screen
            return page.evaluate(f'__warp.spot(1, "{name}")')

        def tap_room(name):
            x, y = room(name)
            page.mouse.click(x, y)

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
        c.ok(page.is_visible('#infoSheet') and 'Laser' in page.inner_text('#infoSheet'), 'map: a tap on a module tells about it')
        page.click('#infoSheet .ob')
        page.click('.node.can >> nth=0')
        ready()
        page.wait_for_timeout(600)
        page.screenshot(path=str(OUT / 'fight.png'))
        c.ok(page.is_visible('#goal') and len(page.inner_text('#goal')) > 5, 'fight: the goal is told')
        c.ok(page.is_visible('#hint') and page.locator('#hint span').count() == 3, 'fight: the first fights show how to play')
        c.ok(page.locator('.wcard').count() == 2, 'fight: a card for each of the two starting weapons')
        # an enemy that never fires, to try the controls on
        page.evaluate('(() => { const f = __warp.fight; f.foe.weps = []; f.foe.hull = f.foe.hullMax = 99; })()')
        page.click('.wcard[data-i="0"] .aim')
        c.ok(page.evaluate('__warp.sel') == 0, 'fight: a tap on a card picks the weapon')
        tap_room('weapons')
        c.ok(page.evaluate('__warp.fight.me.weps[0].tg') == 'weapons' and page.evaluate('__warp.sel') is None, 'fight: a tap on a room of the enemy aims it there')
        page.wait_for_function('__warp.fight.foe.hull < 99', timeout=15000)
        c.ok(True, 'fight: the aimed weapon fires when charged')
        page.click('.wcard[data-i="0"] .aim'); page.click('.wcard[data-i="0"] .aim')
        c.ok(page.evaluate('__warp.fight.me.weps[0].tg') is None, 'fight: a second tap on the picked card holds the weapon')
        page.click('.pw[data-room="shield"] .dn')
        c.ok(page.evaluate('__warp.fight.me.want.shield') == 1, 'fight: − takes power from the shield')
        page.click('.pw[data-room="shield"] .up')
        c.ok(page.evaluate('__warp.fight.me.want.shield') == 2, 'fight: + gives it back')
        page.click('.wcard[data-i="1"] .bolt')
        c.ok(page.evaluate('__warp.fight.me.weps[1].on') is False, 'fight: the bolt turns a weapon off')
        page.click('.wcard[data-i="1"] .bolt')
        page.click('#btnHold')
        t0 = page.evaluate('__warp.fight.t'); page.wait_for_timeout(400)
        c.ok(page.evaluate('__warp.held') and page.evaluate('__warp.fight.t') == t0, 'the pause button stops the fight')
        page.click('.wcard[data-i="1"] .aim'); tap_room('shield')
        c.ok(page.evaluate('__warp.fight.me.weps[1].tg') == 'shield', 'fight: aiming works in the pause')
        page.screenshot(path=str(OUT / 'held.png'))
        page.click('#btnHold'); page.wait_for_timeout(200)
        c.ok(page.evaluate('__warp.fight.t') > t0, 'fight: it goes on')
        page.keyboard.press('Digit1'); page.keyboard.press('KeyR')
        c.ok(page.evaluate('__warp.fight.me.weps[0].tg') == 'reactor', 'fight: 1 and R aim the first weapon at the reactor')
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
        c.ok(page.evaluate('[__warp.run.hull, __warp.run.slots.w0.lvl, __warp.run.scrap]') == [5, 3, 100 - 2 - 65], 'shipyard: a repair and a level are bought')
        page.click('#btnReactor'); page.wait_for_timeout(150)
        c.ok(page.evaluate('[__warp.run.reactor, __warp.run.scrap]') == [6, 13], 'shipyard: a reactor cell is bought')
        ammo = page.evaluate('__warp.run.missiles')
        page.click('#btnAmmo'); page.wait_for_timeout(150)
        c.ok(page.evaluate('[__warp.run.missiles, __warp.run.scrap]') == [ammo + 3, 3], 'shipyard: missiles are bought')
        page.screenshot(path=str(OUT / 'yard.png'))
        page.click('#yardSlots .buy >> nth=0'); page.wait_for_timeout(150)
        c.ok(page.evaluate('__warp.run.scrap') == 3, 'shipyard: nothing is sold for scrap one has not got')
        page.click('#btnBoss'); page.wait_for_function('__warp.mode === "fight" && __warp.fight.type === "boss"')
        page.wait_for_timeout(2500)
        page.screenshot(path=str(OUT / 'boss.png'))
        page.evaluate(WIN); settle('reward')
        c.ok(page.locator('#offers button').count() == 3 and page.evaluate('__warp.run.hull') == 11, 'boss: three modules to choose from, the hull patched up')
        page.click('#btnSkip'); settle('map')
        c.ok(page.inner_text('#mapSector').endswith('2/3'), 'the next sector opens')
        page.click('.node.can >> nth=0'); ready()
        page.evaluate('__warp.fight.finish(false)')
        settle('over')
        page.screenshot(path=str(OUT / 'over.png'))
        c.ok(page.inner_text('#overTitle') == 'Ship lost', 'a lost fight shows the card')
        page.click('#btnOverHome'); page.wait_for_selector('#home:not([hidden])')
        c.ok(page.is_hidden('#btnNew') and page.inner_text('#bestN') == '2', 'home: the run is over, the furthest sector is kept')

        # ---- fights by the bot with every module, every kind of enemy drawn ----
        for i, build in enumerate(['laser.2,ion,missile,afterburner,cloak,hack', 'beam.2,flak,mirror,warpcore,drone,defense', 'laser,laser.3,bastion,thrusters.3,repair']):
            page.goto(base + f'/?seed={3 + i}&bot=smart&fight=patrol&depth=5&build={build}')
            page.wait_for_selector('#home:not([hidden])'); page.click('#btnPlay')
            page.wait_for_function('__warp.mode !== "fight" || __warp.fight.t >= 15', timeout=40000)
            page.screenshot(path=str(OUT / f'bot{i}.png'))
            c.ok(page.evaluate('__warp.fight ? __warp.fight.foe.hull < __warp.fight.foe.hullMax : true'), f'the bot fights with {build}')
        page.goto(base + '/?seed=4&fight=boss&depth=9')
        page.wait_for_selector('#home:not([hidden])'); page.click('#btnPlay')
        ready()
        for kind in ['scout', 'gunship', 'raider', 'ionizer', 'fortress', 'beamer', 'flakker', 'flagship']:
            page.evaluate(f'(() => {{ const f = __warp.fight; f.setFoe("{kind}"); f.foe.weps.forEach((w) => {{ w.charge = w.cd * 0.7; }}); f.foe.layers = 2; }})()')
            page.wait_for_timeout(120)
        page.evaluate('(() => { const f = __warp.fight; f.shoot(1, 0, "missile", "engine", { dmg: 1 }); f.shoot(0, 1, "laser", "shield", { dmg: 1, wi: 0 }); f.shoot(-1, 1, "rock", "reactor", { dmg: 1 }); })()')
        page.wait_for_timeout(500)
        page.screenshot(path=str(OUT / 'all.png'))
        for name, vp in [('landscape', {'width': 844, 'height': 390}), ('tablet', {'width': 820, 'height': 1180})]:
            page.set_viewport_size(vp); page.wait_for_timeout(700)
            page.screenshot(path=str(OUT / f'{name}.png'))
            x, y = page.evaluate('__warp.spot(1, "shield")')
            x2, y2 = page.evaluate('__warp.spot(0, "engine")')
            c.ok(0 < x < vp['width'] and 0 < y < vp['height'] and 0 < x2 < vp['width'] and 0 < y2 < vp['height'], f'{name}: both ships are on the screen')
        c.ok(not errors, f'no errors on the page ({errors[:3]})')
        b.close()
    c.done()


main()
