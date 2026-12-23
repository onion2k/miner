/**
 * A barrel, as it is drawn: a steel drum in worn red, two ribs rolled in its side with a warning painted between them,
 * and the same round the lid at either end, since from the camera it is mostly a lid that is seen. About its middle,
 * where the physics holds its ball, and no bigger than the plain drum it was.
 *
 * It is in two parts. The seal round each lid and the fuse in the top one are apart from the drum, since they are what
 * light up: they are as black as a gasket until a fuse is lit, and then red hot.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import { BARREL_COLOUR } from './palette';
import { finished, join, put, separate, shop, skin, type Finish, type V2, type V3 } from './shapes';

/** How many flat sides it has round it; the painted blocks are each two of them wide, so they lie on it. */
const SIDES = 28;
/** Of its radius: how far out its wall is and its ribs, how far up its ends are, how far the lids are sunk in, and where its ribs are. */
const WALL = 0.865,
  RIB = 0.92,
  END = 0.95,
  LID = 0.82,
  RIB_AT = 0.33;

const RED: Finish = { tint: BARREL_COLOUR },
  YELLOW: Finish = { tint: [0.78, 0.5, 0.035], edge: 0, wear: 0.16 },
  BLACK: Finish = { tint: 0.03, edge: 0, wear: 0.1 },
  STEEL: Finish = { tint: 0.5, metal: 1, rough: 0.8 };

export function drum(radius: number): { body: Mesh; seals: Mesh } {
  const s = shop(),
    wall = radius * WALL,
    rib = radius * RIB,
    end = radius * END,
    lid = radius * LID;
  /** One half of the side, from the waist to the lid's middle, and the other the same turned over. */
  const half: V2[] = [
    [wall, radius * (RIB_AT - 0.085)],
    [rib, radius * (RIB_AT - 0.035)],
    [rib, radius * (RIB_AT + 0.035)],
    [wall, radius * (RIB_AT + 0.085)],
    [wall, end - 0.13],
    [rib - 0.012, end - 0.09],
    [rib - 0.012, end - 0.03],
    [wall + 0.015, end],
    [wall - 0.04, end],
    [wall - 0.075, end - 0.03],
    [wall - 0.075, lid],
    [0, lid],
  ];
  const shell = s.turned([...half.map(([r, z]): V2 => [r, -z]).reverse(), ...half], SIDES);
  const top = lidOf(lid, wall);
  // turned over about its own middle for the other end, and not mirrored, or it would be inside out
  const turned = (m: Mesh) => put(m, [0, 0, 0], [Math.PI, 0, 0]);
  return {
    // no corner shared between triangles, as in `lanterns.ts` and for the same reason
    body: separate(join(finished(shell, RED), band(wall, radius * 0.2), top.marks, turned(top.marks))),
    seals: separate(join(top.seal, turned(top.seal), fuse(lid, radius * 0.995))),
  };
}

/** The blocks round its waist, `up` either side of the middle and leaning, so it is a warning and not a stripe. */
function band(wall: number, up: number): Mesh {
  const block = (i: number): Mesh => {
    const ribs = [0, 1, 2].map((k): V3[] => {
      const a = ((i * 2 + k) / SIDES) * Math.PI * 2;
      const at = (z: number, r: number): V3 => [Math.cos(a + z * 0.7) * r, Math.sin(a + z * 0.7) * r, z];
      const [inner, outer] = [wall - 0.03, wall + 0.018];
      // by way of its middle on the outside, since one that leans would else cut the corner through the drum
      return [at(-up, inner), at(up, inner), at(up, outer), at(0, outer), at(-up, outer)];
    });
    return finished(skin(ribs, 0.5), i % 2 ? BLACK : YELLOW);
  };
  return join(...Array.from({ length: SIDES / 2 }, (_, i) => block(i)));
}

/** What is on a lid: the seal round it, a ring of the same warning, a collar in the middle and a bung. */
function lidOf(lid: number, wall: number): { marks: Mesh; seal: Mesh } {
  const s = shop();
  const inner = wall * 0.4,
    outer = wall * 0.72,
    blocks = 12;
  const block = (i: number): Mesh => {
    const ribs = [0, 1, 2].map((k): V3[] => {
      const a = ((i * 2 + k) / (blocks * 2)) * Math.PI * 2;
      const at = (r: number, z: number): V3 => {
        const b = a + (r - inner) * 0.9;
        return [Math.cos(b) * r, Math.sin(b) * r, z];
      };
      return [at(inner, lid - 0.02), at(inner, lid + 0.018), at(outer, lid + 0.018), at(outer, lid - 0.02)];
    });
    return finished(skin(ribs, 0.5), i % 2 ? BLACK : YELLOW);
  };
  const collar = s.turned(
    [
      [0, lid - 0.02],
      [0.21, lid - 0.02],
      [0.21, lid + 0.03],
      [0.13, lid + 0.075],
      [0, lid + 0.075],
    ],
    12,
  );
  const bung = s.turned(
    [
      [0, -0.02],
      [0.085, -0.02],
      [0.085, 0.04],
      [0.06, 0.055],
      [0, 0.055],
    ],
    6,
  );
  const ring = (r0: number, r1: number, z0: number, z1: number) =>
    s.turned(
      [
        [r0, z0],
        [r1, z0],
        [r1, z1],
        [r0, z1],
        [r0, z0],
      ],
      SIDES,
    );
  return {
    marks: join(
      ...Array.from({ length: blocks }, (_, i) => block(i)),
      finished(collar, STEEL),
      finished(put(bung, [0.27, 0.12, lid]), STEEL),
    ),
    seal: finished(ring(wall - 0.155, wall - 0.07, lid - 0.02, lid + 0.03), { edge: 0, glow: 1 }),
  };
}

/** The fuse, a stub of cord out of the top lid's collar, bent over, as far up as `tip`. */
function fuse(lid: number, tip: number): Mesh {
  const s = shop(),
    knee: V3 = [0.02, 0.01, lid + (tip - lid) * 0.55];
  return finished(
    join(s.rod(0.05, [0, 0, lid], knee, 6), s.rod(0.055, [0.015, 0.008, knee[2] - 0.03], [0.1, 0.05, tip - 0.05], 6)),
    { edge: 0, glow: 1 },
  );
}
