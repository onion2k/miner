# A drone shows when it is making way for you

State: built, and taken out again the same day, 2026-12-22. Nothing of it is in the game.

It worked as planned, but it was not wanted: it is better that the drones are clever without it being called out. What
is below is kept as a record of what was tried. The built version is commit `78919ab`.

Facts hold on pushminer `7db32ff`.

## Context

Drones now clear the player's road before the player gets there, but nothing on screen says so: a drone leaving your road
looks like any drone going about its business. The aim is that you can see it has read where you are going. It is for
looks only, and changes nothing a drone does.

## What it does

- A drone making way for you turns from white to blue, with a small blue glow at its beacon, and fades back once it is done.
- It is only for you. Drones making way for each other show nothing, nor does one working round you while you are parked.

## What I tried, in a throwaway copy

**Changing only the beacon's colour does not work.** The drone is white and usually in your headlights, which wash a
coloured lamp out: faint in the South Gallery, all but invisible on the North Vault's ice. Five times brighter, it floods
the cave with colour and is still weak on the ice. Colouring the body shows in all four caves I drew (those two, the
Warrens and the Deep). The comparison picture was sent with this plan.

**Shown as it happens, it would flicker.** A drone makes way in bursts of a frame or two. Hauling player, three drones,
seven caves, seeds 9 to 16:

| Held on after it last made way | Signals a drone a minute | Shorter than 0.2 s | Typical length | Lit |
| ------------------------------ | ------------------------ | ------------------ | -------------- | --- |
| Not held                       | 43                       | 89%                | 0.02 s         | 10% |
| 0.5 s                          | 3.6                      | none               | 1.9 s          | 15% |
| 1 s                            | 2.6                      | none               | 3.0 s          | 18% |

Nine in ten start within 30 units of the player, so nearly all would be seen.

## Acceptance criteria

1. The signal is full within 0.1 s of a drone making way for the player, holds for 0.5 s after it last did, then fades over 0.25 s.
2. Over the run above, at most 5 signals a drone a minute, and none shorter than 0.5 s.
3. Making way for another drone, or a parked player, shows nothing. The autopilot's own machine never signals.
4. With no signal, a drone is drawn exactly as it is today.
5. The blue can be told from white in the South Gallery, North Vault, Warrens and Deep.
6. The drones do exactly what they did: `sim:check` gives the same figures to the last digit, before and after.

## Parts

- [x] **1. The signal**, headless: criteria 1, 2, 3 and 6. Check: `test/right-of-way.test.ts`, `test/sim.test.ts`, `npm run sim:check`
- [x] **2. The look**: criteria 4 and 5. Check: `test/machine.test.ts`, `smoke/progress.spec.ts`, `npm run look`

### 1. The signal

- **`src/tools.ts`**: `Bot` gains `signal`, 0 to 1. `giveWay` already has the one branch that is for the player, where
  `offRoad` answers; it marks it there, and `Bot.update` moves the signal on by `dt`. It is read by nothing that decides.
- **`src/debug.ts`**: each of `state().bots` gains `signal`, beside `yielding`.
- **`scripts/simulate.ts`** reports signals a drone a minute and the shortest. Reported, and not held by the gate.
- **`src/invariants.ts`**: a signal is always from 0 to 1. The fuzzer's `at a drone` action already sets it off.

### 2. The look

- **`src/scene-dynamic.ts`**: the drones' hull group takes a colour for each drone, as the barrels do (`materials`, then
  `target.tint`), from white to the signal's blue. `DrawnBot` gains `signal`.
- **`src/lighting.ts`**: `Lit` gains an optional `signal`. The beacon's light goes from orange to blue and from 9 units'
  reach to 16, and a glow is laid at `ANCHORS.beacon`, breathing about once a second.
- **The blue** is said once, in `src/machine.ts` beside the beacon's anchor, so that neither imports `tools.ts`.
- `src/main.ts` needs nothing new: it already hands the drones to both.

## Edge cases

- **Paused:** the signal moves by the game's own time, so it stops with the game. Nothing is against the clock.
- **Save, leaving, the hole, toll, ledger:** not reachable. It is not saved, and a new cave has new drones.
- **Three drones at once:** each has its own. The glow gives up its place if the frame's glows are full, as others do.
- **A drone going on ahead of you down a corridor** stays lit as long as it does so. One signal in ten lasted over 5 s.
- **Flashing:** it breathes and never flashes, for players whom flashing harms.
- **Your own paint:** Deep Sea is nearly the same blue. The drone is smaller and fades back, but I have not drawn the two together; part 2 does.
- **Phone:** nothing new to touch; looked at once at phone size.

## Decisions

1. **Colour.** Recommended: blue. Green is lost among the jungle's floor and the Warrens' mushrooms, and amber makes a
   drone look like your own yellow machine.
2. **How long it holds.** Recommended: 0.5 s. A whole second is calmer, but the drone stays blue after it has gone back to work.
3. **The minimap's dots.** Recommended: leave them. They are under 3 pixels across, and nearly every signal is near you anyway.

## Performance risk

Small, and not yet measured: one glow and 16 bytes a drone, and a beacon light that reaches further. `measureFrame` with three drones
signalling in the Warrens and the Deep, against `7db32ff`.

## Tests, seen failing first and mutation-checked

- `test/right-of-way.test.ts`: rises, holds and fades; nothing for another drone, nor for a parked player.
- `test/sim.test.ts`: criterion 2, on a short run.
- `test/machine.test.ts`: a drone with no signal has today's light and colour and no glow; a full one has the blue, at its beacon.
- `smoke/progress.spec.ts`: the step with a drone on the road also asks for its signal, and for its going out after.
- `smoke/look.spec.ts`: one new picture, `making-way.png`, in the Warrens.

## Verifying

- `npm run check` green, fuzz seeds 1 to 24 clean, and `npm run look`.
- **Pictures:** an existing one may move only if a drone in it is making way at that moment. Each is looked at. Any other that moves is a fault.
- **No baseline is meant to move.** If one does, stop and say so.
- **You see it in play** before it lands. Whether it is charming or distracting is yours to judge.

## Landing

Built by the `builder` agent on `sonnet`, as one commit. The commit and the push each wait for your word.

## Not in this

- A sound, an arrow for the way it is going, or a signal between drones.
- Any change to how drones predict you. Both ideas for that were tried and did not help.

## As built

- **How often:** over the run in criterion 2, 3.1 signals a drone a minute, the shortest 0.75 s. It is fewer than the table's
  3.6 because the fade bridges more of the gaps. The North Vault has the most, 5.1, and the Deep the fewest, 0.8.
- **The drones** do what they did: the drone gate's figures are the same to the byte, with this and without.
- **A frame** with three drones signalling costs the same within 0.1 ms, which is as fine as the clock reads: 2.6 ms in the
  Warrens, before and after, and in the Deep 2.1 before and 2.2 after.
- **Pictures:** no existing one moved. `making-way.png` is new.
- **Deep Sea paint** is near the signal's blue, and nearest on the ice. The player's machine is darker and much the bigger.
- **The glow** at the beacon is faint in bright light. It is the body's colour that is seen.
