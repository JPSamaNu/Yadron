/**
 * Card.spec.ts — exercises the public contract of `Card.vue`.
 *
 * Covers requirement 31.1 (MVP component vocabulary) and design §6.7.
 *
 *   - default slot renders inside the card body
 *   - header and footer slots render conditionally
 *   - `padding` applies the correct modifier class
 *   - `border` applies or omits the border class
 *   - `shadow` applies the correct modifier class
 *   - defaults are padding="md", border=true, shadow="none"
 */

import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import Card from './Card.vue';

import type { CardPadding, CardShadow } from './types.js';

const ALL_PADDINGS: readonly CardPadding[] = ['none', 'sm', 'md', 'lg'] as const;
const ALL_SHADOWS: readonly CardShadow[] = ['none', 'sm', 'md'] as const;

describe('Card.vue', () => {
  it('renders default slot content inside a <div class="card">', () => {
    const wrapper = mount(Card, {
      slots: { default: '<p>Hello</p>' },
    });
    const root = wrapper.element as HTMLElement;
    expect(root.tagName).toBe('DIV');
    expect(root.classList.contains('card')).toBe(true);
    expect(wrapper.text()).toBe('Hello');
  });

  it('defaults to padding="md", border=true, shadow="none"', () => {
    const wrapper = mount(Card, { slots: { default: 'x' } });
    const classes = wrapper.classes();
    expect(classes).toContain('card--padding-md');
    expect(classes).toContain('card--border');
    expect(classes).not.toContain('card--shadow-sm');
    expect(classes).not.toContain('card--shadow-md');
  });

  it.each(ALL_PADDINGS)('applies the padding modifier class for "%s"', (padding) => {
    const wrapper = mount(Card, {
      props: { padding },
      slots: { default: 'x' },
    });
    expect(wrapper.classes()).toContain(`card--padding-${padding}`);
  });

  it('applies the border class when border is true', () => {
    const wrapper = mount(Card, {
      props: { border: true },
      slots: { default: 'x' },
    });
    expect(wrapper.classes()).toContain('card--border');
  });

  it('omits the border class when border is false', () => {
    const wrapper = mount(Card, {
      props: { border: false },
      slots: { default: 'x' },
    });
    expect(wrapper.classes()).not.toContain('card--border');
  });

  it.each(['sm', 'md'] as const)(
    'applies the shadow modifier class for "%s"',
    (shadow) => {
      const wrapper = mount(Card, {
        props: { shadow },
        slots: { default: 'x' },
      });
      expect(wrapper.classes()).toContain(`card--shadow-${shadow}`);
    },
  );

  it('does not apply a shadow class when shadow is "none"', () => {
    const wrapper = mount(Card, {
      props: { shadow: 'none' },
      slots: { default: 'x' },
    });
    expect(wrapper.classes()).not.toContain('card--shadow-none');
    expect(wrapper.classes()).not.toContain('card--shadow-sm');
    expect(wrapper.classes()).not.toContain('card--shadow-md');
  });

  it('renders the header slot when provided', () => {
    const wrapper = mount(Card, {
      slots: {
        header: '<span>Header</span>',
        default: 'Body',
      },
    });
    const header = wrapper.find('.card__header');
    expect(header.exists()).toBe(true);
    expect(header.text()).toBe('Header');
  });

  it('does not render the header section when no header slot is provided', () => {
    const wrapper = mount(Card, {
      slots: { default: 'Body only' },
    });
    expect(wrapper.find('.card__header').exists()).toBe(false);
  });

  it('renders the footer slot when provided', () => {
    const wrapper = mount(Card, {
      slots: {
        default: 'Body',
        footer: '<span>Footer</span>',
      },
    });
    const footer = wrapper.find('.card__footer');
    expect(footer.exists()).toBe(true);
    expect(footer.text()).toBe('Footer');
  });

  it('does not render the footer section when no footer slot is provided', () => {
    const wrapper = mount(Card, {
      slots: { default: 'Body only' },
    });
    expect(wrapper.find('.card__footer').exists()).toBe(false);
  });

  it('renders header, body, and footer together', () => {
    const wrapper = mount(Card, {
      slots: {
        header: 'H',
        default: 'B',
        footer: 'F',
      },
    });
    expect(wrapper.find('.card__header').text()).toBe('H');
    expect(wrapper.find('.card__body').text()).toBe('B');
    expect(wrapper.find('.card__footer').text()).toBe('F');
  });

  it('always renders the body section', () => {
    const wrapper = mount(Card, {
      slots: { default: 'Content' },
    });
    const body = wrapper.find('.card__body');
    expect(body.exists()).toBe(true);
    expect(body.text()).toBe('Content');
  });

  it.each(ALL_PADDINGS)('mounts with padding="%s" without errors', (padding) => {
    expect(() =>
      mount(Card, {
        props: { padding },
        slots: { default: 'x' },
      }),
    ).not.toThrow();
  });

  it.each(ALL_SHADOWS)('mounts with shadow="%s" without errors', (shadow) => {
    expect(() =>
      mount(Card, {
        props: { shadow },
        slots: { default: 'x' },
      }),
    ).not.toThrow();
  });
});
