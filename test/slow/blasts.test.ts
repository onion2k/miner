/** Every pile of every cave blown from behind, and every barrel of each at once (criterion 6). */
import { afterEach, describe, expect, it } from 'vitest';
import { blowAll, blowPile } from '../blast-helpers';
import { RUN } from '../helpers';
import { expectSettled } from '../room-helpers';

const WITH = RUN.flatMap((c) => (c.belts.length ? [false, true] : [false]).map((b): [string, boolean] => [c.id, b]));

// Each test here runs for a second or so without stopping, and the file for more than a minute. The worker's own word
// to the runner is timed out at a minute, and is only heard between turns of the event loop, so one is given.
afterEach(() => new Promise((done) => setImmediate(done)));

describe('every pile with the barrel by it blown (criterion 6)', () => {
  it.each(WITH.flatMap(([id, belts]) => RUN.find((c) => c.id === id)!.heaps.map((_, k) => [id, k, belts] as const)))(
    '%s pile %i, belts bought %s, goes on its way',
    (id, k, belts) => {
      const { game, share } = blowPile(id, k, belts);
      expect(share).toBeGreaterThanOrEqual(0.8);
      expectSettled(game, `${id} pile ${k}`);
    },
  );
});

describe('every barrel of a cave at once', () => {
  it.each(WITH)('%s, belts bought %s, loses under a fiftieth of its coins down a drain', (id, belts) => {
    const { game, share } = blowAll(id, belts);
    expect(share).toBeLessThan(0.02);
    expectSettled(game, id);
  });
});
