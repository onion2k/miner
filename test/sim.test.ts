import { describe, expect, it, vi } from 'vitest';
import { SIM_DEFAULTS, heldUpBy, simulate } from '../scripts/simulate';
import { Dozer } from '../src/dozer';
import { Foreman, type Bot } from '../src/tools';
import { TEST_GRID, grid } from './helpers';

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
    // no push ends between the eighteenth second and the twentieth, so both runs delivered the same coins
    const coins = (seconds: number) => (simulate({ ...haul, cave: 'hollow', seconds }, 1).delivered * seconds) / 60;
    const short = coins(18);
    expect(short).toBeGreaterThan(0);
    expect(coins(20)).toBeCloseTo(short, 6);
  });

  it('is not told to leave its own heap alone, as the drones’ foreman is told to leave it', () => {
    // which player each foreman asked was handed, by whether it was asked for the player's mind or for a drone
    const handed = { player: new Set<unknown>(), drones: new Set<unknown>() };
    let playerDozer: unknown;
    const spy = vi.spyOn(Foreman.prototype, 'choose');
    try {
      simulate({ ...haul, cave: 'hollow', drones: 3, seconds: 4 }, 1);
      spy.mock.calls.forEach(([bot], k) => {
        const own = bot.dozer.owner === 0;
        if (own) playerDozer = bot.dozer;
        handed[own ? 'player' : 'drones'].add((spy.mock.contexts[k] as Foreman)['player']);
      });
    } finally {
      spy.mockRestore();
    }
    expect([...handed.player]).toEqual([undefined]);
    expect([...handed.drones]).toEqual([playerDozer]);
  });

  it('counts a drone against it before the machines are pushed apart', () => {
    // pushed apart, a drone is against the player only where rock would not let it go: asked then, this is half as much
    const r = simulate({ ...haul, cave: 'warrens', drones: 3, seconds: 20 }, 2);
    expect(r.beside).toBeGreaterThan(1);
  });

  it('is held up by a drone close ahead of where it is asking to go, and getting nowhere much', () => {
    const solid = grid();
    const at = (x: number, y: number, owner = 0) =>
      Object.assign(new Dozer(solid, TEST_GRID, 1, owner), { x, y, yaw: 0 });
    const player = at(0, 0);
    const bot = (x: number, y: number) => ({ x, y }) as Bot;
    const go = (throttle: number) => ({ throttle, steer: 0 });
    expect(heldUpBy(player, go(1), [bot(5, 2)])).toBe(true);
    expect(heldUpBy(player, go(-1), [bot(-5, 2)]), 'backing into one').toBe(true);
    expect(heldUpBy(player, go(-1), [bot(5, 2)]), 'behind, the way it is asking').toBe(false);
    expect(heldUpBy(player, go(1), [bot(9, 0)]), 'too far ahead').toBe(false);
    expect(heldUpBy(player, go(1), [bot(5, 7)]), 'off to the side').toBe(false);
    expect(heldUpBy(player, go(0.3), [bot(5, 0)]), 'hardly asking').toBe(false);
    player.speed = 4;
    expect(heldUpBy(player, go(1), [bot(5, 0)]), 'getting along').toBe(false);
  });
});

describe('the signal a drone gives the player, over a run', () => {
  it('comes a handful of times a minute at most, and never in a flicker', () => {
    // the North Vault's ice for twenty seconds, seed 2, with three drones about a hauling player: with no hold
    // this run gives six a drone a minute, and some a twentieth of a second long
    const r = simulate({ ...SIM_DEFAULTS, cave: 'north-vault', haul: true, seconds: 20 }, 2);
    expect(r.signals, 'some, or nothing is measured').toBeGreaterThan(0);
    expect(r.signals).toBeLessThanOrEqual(5);
    // one still showing when the run ends is not counted a short one, and with none finished there is no shortest
    expect(r.shortest).toBeGreaterThanOrEqual(0.5);
    expect(r.shortest, 'one of them finished').toBeLessThan(20);
  });
});
