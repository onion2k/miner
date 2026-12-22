import { describe, expect, it } from 'vitest';
import { lookAt, multiply, perspective } from 'artshape-render/gpu/camera';
import { inSight, sightOf, type CastingLamp } from '../src/sight';

type V3 = [number, number, number];

/** A camera at `eye` looking at `target`, as the orbit's is made: the same matrices the renderer is handed. */
function camera(eye: V3, target: V3, aspect = 16 / 9, fov = 42, near = 2, far = 700) {
  const v = new Float32Array(16),
    p = new Float32Array(16),
    viewProjection = new Float32Array(16);
  lookAt(v, eye, target, [0, 0, 1]);
  perspective(p, (fov * Math.PI) / 180, aspect, near, far);
  multiply(viewProjection, p, v);
  return { viewProjection };
}

/** Looking north and level from 10 up at the origin of the floor's height, so the sides are easy to name. */
const level = camera([0, 0, 10], [0, 1, 10], 1, 90);

/** A headlamp a little up, facing east, as the dozer's is: far from the camera's view below. */
const lamp: CastingLamp = { position: [200, 0, 2], direction: [1, 0, -0.2], outer: 36, radius: 64 };

describe('what a frame can show', () => {
  it('takes in what is in front, and leaves out what is off each side and behind', () => {
    const s = sightOf(level, []);
    expect(inSight(s, 0, 20, 10, 0.5), 'ahead').toBe(true);
    expect(inSight(s, -40, 20, 10, 0.5), 'off the left').toBe(false);
    expect(inSight(s, 40, 20, 10, 0.5), 'off the right').toBe(false);
    expect(inSight(s, 0, 20, 50, 0.5), 'off the top').toBe(false);
    expect(inSight(s, 0, 20, -30, 0.5), 'off the bottom').toBe(false);
    expect(inSight(s, 0, -20, 10, 0.5), 'behind').toBe(false);
    expect(inSight(s, 0, 900, 10, 0.5), 'past the far plane').toBe(false);
  });

  it('takes in a ball on the edge by its radius, and not one a hair further out', () => {
    const s = sightOf(level, []);
    // a right angle of view: the side plane is at x = y, and a centre that far off it is x - y over root two
    const y = 20;
    for (const radius of [0.3, 1, 2.5]) {
      const edge = y + radius * Math.SQRT2;
      expect(inSight(s, edge - 0.02, y, 10, radius), `touching, radius ${radius}`).toBe(true);
      expect(inSight(s, edge + 0.02, y, 10, radius), `clear, radius ${radius}`).toBe(false);
    }
  });

  it('takes in what is off the screen but in the cone of a lamp that casts a shadow', () => {
    const without = sightOf(level, []),
      withIt = sightOf(level, [lamp]);
    expect(inSight(without, 230, 0, 1, 0.5)).toBe(false);
    expect(inSight(withIt, 230, 0, 1, 0.5)).toBe(true);
    expect(inSight(withIt, 170, 0, 1, 0.5), 'behind the lamp').toBe(false);
    expect(inSight(withIt, 200, 60, 1, 0.5), 'beside the lamp').toBe(false);
    expect(inSight(withIt, 300, 0, 1, 0.5), 'past its reach').toBe(false);
    expect(inSight(withIt, 0, 20, 10, 0.5), 'and the camera still counts').toBe(true);
  });

  it('never leaves out a ball any point of which lands on the screen, narrow or wide', () => {
    let s = 7;
    const rnd = (lo: number, hi: number) => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return lo + (s / 4294967296) * (hi - lo);
    };
    /** Whether a point lands on the screen: the matrix applied by hand, and the clip volume WebGPU keeps. */
    const lands = (m: Float32Array, [x, y, z]: V3) => {
      const [cx, cy, cz, cw] = [0, 1, 2, 3].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]);
      return cw > 0 && Math.abs(cx) <= cw && Math.abs(cy) <= cw && cz >= 0 && cz <= cw;
    };
    let onScreen = 0,
      offScreenLeftOut = 0;
    for (let c = 0; c < 400; c++) {
      const aspect = c % 2 ? rnd(0.44, 0.48) : rnd(1.3, 2.4);
      const target: V3 = [rnd(-60, 60), rnd(-60, 60), 1.5];
      const polar = rnd(0.1, 1.25),
        round = rnd(0, Math.PI * 2),
        r = rnd(28, 170);
      const eye: V3 = [
        target[0] + r * Math.sin(polar) * Math.cos(round),
        target[1] + r * Math.sin(polar) * Math.sin(round),
        target[2] + r * Math.cos(polar),
      ];
      const view = camera(eye, target, aspect);
      const sight = sightOf(view, []);
      for (let b = 0; b < 60; b++) {
        const at: V3 = [target[0] + rnd(-150, 150), target[1] + rnd(-150, 150), rnd(-6, 8)];
        const radius = rnd(0.2, 3);
        let seen = lands(view.viewProjection, at);
        for (let k = 0; !seen && k < 120; k++) {
          // points over the ball's surface, spread by the golden angle
          const up = 1 - (2 * (k + 0.5)) / 120,
            flat = Math.sqrt(1 - up * up),
            a = k * 2.399963;
          seen = lands(view.viewProjection, [
            at[0] + radius * flat * Math.cos(a),
            at[1] + radius * flat * Math.sin(a),
            at[2] + radius * up,
          ]);
        }
        if (seen) {
          onScreen++;
          expect(inSight(sight, ...at, radius), `camera ${c}, ball ${b}`).toBe(true);
        } else if (!inSight(sight, ...at, radius)) offScreenLeftOut++;
      }
    }
    // the check is of something: plenty of both, and what is well off the screen is in fact left out
    expect(onScreen).toBeGreaterThan(1000);
    expect(offScreenLeftOut).toBeGreaterThan(5000);
  });

  it('never leaves out what a lamp can light: a point within its cone and its reach', () => {
    let s = 11;
    const rnd = (lo: number, hi: number) => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return lo + (s / 4294967296) * (hi - lo);
    };
    let lit = 0;
    for (let c = 0; c < 200; c++) {
      const yaw = rnd(0, Math.PI * 2);
      const l: CastingLamp = {
        position: [rnd(-50, 50), rnd(-50, 50), rnd(1, 4)],
        direction: [Math.cos(yaw), Math.sin(yaw), -0.2],
        outer: 36,
        radius: 64,
      };
      // the camera looks far from everything, so only the lamp can take a point in
      const sight = sightOf(camera([5000, 5000, 50], [5100, 5000, 0]), [l]);
      const len = Math.hypot(...l.direction);
      for (let p = 0; p < 100; p++) {
        const at = l.position.map((v) => v + rnd(-64, 64)) as V3;
        const off = at.map((v, k) => v - l.position[k]);
        const far = Math.hypot(...off);
        if (far < 1 || far > l.radius) continue;
        const cos = off.reduce((sum, v, k) => sum + v * l.direction[k], 0) / (far * len);
        if (cos < Math.cos((l.outer * Math.PI) / 180)) continue;
        lit++;
        expect(inSight(sight, ...at, 0), `lamp ${c}, point ${p}`).toBe(true);
      }
    }
    expect(lit).toBeGreaterThan(500);
  });
});
