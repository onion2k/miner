import type { GroupSurface } from 'artshape-render/game/surface';
import { describe, expect, it } from 'vitest';
import { GOLD, PLAIN, SKINS, STEEL, STONE, made, vivid } from '../src/materials';
import { GEM_ALBEDO } from '../src/palette';
import { StaticScene } from '../src/scene-static';
import { RUN } from '../src/caves';
import { buildCave } from '../src/cave';
import { box } from '../src/meshes';

describe('what things are made of', () => {
  const mesh = box(1, 1, 1),
    matrices = new Float32Array(16);

  it('is what a group says of itself, or plain', () => {
    expect(made({ mesh, matrices, surface: STEEL }).surface).toBe(STEEL);
    expect(made({ mesh, matrices }).surface).toBe(PLAIN);
  });

  it('is never a surface where there is a pattern, since the renderer refuses the two together', () => {
    const g = { mesh, matrices, patterns: new Float32Array(8) };
    expect(made(g)).toBe(g);
  });

  it.each(RUN.map((c) => c.id))('is said of everything that stands still in %s', (id) => {
    const cave = buildCave(RUN.find((c) => c.id === id)!);
    const groups = new StaticScene(cave).groups({
      open: false,
      secrets: cave.spec.secrets.map(() => false),
      walls: cave.spec.walls.map(() => false),
      wallDamage: cave.spec.walls.map(() => 0),
      lampsBroken: [],
      belts: cave.spec.belts.map((_, k) => k),
    });
    for (const [k, g] of groups.entries()) expect(!!g.surface !== !!g.patterns, `group ${k}`).toBe(true);
  });

  it('has gold a metal through and through and a cut stone nearly so, which is all that tells either from paint', () => {
    expect(GOLD.surface.metal).toBe(1);
    expect(STONE.surface.metal).toBeGreaterThan(0.8);
    for (const [name, skin] of Object.entries(SKINS)) expect((skin as GroupSurface).metal ?? 0, name).toBe(0);
  });

  it('keeps a little shine in gold and in a cut stone where no lamp reaches, and none in the ground they lie on', () => {
    for (const { surface } of [GOLD, STONE]) {
      expect(surface.lit).toBeLessThan(0.9);
      // and no more than a little, or a heap in a dark corner would be seen from across the cave
      expect(surface.lit).toBeGreaterThan(0.6);
    }
    for (const [name, skin] of Object.entries(SKINS)) expect(skin.lit, name).toBe(1);
  });

  it('leaves the four stones as far apart in colour as they were, or further', () => {
    const apart = (list: readonly (readonly number[])[]) => {
      let least = Infinity;
      for (let a = 1; a <= 4; a++)
        for (let b = a + 1; b <= 4; b++) {
          const [p, q] = [list[a], list[b]].map((c) => c.map((x) => x / Math.hypot(...c)));
          least = Math.min(least, Math.hypot(...p.map((x, k) => x - q[k])));
        }
      return least;
    };
    expect(apart(GEM_ALBEDO.map((c, k) => (k ? vivid(c) : c)))).toBeGreaterThanOrEqual(apart(GEM_ALBEDO));
  });
});
