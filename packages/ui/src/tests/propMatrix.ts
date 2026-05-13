/**
 * `propMatrix` — Cartesian-product helper for component spec coverage.
 *
 * Component specs often need to assert behavior across every combination
 * of a small set of discrete props (variant × size × state). Writing the
 * combinations by hand is error-prone and drifts when a new variant is
 * added. `propMatrix` expands a record of prop dimensions into the full
 * cartesian product, producing one typed object per combination.
 *
 * Example:
 *
 *   const combos = propMatrix({
 *     variant: ['primary', 'secondary'] as const,
 *     size: ['sm', 'md', 'lg'] as const,
 *   });
 *   // combos.length === 6
 *   // combos[0] === { variant: 'primary', size: 'sm' }
 *
 * The `as const` on each dimension array narrows the element type so
 * the returned object carries literal types (e.g. `'primary' | 'secondary'`)
 * rather than `string` — which keeps downstream `switch`/exhaustiveness
 * checks honest.
 *
 * Design refs: §6 (component specs pattern), §1.19 (Vitest).
 */

export function propMatrix<T extends Record<string, readonly unknown[]>>(
  dims: T,
): Array<{ [K in keyof T]: T[K][number] }> {
  const keys = Object.keys(dims) as Array<keyof T>;

  if (keys.length === 0) {
    return [];
  }

  // Start with a single empty row, then for each dimension fan out
  // into `rows.length × dims[key].length` new rows. This is the
  // textbook iterative cartesian product — O(n) space in the output
  // size, no recursion depth concerns.
  let rows: Array<{ [K in keyof T]: T[K][number] }> = [
    {} as { [K in keyof T]: T[K][number] },
  ];

  for (const key of keys) {
    // `noUncheckedIndexedAccess` makes `dims[key]` `T[keyof T] | undefined`,
    // but `key` came straight from `Object.keys(dims)` so the lookup is
    // guaranteed to hit. Fall back to an empty tuple to keep the types
    // honest without sprinkling non-null assertions through the code.
    const values: readonly unknown[] = dims[key] ?? [];
    const next: Array<{ [K in keyof T]: T[K][number] }> = [];
    for (const row of rows) {
      for (const value of values) {
        next.push({ ...row, [key]: value } as { [K in keyof T]: T[K][number] });
      }
    }
    rows = next;
  }

  return rows;
}
