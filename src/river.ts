/**
 * What a current looks like: the shape of the water, lava or ice, laid along the line it runs (`courseOf`).
 *
 * The bed is one ribbon from the rock it rises out of to the edge of what it runs to, and over it. It is as wide as what
 * carries, give or take less than half a unit, since its banks wander as a bank does. The middle of it stands level, a
 * little over the floor, and its banks go down under the floor, so that where it stops is where the two meet and not the
 * edge of a mat. Water has foam lying along both banks, which is what shows where they are in the dark.
 *
 * A ribbon carries its own course for the renderer: how far down the river and how far across it each corner is and which
 * way the water goes there, so the ripples, the plates and the snow turn with it.
 *
 * It knows nothing of the scene: it is handed a current and the cave's pits, and gives back meshes in the world's units.
 */
import type { FlowCourse } from 'artshape-render/game/flow';
import type { Mesh } from 'artshape-render/mesh/types';
import type { CurrentSpec, HoleSpec } from './cave';
import { FLOW_LOOK, courseOf, offCourse, onCourse } from './currents';
import { hash, noise, smoothstep } from './noise';
import { floorHeight, type Samples, type Stone } from './terrain';

/** A strip of something that flows: its shape, and the line its pattern follows on it. */
export interface Ribbon {
  mesh: Mesh;
  course: FlowCourse;
}

export interface River {
  bed: Ribbon;
  /** The foam along both banks, for a flow that has it. */
  foam: Ribbon | null;
}

/** How far apart the rows across a river are laid, along it. */
const ROW = 0.5;
/** Where across it each row has its corners, as shares of the way from the middle to the bank: closest at the banks, where it goes under. */
const ACROSS = [0, 0.3, 0.6, 0.82, 0.93, 1];
/** How high the middle stands over the level floor, and how far under it the banks go. */
const LEVEL = 0.07,
  UNDER = 0.07;
/** How much of the slope its banks go under the floor at is seen in the light on them. */
const KERB = 0.35;
/** The most a bank wanders from where the river's width puts it. */
const WANDER = 0.42;
/** Where the rows are that take it from the end of its course to the lip of the pit, as shares of the way there. */
const TO_LIP = [0.2, 0.4, 0.6, 0.8, 0.93];
/** How far down the shaft the rows after the lip are. */
const DOWN = [0.12, 0.4, 0.9, 1.6, 2.5, 3.6, 5, 7, 9.5];
/** How much of the pit's own width it may be by the time it goes over: any wider and its sides would run round the rim. */
const POUR = 0.72;

/** How far back into the rock the bed is drawn from where it starts to carry, and how much of its width it has there. */
const SPRING = 4,
  SPRING_WIDTH = 0.7;
/** How far into the wall of the shaft its edges go as it falls: past the furthest out that wall stands (`mouth.ts`). */
const INTO_WALL = 0.72;

type Vec = [number, number, number];

/** How far a bank is out past where the river's width puts it, at a place along it: the two banks wander apart. */
function wander(along: number, side: number): number {
  const slow = noise(along * 0.33, side * 13 + 40, 611) - 0.5,
    quick = noise(along * 1.15, side * 13 + 40, 613) - 0.5;
  return Math.max(-WANDER, Math.min(WANDER, slow * 0.95 + quick * 0.4));
}

/** A corner of a river: where it is, how far along and across, and the way the water goes, where that is not the way the corners themselves lead. */
interface Corner {
  at: Vec;
  along: number;
  across: number;
  way?: Vec;
}

/**
 * The rows of a river, each a function from a place across it (its line at nought, its banks at one unit either side) to
 * the corner there.
 */
function rowsOf(c: CurrentSpec, pits: readonly HoleSpec[]) {
  const { samples, length } = courseOf(c);
  const end = samples[samples.length - 1];
  const rows: ((share: number) => Corner)[] = [];
  const bank = (along: number, width: number, share: number) => share * (width / 2 + wander(along, Math.sign(share)));
  /** The height at a place `share` of the way to the bank: level, and down under the floor over the last of it. */
  const height = (x: number, y: number, share: number) => {
    const under = smoothstep(0.8, 1, Math.abs(share));
    return LEVEL * (1 - under) + (floorHeight(pits, x, y) - UNDER) * under;
  };
  // out of the rock, whose foot is a slope: begun where the river begins to carry, its end would show on it
  const start = samples[0];
  for (let back = SPRING; back > 0; back -= ROW) {
    const width = start.width * (1 - (1 - SPRING_WIDTH) * (back / SPRING));
    rows.push((share) => {
      const across = bank(-back, width, share);
      const x = start.x - start.ux * back - start.uy * across,
        y = start.y - start.uy * back + start.ux * across;
      return { at: [x, y, height(x, y, share)], along: -back, across, way: [start.ux, start.uy, 0] };
    });
  }
  const steps = Math.max(2, Math.round(length / ROW));
  for (let k = 0; k <= steps; k++) {
    const along = (k / steps) * length;
    const [mx, my] = onCourse(c, along),
      [lx, ly] = onCourse(c, along, 1);
    const { width } = offCourse(c, mx, my);
    // the way the river goes, and not the way its bank happens to wander
    const way: Vec = [ly - my, mx - lx, 0];
    rows.push((share) => {
      const across = bank(along, width, share);
      const [x, y] = onCourse(c, along, across);
      return { at: [x, y, height(x, y, share)], along, across, way };
    });
  }
  // on over the edge of what it runs to, each thread of it straight on to the lip and then down
  const pit = nearest(pits, end.x, end.y);
  if (!pit) return rows;
  const { ux, uy } = end;
  const middle = -(end.x - pit.x) * uy + (end.y - pit.y) * ux;
  const lip = (across: number, inside: number) => {
    const r = pit.radius - inside,
      most = pit.radius * POUR;
    // drawn in toward the pit's own middle by as much as it is too wide for it
    const half = end.width / 2 + WANDER;
    const a = (across + middle) * Math.min(1, most / half);
    return { a, back: -Math.sqrt(Math.max(0, r * r - a * a)) };
  };
  /** How far inside the shaft it falls, `clear` of it in the middle: its edges go into the wall, as its banks go under the floor. */
  const inside = (t: number, clear: number) => clear - (clear + INTO_WALL) * smoothstep(0.82, 1, Math.abs(t));
  const place = (back: number, a: number): [number, number] => [pit.x + ux * back - uy * a, pit.y + uy * back + ux * a];
  const from = (end.x - pit.x) * ux + (end.y - pit.y) * uy;
  for (const share of [...TO_LIP, 1])
    rows.push((t) => {
      const across = bank(length, end.width, t),
        over = lip(across, inside(t, 0.05));
      const a = across + middle + (over.a - across - middle) * smoothstep(0, 1, share),
        back = from + (over.back - from) * share;
      const [x, y] = place(back, a);
      // it has begun to go over by the lip
      const z = height(x, y, t) - 0.05 * smoothstep(0.6, 1, share);
      return { at: [x, y, z], along: length + (over.back - from) * share, across };
    });
  // to the bottom, where no light comes, so that no end of it is seen
  for (const z of [...DOWN.filter((z) => z < pit.depth - 0.5), pit.depth])
    rows.push((t) => {
      const across = bank(length, end.width, t);
      // thrown a little clear of the wall by the pace it came at
      const over = lip(across, inside(t, 0.05 + 0.35 * Math.sqrt(z)));
      const [x, y] = place(over.back, over.a);
      return { at: [x, y, -z], along: length + (lip(across, 0.05).back - from) + z, across };
    });
  return rows;
}

/** The pit a current that ends at a point runs to: the nearest there is. */
function nearest(pits: readonly HoleSpec[], x: number, y: number): HoleSpec | null {
  let best: HoleSpec | null = null,
    least = Infinity;
  for (const p of pits) {
    const d = Math.hypot(p.x - x, p.y - y) - p.radius;
    if (d < least) [best, least] = [p, d];
  }
  return best;
}

type Row = Corner[];

/**
 * A ribbon through rows of points, each row the same number of them from the right bank to the left, facing up. More than
 * one can be laid in the one mesh, side by side, as the two banks' foam is.
 */
function ribbon(strips: readonly Row[][]): Ribbon {
  const count = strips.reduce((n, rows) => n + rows.length * rows[0].length, 0);
  const positions = new Float32Array(count * 3),
    normals = new Float32Array(count * 3),
    place = new Float32Array(count * 2),
    heading = new Float32Array(count * 3);
  const indices: number[] = [];
  let base = 0;
  for (const rows of strips) {
    const wide = rows[0].length;
    const point = (r: number, i: number) =>
      rows[Math.max(0, Math.min(rows.length - 1, r))][Math.max(0, Math.min(wide - 1, i))].at;
    for (let r = 0; r < rows.length; r++)
      for (let i = 0; i < wide; i++) {
        const v = base + r * wide + i;
        const { at, along, across, way } = rows[r][i];
        positions.set(at, v * 3);
        place.set([along, across], v * 2);
        const down = unit(minus(point(r + 1, i), point(r - 1, i))),
          left = minus(point(r, i + 1), point(r, i - 1));
        heading.set(way ?? down, v * 3);
        const [nx, ny, nz] = unit(cross(way ?? down, left));
        // where it lies on the floor it is lit as the level water it is, or its banks going under would show as a kerb
        normals.set(way ? unit([nx * KERB, ny * KERB, nz]) : [nx, ny, nz], v * 3);
        if (r + 1 < rows.length && i + 1 < wide) indices.push(v, v + wide, v + wide + 1, v, v + wide + 1, v + 1);
      }
    base += rows.length * wide;
  }
  const mesh = { positions, normals, uvs: new Float32Array(count * 2), indices: new Uint32Array(indices) };
  return { mesh, course: { place, heading } };
}

const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
function unit(a: Vec): Vec {
  const len = Math.hypot(...a) || 1;
  return [a[0] / len, a[1] / len, a[2] / len];
}

/** A current as it is drawn, over the edge of whichever of `pits` it runs to. */
export function riverOf(c: CurrentSpec, pits: readonly HoleSpec[]): River {
  const rows = rowsOf(c, pits);
  const shares = [
    ...ACROSS.slice(1)
      .reverse()
      .map((s) => -s),
    ...ACROSS,
  ];
  const bed = ribbon([rows.map((row) => shares.map(row))]);
  if (c.flow !== 'water') return { bed, foam: null };
  const { foamWidth } = FLOW_LOOK.water;
  // each bank's foam, from a little way in, where its edge comes and goes, to under the floor with the bank it lies on
  const foam = [-1, 1].map((side) =>
    rows.map((row): Row => {
      const { along, across } = row(side);
      const half = Math.abs(across);
      const wide = foamWidth * (0.4 + 0.8 * noise(along * 0.7, side * 9 + 20, 617));
      const line = [1 - wide / half, 1 - (wide * 0.5) / half, 1 - 0.12 / half, 1].map((s) => {
        const p = row(side * s);
        return { ...p, at: [p.at[0], p.at[1], p.at[2] + 0.02] as Vec };
      });
      return side < 0 ? line.reverse() : line;
    }),
  );
  return { bed, foam: ribbon(foam) };
}

/** How many stones lie about a spring, and how high up the foot of the rock they lie. */
const SPRING_STONES = 13,
  STONE_LINE = 0.25;

/**
 * The stones about the place a current comes out of the rock, washed out of it: big ones to either side, small ones the
 * water comes between, all in the rock's own foot, where nothing is ever pushed. `ground` is the cave's as it is drawn.
 */
export function springStones(c: CurrentSpec, ground: Samples): Stone[] {
  const [head] = courseOf(c).samples;
  /** The sample nearest a point: the one its square of the grid says or one beside that, since each is nudged off the grid. */
  const nearestTo = (x: number, y: number) => {
    const i = Math.round((x - ground.x[0]) / ground.step),
      j = Math.round((y - ground.y[0]) / ground.step);
    let best = j * ground.gx + i,
      least = Infinity;
    for (let oj = -1; oj <= 1; oj++)
      for (let oi = -1; oi <= 1; oi++) {
        const k = (j + oj) * ground.gx + i + oi,
          d = Math.hypot(ground.x[k] - x, ground.y[k] - y);
        if (d < least) [best, least] = [k, d];
      }
    return best;
  };
  const stones: Stone[] = [];
  const seed = Math.round(head.x * 7 + head.y * 131);
  for (let n = 0; n < SPRING_STONES; n++) {
    const chance = (salt: number) => hash(seed, n, salt);
    // from one side to the other, past both banks
    const share = (n + 0.2 + chance(631) * 0.6) / SPRING_STONES,
      across = (share - 0.5) * (head.width + 5);
    const aside = Math.min(1, Math.max(0, (Math.abs(across) - head.width * 0.3) / (head.width * 0.25)));
    for (let back = -3; back < SPRING; back += 0.25) {
      const x = head.x - head.ux * back - head.uy * across,
        y = head.y - head.uy * back + head.ux * across;
      const k = nearestTo(x, y);
      if (!(ground.depth[k] > 0.3 && Number.isFinite(ground.depth[k])) || ground.z[k] < STONE_LINE) continue;
      const size = 0.35 + chance(633) * 0.35 + aside * (0.5 + chance(635) * 0.5);
      stones.push({
        x,
        y,
        z: Math.min(ground.z[k], 0.6) - size * 0.25,
        yaw: chance(637) * Math.PI * 2,
        tilt: (chance(639) - 0.5) * 0.7,
        size: [size, size * (0.7 + chance(641) * 0.4), size * (0.6 + chance(643) * 0.4)],
        shape: Math.floor(chance(645) * 3),
        rock: true,
        shade: chance(647) * 0.4,
      });
      break;
    }
  }
  return stones;
}
