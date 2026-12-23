/**
 * How wide the way is from one place to another: whether a disc of a given width can be slid from the first to the
 * second without touching rock. A check of reach by tiles is passed by a way one tile wide, which is narrower than
 * the machine, so a cave could be shut to it and pass.
 */
import { TILE, type Cave } from '../src/cave';

/** The lattice the disc's middle is walked over, in units. */
const STEP = 1;

/**
 * Whether a disc `width` across gets from `from` to `to` over the floor of a cave as `solid` has it, a tile's worth
 * of rock a number, as the cave's `solid` gives.
 */
export function fits(
  cave: Cave,
  solid: Uint8Array,
  from: readonly [number, number],
  to: readonly [number, number],
  width: number,
): boolean {
  const { cols, rows, originX, originY } = cave.grid;
  const across = (cols * TILE) / STEP,
    down = (rows * TILE) / STEP;
  const reach = width / 2;
  const tiles = Math.ceil(reach / TILE);
  const rock = (tx: number, ty: number) => tx < 0 || ty < 0 || tx >= cols || ty >= rows || solid[ty * cols + tx] === 1;
  const clear = (i: number) => {
    const x = ((i % across) + 0.5) * STEP,
      y = (Math.floor(i / across) + 0.5) * STEP;
    const tx = Math.floor(x / TILE),
      ty = Math.floor(y / TILE);
    for (let b = ty - tiles; b <= ty + tiles; b++)
      for (let a = tx - tiles; a <= tx + tiles; a++) {
        if (!rock(a, b)) continue;
        const dx = Math.max(a * TILE - x, 0, x - (a + 1) * TILE),
          dy = Math.max(b * TILE - y, 0, y - (b + 1) * TILE);
        if (Math.hypot(dx, dy) < reach) return false;
      }
    return true;
  };
  const at = ([x, y]: readonly [number, number]) =>
    Math.floor((y - originY) / STEP) * across + Math.floor((x - originX) / STEP);
  const goal = at(to);
  const seen = new Uint8Array(across * down);
  const stack = [at(from)];
  seen[stack[0]] = 1;
  if (!clear(stack[0])) return false;
  while (stack.length) {
    const i = stack.pop()!;
    if (i === goal) return true;
    for (const j of [i + 1, i - 1, i + across, i - across]) {
      if (j < 0 || j >= seen.length || seen[j]) continue;
      seen[j] = 1;
      if (clear(j)) stack.push(j);
    }
  }
  return false;
}
