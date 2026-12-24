# Pushminer: working on it

A bulldozer, a cave full of coins, and a hole to push them into. TypeScript,
Vite, and WebGPU through
[artshape-render](https://github.com/onion2k/artshape-render). The README says
what the game is and how it is put together; this file says how to change it
without breaking it.

## Commands

    npm run dev            the game at http://localhost:5194
    npm run check:quick    formatting, types, lint, unit tests (the pre-commit hook; ~15 s)
    npm run check          all of it: check:quick, fuzz, determinism, drone gate, balance gate, physics bench, budgets, smoke (~4 min)
    npm test               unit tests (Vitest, test/)
    npm run fuzz           the game played at random, rules checked (scripts/fuzz.ts)
    npm run fuzz -- --seed N           one failing seed again, with what led up to it
    npm run determinism    the same seed played twice, hashed, to catch chance not from the seed
    npm run leaks          an hour of play, watching what must stay bounded (20 min of it in check)
    npm run sim:check      the drones held to scripts/sim-baseline.json
    npm run balance        the whole game played through by the autopilot: cave times, purchases, bank
    npm run balance:check  the first two caves' pacing held to scripts/balance-baseline.json
    npm run bench          the physics' frame time held to scripts/bench-baseline.json
    npm run budgets        each cave's terrain size and build time, and the nav's rebuild, held to scripts/budgets-baseline.json
    npm run smoke -- smoke/budgets.spec.ts   each cave's swap and frame in the page, held the same way
    npm run smoke          the game in headless Chromium on the real GPU (Playwright, smoke/)
    npm run look           the scenes held to the pictures in smoke/screens
    npm run look:update    the pictures written again, after a change meant to alter them

`--update` on `sim:check`, `balance:check`, `bench` or `budgets` writes a new baseline (`BUDGETS_UPDATE=1` for the page's swap), and
`npm run look:update` writes the pictures again. Only do that when a change is
meant to move the figures or alter the picture, and say so in the commit. Look
at every picture you write; a baseline updated without being looked at holds
the game to whatever it happened to draw that day.

## How the code is laid out

- `src/game.ts` is the game without the picture: everything that happens in
  the cave, a step at a time. It tells what happened through `GameEvents`,
  and knows nothing of the renderer, the page or the sound.
- `src/main.ts` is the page. It turns those events into particles, sound and
  words, and draws the frame. There is no game logic here; if a change needs
  some, it goes in `game.ts` or a module of its own. A `Game` is one cave: on
  `caveLeft` the page swaps (`enter` in `main.ts`) to the next cave's game,
  static scene, track marks and camera, in the dark, timed and logged as
  `swap <id> <ms>`. What the minimap shows, and where, is `src/minimap.ts`'s; `hud.ts` only draws it.
- Currents and drains: a current (`CurrentSpec`, in `caves.ts`) winds along a `course` of points, each `[x, y, width]`,
  and `courseOf` in `src/currents.ts` is the one line everything reads: the physics (`currentBelts`, short straight belts
  in the world's belt list, running from the start), nav, the map, the picture (`src/river.ts`) and what is placed clear
  of it. Nothing else works out a river's line for itself. It starts in the rock, turns 60° or more in all, and no bend is
  tighter than 1.1 of its width, or what it carries jams on the inside. One to a hole is a drop-off
  for the nav, one that ends in a drain is not (`nav.onDrain`), and the foreman
  and the autopilot skip coins on any. A drain (`cave.drains`, `drainOf` in
  `src/currents.ts`) is a hole the world lists **after** `cave.holes`: the hole
  index `collect` is handed tells them apart, `Game.collect` loses what goes
  down one (`save.drained`, the `drained` event) and looks at the way out's
  share again, since the bank has not moved. A drain is never in `cave.holes`:
  nav, the foreman, the autopilot, the tally and the minimap's holes read that
  as where to deliver. Routes are content, and `npm run caves:map` draws them.
- Rock is three tiles thick or it is floor: `withoutSpikes` (`cave.ts`) takes off the prongs and loose rocks left between
  the pieces a cave is carved from, which stopped the machine dead in the open. A pillar or a row meant to be thin is a
  `rock: true` rect in the spec, at least two tiles each way, with room for the machine between it and the wall: a gap
  narrower than the machine with room on both sides of it is a trap. `test/spikes.test.ts`.
- Heaps are laid asleep, not dropped: `layPile` (`src/pile.ts`) stands each coin in the hollow of three below, up to
  `PILE_LAYERS` deep, so nothing hangs. The physics never wakes a body for losing what it lay on, so `src/footing.ts`
  does, and what moves one by hand wakes what lay against it (the fuzzer's `hanging` rule).
- A side room (`shortCut`, `caves.ts`) has a wall at each end, since the machine only pushes; its loot is banked against
  the walls standing and shoved out of one that falls (`src/rooms.ts`, chambers' doors too).
- `src/ledger.ts` is the ledger, headless: `held(spec)`, `rowOf(game)` (taken,
  toll, drained, left, finds and three marks, for the cave being played at any
  moment), the row `Game.leave` hands `Economy.moveOn` (`save.ledger`, a row a cave
  left, never the last), and the words the card and the panel say. Never a clock.
- `src/debug.ts` is `window.pushminer`, the test API. `src/invariants.ts` lists
  the rules that must always hold.
- Content (heaps, walls, barrels, lamps, the way in and the way out) is
  built from a `CaveSpec` by `cave.ts`; the seven specs, the run, are in
  `caves.ts`. Prices and the save live in `economy.ts`. A cave with a way out has
  a toll (`tollOf`: `TOLL_SHARE`, four tenths, of its heaps, to the nearest
  hundred; none for the last cave): `TOLL_TAKE`, half, of every coin banked in it goes to the toll
  until it is paid (whole coins: an odd value's odd coin goes to the toll when the lifetime haul is even and
  to the bank when odd, so single coins alternate), and the rest raises `bank` (`save.toll` is what has been paid,
  `Economy.owed()` what is left, `save.banked` still takes every coin). The way
  out opens when the toll is paid or at `CLEAR_SHARE` banked, so a player is never
  stranded: a cutting of rock at the far end, solid until then, through which the
  dozer drives into the next cave. Nothing in the game is timed. The way-out check
  in `Game.step` watches `save.banked`, since the toll may leave `bank` where it was;
  a save that arrives with its toll paid and the way out shut waits for the next
  coin. `Economy.grant` puts money straight in the bank (the test API's `deposit` uses it; the fuzzer's
  `deposit`s go through the toll, to play it). Tests start paid: `PAID` in `test/helpers.ts`
  (`saveIn`) and `smoke/pushminer.ts`; a test of the toll gives `toll: 0`.
  The page fades to black by `game.darkness()`, which is by position.

A new or redrawn map is held to `test/caves.test.ts`, above all that a disc 9.8 wide gets from the way in to every
pile and out by the way out (`test/width.ts`; reach by tiles passes a way narrower than the machine).

## Model features

What to copy the shape of, when building something new:

- **In the cave:** barrels, geodes, walls, hidden chambers and lamps. Each has
  its unit tests in `test/`, a step in `smoke/progress.spec.ts`, a fuzzer
  action and a picture. A geode (`GEODE_KIND`, `src/geode-stones.ts`, tests in
  `test/geode-stones.test.ts`: 'geode' is also a biome) is the model for a new
  body kind that is `NO_SOURCE` and spawns others: it needs `spawn…`/`remove…`/
  `…Record` in `stock.ts`, a `capacityOf` entry, a case in `Stock.collect` and
  `Game.collect`, a place in `scene-dynamic.ts` and a source of its own, last.
- **A workshop action worked by a button:** the scoop (`src/scoop.ts`,
  `test/scoop.test.ts`, `test/slow/`), through the horn's road end to end: a key
  in `input.ts`, `Controls` into `Game.step`, a pad button in `hud.ts` and
  `index.html`, an event, a fuzzer action, smoke steps and pictures. Fitted in
  the blade's place (`save.fitted`, `fit:` rows, `test/refit.test.ts`), only the
  blade breaks walls and chambers (`breaks` in `impacts.ts`); a refit sets its
  load down. What it holds is `world.carried`, which the physics leaves alone: a
  new thing that reads bodies skips it, as the foreman, autopilot, horn and map do.
- **What the machine pushes with:** the blade's pieces or the bucket's
  (`bladePieces`, `bucketPieces` in `dozer.ts`), chosen by `DozerSpec.bucket`.
  The physics pushes with them and the picture is drawn from them, so what
  is seen is what is felt; a shape for one is a shape for both.
- **Currents and drains:** `test/course.test.ts` (the line, and the belts laid along it), `test/river.test.ts` (what is
  drawn is what carries), `test/currents.test.ts` (every cave's routes held
  clear of what stands in it, how far each winds, and one cave of each ending played),
  `test/slow/currents.test.ts` (every cave played), a step in
  `smoke/progress.spec.ts` for each ending, the fuzzer actions `onto a current`
  and `down the drain`, and pictures `current-water`, `current-lava`,
  `current-ice` and `drain`. The lamps and geodes are placed clear of them; barrels are
  placed by hand, in the spec. How each flow looks is `FLOW_LOOK` in
  `src/currents.ts`, drawn by artshape-render's flow kinds from the game's
  clock (`renderer.time = game.t`), at `RIDE` of the current's speed.
- **The collar round a hole:** `src/collar.ts`, what tells a hole from a drain: every one of `cave.holes` has one and no
  drain does. It is only drawn, so it stops at the physics' own edge and is flush, under the track marks (`LIFT`, 0.04),
  and its arrows are cut into its plates and not laid on them, or they flicker. A river's way in is left open by
  `gateOf`, from the river as it is drawn. `test/collar.test.ts`, pictures `hole` and `hole-and-drain`.
- **How a thing is drawn:** its shape, what it is made of and where it stands are three files. A shape is a mesh about
  its own middle (`treasure.ts`, `drum.ts`, `masonry.ts`, `plants.ts`), what it is made of is a `GroupSurface` from
  `src/materials.ts` with its fine grain from `src/surfaces.ts`, and `scene-static.ts`, `scene-dynamic.ts` or
  `dressing.ts` puts it down. Everything drawn has `lit`, or it shines in the dark: it is seen only as far as a lamp
  reaches, but for gold and cut stones, which keep a little. Each triangle has its corners to itself (`separate`), or
  what is out of sight changes what is in it. A picture of its own in `smoke/look.spec.ts`; `treasure` is the closest.
- **A part for a machine:** `src/machine-parts.ts` is the shelf, a slot at a time, and `BUILDS` in `machine.ts` says which
  parts each machine is. A part keeps inside `ENVELOPE`, touches what it stands on and gives its sockets (where a lens or
  the stack is). `test/machine-parts.test.ts` puts every part in every build that takes it, so a new one is held at once.
  The blade and the bucket are `machine-tools.ts`, drawn from the pieces the physics pushes with.
- **What the air is full of:** a burst is a description from `src/effects.ts`, and what a machine leaves behind it is
  `src/wake.ts`; `main.ts` throws both. They move only in a frame that is drawn, so a picture of one steps a frame at a
  time, with `look` before each. They are cleared when the cave changes.
- **What a slower machine gives up:** `src/quality.ts`, a step at a time, `?quality=0`…`6` to choose one, `?coins=0`…`3` for
  the coins alone. A new effect that costs a frame goes on a step, and `smoke/quality.spec.ts` holds that going down and
  up again gives the same picture. The most a frame may be is measured at `coins: 0`.
- **Lamps:** where they stand is `cave.ts`'s, how strong they are `lampPower`'s (`src/lamps.ts`): stronger where they stand
  further apart, held by the share of each cave's floor left dark (`test/lamps.test.ts`).
- **Belts and barrels in a pile:** a belt is 11 wide, from the middle of a pile to a hole, and a barrel stands behind
  each pile. `Barrels.update` is handed a `WayOut` (from a point, the way along the floor, or null), which `Game` takes
  from `nav.toHole`: with one, coins and gems are thrown along it, with none every way. The autopilot lights them too.
- **The player's right of way:** `src/right-of-way.ts` says what road the player's machine is on (with a load, or a
  raised scoop's, the way to the hole; else two seconds of where it is going; none once parked) and the drive that gets a
  drone off it. `Game.step` works it out once a frame and hands it over in `Traffic`, as `scripts/simulate.ts` does;
  `Bot.giveWay` minds it before all else. `separate` gives the whole of an overlap to the drone, so the player shoves it
  aside at no cost, and shares only what rock leaves over. Tests in `test/right-of-way.test.ts` and `test/dozer.test.ts`.
- **What a drone goes for:** `Foreman.choose` in `src/tools.ts` tries 64 coins and rates each by the worth its blade would
  gather down the way, over the seconds the trip takes, and hands back the best that can be got behind. It is handed the
  player, to count the heap by it for less; the hauling player's own foreman in `scripts/simulate.ts` is not. That player
  chooses as the drones do, so compare `--drones 3` with `--drones 0` from the same code, never across a change to the
  choosing. Tests in `test/foreman.test.ts`.
- **The ledger:** the model for a figure the page shows from a headless module:
  `src/ledger.ts` works out the row, the card's bar and the panel's words
  (`cardOf`, `ledgerOf`), `hud.ts` only draws them, `test/ledger.test.ts` holds the
  figures, `smoke/look.spec.ts` holds the panel's words beside its picture
  (`LEDGER_SAYS`). The fuzzer hands money over with `grant`, not `deposit`, so
  that what a cave "took" stays what was banked in it.
- **Tools:** the fuzzer (`scripts/fuzzer.ts`) and the drone gate
  (`scripts/sim-check.ts`). Each has unit tests of its own working parts.
- **Test helpers:** `withSeed` in `test/helpers.ts` for chance from a seed,
  and `memoryStore` in `src/economy.ts` for a save that is not the player's.
- **Gate tolerances:** the drone gate allows a quarter of the figure, or a
  slack of up to two, 5% on what is banked, and 15% on what the hauling player delivers (`npm run sim -- --player haul`,
  a model player blind to the drones: set `--drones 3` against `--drones 0` for what they cost the player); the balance gate a fifth on minutes and purchases and
  15% on the bank; the bench a fifth and 0.05 ms. A swing on 8 seeds is
  checked on another 8 with `npm run sim -- --cave <id> --seeds 9-16`.

## Rules for the code

- **No tight coupling.** A module takes what it needs as arguments or
  options. It does not import game state, and lower modules (nav, tracks,
  terrain) do not import content. `main.ts` is the only place that wires
  everything together. The physics is a package of its own, artshape-physics;
  `src/physics.ts` is the game's side of it (the kinds, and `makeWorld`), and
  nothing else imports the package directly. A change the physics needs goes
  in that repo, with a version bump here.
- **Match the style.** Comments are full sentences in the house voice, saying
  why and not what. Keep names plain. Prettier decides the formatting.
- **Nothing is kept for ever.** A list, map or cache that is added to has to
  be emptied somewhere, and the size it can reach named in `scripts/leaks.ts`.
  `npm run leaks` plays an hour and fails on anything still climbing at the end.
- **Every kind of thing is handled everywhere.** A new body kind, event, save
  field or room has to work in every path it can reach. See the checklist
  below. Most bugs so far were a new thing missing from one of those paths.
- **Save compatibility.** Old saves must still load. `LAYOUT` (`src/layout.ts`) is raised whenever the caves are drawn
  again: a save of another drawing begins the cave it is in again, full, and keeps what is owned. A new save field needs a
  default for saves that don't have it, and a save in the new shape added to
  `test/saves/`, which keeps one of every shape the game has ever written. The
  corpus test fails until the new one is there.

## Definition of done

A feature is not done until all of this is true, and the report to the user
says so point by point:

1. **Acceptance criteria written first** as unit tests, or as steps in a smoke
   test, and seen failing before the feature exists.
2. **The edge-case checklist** below gone through, with a test for each case
   that applies.
3. **`npm run check` green.** If the drone gate or the bench moved, explain
   why, check another 8 seeds before believing an 8-seed swing, and only then
   update the baseline.
4. **The play-through smoke test** (`smoke/progress.spec.ts`) exercises the
   feature through `window.pushminer`. The API gains whatever it needs to.
5. **The fuzzer does what a player can do with it.** Add its action to
   `scripts/fuzzer.ts`, and any new rule that must hold to `src/invariants.ts`.
   `npm run fuzz -- --seeds 1-24` is clean.
6. **Performance checked.** Use `measureFrame` through the API in the scenes
   the feature touches, compared with the same scenes before the change.
7. **Looked at.** `npm run look` green, or its pictures written again and
   every one looked at. A feature with a look of its own gets a scene in
   `smoke/look.spec.ts`; one that changes an existing scene changes its
   picture, and the change is described in the report.
8. **New tests mutation-checked.** Put the bug back (or remove the feature) and
   watch the test fail, then restore it.
9. **Anything not verified is said plainly.**

## Edge-case checklist

For anything new in the cave, check what it does:

- **the hole:** pushed down it, lit or moving
- **leaving:** the cave left with it in it (lit, moving, on the way out's tiles when it opens): counted as lost, never carried over
- **the toll:** banked while it is owed (it takes half of each coin, a find as a coin; the odd coin of an odd value), the coin that pays it (the rest of a deposit that is more than owed is the bank's), saved part paid, left with it paid (the next cave owes its own), the last cave (none), an old save without `toll` (paid by half of what has gone from the heaps)
- **the ledger:** counted as taken, drained or left (`taken + drained + left === held`): an unopened chamber, a standing wall and a whole geode are left, and a geode lost whole was never cracked
- **save:** saved, reloaded, and loaded from an old save without the field
- **drones:** pushed by one, targeted by the foreman, or in its way as it clears the player's road
- **other features:** blasts, the horn, belts, the magnet, brick walls and rubble,
  hidden chambers, lamps, the scoop (a body raised in it is carried: skipped, never
  banked, never in the rock, counted lost on leaving, and back in its heap on a reload;
  set down in it, or by a refit, it is on the floor like any other),
  geodes (a blast cracks one within `CRACK_RADIUS`; its gems are a bonus source,
  never toward `CLEAR_SHARE`, though they pay the toll), currents (a body carried onto one, and down a drain:
  a lit barrel, a brick, a gem, a geode; saved and reloaded with `drained`; the last
  coins of a cave going down a drain still open the way out)
- **rock:** against walls and in corridors; never left in rock
- **what lay on it:** `footing.ts` wakes what is left on nothing; what takes away something leaned on wakes what was by
  it too (`WAKE_ROUND` in `game.ts`, `test/waking.test.ts`), and nothing across the cave
- **caves:** in every cave and biome, the hollow included, and the last, which has no way out
- **scale:** many at once, chains, at capacity (`KIND_CAPACITY`)
- **drawn:** a new loose kind is culled by its mesh's reach (`src/sight.ts`, `test/scene-dynamic.test.ts`,
  `smoke/sight.spec.ts`) and written in the order the bodies are in, never sorted: two that tie in depth would swap; something new that
  stands still and is big goes over in spans (`src/spans.ts`); seen in the Deep, where it is darkest, and in the `plainest` picture
- **phone:** touch controls, narrow screen
- **the end:** after the cave is done, with the vein running

## Verifying in a browser

- **Use headless Playwright** (the `smoke/` setup, `start()` in
  `smoke/pushminer.ts`) for anything that has to be seen or measured. The
  in-app Browser pane pauses its frames when hidden, and its screenshots go stale.
- **A spec imports nothing that reaches artshape-render.** Playwright will not run TypeScript out of `node_modules`, so
  one that does is not loaded, and takes the whole run with it. What a spec wants of the picture it asks `window.pushminer` for.
- **Control time.** Pause the game with `pushminer.pause()`, set the scene with
  the API, `seed(n)`, then `step(frames)`, rather than waiting on timeouts.
- **Keep the player's save safe.** Never write over it in a browser the player
  uses. A test save goes in through `start(page, { save })`, in a fresh
  Playwright context.

## Commits

Commit only when asked. Commit messages follow the existing ones: a sentence
summary in the house voice, and a body saying what changed and why. Use two
commits when a refactor and a feature land together. The pre-commit hook runs
`check:quick`.
