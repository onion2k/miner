/** The stones and the spires: closed, facing out, and no bigger than the room the terrain finds for one. */
import { describe, expect, it } from 'vitest';
import { boulder, spire } from '../src/stones';
import { closed } from './solid';

describe('the stones', () => {
  it('are closed and face out, big ones and grit, and are different stones', () => {
    const seen = new Set<string>();
    for (const big of [true, false])
      for (const seed of [1, 2, 3]) {
        const m = boulder(seed, big);
        const { volume, open } = closed(m);
        expect(open, `stone ${seed}`).toBe(0);
        expect(volume, `stone ${seed}`).toBeGreaterThan(4);
        let out = 0,
          top = 0,
          low = 0;
        for (let v = 0; v < m.positions.length; v += 3) {
          out = Math.max(out, Math.hypot(m.positions[v], m.positions[v + 1]));
          top = Math.max(top, m.positions[v + 2]);
          low = Math.min(low, m.positions[v + 2]);
        }
        // about one across each way, as the terrain counts on when it stands one against the foot of the rock
        expect(out).toBeLessThanOrEqual(1.22);
        expect(out).toBeGreaterThan(0.8);
        expect(top).toBeLessThanOrEqual(1.22);
        expect(low).toBeGreaterThanOrEqual(-0.7);
        seen.add(m.positions.join());
        expect(m.indices.length / 3, 'grit is cheap: there are thousands of it').toBeLessThanOrEqual(big ? 260 : 48);
      }
    expect(seen.size).toBe(6);
  });

  it('and the spires stand a unit tall and a unit round, on their foot', () => {
    const m = spire();
    const xs = m.positions.filter((_, i) => i % 3 !== 2),
      zs = m.positions.filter((_, i) => i % 3 === 2);
    expect(Math.max(...zs)).toBeCloseTo(1, 5);
    expect(Math.min(...zs)).toBeCloseTo(0, 5);
    expect(Math.max(...xs.map(Math.abs))).toBeLessThanOrEqual(1.1);
    expect(closed(m).volume).toBeGreaterThan(0);
  });
});
