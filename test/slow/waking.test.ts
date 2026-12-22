/**
 * What a change wakes, in every cave: `test/waking.test.ts` does the South Gallery's. Each belt is bought in a cave at
 * rest on a few seeds, which takes seconds.
 */
import { describe, expect, it } from 'vitest';
import { RUN } from '../helpers';
import { leftHangingBy, rock, wakesWhatLeansOn } from '../waking-helpers';

describe('waking, cave by cave', () => {
  it('leaves next to nothing hanging over the belts of the run', () => {
    let left = 0,
      runs = 0;
    for (const spec of RUN)
      for (const { id } of spec.belts)
        for (const seed of [1, 2]) {
          left += leftHangingBy(spec.id, id, seed);
          runs++;
        }
    expect(runs, 'belts bought').toBeGreaterThan(10);
    // one, as measured, as with the whole cave woken: a coin may doze off a hair over its pile. With nothing woken, 16
    expect(left).toBeLessThanOrEqual(4);
  });

  for (const spec of RUN)
    for (const gone of rock(spec))
      it(`wakes what leans on rock that goes: ${spec.id}, ${gone.name}`, () => wakesWhatLeansOn(spec.id, gone));
});
