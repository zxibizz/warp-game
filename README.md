# Warp (warp-game)

A space roguelike for a phone: fly from fight to fight across three sectors, as in FTL; the fight is an arcade one on
five lanes. Between the fights the ship is put together out of modules. No ads, works offline. Live at
`https://warp.games.bubas.cc`.

The design and the stages are in the lab's docs (`plans/space-roguelike.md`). The fight has been rebuilt twice on the
owner's word: 0.1.0 — free flight under a dragging finger (the finger covered the view), 0.2.x — turns on five lanes
(not fun), since 0.3.0 — real time on the five lanes.

## The game

- **A run**: three sectors; in each a map of fights (only forward; the kind of every fight and what it gives are
  shown before the choice), then the shipyard, then the boss. A lost fight ends the run. The run is saved at every
  step; a fight interrupted by closing the game starts again, the same.
- **A fight**: five lanes. The ship stands in one and fires up it by itself. The enemy's ships hold the two top rows
  and fire down their own lanes; one about to fire is ringed in red a moment before. A lane about to be swept by a
  line of fire lights up first. Rocks, mines, gnats and kamikazes fly down their lanes.
- **The ship**: weapon, engine, shield and two auxiliary slots. A module changes what the ship does, never just a
  number. Levels (1–2) belong to the slots and are bought at the shipyard for scrap: a new module works at its slot's
  level.
- **Health**: whole cells. The shield's come back during a fight, the hull is mended only at the shipyard (and two
  cells after a boss).
- **Fights**: a fleet (waves), a meteor belt and a chase (last them out), a salvage (leave when you dare), an elite,
  a boss (turrets first, then the core).
- **Controls**: a finger on the strip under the field (or anywhere) puts the ship into the lane above it, a lane at a
  time; a second finger, the round button by the pause or the space bar is the maneuver. On a keyboard: the arrows or
  A and D step, Esc or P pauses.

## Layout

- `public/` — the game, served as it is (no build step):
  - the rules, with no browser in them, in fixed steps from a seed, the whole state plain data: `base.js` (field,
    step, seeded generator), `core.js` (a fight), `modules.js` (the ship's modules), `enemies.js`, `encounters.js`
    (the kinds of fights), `run.js` (the run: map, rewards, shipyard), `bot.js` (a pilot of three skills — how late it
    sees a shot and how fast it steps — and a player of whole runs);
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

In the address: `?seed=N` — the run's seed; `?bot` or `?bot=mid|novice` — the bot plays the fights;
`?fight=<kind>&depth=N&build=beam.2,ram,nova,drones` — one fight at a depth (4 a sector) with a given ship (a
slot's level after the dot); `?perf` — the strip of frame times.

The numbers of the modules are in `TUNE` (`modules.js`), of the enemies in `enemies.js`, the prices in `run.js`. They
were set with the bot, not by a person: all three bots (seeing a shot after 0.05, 0.22 and 0.4 s) win ten runs of ten,
so the game may be easy for a quick player; a run is about 8–9 minutes of fights.

## Release

Every change in `public/` needs a new version, or devices stay on the old one:

```sh
node tools/release.mjs X.Y.Z   # version.js, sw.js, package.json and the offline file list
git commit -am "release: X.Y.Z" && git tag vX.Y.Z && git push origin main vX.Y.Z
```
