/**
 * What is too fine to be modelled: the scores in worked steel, the dents and the flaking of old paint, the cracks in
 * rock, the grit on a floor. Each is a small square of heights that meets itself at its edges, laid over a thing from
 * three sides by the renderer (`GroupSurface.relief`), which leans the light by its slopes, darkens its hollows, and lets the paint go first where it
 * stands proud, so an edge wears in chips and not in a stripe.
 *
 * Worked out from noise when the page loads and never downloaded, and the same every time. Nothing here draws.
 */
import { reliefOf, type Relief } from 'artshape-render/game/surface';
import { hash } from './noise';

/** The reliefs by the number a surface asks for each by, counted from one. */
export const SCRATCHED = 1,
  CAST = 2,
  ROCK = 3,
  TRODDEN = 4,
  CRUST = 5,
  ICED = 6,
  PLATES = 7;
const SIDE = 512;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => x * x * (3 - 2 * x);
const step = (from: number, to: number, x: number) => ease(clamp((x - from) / (to - from)));

/** Smooth noise over a tile `cells` cells across that meets itself at its edges, its corners worked out once. */
function wrapped(cells: number, salt: number): (u: number, v: number) => number {
  const at = new Float32Array(cells * cells);
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) at[j * cells + i] = hash(i, j, salt);
  const round = (i: number) => ((i % cells) + cells) % cells;
  return (u, v) => {
    const x = u * cells,
      y = v * cells,
      i = Math.floor(x),
      j = Math.floor(y);
    const a = ease(x - i),
      b = ease(y - j),
      i0 = round(i),
      i1 = round(i + 1),
      j0 = round(j) * cells,
      j1 = round(j + 1) * cells;
    const low = at[j0 + i0] + (at[j0 + i1] - at[j0 + i0]) * a,
      high = at[j1 + i0] + (at[j1 + i1] - at[j1 + i0]) * a;
    return low + (high - low) * b;
  };
}

/**
 * Noise on noise, each twice as fine and half as strong as the last, for every place on the tile at once: most of what
 * is here is read where it lies, and a row at a time is several times quicker than a place at a time.
 */
function layered(cells: number, layers: number, salt: number): Float32Array {
  const out = new Float32Array(SIDE * SIDE),
    whole = 2 - 2 ** (1 - layers);
  const i0 = new Uint16Array(SIDE),
    i1 = new Uint16Array(SIDE),
    a = new Float32Array(SIDE);
  for (let k = 0; k < layers; k++) {
    const n = cells << k,
      weight = 0.5 ** k / whole;
    const at = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) at[j * n + i] = hash(i, j, salt + k);
    for (let x = 0; x < SIDE; x++) {
      const along = (x / SIDE) * n,
        i = Math.floor(along);
      i0[x] = i;
      i1[x] = (i + 1) % n;
      a[x] = ease(along - i);
    }
    for (let y = 0, o = 0; y < SIDE; y++) {
      const down = (y / SIDE) * n,
        j = Math.floor(down),
        b = ease(down - j),
        j0 = j * n,
        j1 = ((j + 1) % n) * n;
      for (let x = 0; x < SIDE; x++, o++) {
        const low = at[j0 + i0[x]] + (at[j0 + i1[x]] - at[j0 + i0[x]]) * a[x],
          high = at[j1 + i0[x]] + (at[j1 + i1[x]] - at[j1 + i0[x]]) * a[x];
        out[o] += (low + (high - low) * b) * weight;
      }
    }
  }
  return out;
}

/**
 * Small round things strewn over the tile, one to a cell at most, and only by those whose own number is over `keep`:
 * each is laid where it is, and nothing is asked of the places between, of which there are far more. `shape` is how
 * high one stands so far out from its middle, told in cells, and is nothing by `reach`; where two meet the higher shows.
 */
function strewn(
  onto: Float32Array,
  [cells, keep, reach, salt]: readonly [cells: number, keep: number, reach: number, salt: number],
  shape: (out: number, own: number) => number,
) {
  const texel = SIDE / cells,
    far = Math.ceil(reach * texel);
  for (let j = 0; j < cells; j++)
    for (let i = 0; i < cells; i++) {
      const own = hash(i, j, salt + 2);
      if (own <= keep) continue;
      const cx = (i + hash(i, j, salt)) * texel,
        cy = (j + hash(i, j, salt + 1)) * texel;
      for (let y = Math.floor(cy) - far; y <= cy + far; y++)
        for (let x = Math.floor(cx) - far; x <= cx + far; x++) {
          const out = Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy)) / texel;
          if (out >= reach) continue;
          const o = (y & (SIDE - 1)) * SIDE + (x & (SIDE - 1));
          onto[o] = Math.max(onto[o], shape(out, own));
        }
    }
}

/** A cell and the eight round it, the nearest first. */
const ROUND_I = [0, 1, -1, 0, 0, 1, -1, 1, -1],
  ROUND_J = [0, 0, 0, 1, -1, 1, 1, -1, -1];
/**
 * How far the nearest of a scatter of points is, one to a cell, in cells; how far the next nearest is, so that where the
 * two are alike is the line between two stones; and a number for the nearest, its own.
 */
function parted(cells: number, salt: number): (u: number, v: number) => readonly [number, number, number] {
  // where each cell's point is in it, and its number, worked out once
  const px = new Float32Array(cells * cells),
    py = new Float32Array(cells * cells),
    own = new Float32Array(cells * cells);
  for (let j = 0; j < cells; j++)
    for (let i = 0; i < cells; i++) {
      px[j * cells + i] = hash(i, j, salt);
      py[j * cells + i] = hash(i, j, salt + 1);
      own[j * cells + i] = hash(i, j, salt + 2);
    }
  const out: [number, number, number] = [0, 0, 0];
  return (u, v) => {
    const x = u * cells,
      y = v * cells,
      i = Math.floor(x),
      j = Math.floor(y);
    // its own cell first, and then the eight round it, but for those too far off to hold anything nearer
    let near = 9,
      next = 9,
      which = 0;
    for (let k = 0; k < 9; k++) {
      const p = i + ROUND_I[k],
        q = j + ROUND_J[k];
      const gapX = p > i ? p - x : p < i ? x - i : 0,
        gapY = q > j ? q - y : q < j ? y - j : 0;
      if (gapX * gapX + gapY * gapY > next * next) continue;
      const at = (((q % cells) + cells) % cells) * cells + (((p % cells) + cells) % cells);
      const dx = p + px[at] - x,
        dy = q + py[at] - y,
        d = Math.sqrt(dx * dx + dy * dy);
      if (d < near) {
        next = near;
        near = d;
        which = own[at];
      } else if (d < next) next = d;
    }
    out[0] = near;
    out[1] = next;
    out[2] = which;
    return out;
  };
}

/**
 * A relief from a height at every place on the tile, told as where it is across and down and which it is of them all;
 * `depth` is how tall a height of one is against the tile's width.
 */
function drawn(
  depth: number,
  height: (u: number, v: number, o: number) => number,
  rough?: (u: number, v: number, o: number) => number,
): Relief {
  const h = new Float32Array(SIDE * SIDE),
    r = rough && new Float32Array(SIDE * SIDE);
  for (let y = 0, o = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++, o++) {
      h[o] = clamp(height(x / SIDE, y / SIDE, o));
      if (r) r[o] = clamp(rough(x / SIDE, y / SIDE, o));
    }
  return reliefOf(SIDE, h, depth, r);
}

/** Worked steel: a fine grain and long scores, most of them one way, deeper in patches. */
function scratched(): Relief {
  const fine = layered(256, 1, 171),
    grain = layered(64, 1, 173),
    scores = wrapped(128, 177),
    where = layered(5, 2, 181),
    dull = layered(5, 3, 187);
  return drawn(0.006, (u, v, o) => {
    const deep = step(0.86, 0.98, scores((u + v * 3) % 1, (v + 0.5) % 1)) * step(0.35, 0.7, where[o]);
    const run = fine[o] * 0.35 + grain[o] * 0.15;
    return 0.55 + (run - 0.25) * 0.5 - deep * 0.5 + (dull[o] - 0.5) * 0.4;
  });
}

/** Cast or beaten metal and old paint: shallow dents, and a skin that is nowhere quite flat. */
function cast(): Relief {
  const dents = parted(9, 211),
    skin = layered(10, 5, 223);
  return drawn(0.014, (u, v, o) => 0.35 + Math.min(dents(u, v)[0], 0.7) * 0.35 + (skin[o] - 0.5) * 0.75);
}

/** Rock: ridges and hollows run together, long cracks that come and go, and a grain over all of it. */
function rock(): Relief {
  const bend = layered(3, 3, 11),
    lean = layered(3, 3, 17),
    ridges = [0, 1, 2, 3, 4].map((k) => wrapped(4 << k, 41 + k)),
    blocks = parted(3, 31),
    where = layered(5, 2, 61),
    grain = layered(40, 3, 71);
  return drawn(0.075, (u, v, o) => {
    const du = (bend[o] - 0.5) * 0.22,
      dv = (lean[o] - 0.5) * 0.22;
    let ridge = 0,
      weight = 0;
    for (let k = 0, w = 1; k < ridges.length; k++, w *= 0.52) {
      const n = 1 - Math.abs(ridges[k](u + du, v + dv) * 2 - 1);
      ridge += n * n * w;
      weight += w;
    }
    const [near, next] = blocks(u + du * 0.8, v - dv * 0.8);
    const crack = (1 - step(0, 0.05, next - near)) * step(0.42, 0.66, where[o]);
    return 0.14 + (ridge / weight) * 0.7 - crack * 0.4 + (grain[o] - 0.5) * 0.16;
  });
}

/** Trodden ground: dirt packed into plates and lumps, scuffed, with small stones of no one size pressed into it. */
function trodden(): Relief {
  const dirt = layered(4, 7, 101),
    clods = parted(11, 113),
    bend = layered(7, 3, 119),
    where = layered(5, 2, 109);
  const stone = new Float32Array(SIDE * SIDE);
  for (const size of [
    [9, 0.86, 0.3, 127],
    [19, 0.78, 0.36, 131],
    [41, 0.68, 0.4, 139],
    [83, 0.55, 0.42, 149],
  ] as const)
    strewn(stone, size, (out, own) => {
      const across = out / (size[2] * (0.5 + own * 0.5));
      return across < 1 ? Math.sqrt(1 - across * across) * (0.4 + 7 / size[0]) : 0;
    });
  return drawn(0.032, (u, v, o) => {
    // loose in some places, where it lies in clods, and hard and smooth in others
    const loose = step(0.4, 0.68, where[o]);
    const b = (bend[o] - 0.5) * 0.12;
    const [near, next] = clods(u + b, v - b);
    const clod = step(0, 0.35, next - near);
    return 0.08 + dirt[o] * 0.62 + clod * loose * 0.14 + stone[o] * 0.3 * (0.35 + loose * 0.65);
  });
}

/**
 * Cooled lava: a skin of it that has shrunk and split. The long splits run right across; the short ones only come where
 * it cooled quickest, so that some of it is broken small and some is one great sheet, ropy where it flowed.
 */
function crust(): Relief {
  const bend = layered(3, 4, 311),
    lean = layered(3, 4, 317),
    sheets = parted(3, 331),
    lesser = parted(8, 337),
    where = layered(3, 3, 341),
    skin = layered(7, 6, 347),
    ropes = [wrapped(3, 349), wrapped(6, 350)],
    pock = new Float32Array(SIDE * SIDE);
  strewn(pock, [52, 0.76, 0.34, 353], (out) => 1 - step(0.12, 0.34, out));
  return drawn(0.055, (u, v, o) => {
    const du = (bend[o] - 0.5) * 0.42,
      dv = (lean[o] - 0.5) * 0.42;
    const [a, b, own] = sheets(u + du, v + dv);
    const wide = 0.012 + where[(o % SIDE) * SIDE + ((o / SIDE) | 0)] * 0.075;
    const split = 1 - step(wide * 0.25, wide, b - a);
    const quick = step(0.46, 0.62, where[o]);
    const [c, d, bit] = lesser(u - dv * 0.7, v + du * 0.7);
    const crack = (1 - step(0.01, 0.1, d - c)) * quick;
    const rope =
      Math.sin((((ropes[0](u + du, v + dv) + ropes[1](u + du, v + dv) * 0.5) / 1.5) * 14 + u * 2) * Math.PI) *
      (1 - quick) *
      0.05;
    return (
      0.56 +
      (own - 0.5) * 0.16 +
      (bit - 0.5) * quick * 0.14 +
      (skin[o] - 0.5) * 0.62 +
      rope -
      split * 0.34 -
      crack * 0.2 -
      pock[o] * 0.08
    );
  });
}

/** Ice: smooth and never quite level, with long cracks through it that are white and rough where the rest is glass. */
function iced(): Relief {
  const swell = layered(3, 3, 401),
    bend = layered(5, 3, 409),
    lean = layered(5, 3, 419),
    floes = parted(3, 421),
    lesser = parted(8, 431),
    where = layered(4, 2, 433),
    frost = layered(24, 4, 443);
  const crack = (u: number, v: number, o: number) => {
    const du = (bend[o] - 0.5) * 0.2,
      dv = (lean[o] - 0.5) * 0.2;
    const [a, b] = floes(u + du, v + dv);
    const long = 1 - step(0.004, 0.032, b - a);
    const [c, d] = lesser(u - dv, v + du);
    return Math.max(long, (1 - step(0, 0.035, d - c)) * step(0.5, 0.66, where[o]) * 0.7);
  };
  return drawn(
    0.012,
    (u, v, o) => 0.3 + swell[o] * 0.55 - crack(u, v, o) * 0.28 + (frost[o] - 0.5) * 0.08,
    (u, v, o) => 0.12 + crack(u, v, o) * 0.7 + step(0.5, 0.75, frost[o]) * 0.35,
  );
}

/** Panels, two each way to the tile, their seams a quarter and three quarters of the way over it: some plain, some ribbed, all scuffed. */
function plates(): Relief {
  const scuff = layered(6, 4, 503),
    fine = layered(128, 1, 509);
  return drawn(0.02, (u, v, o) => {
    // where in its own panel a place is, and which panel that is
    const [x, y] = [(u + 0.25) * 2, (v + 0.25) * 2];
    const [i, j] = [Math.floor(x) & 1, Math.floor(y) & 1];
    const [a, b] = [x - Math.floor(x), y - Math.floor(y)];
    const [ea, eb] = [Math.min(a, 1 - a), Math.min(b, 1 - b)],
      edge = Math.min(ea, eb);
    const seam = 1 - step(0.008, 0.024, edge);
    const bolt = 1 - step(0.016, 0.026, Math.hypot(ea - 0.065, eb - 0.065));
    // inside a margin, bars across one way or the other on two of the four
    const inside = step(0.13, 0.145, edge);
    const bar = Math.abs((((i ? a : b) * 14) % 1) - 0.5) * 2;
    const ribbed = i !== j ? step(0.4, 0.62, bar) * inside * 0.22 : 0;
    const sunk = i === j ? (step(0.1, 0.115, edge) - step(0.125, 0.14, edge)) * 0.14 : 0;
    const worn = (scuff[o] - 0.5) * 0.3 + (fine[o] - 0.5) * 0.05;
    return 0.5 + hash(i, j, 521) * 0.1 + worn + ribbed + bolt * 0.16 - sunk - seam * 0.4;
  });
}

/** Every relief, in the order they are numbered. */
export const makeReliefs = (): Relief[] => [scratched(), cast(), rock(), trodden(), crust(), iced(), plates()];
