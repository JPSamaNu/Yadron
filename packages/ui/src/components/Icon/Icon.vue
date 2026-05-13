<script setup lang="ts">
  /**
   * Icon.vue - the one and only gateway to Lucide icons (design §6.6, req 31.5).
   *
   * Features MUST NOT import from `lucide-vue-next` directly; an ESLint
   * rule in `@yadron/config/eslint.base.cjs` enforces this. Routing every
   * icon through this wrapper gives us:
   *
   *   - a single place to swap icon libraries (design §6.6 trade-off note);
   *   - a stable size contract (`sm|md|lg`) anchored in design tokens;
   *   - consistent a11y: either `role="img"` + `aria-label` for meaningful
   *     icons, or `aria-hidden="true"` for purely decorative ones;
   *   - one `currentColor`-based color model so icons inherit from their
   *     parent's `color` and never bring raw palette values of their own.
   *
   * Tree-shaking note: we import the library via `* as lucide` and do a
   * name lookup. Because only this wrapper references the package, apps
   * still tree-shake at the feature layer via the wrapper re-export; the
   * dynamic lookup cost lives in the design-system bundle, not in feature
   * chunks. If an unknown name is passed we warn and render nothing
   * rather than throwing - icons are decorative by default and a missing
   * glyph should never crash a screen.
   */
  import { computed } from 'vue';
  // eslint-disable-next-line no-restricted-imports -- see design §6.6;
  // this file is the SINGLE allowed importer of `lucide-vue-next`.
  import * as lucide from 'lucide-vue-next';

  import { ICON_SIZE_PX, type IconSize } from './sizes.js';

  // Lucide exports its icons as Vue components. We only need
  // "is it a component?" semantics, so `unknown` is enough to keep the
  // lookup typed without pulling Lucide's internal types across the wire.
  type LucideExports = Record<string, unknown>;

  const lucideByName = lucide as unknown as LucideExports;

  interface Props {
    /**
     * Lucide icon name in PascalCase, e.g. `Package`, `ArrowRight`.
     *
     * Typed as `string` rather than the exhaustive union so TypeScript
     * does not fight consumers on simple string literals; an unknown
     * name is handled gracefully (warning + no render).
     */
    name: string;
    /** Semantic size - maps to a fixed pixel value (see `sizes.ts`). */
    size?: IconSize;
    /**
     * Accessible label. When present the icon gets
     * `role="img"` + `aria-label`; when absent it is treated as
     * decorative and hidden from assistive tech with `aria-hidden`.
     */
    label?: string;
  }

  const props = withDefaults(defineProps<Props>(), {
    size: 'md',
    label: undefined,
  });

  const resolved = computed(() => {
    const icon = lucideByName[props.name];
    if (typeof icon !== 'function' && typeof icon !== 'object') {
      // eslint-disable-next-line no-console -- authoring-time diagnostic.
      console.warn(
        `[@yadron/ui Icon] Unknown icon name "${props.name}". ` +
          `Expected a PascalCase Lucide name (e.g. "Package", "ArrowRight").`,
      );
      return null;
    }
    return icon;
  });

  const pixelSize = computed(() => ICON_SIZE_PX[props.size]);

  const a11yAttrs = computed(() =>
    props.label === undefined
      ? { 'aria-hidden': 'true' }
      : { role: 'img', 'aria-label': props.label },
  );
</script>

<template>
  <component
    :is="resolved"
    v-if="resolved"
    :width="pixelSize"
    :height="pixelSize"
    v-bind="a11yAttrs"
  />
</template>
