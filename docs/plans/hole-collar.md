# The hole says "push coins here"

State: agreed 2026-12-24, with the recommended answer to each decision. Built on the branch `hole-collar`; the look was agreed from pictures the same day.

Facts hold on pushminer `f758b9f`.

## Context

You said the drain and the hole don't look different enough, and that the hole should be clearly marked as the target.

They look the same because they are built the same. Both are dark round pits cut by the same code (`mouthOf` in `src/mouth.ts`), and the drain's rim is only a little darker. The river doesn't settle it either: in four caves a river runs into the _good_ hole. A hole's only marks are three dim green lamps hanging 15 units above it.

## What you will see

Option 1 on the sheet I sent:

- **A steel collar** set flush in the floor round every hole: twelve worn, bolted plates.
- **A green arrow on each plate, pointing in,** and small green lamps between the plates. Both glow a little, so they show in the dark.
- **Drains stay as they are:** bare, broken rock. A hole looks built and a drain looks natural.
- The steel will be darker and rustier than in the mock-up, which came out too pale and clean.

It changes only the picture. Coins, drones, the dozer, prices and saves behave exactly as now.

## Decisions: approving takes the recommendation

1. **The look: 1, steel collar with green arrows.** Green already means "deliver here": it is the hole's ring on the map and the light where a conveyor belt drops its load.
   - _2, yellow arrows:_ stands out more in the green jungle, but yellow is also the barrels' warning stripes, the dozer and the gold.
   - _3, painted ring:_ clear, but looks like a game overlay more than part of the mine.
   - _4, lamps only:_ too faint from far off.
2. **No new lights: yes.** The arrows and lamps glow by themselves. Real lights would cost time in every frame, and the heaviest view already takes 6.1 ms of the 7 allowed.

To choose another look, send its number back in place of approving. Approving does not cover commits or pushes; I will ask.

## Where it stands now

- **It fits.** There are 11 holes in the seven caves. The collar reaches 8 units from the middle of its hole, and the nearest rock to any hole is 15 away, the nearest lamp 16.
- **What it costs,** measured against `f758b9f` with the two taken in turn: from nothing to 0.2 ms a frame, and 6.2 ms in the heaviest view of any cave.
- **One fault to avoid:** in the Hollow mock-up, arrows poked up through the river where it crosses the collar.

## Acceptance criteria

1. Every hole in every cave has a collar, and no drain has one.
2. Nothing of the collar is drawn inside the hole's own edge (radius 5.5), so a coin falls exactly where the steel ends.
3. It lies flush: its plates are under the track marks and the river, and its lamps stand no higher than 0.3.
4. Every arrow points to the middle of its hole.
5. Where a river runs into a hole, the plates under it are left out, and nothing shows through the water.
6. It is seen at a glance, from the usual camera and from as high as it goes, in all seven caves, on a phone screen and at the plainest quality.
7. No view goes over 7 ms a frame, and no cave swap over 1,000 ms.
8. The same seed plays the same game as before, and no baseline changes but the pictures.

## Parts

- [x] **1. The collar's shape.** New `src/collar.ts`: the plates, arrows and lamps for one hole, given its radius and the rivers that run to it.
      _Proved by:_ new `test/collar.test.ts`, criteria 2 to 5, written first and seen to fail.
- [x] **2. In the caves.** `src/scene-static.ts` draws one for each of `cave.holes`.
      _Proved by:_ `test/scene.test.ts`, criterion 1.
- [x] **3. The look, tuned by eye** in all seven caves. I send you pictures before going on.
- [x] **4. The full pass:** everything under Verification, then README and CLAUDE.md.

## How it is built

- **Shape:** made with what is in `src/shapes.ts` (`shop().plate`, `turned`, `finished`, `join`, `separate`), as `src/conveyor.ts` and `src/lanterns.ts` are. Plates run from radius 5.5 to 8, with a lip turned down inside the shaft to cover its broken edge.
- **Arrows are cut into the plates' top faces,** not laid over them, so two surfaces never flicker at the same height. The top is 0.03 above the floor; track marks are at 0.04 and the river at 0.07.
- **Material:** a new entry in `src/materials.ts`, from `GIRDER` for the worn steel, with the glow on the arrows; `LAMP_GLASS` and `LAMP_IRON` for the lamps.
- **Rivers:** `gateOf` reads where the banks are from the river as it is drawn, since they wander from its line, and the last plate on each side is cut along the bank.
- **Kept off the steel:** loose stones drawn within the collar (`laid` in `scene-static.ts`), and track marks (the `ground` option of `TrackMarks` in `main.ts`).
- **Belts** already end half a unit inside the collar's edge, on a raised plate, so they lie over it.

I'll work in a worktree of its own, so `npm run dev` still gives you the game as it is. The look is judged by eye, so I'd stay on this model.

## Edge cases

- **Hole and drain:** what falls, and where, is unchanged. The green flash as coins go down stays.
- **Several holes** (North Vault, Warrens, Deep): each has its own collar.
- **Machine, drones, blasts, scoop, geodes, barrels:** not reachable; the collar is not in the physics.
- **Coins resting on it:** they sink 0.03 into the steel, which can't be seen.
- **Saves, toll, ledger:** not reachable. `LAYOUT` stays at 3, so no cave restarts.
- **A chamber broken open or the way out opened:** the ground is rebuilt and the collar stays.
- **Fuzzer:** no new action, since a player can do nothing with it.

## Verification

1. Every part of `npm run check`, independent parts side by side and timings alone on a quiet chip.
2. Frame times against `f758b9f`, taken in turn, at the hole in each cave and in the heaviest view.
3. `npm run look`: every picture with a hole in it will change, and I look at each before it is written again. Two new ones: `hole`, close up, and `hole-and-drain`, with both in view.
4. The step in `smoke/progress.spec.ts` that loses a coin down the South Gallery's drain still passes.
5. Mutation checks, each of which must fail a test: a collar on a drain, arrows turned outward, a plate reaching inside the hole, plates left under a river.

## Left out

Changes to drains, the small map, the on-screen hint, sounds, and lamps that flash as coins go in.
