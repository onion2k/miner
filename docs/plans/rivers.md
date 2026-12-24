# Rivers that wind

State: agreed on 2026-12-23, and being built on the branch `rivers`. A box is ticked as its part is proved.

Facts hold on pushminer `590f6d9`, artshape-render v0.55.0 and artshape-physics v0.8.1.

## Context

You said the rivers are rigid and boring and should follow a more natural line. In the code a river is a "current": one straight rectangle, used as it is by the physics, the drones' map, the minimap and the picture. In the game it looks like a plank lying on the floor: straight sides, square ends, starting and stopping in the open.

Three things make it look wrong, and all three need fixing:

- **The line** is dead straight.
- **The ends** are cut square. No river comes from anywhere, and each stops 2 units short of its hole.
- **The edges** are ruled lines, and the floor beside them is dry.

## What you will see

- Each of the nine rivers rises at the foot of the cave wall, winds across the floor, and pours over the edge of the same hole or drain it runs to today.
- It narrows and widens along the way, with uneven banks. Foam follows the banks on water.
- The ripples, lava plates and ice streaks turn with the bends.
- The floor beside it is damp by water, scorched by lava and frosted by ice.
- Coins ride round the bends, on the line you see.

## Where it stands now

I searched each cave for a winding line that keeps clear of piles, belts, barrels, other holes and the piles' routes to the hole, then rode coins, gems, barrels and geodes down it in the game's own physics.

| River          | Ends in | Long now | Winding | Total turn |
| -------------- | ------- | -------- | ------- | ---------- |
| hollow-brook   | hole    | 11       | 34      | 71°        |
| south-runnel   | drain   | 15       | 32      | 72°        |
| east-lava      | drain   | 15       | 46      | 168°       |
| north-ice      | hole    | 26       | 48      | 167°       |
| warrens-spring | hole    | 20       | 37      | 129°       |
| warrens-sump   | drain   | 15       | 37      | 139°       |
| west-seep      | drain   | 16       | 42      | 146°       |
| deep-spring    | hole    | 27       | 42      | 155°       |
| deep-sump      | drain   | 16       | 48      | 184°       |

- **They carry.** 355 of 360 things laid on them arrived within 14 seconds. I did not trace the other five; criterion 4 makes the build do so.
- **Bends have a limit.** Where a bend is tighter than about the river's own width, things jam on the inside of it.
- **Cost, in the Deep:** a physics step goes from 3.72 ms to between 4.04 and 4.23 ms with every pile thrown up at once, and from 0.71 to at most 0.80 ms once settled.

## Decisions: approving takes the recommendation

1. **Rivers get longer, starting at the wall: yes.** Most are 11 to 16 units long and 7 wide, which is room for one slight curve. The catch is play: a river to a hole does more of your work, and one to a drain can lose you more. The Hollow changes most, from 11 to about 34 units.
2. **Pacing is held to today's gates.** If the drone or balance gate moves out of tolerance, I shorten or narrow the river first. If that is not enough, I stop and show you the figures. I will not write a new baseline without asking.
3. **A small renderer release, v0.56.0: yes.** The renderer can only run a flow in a straight line along a mesh. Without the change, a bend has to be cut into straight tiles, and the pattern breaks at each joint, which would show most on the lava. Other games draw exactly as before.
4. **A saved game part way through a cave starts that cave again,** keeping the bank and everything bought. Lamps and geodes keep clear of rivers, so they move, and the save's notes about them would be wrong. This is what `LAYOUT` is for.
5. **You see two rivers before I do the other seven:** the Hollow's water and the East Gallery's lava.

Approving this does not cover commits, pushes, tags or the release. I will ask for each.

## Acceptance criteria

1. Every river turns at least 60° in all, and no bend is tighter than 1.1 times its width there.
2. Every river starts in rock and ends at the same hole or drain as today. No drain moves.
3. What is drawn is what carries: the drawn bed and the physics' strip agree to within half a unit all the way along, with no gap at a joint.
4. Every kind of body, laid anywhere on the middle four fifths of any river, reaches its end. The pattern moves at the pace the coins do.
5. Every river keeps today's clearances (`routeProblems`), leaves every pile's way to its hole open, and the 9.8-wide disc still gets everywhere it must.
6. Drones and the autopilot treat the whole length as they treat a river now: a place to leave a load if it runs to a hole, and never if it runs to a drain.
7. The pattern is unbroken round a bend, in a GPU test. A scene that does not ask for it matches v0.55.0's pixel hashes and compiles nothing new.
8. `sim:check`, `balance:check`, `bench` and `determinism` pass with baselines untouched (decision 2).
9. No view goes over 7 ms a frame, and every cave swap stays under 1,000 ms.
10. Every save in `test/saves/` still loads.

## Parts

Each part leaves the game working. While building, run only that part's tests and `npm run check:quick`.

- [x] **1. One line for a river.** `CurrentSpec` (`src/cave.ts`) takes `course: [x, y, width][]` in place of `x0…y1` and `width`. `src/currents.ts` turns it into a smooth line and answers every question about it. The nine rivers keep today's straight routes, so nothing changes in play.
      _Proved by:_ `test/currents.test.ts` green, the same determinism hash, no picture changed.
- [x] **2. The renderer's flow along a line** (artshape-render, v0.56.0).
      _Proved by:_ its unit and GPU tests and unchanged golden hashes.
- [x] **3. The physics, nav and map follow bends.**
      _Proved by:_ criteria 3, 4 and 6 on a test river with bends.
- [x] **4. The picture:** bed, banks, foam, the pour over the rim, and the floor beside it.
      _Proved by:_ new cases in `test/currents.test.ts` and `test/ground.test.ts`.
- [x] **5. The Hollow and the East Gallery. Stops for your eye.** I send before-and-after pictures and the pacing figures.
      _Found:_ `balance:check` passes. The East Gallery, which no gate plays, went from 13.0 to 10.4 minutes for the thorough player over 12 seeds (about a fifth), and from 11.9 to 11.1 for the rusher over 6: the old lava cut across the top lane and the new line keeps to the outer wall. `sim:check` has no currents in it, before or now, so its "unchanged" says nothing about rivers.
- [x] **6. The other seven rivers,** with `LAYOUT` raised to 3 and a new save, `test/saves/19-…json`.
      _Proved by:_ criteria 1, 2, 5 and 10, and `test/slow/currents.test.ts`.
- [x] **7. The full pass:** everything under Verification, then the pictures, README and CLAUDE.md.
      _Found:_ asked for during the build, and done with it, since both redraw the caves and one restart of a saved cave is better than two: the prongs and loose rocks that stopped the machine dead are taken off (`withoutSpikes`), and three gaps narrower than the machine are opened or filled, two in the South Gallery and one in the Warrens. In the Hollow, runs stopped dead by such rock went from 29 of 1,088 to 2 of 1,376. The rusher clears it in 6.9 minutes where it took 8.8 (42 seeds); both ways of playing hold within `balance:check`.
      _Found:_ `sim:check` has three figures over (the North Vault's hauling player, two, and the South's `touching`). On 16 other seeds none is worse, so it is chance on eight. The terrain's size, held exactly, moved in the South Gallery (+0.8%) and the Warrens (-0.6%). Both baselines were written again on the user's word, the terrain's by its two sizes alone, so that no build time was recorded on a busy machine.
      _Found:_ a coin wedged between the rock and a gem could be left in the air when the gem rolled off (2 of 42 half-hour games, before this work too). `footing.ts` now looks again at what a body has held up since. The rule that finds such coins knew nothing of a parked machine's roof, and does now.
      _Found:_ on this Mac the seven river views cost what they did, within 0.1 ms (2.5 to 4.6 ms), the heaviest view of any cave is 6.4 ms, and the slowest swap of any cave 271 ms. The pictures were written again: 54 of the 59 changed, and every changed one was looked at.
      _The renderer, on a quiet machine, 2026-12-24:_ `test:gpu` passes from end to end with four files at a time (`--maxWorkers=4`: 669 passed, none failed, 7 skipped as on v0.55.0). As the script stands it runs every file at once and crowds itself: 3 files failed on this branch and 1 on v0.55.0, none of them in what was changed. `perf:gpu` passes on both, four runs of each taken in turn, and the median of every one of its 52 figures is within 0.05 ms of v0.55.0's.

## How each part is built

**1. The line.** A smooth curve through the course's points (centripetal Catmull–Rom), sampled about once a unit and kept per spec in a `WeakMap`. `currents.ts` exports `courseOf(c)` (samples: place, direction, distance along, width), `offCourse(c, x, y)` (nearest point, along and across) and `currentBelts(c)`. `drainOf` and `flowLights` read the same samples, as do `nearCurrent` in `cave.ts`, `minimap.ts`, `hud.ts`, `debug.ts`, `scripts/cave-map.ts`, `scripts/fuzzer.ts` and `smoke/look.spec.ts`. No other file works out a river's line for itself.

**2. Renderer.** `GameGroup` gains an optional per-vertex course: distance along and across, and the direction of flow. It is a further variant of the flowing build in `src/game/flow.ts` and `renderer.ts`, spliced in and compiled only when a group first asks, as `cards.ts` and `sway.ts` do. Vertex slots 3 and 12 are free in that build. Ripple, crust and drift read it in place of the mesh's local x and y.

**3. Carrying.** `currentBelts` cuts the line into short straight belts, a new one wherever it has turned about 0.2 to 0.35 radians, each with its own width and run on a little past its joints. No change to artshape-physics. In `nav.ts`:

- `fillDrop` measures the ride left to the river's end, not to the end of one piece.
- `onBelt` is asked with a margin of −1 by `src/tools.ts`. On short pieces that would open a gap at every joint, so the margin applies across the river and at its two ends only.

**4. Picture.** `StaticScene.currents()` builds one ribbon mesh a river, and foam ribbons for water, from the samples. The banks wander by up to 0.4 of a unit, from a fixed seed. The head runs back into the rock. The tail follows `floorHeight` over the rim and down the shaft. `groundPaint` (`src/ground.ts`) takes the rivers beside the pits and darkens, scorches or frosts a ragged band about 1.5 wide.

**5 and 6. Routes.** The lines I found are the starting points, tidied by eye on `npm run caves:map`. The Hollow's brook is 11 wide today, which stops it bending much, so it starts near 7 and widens to 11 at the hole. The helpers `currentToHole` and `currentToDrain` in `caves.ts` are replaced by the courses.

**Not touched:** pile, belt, wall and barrel positions, river speeds, prices, tolls and `src/game.ts` beyond `runBelts`.

## Edge cases

- **Hole and drain:** every kind goes over at the end of a bend: a lit barrel, a brick, a gem, a geode. The last coins going down a drain still open the way out.
- **Leaving, toll, ledger:** the same paths as now. `taken + drained + left === held` is held by the fuzzer.
- **Saves:** an old save starts its cave again. One saved with a coin part way round a bend reloads and carries on.
- **Drones:** none sent for a coin on a river, and none stuck pushing across one.
- **Machine:** still not moved by a river.
- **Lamps and geodes:** placed again clear of the new lines. `test/lamps.test.ts` holds how much floor may be dark.
- **Rock:** nothing is carried into a wall on the outside of a bend, or left behind at the head.
- **Walls broken open:** the ground is rebuilt with its damp banks. The river itself is not.
- **Scale:** a river full from bank to bank.
- **Phone and plainest quality:** the line on the small map, and the river at the lowest step.
- **The last cave:** two rivers and no way out.

## Risks

- **Pacing** is the main one, and is unmeasured until part 5. Decision 2 says what happens.
- **Only this Mac can be timed.** Phones and slower computers stay unmeasured.
- **Jams on bends** when a river is crowded. Tested full, not only with single coins.

## Verification

Once, at the end, in worktrees of their own for both repositories (other games use the shared renderer folder), with a separate `PUSHMINER_SMOKE_PORT`:

1. Every part of `npm run check`, with independent parts run side by side and timing gates run alone. Then `npm run fuzz -- --seeds 1-24` and `npm run leaks`.
2. The drone gate on seeds 9–16 as well, if it moves at all.
3. Frame times against the parent commit, taken in turn, in the four river scenes and the fullest view of each cave.
4. `npm run look`. Every changed picture is read before `look:update`: `current-water`, `current-lava`, `current-ice`, `drain`, and any cave view with a river or a moved lamp in it.
5. Mutation checks, each of which must fail a test: a gap at a joint, a bend too tight, the flow run along the mesh instead of the line, the −1 margin put back along each piece, `LAYOUT` left at 2.
6. The play-through in `smoke/progress.spec.ts`, with a coin put at the head of a bend.
7. In artshape-render: `npm run typecheck`, `npm test`, `npm run test:gpu` and `npm run perf:gpu`.

## Who builds what

Parts 1, 2, 3 and 6 are specified well enough for Sonnet or the `builder` agent, with me reviewing. Parts 4 and 5 are judged by eye and stay on Opus. I will say when to switch, since I cannot change my own model.

## Left out

New rivers, bridges, sounds, changes to river speed, and water you can see through.
