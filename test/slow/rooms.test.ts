/** Every belt, every wall of every side room, and every hidden chamber (criteria 5 and 7). */
import { describe, expect, it } from 'vitest';
import {
  BELTS,
  CHAMBERS,
  ROOMS,
  beltTakes,
  chamberSpills,
  expectSettled,
  roomWalls,
  wallSpills,
} from '../room-helpers';

describe('every belt, bought and left alone for a minute (criterion 5)', () => {
  it.each(BELTS)('%s: %s banks at least half of its pile', (id, belt) => {
    expect(beltTakes(id, belt)).toBeGreaterThanOrEqual(0.5);
  });
});

describe('every wall of every side room (criterion 7)', () => {
  it.each(ROOMS.flatMap((id): [string, number][] => roomWalls(id).map((w) => [id, w])))(
    '%s wall %i lets a tenth of the room out past the dozer',
    (id, w) => {
      const { game, share } = wallSpills(id, w);
      expect(share).toBeGreaterThanOrEqual(0.1);
      expectSettled(game, `${id} wall ${w}`);
    },
  );
});

describe('every hidden chamber', () => {
  it.each(CHAMBERS)('%s spills a tenth of itself out past the dozer', (id) => {
    const { game, share } = chamberSpills(id);
    expect(share).toBeGreaterThanOrEqual(0.1);
    expectSettled(game, id);
  });
});
