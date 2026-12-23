# Twice the coins, and seven caves redrawn round them

State: landed 2026-12-23.

Agreed 2026-12-22, with the recommended answer to each of the four decisions. The first maps were sent back as "a little
uninteresting"; the second were approved the same day, with leave to push once the caves work well.

Facts hold on pushminer `b6a1a38`. All timings are on this Mac.

## Context

There is room in the frame for more coins, but adding them to the caves as they are does not work. Tried in throwaway copies:

- **Heaps do not pile up.** Dropped coins spread into a layer one blade deep, whatever the size of the heap.
- **The black screen between caves gets too long:** 0.4 to 0.6 s now, 0.9 to 1.2 s at twice the coins, against a limit of 1 s. Nearly all of it is waiting for the coins to fall and settle.
- **Belts run empty.** Left alone, today's carry off 2 to 15% of a cave's coins.
- **Barrels do little.** About a quarter of a heap ends up nearer the hole, and nothing goes in.
- **Rooms look bare.** A hidden chamber has 60 to 120 coins on about 50 tiles, and when a side room's wall comes down at most 3% spills out.

So piles, layouts, belts, rooms and barrels change together. Your four answers are built in: twice the coins everywhere,
dearer prices, all seven caves at once, and barrels that bring down piles.

## What it does

- **Real piles.** Coins are laid in up to six layers, about 4 high, and stay put until something touches them. Drive in and the pile slides.
- **Belts go through the middle of a pile.** They are 11 wide, not 7. Buying one carries off over half of its pile and leaves a trench.
- **Barrels stand behind the piles,** with room to drive round to them. The blast throws the pile toward the hole or the belt.
- **Side rooms are short cuts.** Each is a passage bricked up at both ends and packed with coins, which pour out when a wall comes down. Pushed through, it is a way to the hole.
- **The workshop costs twice as much,** belts and paints included. Gems in the heaps stay as they are.

## The seven caves

Each keeps its name, place in the run, look, wall grade, number of barrels and geodes, and longest haul, and each is drawn
round one idea of its own, with more than one way to the hole. Bare floor where nothing happens is cut.

| Cave    | Coins in heaps | What it is                                                                                           | Piles                                      | Belts                       |
| ------- | -------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------ | --------------------------- |
| Hollow  | 2,000 → 4,000  | three bays round the hole: a clear run, a rock in the mouth, and the brook to help                   | 3 of about 1,300                           | none, as now                |
| South   | 1,920 → 3,840  | a spur of rock between the west pile and the hole: over the top, or through the Cellar               | 2 of 1,920                                 | through the east pile       |
| East    | 1,400 → 2,800  | a ring round an island, with the Annex through the island                                            | 2 of 950, and 900 on the far side          | both of the 950s            |
| North   | 2,000 → 4,000  | two vaults, a neck below between them and the Loft above, columns about the second hole              | 2 of 1,400 far, 1 of 1,200 near            | through a far pile and neck |
| Warrens | 1,320 → 2,640  | a pile, a hole, a pile, a hole and a pile along a tunnel, with the Store the short way across a loop | 3 of 880                                   | its first, down a shaft     |
| West    | 1,400 → 2,800  | a nave and two aisles, the south one bricked up with the Annex in it                                 | 950 in the nave, 950 and 900 in the aisles | the nave                    |
| Deep    | 3,600 → 7,200  | a hall round one great column, with the Vault through the heart of it                                | 6 of 1,200, two to each hole               | both, each through a pile   |

With the walls down a haul is shorter in four of them: South 92 to 64, East 161 to 144, West 175 to 135, the Deep 205 to 114.

Side rooms go from 400–600 coins to 800–1,200. Chambers go to 300 each, since twice 60 is still a scatter.
In all, coins go from 17,060 to 34,880, and tolls from 9,600 to about 13,700, because the toll is a share of the heaps.

## What the trials say

| What                                                                                              | Today           | In a trial                         |
| ------------------------------------------------------------------------------------------------- | --------------- | ---------------------------------- |
| Making a cave, in Node, at twice the coins                                                        | 0.72–0.84 s     | 0.34–0.47 s, laid                  |
| Slowest physics step, widest blade at full speed                                                  |                 | 7.7 ms for 2,010 coins in 6 layers |
| Share of a 2,500 pile a belt through its middle takes                                             | 32–39% (7 wide) | 56–71% (11 wide)                   |
| Coins 5 or more nearer the hole after a blast from behind (2,010 coins, hole 40 away, open floor) | 1%              | 100%, with 18% banked              |

The whole game, played by the autopilot. The trial has twice the coins, twice the prices, wide belts through piles, and the
Hollow's heaps at 22, but none of the new layouts:

| Player                   | Minutes, now | Minutes, trial | Money left, now | Money left, trial |
| ------------------------ | ------------ | -------------- | --------------- | ----------------- |
| Thorough (3 seeds each)  | 81–84        | 84, 86, 94     | about 30,000    | about 14,000      |
| Rushing (1 seed, then 3) | 48           | 58, 65, 73     | 7,400           | about 4,000       |

At three times the prices, thorough took 114 to 134 minutes. That is why I recommend twice. Seeds differ by up to 20 minutes,
so these show the direction, not exact figures.

## Acceptance criteria

1. Heaps hold twice today's coins and the same gems. No pile is over 2,000 coins or 6 layers.
2. In every cave, untouched for 5 s, no coin hangs in the air and under 3% move more than one unit. Over 2 minutes, fewer than 10 are banked or drained.
3. Every cave's swap takes under 600 ms in the page (the worst today is 574). The 1,000 ms limit stays.
4. The widest blade at full speed through any cave's biggest pile never makes a physics step over 10 ms.
5. Each belt, bought and left alone, banks at least half of its pile.
6. Every pile has a barrel by it, which the dozer can reach without going through the pile. Blown where it stands, at least 80% of that pile ends nearer the hole or belt. Blowing every barrel in a cave loses under 2% of its coins down a drain.
7. Bringing down either wall of a side room sends at least 10% of its coins out through that end.
8. At twice the prices the thorough autopilot still buys all it buys today, ends with under 20,000, and takes 80 to 100 minutes, with at most 12 in the Hollow.
9. Three drones bank at least what they do today in every cave.
10. Every old save loads, and nobody loses money or anything they own.

**Criterion 9 may not be reachable.** With twice the coins in the old caves, drones banked more in three and 6 to 26% less in the
other four. If the new layouts do not fix that, the build stops there and I bring you the figures.

## Parts

Built on a branch, `more-coins`. Nothing lands until all of it is done.

- [x] **1. The maps.** All seven drawn with `npm run caves:map`, and approved. Check: `test/caves.test.ts` for reach, hauls and rock, 68 passed
- [x] **2. Laid piles:** criteria 1 to 4. Check: new `test/pile.test.ts`, `test/capacity.test.ts`, `npm run bench`, `smoke/budgets.spec.ts`
- [x] **3. Belts and rooms:** criteria 5 and 7. Check: `test/caves.test.ts`, `test/currents.test.ts`, `test/slow/`
- [x] **4. Barrels:** criterion 6. Check: `test/barrels.test.ts`, `test/blasts.test.ts`, `test/slow/blasts.test.ts`
- [x] **5. Old saves:** criterion 10. Check: `test/saves.test.ts`
- [x] **6. Prices and drones:** criteria 8 and 9, neither met in full: see below. Check: `npm run balance` on 3 seeds each, `npm run sim:check`
- [x] **7. Pictures, baselines and the full check**

### 1. The maps

`src/caves.ts` has new shapes, heaps, belts and rooms, reusing `plan`, `sideRoom`, `currentToHole` and `currentToDrain`.
`CaveSpec.barrels` becomes a list of places instead of a count, and `placeBarrels` in `src/cave.ts` goes.

**What drawing them changed**, put to the user with the maps:

- **Piles stand clear of the rock,** with a lane behind, and not in a notch: the machine has to get round to the barrel.
- **Side rooms have a wall at each end** (`shortCut`). The machine can only push, so a room with one door, packed to the back,
  could not be emptied; one with two is pushed right through. **Chambers** still have one door: their coins go just inside it,
  with room to turn behind them.
- The North Vault's second hole moves east. Where it was, its pile was nearer that hole than the belt, and the belt was hardly worth buying.
- **The mouths of the ways out are as wide as the ways,** or the machine could not be driven through them: a way one tile
  wide passed the test of reach. `test/caves.test.ts` now slides a disc 9.8 across, and `test/slow/wayout.test.ts` drives out.
- Lamps keep clear of currents and of the drains they end in, as geodes did. Both were held to the end of the current, and not to the drain past it.
- With the North Vault's belt bought, the nearest way out from its pile's barrel is sideways along the belt. Part 4 says which way that one throws.

**What playing them changed,** after they were approved: the mouths above; the Hollow's west pile 7 nearer the hole and its brook
as wide as the belts, since the first cave dragged; and a passage of the Deep wide enough for the widest blade.

### 2. Laid piles

- New **`src/pile.ts`**: given a heap, its counts and what is rock, it says where each coin and gem lies. A coin goes in an upper layer only if the three below it are there, so none hangs.
- `spawnCounted` in `src/stock.ts`, `scripts/simulate.ts` and `scripts/physics-bench.ts` each have their own copy of the dropping code. All three use `pile.ts` instead.
- **artshape-physics needs no change,** though this said it did: `asleep` is the game's to write, and a body marked so as it is spawned is taken for a sleeper on the next step.
- **`src/footing.ts`** wakes what a blade, a bucket, a belt or a horn leaves asleep on nothing, since the physics does not.
- `SETTLE_STEPS` in `src/game.ts` comes down from 90 to what the laid piles need, and the Deep's own `settle` goes.

### 3. Belts and rooms

- A belt is still one straight strip. Saved ids stay, and the new one is `warrens-belt`.
- Tried on the new maps, 11 wide and through the pile, each belt left alone for a minute banks 66 to 79% of its pile.
- **A side room's coins are banked against its walls,** half to each that still stands, and in the middle once both are down.
  Laid flat from wall to wall, at most 12% came out, and next to nothing with the dozer in the doorway, which is where it is
  when a wall falls.
- When a side room's wall falls, `src/game.ts` gives what is by the door, the wall's own bricks among it, one shove outward:
  40 out and 8 up at the wall, falling off to nothing 16 in. Tried, 15 to 17% comes out past the dozer in every room, and 34 to 38% with nothing there.
  At 24, or with the bricks left to fly inward, it is under 10%.
- The East Gallery's far pile moves 14 south. Where it is, its barrel throws 98 coins down the lava's drain, 3.5% of the cave; there, none.

### 4. Barrels

- `Barrels.update` in `src/barrels.ts` is handed a function that says which way is out. `src/game.ts` answers it from `nav.ahead`, 8 steps, over
  `nav.toHole`, so it follows corridors and never points at a drain. Not over `nav.dropField()`, as this said: with a belt bought that
  points at the belt, which is often sideways (106° off in the North Vault). The way to the hole is the same whatever has been bought.
- Loose coins and gems are thrown up to 22 away: 90 the way out, 30 outward from the barrel and 16 up, at the barrel, falling off to nothing at 22. Tried on the new maps, that puts 84 to 100% of every pile nearer the hole or a belt. Lighting other barrels stays at 13 and cracking geodes at 8.
- With no way out to be found, it throws every way, as now. The sparks lean the way the coins go.

### 5. Old saves

The save gains `layout`, a number. One without it that is part way through a cave **begins that cave again, full**, since its
rubble, barrels and heaps belong to the old map. It keeps its money, everything bought (that cave's belts too), and the ledger
of caves behind it. A way out already open stays open, and a finished game stays finished. New file: `test/saves/18-redrawn.json`.

### 6. Prices and drones

**The new layouts do not get the drones to criterion 9.** Three drones for two minutes, no belts, coins' worth banked:

| Cave    | Today, seeds 1-4 and 5-8 | New caves, seeds 1-4 | New caves, drones a third quicker with a wider blade, seeds 1-4 and 5-8 |
| ------- | ------------------------ | -------------------- | ----------------------------------------------------------------------- |
| Hollow  | 784, 821                 | 572                  | 1,051, 1,057                                                            |
| South   | 471, 478                 | 294                  | 702, 593                                                                |
| East    | 297, 264                 | 380                  | 606, 595                                                                |
| North   | 1,311, 1,366             | 1,361                | 2,259, 2,087                                                            |
| Warrens | 1,087, 839               | 303                  | 699, 718                                                                |
| West    | 458, 501                 | 387                  | 717, 639                                                                |
| Deep    | 486, 345                 | 330                  | 940, 727                                                                |

Quicker and wider is `BOT_SPEC` at 10 for 7.5, 16 for 12 and a blade of 9 for 7. **Put to the user, who chose it.** The Warrens is
still about a quarter down: today one of its heaps stands beside a hole.

That table is without belts, and with them the West Gallery is down as well, which was found after the choice was made. Three quicker
drones for two minutes, seeds 9-16, against the old caves and drones:

| Cave, with its belt     | Today | New caves, quicker drones |
| ----------------------- | ----- | ------------------------- |
| South                   | 938   | 2,167                     |
| East                    | 1,811 | 3,013                     |
| North                   | 1,490 | 3,379                     |
| Warrens, which had none | 843   | 1,841 (672 without it)    |
| West                    | 3,058 | 2,173                     |
| Deep                    | 1,891 | 3,799                     |

The West's belt alone takes more than it did, 930 against 622. It is the drones that bring it less: 1,243 against 2,436. With the drones
as they were it was 2,134 on seeds 1-8, so the choice stands. **Criterion 9 is missed in the Warrens until its belt is bought, and in the
West once its is.**

Every price in `src/economy.ts` and every belt in `src/caves.ts` doubles, and the out-of-date note about the cave holding 19,000 is corrected. So
do the gems in the geodes, or a geode would be 2.7% of the Hollow where it is meant to be about a twentieth of its cave.

**A player hauling, blind to the drones,** over all seven caves, seeds 1-6, two minutes: the quicker drones hold it up for under
0.01 s a minute against 0.07 s for today's, and it delivers 39 a minute against 41.

**The whole game** on the final maps, thorough, seeds 1-3. The autopilot had two faults that are put right: it went back for one coin it
kept driving past, and it never lit a barrel.

| Criterion 8             | Asked        | Drones as they are     | Quicker drones         |
| ----------------------- | ------------ | ---------------------- | ---------------------- |
| Minutes, the whole game | 80 to 100    | 91, 95, 99             | 93, 94, 98             |
| Minutes, the Hollow     | 12 at most   | 11.5, 14.6, 15.6       | 11.5, 14.6, 15.6       |
| Money left              | under 20,000 | 24,776, 24,701, 25,678 | 26,088, 22,047, 25,498 |

Seeds 4-6, quicker drones: 88, 90 and 95 minutes, the Hollow 14.3, 10.9 and 14.6, and 24,125, 24,416 and 24,778 left.

**The Hollow and the money left miss what was asked.** The Hollow's way out opens at 8 to 10 minutes, and the rest is a thorough player
chasing strays. More would have to be paid for less to be left, and three times today's prices was found too long. Both were told to the user.

### 7. Pictures, baselines and the full check

- **Meant to move:** nearly all 54 pictures, and the balance, sim, bench and budgets baselines. I look at every picture and explain every figure.
- New pictures: a pile with a trench through it, a blast from behind a pile, and a side room spilling.
- `README.md` and `CLAUDE.md` where they describe heaps, belts, barrels and prices.

## Edge cases

- **Reload:** heaps come back as smaller laid piles with what was left in them, at their own places, as now.
- **Rock:** piles are cut to the bay they stand in, and nothing is laid in rock.
- **Blasts:** a carried coin is not thrown. A barrel pushed elsewhere throws toward the way out from there, or every way if there is none. Gems from a cracked geode fly as they do now.
- **A belt bought under a pile, a wall or chamber opened beside one, or a scoop taking from the bottom:** what rested on it wakes, so nothing is left hanging.
- **Leaving, the toll and the ledger:** no new rules. Each works from the cave's own figures.
- **The end:** the Deep has room for its 7,200 coins and the vein's 2,500.
- **Phone:** no new controls.

## Performance risk

- **Drawing** at twice the coins, old layouts, finest detail: the worst cave goes from 4.9 to 6.6 ms. The start-up check allows 8 and steps detail down past that.
- **Phones have not been timed,** and I cannot time one from here. Someone should play it on one before release.

## Decisions for you

Approving takes the recommended answer to each.

1. **Prices.** Recommended: twice. People part way through will find things dearer, but keep what they have.
2. **A save part way through a cave.** Recommended: begin that cave again, full. They lose progress in one cave, and can earn all of it again.
3. **A belt in the Warrens.** Recommended: yes, at 1,100. It is the only later cave without one.
4. **Chambers at 300 coins.** Recommended: yes, so that a secret looks like one.

## Verifying

- Each criterion is a test first, seen failing, then checked by putting the fault back.
- `npm run check` green, fuzz seeds 1 to 24 clean, and `npm run leaks` for an hour of play. The fuzzer already buys belts, lights barrels and breaks walls, and gains "blow a pile from behind".
- Pacing and drones are looked at on seeds not used for tuning.
- **You play it before it lands.** No one has yet driven through a laid pile, and whether it feels good is yours to judge.

## Landing

Maps and tuning are done here. The rest is built by the `builder` agent on `sonnet`, one part at a time. Commits, the push and the physics release each wait for your word.

## Not in this

- Hoards that only a blast opens, bent belts, or anything but the blade breaking walls.
- More than three drones, or changes to how they choose.
- The sinkhole rooms and rockfalls from `docs/plans/reasons-to-play.md`.
