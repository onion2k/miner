/**
 * What a frame is made of that a slower machine can do without, and the order it is given up in.
 *
 * Each step gives up one thing and keeps what the last gave up, so the page can go down them, timing a frame at each,
 * until one fits (`calibrate.ts`). What is least missed goes first, and the coins last, since they are what the game is
 * about. The headlight's shadow is on no step: without it the machine floats.
 *
 * Only a list: nothing here draws, or knows how.
 */

/** What a frame is drawn with. */
export interface Quality {
  /** Whether the headlight's beam is seen in the dust. */
  shafts: boolean;
  /** Whether what lies close together darkens where it meets. */
  contact: boolean;
  /** Whether what is worn, scratched and dented shows it (`surfaces.ts`). */
  relief: boolean;
  /** The rung of the coins' own ladder: 0 the most detail. */
  coins: number;
}

/** Every step, from everything down, for coins with `coinRungs` rungs of detail. */
export function qualityLadder(coinRungs: number): Quality[] {
  const steps: Quality[] = [{ shafts: true, contact: true, relief: true, coins: 0 }];
  const give = (up: Partial<Quality>) => steps.push({ ...steps[steps.length - 1], ...up });
  give({ shafts: false });
  give({ contact: false });
  give({ relief: false });
  for (let coins = 1; coins < coinRungs; coins++) give({ coins });
  return steps;
}
