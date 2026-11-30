# Warp (warp-game)

A space roguelike for a phone: fly from fight to fight across three sectors; a fight is «Ricochet» — the ship is the
shell: pull in the strip under the field, let go, and it dashes the other way, bouncing off the edges and ramming
everything on its way. Between the fights the ship is put together out of modules. No ads, works offline. Live at
`https://warp.games.bubas.cc`.

The design and the stages are in the lab's docs (`plans/space-roguelike.md`). The fight has been rebuilt four times
on the owner's word: 0.1.0 — free flight under a dragging finger (the finger covered the view), 0.2.x — turns on
five lanes (not fun), 0.3.0 — real time on the five lanes (still about dodging), 0.4.0 — a duel of systems with a
pause, as in FTL (too simple, nothing of its own); since 0.5.0 — «Ricochet»: the finger never is over the field, and
the question of every moment is not where to dodge but where to ram from.

## The game

- **A run**: three sectors; in each a map of fights (only forward; the kind of every fight and what it gives are
  shown before the choice), then the shipyard, then the boss. A lost fight ends the run. The run is saved at every
  step; a fight interrupted by closing the game starts again, the same.
- **A fight**: the field (9 × 14) above, the strip under it. A finger put down in the strip and pulled slows time
  tenfold and shows the aim line (one bounce ahead at first); let go — the ship dashes opposite to the pull, as far
  as it was pulled, bounces off the edges, the rocks and the enemies that survive the ram, and rams everything on
  its way. Nothing hurts it in a dash; after one it drifts and slows down, and that is when the enemies' few, slow,
  announced threats find it (a ring before a shot, a dashed line before a beam). Dashes are charges (two at first)
  that come back one by one. The hull (8) is the run's: repaired at the shipyard, a little by a beaten boss and by
  the repair bots after a won fight.
- **Enemies**: a midge rams; a shooter and a gunship shoot slow shots after a ring; a shieldbearer has a shield in
  front that turns after the ship — ram it from the side or the back; a beamer locks a line, then burns along it; a
  miner leaves mines (a dash sets a mine off harmlessly and the blast hurts the enemies near it); a carrier lets out
  midges; the flagship (the boss) has a ring of shield with one gap that turns.
- **Fights**: a patrol (waves), asteroids (rocks to bounce off; ore gives scrap), a swarm (midges, carriers), a
  minefield, an elite (carries a module), the boss.
- **Controls**: only the strip (a mouse drag in it on a computer); the finger may slide out of it while pulling, a
  release anywhere dashes; a cancelled touch is no dash; a second finger is ignored. The round button (or the space
  bar, Esc) pauses.
- **The ship**: two weapon slots (what a ram, a bounce, the end of a dash do), an engine (how it dashes), a shield
  (how it takes a hit) and two auxiliaries. A module changes what a dash does (the thrusters alone are mostly
  numbers). Levels (1–3)
  belong to the slots: a new module works at its slot's level.

## Layout

- `public/` — the game, served as it is (no build step):
  - the rules, with no browser in them, in fixed steps from a seed, only + − × ÷ and `Math.sqrt` (the same bits on
    every device; no `**`, no trigonometry), the whole state plain data: `base.js` (field, step, seeded generator, vectors), `core.js` (a
    fight: the dash and its tracer — the aim line is the same tracer — and the damage), `modules.js` (the ship's
    modules), `enemies.js` (the enemies), `encounters.js` (the kinds of fights and their waves), `run.js` (the run:
    map, rewards, shipyard); `bot.js` — a player (not part of the rules: it may use trigonometry) that aims through
    the tracer with a hand of its own, three skills, and plays whole runs;
  - `view.js`, `art.js` — drawing a fight; the pictures of the interface; `sounds.js`; `client.js` — screens and
    input; `hubnav.js` — the hub's shared "back" (the same file in every game of the hub);
  - `lang.js` and `lang/<code>.js` — the words in 13 languages;
  - `version.js`, `sw.js` — the version and the offline cache (`tools/release.mjs` writes both);
  - `kit/` — the shell from [game-kit](https://github.com/zxibizz/game-kit). **Not edited here**: change it in
    game-kit and run `tools/kit-sync.mjs`.
- `server/` — Node 22 without dependencies: static files and `/healthz`.
- `test/` — `core.test.js` (the dash, the aim line against the dash, the enemies, every kind of fight, every
  module), `run.test.js` (the map, the shipyard, whole runs by the bot, the words),
  `kit.test.js` (from game-kit).
- `e2e/play.py` — the game in Chromium; `tools/icons.py` — the icons, drawn by the game's own code.

## Develop

```sh
npm start                          # http://localhost:8080
node --test test/*.test.js         # ~6 s
pwpy e2e/play.py                   # the game in Chromium, screenshots in ~/tmp/e2e/warp/
pwpy ../game-kit/e2e/shell.py .    # the shell: offline, update, iPhone window, 13 languages
node tools/release.mjs --assets    # after adding or removing a file in public/
```

In the address: `?seed=N` — the run's seed; `?bot` or `?bot=mid|lazy` — the bot plays the fights;
`?fight=<kind>&depth=N&build=spikes.2,arc,thrusters.2,barrier,drones` — one fight at a depth (4 a sector) with a
given ship (a slot's level after the dot); `?perf` — the strip of frame times.

The numbers of the modules are in `TUNE` (`modules.js`), of the enemies in `enemies.js`, of the waves in
`encounters.js`, the prices in `run.js`. They were set with the bot, not by a person (`~/tmp/ricochet/runs.mjs` on
claude-vm): of 40 runs the smart bot (48 directions × 3 pulls, a 2° hand, dodges by dashing) wins 33, the mid one
(24 × 2, a 7° hand, dashes whenever it can) 18, the lazy one (dashes straight at the nearest enemy) 2; a won run is
6–10 minutes of fights, a fight 28 s (smart) to 51 s (mid).

## Release

Every change in `public/` needs a new version, or devices stay on the old one:

```sh
node tools/release.mjs X.Y.Z   # version.js, sw.js, package.json and the offline file list
git commit -am "release: X.Y.Z" && git tag vX.Y.Z && git push origin main vX.Y.Z
```
