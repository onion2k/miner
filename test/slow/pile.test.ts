/** Every cave left alone for two minutes: a laid pile stays where it is laid, and nothing runs off it. */
import { describe, expect, it } from 'vitest';
import { RUN, gameIn, withSeed } from '../helpers';
import { wait } from '../waking-helpers';

describe('a cave left alone for two minutes (criterion 2)', () => {
  it.each(RUN.map((c) => c.id))('%s banks and drains fewer than ten things', (id) => {
    let gone = 0;
    const game = withSeed(1, () => gameIn(id, {}, { banked: () => gone++, drained: () => gone++ }));
    const { live } = game.world;
    wait(game, 120);
    expect(gone).toBeLessThan(10);
    expect(live - game.world.live).toBeLessThan(10);
  });
});
