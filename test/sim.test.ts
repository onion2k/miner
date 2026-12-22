import { describe, expect, it } from 'vitest';
import { SIM_DEFAULTS, simulate } from '../scripts/simulate';

describe('the drone simulation', () => {
  it('runs the same from the same seed, and leaves Math.random as it found it', () => {
    const random = Math.random;
    const options = { ...SIM_DEFAULTS, seconds: 6 };
    const a = simulate(options, 3),
      b = simulate(options, 3);
    expect(a).toEqual(b);
    expect(Math.random).toBe(random);
  });

  it('gets something down the hole', () => {
    // in the Hollow, whose heaps are a short push from the hole
    const r = simulate({ ...SIM_DEFAULTS, cave: 'hollow', seconds: 14 }, 1);
    expect(r.banked).toBeGreaterThan(0);
    expect(r.hole).toBeGreaterThan(0);
  });

  it('reports the smaller hole’s share of what was banked: nothing in a cave with one hole, at most half in one with two', () => {
    const one = simulate({ ...SIM_DEFAULTS, cave: 'hollow', seconds: 14 }, 1);
    expect(one.banked).toBeGreaterThan(0);
    expect(one.holeShare).toBe(0);
    // Twenty seconds is the least that banks anything on this seed (ten and fourteen bank nothing, and a share of
    // nothing proves nothing); thirty took long enough to pass five seconds with the rest of the suite running.
    const two = simulate({ ...SIM_DEFAULTS, cave: 'north-vault', drones: 2, seconds: 20 }, 1);
    expect(two.banked).toBeGreaterThan(0);
    expect(two.holeShare).toBeGreaterThanOrEqual(0);
    expect(two.holeShare).toBeLessThanOrEqual(0.5);
  });
});

describe('the hauling player', () => {
  const haul = { ...SIM_DEFAULTS, haul: true, drones: 0 };

  it('delivers something with no drones about, and nothing is beside it or holds it up', () => {
    const r = simulate({ ...haul, cave: 'hollow', seconds: 20 }, 1);
    expect(r.delivered).toBeGreaterThan(0);
    expect(r.beside).toBe(0);
    expect(r.heldUp).toBe(0);
  });

  it('gives the same figures from the same seed', () => {
    const options = { ...haul, cave: 'hollow', drones: 3, seconds: 20 };
    const a = simulate(options, 2);
    expect(a.delivered).toBeGreaterThan(0);
    expect(simulate(options, 2)).toEqual(a);
  });

  it('reports what it delivers by the minute, not the run', () => {
    // no push ends between the twentieth second and the twenty-second, so both runs delivered the same coins
    const coins = (seconds: number) => (simulate({ ...haul, cave: 'hollow', seconds }, 1).delivered * seconds) / 60;
    const short = coins(20);
    expect(short).toBeGreaterThan(0);
    expect(coins(22)).toBeCloseTo(short, 6);
  });

  it('has drones against it in the North Vault', () => {
    const r = simulate({ ...haul, cave: 'north-vault', drones: 3, seconds: 20 }, 1);
    // asked before the machines are pushed apart, this run has three and a half seconds a minute of it; asked
    // after, when what is left is what the pushing could not undo, under one
    expect(r.beside).toBeGreaterThan(2);
    expect(r.heldUp).toBeGreaterThan(0);
  });
});
