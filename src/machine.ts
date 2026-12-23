/**
 * The machines as they are drawn: the player's bulldozer, the Spiderdozer and the robo-dozers, each a build from the one
 * shelf of parts (`machine-parts.ts`), in the machine's own frame: X ahead, Y to the left, Z up, the pivot on the floor
 * under the middle of the tracks. The physics knows none of this: it pushes with the boxes in `dozer.ts`, and everything
 * here has to fit inside them.
 *
 * Where things attach is written down once, by the parts, and handed on as `ANCHORS` to the lighting for the headlamps
 * and a drone's beacon, and to the scene for the pennant, so a part that moves takes its light with it.
 */
import type { Mesh } from 'artshape-render/mesh/types';
import { TRACK_GAUGE } from './dozer';
import {
  BEACON,
  MATERIALS,
  NOSE_LAMP,
  PARTS,
  POLE,
  SLOTS,
  STACK,
  TWIN_LAMPS,
  type Build,
  type Material,
  type Part,
  type Sockets,
} from './machine-parts';
import { join, type V3 } from './shapes';

export { bladeMesh, scoopMesh } from './machine-tools';

/** The bodies the machine is drawn on: its tracks, or the Spiderdozer's legs, which are drawn apart. */
export type MachineBody = 'dozer' | 'spider';

/** The machines there are, by the part each has in each place. */
export const BUILDS: Record<MachineBody | 'drone', Build> = {
  dozer: {
    chassis: 'hull',
    running: 'tracks',
    engine: 'diesel',
    cab: 'cab',
    lights: 'twin-lamps',
    topknot: 'pennant-mount',
  },
  spider: {
    chassis: 'thorax',
    running: 'hips',
    engine: 'carapace',
    cab: 'cab',
    lights: 'twin-lamps',
    topknot: 'pennant-mount',
  },
  // the same tracks and hull, shut in, with a head where the player has a seat; and cut plainer, being smaller
  drone: {
    chassis: 'hull',
    running: 'tracks',
    engine: 'sealed',
    cab: 'sensor-head',
    lights: 'nose-lamp',
    topknot: 'beacon',
    small: true,
  },
};

/**
 * Where the lights and the pennant attach, in the machine's frame. A drone's
 * are the same points at its scale.
 */
export const ANCHORS = {
  /** The headlamp lenses, each side of the hood's nose. */
  headlamps: TWIN_LAMPS,
  /** A small light over the cab, so the machine can be seen in the dark. */
  cabLight: [-1.2, 0, 6.6] as V3,
  /** Where the pennant's pole stands on the cab roof, and how tall it is. */
  pole: POLE,
  poleHeight: 3.2,
  /** A drone's beacon, on its roof. */
  beacon: BEACON,
  /** A drone's one lamp, in the middle of its nose. */
  droneLamp: NOSE_LAMP,
  /** The mouth of the diesel's stack, which its smoke comes out of. */
  stack: STACK,
};

/**
 * What the drawn machine may reach: ahead to the blade's face, back to the
 * step, out to the tracks' outer edge, and up to the tip of a drone's aerial. The
 * physics' hull box is inside this, and the capsule that keeps two machines
 * apart reaches the step and the blade.
 */
export const ENVELOPE = { front: 4.6, back: 3.8, y: TRACK_GAUGE + 0.9, z: 6.9 };

/** The most triangles a whole machine may have, its tracks and its blade with it: a hero object, not a heap. */
export const TRIANGLE_BUDGET = 20_000;
/** And a drone, of which there may be three, each two thirds the size. */
export const DRONE_TRIANGLES = 8_000;

/** A machine's meshes by what they are made of: the coat of paint, dull dark stuff, bare metal, and glass. */
export type MachineMeshes = Record<Material, Mesh>;

export interface Assembled {
  meshes: MachineMeshes;
  sockets: Required<Pick<Sockets, 'lamps'>> & Sockets;
}

/** The parts of a build, a slot at a time; one there is not, or that goes elsewhere, is refused by name. */
function partsOf(build: Build): Part[] {
  return SLOTS.map((slot): Part => {
    const part = (PARTS as Partial<Record<string, Part>>)[build[slot]];
    if (!part) throw new Error(`there is no part called '${build[slot]}' to go in the ${slot}`);
    if (part.slot !== slot) throw new Error(`'${build[slot]}' goes in the ${part.slot}, not in the ${slot}`);
    return part;
  });
}

/** Where on a build things go, without making it. */
export function socketsOf(build: Build): Assembled['sockets'] {
  return Object.assign({ lamps: [] }, ...partsOf(build).map((p) => p.sockets ?? {})) as Assembled['sockets'];
}

/** A build put together: its parts' meshes joined by what they are made of, and where its lights and its pole are. */
export function assemble(build: Build): Assembled {
  const made = partsOf(build).map((p) => p.make(build.small));
  const meshes = Object.fromEntries(MATERIALS.map((m) => [m, join(...made.flatMap((p) => p[m] ?? []))]));
  return { meshes: meshes as MachineMeshes, sockets: socketsOf(build) };
}

/** The player's machine, on either of its bodies. */
export const machineMeshes = (body: MachineBody = 'dozer'): MachineMeshes => assemble(BUILDS[body]).meshes;
