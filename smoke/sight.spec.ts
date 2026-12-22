/**
 * What is out of sight is not drawn, and the picture is the same for it: see `src/sight.ts` for the loose things and
 * `src/spans.ts` for the rock and what stands on it. Each view is drawn whole and culled by `compareSight`, and not
 * a byte of the two may differ. And what is culled, and when all of it is drawn, are told by the draws, counted as
 * the renderer makes them.
 */
import { expect, test, type Page } from '@playwright/test';
import { buildCave } from '../src/cave';
import { RUN } from '../src/caves';
import { buildTerrain } from '../src/terrain';
import type { SightCompared } from '../src/debug';
import { ready, start, watch } from './pushminer';

interface Compared extends SightCompared {
  view: string;
}

/** Each view drawn both ways: what differed, and what was drawn. */
const differing = (views: readonly Compared[]) => views.filter((v) => v.different > 0);

test('draws the same picture from any view in any cave, with fewer things', async ({ page }) => {
  test.setTimeout(180_000);
  const problems = watch(page);
  await start(page, { seed: 1, paused: true });
  let fewer = 0,
    all = 0;
  for (const [c, cave] of RUN.entries()) {
    const views = await page.evaluate(
      async ({ id, seed }) => {
        const api = window.pushminer!;
        api.seed(seed);
        api.goto(id);
        api.step(30);
        let s = seed * 7919;
        const rnd = (lo: number, hi: number) => {
          s = (s * 1664525 + 1013904223) >>> 0;
          return lo + (s / 4294967296) * (hi - lo);
        };
        const { heaps } = api.content();
        const out: Compared[] = [];
        for (let i = 0; i < 60; i++) {
          const heap = heaps[Math.floor(rnd(0, heaps.length))];
          const x = heap.x + rnd(-30, 30),
            y = heap.y + rnd(-30, 30);
          api.teleport(x, y, rnd(-Math.PI, Math.PI));
          const view = { azimuth: rnd(-Math.PI, Math.PI), polar: rnd(0.1, 1.25), radius: rnd(28, 170) };
          api.look(x + rnd(-20, 20), y + rnd(-20, 20), view);
          out.push({ view: `${id} view ${i}`, ...(await api.compareSight()) });
        }
        return out;
      },
      { id: cave.id, seed: c + 1 },
    );
    expect(differing(views), cave.id).toEqual([]);
    fewer += views.filter((v) => v.seen < v.whole).length;
    all += views.length;
  }
  expect(fewer, `views of ${all} that drew fewer`).toBeGreaterThan(all / 2);
  expect(problems).toEqual([]);
});

test('keeps the shadows a heap off the screen casts onto it, under the headlight', async ({ page }) => {
  test.setTimeout(120_000);
  const problems = watch(page);
  await start(page, { seed: 1, paused: true, save: { cave: 'south-gallery' } });
  const views = await page.evaluate(async () => {
    const api = window.pushminer!;
    api.step(30);
    const out: Compared[] = [];
    for (const [h, heap] of api.content().heaps.entries())
      for (let k = 0; k < 8; k++) {
        const heading = (k * Math.PI) / 4,
          c = Math.cos(heading),
          s = Math.sin(heading);
        api.teleport(heap.x - c * 14, heap.y - s * 14, heading);
        for (const past of [16, 22, 28]) {
          api.look(heap.x + c * past, heap.y + s * past, { azimuth: heading, polar: 0.15, radius: 28 });
          out.push({ view: `heap ${h}, heading ${k * 45}, ${past} past`, ...(await api.compareSight()) });
        }
      }
    return out;
  });
  expect(differing(views)).toEqual([]);
  expect(views.filter((v) => v.seen < v.whole).length).toBeGreaterThan(views.length / 2);
  expect(problems).toEqual([]);
});

test('draws the same picture on a phone, of walls broken, chambers opened and barrels gone off', async ({ page }) => {
  test.setTimeout(120_000);
  const problems = watch(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page, { seed: 1, paused: true });
  // what of the kinds the heaps do not have was lying about somewhere, or the comparison is of coins alone
  const met = new Set<string>();
  let fewer = 0,
    all = 0;
  for (const [c, cave] of RUN.entries()) {
    const { views, kinds } = await page.evaluate(
      async ({ id, seed }) => {
        const api = window.pushminer!;
        api.seed(seed);
        api.goto(id);
        api.step(30);
        const { walls, chambers, geodes } = api.content();
        walls.forEach((_, w) => api.hitWall(w, 1000));
        chambers.forEach((_, k) => api.reveal(k));
        // a barrel put by every other geode and lit, so that some are gems by now and some still whole
        const barrels = api.bodies('barrel');
        geodes
          .filter((_, k) => k % 2)
          .slice(0, barrels.length)
          .forEach((g, k) => {
            api.place(barrels[k].slot, g.x + 3, g.y);
            api.lightBarrel(barrels[k].slot, 0.2);
          });
        // looked at with the bricks and gems still flying, and again with them come down
        const spots = [...walls.map((w) => w.tiles[0]), ...chambers, ...geodes];
        const out: Compared[] = [];
        const kinds = new Set<string>();
        for (const frames of [20, 200]) {
          api.step(frames);
          for (const b of api.bodies()) kinds.add(b.kind);
          for (const [i, spot] of spots.entries())
            for (const [polar, radius] of [
              [0.15, 30],
              [0.62, 78],
              [1.2, 45],
            ]) {
              api.look(spot.x + 6, spot.y - 4, { azimuth: i * 1.3, polar, radius });
              out.push({ view: `${id} spot ${i}, ${frames} on, ${radius} away`, ...(await api.compareSight()) });
            }
        }
        return { views: out, kinds: [...kinds] };
      },
      { id: cave.id, seed: c + 1 },
    );
    expect(differing(views), cave.id).toEqual([]);
    fewer += views.filter((v) => v.seen < v.whole).length;
    all += views.length;
    for (const k of kinds) met.add(k);
  }
  expect([...met]).toEqual(expect.arrayContaining(['brick', 'geode', 'ruby', 'gold bar']));
  expect(fewer, `views of ${all} that drew fewer`).toBeGreaterThan(all / 2);
  expect(problems).toEqual([]);
});

/**
 * A draw the renderer made: how many indices and instances, and whether it was of a part of a group in spans, which
 * it asks for by saying where to start, and of which of the two kinds. A group drawn whole says only how much.
 */
interface Draw {
  indices: number;
  instances: number;
  part: 'triangles' | 'placements' | null;
  /** Made before the test API was on the page, which is while the machine is measured. */
  booting: boolean;
}

/** Every draw made, from before the page's own scripts run. */
async function counting(page: Page) {
  await page.addInitScript(() => {
    const drawn: Draw[] = [];
    (window as unknown as { drawn: Draw[] }).drawn = drawn;
    const proto = GPURenderPassEncoder.prototype as unknown as {
      drawIndexed: (this: GPURenderPassEncoder, ...args: number[]) => void;
    };
    const draw = proto.drawIndexed;
    proto.drawIndexed = function (...args) {
      const [indices, instances = 1] = args;
      drawn.push({
        indices,
        instances,
        part: args.length > 3 ? 'placements' : args.length > 2 ? 'triangles' : null,
        // the test API is put on the page only once the machine has been measured
        booting: !window.pushminer,
      });
      draw.apply(this, args);
    };
  });
}

const drawsSoFar = (page: Page) => page.evaluate(() => (window as unknown as { drawn: Draw[] }).drawn.length);
const drawsSince = (page: Page, from: number) =>
  page.evaluate((since) => (window as unknown as { drawn: Draw[] }).drawn.slice(since), from);

/** How many of the draws were of every coin in the cave at once. */
const ofEveryCoin = async (page: Page, draws: readonly Draw[]) => {
  const coins = await page.evaluate(() => window.pushminer!.state().kinds.coin);
  return draws.filter((d) => d.instances === coins).length;
};

/** One frame stepped, and what was drawn for it. */
const frameDrawn = async (page: Page) => {
  const from = await drawsSoFar(page);
  await page.evaluate(() => window.pushminer!.step(1));
  return drawsSince(page, from);
};

/** The indices of the rock and floor drawn: those of the parts that are runs of triangles. */
const rockIndices = (draws: readonly Draw[]) =>
  draws.filter((d) => d.part === 'triangles').reduce((n, d) => n + d.indices, 0);

test('draws only the squares of the rock in view, and does again after comparing', async ({ page }) => {
  const problems = watch(page);
  const spec = RUN.find((c) => c.id === 'deep')!;
  const rock = buildTerrain(
    buildCave(spec),
    spec.secrets.map(() => false),
  ).groups.reduce((n, g) => n + g.mesh.indices.length, 0);
  await counting(page);
  await start(page, { coins: 3, paused: true, save: { cave: spec.id } });
  const before = await frameDrawn(page);
  // the headlight's map, the occlusion's depth and the scene, all three together less than the whole rock once
  expect(rockIndices(before)).toBeGreaterThan(0);
  expect(rockIndices(before)).toBeLessThan(rock);
  expect(before.some((d) => d.part === 'placements')).toBe(true);
  await page.evaluate(() => window.pushminer!.compareSight());
  const after = await frameDrawn(page);
  expect(rockIndices(after)).toBeGreaterThan(0);
  expect(rockIndices(after)).toBeLessThan(rock);
  expect(problems).toEqual([]);
});

test('draws everything in daylight, where the sun’s map wants what is off the screen', async ({ page }) => {
  const problems = watch(page);
  await counting(page);
  const framed = async (query: string) => {
    await page.goto(`/?coins=3&paused=1${query}`);
    await ready(page);
    return ofEveryCoin(page, await frameDrawn(page));
  };
  expect(await framed(''), 'in the dark, no draw has all the coins: the cave is bigger than the view').toBe(0);
  // the sun's map, the headlight's, the occlusion's depth and the scene
  expect(await framed('&day')).toBeGreaterThanOrEqual(4);
  expect(problems).toEqual([]);
});

test('draws everything while it measures the machine, so the coins are chosen for a heap', async ({ page }) => {
  const problems = watch(page);
  await counting(page);
  await start(page, { coins: null, paused: true });
  const measured = (await drawsSince(page, 0)).filter((d) => d.booting);
  // the headlight's map, the occlusion's depth and the scene, in each of the frames a rung is timed by
  expect(await ofEveryCoin(page, measured)).toBeGreaterThanOrEqual(3 * 24);
  // and no part of anything: the rock and what stands on it are drawn whole too
  expect(measured.filter((d) => d.part !== null)).toEqual([]);
  // and in spans again for the frames that follow
  expect(rockIndices(await frameDrawn(page))).toBeGreaterThan(0);
  expect(problems).toEqual([]);
});
