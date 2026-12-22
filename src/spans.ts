/**
 * A group that stands still, sorted by the square of the floor each part of it stands in and boxed by square, so
 * that the renderer can draw only the squares a pass sees (`GameGroup.spans`). Nothing here knows what the group
 * is of, and nothing handed in is changed.
 */
import type { Box } from 'artshape-render/game/shadows';
import type { Span } from 'artshape-render/game/frustum';
import { MATERIAL_STRIDE, PATTERN_STRIDE, TEXTURE_STRIDE, type GameGroup } from 'artshape-render/game/renderer';
import type { Mesh } from 'artshape-render/mesh/types';

/**
 * The group in spans, a square of `side` units to a span, along a row of squares and then the next, so that
 * neighbours in view are drawn as one. Within a square the order is the order things were in, since two that tie
 * in depth would swap if it were not.
 *
 * `of` says what is sorted, and is never guessed: `'triangles'` for the mesh of a group of one placement, and
 * `'placements'` for a group of many, of which there may happen to be one.
 */
export function spanned(group: GameGroup, side: number, of: 'triangles' | 'placements'): GameGroup {
  return of === 'triangles' ? byTriangle(group, side) : byPlacement(group, side);
}

/** The mesh's triangles sorted and boxed where the one placement puts them. The vertices are shared. */
function byTriangle(group: GameGroup, side: number): GameGroup {
  // a group with nothing live is not drawn, and a box would be about a placement that is hidden
  if (group.count === 0) return group;
  const { mesh, matrices: m } = group;
  const { positions: p, indices } = mesh;
  // every vertex where it stands in the world, once
  const world = new Float64Array(p.length);
  for (let v = 0; v < p.length; v += 3)
    for (let r = 0; r < 3; r++) world[v + r] = m[r] * p[v] + m[4 + r] * p[v + 1] + m[8 + r] * p[v + 2] + m[12 + r];
  const n = indices.length / 3;
  const x = new Float64Array(n),
    y = new Float64Array(n);
  for (let t = 0; t < n; t++) {
    const a = indices[t * 3] * 3,
      b = indices[t * 3 + 1] * 3,
      c = indices[t * 3 + 2] * 3;
    x[t] = (world[a] + world[b] + world[c]) / 3;
    y[t] = (world[a + 1] + world[b + 1] + world[c + 1]) / 3;
  }
  const { order, runs } = bySquare(x, y, side);
  const sorted = new Uint32Array(indices.length);
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) sorted[t * 3 + k] = indices[order[t] * 3 + k];
  const list = runs.map(([first, count]): Span => {
    const box = emptyBox();
    for (let i = first * 3; i < (first + count) * 3; i++) {
      const v = sorted[i] * 3;
      for (let r = 0; r < 3; r++) grow(box, r, world[v + r], world[v + r]);
    }
    return { first, count, box };
  });
  return { ...group, mesh: { ...mesh, indices: sorted }, spans: { of: 'triangles', list } };
}

/** The live placements sorted, with what goes with each of them, and boxed round the mesh as each places it. */
function byPlacement(group: GameGroup, side: number): GameGroup {
  const { matrices: m } = group;
  const capacity = m.length / 16;
  const n = Math.min(group.count ?? capacity, capacity);
  const x = new Float64Array(n),
    y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = m[i * 16 + 12];
    y[i] = m[i * 16 + 13];
  }
  const { order, runs } = bySquare(x, y, side);
  /** A copy with the live ones in their new order, and whatever is past them where it was. */
  const moved = (from: Float32Array, stride: number) => {
    const out = from.slice();
    for (let i = 0; i < n; i++) out.set(from.subarray(order[i] * stride, (order[i] + 1) * stride), i * stride);
    return out;
  };
  const out: GameGroup = { ...group, matrices: moved(m, 16) };
  if (group.materials) out.materials = moved(group.materials, MATERIAL_STRIDE);
  if (group.patterns) out.patterns = moved(group.patterns, PATTERN_STRIDE);
  if (group.texture) out.texture = moved(group.texture, TEXTURE_STRIDE);
  const [middle, half] = reachOf(group.mesh);
  const at = out.matrices;
  const list = runs.map(([first, count]): Span => {
    const box = emptyBox();
    for (let i = first; i < first + count; i++) {
      const o = i * 16;
      for (let r = 0; r < 3; r++) {
        // the mesh's own box through the placement: where its middle goes, and how far each side of it can reach
        const c = at[o + r] * middle[0] + at[o + 4 + r] * middle[1] + at[o + 8 + r] * middle[2] + at[o + 12 + r];
        const h = Math.abs(at[o + r]) * half[0] + Math.abs(at[o + 4 + r]) * half[1] + Math.abs(at[o + 8 + r]) * half[2];
        grow(box, r, c - h, c + h);
      }
    }
    return { first, count, box };
  });
  out.spans = { of: 'placements', list };
  return out;
}

/** The middle of the box round a mesh's vertices, and half its size each way. */
function reachOf({ positions: p }: Mesh): [number[], number[]] {
  const box = emptyBox();
  for (let v = 0; v < p.length; v += 3) for (let r = 0; r < 3; r++) grow(box, r, p[v + r], p[v + r]);
  return [box.min.map((lo, r) => (lo + box.max[r]) / 2), box.min.map((lo, r) => (box.max[r] - lo) / 2)];
}

/**
 * The order that puts things standing at (x, y) square by square, along a row and then the next, keeping their
 * order within a square; and the first and count of each square that has any. A counting sort, since it is made
 * while a cave is entered.
 */
function bySquare(x: Float64Array, y: Float64Array, side: number) {
  const n = x.length;
  const col = new Int32Array(n),
    row = new Int32Array(n);
  let minCol = Infinity,
    maxCol = -Infinity,
    minRow = Infinity,
    maxRow = -Infinity;
  for (let i = 0; i < n; i++) {
    col[i] = Math.floor(x[i] / side);
    row[i] = Math.floor(y[i] / side);
    minCol = Math.min(minCol, col[i]);
    maxCol = Math.max(maxCol, col[i]);
    minRow = Math.min(minRow, row[i]);
    maxRow = Math.max(maxRow, row[i]);
  }
  const cols = n ? maxCol - minCol + 1 : 0,
    squares = n ? cols * (maxRow - minRow + 1) : 0;
  const square = (i: number) => (row[i] - minRow) * cols + col[i] - minCol;
  const counts = new Int32Array(squares);
  for (let i = 0; i < n; i++) counts[square(i)]++;
  const next = new Int32Array(squares);
  const runs: [number, number][] = [];
  for (let s = 0, first = 0; s < squares; s++) {
    next[s] = first;
    if (counts[s]) runs.push([first, counts[s]]);
    first += counts[s];
  }
  const order = new Int32Array(n);
  for (let i = 0; i < n; i++) order[next[square(i)]++] = i;
  return { order, runs };
}

const emptyBox = (): Box => ({ min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });

/** The box widened along one axis to take in from `lo` to `hi`. */
function grow(box: Box, axis: number, lo: number, hi: number) {
  if (lo < box.min[axis]) box.min[axis] = lo;
  if (hi > box.max[axis]) box.max[axis] = hi;
}
