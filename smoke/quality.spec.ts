/**
 * The quality ladder in the page: what each step gives up is really given up, and going back up puts back the very
 * picture that was there. A step that did nothing would be timed for nothing at load, and one that left something
 * behind would leave a slow machine's picture on a quick one.
 */
import { createHash } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { start, watch } from './pushminer';

/** The picture of the cave at a step, once it is the picture on the screen: two photographs running the same. */
async function pictured(page: Page, step: number): Promise<string> {
  await page.evaluate((to) => window.pushminer!.setQuality(to), step);
  const shot = async () => {
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    return createHash('sha256')
      .update(await page.locator('#view').screenshot())
      .digest('hex');
  };
  let last = await shot();
  await expect
    .poll(async () => {
      const now = await shot(),
        still = now === last;
      last = now;
      return still;
    }, `step ${step} holds still`)
    .toBe(true);
  return last;
}

/** Where what a step gives up can be seen: the light by a hole, and the coins from as near as the camera goes to a heap. */
const look = (page: Page, at: 'hole' | 'heap') =>
  page.evaluate((at) => {
    const api = window.pushminer!,
      { hole, heaps } = api.content();
    // a headlight's beam, the hole and its lamp, all in one view
    api.teleport(hole.x, hole.y - 14, Math.PI / 2);
    // further off than this no coin is big enough to be drawn whole, and the last step would have nothing to give up
    const [to, radius] = at === 'hole' ? [hole, 60] : [heaps[0], 28];
    api.look(to.x, to.y, { azimuth: -Math.PI / 2, polar: 0.62, radius });
    api.step(3);
  }, at);

test('each step of quality changes the picture, and the top of the ladder gives it back', async ({ page }) => {
  const problems = watch(page);
  await start(page);
  await page.addStyleTag({ path: 'smoke/canvas-only.css' });
  await page.evaluate(() => window.pushminer!.pause());
  const steps = await page.evaluate(() => window.pushminer!.qualitySteps),
    coins = steps.findIndex((s) => s.coins > 0);
  for (const [at, from, to] of [
    ['hole', 0, coins - 1],
    ['heap', coins - 1, steps.length - 1],
  ] as const) {
    await look(page, at);
    const whole = await pictured(page, 0);
    let last = from === 0 ? whole : await pictured(page, from);
    for (let k = from + 1; k <= to; k++) {
      const here = await pictured(page, k);
      expect(here, `step ${k} against step ${k - 1}, at the ${at}`).not.toBe(last);
      last = here;
    }
    expect(await pictured(page, 0), `back at the top, at the ${at}`).toBe(whole);
  }
  expect(problems).toEqual([]);
});
