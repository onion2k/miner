import { describe, expect, it } from 'vitest';
import type { Mesh } from 'artshape-render/mesh/types';
import { KIND_RADIUS } from '../src/physics';
import { COIN_LADDER, bar, coin, cutGem, rungAt } from '../src/treasure';

const each = COIN_LADDER.map((r, level) => [r.name, level] as const);
const triangles = (m: Mesh) => m.indices.length / 3;

/** How far a mesh reaches from its middle, out from its axis and along it. */
function size(m: Mesh) {
  let out = 0,
    up = 0;
  for (let i = 0; i < m.positions.length; i += 3) {
    out = Math.max(out, Math.hypot(m.positions[i], m.positions[i + 1]));
    up = Math.max(up, Math.abs(m.positions[i + 2]));
  }
  return { out, up };
}

/** Faces wound against their own normals, and normals that are not a unit long. */
function faults(m: Mesh) {
  let turned = 0,
    long = 0;
  const at = (a: Float32Array, i: number) => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]];
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => at(m.positions, m.indices[t + k]));
    const u = b.map((x, k) => x - a[k]),
      v = c.map((x, k) => x - a[k]);
    const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (let k = 0; k < 3; k++) {
      const n = at(m.normals, m.indices[t + k]);
      if (n[0] * f[0] + n[1] * f[1] + n[2] * f[2] <= 0) turned++;
      if (Math.abs(Math.hypot(...n) - 1) > 1e-3) long++;
    }
  }
  return { turned, long };
}

/** What a closed shape holds, by its faces: positive when they all look out. */
function volume(m: Mesh) {
  let six = 0;
  for (let t = 0; t < m.indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => m.positions.subarray(m.indices[t + k] * 3, m.indices[t + k] * 3 + 3));
    six += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  return six / 6;
}

describe('a coin', () => {
  it.each(each)('at %s is the size it always was, and faces out all over', (_, level) => {
    const m = coin(0.52, 0.26, level);
    expect(size(m).out).toBeCloseTo(0.52, 3);
    expect(size(m).up).toBeCloseTo(0.13, 3);
    expect(faults(m)).toEqual({ turned: 0, long: 0 });
    // a disc's, less what the flats of its edge and the sinking of its field take
    expect(volume(m)).toBeGreaterThan(Math.PI * 0.52 ** 2 * 0.26 * 0.75);
  });

  it('is simpler down each rung, and no dearer than it was at the top', () => {
    const counts = each.map(([, level]) => triangles(coin(0.52, 0.26, level)));
    expect(counts[0]).toBeLessThanOrEqual(428);
    for (let k = 1; k < counts.length; k++) expect(counts[k]).toBeLessThan(counts[k - 1] * 0.6);
  });

  it('is darker down in its field than on its rim, at every rung with a field to be down in', () => {
    for (const level of [0, 1]) {
      const m = coin(0.52, 0.26, level);
      const open = (inside: (r: number) => boolean) => {
        let sum = 0,
          n = 0;
        for (let v = 0; v < m.positions.length / 3; v++)
          if (inside(Math.hypot(m.positions[v * 3], m.positions[v * 3 + 1]))) {
            sum += m.surface![v * 8 + 3];
            n++;
          }
        return sum / n;
      };
      expect(open((r) => r > 0.36 && r < 0.42)).toBeLessThan(open((r) => r > 0.48) - 0.1);
    }
  });
});

describe('the rung a coin is drawn at', () => {
  it('is the finest up close and the plainest far off, and never finer for being smaller', () => {
    expect(rungAt(60, 0)).toBe(0);
    expect(rungAt(1, 0)).toBe(COIN_LADDER.length - 1);
    let last = 0;
    for (let px = 60; px > 0; px -= 0.5) {
      expect(rungAt(px, 0)).toBeGreaterThanOrEqual(last);
      last = rungAt(px, 0);
    }
  });

  it('is so many rungs plainer on a slower machine, and never past the last', () => {
    for (const px of [60, 14, 6, 1])
      for (let less = 0; less < COIN_LADDER.length; less++)
        expect(rungAt(px, less)).toBe(Math.min(COIN_LADDER.length - 1, rungAt(px, 0) + less));
  });
});

describe('the gems', () => {
  const cuts = [1, 2, 3, 4].map((kind) => [kind, cutGem(kind)] as const);

  it.each(cuts)('number %i is no bigger than it was, fills its place, and faces out all over', (kind, m) => {
    const { out, up } = size(m);
    expect(out).toBeLessThanOrEqual(1.0501);
    expect(up).toBeLessThanOrEqual(1.1501);
    // a stone smaller than the ball the physics holds it by would hang in the air
    expect(Math.max(out, up)).toBeGreaterThan(KIND_RADIUS[kind] * 0.97);
    expect(faults(m)).toEqual({ turned: 0, long: 0 });
    expect(volume(m)).toBeGreaterThan(0.9);
    expect(triangles(m)).toBeLessThanOrEqual(120);
  });

  it('are each cut their own way, so that they are not told apart by colour alone', () => {
    const shapes = cuts.map(([, m]) => `${size(m).out.toFixed(2)} ${size(m).up.toFixed(2)} ${triangles(m)}`);
    expect(new Set(shapes).size).toBe(4);
  });

  it('have flat faces, each to catch the light by itself', () => {
    for (const [kind, m] of cuts)
      for (let t = 0; t < m.indices.length; t += 3) {
        const n = [0, 1, 2].map((k) => m.normals.subarray(m.indices[t + k] * 3, m.indices[t + k] * 3 + 3));
        for (let k = 0; k < 3; k++) expect(n[1][k], `gem ${kind}`).toBeCloseTo(n[0][k], 4);
      }
  });
});

describe('a gold bar', () => {
  it('lies on the floor where the physics holds it, in the place it always took', () => {
    const m = bar(2.6, 1.3, 0.9, 0.5);
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    m.positions.forEach((x, i) => {
      lo[i % 3] = Math.min(lo[i % 3], x);
      hi[i % 3] = Math.max(hi[i % 3], x);
    });
    expect(hi[0]).toBeCloseTo(1.3, 2);
    expect(lo[0]).toBeCloseTo(-1.3, 2);
    expect(hi[1]).toBeCloseTo(0.65, 2);
    expect(lo[2]).toBeCloseTo(-0.5, 2);
    expect(hi[2]).toBeLessThanOrEqual(0.4001);
    expect(hi[2]).toBeGreaterThan(0.36);
    expect(faults(m)).toEqual({ turned: 0, long: 0 });
    expect(volume(m)).toBeGreaterThan(1.5);
  });
});

describe('every shape', () => {
  it('shares no corner but between the two halves of a flat face, or a heap would change with what is drawn before it', () => {
    const shapes = [
      ...each.map(([, level]) => coin(0.52, 0.26, level)),
      ...[1, 2, 3, 4].map(cutGem),
      bar(2.6, 1.3, 0.9, 0.5),
    ];
    for (const { indices, normals } of shapes) {
      const by = new Map<number, number[]>();
      indices.forEach((v, i) => by.set(v, [...(by.get(v) ?? []), Math.floor(i / 3)]));
      for (const faces of by.values()) {
        if (faces.length === 1) continue;
        expect(faces).toHaveLength(2);
        expect(faces[1] - faces[0]).toBe(1);
        const looks = [...indices.subarray(faces[0] * 3, faces[0] * 3 + 6)].map((v) =>
          [0, 1, 2].map((k) => normals[v * 3 + k]),
        );
        for (const n of looks) n.forEach((x, k) => expect(x).toBeCloseTo(looks[0][k], 5));
      }
    }
  });
});
