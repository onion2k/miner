/** What sleeps on nothing is woken, and what something other than a body holds up is let lie, for as long as it does. */
import { beforeEach, describe, expect, it } from 'vitest';
import { Footing } from '../src/footing';

const COIN = 0,
  GEM = 1,
  STIR = 2;

/** Three bodies: a coin asleep off the floor in a corner of the rock, a gem beside it, and one a little way off that is always moving. */
function corner() {
  const world = {
    count: 3,
    capacity: 3,
    alive: [1, 1, 1],
    asleep: [1, 1, 0],
    carried: [0, 0, 0],
    x: [5, 9, 6.5],
    y: [5, 9, 5],
    z: [2, 1, 0.42],
    r: [0.42, 1, 0.42],
    wake(i: number) {
      woken.push(i);
      world.asleep[i] = 0;
    },
  };
  const woken: number[] = [];
  const footing = new Footing(3, 0, 0, 20, 20);
  /** Long enough for a look, whichever step it is on; and what was woken by it. */
  const look = () => {
    woken.length = 0;
    for (let f = 0; f < 10; f++) footing.step(world);
    return [...woken];
  };
  /** The gem against the coin and under its middle, holding it up; or over where it does not. */
  const hold = (held: boolean) => {
    world.x[GEM] = held ? 5.6 : 9;
    world.y[GEM] = held ? 5.6 : 9;
  };
  return { world, look, hold };
}

describe('footing', () => {
  let c: ReturnType<typeof corner>;
  beforeEach(() => {
    c = corner();
    expect(c.world.asleep[STIR], 'something is moving by it').toBe(0);
  });

  it('wakes what is on nothing, once: back where it was, it is on something that is not a body', () => {
    expect(c.look()).toEqual([COIN]);
    c.world.asleep[COIN] = 1;
    expect(c.look()).toEqual([]);
  });

  it('wakes it again if a body has held it up since, and gone', () => {
    // squeezed between the rock and a gem, a coin was woken and settled back; then the gem rolled off, and it hung there
    expect(c.look()).toEqual([COIN]);
    c.world.asleep[COIN] = 1;
    c.hold(true);
    expect(c.look(), 'held up').toEqual([]);
    c.hold(false);
    expect(c.look(), 'on nothing').toEqual([COIN]);
  });
});
