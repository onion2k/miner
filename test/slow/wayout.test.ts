/**
 * A machine really does drive out of every cave that has a way out, from among its coins, as soon as the way opens.
 * The widths in `test/caves.test.ts` say there is room; this says the room is found.
 */
import { describe, expect, it } from 'vitest';
import { Autopilot } from '../../src/autopilot';
import { RUN, gameIn, withSeed } from '../helpers';

const DT = 1 / 60;

describe('driving out of a cave', () => {
  for (const spec of RUN.filter((s) => s.exit)) {
    it(`gets the autopilot out of ${spec.id} within 90 s of the way opening`, () => {
      withSeed(1, () => {
        const game = gameIn(spec.id);
        const pilot = new Autopilot(game, 'rusher', { shop: false });
        // some pushing first, so that it sets off from among the coins and not from the way in
        for (let f = 0; f < 20 * 60; f++) pilot.step(DT);
        game.economy.open();
        for (let f = 0; f < 90 * 60 && !game.left; f++) pilot.step(DT);
        expect(game.left, `left at ${game.dozer.x.toFixed(0)},${game.dozer.y.toFixed(0)}`).toBe(true);
      });
    }, 120_000);
  }
});
