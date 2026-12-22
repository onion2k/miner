/**
 * What a frame can show: the camera's frustum, and that of each lamp that casts a shadow. A thing in none of
 * them cannot change a pixel, so it need not be drawn.
 *
 * The lamps count because a thing off the screen can still throw a shadow onto it. Nothing here draws, and
 * nothing is known of what is being asked about but where it is and how far it reaches.
 */
import { frustumPlanes } from 'artshape-render/game/grass';
import { spotShadowMatrix } from 'artshape-render/game/shadows';

/** A lamp that casts a shadow, as the lights have it: `outer` is the half-angle of its cone in degrees. */
export interface CastingLamp {
  position: [number, number, number];
  direction: [number, number, number];
  outer: number;
  radius: number;
}

/** Six planes of four floats each for every frustum, the camera's first. */
export type Sight = readonly Float32Array[];

export function sightOf(view: { viewProjection: Float32Array }, lamps: readonly CastingLamp[]): Sight {
  const sight = [frustumPlanes(view.viewProjection)];
  const m = new Float32Array(16);
  for (const l of lamps) {
    // the renderer starts its map a little way out from the lamp, and by how much is its own affair: a near of
    // nought is floored to something smaller still, so what is taken in here is never less than what it draws
    spotShadowMatrix(m, l.position, l.direction, l.outer, l.radius, 0);
    sight.push(frustumPlanes(m));
  }
  return sight;
}

/**
 * Whether a ball is at least partly inside any of the frusta. It says yes to a little more than that, by a ball
 * near a corner, which costs a thing drawn and never a thing missed. Asked of every body every frame, so it
 * makes nothing.
 */
export function inSight(sight: Sight, x: number, y: number, z: number, radius: number): boolean {
  for (let f = 0; f < sight.length; f++) {
    const p = sight[f];
    let k = 0;
    // inside is where a plane is positive: out of this frustum once the ball is wholly behind one of them
    while (k < 24 && p[k] * x + p[k + 1] * y + p[k + 2] * z + p[k + 3] >= -radius) k += 4;
    if (k === 24) return true;
  }
  return false;
}
