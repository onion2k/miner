/**
 * What the game looks like, held to pictures taken before. Every other check
 * is on what the game does; nothing until now noticed a palette gone muddy, a
 * light lost, rock drawn over floor, or the HUD sliding off the corner.
 *
 * Each scene is set through the test API with chance seeded from before the
 * game is built, the game paused, the
 * camera parked by hand, and a fixed number of frames stepped, so the same
 * machine draws the same pixels every run. The pictures are in
 * `smoke/screens/`. They are this machine's GPU: another one will draw them a
 * little differently, so the tolerance is loose and the pictures are not worth
 * arguing with from elsewhere.
 *
 *   npm run look               the scenes against the pictures
 *   npm run look:update        the pictures written again, after a change meant to alter them
 *
 * A failure leaves the picture, what was drawn and the difference in
 * `test-results/`. Look at all three before deciding which is right.
 */
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { TILE, buildCave, rockish } from '../src/cave';
import { RUN } from '../src/caves';
import { pileReach } from '../src/pile';
import type { Row } from '../src/ledger';
import { ledgerSays, start, swapped, watch, type SaveSetup } from './pushminer';

/** How far the pictures may differ before it is a change and not the GPU: a fiftieth of the pixels, each well off. */
const TOLERANCE = { maxDiffPixelRatio: 0.002, threshold: 0.02 };
/**
 * The same, for the pictures of the canvas alone: the map sits over its corner, and has pictures of its own, so
 * it is put away and these stay what they were, a check that the map changed nothing of the cave's drawing.
 */
const CANVAS_ONLY = { ...TOLERANCE, stylePath: fileURLToPath(new URL('./canvas-only.css', import.meta.url)) };

/**
 * The corner that counts the milliseconds a frame takes is different every
 * run, and says nothing about how the game looks. It is put away before the
 * picture is taken, and stays away, since nothing steps the game after.
 */
async function hideStats(page: Page) {
  await page.locator('#stats').evaluate((el: HTMLElement) => (el.hidden = true));
}

/** Where the camera stands for a cave: looking at a point, from round and above. */
interface View {
  x: number;
  y: number;
  azimuth?: number;
  polar?: number;
  radius?: number;
}

/** A save standing in the cave `id`. */
function inCave(id: string, more: SaveSetup = {}): SaveSetup {
  return { cave: id, ...more };
}

/**
 * The game set to a scene and stopped: paused and seeded before anything
 * moves, the dozer put where the picture wants it, `frames` stepped so the
 * heaps settle and the lights come up, and the camera parked last.
 */
async function scene(page: Page, view: View, frames = 120, at?: [number, number, number]) {
  await page.evaluate(
    ({ view, frames, at }) => {
      const api = window.pushminer!;
      api.pause();
      if (at) api.teleport(at[0], at[1], at[2]);
      api.step(frames);
      api.look(view.x, view.y, {
        azimuth: view.azimuth ?? 0.9,
        polar: view.polar ?? 0.95,
        radius: view.radius ?? 70,
      });
      api.step(1);
    },
    { view, frames, at },
  );
}

/** The last step down the page can take (`src/quality.ts`): no shafts, no contact shading, no relief, the plainest coins. */
const PLAINEST = 6;

/**
 * The game started for a scene: seeded, paused, and the dozer put on the cave's floor by its hole. A machine
 * comes into a cave in the dark of its way in, and the page is black by how dark it is where the machine
 * stands, so a scene that did not move it would be a picture of the fade and not of the cave. `drawn` is the rung of
 * the coins, or everything given up; the plainest coins and nothing else, unless said.
 */
async function begin(page: Page, save?: SaveSetup, drawn: number | 'plainest' = 3) {
  await start(page, {
    seed: 11,
    paused: true,
    save,
    ...(drawn === 'plainest' ? { coins: null, quality: PLAINEST } : { coins: drawn }),
  });
  const dark = await page.evaluate(() => {
    const api = window.pushminer!;
    api.pause();
    const hole = api.content().hole;
    api.teleport(hole.x, hole.y - 14, Math.PI / 2);
    api.step(1);
    return api.state().darkness;
  });
  expect(dark, 'the dozer on the floor, in the light').toBe(0);
}

/**
 * The scoop loaded, where the dozer stands: `n` coins from elsewhere laid over its bucket's floor and, if it is to
 * be `raised`, lifted through the input, as the key and the pad's button do, and the bucket let rise. Read back, so
 * a scene that took nothing is not a picture of an empty bucket.
 */
async function loadBucket(page: Page, n: number, view = { radius: 20, ahead: 0 }, raised = true) {
  const held = await page.evaluate(
    ([n, view, raised]) => {
      const api = window.pushminer!;
      const d = api.state().dozer;
      const coins = api
        .bodies('coin')
        .filter((b) => !b.carried)
        .sort((a, b) => Math.hypot(b.x - d.x, b.y - d.y) - Math.hypot(a.x - d.x, a.y - d.y))
        .slice(0, n);
      const c = Math.cos(d.yaw),
        s = Math.sin(d.yaw);
      coins.forEach((coin, k) => {
        const along = 5.3 + Math.floor(k / 6) * 0.9,
          across = ((k % 6) - 2.5) * 0.9;
        api.place(coin.slot, d.x + c * along - s * across, d.y + s * along + c * across, 0.6);
      });
      api.step(2);
      if (raised) api.scoop();
      api.step(60);
      // aimed a little ahead of the machine, where the bucket is, which a narrow screen would otherwise cut off
      api.look(d.x + c * view.ahead, d.y + s * view.ahead, { azimuth: 0.7, polar: 1.0, radius: view.radius });
      api.step(1);
      return api.state().scoop;
    },
    [n, view, raised] as const,
  );
  expect(held.held, raised ? 'the coins are up in the bucket' : 'nothing is lifted').toBe(raised ? n : 0);
  expect(held.lift, raised ? 'and the bucket is up' : 'and the bucket is on the ground').toBe(raised ? 1 : 0);
}

/**
 * What the workshop's rows say, top to bottom: each thing's name and what is in its price's place. Read as
 * words, beside the picture, because a price is a few pixels: 250 turned to 600 and the picture's tolerance
 * did not notice, so the picture alone held the workshop to a figure it no longer showed.
 */
async function workshopSays(page: Page): Promise<[string, string][]> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('#shop .rows button')).map((b): [string, string] => [
      // the name is the row's first words, before the smaller line under it
      (b.querySelector('span')?.childNodes[0].textContent ?? '').trim(),
      (b.querySelector('.cost')?.textContent ?? '').trim(),
    ]),
  );
}

/**
 * What the workshop sells a machine with one drone and a horn and nothing else, and for how much, written out
 * here and not read from the game: a price changed in the game changes this by hand, and the pictures with it.
 * The belts are the cave's, and go between the magnet and the drone. The pair that fit the blade or the scoop come under the scoop's row.
 */
const SOLD = (belts: [string, string][]): [string, string][] => [
  ['Engine Mk 2', '100'],
  ['Wider blade', '160'],
  ['Scoop', '1200'],
  // what is fitted, a pair: the blade, with no scoop to change it for
  ['Blade', 'fitted'],
  ['Scoop', 'locked'],
  ['Magnet Mk 2', '200'],
  ...belts,
  ['Robo-dozer 2', '2400'],
  ['Works Yellow', 'worn'],
  ['Fire Engine', '300'],
  ['Deep Sea', '300'],
  ['Mint Choc', '400'],
  ['Bubblegum', '400'],
  ['Midnight', '600'],
  ['Chrome', '1600'],
  ['Tracks', 'worn'],
  ['Spiderdozer', '1600'],
  ['Air horn', '✓'],
  ['Pennant', '240'],
];
const SOUTH_BELTS: [string, string][] = [['Conveyor to the South Gallery', '500']];
const EAST_BELTS: [string, string][] = [
  ['Conveyor, top of the ring', '800'],
  ['Conveyor, bottom of the ring', '900'],
];

/**
 * The ledger the pictures are of: two caves left and the third being played, from a save written by hand. The
 * figures are the mock's own, made up for a run three caves in, and nothing in them is timed.
 */
const LEFT_TWO: Row[] = [
  {
    cave: 'hollow',
    held: 2620,
    taken: 2580,
    toll: 1000,
    drained: 0,
    left: 40,
    finds: { chamber: 'none', sideRoom: 'none', wall: 'none', geodes: { cracked: 1, of: 1 } },
    marks: { clean: true, everyHeap: false, everyFind: true },
  },
  {
    cave: 'south-gallery',
    held: 5755,
    taken: 4310,
    toll: 1200,
    drained: 120,
    left: 1325,
    finds: { chamber: 'found', sideRoom: 'left', wall: 'left', geodes: { cracked: 1, of: 2 } },
    marks: { clean: false, everyHeap: true, everyFind: false },
  },
];

/**
 * What the ledger says of that, and for how much, written out here and not read from the game: a figure changed in
 * the game changes this by hand, and the pictures with it. Read as words, beside the picture, since a figure in
 * one is a few pixels and its tolerance would not notice one digit turned.
 */
const LEDGER_SAYS = {
  rows: [
    {
      name: 'The Hollow',
      said: '2,580 of 2,620 · 0 drained · 40 left behind',
      marks: ['◆ clean', '◇ every heap', '◆ every find'],
      now: false,
    },
    {
      name: 'South Gallery',
      said: '4,310 of 5,755 · 120 drained · 1,325 left behind',
      marks: ['◇ clean', '◆ every heap', '◇ every find'],
      now: false,
    },
    { name: 'East Gallery', said: '2,600 of 10,280 so far · 60 drained', marks: [], now: true },
  ],
  total: 'The mine: brought out 9,490 of 84,925',
};

/** The middle of the cave's heaps, so each picture is aimed at where its coins are and not at a hard-coded point. */
async function heart(page: Page): Promise<[number, number]> {
  return page.evaluate(() => {
    const heaps = window.pushminer!.content().heaps;
    const x = heaps.reduce((n, h) => n + h.x, 0) / heaps.length;
    const y = heaps.reduce((n, h) => n + h.y, 0) / heaps.length;
    return [x, y] as [number, number];
  });
}

/**
 * Open floor west and north of a cave's hole, where a picture of the machine alone is taken. The middle of the
 * heaps will not do: with a pile either side of the hole, it is the hole.
 */
async function yard(page: Page): Promise<[number, number]> {
  const hole = await page.evaluate(() => window.pushminer!.content().hole);
  return [hole.x - 16, hole.y + 12];
}

/**
 * Where the rock comes nearest a cave's furthest heap, or the one asked for, and the way there from it: found on the cave
 * as built, so that a picture of the foot of a wall is aimed at the wall however big the pile before it.
 */
function footOfRock(id: string, which?: number) {
  const spec = RUN.find((c) => c.id === id)!;
  const cave = buildCave(spec);
  const { cols, rows, originX, originY } = cave.grid;
  const hole = spec.holes[0];
  const furthest = spec.heaps.reduce((f, p) =>
    Math.hypot(p.x - hole.x, p.y - hole.y) > Math.hypot(f.x - hole.x, f.y - hole.y) ? p : f,
  );
  const heap = which === undefined ? furthest : spec.heaps[which];
  const rock = (x: number, y: number) => {
    const tx = Math.floor((x - originX) / TILE),
      ty = Math.floor((y - originY) / TILE);
    return tx < 0 || ty < 0 || tx >= cols || ty >= rows || rockish(cave.cells[ty * cols + tx], []);
  };
  let best = { x: 0, y: 0, yaw: 0, far: Infinity };
  for (let k = 0; k < 16; k++) {
    const yaw = (k * Math.PI) / 8;
    let far = pileReach(heap.coins);
    while (!rock(heap.x + Math.cos(yaw) * far, heap.y + Math.sin(yaw) * far)) far += 0.5;
    if (far < best.far) best = { x: heap.x + Math.cos(yaw) * far, y: heap.y + Math.sin(yaw) * far, yaw, far };
  }
  return best;
}

/** A new game as it opens: at the dark outer end of the way in, the runway lit down it into the Hollow. */
async function freshStart(page: Page, radius: number) {
  await start(page, { seed: 11, paused: true });
  const dark = await page.evaluate((radius) => {
    const api = window.pushminer!;
    api.pause();
    api.step(30);
    const { x, y, yaw } = api.state().dozer;
    api.look(x + Math.cos(yaw) * 18, y + Math.sin(yaw) * 18, { azimuth: yaw + Math.PI, polar: 0.62, radius });
    api.step(1);
    return api.state().darkness;
  }, radius);
  expect(dark, 'dark, but no darker than the arrival').toBeGreaterThan(0.3);
  await hideStats(page);
}

/**
 * The machine half way down the last three tiles of the way out, half in the dark with "Keep going" in full over it:
 * six units short of the leaving line, which is six short of the point `beyond`. Read back, so a scene that missed
 * the ramp is not a picture of something else.
 */
async function midRamp(page: Page, radius: number) {
  await start(page, { seed: 11, paused: true, save: inCave('south-gallery', { open: true }) });
  const shown = await page.evaluate((radius) => {
    const api = window.pushminer!;
    api.pause();
    const { beyond, out } = api.content().exit!;
    const x = beyond.x - out[0] * 12,
      y = beyond.y - out[1] * 12;
    api.teleport(x, y, Math.atan2(out[1], out[0]));
    api.step(30);
    api.look(x, y, { azimuth: -Math.PI / 2, polar: 0.62, radius });
    api.step(1);
    const s = api.state();
    return {
      dark: s.darkness,
      words: s.keepGoing,
      leaving: s.leaving,
      dom: +getComputedStyle(document.getElementById('keepGoing')!).opacity,
    };
  }, radius);
  expect(shown.leaving, 'not yet over the line').toBe(false);
  expect(shown.dark, 'half dark').toBeGreaterThan(0.4);
  expect(shown.dark).toBeLessThan(0.6);
  expect(shown.words, 'the words up').toBeGreaterThan(0.9);
  expect(shown.dom, 'and showing on the page').toBeCloseTo(shown.words, 2);
  await hideStats(page);
}

/** The cave as drawn, without the words over it. */
const cave = (page: Page) => page.locator('#view');

test.describe('what it looks like', () => {
  test('the hollow, from the start', async ({ page }) => {
    const problems = watch(page);
    await begin(page);
    await scene(page, { x: 0, y: 0, radius: 78 }, 180, [0, -14, Math.PI / 2]);
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('hollow.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  for (const [name, id] of [
    ['south gallery, the jungle', 'south-gallery'],
    ['north vault, the ice', 'north-vault'],
    ['east gallery, the lava', 'east-gallery'],
    ['west gallery, the future', 'west-gallery'],
  ] as const) {
    test(`the ${name}`, async ({ page }) => {
      const problems = watch(page);
      await begin(page, inCave(id));
      const [x, y] = await heart(page);
      await scene(page, { x, y, radius: 90 }, 180, [x, y - 14, Math.PI / 2]);
      await hideStats(page);
      await expect(cave(page)).toHaveScreenshot(`${id}.png`, CANVAS_ONLY);
      expect(problems).toEqual([]);
    });
  }

  // the Warrens: a cavern of noise and the hole in it, and then a winding tunnel and the next cavern from as high as the camera goes
  test('the warrens, a cavern and its hole', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('warrens'));
    const [hole] = await page.evaluate(() => window.pushminer!.content().holes);
    await scene(page, { x: hole.x, y: hole.y, radius: 80 }, 180, [hole.x, hole.y - 14, Math.PI / 2]);
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('warrens.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  test('the warrens, a tunnel and a cavern from as high as the camera goes', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('warrens'));
    await scene(page, { x: 0, y: 0, radius: 170, polar: 0.5 }, 120);
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('warrens-tunnels.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  // the Deep: its great hall with the first hole by the way in, and then the whole of the hall from as high as the camera goes,
  // where the shadows must not run out inside the picture
  test('the deep, its hall and the hole by the way in', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('deep'));
    const [hole] = await page.evaluate(() => window.pushminer!.content().holes);
    await scene(page, { x: hole.x + 20, y: hole.y, radius: 90 }, 180, [hole.x, hole.y - 14, Math.PI / 2]);
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('deep.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  test('the deep, its hall from as high as the camera goes', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('deep'));
    await scene(page, { x: 0, y: 0, radius: 170, polar: 0.5 }, 120);
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('deep-hall.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  // the West Gallery's way out, opened, with its burst: the way on to the Deep
  test('the west gallery, its way out opening', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('west-gallery'));
    await page.evaluate(() => {
      const api = window.pushminer!;
      api.pause();
      const { mouth, out } = api.content().exit!;
      api.teleport(mouth.x - out[0] * 40, mouth.y - out[1] * 40, Math.atan2(out[1], out[0]));
      api.step(60);
      api.openExit();
      api.step(14);
      api.look(mouth.x - out[0] * 20, mouth.y - out[1] * 20, { azimuth: -Math.PI / 2, polar: 0.62, radius: 78 });
      api.step(1);
    });
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('west-exit.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  // several holes and belts in a cave: the North Vault's second hole among its heaps, and the East Gallery's two belts
  // running, each with the bar across where it ends
  // the map where it is busiest: the Warrens by its second hole, drones at work, the camera off its home heading
  test('the map in the warrens, by the second hole, with drones at work', async ({ page }) => {
    const problems = watch(page);
    // the toll owed, so the drones' first coins do not open the way out and turn the map gold
    await begin(page, inCave('warrens', { bank: 500, drones: 3, toll: 0 }));
    const hole = (await page.evaluate(() => window.pushminer!.content().holes))[1];
    await scene(page, { x: hole.x, y: hole.y, radius: 70 }, 1200, [hole.x, hole.y - 14, Math.PI / 2]);
    await expect(page.locator('#minimap')).toBeVisible();
    await hideStats(page);
    await expect(page).toHaveScreenshot('warrens-map.png', TOLERANCE);
    expect(problems).toEqual([]);
  });

  test('the north vault, both its holes', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('north-vault'));
    const [a, b] = await page.evaluate(() => window.pushminer!.content().holes);
    expect(Math.hypot(a.x - b.x, a.y - b.y), 'two holes, apart').toBeGreaterThan(40);
    await scene(page, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, radius: 120 }, 180, [b.x - 12, b.y - 14, Math.PI / 2]);
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('north-holes.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  test('the east gallery, both its belts running', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('east-gallery', { belts: ['east-belt', 'east-belt-bottom'] }));
    const hole = await page.evaluate(() => window.pushminer!.content().hole);
    expect(await page.evaluate(() => window.pushminer!.state().belts)).toHaveLength(2);
    await scene(page, { x: hole.x + 34, y: hole.y - 4, radius: 105 }, 180, [hole.x - 12, hole.y - 14, Math.PI / 2]);
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('east-belts.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  test('where the east gallery’s belts end, up close', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('east-gallery', { belts: ['east-belt', 'east-belt-bottom'] }));
    const ends = await page.evaluate(() => window.pushminer!.content().belts.map((b) => b.to));
    await scene(
      page,
      { x: (ends[0].x + ends[1].x) / 2, y: (ends[0].y + ends[1].y) / 2, azimuth: 0.9, polar: 1.0, radius: 38 },
      120,
      [ends[0].x + 10, ends[0].y + 14, Math.PI / 2],
    );
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('east-belt-ends.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  // the currents, flowing: rippling water with foam at its banks, a crust of lava over glowing cracks, a frosted slide of ice.
  // Each is seen whole, from the rock it rises out of to what it runs down, from above and a little way off, with the
  // machine standing in it part way down and facing along it, at the same moment of the game's clock every run, which is
  // what the flow is drawn by.
  async function currentScene(page: Page, id: string, radius: number, aimAt: 'whole' | 'drain' = 'whole') {
    await begin(page, inCave(id));
    const { line, drain } = await page.evaluate(() => {
      const api = window.pushminer!.content();
      return { line: api.currents[0].line, drain: api.drains.length ? api.drains[0] : null };
    });
    const part = (share: number) => line[Math.round((line.length - 1) * share)];
    // short of the last bend for a drain, so that the machine is not over the edge it is a picture of
    const by = part(aimAt === 'drain' ? 0.5 : 0.4),
      middle = part(0.5);
    const look =
      aimAt === 'drain' && drain
        ? { x: drain.x, y: drain.y, radius, polar: 0.8, azimuth: Math.atan2(part(1).uy, part(1).ux) + 0.5 }
        : { x: middle.x, y: middle.y, radius, polar: 0.85 };
    await scene(page, look, 120, [by.x, by.y, Math.atan2(by.uy, by.ux)]);
    await hideStats(page);
  }

  test('a current of water, the Hollow’s brook running to the hole', async ({ page }) => {
    const problems = watch(page);
    await currentScene(page, 'hollow', 66);
    await expect(cave(page)).toHaveScreenshot('current-water.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  test('a current of lava, the East Gallery’s, into its drain', async ({ page }) => {
    const problems = watch(page);
    await currentScene(page, 'east-gallery', 70);
    await expect(cave(page)).toHaveScreenshot('current-lava.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  test('a current of ice, the North Vault’s, fast, to the second hole', async ({ page }) => {
    const problems = watch(page);
    await currentScene(page, 'north-vault', 74);
    await expect(cave(page)).toHaveScreenshot('current-ice.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  test('a drain at the end of the South Gallery’s current, cut like a hole and with none of its glow', async ({
    page,
  }) => {
    const problems = watch(page);
    await currentScene(page, 'south-gallery', 34, 'drain');
    await expect(cave(page)).toHaveScreenshot('drain.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  test('a hole up close, its collar cut along the bank of the river that runs into it', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('north-vault'));
    const hole = await page.evaluate(() => window.pushminer!.content().holes[1]);
    await scene(page, { x: hole.x, y: hole.y, radius: 34 }, 120, [hole.x, hole.y - 16, Math.PI / 2]);
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('hole.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  test('a hole and a drain in the one view, and which of them to push things into', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('south-gallery'));
    const { hole, drain } = await page.evaluate(() => {
      const { hole, drains } = window.pushminer!.content();
      return { hole, drain: drains[0] };
    });
    // nearer the hole, which stands lower in the picture and would be behind the words at the foot of it
    const between = { x: hole.x + (drain.x - hole.x) * 0.35, y: hole.y + (drain.y - hole.y) * 0.35 };
    await scene(page, { ...between, polar: 0.7, radius: 105 }, 120, [hole.x, hole.y - 14, Math.PI / 2]);
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('hole-and-drain.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  test('the dozer, up close', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('south-gallery', { flag: true }));
    const [x, y] = await yard(page);
    await scene(page, { x, y, azimuth: 0.7, polar: 1.0, radius: 22 }, 120, [x, y, Math.PI / 2]);
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('dozer.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  test('the Spiderdozer, standing and mid-stride', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('south-gallery', { bank: 2000 }));
    await page.evaluate(() => {
      const api = window.pushminer!;
      api.buy('body:spider');
      api.step(120);
      const d = api.state().dozer;
      api.look(d.x, d.y, { azimuth: 0.7, polar: 1.0, radius: 22 });
      api.step(1);
    });
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('spider.png', CANVAS_ONLY);
    // walking: set down on open floor, driven across it, and the picture taken while a set of legs is in the air
    const [x, y] = await heart(page);
    await page.evaluate(
      ([x, y]) => {
        const api = window.pushminer!;
        api.teleport(x - 16, y + 12, 0);
        api.step(30);
        api.drive(1, 0);
        api.step(75);
        api.release();
        const d = api.state().dozer;
        api.look(d.x, d.y, { azimuth: 2.3, polar: 1.05, radius: 20 });
        api.step(1);
      },
      [x, y],
    );
    await expect(cave(page)).toHaveScreenshot('spider-stride.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  test('the scoop, a loaded bucket up', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('south-gallery', { flag: true, scoop: 2 }));
    const [x, y] = await yard(page);
    await scene(page, { x, y, azimuth: 0.7, polar: 1.0, radius: 22 }, 120, [x, y, Math.PI / 2]);
    await loadBucket(page, 18);
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('scoop.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  test('the scoop, lowered, on the ground in the blade’s place with a load lying in it', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('south-gallery', { flag: true, scoop: 2 }));
    const [x, y] = await yard(page);
    await scene(page, { x, y, azimuth: 0.7, polar: 1.0, radius: 22 }, 120, [x, y, Math.PI / 2]);
    await loadBucket(page, 18, { radius: 20, ahead: 0 }, false);
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('scoop-down.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  test('a drone, up close', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('south-gallery', { drones: 1 }));
    const at = await page.evaluate(() => {
      const api = window.pushminer!;
      api.pause();
      api.step(120);
      const b = api.state().bots[0];
      api.look(b.x, b.y, { azimuth: 0.7, polar: 1.0, radius: 16 });
      api.step(1);
      return b;
    });
    expect(at).toBeDefined();
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('drone.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  // gold, a bar, three of the stones (no cave has all four) and a barrel, near enough to tell what each is made of, and the
  // coins as fine as they come
  test('the treasure, up close', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('north-vault'), 0);
    const [x, y] = await yard(page);
    await page.evaluate(
      ([x, y]) => {
        const api = window.pushminer!;
        api.pause();
        api.teleport(x - 2, y - 13, 1.45);
        api
          .bodies('coin')
          .slice(0, 24)
          .forEach((c, k) =>
            api.place(c.slot, x - 4 + (k % 6) * 1.7, y - 1.5 + Math.floor(k / 6) * 1.6, 0.6 + (k % 3)),
          );
        (['emerald', 'sapphire', 'diamond', 'gold bar'] as const).forEach((gem, k) => {
          const [b] = api.bodies(gem);
          api.place(b.slot, x - 3.5 + k * 3, y - 4.5, 1.2);
        });
        api.place(api.bodies('barrel')[0].slot, x + 8, y + 1, 1.1);
        api.step(90);
        api.look(x + 1, y - 0.5, { azimuth: -1.2, polar: 0.85, radius: 20 });
        api.step(1);
      },
      [x, y],
    );
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('treasure.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  // what a machine that can hardly draw it is shown: every step down taken, which still has to read as the same cave
  test('the east gallery, with everything given up that can be', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('east-gallery', { drones: 1 }), 'plainest');
    const heap = await page.evaluate(() => window.pushminer!.content().heaps[0]);
    await scene(page, { x: heap.x, y: heap.y, azimuth: -Math.PI / 2, polar: 0.62, radius: 78 });
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('plainest.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  // the foot of the rock, up close, in every cave: where the floor meets the wall, and what lies there
  for (const [name, id, heap] of [
    ['hollow', 'hollow'],
    ['jungle', 'south-gallery'],
    ['ice', 'north-vault'],
    ['lava', 'east-gallery'],
    ['future', 'west-gallery'],
    // by the first of its heaps, where the caps stand: the wall by the furthest is bare
    ['fungal', 'warrens', 0],
    ['geode', 'deep'],
  ] as [name: string, id: string, heap?: number][]) {
    test(`the foot of the rock in the ${name}`, async ({ page }) => {
      const problems = watch(page);
      await begin(page, inCave(id));
      const wall = footOfRock(id, heap);
      await page.evaluate(({ x, y, yaw }) => {
        const api = window.pushminer!;
        api.step(60);
        // from inside the cave, looking out at where the floor meets the wall
        api.look(x, y, { azimuth: yaw + Math.PI + 0.5, polar: 1.0, radius: 28 });
        api.step(1);
      }, wall);
      await hideStats(page);
      await expect(cave(page)).toHaveScreenshot(`foot-${name}.png`, CANVAS_ONLY);
      expect(problems).toEqual([]);
    });
  }

  test('a barrel going off, mid-blast', async ({ page }) => {
    const problems = watch(page);
    await begin(page);
    const barrel = await page.evaluate(() => {
      const api = window.pushminer!;
      api.pause();
      api.step(120);
      const b = api.bodies('barrel')[0];
      // the barrels stand clear of the heaps, so a handful of coins is carried over and set round this one,
      // for the blast to throw
      api
        .bodies('coin')
        .slice(0, 60)
        .forEach((c, n) => {
          const a = n * 2.4;
          api.place(c.slot, b.x + Math.cos(a) * (1.5 + (n % 5)), b.y + Math.sin(a) * (1.5 + (n % 5)), 1 + (n % 3));
        });
      api.step(30);
      api.lightBarrel(b.slot, 0.2);
      return b;
    });
    await page.evaluate(
      ([x, y]) => {
        const api = window.pushminer!;
        // the fuse burns out, and the picture is taken while the coins are still in the air: a frame drawn at a time,
        // since the fire and the smoke are moved on only by a frame that is drawn, and the camera parked for each
        for (let k = 0; k < 25; k++) {
          api.look(x, y, { azimuth: 0.6, polar: 1.1, radius: 46 });
          api.step(1);
        }
      },
      [barrel.x, barrel.y],
    );
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('blast.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  // a belt run through a pile takes the middle of it off and leaves the sides standing
  test('a belt’s trench through a pile', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('south-gallery', { belts: ['south-belt'] }));
    const east = await page.evaluate(() => window.pushminer!.content().heaps[1]);
    await scene(page, { x: east.x - 6, y: east.y, azimuth: 0.5, polar: 0.75, radius: 46 }, 240);
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('pile-trench.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  test('a blast from behind a pile, throwing it at the hole', async ({ page }) => {
    const problems = watch(page);
    await begin(page);
    const at = await page.evaluate(() => {
      const api = window.pushminer!;
      api.pause();
      api.step(120);
      const { barrels, heaps, hole } = api.content();
      const off = (b: { x: number; y: number }) => Math.hypot(b.x - barrels[0].x, b.y - barrels[0].y);
      const barrel = api.bodies('barrel').reduce((a, b) => (off(b) < off(a) ? b : a));
      api.lightBarrel(barrel.slot, 0.05);
      return { x: (heaps[0].x + hole.x) / 2, y: (heaps[0].y + hole.y) / 2 };
    });
    await page.evaluate(({ x, y }) => {
      const api = window.pushminer!;
      // the fuse burns out in three frames, and the picture is taken twenty or so after, every one of them drawn
      for (let k = 0; k < 25; k++) {
        api.look(x, y, { azimuth: 0.9, polar: 0.85, radius: 55 });
        api.step(1);
      }
    }, at);
    expect((await page.evaluate(() => window.pushminer!.events())).some((e) => e.startsWith('blast'))).toBe(true);
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('blast-pile.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  test('a side room spilling out of its fallen wall', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('south-gallery'));
    await page.evaluate(() => {
      const api = window.pushminer!;
      api.pause();
      api.step(120);
      // the wall on the side of the hole, brought down without the machine in the way of the picture
      api.hitWall(1, 1000);
      api.step(90);
    });
    expect((await page.evaluate(() => window.pushminer!.events())).some((e) => e.startsWith('wallDown'))).toBe(true);
    const hole = await page.evaluate(() => window.pushminer!.content().hole);
    await scene(page, { x: hole.x - 26, y: hole.y - 2, azimuth: 0.35, polar: 0.7, radius: 44 }, 1);
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('room-spill.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  test('geode stone, in the headlights beside a barrel', async ({ page }) => {
    const problems = watch(page);
    await begin(page);
    const geode = await page.evaluate(() => {
      const api = window.pushminer!;
      api.pause();
      api.step(120);
      const g = api.content().geodes[0];
      // a barrel set down beside it, and the machine backed off, between the piles, so that its lights fall on the pair
      api.place(api.bodies('barrel')[0].slot, g.x + 5, g.y - 3, 1.1);
      api.teleport(g.x - 2, g.y - 12, 1.3);
      api.step(60);
      return g;
    });
    await page.evaluate(
      ([x, y]) => {
        const api = window.pushminer!;
        api.look(x + 2, y, { azimuth: 0.5, polar: 1.0, radius: 30 });
        api.step(1);
      },
      [geode.x, geode.y],
    );
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('geode-stone.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  test('geode stone, cracked open and mid-crack', async ({ page }) => {
    const problems = watch(page);
    await begin(page);
    const geode = await page.evaluate(() => {
      const api = window.pushminer!;
      api.pause();
      api.step(120);
      const g = api.content().geodes[0];
      api.place(api.bodies('barrel')[0].slot, g.x + 4, g.y - 2, 1.1);
      api.teleport(g.x - 3, g.y - 13, 1.3);
      api.step(30);
      api.lightBarrel(api.bodies('barrel')[0].slot, 0.05);
      return g;
    });
    await page.evaluate(
      ([x, y]) => {
        const api = window.pushminer!;
        // the fuse burns out, the geode is gone, and the picture is taken while its gems are still in the air
        for (let k = 0; k < 15; k++) {
          api.look(x, y, { azimuth: 0.5, polar: 1.0, radius: 30 });
          api.step(1);
        }
      },
      [geode.x, geode.y],
    );
    expect((await page.evaluate(() => window.pushminer!.events())).some((e) => e.startsWith('geodeCracked'))).toBe(
      true,
    );
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('geode-cracked.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  test('the cave done, with the vein running', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('deep', { done: true, drones: 2, bank: 3000 }));
    const { x, y } = (await page.evaluate(() => window.pushminer!.content())).vein;
    await scene(page, { x, y, radius: 60 }, 240, [x - 10, y - 14, Math.PI / 2]);
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('done.png', CANVAS_ONLY);
    expect(problems).toEqual([]);
  });

  // the way out: cracking open when the cave is cleared, driven down in the dark, and come out of into the next cave
  test('the way out opening, with its burst', async ({ page }) => {
    const problems = watch(page);
    await begin(page);
    const mouth = await page.evaluate(() => {
      const api = window.pushminer!;
      api.pause();
      const { mouth, out } = api.content().exit!;
      api.teleport(mouth.x - out[0] * 24, mouth.y - out[1] * 24, Math.atan2(out[1], out[0]));
      api.step(60);
      api.openExit();
      // the rock has burst and the dust is still rising
      api.step(14);
      api.look(mouth.x - out[0] * 20, mouth.y - out[1] * 20, { azimuth: -Math.PI / 2, polar: 0.62, radius: 78 });
      api.step(1);
      return mouth;
    });
    expect(mouth).toBeDefined();
    await hideStats(page);
    await expect(cave(page)).toHaveScreenshot('exit-opening.png', CANVAS_ONLY);
    await expect(page.locator('#cameraNote')).toHaveText('the way out is open');
    expect(problems).toEqual([]);
  });

  test('inside the cutting, its runway lit down it', async ({ page }) => {
    const problems = watch(page);
    await start(page, { seed: 11, paused: true, save: inCave('south-gallery', { open: true }) });
    const dark = await page.evaluate(() => {
      const api = window.pushminer!;
      api.pause();
      const { mouth, beyond, out } = api.content().exit!;
      // a quarter of the way down from the mouth to the leaving line, where the runway lights it and it is not yet dark
      const at = { x: mouth.x + (beyond.x - mouth.x) * 0.25, y: mouth.y + (beyond.y - mouth.y) * 0.25 };
      api.teleport(at.x, at.y, Math.atan2(out[1], out[0]));
      api.step(30);
      api.look(at.x, at.y, { azimuth: -Math.PI / 2, polar: 0.62, radius: 78 });
      api.step(1);
      return api.state().darkness;
    });
    expect(dark, 'lit, the dark being only the last three tiles').toBe(0);
    await hideStats(page);
    await expect(page).toHaveScreenshot('cutting.png', TOLERANCE);
    expect(problems).toEqual([]);
  });

  test('half way into the dark at the end of the way out, Keep going over it', async ({ page }) => {
    const problems = watch(page);
    await midRamp(page, 78);
    await expect(page).toHaveScreenshot('leaving.png', TOLERANCE);
    expect(problems).toEqual([]);
  });

  test('a fresh start in the hollow, the runway leading in', async ({ page }) => {
    const problems = watch(page);
    await freshStart(page, 78);
    await expect(page).toHaveScreenshot('fresh-start.png', TOLERANCE);
    expect(problems).toEqual([]);
  });

  test('arriving in the next cave, dark, with its name', async ({ page }) => {
    const problems = watch(page);
    await start(page, { seed: 11, paused: true, save: inCave('hollow', { open: true }) });
    await page.evaluate(() => {
      const api = window.pushminer!;
      api.pause();
      api.step(30);
      // driven out past the leaving line, by the test API's hand on the machine; the swap is the page's own
      const { beyond, out } = api.content().exit!;
      api.teleport(beyond.x, beyond.y, Math.atan2(out[1], out[0]));
      api.step(2);
    });
    // built a frame after the black is drawn, and then up out of it over 0.4 s: the words are gone by 26 frames
    await swapped(page);
    await page.evaluate(() => window.pushminer!.step(26));
    const now = await page.evaluate(() => window.pushminer!.state());
    expect(now.cave).toBe('south-gallery');
    await hideStats(page);
    await expect(page).toHaveScreenshot('arriving.png', TOLERANCE);
    expect(problems).toEqual([]);
  });

  test('the workshop, with everything to buy', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('south-gallery', { bank: 4000, drones: 1, horn: true }));
    const [x, y] = await heart(page);
    await scene(page, { x, y, radius: 90 }, 120);
    // the key is read in a frame of the game, so one has to be stepped for it to land
    await page.keyboard.press('b');
    await page.evaluate(() => window.pushminer!.step(1));
    await expect(page.locator('#shop')).toBeVisible();
    expect(await workshopSays(page), 'every name and price, as words').toEqual(SOLD(SOUTH_BELTS));
    await hideStats(page);
    await expect(page).toHaveScreenshot('workshop.png', TOLERANCE);
    expect(problems).toEqual([]);
  });
});

test.describe('the ledger', () => {
  test('open at a desk: two caves left, and the third being played, dimmed', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('east-gallery', { ledger: LEFT_TWO, taken: 2600, drained: 60 }));
    const [x, y] = await heart(page);
    await scene(page, { x, y, radius: 90 }, 120);
    await page.evaluate(() => {
      window.pushminer!.ledger(true);
      window.pushminer!.step(1);
    });
    expect(await ledgerSays(page), 'every cave, figure and mark, as words').toEqual({ shown: true, ...LEDGER_SAYS });
    await hideStats(page);
    await expect(page).toHaveScreenshot('ledger.png', TOLERANCE);
    expect(problems).toEqual([]);
  });
});

test.describe('what it looks like on a phone', () => {
  test.use({ viewport: { width: 400, height: 860 }, hasTouch: true, isMobile: true });

  test('the touch controls over the cave', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('south-gallery', { bank: 500 }));
    const [x, y] = await heart(page);
    await scene(page, { x, y, radius: 84 }, 120);
    await expect(page.locator('#pad')).toBeVisible();
    await hideStats(page);
    await expect(page).toHaveScreenshot('phone.png', TOLERANCE);
    expect(problems).toEqual([]);
  });

  test('the scoop on a phone, its two buttons on the pad and a loaded bucket up', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('south-gallery', { scoop: 2 }));
    const [x, y] = await yard(page);
    await scene(page, { x, y, azimuth: 0.7, polar: 1.0, radius: 22 }, 120, [x, y, Math.PI / 2]);
    await loadBucket(page, 18, { radius: 34, ahead: 5 });
    await expect(page.locator('#scoopButton')).toBeVisible();
    await expect(page.locator('#tipButton'), 'and the tip button, with the bucket up').toBeVisible();
    await hideStats(page);
    await expect(page).toHaveScreenshot('phone-scoop.png', TOLERANCE);
    expect(problems).toEqual([]);
  });

  test('the warrens on a phone, a cavern and its hole', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('warrens', { bank: 500 }));
    const [hole] = await page.evaluate(() => window.pushminer!.content().holes);
    await scene(page, { x: hole.x, y: hole.y, radius: 84 }, 120, [hole.x, hole.y - 14, Math.PI / 2]);
    await expect(page.locator('#pad')).toBeVisible();
    await hideStats(page);
    await expect(page).toHaveScreenshot('phone-warrens.png', TOLERANCE);
    expect(problems).toEqual([]);
  });

  test('the map on a phone in the warrens, by the second hole, with drones at work', async ({ page }) => {
    const problems = watch(page);
    // the toll owed, so the drones' first coins do not open the way out and turn the map gold
    await begin(page, inCave('warrens', { bank: 500, drones: 3, toll: 0 }));
    const hole = (await page.evaluate(() => window.pushminer!.content().holes))[1];
    await scene(page, { x: hole.x, y: hole.y, radius: 84 }, 1200, [hole.x, hole.y - 14, Math.PI / 2]);
    await expect(page.locator('#minimap')).toBeVisible();
    await hideStats(page);
    await expect(page).toHaveScreenshot('phone-warrens-map.png', TOLERANCE);
    expect(problems).toEqual([]);
  });

  test('a fresh start in the hollow, on a phone', async ({ page }) => {
    const problems = watch(page);
    await freshStart(page, 84);
    await expect(page.locator('#pad')).toBeVisible();
    await expect(page).toHaveScreenshot('phone-fresh-start.png', TOLERANCE);
    expect(problems).toEqual([]);
  });

  test('the way out open, on a phone', async ({ page }) => {
    const problems = watch(page);
    await begin(page);
    await page.evaluate(() => {
      const api = window.pushminer!;
      api.pause();
      const { mouth, out } = api.content().exit!;
      api.teleport(mouth.x - out[0] * 24, mouth.y - out[1] * 24, Math.atan2(out[1], out[0]));
      api.step(60);
      api.openExit();
      api.step(14);
      api.look(mouth.x - out[0] * 20, mouth.y - out[1] * 20, { azimuth: -Math.PI / 2, polar: 0.62, radius: 84 });
      api.step(1);
    });
    await expect(page.locator('#pad')).toBeVisible();
    await hideStats(page);
    await expect(page).toHaveScreenshot('phone-exit.png', TOLERANCE);
    expect(problems).toEqual([]);
  });

  test('half way into the dark at the end of the way out, on a phone', async ({ page }) => {
    const problems = watch(page);
    await midRamp(page, 84);
    await expect(page.locator('#pad')).toBeVisible();
    // the words are in the middle of the screen, whole, and clear of the map and the controls
    const [words, map, pad] = await Promise.all(
      ['#keepGoing', '#minimap', '#pad'].map((sel) =>
        page.locator(sel).evaluate((el) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        }),
      ),
    );
    expect(words.left, 'on the screen').toBeGreaterThanOrEqual(0);
    expect(words.right, 'and on it').toBeLessThanOrEqual(400);
    expect((words.left + words.right) / 2, 'centred').toBeCloseTo(200, 0);
    expect(words.bottom, 'above the controls').toBeLessThan(pad.top);
    expect(words.top, 'and below the map').toBeGreaterThan(map.bottom);
    await expect(page).toHaveScreenshot('phone-leaving.png', TOLERANCE);
    expect(problems).toEqual([]);
  });

  test('arriving in the next cave, on a phone', async ({ page }) => {
    const problems = watch(page);
    await start(page, { seed: 11, paused: true, save: inCave('hollow', { open: true }) });
    await page.evaluate(() => {
      const api = window.pushminer!;
      api.pause();
      api.step(30);
      const { beyond, out } = api.content().exit!;
      api.teleport(beyond.x, beyond.y, Math.atan2(out[1], out[0]));
      api.step(2);
    });
    // built a frame after the black is drawn, and then up out of it over 0.4 s: the words are gone by 26 frames
    await swapped(page);
    await page.evaluate(() => window.pushminer!.step(26));
    expect((await page.evaluate(() => window.pushminer!.state())).cave).toBe('south-gallery');
    // the three lines of the note keep clear of the map beside them
    const [note, map] = await Promise.all(
      ['#cameraNote', '#minimap'].map((sel) =>
        page.locator(sel).evaluate((el) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        }),
      ),
    );
    expect(note.right, 'the note ends before the map begins').toBeLessThan(map.left);
    expect(note.left, 'and is on the screen').toBeGreaterThanOrEqual(0);
    await hideStats(page);
    await expect(page).toHaveScreenshot('phone-arriving.png', TOLERANCE);
    expect(problems).toEqual([]);
  });

  test('the workshop in the east gallery on a phone, its two belts named', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('east-gallery', { bank: 4000, drones: 1, horn: true }));
    const [x, y] = await heart(page);
    await scene(page, { x, y, radius: 84 }, 120);
    await page.locator('#shopButton').click();
    await page.evaluate(() => window.pushminer!.step(1));
    await expect(page.locator('#shop')).toBeVisible();
    const fits = await page.$$eval('#shop button[data-id^="belt:"]', (buttons) =>
      buttons.map((b) => b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().right <= window.innerWidth),
    );
    expect(fits, 'both belt buttons fit the screen, names and all').toEqual([true, true]);
    expect(await workshopSays(page), 'every name and price, as words').toEqual(SOLD(EAST_BELTS));
    await hideStats(page);
    await expect(page).toHaveScreenshot('phone-workshop-east.png', TOLERANCE);
    expect(problems).toEqual([]);
  });

  test('the deep on a phone, its first hole and the hall', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('deep', { bank: 500 }));
    const [hole] = await page.evaluate(() => window.pushminer!.content().holes);
    await scene(page, { x: hole.x + 14, y: hole.y, radius: 84 }, 120, [hole.x, hole.y - 14, Math.PI / 2]);
    await expect(page.locator('#pad')).toBeVisible();
    await hideStats(page);
    await expect(page).toHaveScreenshot('phone-deep.png', TOLERANCE);
    expect(problems).toEqual([]);
  });

  test('the ledger on a phone, where the workshop stands', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('east-gallery', { ledger: LEFT_TWO, taken: 2600, drained: 60 }));
    const [x, y] = await heart(page);
    await scene(page, { x, y, radius: 84 }, 120);
    await page.locator('#shopButton').click();
    await page.evaluate(() => window.pushminer!.step(1));
    await page.locator('#ledgerButton').scrollIntoViewIfNeeded();
    await page.locator('#ledgerButton').click();
    await page.evaluate(() => window.pushminer!.step(1));
    expect(await ledgerSays(page), 'every cave, figure and mark, as words').toEqual({ shown: true, ...LEDGER_SAYS });
    await hideStats(page);
    await expect(page).toHaveScreenshot('phone-ledger.png', TOLERANCE);
    expect(problems).toEqual([]);
  });

  test('the workshop on a phone', async ({ page }) => {
    const problems = watch(page);
    await begin(page, inCave('south-gallery', { bank: 4000, drones: 1, horn: true }));
    const [x, y] = await heart(page);
    await scene(page, { x, y, radius: 84 }, 120);
    await page.locator('#shopButton').click();
    await page.evaluate(() => window.pushminer!.step(1));
    await expect(page.locator('#shop')).toBeVisible();
    expect(await workshopSays(page), 'every name and price, as words').toEqual(SOLD(SOUTH_BELTS));
    // the options step aside, as the map does: one half under the workshop's edge would be half a button
    await expect(page.locator('#muteButton')).toBeHidden();
    await hideStats(page);
    await expect(page).toHaveScreenshot('phone-workshop.png', TOLERANCE);
    await page.locator('#shopButton').click();
    await page.evaluate(() => window.pushminer!.step(1));
    await expect(page.locator('#muteButton'), 'and are back when it shuts').toBeVisible();
    expect(problems).toEqual([]);
  });
});
