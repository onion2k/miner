/**
 * The ledger: what each cave held, what was brought out, paid in toll, lost down drains and left behind, which
 * finds were found, and three marks a cave. These are the plan's acceptance criteria for stage 2, and its edge
 * cases. Nothing here, nor in the ledger, counts time. What plays a cave through is in `test/slow/ledger.test.ts`.
 */
import { describe, expect, it } from 'vitest';
import { caveStock } from '../src/economy';
import { cardOf, held, heldBy, ledgerOf, runHeld, runLine, type Row } from '../src/ledger';
import { KIND_VALUE } from '../src/physics';
import { RUN, gameIn, newEconomy, saveIn, specOf } from './helpers';
import { figure } from '../src/figure';

describe('what a cave holds (criterion 6)', () => {
  it('sums to 89,905 over the run: 49,950 in heaps and 39,955 in finds', () => {
    const by = RUN.map(heldBy);
    const sum = (key: 'heaps' | 'chambers' | 'sideRooms' | 'walls' | 'geodes') => by.reduce((n, b) => n + b[key], 0);
    expect(sum('heaps')).toBe(49_950);
    expect(sum('chambers')).toBe(11_540);
    expect(sum('sideRooms')).toBe(17_260);
    expect(sum('walls')).toBe(2_755);
    expect(sum('geodes')).toBe(8_400);
    expect(RUN.reduce((n, s) => n + held(s), 0)).toBe(89_905);
    expect(runHeld(RUN)).toBe(89_905);
  });

  it('is every source of the cave and nothing else: heaps, chambers, side rooms, walls and geodes', () => {
    for (const spec of RUN) {
      const b = heldBy(spec);
      expect(b.heaps, `${spec.id} heaps`).toBe(caveStock(spec).value);
      expect(held(spec), spec.id).toBe(b.heaps + b.chambers + b.sideRooms + b.walls + b.geodes);
    }
    // the South Gallery, worked by hand: 4,940 of heaps, a chamber of 1,200, a side room of 1,800, 75 in a wall, 2 geodes of 300
    expect(held(specOf('south-gallery'))).toBe(4940 + 1200 + 1800 + 75 + 600);
  });
});

describe('a row’s parts add up (criterion 1)', () => {
  it('counts what was banked, toll and bank alike, and starts each cave at nought', () => {
    const e = newEconomy(saveIn('hollow', { toll: 0 }));
    expect(e.save.taken).toBe(0);
    e.deposit(1);
    e.deposit(25);
    e.deposit(100);
    expect(e.save.taken, 'the whole of every coin, the toll’s half as well').toBe(126);
    expect(e.save.toll + e.bank, 'it is the toll and the bank between them').toBe(126);
    e.grant(1000);
    expect(e.save.taken, 'money handed over is not banked in the cave').toBe(126);
    e.drain(40);
    expect(e.save.taken, 'what went down a drain was not banked').toBe(126);
  });
});

describe('the run’s line (criterion 3)', () => {
  const rowOfCave = (id: string, taken: number, drained = 0): Row => ({
    cave: id,
    held: held(specOf(id)),
    taken,
    toll: 0,
    drained,
    left: held(specOf(id)) - taken - drained,
    finds: { chamber: 'none', sideRoom: 'none', wall: 'none', geodes: { cracked: 0, of: 0 } },
    marks: { clean: true, everyHeap: false, everyFind: false },
  });

  it('is the sum of the stored rows and the cave being played, of all that the mine holds', () => {
    const rows = [rowOfCave('hollow', 2580), rowOfCave('south-gallery', 4310, 120)];
    // more than the East Gallery's toll, which a save that has paid it has taken at the least
    const game = gameIn('east-gallery', { ledger: rows, taken: 2500 });
    expect(game.economy.save.ledger).toEqual(rows);
    expect(runLine(game.economy, game)).toBe(`brought out ${figure(2580 + 4310 + 2500)} of ${figure(runHeld(RUN))}`);
  });

  it('moves with what is banked now, and is nought on a new game', () => {
    const game = gameIn('hollow', { toll: 0 });
    expect(runLine(game.economy, game)).toBe(`brought out 0 of ${figure(runHeld(RUN))}`);
    game.economy.deposit(1234);
    expect(runLine(game.economy, game)).toBe(`brought out 1,234 of ${figure(runHeld(RUN))}`);
  });

  it('is read by the view with its rows, the cave being played, and the line', () => {
    const rows = [rowOfCave('hollow', 2580), rowOfCave('south-gallery', 4310, 120)];
    const game = gameIn('east-gallery', { ledger: rows, taken: 2500, drained: 60 });
    const view = ledgerOf(game.economy, game);
    expect(view.rows.map((r) => r.name)).toEqual(['The Hollow', 'South Gallery']);
    expect(view.now.name).toBe('East Gallery');
    expect(view.now.soFar).toBe(true);
    expect(view.rows[0].text).toBe(`2,580 of ${figure(held(specOf('hollow')))}`);
    expect(view.now.text).toBe(`2,500 of ${figure(held(specOf('east-gallery')))} so far`);
    const line = `brought out ${figure(2580 + 4310 + 2500)} of ${figure(runHeld(RUN))}`;
    expect(view.line).toBe(line);
    expect(view.foot).toBe(`The mine: ${line}`);
  });
});

describe('saved and reloaded, the ledger is as it was (criterion 4)', () => {
  it('puts a save from before the ledger in with an empty one, and only what it had paid of its toll as taken', () => {
    const raw = JSON.parse(saveIn('east-gallery')) as Record<string, unknown>;
    for (const key of ['taken', 'ledger', 'cracked', 'toll', 'layout']) delete raw[key];
    // 3,800 of heaps in the east gallery as it was drawn then, 2,400 of it left: 1,400 had gone, and half of it was toll
    raw.left = [[1500, 0, 20, 10, 0, 0, 0, 0, 0]];
    expect(1500 + 20 * KIND_VALUE[2] + 10 * KIND_VALUE[3]).toBe(2400);
    const e = newEconomy(JSON.stringify(raw));
    expect(e.save.ledger, 'no row was ever written').toEqual([]);
    expect([e.save.toll, e.save.taken]).toEqual([700, 700]);
    // a save that says nothing of what lies has paid nothing, and taken nothing
    raw.left = [];
    expect(newEconomy(JSON.stringify(raw)).save.taken).toBe(0);
  });

  it('counts no geode of an old save cracked, since its cave begins again, and holds a current count to the cave’s own', () => {
    // the South Gallery has two geodes: a save from before the caves were drawn again, with one standing
    const raw = JSON.parse(saveIn('south-gallery', { cracked: 1 })) as Record<string, unknown>;
    raw.geodes = [-136, 4, 1.6];
    delete raw.layout;
    const old = newEconomy(JSON.stringify(raw)).save;
    expect([old.cracked, old.geodes]).toEqual([0, null]);
    const now = (cracked: number) => newEconomy(saveIn('south-gallery', { cracked })).save.cracked;
    expect(now(1)).toBe(1);
    expect(now(9), 'no more than the cave has').toBe(2);
  });

  it('keeps taken at least the toll paid, for a save that says it paid more than it brought out', () => {
    const raw = JSON.parse(saveIn('hollow', { toll: 600 })) as Record<string, unknown>;
    delete raw.taken;
    raw.left = [];
    expect(newEconomy(JSON.stringify(raw)).save.taken, 'the toll is part of what was taken').toBeGreaterThanOrEqual(
      600,
    );
  });

  it('drops a row that is not made of numbers, one for a cave not in the run, a repeat, and any past six', () => {
    const good = (id: string): Row => ({
      cave: id,
      held: held(specOf(id)),
      taken: 5,
      toll: 2,
      drained: 0,
      left: held(specOf(id)) - 5,
      finds: { chamber: 'none', sideRoom: 'none', wall: 'none', geodes: { cracked: 0, of: 1 } },
      marks: { clean: true, everyHeap: false, everyFind: false },
    });
    const ids = RUN.slice(0, -1).map((c) => c.id);
    const bad: unknown[] = [
      { ...good('hollow'), taken: 'lots' },
      { ...good('hollow'), cave: 'the-moon' },
      { ...good('hollow'), left: null },
      { ...good('hollow'), marks: { clean: 1 } },
      { ...good('hollow'), finds: { chamber: 'maybe', sideRoom: 'none', wall: 'none', geodes: { cracked: 0, of: 1 } } },
      'a row',
      null,
      { ...good('hollow'), taken: -3 },
    ];
    const rows = [...bad, ...ids.map(good), good('hollow'), good('south-gallery')];
    const e = newEconomy(saveIn('east-gallery', { ledger: rows as Row[] }));
    expect(e.save.ledger, 'only the good, whole, once each, in order').toEqual(ids.map(good));
    // a row for every cave of the run, the last too, which no player leaves: the last is the one let go
    const many = newEconomy(saveIn('east-gallery', { ledger: RUN.map((c) => good(c.id)) }));
    expect(many.save.ledger.map((r) => r.cave)).toEqual(ids);
    expect(newEconomy(saveIn('hollow', { ledger: 'nonsense' as unknown as Row[] })).save.ledger).toEqual([]);
  });
});

describe('the card and the ledger, as words', () => {
  const row: Row = {
    cave: 'south-gallery',
    held: 5755,
    taken: 4310,
    toll: 1200,
    drained: 120,
    left: 1325,
    finds: { chamber: 'found', sideRoom: 'left', wall: 'left', geodes: { cracked: 1, of: 2 } },
    marks: { clean: false, everyHeap: true, everyFind: false },
  };

  it('has a bar of gold, blue and grey that is held to what the cave held, and its figures beside it', () => {
    const card = cardOf(row, 'South Gallery');
    expect(card.name).toBe('South Gallery');
    expect(card.figures).toBe('4,310 brought out · 120 drained · 1,325 left behind');
    expect(card.bar.out).toBeCloseTo(74.9, 1);
    expect(card.bar.drained).toBeCloseTo(2.1, 1);
    expect(card.bar.left).toBeCloseTo(23.0, 1);
    expect(card.bar.out + card.bar.drained + card.bar.left).toBeCloseTo(100, 5);
  });

  it('says each mark in a word, ◆ for the won and ◇ for the not', () => {
    const card = cardOf(row, 'South Gallery');
    expect(card.marks).toEqual([
      { word: 'clean', won: false, text: '◇ clean' },
      { word: 'every heap', won: true, text: '◆ every heap' },
      { word: 'every find', won: false, text: '◇ every find' },
    ]);
  });

  it('keeps a bar that took more than the cave held inside its track, the vein’s coins and all', () => {
    const card = cardOf({ ...row, taken: 22000, held: 21800, drained: 0, left: 0, vein: true }, 'The Deep');
    expect(card.bar.out + card.bar.drained + card.bar.left).toBeCloseTo(100, 5);
    expect(card.bar.left).toBe(0);
  });

  it('has a bar of nothing for a cave that held nothing, and does not divide by it', () => {
    const card = cardOf({ ...row, held: 0, taken: 0, drained: 0, left: 0 }, 'Nowhere');
    expect(card.bar).toEqual({ out: 0, drained: 0, left: 0 });
  });
});
