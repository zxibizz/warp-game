# Warp (warp-game)

A space roguelike for a phone: fly from fight to fight across three sectors, as in FTL, but the fight is an arcade
one for a single finger. The ship fires by itself; the player steers, has one maneuver, and between the fights puts
the ship together out of modules. No ads, works offline. Live at `https://warp.games.bubas.cc`.

The design and the stages are in the lab's docs (`plans/space-roguelike.md`); this is stage 1.

## The game

- **A run**: three sectors; in each a map of fights (only forward; the kind of every fight and what it gives are
  shown before the choice), then the shipyard, then the boss. A lost fight ends the run. The run is saved at every
  step; a fight interrupted by closing the game starts again, the same.
- **The ship**: weapon, engine, shield and two auxiliary slots. A module changes what the ship does, never just a
  number. Levels (1–2) belong to the slots and are bought at the shipyard for scrap: a new module works at its slot's
  level.
- **Health**: whole cells. The shield's come back during a fight, the hull's only at the shipyard (and two after a
  boss).
- **Fights**: a fleet, a meteor belt, a chase, a salvage (leave when you dare), an elite, a boss.
- **Controls**: a finger anywhere drags the ship one to one; a second finger, the round button or the space bar is
  the maneuver; arrows or WASD on a keyboard, Esc or P pauses.

## Layout

- `public/` — the game, served as it is (no build step):
  - the rules, with no browser in them: `base.js` (field, step, seeded generator), `core.js` (a fight),
    `modules.js` (the ship's modules), `enemies.js`, `encounters.js` (the kinds of fights), `run.js` (the run: map,
    rewards, shipyard), `bot.js` (a pilot of three skills and a player of whole runs);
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
node --test test/*.test.js         # ~25 s
pwpy e2e/play.py                   # the game in Chromium, screenshots in ~/tmp/e2e/warp/
pwpy ../game-kit/e2e/shell.py .    # the shell: offline, update, iPhone window, 13 languages
node tools/release.mjs --assets    # after adding or removing a file in public/
```

In the address: `?seed=N` — the run's seed; `?bot` or `?bot=mid|novice` — the bot flies the fights;
`?fight=<kind>&depth=N&build=beam.2,ram,nova,drones` — one fight at a depth (4 a sector) with a given ship (a
slot's level after the dot); `?perf` — the strip of frame times.

The numbers of the modules are in `TUNE` (`modules.js`), of the enemies in `enemies.js`, the prices in `run.js`. They
were set with the bot, not by a person on a phone: the first sector is flown through by the clumsy bot nearly always,
a whole run by the ace in about 8 of 10.

## Release

Every change in `public/` needs a new version, or devices stay on the old one:

```sh
node tools/release.mjs X.Y.Z   # version.js, sw.js, package.json and the offline file list
git commit -am "release: X.Y.Z" && git tag vX.Y.Z && git push origin main vX.Y.Z
```
