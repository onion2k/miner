/** A minute of the autopilot's play, held to what `npm run leaks` lets it keep. It plays a cave, so it is a slow test. */
import { describe, expect, it } from 'vitest';
import { Autopilot } from '../../src/autopilot';
import { gameIn, withSeed } from '../helpers';
import { patchesOf } from '../patches';

describe('what the autopilot keeps', () => {
  it('stays under the ceiling on patches swept, after a minute at work in the cave it was built for', () => {
    withSeed(3, () => {
      const game = gameIn('south-gallery', { engine: 3, blade: 2 });
      const pilot = new Autopilot(game, 'thorough', { shop: false });
      for (let f = 0; f < 60 * 60; f++) pilot.step(1 / 60);
      expect(pilot.sweptPatches).toBeLessThanOrEqual(patchesOf('south-gallery'));
    });
  });
});
