/**
 * The stones that lie about: rough lumps with pieces broken off them flat, as rock breaks. About one across from the
 * middle each way, and the same for the same seed, so that the terrain can stand one where there is room for it.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import { hash } from './noise';
import { creased } from './shapes';

/** Two faces that turn from each other by more than this cosine meet at a hard edge. */
const HARD = 0.86;

/** A stone, `big` enough to be looked at or one of thousands of bits of grit. */
export function boulder(seed: number, big: boolean): Mesh {
  const [rings, round] = big ? [8, 14] : [4, 7];
  // the flat breaks: each a way it faces and how far out it is, spread about the stone by the golden angle
  const breaks = Array.from({ length: big ? 13 : 8 }, (_, k) => {
    const z = 1 - (2 * (k + 0.5)) / (big ? 13 : 8),
      a = k * 2.4 + hash(k, seed, 601) * 1.1,
      r = Math.sqrt(Math.max(0, 1 - z * z));
    return [r * Math.cos(a), r * Math.sin(a), z, 0.66 + hash(k, seed, 602) * 0.3] as const;
  });
  const points: number[] = [],
    faces: number[] = [];
  const add = (x: number, y: number, z: number) => {
    let out = 1.12;
    for (const [nx, ny, nz, d] of breaks) {
      const facing = x * nx + y * ny + z * nz;
      if (facing > 1e-3) out = Math.min(out, d / facing);
    }
    points.push(x * out, y * out, Math.max(-0.5, z * out));
  };
  add(0, 0, 1);
  for (let i = 1; i < rings; i++)
    for (let j = 0; j < round; j++) {
      const phi = ((i + (hash(i, j, seed + 610) - 0.5) * 0.5) / rings) * Math.PI,
        th = ((j + (i % 2) * 0.5 + (hash(i, j, seed + 620) - 0.5) * 0.5) / round) * Math.PI * 2;
      add(Math.sin(phi) * Math.cos(th), Math.sin(phi) * Math.sin(th), Math.cos(phi));
    }
  add(0, 0, -1);
  const at = (i: number, j: number) => 1 + (i - 1) * round + (((j % round) + round) % round),
    foot = 1 + (rings - 1) * round;
  for (let j = 0; j < round; j++) {
    faces.push(0, at(1, j), at(1, j + 1), foot, at(rings - 1, j + 1), at(rings - 1, j));
    for (let i = 1; i + 1 < rings; i++) {
      // the rings are half a step round from each other, one way and then the other
      const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      if (i % 2) faces.push(a, b, d, b, c, d);
      else faces.push(a, b, c, a, c, d);
    }
  }
  return creased(points, faces, HARD);
}

/** A spire of dripped stone, a unit tall and a unit round at its foot, thick where it began and thin where it ends. */
export function spire(): Mesh {
  const round = 9;
  const rows: [number, number][] = [
    [0, 1],
    [0.1, 0.78],
    [0.3, 0.62],
    [0.38, 0.5],
    [0.62, 0.36],
    [0.7, 0.27],
    [0.9, 0.13],
  ];
  const points: number[] = [],
    faces: number[] = [];
  rows.forEach(([z, r], i) => {
    for (let j = 0; j < round; j++) {
      const a = ((j + i * 0.35) / round) * Math.PI * 2,
        out = r * (0.86 + hash(i, j, 631) * 0.24);
      points.push(Math.cos(a) * out, Math.sin(a) * out, z);
    }
  });
  const tip = points.length / 3;
  points.push(0.02, 0.03, 1, 0, 0, 0);
  for (let j = 0; j < round; j++) {
    const k = (j + 1) % round;
    for (let i = 0; i + 1 < rows.length; i++) {
      const [a, b] = [i * round, (i + 1) * round];
      faces.push(a + j, a + k, b + k, a + j, b + k, b + j);
    }
    const top = (rows.length - 1) * round;
    faces.push(top + j, top + k, tip, k, j, tip + 1);
  }
  return creased(points, faces, 0.7);
}
