# Warp (warp-game)

A space roguelike for a phone: fly from fight to fight across three sectors, as in FTL; a fight is a calm duel of
two ships, played with taps and a pause. Between the fights the ship is put together out of modules. No ads, works
offline. Live at `https://warp.games.bubas.cc`.

The design and the stages are in the lab's docs (`plans/space-roguelike.md`). The fight has been rebuilt three times
on the owner's word: 0.1.0 — free flight under a dragging finger (the finger covered the view), 0.2.x — turns on
five lanes (not fun), 0.3.0 — real time on the five lanes (still about dodging); since 0.4.0 — a duel of systems
with a pause, as in FTL: nobody dodges by hand, the fight is about when and where to fire and where the power goes.

## The game

- **A run**: three sectors; in each a map of fights (only forward; the kind of every fight and what it gives are
  shown before the choice), then the shipyard, then the boss. A lost fight ends the run. The run is saved at every
  step; a fight interrupted by closing the game starts again, the same.
- **A fight**: the enemy's ship at the top, the player's at the bottom. Each has four rooms — shield, weapons,
  engine, reactor — and a hull. A weapon charges by itself while it has power; aimed at a room of the enemy it
  fires at every charge, held it keeps its charge. A shield layer stops one shot and comes back a moment later, so
  shots one by one do little and a volley breaks through. A hit takes hull and breaks the room it hit (a broken
  shield holds fewer layers, broken weapons less power, a broken engine dodges less, a broken reactor feeds less);
  rooms mend by themselves. The engine makes shots miss and charges the jump drive: a jump ends any fight but the
  boss — a chase is won by it, elsewhere it is a retreat with nothing gained.
- **Controls**: a tap on a weapon's card, then on a room of the enemy, aims it; a second tap on the picked card
  holds it. The bolt on a card turns the weapon's power on or off; − and + share the reactor between the shield and
  the engine. The round button pauses the fight — aiming and the power still work in the pause (and the settings
  can pause by themselves when a weapon is charged and not aimed). On a keyboard: 1–4 pick a card, Q W E R aim it
  at the shield, weapons, engine, reactor, the space bar pauses, Esc opens the menu.
- **The ship**: three weapon slots, a shield, an engine and two auxiliary slots; the reactor's cells and the
  missiles are bought at the shipyard. A module changes what the ship does, never just a number. Levels (1–3)
  belong to the slots: a new module works at its slot's level; a shield's and an engine's level is also the power
  their room can take.
- **Fights**: a patrol, asteroids (rocks hit both ships), a chase (a stronger ship: charge the jump drive and get
  away), a nebula (no shield holds more than one layer), an elite (carries a module), the boss (more weapons come
  online as its hull goes down).

## Layout

- `public/` — the game, served as it is (no build step):
  - the rules, with no browser in them, in fixed steps from a seed, the whole state plain data: `base.js` (field,
    step, seeded generator), `core.js` (a fight), `modules.js` (the ship's modules), `ships.js` (the enemy's
    ships), `encounters.js` (the kinds of fights), `run.js` (the run: map, rewards, shipyard), `bot.js` (a player of
    three skills — smart: volleys and buttons, mid: fires as soon as charged, lazy: aims once — and of whole runs);
  - `view.js`, `art.js` — drawing a fight; the pictures of the interface; `sounds.js`; `client.js` — screens and
    input; `hubnav.js` — the hub's shared "back" (the same file in every game of the hub);
  - `lang.js` and `lang/<code>.js` — the words in 13 languages;
  - `version.js`, `sw.js` — the version and the offline cache (`tools/release.mjs` writes both);
  - `kit/` — the shell from [game-kit](https://github.com/zxibizz/game-kit). **Not edited here**: change it in
    game-kit and run `tools/kit-sync.mjs`.
- `server/` — Node 22 without dependencies: static files and `/healthz`.
- `test/` — `core.test.js` (a fight, every module), `run.test.js` (the map, the shipyard, whole runs by the bot),
  `kit.test.js` (from game-kit).
- `e2e/play.py` — the game in Chromium; `tools/icons.py` — the icons, drawn by the game's own code.

## Develop

```sh
npm start                          # http://localhost:8080
node --test test/*.test.js         # ~2 s
pwpy e2e/play.py                   # the game in Chromium, screenshots in ~/tmp/e2e/warp/
pwpy ../game-kit/e2e/shell.py .    # the shell: offline, update, iPhone window, 13 languages
node tools/release.mjs --assets    # after adding or removing a file in public/
```

In the address: `?seed=N` — the run's seed; `?bot` or `?bot=mid|lazy` — the bot plays the fights;
`?fight=<kind>&depth=N&build=laser.2,ion,missile,afterburner,hack&reactor=8` — one fight at a depth (4 a sector)
with a given ship (a slot's level after the dot); `?perf` — the strip of frame times.

The numbers of the modules are in `TUNE` (`modules.js`), of the enemy's ships in `ships.js`, the prices in `run.js`.
They were set with the bot, not by a person: of 40 runs the smart bot (volleys, retreats) wins 30, the mid one (fires
as soon as charged) 23, the lazy one (aims once, never touches anything) 10; a won run is 9–12 minutes of fights.

## Release

Every change in `public/` needs a new version, or devices stay on the old one:

```sh
node tools/release.mjs X.Y.Z   # version.js, sw.js, package.json and the offline file list
git commit -am "release: X.Y.Z" && git tag vX.Y.Z && git push origin main vX.Y.Z
```
