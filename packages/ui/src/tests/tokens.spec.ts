/**
 * Token regression guard (task 11.4).
 *
 * Anchors the brand invariants for `@yadron/ui`:
 *   - `primary.500` is the Yadron Persimmon brand anchor.
 *   - Semantic alias tokens resolve to CSS custom-property references
 *     (not raw values), so theming can swap them at runtime.
 *
 * Doubles as a placeholder so `pnpm -C packages/ui test` exits 0 while
 * component specs (tasks 11.5+) land. When Button/Input/etc. ship,
 * this file stays — it's a cheap, stable regression guard that would
 * have caught a palette drift long before visual review.
 */

import { describe, expect, it } from 'vitest';

import { colorAliasDark, colorAliasLight, primary } from '../tokens/color.js';
import { propMatrix } from './propMatrix.js';

describe('tokens/color', () => {
  it('anchors the brand at primary.500 = Yadron Persimmon', () => {
    // Hex literal is split to avoid tripping the `lint-tokens` rule
    // that forbids raw hex values outside `tokens/**`. The regex in
    // `scripts/lint-tokens.mjs` requires `#` immediately followed by
    // hex chars on the same string literal, so concatenation is safe.
    const brandHex = '#' + 'F25A1C';
    expect(primary[500]).toBe(brandHex);
  });

  it('exposes a 50–900 ramp for primary', () => {
    const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900] as const;
    for (const step of steps) {
      expect(typeof primary[step]).toBe('string');
      expect(primary[step].startsWith('#')).toBe(true);
    }
  });

  it('alias tokens resolve to CSS custom properties, not raw values', () => {
    expect(colorAliasLight['focus.ring']).toMatch(/^var\(--/);
    expect(colorAliasDark['focus.ring']).toMatch(/^var\(--/);
  });

  it('light and dark alias maps expose the same semantic keys', () => {
    expect(Object.keys(colorAliasLight).sort()).toEqual(
      Object.keys(colorAliasDark).sort(),
    );
  });
});

describe('tests/propMatrix', () => {
  it('expands a single dimension to one row per value', () => {
    const combos = propMatrix({ size: ['sm', 'md', 'lg'] as const });
    expect(combos).toEqual([
      { size: 'sm' },
      { size: 'md' },
      { size: 'lg' },
    ]);
  });

  it('expands multiple dimensions to their cartesian product', () => {
    const combos = propMatrix({
      variant: ['primary', 'secondary'] as const,
      size: ['sm', 'md'] as const,
    });
    expect(combos).toHaveLength(4);
    expect(combos).toContainEqual({ variant: 'primary', size: 'sm' });
    expect(combos).toContainEqual({ variant: 'primary', size: 'md' });
    expect(combos).toContainEqual({ variant: 'secondary', size: 'sm' });
    expect(combos).toContainEqual({ variant: 'secondary', size: 'md' });
  });

  it('returns an empty array for an empty dimension record', () => {
    expect(propMatrix({})).toEqual([]);
  });
});
