# Warp (warp-game)

A space roguelike for a phone: fly from fight to fight across three sectors, as in FTL; the fight goes by turns and
is played with taps. Between the fights the ship is put together out of modules. No ads, works offline. Live at
`https://warp.games.bubas.cc`.

The design and the stages are in the lab's docs (`plans/space-roguelike.md`). Up to 0.1.0 the fight was an arcade one
(a finger dragging the ship); on a phone the finger covered the view, so since 0.2.0 it is turn-based.

## The game

- **A run**: three sectors; in each a map of fights (only forward; the kind of every fight and what it gives are
  shown before the choice), then the shipyard, then the boss. A lost fight ends the run. The run is saved at every
  step; a fight interrupted by closing the game starts again, the same.
- **A fight**: five lanes. The ship stands in one. In its turn it has three points of energy: a step to the next
  lane costs one, a shot one; the engine's maneuver is on a button and recharges. Then the enemy does what it showed
  before the turn — the lanes it will hit are red, with the damage under them. Those who aim bracket the ship: the
  first takes its lane, the next two the lanes beside it, the rest double up on its lane — and a lane no shot will
  hit is always left within two steps (0.2.1: with no way out of damage the fight felt unfair).
- **The ship**: weapon, engine, shield and two auxiliary slots. A module changes what the ship does in its turn,
  never just a number. Levels (1–2) belong to the slots and are bought at the shipyard for scrap: a new module works
  at its slot's level.
- **Health**: whole cells. The shield is full again at every fight, the hull is mended only at the shipyard (and two
  cells after a boss).
- **Fights**: a fleet (waves by the clock), a meteor belt and a chase (last them out), a salvage (leave when you
  dare), an elite, a boss (turrets first, then the core).
- **Controls**: a tap on another lane flies there, a tap on the ship's own lane fires; the maneuver, the fire and the
  end of the turn are also buttons under the field. On a keyboard: the arrows or A and D, the space bar or W fires,
  S is the maneuver, Enter ends the turn, Esc or P pauses.

## Layout

- `public/` — the game, served as it is (no build step):
  - the rules, with no browser in them, a fight's whole state plain data (it can be copied): `base.js` (field,
    seeded generator), `core.js` (a fight), `modules.js` (the ship's modules), `enemies.js`, `encounters.js` (the
    kinds of fights), `run.js` (the run: map, rewards, shipyard), `bot.js` (a player that tries every plan of a turn
    on a copy of the fight, at three skills, and plays whole runs);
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
node --test test/*.test.js         # ~5 s
pwpy e2e/play.py                   # the game in Chromium, screenshots in ~/tmp/e2e/warp/
pwpy ../game-kit/e2e/shell.py .    # the shell: offline, update, iPhone window, 13 languages
node tools/release.mjs --assets    # after adding or removing a file in public/
```

In the address: `?seed=N` — the run's seed; `?bot` or `?bot=mid|novice` — the bot plays the fights;
`?fight=<kind>&depth=N&build=beam.2,ram,nova,drones` — one fight at a depth (4 a sector) with a given ship (a
slot's level after the dot); `?perf` — the strip of frame times.

The numbers of the modules are in `TUNE` (`modules.js`), of the enemies in `enemies.js`, the prices in `run.js`. They
were set with the bot, not by a person. Since 0.2.1 a lane no shot will hit is always left within two steps of the
ship, and the three bots (exact, misjudging a little, a lot) win 12, 12 and 11 runs of twelve: the game may be too easy now;
a run is about 130–160 turns.

## Release

Every change in `public/` needs a new version, or devices stay on the old one:

```sh
node tools/release.mjs X.Y.Z   # version.js, sw.js, package.json and the offline file list
git commit -am "release: X.Y.Z" && git tag vX.Y.Z && git push origin main vX.Y.Z
```
