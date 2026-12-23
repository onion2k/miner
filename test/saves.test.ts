/**
 * Saves from every shape the game has ever written, kept in `test/saves`, all
 * still loading and playing. A player's save outlives the code that wrote it:
 * the cave has grown rooms, chambers, walls, lamps, barrels, geodes and drains
 * since the first one, and the workshop a scoop, and each of those added a
 * field that an older save does not have.
 *
 * A save whose shape is new needs a file here. The last test sees to that: it
 * fails when the game writes a field no file in the corpus has.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Autopilot } from '../src/autopilot';
import { Economy, LAYOUT, caveStock, memoryStore, tollOf, type Save } from '../src/economy';
import { Game } from '../src/game';
import { checkInvariants } from '../src/invariants';
import { BARREL_KIND, BRICK_KIND, KIND_VALUE } from '../src/physics';
import { held, ledgerOf, rowOf, type Row } from '../src/ledger';
import { RUN, caveOf, newGame, saveIn, specOf, withSeed } from './helpers';

const DIR = new URL('saves/', import.meta.url);
const files = readdirSync(DIR)
  .filter((f) => f.endsWith('.json'))
  .sort();
const read = (file: string) => readFileSync(new URL(file, DIR), 'utf8');

/** What each save was worth when it was written, and what loading it must keep. */
const KEPT: Record<string, Record<string, unknown>> = {
  '01-three-rooms.json': { bank: 120, engine: 2, blade: 1, drones: 1 },
  '02-magnet.json': { magnet: 3, engine: 3 },
  '03-paint-shop.json': { paint: 'red', horn: true, blade: 2 },
  '04-rooms-in-order.json': { banked: 5200, drones: 2 },
  '05-sealing.json': { magnet: 4 },
  '06-chambers.json': { engine: 4 },
  '07-walls-and-lamps.json': { magnet: 5 },
  '08-barrels.json': { drones: 3 },
  '09-current.json': { engine: 2 },
  '10-spider.json': { body: 'spider' },
  '11-linear.json': { cave: 'east-gallery', open: true },
  '12-two-belts.json': { cave: 'east-gallery', belts: ['east-belt', 'east-belt-bottom'] },
  '13-deep.json': { cave: 'deep', belts: ['deep-belt-north'], engine: 4 },
  '14-scoop-geodes-drained.json': { cave: 'warrens', scoop: 2 },
  '15-toll.json': { cave: 'warrens', scoop: 2, toll: 1200 },
  '16-ledger.json': { cave: 'warrens', scoop: 2, toll: 1200 },
  '17-fitted.json': { cave: 'warrens', scoop: 2, toll: 1200, fitted: 'blade' },
  '18-redrawn.json': { cave: 'east-gallery', belts: ['east-belt'], engine: 3 },
  '19-rivers.json': { cave: 'east-gallery', layout: LAYOUT, belts: ['east-belt'], engine: 3, drained: 3 },
};

/** Whether a save was written before the caves were last drawn: it says nothing of which drawing it stands in, or another. */
const isOld = (file: string) => (JSON.parse(read(file)) as { layout?: number }).layout !== LAYOUT;

/**
 * What each old save has paid of its cave's toll once loaded. A save from before the toll has paid half of what had gone
 * from the heaps of the cave as it was then, up to what that cave asked (2,500, 3,020, 3,800, 4,600, 4,650, 5,500 and
 * 12,240 of heaps in the seven); one with a toll keeps it; and one whose way out is open has paid the whole of the toll
 * the cave asks now. Worked by hand from each save's `left` row: the east gallery had 3,800 with 1,950 left, and so
 * 1,850 gone, for 05.
 */
const TOLLS: Record<string, number> = {
  '01-three-rooms.json': 0,
  '02-magnet.json': 0,
  '03-paint-shop.json': 0,
  '04-rooms-in-order.json': 1260,
  '05-sealing.json': 925,
  '06-chambers.json': 275,
  '07-walls-and-lamps.json': 1215,
  '08-barrels.json': 1085,
  '09-current.json': 0,
  '10-spider.json': 0,
  '11-linear.json': tollOf(specOf('east-gallery')),
  '12-two-belts.json': 1500,
  '13-deep.json': 0,
  '14-scoop-geodes-drained.json': 975,
  '15-toll.json': 1200,
  '16-ledger.json': 1200,
  '17-fitted.json': 1200,
  '18-redrawn.json': 548,
};

/**
 * Where each old save lands: the cave of the same name, with its way out as it was and its belts bought. Nothing else of
 * the cave comes with it, since what it says of rubble, barrels, geodes and what is left is of a cave drawn otherwise.
 */
const LANDS: Record<string, { cave: string; open: boolean; belts: string[] }> = {
  '01-three-rooms.json': { cave: 'south-gallery', open: false, belts: [] },
  '02-magnet.json': { cave: 'north-vault', open: false, belts: [] },
  '03-paint-shop.json': { cave: 'north-vault', open: false, belts: [] },
  '04-rooms-in-order.json': { cave: 'east-gallery', open: false, belts: [] },
  '05-sealing.json': { cave: 'east-gallery', open: false, belts: [] },
  '06-chambers.json': { cave: 'south-gallery', open: false, belts: [] },
  '07-walls-and-lamps.json': { cave: 'north-vault', open: false, belts: ['north-belt'] },
  '08-barrels.json': { cave: 'west-gallery', open: false, belts: [] },
  '09-current.json': { cave: 'south-gallery', open: false, belts: [] },
  '10-spider.json': { cave: 'south-gallery', open: false, belts: [] },
  '11-linear.json': { cave: 'east-gallery', open: true, belts: ['east-belt'] },
  '12-two-belts.json': { cave: 'east-gallery', open: false, belts: ['east-belt', 'east-belt-bottom'] },
  '13-deep.json': { cave: 'deep', open: false, belts: ['deep-belt-north'] },
  '14-scoop-geodes-drained.json': { cave: 'warrens', open: false, belts: [] },
  '15-toll.json': { cave: 'warrens', open: false, belts: [] },
  '16-ledger.json': { cave: 'warrens', open: false, belts: [] },
  '17-fitted.json': { cave: 'warrens', open: false, belts: [] },
  '18-redrawn.json': { cave: 'east-gallery', open: false, belts: ['east-belt'] },
};

/** What the save of a cave just entered says of it, whichever cave: nothing done, and nothing said of what is left. */
function expectBegunAfresh(save: Save) {
  const spec = specOf(save.cave);
  const sources = 1 + spec.secrets.length + spec.stashes.length + spec.walls.length + (spec.geodes ? 1 : 0);
  expect(save.left, 'one row a source, and nothing said of any').toEqual(Array.from({ length: sources }, () => []));
  expect(save.secrets).toEqual(spec.secrets.map(() => false));
  expect(save.walls).toEqual(spec.walls.map(() => false));
  expect(save.wallDamage).toEqual(spec.walls.map(() => 0));
  expect(save.rubble).toEqual([]);
  expect(save.lampsBroken).toEqual([]);
  expect(save.barrels).toBeNull();
  expect(save.geodes).toBeNull();
  expect(save.drained).toBe(0);
  expect(save.cracked).toBe(0);
  expect(save.layout).toBe(LAYOUT);
}

describe('saves from every shape the game has written', () => {
  it('has a file for every shape, oldest first, and says where each lands', () => {
    expect(files.length).toBeGreaterThanOrEqual(19);
    expect(files).toEqual(Object.keys(KEPT).sort());
    expect(Object.keys(LANDS).sort()).toEqual(files.filter(isOld));
  });

  for (const file of files) {
    describe(file, () => {
      it('loads with what it bought kept, in the shape of today', () => {
        const save = new Economy(memoryStore(read(file)), RUN).save;
        for (const [key, was] of Object.entries(KEPT[file])) expect(save[key as keyof typeof save]).toEqual(was);
        expect(save.layout).toBe(LAYOUT);
        expect(Number.isFinite(save.bank) && save.bank >= 0).toBe(true);
      });

      if (isOld(file))
        it('begins the cave it was in again, full, with its belts kept and its way out as it was', () => {
          const save = new Economy(memoryStore(read(file)), RUN).save;
          const want = LANDS[file];
          expect(save.cave, 'the cave it lands in').toBe(want.cave);
          expect(save.open).toBe(want.open);
          expect(save.belts).toEqual(want.belts);
          expectBegunAfresh(save);
          withSeed(3, () => {
            const game = newGame(read(file));
            expect(game.stock.lying(0), 'every coin of the heaps is back').toBe(caveStock(game.cave.spec).value);
          });
        });
      else
        it('keeps the cave exactly as it was written', () => {
          const raw = JSON.parse(read(file)) as Save;
          expect(new Economy(memoryStore(read(file)), RUN).save).toEqual(raw);
        });

      it('has the blade or the scoop fitted as it says, the scoop for a save that has one and says nothing, the blade for none', () => {
        const raw = JSON.parse(read(file)) as { fitted?: string; scoop?: number };
        const e = new Economy(memoryStore(read(file)), RUN);
        const owned = (raw.scoop ?? 0) > 0;
        expect(e.save.fitted).toBe(owned && raw.fitted !== 'blade' ? 'scoop' : 'blade');
        expect(e.spec().bucket, 'the machine has what is fitted').toBe(e.save.fitted === 'scoop');
        if (Number(file.slice(0, 2)) < 17) expect(raw.fitted, 'older shapes say nothing').toBeUndefined();
        else expect(raw.fitted, 'this is a shape that says').toBe('blade');
      });

      if (isOld(file))
        it('keeps its bank whole and what it had paid of its toll, which is all it has taken from the cave', () => {
          const raw = JSON.parse(read(file)) as { bank: number; banked: number };
          const e = new Economy(memoryStore(read(file)), RUN);
          expect(e.save.bank, 'nothing is taken back from the bank').toBe(raw.bank);
          expect(e.save.banked).toBe(raw.banked);
          expect(e.save.toll, 'the toll paid').toBe(TOLLS[file]);
          expect(e.owed()).toBe(tollOf(specOf(e.save.cave)) - TOLLS[file]);
          expect(e.save.taken, 'the toll is part of what was taken').toBe(e.save.toll);
        });

      it('has its ledger as it was written, or none if it was before the ledger', () => {
        const e = new Economy(memoryStore(read(file)), RUN);
        const raw = JSON.parse(read(file)) as { ledger?: Row[] };
        expect(e.save.ledger, 'every row kept whole').toEqual(raw.ledger ?? []);
      });

      it('says sensible things of its ledger: no bar past the whole of a cave, and no more brought out than the mine holds', () => {
        const game = newGame(read(file));
        const view = ledgerOf(game.economy, game);
        for (const row of [...view.rows, view.now]) {
          const { out, drained, left } = row.bar;
          expect(out + drained + left, row.name).toBeLessThanOrEqual(100 + 1e-9);
          expect(Math.min(out, drained, left), row.name).toBeGreaterThanOrEqual(0);
        }
        const [done, all] = [...view.line.matchAll(/[\d,]+/g)].map((m) => Number(m[0].replaceAll(',', '')));
        const rows = game.economy.save.ledger;
        // a cave left as it was drawn before held what its row says, and not what it would hold today
        const could = RUN.reduce((n, s) => n + (rows.find((r) => r.cave === s.id)?.held ?? held(s)), 0);
        expect(all).toBe(could);
        expect(done).toBeLessThanOrEqual(all);
      });

      it('plays on from where it left off, and breaks no rule', () => {
        withSeed(7, () => {
          const game = newGame(read(file));
          expect(checkInvariants(game)).toEqual([]);
          const pilot = new Autopilot(game, 'rusher', { shop: false });
          for (let f = 0; f < 600; f++) pilot.step(1 / 60);
          expect(checkInvariants(game)).toEqual([]);
        });
      }, 20_000);

      it('comes back as it went, written again in the shape of today', () => {
        const store = memoryStore(read(file));
        const before = structuredClone(new Economy(store, RUN).save);
        new Economy(memoryStore(read(file)), RUN); // loading alone must not write
        const game = new Game(new Economy(store, RUN), caveOf(before.cave));
        game.persist();
        const after = new Economy(memoryStore(store.json), RUN).save;
        for (const key of [
          'layout',
          'bank',
          'cave',
          'open',
          'done',
          'belts',
          'secrets',
          'walls',
          'wallDamage',
          'scoop',
          'fitted',
          'drained',
          'ledger',
          'taken',
          'cracked',
          'toll',
        ] as const)
          expect(after[key], key).toEqual(before[key]);
        // a save with its geodes where they lay has them there again; one begun again has them where they start
        if (before.geodes) expect(after.geodes).toEqual(before.geodes);
        else expect(after.geodes).toHaveLength(caveOf(before.cave).geodes.length * 3);
      });
    });
  }

  it('opens the way out of the cave a save was in, when the next room’s gate was already open', () => {
    // 06 was clearing the south gallery, and the east gallery was the next to open: with its gate up
    const old = JSON.parse(read('06-chambers.json')) as { areas: boolean[] };
    old.areas = [true, true, false, true, false];
    const e = new Economy(memoryStore(JSON.stringify(old)), RUN);
    expect(e.save.cave).toBe('south-gallery');
    expect(e.save.open).toBe(true);
  });

  it('keeps a cleared cave cleared: a save from the last room with the cave done stays done', () => {
    const old = JSON.parse(read('08-barrels.json')) as { done: boolean };
    old.done = true;
    const e = new Economy(memoryStore(JSON.stringify(old)), RUN);
    expect(e.save.cave).toBe('west-gallery');
    expect(e.save.done).toBe(true);
    expect(e.save.open, 'not sent on through the way out it has since been given').toBe(false);
  });

  it('refuses a cave it does not know, by name, and starts the run from its first', () => {
    const e = new Economy(
      memoryStore(JSON.stringify({ ...JSON.parse(read('11-linear.json')), cave: 'the-moon' })),
      RUN,
    );
    expect(e.save.cave).toBe(RUN[0].id);
    expect(e.save.open).toBe(false);
  });

  it('has the shape the game writes now: a new field means a new file here', () => {
    const game = newGame();
    game.persist();
    const now = Object.keys(JSON.parse(JSON.stringify(game.economy.save)) as object).sort();
    const newest = Object.keys(JSON.parse(read(files[files.length - 1])) as object).sort();
    expect(newest, 'add a save in the new shape to test/saves').toEqual(now);
  });
});

describe('a save from before the caves were drawn again (criterion 10)', () => {
  /** A save in the middle of the North Vault, with something said of everything about it, and everything bought. */
  const busy = (patch: Partial<Save> = {}): Save => {
    const spec = specOf('north-vault');
    const sources = 1 + spec.secrets.length + spec.stashes.length + spec.walls.length + 1;
    return JSON.parse(
      saveIn('north-vault', {
        bank: 4321,
        banked: 9999,
        engine: 4,
        blade: 2,
        magnet: 3,
        drones: 2,
        scoop: 2,
        fitted: 'blade',
        paint: 'red',
        paints: ['yellow', 'red'],
        body: 'spider',
        bodies: ['dozer', 'spider'],
        horn: true,
        flag: true,
        belts: ['north-belt'],
        toll: 500,
        taken: 1500,
        drained: 90,
        cracked: 2,
        left: Array.from({ length: sources }, () => [10, 1, 1, 1, 1, 0, 0, 0, 0]),
        secrets: spec.secrets.map(() => true),
        walls: spec.walls.map(() => true),
        wallDamage: spec.walls.map(() => 7),
        rubble: [1, 2, 3, 1],
        lampsBroken: [1, 2],
        barrels: [1, 2, 3],
        geodes: [1, 2, 3],
        ...patch,
      }),
    ) as Save;
  };
  const without = (save: Save): Record<string, unknown> => {
    const raw: Record<string, unknown> = { ...save };
    delete raw.layout;
    return raw;
  };
  const load = (raw: object) => new Economy(memoryStore(JSON.stringify(raw)), RUN);
  const OWNED = [
    'bank',
    'banked',
    'engine',
    'blade',
    'magnet',
    'drones',
    'scoop',
    'fitted',
    'paint',
    'paints',
    'body',
    'bodies',
    'horn',
    'flag',
    'belts',
    'cave',
    'ledger',
    'done',
  ] as const;

  for (const [what, raw] of [
    ['says nothing of its drawing', without(busy())],
    ['is of another drawing', { ...busy(), layout: LAYOUT - 1 }],
  ] as const) {
    it(`begins its cave again when it ${what}, keeping everything owned`, () => {
      const e = load(raw);
      for (const key of OWNED) expect(e.save[key], key).toEqual(busy()[key]);
      expectBegunAfresh(e.save);
      expect(e.save.toll, 'what was paid of the toll').toBe(500);
      expect(e.save.taken, 'the toll was part of what was taken').toBe(500);
    });
  }

  it('keeps the cave exactly when the save is of the drawing there is now', () => {
    expect(load(busy()).save).toEqual(busy());
  });

  it('keeps a way out open, with its toll paid whole', () => {
    const e = load(without(busy({ open: true })));
    expect(e.save.open).toBe(true);
    expect(e.save.toll).toBe(tollOf(specOf('north-vault')));
    expect(e.owed()).toBe(0);
    expect(e.save.taken).toBe(e.save.toll);
  });

  it('holds what was paid of the toll to the cave’s own', () => {
    expect(load(without(busy({ toll: 1e9 }))).save.toll).toBe(tollOf(specOf('north-vault')));
  });

  for (const id of ['west-gallery', 'deep']) {
    it(`leaves a game finished in ${id} finished, with the cave full again`, () => {
      const raw = without({ ...(JSON.parse(saveIn(id, { done: true, bank: 50 })) as Save) });
      raw.left = [[0, 0, 0, 0, 0, 0, 0, 0, 0]];
      const game = newGame(JSON.stringify(raw));
      expect(game.economy.save.done).toBe(true);
      expect(game.economy.save.open).toBe(false);
      expect(game.economy.bank).toBe(50);
      expect(game.stock.lying(0)).toBe(caveStock(specOf(id)).value);
      for (let f = 0; f < 60; f++) game.step(1 / 60, { throttle: 0, steer: 0 });
      expect(checkInvariants(game)).toEqual([]);
    });
  }

  it('adds up on leaving, though the player brings out of the full cave all there is over what had been paid', () => {
    const raw = without(busy({ toll: 500, drained: 0 }));
    const game = newGame(JSON.stringify(raw));
    // everything in the cave banked, over the 500 that was taken of the old one
    game.economy.deposit(held(game.cave.spec));
    game.economy.save.open = true;
    const row = rowOf(game);
    expect(row.taken).toBe(row.held);
    expect(row.taken + row.drained + row.left).toBe(row.held);
    game.economy.moveOn(row);
    const next = new Game(game.economy, caveOf(game.economy.cave().id));
    expect(checkInvariants(next)).toEqual([]);
  });

  it('keeps a save with one wall down, a belt bought, rubble and a barrel gone exactly, when it is current', () => {
    const file = '19-rivers.json';
    const raw = JSON.parse(read(file)) as Save;
    const spec = specOf(raw.cave);
    expect(raw.walls.filter(Boolean), 'one of the room’s two walls down').toHaveLength(1);
    expect(spec.walls).toHaveLength(2);
    expect(raw.belts.length).toBeGreaterThan(0);
    expect(raw.rubble.length).toBeGreaterThan(0);
    expect(raw.barrels!.length).toBeLessThan(spec.barrels.length * 3);
    const game = newGame(read(file));
    expect(game.economy.save.walls).toEqual(raw.walls);
    expect(game.stock.kinds[BARREL_KIND]).toBe(raw.barrels!.length / 3);
    expect(game.stock.kinds[BRICK_KIND]).toBe(raw.rubble.length / 4);
    expect(game.stock.lying(0)).toBe(raw.left[0].reduce((n, c, k) => n + c * KIND_VALUE[k], 0));
  });
});
