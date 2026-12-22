# Drones that keep out of your way, and pick better loads

State: built, all three parts.

Agreed 2026-12-22. Corrected the same day, with criterion 1 lowered from 95% to 90%: see [the correction](#the-correction).

Facts hold on pushminer `31c6d05`.

## Context

Drones get in the player's way. They steer round the player but never make way, and a drone that is bumped stops the
player as much as the player stops it. They also choose badly: one coin from a random handful of 48, many of which
they then find they cannot get behind. The aim is that buying drones never costs the player their own work, and that
the drones bank more by themselves.

## What it does

- **Your road is kept clear.** With a load, your road is the way to the hole, up to 18 units ahead, round corners.
  Without one, it is where you will be in two seconds. A drone on it moves off to the side. In a corridor with no
  side, it goes on ahead of you. A drone about to cross waits.
- **You can shove a drone.** It slides aside and you lose no speed, unless it is up against rock.
- **They choose a load, not a coin:** what the blade would gather on the way to the hole, against the time to fetch it.
  A heap within 26 units of you counts for less, so they tend to leave yours alone.
- Stand still for two seconds and they work round you as they do today.

## Where it stands now, and what a prototype did

Built in a throwaway copy, on the real game. A model player hauls loads and takes no notice of drones. Seven caves, two
minutes each, seeds 9 to 20, none of them used for tuning. Figures are per minute.

|                              | No drones | 3 drones today | 3 drones, prototype |
| ---------------------------- | --------- | -------------- | ------------------- |
| Coins the player delivers    | 34        | 26             | 31                  |
| Drone touching the player    | 0         | 3.9 s          | 1.0 s               |
| Player held up by a drone    | 0         | 2.2 s          | 0.0 s               |
| Drone in the 14 units ahead  | 0         | 8.3 s          | 3.0 s               |
| Each drone's time giving way | 0         | 2.6 s          | 8.2 s               |
| Banked, player and drones    | 249       | 424            | 451                 |

The player delivered more than today in every cave but the Deep, where it delivers few either way (10 against 13).

| Banked a minute by 3 drones alone (seeds 1 to 6) | Today | Prototype | Today, twice the coins | Prototype, twice the coins |
| ------------------------------------------------ | ----- | --------- | ---------------------- | -------------------------- |
| Deep                                             | 192   | 284       | 99                     | 187                        |
| Warrens                                          | 334   | 454       | 333                    | 471                        |
| South Gallery                                    | 225   | 222       | 194                    | 199                        |

On seeds 9 to 14 the Hollow gained 14%, and the East Gallery, North Vault and West Gallery were within 3% of today.

- **Why this and not the attempt noted in `Bot.giveWay`:** that one stepped aside only when driven at. Tried again, it
  took the player from 33 coins to 35 in four caves. Clearing the road ahead took it to 42.
- **The model player is not a person.** It is the drones' own mind in the player's machine. How it feels is yours to judge.
- **The existing measure is broken.** The gate's "player patrolling" run barely moves: in the South Gallery its two
  ends are so close that it turns round every frame. It has been holding nothing about the player's way.

### The correction

The plan was agreed on 35 coins a minute with three drones, against 34 with none. That was not a fair comparison: the
model player chooses its coins as the drones do, so in the prototype it had been given the better way of choosing and in
the other two it had not. With its choices held the same, over seeds 9 to 32, it delivers 32 with drones and 35 without:
91%, up from 74% today. The first table above has been put right. What drones do alone was never touched by it.

What is left is not drones in the way. Drones that could not touch the player at all left it delivering the same, and
so did keeping them further from its heap. Most likely they take coins it would have fetched, which has not been shown.

## Acceptance criteria

1. Over seven caves and 12 seeds, the model player with 3 drones delivers at least 90% of what it does with none
   (today 74%), and more than today in every cave.
2. Drones touch it for at most 1.5 s a minute, and hold it up for at most 0.2 s.
3. A drone on a loaded player's road is off it before the player arrives where there is room, and keeps ahead where there is not.
4. Leaning on a drone costs the player no speed. Neither machine is ever in rock, and against rock the player is stopped, not passed through.
5. Drones alone bank no more than 5% less than today in any cave, and at least a quarter more in the Deep and the Warrens.
6. A player standing still changes nothing of what drones do today.

## Parts

- [x] **1. A measure worth trusting:** the hauling player in the drone gate, its baseline written on **today's** drones
- [x] **2. The player's right of way:** criteria 2, 3, 4 and 6
- [x] **3. Loads, not coins:** criteria 1 and 5

One after another: 2 and 3 share `src/tools.ts`. Part 2 is the pain point, and can land alone. By itself it cost about 3% of
everything banked (426 to 414 on seeds 9 to 14), which part 3 more than repays.

### 1. The measure

`scripts/simulate.ts`: `patrol` becomes `haul`. The player's dozer is driven by a `Bot` with the `machine` option, as
`src/autopilot.ts` does, handed traffic with no drones in it. It reports `delivered`, `beside` (seconds touching) and
`heldUp`. `trips`, `blocked` and `playerSpeed` go. `scripts/sim-check.ts` holds the three in the South Gallery, North
Vault and West Gallery. `sim.ts`, the README and `CLAUDE.md` say so.

### 2. The right of way

- **New `src/right-of-way.ts`**, headless. `roadOf(machine, load, still, nav)` gives the road as points, or none, from
  `nav.ahead(nav.toHole, …)`. `offRoad(road, …)` gives the drive that clears it, or none, using `nav.clear`.
- **`src/tools.ts`**: `Traffic` gains `road?`; `Bot.giveWay` minds it first. The drone's headway is kept while it waits,
  so a push is not given up for having made way. The old comment is rewritten with these figures.
- **`src/game.ts`**: `step` works the road out once and hands it over. What a raised scoop holds counts as a load.
- **`src/dozer.ts`**: `separate` gives the whole overlap to the drone when the other is the player, then shares what rock
  leaves over. Two drones settle as they do now.
- **32 units or 18: 18.** Measured on seeds 9 to 20 in all seven caves, the player delivered 34 coins a minute, was touched for
  1.2 s and never held up, against 35, 1.0 s and never at 32; each drone gave way for 9 s a minute in place of 11.

### 3. The loads

`Foreman.choose` in `src/tools.ts` keeps its half-second list and its rules (the hole each coin is for, coins being
chased, belts, drains, carried bodies). It also adds up the worth of each tile, tries 64 coins, scores each by worth
over seconds, and hands back the best one it can get behind.

## Edge cases

- **Hole, leaving, toll, ledger, last cave:** nothing changes in how a coin counts. A drone still never lights a barrel, shoved into one or not.
- **Save:** no new field.
- **Drones:** three at once on one road; one with a load leaves it and comes back; one driven at the player by another.
- **Scoop:** raised with a load, it has the road; the drones skip what it holds, as now.
- **Two holes:** the road goes to the hole nearest the player along the floor.
- **Currents and drains:** a coin on one is still skipped. Making way can push a load onto one; measured by `drained`.
- **Rock:** corridors, corners, the way in, a drone wedged against a wall.
- **The player leaving, or parked in a corridor or on a drone's set-up spot:** no drone is stuck for good.
- **Phone and drawing:** nothing new to show.

## Decisions

1. **Shoving a drone aside.** Recommended: yes. Without it the player was still held up 1.6 s a minute in four caves.
2. **Leaving your heap alone.** Recommended: yes, for the feel. Measured fairly it makes no difference to what the player
   delivers, 31 coins a minute with it and without.
3. **Prices.** Recommended: leave them. About 6% more is banked with three drones, so the game runs a little quicker. The balance gate
   will say by how much in the first two caves; I have not measured it.

## Performance risk

The prototype cost 0.03 ms a frame more in the Warrens and 0.05 in the Deep, of a frame of 2 to 4 ms. Held by `npm run bench`.

## Tests, seen failing first and mutation-checked

- `test/right-of-way.test.ts`: the road loaded, empty, reversing, still, with a raised scoop, round a corner; a drone moving to
  the near side, the far side, on ahead, and waiting to cross.
- `test/dozer.test.ts`: the shove, against rock too, and two drones as before.
- `test/foreman.test.ts`: the bigger load for the time wins; one that cannot be got behind is never handed back while
  another can; the player's heap counts for less.
- `test/sim.test.ts`: the hauling player delivers, and gives the same figures from the same seed.
- `smoke/progress.spec.ts`: a drone put on a loaded player's road leaves it. `window.pushminer` gains a way to place one.
- `scripts/fuzzer.ts`: a new action, driving at the nearest drone. The rule that no machine is in rock already covers what shoving could break.

## Verifying

- `npm run check` green, and fuzz seeds 1 to 24 clean.
- The table above again, from the gate's own measure, on 12 seeds. If criterion 1 or 5 is not met, stop and say so.
- **Meant to move, and written again:** `sim-baseline.json`, `balance-baseline.json`, and only those pictures with drones in them,
  each looked at. Any other picture that moves is a fault.
- **You play it** before it lands.

## Landing

Built by the `builder` agent on `sonnet`, a part at a time. Each commit and push waits for your word.

## Not in this

- **More coins.** It comes next. With twice as many, the drones in the Deep still bank a third less than with today's (187
  against 284). I do not know why yet.
- Sending a drone to a heap yourself, and more than three drones.

## As built

All three parts are built. Criteria 1 and 5 were not met in full, and were accepted as they stand on 2026-12-22.

The model player with the same mind throughout, seeds 9 to 32, seven caves, a minute:

|                           | No drones | 3 drones before | 3 drones now |
| ------------------------- | --------- | --------------- | ------------ |
| Coins the player delivers | 42.5      | 30.0 (71%)      | 36.8 (87%)   |
| Drone touching the player | 0         | 4.2 s           | 0.95 s       |
| Player held up by a drone | 0         | 2.7 s           | 0.05 s       |
| Banked, player and drones | 278       | 455             | 472          |
| Drones in each other      | 0         | 0.34 s          | 0.62 s       |

1. **Not met, and accepted:** 87% of what it delivers with no drones, where 90% was wanted. It delivers more than before in every cave but
   the Deep, where it is the same. The Hollow (81%) and the Warrens (76%) are the furthest short. Drones it cannot touch
   leave it no better off (84%), and drones that keep much further from it hardly do (88%), so more making way will not
   close it. The new choosing makes the player and the drones want the same loads, which is likely what is left.
2. **Met over the caves,** though the Warrens has a drone against the player for 1.7 s a minute.
3. **Met,** in a room and in a corridor. The player is the faster, so a long enough corridor would still end in a shove.
4. **Met.**
5. **Met but for the Warrens, and accepted.** Drones alone, seeds 1 to 48: Deep +35%, Warrens +20% where a quarter was wanted, West Gallery
   +10%, South and East Gallery +4%, Hollow +3%, North Vault +2%. The prototype's +48% and +36% were six seeds, too few:
   the Deep swings widely on rounding alone.
6. **Met.** With the player parked, the gate's figures did not move by a hair for part 2.

- **All the coins tried are asked,** best first, whether they can be got behind, and not a dozen: with a dozen, up to 66 picks
  in 300 could not be, where now none is unless nothing can.
- **Drones are in each other more,** from making way for the player into one another. Choosing loads 12 or 18 units
  apart in place of 6 did not help.
- **Pace** hardly moves: with the drones as they were the autopilot clears the second cave in 14.1 minutes, and now in 13.8,
  and the first is not touched. The gate's baseline was behind, though: since `507712c`, which stopped waking the whole
  cave for a small change, the first cave takes 9.4 minutes where it held 11.2, and rushing 7.0 where it held 8.6.
- **Drains** take about what they did, 32 coins' worth a cave in two minutes. The game's step costs up to 0.08 ms more.
