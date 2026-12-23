import { describe, expect, it } from 'vitest';
import { RUN } from '../src/caves';
import { surroundings } from '../src/surroundings';

/** How bright each texel is, and the colour of them all together. */
function read(id: string) {
  const image = surroundings(RUN.find((c) => c.id === id)!);
  const lum: number[] = [],
    sum = [0, 0, 0];
  for (let i = 0; i < image.data.length; i += 4) {
    lum.push(image.data[i] * 0.2126 + image.data[i + 1] * 0.7152 + image.data[i + 2] * 0.0722);
    for (let k = 0; k < 3; k++) sum[k] += image.data[i + k];
  }
  return { image, lum, warmth: sum[0] / sum[2] };
}

describe('what a metal has round it to reflect', () => {
  it.each(RUN.map((c) => c.id))('of %s: a whole picture, every number of it one, and the same each time', (id) => {
    const { image } = read(id);
    expect(image.data).toHaveLength(image.width * image.height * 4);
    expect(image.data.every((x) => Number.isFinite(x) && x >= 0)).toBe(true);
    expect(surroundings(RUN.find((c) => c.id === id)!).data).toEqual(image.data);
  });

  it.each(RUN.map((c) => c.id))(
    'of %s: mostly dark, with a few small hard lights, so that a coin flashes as it turns',
    (id) => {
      const sorted = [...read(id).lum].sort((a, b) => a - b);
      const middle = sorted[sorted.length >> 1];
      expect(middle).toBeLessThan(0.6);
      const hard = sorted.filter((x) => x > middle * 30).length / sorted.length;
      expect(hard).toBeGreaterThan(0.002);
      expect(hard).toBeLessThan(0.05);
    },
  );

  it('is the cave’s own: warmer among the lava than in the ice', () => {
    expect(read('east-gallery').warmth).toBeGreaterThan(read(RUN.find((c) => c.biome === 'ice')!.id).warmth * 1.2);
  });
});
