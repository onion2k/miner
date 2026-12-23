/** The reliefs: that each is one tile that meets itself, has something on it, and is the same whenever it is made. */
import { describe, expect, it } from 'vitest';
import { BARE, DULL, paintwork } from '../src/materials';
import { makeReliefs } from '../src/surfaces';

const reliefs = makeReliefs();

describe('the reliefs', () => {
  it('meet themselves at their edges, so that no line shows where one tile ends and the next begins', () => {
    for (const [k, { side, data }] of reliefs.entries()) {
      const height = (x: number, y: number) => data[((y % side) * side + (x % side)) * 4 + 2];
      /** How much the height changes from one row or column to the next, on the whole. */
      const across = (x: number) => {
        let sum = 0;
        for (let i = 0; i < side; i++)
          sum += Math.abs(height(x + 1, i) - height(x, i)) + Math.abs(height(i, x + 1) - height(i, x));
        return sum / side;
      };
      const within = Array.from({ length: 16 }, (_, i) => across(16 + i * 24));
      expect(across(side - 1), `relief ${k + 1} at its edge`).toBeLessThan(Math.max(...within) * 1.2);
    }
  });

  it('have highs and lows to them, and are not pressed flat against either end', () => {
    for (const [k, { data }] of reliefs.entries()) {
      const heights = data.filter((_, i) => i % 4 === 2).sort();
      const at = (share: number) => heights[Math.floor((heights.length - 1) * share)];
      expect(at(0.95) - at(0.05), `relief ${k + 1}`).toBeGreaterThan(40);
      expect(at(0.02), `relief ${k + 1}, at the bottom`).toBeGreaterThan(0);
      expect(at(0.98), `relief ${k + 1}, at the top`).toBeLessThan(255);
    }
  });

  it('are the same every time', () => {
    makeReliefs().forEach((r, k) => expect(Buffer.from(r.data).equals(Buffer.from(reliefs[k].data))).toBe(true));
  });

  it('are there for every surface that asks for one, and go with what moves', () => {
    for (const s of [BARE, DULL, paintwork({ colour: [1, 0.7, 0.1], roughness: 0.4 }).surface]) {
      expect(s.relief).toBeGreaterThanOrEqual(1);
      expect(s.relief).toBeLessThanOrEqual(reliefs.length);
      expect(s.space).toBe('local');
    }
  });
});
