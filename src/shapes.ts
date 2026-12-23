/**
 * What made things are made with: rounded boxes, plates cut to an outline, turned wheels and rods, and skins stretched
 * over a row of ribs; each placed, turned, and given a finish that stays on it when it is put together with others.
 *
 * An edge is what a made thing is seen by. A box with square edges has nothing to catch a light, so these are bevelled,
 * and the finish wears an edge by how sharply it turns: there the paint is through to the steel (`GroupSurface.worn`).
 *
 * Shapes and numbers only, with Z up. Nothing here knows what it is making, or draws.
 */
import { revolve } from 'artshape-render/mesh/revolve';
import { roundedBox } from 'artshape-render/mesh/rounded';
import { SURFACE_VERTEX, mergeMeshes, type Mesh } from 'artshape-render/mesh/types';
import { computeWear } from 'artshape-render/mesh/wear';

export type V3 = [number, number, number];
export type V2 = [number, number];

/** What a piece is made of, over what its group is. */
export interface Finish {
  /** Its colour against the group's: a shade, or a share of each of red, green and blue. Two at most. */
  tint?: number | V3;
  metal?: number;
  /** Its roughness against the group's. Two at most. */
  rough?: number;
  /** How far worn it is all over, and how much of the wear its edges would have it takes: 1 all, 0 none. */
  wear?: number;
  edge?: number;
  /** How much of the group's glow it has. */
  glow?: number;
  /** How open it is to the light, 1 all of it: a number, or worked out from where on it. */
  open?: number | ((x: number, y: number, z: number) => number);
}

/** A mesh that knows which of its corners are on its edges, 1 on one and 0 off, so that they need not be worked out. */
interface Edged extends Mesh {
  edges?: Float32Array;
}
/** How worn a known edge is: not all of it, so that a relief decides where the paint has gone and where it has held. */
const EDGE_WEAR = 0.62;
/** How tight a curve has to be to wear as an edge does. */
const EDGE = 0.14;

/** A mesh with its finish on every corner. */
export function finished({ edges, ...mesh }: Edged, f: Finish = {}): Mesh {
  const n = mesh.positions.length / 3,
    surface = new Float32Array(n * SURFACE_VERTEX),
    edge = f.edge ?? 1;
  let wear: ArrayLike<number> | null = null;
  if (edge > 0 && edges) wear = edges.map((e) => e * EDGE_WEAR);
  else if (edge > 0) {
    const found = computeWear(mesh, EDGE);
    keptToEdges(mesh, found);
    wear = found;
  }
  const [r, g, b] = typeof f.tint === 'object' ? f.tint : [f.tint ?? 1, f.tint ?? 1, f.tint ?? 1];
  const { open = 1, metal = 0, rough = 1, glow = 0 } = f;
  for (let v = 0; v < n; v++) {
    const lit =
      typeof open === 'number'
        ? open
        : open(mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2]);
    const worn = (wear ? wear[v] * edge : 0) + (f.wear ?? 0);
    surface.set([r, g, b, lit, Math.max(-1, Math.min(1, worn)), metal, rough, glow], v * SURFACE_VERTEX);
  }
  return { ...mesh, surface };
}

/**
 * Wear kept to the edges. A corner of a broad flat face is only where that face ends, and what is written at corners is
 * spread between them: with those worn, the whole face would be. So it is left on the narrow faces, which are the bevels.
 */
function keptToEdges({ positions: p, normals: n, indices }: Mesh, wear: Float32Array) {
  const side = (a: number, b: number): V3 => [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t] * 3, indices[t + 1] * 3, indices[t + 2] * 3];
    const u = side(a, b),
      w = side(a, c),
      e = side(b, c);
    const f = cross(u, w),
      twice = Math.hypot(...f);
    const thin = twice / Math.max(Math.hypot(...u), Math.hypot(...w), Math.hypot(...e), 1e-9);
    if (thin < 0.22) continue;
    for (const v of [a, b, c])
      if ((n[v] * f[0] + n[v + 1] * f[1] + n[v + 2] * f[2]) / twice > 0.995) wear[v / 3] = Math.min(wear[v / 3], 0.08);
  }
}

const cross = (u: V3, v: V3): V3 => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];

/** A copy turned about X, then Y, then Z, and moved; its finish goes with it. */
export function put(mesh: Mesh, at: V3, turn: V3 = [0, 0, 0]): Mesh {
  const [cx, cy, cz] = turn.map(Math.cos),
    [sx, sy, sz] = turn.map(Math.sin);
  const spun = (m: Float32Array, i: number): V3 => {
    const y = m[i + 1] * cx - m[i + 2] * sx,
      z = m[i + 1] * sx + m[i + 2] * cx;
    const x = m[i] * cy + z * sy;
    return [x * cz - y * sz, x * sz + y * cz, -m[i] * sy + z * cy];
  };
  const positions = new Float32Array(mesh.positions.length),
    normals = new Float32Array(mesh.normals.length);
  for (let i = 0; i < positions.length; i += 3) {
    const p = spun(mesh.positions, i);
    positions.set([p[0] + at[0], p[1] + at[1], p[2] + at[2]], i);
    normals.set(spun(mesh.normals, i), i);
  }
  return { ...mesh, positions, normals };
}

export const join = (...meshes: Mesh[]): Mesh => mergeMeshes(meshes);
/** A piece at y and another at -y: made twice, since a mesh turned to its mirror image is wound inside out. */
export const both = (make: (side: 1 | -1) => Mesh): Mesh => mergeMeshes([make(1), make(-1)]);

/**
 * A box with its edges cut off at a slant, and lit as though they were round: each corner of each face is turned to the
 * light as its face is, so what lies between two faces goes from one to the other. A third of what a rounded box costs.
 */
function chamfered([w, d, h]: V3, cut: number): Edged {
  const half: V3 = [w / 2, d / 2, h / 2],
    c = Math.max(0, Math.min(cut, ...half.map((x) => x * 0.98)));
  const positions: number[] = [],
    normals: number[] = [],
    edges: number[] = [],
    indices: number[] = [];
  /** The corner of the box on these sides, as the face across `axis` has it: on that face, or on the slants beside it. */
  const corner = (sides: V3, axis: number, slant: number) => {
    for (let k = 0; k < 3; k++) {
      positions.push(sides[k] * (k === axis ? half[k] : half[k] - c));
      normals.push(k === axis ? sides[k] : 0);
    }
    edges.push(slant);
    return edges.length - 1;
  };
  const flats = new Map<string, number>(),
    slants = new Map<string, number>(),
    key = (sides: V3, axis: number) => sides.join() + axis;
  const ways = [-1, 1];
  for (const x of ways)
    for (const y of ways)
      for (const z of ways)
        for (let axis = 0; axis < 3; axis++) {
          flats.set(key([x, y, z], axis), corner([x, y, z], axis, 0));
          if (c > 0) slants.set(key([x, y, z], axis), corner([x, y, z], axis, 1));
        }
  /** A face over these corners, wound to look the way it is told. */
  const face = (corners: number[], out: V3) => {
    const p = (i: number): V3 => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
    const [a, b, e] = corners.slice(0, 3).map(p);
    const n = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [e[0] - a[0], e[1] - a[1], e[2] - a[2]]);
    const round = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] >= 0 ? corners : [...corners].reverse();
    for (let k = 1; k + 1 < round.length; k++) indices.push(round[0], round[k], round[k + 1]);
  };
  for (let axis = 0; axis < 3; axis++) {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
    /** The sides with these signs along the axis and the two across it. */
    const on = (a: number, b: number, e: number): V3 => {
      const s: V3 = [0, 0, 0];
      s[axis] = a;
      s[u] = b;
      s[v] = e;
      return s;
    };
    for (const a of ways) {
      const out = on(a, 0, 0);
      face(
        [on(a, -1, -1), on(a, 1, -1), on(a, 1, 1), on(a, -1, 1)].map((s) => flats.get(key(s, axis))!),
        out,
      );
    }
    if (c > 0)
      // the four slants that run along this axis, each between a face across `u` and one across `v`
      for (const b of ways)
        for (const e of ways) {
          const [near, far] = [on(-1, b, e), on(1, b, e)];
          face(
            [slants.get(key(near, u))!, slants.get(key(far, u))!, slants.get(key(far, v))!, slants.get(key(near, v))!],
            on(0, b, e),
          );
        }
  }
  if (c > 0)
    for (const x of ways)
      for (const y of ways)
        for (const z of ways) {
          const s: V3 = [x, y, z];
          face(
            [0, 1, 2].map((axis) => slants.get(key(s, axis))!),
            s,
          );
        }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array((positions.length / 3) * 2),
    indices: new Uint32Array(indices),
    edges: new Float32Array(edges),
  };
}

/** The triangles of a flat outline that goes anticlockwise and does not cross itself: its ears cut off one at a time. */
export function ears(outline: readonly V2[]): number[] {
  const left = outline.map((_, i) => i),
    out: number[] = [];
  const turn = ([ax, ay]: V2, [bx, by]: V2, [cx, cy]: V2) => (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
  while (left.length > 3) {
    const n = left.length;
    let ear = -1;
    for (let k = 0; k < n && ear < 0; k++) {
      const [i, j, l] = [left[(k + n - 1) % n], left[k], left[(k + 1) % n]],
        [a, b, c] = [outline[i], outline[j], outline[l]];
      if (turn(a, b, c) <= 1e-12) continue;
      const inside = left.some(
        (m) =>
          m !== i &&
          m !== j &&
          m !== l &&
          turn(a, b, outline[m]) >= 0 &&
          turn(b, c, outline[m]) >= 0 &&
          turn(c, a, outline[m]) >= 0,
      );
      if (!inside) ear = k;
    }
    // nothing but corners in a straight line is left: any will do, and it has no width
    if (ear < 0) ear = 0;
    out.push(left[(ear + n - 1) % n], left[ear], left[(ear + 1) % n]);
    left.splice(ear, 1);
  }
  return [...out, ...left];
}

/** The least cosine between two sides of an outline that are lit as one curve, and not as two with a corner between. */
const CURVED = 0.8;

/**
 * A plate cut to an outline in X and Y, `thick` through, about nought, with the edge of each face cut off at a slant. Its
 * faces and its sides are each lit flat, right out to the slant, and the slant goes from one to the other as a round would.
 */
function plateOf(outline: V2[], thick: number, bevel: number): Edged {
  const n = outline.length,
    c = Math.max(0, Math.min(bevel, thick * 0.49)),
    h = thick / 2;
  /** The way each side faces, from its corner to the next. */
  const facing = outline.map(([x, y], i): V2 => {
    const [u, v] = outline[(i + 1) % n],
      l = Math.hypot(u - x, v - y) || 1;
    return [(v - y) / l, (x - u) / l];
  });
  /** The way a side is lit at one of its corners: between it and its neighbour, if the outline is a curve there and not a corner. */
  const lit = (corner: number, side: number): V3 => {
    const [a, b] = [facing[(corner + n - 1) % n], facing[corner]];
    if (a[0] * b[0] + a[1] * b[1] < CURVED) return [...facing[side], 0];
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]);
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l, 0];
  };
  // each corner drawn in from both of the sides that meet at it
  const inner = outline.map((p, i): V2 => {
    const [u, v] = [facing[(i + n - 1) % n], facing[i]],
      by = c / Math.max(0.35, 1 + u[0] * v[0] + u[1] * v[1]);
    return [p[0] - (u[0] + v[0]) * by, p[1] - (u[1] + v[1]) * by];
  });
  const positions: number[] = [],
    normals: number[] = [],
    edges: number[] = [],
    indices: number[] = [];
  const corner = ([x, y]: V2, z: number, normal: V3, slant = 0) => {
    positions.push(x, y, z);
    normals.push(...normal);
    edges.push(slant);
    return edges.length - 1;
  };
  const cut = ears(inner);
  for (const up of [1, -1]) {
    const first = edges.length;
    for (const p of inner) corner(p, h * up, [0, 0, up]);
    for (let k = 0; k < cut.length; k += 3)
      indices.push(...(up > 0 ? [0, 1, 2] : [0, 2, 1]).map((q) => first + cut[k + q]));
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      [a, b] = [lit(i, i), lit(j, i)];
    const quad = (p: number, q: number, r: number, s: number) => indices.push(p, q, r, p, r, s);
    const [below, above] = [c - h, h - c];
    quad(
      corner(outline[i], below, a),
      corner(outline[j], below, b),
      corner(outline[j], above, b),
      corner(outline[i], above, a),
    );
    if (c <= 0) continue;
    const [up, down]: V3[] = [
      [0, 0, 1],
      [0, 0, -1],
    ];
    quad(
      corner(outline[i], above, a, 1),
      corner(outline[j], above, b, 1),
      corner(inner[j], h, up, 1),
      corner(inner[i], h, up, 1),
    );
    quad(
      corner(inner[i], -h, down, 1),
      corner(inner[j], -h, down, 1),
      corner(outline[j], below, b, 1),
      corner(outline[i], below, a, 1),
    );
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(edges.length * 2),
    indices: new Uint32Array(indices),
    edges: new Float32Array(edges),
  };
}

/** A round this big shows its curve, and is cut as one; a lesser is a slant lit as a curve. */
const SEEN_ROUND = 0.15;

/** The shapes, cut as finely as the thing they are for is big. */
export interface Shop {
  /** Whether it is making something small: rounds have fewer sides, slight bevels are left square, and there are no bolts. */
  readonly small: boolean;
  /** A box about (x, y, z), `w` along X, `d` along Y and `h` up, every edge of it rounded. */
  readonly box: (w: number, d: number, h: number, round: number, x?: number, y?: number, z?: number) => Mesh;
  /** A plate cut to an outline in X and Z, anticlockwise as seen with X to the right, `width` across Y about `y`. */
  readonly plate: (outline: V2[], width: number, bevel: number, y?: number) => Mesh;
  /** A shape turned about Z from [radius, height] points, every corner of it hard. */
  readonly turned: (points: V2[], sides: number) => Mesh;
  /** A wheel turned from [radius, across] points, on an axle across Y with its middle at (x, y, z). */
  readonly wheel: (points: V2[], x: number, y: number, z: number, sides?: number) => Mesh;
  /** A round bar from one point to another. */
  readonly rod: (r: number, from: V3, to: V3, sides?: number, bevel?: number) => Mesh;
  /** A bolt's head at each of these, standing up Z before it is turned. */
  readonly bolts: (r: number, at: V3[], turn?: V3) => Mesh;
}

/** The least round and bevel a small thing keeps: under this it is less than a pixel, and square will do. */
const SLIGHT_ROUND = 0.08,
  SLIGHT_BEVEL = 0.06;

export function shop(small = false): Shop {
  const sidesOf = (n: number) => (small ? Math.max(6, Math.round(n * 0.55)) : n);
  const turned = (points: V2[], sides: number) =>
    revolve({ points, sharp: points.map(() => true) }, { segments: sidesOf(sides) });
  return {
    small,
    turned,
    box: (w, d, h, round, x = 0, y = 0, z = 0) =>
      put(
        round >= SEEN_ROUND && !small
          ? roundedBox([w, d, h], round, { steps: 1 })
          : chamfered([w, d, h], small && round < SLIGHT_ROUND ? 0 : round),
        [x, y, z],
      ),
    plate: (outline, width, bevel, y = 0) =>
      put(plateOf(outline, width, small && bevel < SLIGHT_BEVEL ? 0 : bevel), [0, y, 0], [Math.PI / 2, 0, 0]),
    wheel: (points, x, y, z, sides = 20) => put(turned(points, sides), [x, y, z], [Math.PI / 2, 0, 0]),
    rod(r, from, to, sides = 10, bevel = 0) {
      const d: V3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]],
        l = Math.hypot(...d),
        b = small ? 0 : Math.min(bevel, r * 0.6, l * 0.4);
      const ends: V2[] = [
        [0, 0],
        ...(b > 0 ? ([[r - b, 0]] as V2[]) : []),
        [r, b],
        [r, l - b],
        ...(b > 0 ? ([[r - b, l]] as V2[]) : []),
        [0, l],
      ];
      // stood up Z, then laid along the line: down from upright by the angle between, and round to its heading
      return put(turned(ends, sides), from, [0, Math.acos(d[2] / l), Math.atan2(d[1], d[0])]);
    },
    bolts(r, at, turn = [0, 0, 0]) {
      if (small) return mergeMeshes([]);
      const head = turned(
        [
          [r, -0.02],
          [r, r * 0.7],
          [r * 0.7, r],
          [0, r],
        ],
        6,
      );
      return mergeMeshes(at.map((p) => put(head, p, turn)));
    },
  };
}

/**
 * A mesh made again with its light smooth across every edge that turns by less than a crease, whose cosine is `crease`,
 * and hard at every other. Corners are taken together by where they are, a face counts for as much as it is big, and a
 * corner is split only where the sides of it differ.
 */
export function creased(positions: ArrayLike<number>, indices: ArrayLike<number>, crease: number): Mesh {
  const places = new Map<string, number>(),
    placeOf = new Uint32Array(positions.length / 3),
    first: number[] = [];
  for (let v = 0; v < placeOf.length; v++) {
    const key = [0, 1, 2].map((k) => Math.round(positions[v * 3 + k] * 2048)).join();
    let place = places.get(key);
    if (place === undefined) {
      places.set(key, (place = first.length));
      first.push(v);
    }
    placeOf[v] = place;
  }
  const points = new Float32Array(first.length * 3);
  first.forEach((v, place) => {
    for (let k = 0; k < 3; k++) points[place * 3 + k] = positions[v * 3 + k];
  });
  return smoothed(
    points,
    Uint32Array.from(indices, (v) => placeOf[v]),
    crease,
  ).mesh;
}

/**
 * A mesh over points its faces already share, lit as `creased` says, and for each corner of it which point that is. For
 * something with a great many of them, a cave's ground, so it is all in flat arrays.
 */
export function smoothed(points: Float32Array, indices: Uint32Array, crease: number): Skin {
  const count = points.length / 3,
    corners = indices.length;
  // each face's normal, as long as the face is big, and the same a unit long
  const long = new Float32Array(corners),
    unit = new Float32Array(corners),
    starts = new Uint32Array(count + 1);
  for (let f = 0; f < corners; f += 3) {
    const a = indices[f] * 3,
      b = indices[f + 1] * 3,
      c = indices[f + 2] * 3;
    const ux = points[b] - points[a],
      uy = points[b + 1] - points[a + 1],
      uz = points[b + 2] - points[a + 2],
      vx = points[c] - points[a],
      vy = points[c + 1] - points[a + 1],
      vz = points[c + 2] - points[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx,
      l = Math.sqrt(x * x + y * y + z * z) || 1;
    long[f] = x;
    long[f + 1] = y;
    long[f + 2] = z;
    unit[f] = x / l;
    unit[f + 1] = y / l;
    unit[f + 2] = z / l;
    for (let k = 0; k < 3; k++) starts[indices[f + k] + 1]++;
  }
  for (let v = 0; v < count; v++) starts[v + 1] += starts[v];
  // the faces that meet at each point, as where in the list each has its corner there
  const next = starts.slice(),
    here = new Uint32Array(corners);
  for (let c = 0; c < corners; c++) here[next[indices[c]]++] = c;
  let room = count + 1024,
    made = 0;
  let positions = new Float32Array(room * 3),
    normals = new Float32Array(room * 3),
    of = new Uint32Array(room);
  const out = new Uint32Array(corners);
  for (let v = 0; v < count; v++) {
    const from = starts[v],
      to = starts[v + 1],
      first = made;
    for (let i = from; i < to; i++) {
      const f = here[i] - (here[i] % 3);
      let x = 0,
        y = 0,
        z = 0;
      for (let j = from; j < to; j++) {
        const g = here[j] - (here[j] % 3);
        if (g !== f && unit[f] * unit[g] + unit[f + 1] * unit[g + 1] + unit[f + 2] * unit[g + 2] < crease) continue;
        x += long[g];
        y += long[g + 1];
        z += long[g + 2];
      }
      const l = Math.sqrt(x * x + y * y + z * z) || 1;
      x /= l;
      y /= l;
      z /= l;
      let at = first;
      while (at < made && normals[at * 3] * x + normals[at * 3 + 1] * y + normals[at * 3 + 2] * z < 0.9995) at++;
      if (at === made) {
        if (made === room) {
          room *= 2;
          positions = grown(positions, new Float32Array(room * 3));
          normals = grown(normals, new Float32Array(room * 3));
          of = grown(of, new Uint32Array(room));
        }
        for (let k = 0; k < 3; k++) positions[made * 3 + k] = points[v * 3 + k];
        normals[made * 3] = x;
        normals[made * 3 + 1] = y;
        normals[made * 3 + 2] = z;
        of[made++] = v;
      }
      out[here[i]] = at;
    }
  }
  return {
    mesh: {
      positions: positions.slice(0, made * 3),
      normals: normals.slice(0, made * 3),
      uvs: new Float32Array(made * 2),
      indices: out,
    },
    of: of.slice(0, made),
  };
}

/** A mesh over points its faces share, and which of them each of its corners is at. */
export interface Skin {
  mesh: Mesh;
  of: Uint32Array;
}

/** The part of a skin that is the faces marked `want`, with only the corners they use, lit as they were in the whole. */
export function partOf(whole: Skin, faces: Uint8Array, want: number): Skin {
  const { positions, normals, indices } = whole.mesh;
  const to = new Int32Array(whole.of.length).fill(-1);
  let corners = 0,
    used = 0;
  for (const f of faces) if (f === want) corners += 3;
  const mine = new Uint32Array(corners),
    from = new Uint32Array(Math.min(corners, whole.of.length));
  for (let c = 0, n = 0; c < indices.length; c++) {
    if (faces[(c / 3) | 0] !== want) continue;
    const v = indices[c];
    if (to[v] < 0) {
      to[v] = used;
      from[used++] = v;
    }
    mine[n++] = to[v];
  }
  const p = new Float32Array(used * 3),
    q = new Float32Array(used * 3),
    of = new Uint32Array(used);
  for (let v = 0; v < used; v++) {
    for (let k = 0; k < 3; k++) {
      p[v * 3 + k] = positions[from[v] * 3 + k];
      q[v * 3 + k] = normals[from[v] * 3 + k];
    }
    of[v] = whole.of[from[v]];
  }
  return { of, mesh: { positions: p, normals: q, uvs: new Float32Array(used * 2), indices: mine } };
}

/**
 * The same mesh with every triangle's corners its own. For what is drawn a part at a time: where triangles share corners
 * the GPU blends across them a hair differently according to where in the mesh a draw of it began, so that leaving out what
 * is off the screen changes what is on it. One that is so already is handed back as it is.
 */
export function separate(mesh: Mesh): Mesh {
  const { positions, normals, uvs, surface, indices } = mesh;
  if (positions.length === indices.length * 3 && indices.every((v, c) => v === c)) return mesh;
  const each = (from: Float32Array, stride: number) => {
    const out = new Float32Array(indices.length * stride);
    for (let c = 0; c < indices.length; c++)
      for (let k = 0; k < stride; k++) out[c * stride + k] = from[indices[c] * stride + k];
    return out;
  };
  return {
    positions: each(positions, 3),
    normals: each(normals, 3),
    uvs: each(uvs, 2),
    ...(surface && { surface: each(surface, SURFACE_VERTEX) }),
    indices: Uint32Array.from(indices, (_, c) => c),
  };
}

function grown<T extends Float32Array | Uint32Array>(from: T, to: T): T {
  to.set(from);
  return to;
}

/** A skin over ribs, each with as many points as the next and going anticlockwise about the way they lead, its two ends closed. */
export function skin(ribs: V3[][], crease: number): Mesh {
  const n = ribs[0].length,
    faces: number[] = [];
  for (let i = 0; i + 1 < ribs.length; i++)
    for (let k = 0; k < n; k++) {
      const a = i * n + k,
        b = i * n + ((k + 1) % n);
      faces.push(a, b, b + n, a, b + n, a + n);
    }
  const end = (ribs.length - 1) * n;
  for (let k = 1; k + 1 < n; k++) faces.push(0, k + 1, k, end, end + k, end + k + 1);
  return creased(ribs.flat(2), faces, crease);
}

/** A ring of a thing that stands: how high it is, how wide, and where its middle is if it is not over the last. */
export type Ring = readonly [z: number, r: number, x?: number, y?: number];

/**
 * A skin over level rings, one above another, `sides` round: a stem, a cap, a stalagmite, anything that grew. `out` says
 * how far out a ring is at a bearing, against its own width, so that nothing that grew is round.
 */
export function raised(
  rings: readonly Ring[],
  sides: number,
  crease: number,
  out: (bearing: number, ring: number) => number = () => 1,
): Mesh {
  return skin(
    rings.map(([z, r, x = 0, y = 0], i) =>
      Array.from({ length: sides }, (_, k): V3 => {
        const a = (k / sides) * Math.PI * 2,
          far = r * out(a, i);
        return [x + Math.cos(a) * far, y + Math.sin(a) * far, z];
      }),
    ),
    crease,
  );
}

/** A mesh with a finish for each corner by where it is and which way it is lit from, over whatever it had. */
export function dyed(
  mesh: Mesh,
  at: (place: V3, facing: V3) => Omit<Finish, 'edge' | 'open'> & { open?: number },
): Mesh {
  const n = mesh.positions.length / 3,
    surface = new Float32Array(n * SURFACE_VERTEX);
  const three = (from: Float32Array, v: number): V3 => [from[v * 3], from[v * 3 + 1], from[v * 3 + 2]];
  for (let v = 0; v < n; v++) {
    const {
      tint = 1,
      open = 1,
      wear = 0,
      metal = 0,
      rough = 1,
      glow = 0,
    } = at(three(mesh.positions, v), three(mesh.normals, v));
    const [r, g, b] = typeof tint === 'object' ? tint : [tint, tint, tint];
    surface.set([r, g, b, open, wear, metal, rough, glow], v * SURFACE_VERTEX);
  }
  return { ...mesh, surface };
}
