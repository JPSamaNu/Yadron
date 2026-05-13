/**
 * Storybook 8 preview for @yadron/ui.
 *
 * Every story renders inside the token foundation shipped by task 11.1:
 * the side-effect import below injects `:root` custom properties plus the
 * `[data-theme="dark"]` overrides, so components reach only through alias
 * tokens (design §6.2, §6.8).
 */

import type { Preview } from '@storybook/vue3';

import '../src/tokens/index.css';

const preview: Preview = {
  parameters: {
    actions: { argTypesRegex: '^on[A-Z].*' },
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    backgrounds: {
      default: 'surface',
      values: [
        { name: 'surface', value: 'var(--color-surface-base)' },
        { name: 'muted', value: 'var(--color-surface-muted)' },
      ],
    },
    a11y: {
      // Reports WCAG 2.1 AA violations inline; we fail noisily so component
      // authors notice during story authoring rather than in CI.
      element: '#storybook-root',
      config: {},
      options: {},
      manual: false,
    },
    docs: {
      toc: true,
    },
  },

  // Theme toggle toolbar — flips `data-theme` on <html> so alias tokens
  // re-resolve to dark-mode values across the whole iframe. No per-story
  // wiring required.
  globalTypes: {
    theme: {
      description: 'Design-system theme',
      defaultValue: 'light',
      toolbar: {
        title: 'Theme',
        icon: 'paintbrush',
        items: [
          { value: 'light', title: 'Light' },
          { value: 'dark', title: 'Dark' },
        ],
        dynamicTitle: true,
      },
    },
  },

  decorators: [
    (story, context) => {
      const theme = context.globals['theme'] === 'dark' ? 'dark' : 'light';
      if (typeof document !== 'undefined') {
        document.documentElement.dataset['theme'] = theme;
      }
      return story();
    },
  ],

  tags: ['autodocs'],
};

export default preview;
