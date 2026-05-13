/**
 * Storybook 8 configuration for @yadron/ui (design §6, §8.4).
 *
 * Framework: Vue 3 + Vite. Stories are co-located with their component
 * folders (e.g. `src/components/Button/Button.stories.ts`) so Storybook
 * and Vitest share the same source of truth. A catch-all Welcome story
 * lives in `src/stories/` until the 11.5–11.34 component tasks land.
 */

import type { StorybookConfig } from '@storybook/vue3-vite';
import vue from '@vitejs/plugin-vue';

const config: StorybookConfig = {
  framework: {
    name: '@storybook/vue3-vite',
    options: {},
  },
  stories: [
    '../src/stories/**/*.mdx',
    '../src/stories/**/*.stories.@(ts|mdx)',
    '../src/components/**/*.stories.@(ts|mdx)',
    '../src/primitives/**/*.stories.@(ts|mdx)',
  ],
  addons: [
    '@storybook/addon-essentials',
    '@storybook/addon-a11y',
    '@storybook/addon-interactions',
  ],
  docs: {
    autodocs: 'tag',
    defaultName: 'Docs',
  },
  typescript: {
    // Vue-tsc is wired via the `typecheck` script; skipping the Storybook
    // internal check keeps `storybook dev` fast.
    check: false,
  },
  // `@storybook/vue3-vite` 8.3.5 does not auto-register `@vitejs/plugin-vue`,
  // so `.vue` files are treated as opaque JS by the builder. Wire the
  // plugin ourselves and keep the framework's other additions intact.
  viteFinal: async (viteConfig) => {
    viteConfig.plugins = [...(viteConfig.plugins ?? []), vue()];
    return viteConfig;
  },
};

export default config;
