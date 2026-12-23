/**
 * The patches each cave's open floor touches, counted tile by tile: another road to what `sweptCeiling` in
 * `scripts/leaks.ts` works out, for the tests that hold the autopilot to it.
 */
import { TILE } from '../src/cave';
import { PATCH } from '../src/autopilot';
import { caveOf } from './helpers';

export function patchesOf(id: string): number {
  const cave = caveOf(id);
  const { cols, originX, originY } = cave.grid;
  const solid = cave.solid(
    true,
    cave.spec.secrets.map(() => true),
    cave.spec.walls.map(() => true),
  );
  const cells = new Set<string>();
  solid.forEach((s, t) => {
    if (s) return;
    const x = originX + ((t % cols) + 0.5) * TILE,
      y = originY + (Math.floor(t / cols) + 0.5) * TILE;
    cells.add(`${Math.floor(x / PATCH)},${Math.floor(y / PATCH)}`);
  });
  return cells.size;
}
