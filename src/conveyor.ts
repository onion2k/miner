/**
 * A belt, as it is drawn: rubber, run between two steel sides on feet, out from under a plate at one end and in under
 * another at the other. The plate it delivers over has green lamps on it, since with two belts in a cave that is what says
 * where each comes out.
 *
 * The rubber stands still, and is the same all the way along so that nobody can tell; what is seen to run is the ribs
 * across it, which are bent to point the way it goes (`cleat`, placed by `cleatsOf`). All of it but the sides is lower
 * than a coin's edge, so that what rides on it lies on it.
 *
 * It is about its own middle on the floor and runs along X. Real sizes, since a bolt stretched to a belt's length is a bar.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import { both, dyed, finished, join, put, separate, shop, skin, type Finish, type V2, type V3 } from './shapes';

/** How far up the ribs are laid, and how far apart they are as near as the belt's length allows. */
export const CLEAT = { at: 0.2, apart: 2.6 } as const;
/** How far up the rubber is, how far in from each end the first and the last rib are, and how far over the belt its end plates come. */
const RUBBER = 0.21,
  INSET = 0.72,
  PLATE = 1.35;
/** How far out past the rubber the sides go, how tall they are, and how far apart their joints are, as near as the length allows. */
const SIDE = 0.6,
  TALL = 0.9,
  JOINT = 5.5;

const PAINT: Finish = { tint: [1.5, 0.92, 0.2], wear: 0.12 },
  STEEL: Finish = { tint: 0.5, metal: 1, rough: 1 },
  DARK: Finish = { tint: 0.22, rough: 1.3, edge: 0.4 },
  LENS: Finish = { tint: [0.1, 2, 0.5], edge: 0, glow: 1, rough: 0.4 };

const s = shop(),
  plain = shop(true);

/** The rubber: worn pale down its middle where what it carries lies, and black at its sides, with a groove either side of that. */
function rubber(length: number, width: number): Mesh {
  const half = width / 2,
    strips = [-1, -0.9, -0.89, -0.86, -0.85, -0.5, 0, 0.5, 0.85, 0.86, 0.89, 0.9, 1];
  const top = strips.map((across): V3 => {
    const groove = Math.abs(Math.abs(across) - 0.875) < 0.02;
    // sagging a little between its sides, as a loaded belt does
    return [0, across * half, RUBBER - (groove ? 0.03 : 0) - (1 - across * across) * 0.03];
  });
  const rib = (x: number): V3[] =>
    [[0, half, 0] as V3, ...[...top].reverse(), [0, -half, 0] as V3].map(([, y, z]) => [x, y, z]);
  const m = skin([rib(-length / 2), rib(length / 2)], 0.9);
  const worn = finished(m, { edge: 0 });
  const surface = worn.surface!.slice();
  for (let v = 0; v < m.positions.length / 3; v++) {
    const across = Math.abs(m.positions[v * 3 + 1]) / half;
    const pale = 1 + Math.max(0, 0.8 - across) * 0.9;
    surface.set([pale * 1.05, pale, pale * 0.94], v * 8);
  }
  return { ...worn, surface };
}

/** The steel down one side of it, in lengths bolted together: a sill, a web, and a skirt leaning in over the rubber's edge to keep what it carries on it. */
function side(length: number, width: number, way: 1 | -1): Mesh {
  const joints = Math.max(2, Math.round(length / JOINT)),
    each = length / joints;
  /** The beam's shape across, from the rubber outward, as it is seen looking along the belt. */
  const across: V2[] = [
    [0, 0.05],
    [0.52, 0.05],
    [0.52, 0.16],
    [0.36, 0.22],
    [0.36, 0.66],
    [0.52, 0.72],
    [0.52, 0.84],
    [0.24, 0.84],
    [0.16, 0.78],
    [0.02, 0.36],
  ];
  // cut across the belt, and turned to run along it; one side is the other turned end for end
  const beam = put(finished(s.plate(across, each - 0.07, 0.025), PAINT), [0, 0, 0], [0, 0, Math.PI / 2]);
  const turned = put(beam, [0, 0, 0], [0, 0, Math.PI]);
  const edge = (width / 2) * way;
  const lengths = Array.from({ length: joints }, (_, i) =>
    put(way > 0 ? beam : turned, [(i + 0.5) * each - length / 2, edge, 0]),
  );
  // a foot and a clamp over every joint, and at either end
  const posts = Array.from({ length: joints + 1 }, (_, i) => {
    const x = Math.max(-length / 2 + 0.16, Math.min(length / 2 - 0.16, i * each - length / 2));
    return join(
      finished(plain.box(0.32, SIDE, 0.07, 0, x, edge + (SIDE / 2) * way, 0.035), DARK),
      finished(s.box(0.24, 0.34, TALL - 0.07, 0.03, x, edge + (SIDE - 0.17) * way, 0.07 + (TALL - 0.07) / 2), STEEL),
    );
  });
  return join(...lengths, ...posts);
}

/** A plate across the belt at one of its ends, which the ribs run under: up from the floor and over, from `x0` to `x1`, its lip toward the belt the thin edge of it. */
function hood(x0: number, x1: number, width: number, lip: 1 | -1): Mesh {
  const [near, far] = lip > 0 ? [x1, x0] : [x0, x1];
  // seen from the side: the lip, the slope up from it, the flat, and the end
  const outline: V2[] = [
    [near, 0.3],
    [near - 0.18 * lip, 0.35],
    [far + 0.12 * lip, 0.35],
    [far, 0.28],
    [far, 0.02],
    [far + 0.3 * lip, 0.02],
    [far + 0.36 * lip, 0.3],
  ];
  // the outline goes anticlockwise as it is drawn, so it is turned round for an end that looks the other way
  return s.plate(lip > 0 ? outline : [...outline].reverse(), width, 0.012);
}

/** What the belt stands in, and the plate it comes out from under; and what it delivers over, about where it ends. */
export function conveyor(length: number, width: number): { bed: Mesh; frame: Mesh; mark: Mesh } {
  const start = -length / 2;
  const frame = join(
    both((way) => side(length, width, way)),
    finished(hood(start, start + PLATE, width - 0.12, 1), STEEL),
  );
  const lamp = (y: number) =>
    join(
      finished(s.box(0.9, 0.94, 0.42, 0.05, 0.22, y, 0.21), DARK),
      finished(s.box(0.56, 0.5, 0.14, 0.04, 0.22, y, 0.47), LENS),
    );
  const bars = Math.round(width / 1.1);
  const mark = join(
    finished(hood(-PLATE, 0.66, width - 0.12, -1), STEEL),
    ...[-1, 1].map((way) => lamp((width / 2 + 0.43) * way)),
    // the same light in a row of short bars let into the plate, so that it is seen under what lies on it
    ...Array.from({ length: bars }, (_, i) =>
      finished(plain.box(0.2, 0.62, 0.05, 0, 0.18, ((i + 0.5) / bars - 0.5) * width * 0.98, 0.33), LENS),
    ),
  );
  return { bed: separate(rubber(length, width)), frame: separate(frame), mark: separate(mark) };
}

/** One rib, bent to point the way the belt goes, a unit across, to be stretched to the belt's width; about its own middle and off the rubber. */
export function cleat(): Mesh {
  const thick = 0.21,
    bend = 0.32,
    up = 0.1;
  const ribs = [-0.5, -0.25, 0, 0.25, 0.5].map((y): V3[] => {
    const x = bend - Math.abs(y) * 4 * bend;
    return [
      [x - thick, y, 0],
      [x - thick * 0.75, y, up],
      [x + thick * 0.75, y, up],
      [x + thick, y, 0],
    ];
  });
  // its paint is on what the coins do not lie against: its top, gone through to the rubber toward its ends and in patches
  return separate(
    dyed(skin(ribs, 0.6), ([, y], [, , up]) => ({
      tint: up > 0.8 ? 1 : 0.5,
      wear: (up > 0.8 ? 0.05 : 0.45) + Math.abs(y) * 0.35,
      glow: up > 0.8 ? 1 : 0,
    })),
  );
}

/** How far along the belt from its middle each of its ribs is, `t` seconds in: evenly apart, the last gone under its plate as the next comes out. */
export function* cleatsOf(length: number, speed: number, t: number): Generator<number> {
  const run = length - INSET * 2,
    ribs = Math.round(run / CLEAT.apart),
    apart = run / ribs;
  const on = (((t * speed) % apart) + apart) % apart;
  for (let i = 0; i < ribs; i++) yield INSET - length / 2 + i * apart + on;
}
