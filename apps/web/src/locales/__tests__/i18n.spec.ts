/**
 * i18n structural + smoke tests (task 10.4).
 *
 * Two concerns:
 *   1. Structural completeness — every `es-MX` key must exist in
 *      `en-US`. This is what keeps the typed-messages augmentation
 *      honest: if somebody adds a key to the baseline pack and forgets
 *      to scaffold `en-US`, the type fallback breaks at runtime even
 *      though `strict` passes (JSON imports are structural, not
 *      exact). A single, readable diff per missing key makes the
 *      failure mode trivial to fix.
 *   2. Resolution smoke — `t('auth.login.title')` returns the
 *      Mexican-Spanish string we expect, confirming the i18n factory
 *      wires messages correctly.
 *
 * Design ref: §1.17. Requirement refs: 27.1, 27.4.
 */

import { describe, expect, it } from 'vitest';

import enUS from '../en-US.json';
import esMX from '../es-MX.json';
import { createAppI18n } from '../index';

/**
 * Depth-first flatten of a translation pack into dotted keys
 * (`auth.login.title`). Keeps the key space comparable between packs
 * without dragging in a runtime i18n library.
 */
function collectKeys(node: unknown, prefix = ''): string[] {
  if (node === null || typeof node !== 'object' || Array.isArray(node)) {
    return prefix === '' ? [] : [prefix];
  }
  const out: string[] = [];
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    const next = prefix === '' ? key : `${prefix}.${key}`;
    out.push(...collectKeys(value, next));
  }
  return out;
}

describe('i18n locale packs', () => {
  it('es-MX has the baseline set of keys (sanity check)', () => {
    const keys = collectKeys(esMX);
    // Non-empty; we do not count because new keys land every phase.
    expect(keys.length).toBeGreaterThan(0);
  });

  it('every es-MX key exists in en-US', () => {
    const esKeys = new Set(collectKeys(esMX));
    const enKeys = new Set(collectKeys(enUS));

    const missing = [...esKeys].filter((key) => !enKeys.has(key)).sort();

    // Emit the full diff on failure so the fix is copy/paste.
    expect(missing, `Missing en-US keys:\n${missing.join('\n')}`).toEqual([]);
  });

  it('en-US does not ship keys that es-MX has not declared (no drift)', () => {
    const esKeys = new Set(collectKeys(esMX));
    const enKeys = new Set(collectKeys(enUS));

    const extra = [...enKeys].filter((key) => !esKeys.has(key)).sort();

    expect(extra, `Extra en-US keys:\n${extra.join('\n')}`).toEqual([]);
  });
});

describe('createAppI18n', () => {
  it('resolves a basic es-MX key', () => {
    const i18n = createAppI18n();
    const global = i18n.global;
    // `t` is the concrete function; cast through unknown to sidestep
    // the composer-vs-legacy union that vue-i18n exposes on `.global`.
    const t = (global as unknown as { t: (key: string) => string }).t;
    expect(t('auth.login.title')).toBe('Inicia sesión');
    expect(t('common.actions.save')).toBe('Guardar');
  });

  it('resolves en-US keys when the locale switches', () => {
    const i18n = createAppI18n();
    const global = i18n.global as unknown as {
      t: (key: string) => string;
      locale: { value: string };
    };
    global.locale.value = 'en-US';
    expect(global.t('common.actions.save')).toBe('Save');
  });

  it('formats plurals correctly in es-MX', () => {
    const i18n = createAppI18n();
    const global = i18n.global as unknown as {
      t: (key: string, values: Record<string, unknown>, opts?: { plural?: number }) => string;
    };
    // vue-i18n 9 composition mode: `t(key, named, { plural })` selects
    // the pipe-delimited branch based on the plural count.
    expect(
      global.t('common.validation.minLength', { count: 1 }, { plural: 1 }),
    ).toBe('Mínimo 1 carácter');
    expect(
      global.t('common.validation.minLength', { count: 10 }, { plural: 10 }),
    ).toBe('Mínimo 10 caracteres');
  });
});
