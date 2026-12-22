# Draw only what is in view

State: built, all four parts.

Agreed 2026-12-22.

Facts hold on pushminer `30e1655`, artshape-render `v0.49.1` (its main was at `734344a`).

## Context

Every coin and all the rock are drawn three times a frame (the headlight's shadow map, the occlusion's depth, the
scene), on the screen or not. In the Deep that is 8.1M triangles a frame, of which about 0.3M can be seen from the
usual camera. The aim is the same picture, to the pixel, for less.

A prototype was built in a throwaway copy and timed. It changed the plan the review gave:

- **The coins are most of the saving, and need nothing from the renderer.** They can be culled in Pushminer alone,
  on the v0.23.0 it pins.
- **The rock is worth about a further 1 ms in the Deep (0.8 to 1.2), and 0.1 to 0.4 elsewhere.** It needs a renderer release, and
  Pushminer moved from v0.23.0 to it.

| Fastest frame, ms (triangles) | Now        | Coins culled (part 1) | Coins and rock (part 4) |
| ----------------------------- | ---------- | --------------------- | ----------------------- |
| Deep, at the hole             | 5.3 (8.1M) | 3.1 (2.7M)            | 1.9 (0.3M)              |
| Deep, at the heaps            | 5.5 (8.1M) | 3.6 (3.3M)            | 2.4 (0.9M)              |
| Deep, from as high as it goes | 6.6 (8.1M) | 4.7 (3.6M)            | 3.8 (1.6M)              |
| Deep, plainest coins, hole    | 3.7 (3.1M) | 3.1 (2.7M)            | 1.9 (0.3M)              |
| Warrens, at the hole          | 3.7 (3.5M) | 2.9 (1.8M)            | 2.5 (0.8M)              |
| South Gallery, at the heaps   | 4.4 (3.8M) | 3.6 (2.1M)            | 3.5 (1.6M)              |

M4 Pro, variants in turn in one page, on v0.49.1, with other work on the machine. The page's own work to write and
encode a frame also falls, from about 0.3 ms to between 0.12 and 0.23. **Not measured:** any phone or slower machine. Those are
where the rock should matter most, since they draw the plainest coins, but that is a guess.

**Part 1 stands alone.** It can land and be the end of it; parts 2 to 4 are worth it for the Deep and, probably,
weak machines.

## Parts

- [x] **1. Pushminer: the coins and loose things out of view are not drawn**
- [x] **2. artshape-render: a static group can be drawn in spans, each only where it is seen**
- [x] **3. Pushminer: the pin moved to that release, and nothing else**
- [x] **4. Pushminer: the rock, stones and dressing handed over in spans**

Parts 1 and 2 share no files and can be built side by side. 3 needs 2 released; 4 needs 3.

### 1. The coins (pushminer)

**New `src/sight.ts`**, headless: what a frame can show.

- `sightOf(view, lamps)` gives the planes of the camera, and of each lamp that casts a shadow. Use `frustumPlanes`
  (`artshape-render/game/grass`) and `spotShadowMatrix` (`.../game/shadows`), both already in v0.23.0. Hand
  `spotShadowMatrix` a `near` of 0, which it floors: that takes in a little more than the renderer's own near, never less.
- `inSight(sight, x, y, z, radius)`: inside **any** of them. The lamp counts because a heap off the screen can cast a
  shadow onto it: left out, 4 of 48 aimed scenes in the South Gallery changed.

**`src/lighting.ts`**: `SceneLights` lists the lamps that cast (position, direction, outer cone, radius) beside `shadowed`.

**`src/scene-dynamic.ts`**: `DynamicFrame` gains `sight?`; left out, everything is drawn.

- `bodies()` skips a coin, gem, bar, brick or geode out of sight, by its mesh's own reach from its middle, worked out
  once from the meshes. With no margin, 13 of 60 views changed.
- They are skipped **in the order they are in**. Sorting them flipped a pixel where two coins tie in depth.
- `awake` still counts every body.
- Hand `move` only what is written, `m.subarray(0, n * 16)`: 551 KB a frame becomes 2 to 64.
- Barrels stay as they are: few, and coloured by place.

**`src/main.ts`**: `upload()` passes the sight. Two cases draw everything:

- **`?day`**, since the sun's map wants what is off the screen.
- **The measuring at boot.** `calibrate` times the first frame, at the way in, with hardly a coin in view. Culled, it
  would choose finer coins than the machine can draw at a heap. `measureFrame` takes whether to draw it all.

**`src/debug.ts`**: `compareSight()` draws the frame as it stands whole and culled, with the clock still (`dt` 0), and
gives how many bytes differ and how many things each drew.

### 2. Spans (artshape-render)

`GameGroup.spans?: { of: 'triangles' | 'placements'; list: readonly Span[] }`, a `Span` being `{ first, count, box }`,
`box` the existing `Box` from `shadows.ts` in world units. One group, one set of buffers, only the spans in view drawn.

**Why not a group a chunk:** in the Deep that is 847 groups, and `setStatic`, called on every wall hit, goes from 2 ms
to 14. In spans it stays at 1 to 2.

- **New `src/game/frustum.ts`**, pure: `frustumPlanes` and `boxInFrustum` moved out of `grass.ts` (which still exports
  `frustumPlanes`: a rename breaks somebody), `checkSpans`, and `runsInView`, which joins neighbours into one draw. The
  box test has a slack in proportion to its numbers, so it holds in millimetres and in tenths of a metre.
- **`renderer.ts`**: the sun's map, each spot's, the occlusion's prepass and the scene pass each test against their own
  matrix. The kept bake and the water's mirror draw a spanned group whole.
- **Refused, by name:** spans on a dynamic group (it would move out of its box), with `sway` or clear water, `triangles`
  on more than one placement, and a list that leaves a gap, overlaps or falls short of the group.
- No shader, layout or pipeline changes, so a game that asks for none compiles and draws what it did.

### 3. The pin (pushminer)

`npm install 'artshape-render@github:onion2k/artshape-render#v<new>'`: editing the tag alone keeps the old commit.
Tried on v0.49.1 in a copy with nothing in Pushminer changed: it type-checks, and all 53 pictures match. The rest of
`npm run check` has not been run on it. Whether the jump costs frame time by itself is **not known**: my readings went
from 29% quicker to 34% slower, with the machine busy. Time it against v0.23.0 on a quiet machine, and stop and say so if it does.

### 4. The rock (pushminer)

- **New `src/spans.ts`**, pure: `spanned(group, side)` sorts a group's triangles or placements by the square of the
  floor they stand in, keeping their order within it, and gives the spans with their boxes. `side` is 64 units (16
  tiles): 32 and 48 timed the same with more draws.
- **`src/scene-static.ts`**: `ground()` hands the surface, stones, spires and dressing over in spans, and keeps the whole
  list with the terrain it was made from. Today the stones are placed again on every wall hit. Holes, currents,
  belts, lamps and brick walls are left whole.

## Tests, seen failing first and mutation-checked

**Part 1**

- `test/sight.test.ts`: in view, off each side, behind, and on the edge by its radius; in the lamp's cone and off the
  screen; no lamps. Against a brute-force check over seeded cameras, narrow (phone) and wide.
- `test/scene-dynamic.test.ts`: out of view not written; the order kept; everything with no sight; `awake` unchanged;
  every kind; at capacity.
- `smoke/sight.spec.ts`: 60 seeded views in each of the seven caves, and the aimed headlight scenes, with **no byte
  different** and fewer drawn. Everything drawn in `?day` and while measuring, by counting `drawIndexed` as the sun's test does.
- Put back, each must fail one of them: no radius, no lamp, sorted order, culled while measuring.

**Part 2**

- `frustum.test.ts`: the box test against brute force, runs joined, each refusal.
- `spans.gpu.test.ts`: whole and in spans the same bytes for camera, sun, spot, occlusion, `keep`, four samples and the
  mirror, in both units; fewer draws when out of view. Every golden unchanged. A `standard spans` scene in `perf:gpu`.
- README, its `CLAUDE.md` (model features, consumers, test counts).

**Part 4**

- `test/spans.test.ts`: every triangle and placement once, each inside its box, order kept within a square.
- `test/scene.test.ts`: a wall hit reuses the ground; a chamber or the way out opening makes it again.
- `smoke/sight.spec.ts` with the rock culled too.

## Verifying each part

- `npm run check` green in Pushminer; the quick check, `test:gpu` and `perf:gpu` in artshape-render.
- **No picture and no baseline is meant to move.** One that does is a fault to find, not a file to write again.
- `measureFrame` before and after, in turn, in the views of the table. The swap budget is the one to watch in part 4:
  the time to sort the rock has not been measured.
- Fuzz seeds 1 to 24. No new fuzzer action or invariant: a player can do nothing new, and the game's state is not touched.

## Landing

- **artshape-render has work waiting on its main that is not this:** the sway, not yet released and written down as
  v0.50.0. Part 2 is built on a branch in a worktree of its own. Its number, and whether the sway goes out first or with
  it, is asked before anything is tagged.
- Each commit, tag and push waits for your word.
- **Who builds it:** the parts are written for `sonnet`, by the `builder` agent or a session switched to it.

## Not in this

- **Rebuilding only the rock that changed** (the review's fifth). I said this work would lead to it. In spans it does
  not: the rock stays one mesh. It would be planned by itself.
- Coarser rock or coins far off, or skipping what is hidden behind rock.
- The coins and bricks that fall asleep in mid-air when a chamber or wall opens.

## As built

On artshape-render v0.51.0, 2026-12-22. The fastest frame on an M4 Pro in ms, the builds drawn in turn with nothing else
on the GPU and every page but the one being measured held still: left drawing, the others make every figure too high.

| Fastest frame, ms (triangles) | Before     | Part 1     | Part 4     |
| ----------------------------- | ---------- | ---------- | ---------- |
| Deep, at the hole             | 5.0 (8.1M) | 2.9 (2.7M) | 1.9 (0.3M) |
| Deep, at the heaps            | 5.1 (8.1M) | 3.3 (3.3M) | 2.2 (0.9M) |
| Deep, from as high as it goes | 6.1 (8.1M) | 4.6 (3.9M) | 3.7 (2.0M) |
| Deep, plainest coins, hole    | 3.2 (3.1M) | 2.9 (2.7M) | 1.9 (0.3M) |
| Warrens, at the hole          | 3.4 (3.5M) | 2.8 (1.8M) | 2.4 (0.8M) |
| South Gallery, at the heaps   | 4.1 (3.8M) | 3.4 (2.1M) | 3.2 (1.6M) |

- The move from v0.23.0 to v0.51.0 costs nothing by itself.
- **The stones are not the same to the pixel.** Culled and whole are the same to the byte, but sorting the stones and
  dressing by square changes which of two that touch is drawn where they tie in depth: one pixel in 5 of 126 views,
  against the build before. The rock's own triangles, sorted, change nothing. Left whole, the stones would cost the Deep
  0.2 to 0.4 ms.
- Making a cave's ground takes longer, by 13 ms in the Deep (107 to 120): on entering it, and when a chamber or the way
  out opens. A wall hit takes 0.2 ms there where it took 2.4, before the renderer is handed the scene.
- Still not measured: any phone, slower machine or other browser.
