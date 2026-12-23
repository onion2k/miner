import { describe, expect, it } from 'vitest';
import { qualityLadder } from '../src/quality';

describe('the quality ladder', () => {
  const ladder = qualityLadder(4);

  it('begins with everything', () => {
    expect(ladder[0]).toEqual({ shafts: true, contact: true, relief: true, coins: 0 });
  });

  it('gives up one thing a step, and nothing given up comes back', () => {
    for (let k = 1; k < ladder.length; k++) {
      const [was, now] = [ladder[k - 1], ladder[k]];
      const less = [
        was.shafts && !now.shafts,
        was.contact && !now.contact,
        was.relief && !now.relief,
        now.coins > was.coins,
      ].filter(Boolean);
      const more = [
        !was.shafts && now.shafts,
        !was.contact && now.contact,
        !was.relief && now.relief,
        now.coins < was.coins,
      ].filter(Boolean);
      expect(less, `step ${k}`).toHaveLength(1);
      expect(more, `step ${k}`).toHaveLength(0);
    }
  });

  it('keeps the coins whole until there is nothing else to give, then goes down every rung of them', () => {
    const first = ladder.findIndex((q) => q.coins > 0);
    expect(ladder[first - 1]).toEqual({ shafts: false, contact: false, relief: false, coins: 0 });
    expect(ladder.slice(first).map((q) => q.coins)).toEqual([1, 2, 3]);
  });
});
