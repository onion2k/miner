/**
 * The plainest shapes there are, flat-shaded: a box, a slab, a square, and a shape stretched. What
 * is made is made with `shapes.ts`, what grows with `plants.ts` and what is worth money with `treasure.ts`. Faces do not
 * share vertices, and every normal is a face's.
 *
 * Everything is in world units and Z is up, as the renderer has it.
 */
import { MeshBuilder, type Mesh } from 'artshape-render/mesh/types';

type V3 = [number, number, number];

/** One flat-shaded quad, wound counter-clockwise seen from the normal. */
function face(b: MeshBuilder, p0: V3, p1: V3, p2: V3, p3: V3) {
  const ux = p1[0] - p0[0],
    uy = p1[1] - p0[1],
    uz = p1[2] - p0[2];
  const vx = p3[0] - p0[0],
    vy = p3[1] - p0[1],
    vz = p3[2] - p0[2];
  let nx = uy * vz - uz * vy,
    ny = uz * vx - ux * vz,
    nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz) || 1;
  nx /= l;
  ny /= l;
  nz /= l;
  const a = b.vertex(p0[0], p0[1], p0[2], nx, ny, nz, 0, 0);
  b.vertex(p1[0], p1[1], p1[2], nx, ny, nz, 1, 0);
  b.vertex(p2[0], p2[1], p2[2], nx, ny, nz, 1, 1);
  b.vertex(p3[0], p3[1], p3[2], nx, ny, nz, 0, 1);
  b.quad(a, a + 1, a + 2, a + 3);
}

/**
 * A box `w` across X, `d` along Y and `h` up Z, centred in X and Y and
 * standing on z = 0 unless `centred`, in which case it is centred in Z too.
 */
export function box(w: number, d: number, h: number, centred = false): Mesh {
  const b = new MeshBuilder();
  const x = w / 2,
    y = d / 2,
    z0 = centred ? -h / 2 : 0,
    z1 = z0 + h;
  face(b, [-x, -y, z1], [x, -y, z1], [x, y, z1], [-x, y, z1]); // top
  face(b, [-x, y, z0], [x, y, z0], [x, -y, z0], [-x, -y, z0]); // bottom
  face(b, [-x, -y, z0], [x, -y, z0], [x, -y, z1], [-x, -y, z1]); // -y
  face(b, [x, y, z0], [-x, y, z0], [-x, y, z1], [x, y, z1]); // +y
  face(b, [x, -y, z0], [x, y, z0], [x, y, z1], [x, -y, z1]); // +x
  face(b, [-x, y, z0], [-x, -y, z0], [-x, -y, z1], [-x, y, z1]); // -x
  return b.build();
}

/**
 * A flat slab with four corners, given counter-clockwise seen from above, from `z0` up to `z1`: a floor that
 * is not a rectangle.
 */
export function slab(corners: readonly [number, number][], z0: number, z1: number): Mesh {
  const b = new MeshBuilder();
  const top = corners.map(([x, y]): V3 => [x, y, z1]),
    under = corners.map(([x, y]): V3 => [x, y, z0]);
  face(b, top[0], top[1], top[2], top[3]);
  face(b, under[3], under[2], under[1], under[0]);
  for (let k = 0; k < 4; k++) {
    const n = (k + 1) % 4;
    face(b, under[k], under[n], top[n], top[k]);
  }
  return b.build();
}

/** A flat unit square at z = 0, facing up, centred: stretched to size where it is placed. */
export function square(): Mesh {
  const b = new MeshBuilder();
  face(b, [-0.5, -0.5, 0], [0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0]);
  return b.build();
}

/** A copy of a mesh stretched along each axis, its flat normals put right for the stretch. */
export function scaled(mesh: Mesh, sx: number, sy: number, sz: number): Mesh {
  const positions = new Float32Array(mesh.positions),
    normals = new Float32Array(mesh.normals);
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] *= sx;
    positions[i + 1] *= sy;
    positions[i + 2] *= sz;
    const nx = normals[i] / sx,
      ny = normals[i + 1] / sy,
      nz = normals[i + 2] / sz;
    const l = Math.hypot(nx, ny, nz) || 1;
    normals[i] = nx / l;
    normals[i + 1] = ny / l;
    normals[i + 2] = nz / l;
  }
  return { positions, normals, uvs: mesh.uvs, indices: mesh.indices };
}
