/**
 * What a cave is lit and dressed with: its lamps, and the stones, plants and crystals its biome stands on
 * the rock. A cave of many short walls, the Warrens, has a great length of rock face for its floor and
 * would hold twice the lamps and dressing of a cave of one ring, which is a frame more to draw; it asks
 * for less through `lampSpacing` and `dressing`. The hashes here hold how the caves that ask for neither are
 * lit and dressed, on the maps as they were approved, as the cells are held in `shapes.test.ts`.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { LAMP_SPACING, buildCave, type CaveSpec } from '../src/cave';
import { biomeStyle, decorate } from '../src/biomes';
import { buildTerrain } from '../src/terrain';
import { RUN, specOf } from './helpers';

const digest = (x: unknown) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);

/** A cave's dressing, worked out from its terrain. */
function dressed(spec: CaveSpec) {
  const cave = buildCave(spec);
  const terrain = buildTerrain(
    cave,
    spec.secrets.map(() => false),
    biomeStyle(spec),
  );
  return { cave, decor: decorate(spec, terrain.samples) };
}

/** The hashes of the lamps, props and feature lights of each cave that asks for neither, as they were approved: again when the rivers were laid to wind, which the lamps keep clear of, and the spikes were taken off the rock, with what stood on them. */
const APPROVED: Record<string, { lamps: string; props: string; lights: string }> = {
  hollow: { lamps: '9d2756fe88323497', props: '4f53cda18c2baa0c', lights: '4f53cda18c2baa0c' },
  'south-gallery': { lamps: 'a2b3bfdf1f051452', props: '0f7d96541d5f4a76', lights: 'f39e26b9613b6cda' },
  'east-gallery': { lamps: '806a7239899b0276', props: '5e1188d87352e798', lights: '97a47eb855a43026' },
  'north-vault': { lamps: '83180ebc5f4cfc43', props: 'f88590ebbd37e382', lights: 'd58cc450b737b5ad' },
  'west-gallery': { lamps: '06d3ee1e34c5926f', props: '792fd267273d9db4', lights: 'e488b8d0ab9d2687' },
};

describe('every cave that asks for no less of either', () => {
  for (const [id, want] of Object.entries(APPROVED)) {
    it(`${id} has the very same lamps, props and feature lights`, () => {
      const { cave, decor } = dressed(specOf(id));
      expect({ lamps: digest(cave.lamps), props: digest(decor.props), lights: digest(decor.lights) }).toEqual(want);
    });
  }
});

describe('lamp spacing and dressing', () => {
  const south = specOf('south-gallery');

  it('leave a cave as it was when they are left out or at their defaults', () => {
    const base = dressed(south);
    const same = dressed({ ...south, lampSpacing: LAMP_SPACING, dressing: 1 });
    expect(digest(same.cave.lamps)).toBe(digest(base.cave.lamps));
    expect(digest(same.decor.props)).toBe(digest(base.decor.props));
  });

  it('put fewer lamps in a cave that asks for wider spacing, none closer than it asked', () => {
    const base = dressed(south).cave.lamps.length;
    const wide = dressed({ ...south, lampSpacing: 20 }).cave;
    expect(wide.lamps.length).toBeLessThan(base * 0.8);
    // the lamps along the rock keep to the spacing; the floor's own keep 12 apart at the least
    for (let a = 0; a < wide.lamps.length; a++)
      for (let b = a + 1; b < wide.lamps.length; b++)
        expect(Math.hypot(wide.lamps[a].x - wide.lamps[b].x, wide.lamps[a].y - wide.lamps[b].y)).toBeGreaterThanOrEqual(
          12,
        );
  });

  it('space the lamps across the open floor wider only in a cave that asks, and leave the rest as they were', () => {
    const base = dressed(south).cave.lamps;
    expect(digest(dressed({ ...south, floorLampSpacing: 20 }).cave.lamps)).toBe(digest(base));
    const sparse = dressed({ ...south, floorLampSpacing: 40 }).cave.lamps;
    expect(sparse.length).toBeLessThan(base.length);
    // only the floor's own grid thins: every lamp left is one the cave had
    for (const l of sparse) expect(base.some((b) => b.x === l.x && b.y === l.y)).toBe(true);
  });

  it('stand fewer stones and plants for a lower share of dressing, and none for none', () => {
    const full = dressed(south).decor.props.length;
    expect(dressed({ ...south, dressing: 0.5 }).decor.props.length).toBeLessThan(full * 0.7);
    expect(dressed({ ...south, dressing: 0 }).decor.props.length).toBeLessThan(full * 0.1);
  });
});

describe('the Warrens’ lamps and dressing', () => {
  const others = RUN.filter((c) => c.id !== 'warrens').map((c) => dressed(c));
  const { cave, decor } = dressed(specOf('warrens'));

  it('are no more than the heaviest older cave’s lamps, and about a third more dressing at the most', () => {
    expect(cave.lamps.length).toBeLessThanOrEqual(Math.max(...others.map((o) => o.cave.lamps.length)));
    expect(decor.props.length).toBeLessThanOrEqual(Math.max(...others.map((o) => o.decor.props.length)) * 1.35);
    expect(decor.lights.length).toBeLessThanOrEqual(Math.max(...others.map((o) => o.decor.lights.length)));
  });

  it('still light the floor as well as the older caves do: no further from a lamp, on average, than theirs', () => {
    /** The floor's mean distance to its nearest lamp; the ways in and out are dark by design and drag it up alike in every cave. */
    const reach = (c: ReturnType<typeof buildCave>) => {
      const { cols, originX, originY } = c.grid;
      let sum = 0,
        n = 0;
      for (let t = 0; t < c.cells.length; t++) {
        if (c.cells[t] !== 1) continue;
        const x = originX + ((t % cols) + 0.5) * 4,
          y = originY + (Math.floor(t / cols) + 0.5) * 4;
        sum += Math.min(...c.lamps.map((l) => Math.hypot(l.x - x, l.y - y)));
        n++;
      }
      return sum / n;
    };
    expect(reach(cave)).toBeLessThanOrEqual(Math.max(...others.map((o) => reach(o.cave))));
  });
});
