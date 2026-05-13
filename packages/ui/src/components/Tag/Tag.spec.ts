/**
 * Tag.spec.ts — exercises the public contract of `Tag.vue`.
 *
 * Covers requirement 31.1 (MVP component vocabulary) and design §6.7.
 *
 *   - default slot renders inside the tag
 *   - `variant` applies the correct modifier class
 *   - `size` applies as documented
 *   - `removable` renders a close button with aria-label
 *   - the close button emits the `remove` event
 *   - every variant mounts without errors
 */

import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import Tag from './Tag.vue';
import type { TagVariant } from './types';

const ALL_VARIANTS: readonly TagVariant[] = [
  'default',
  'primary',
  'success',
  'warning',
  'error',
] as const;

describe('Tag.vue', () => {
  it('renders default slot content inside a <span class="tag">', () => {
    const wrapper = mount(Tag, {
      slots: { default: 'Envío nacional' },
    });
    const root = wrapper.element as HTMLElement;
    expect(root.tagName).toBe('SPAN');
    expect(root.classList.contains('tag')).toBe(true);
    expect(wrapper.text()).toBe('Envío nacional');
  });

  it('defaults to variant="default", size="md", removable=false', () => {
    const wrapper = mount(Tag, { slots: { default: 'x' } });
    const classes = wrapper.classes();
    expect(classes).toContain('tag--default');
    expect(classes).toContain('tag--size-md');
    expect(wrapper.find('.tag__remove').exists()).toBe(false);
  });

  it.each(ALL_VARIANTS)('applies the variant modifier class for "%s"', (variant) => {
    const wrapper = mount(Tag, {
      props: { variant },
      slots: { default: variant },
    });
    expect(wrapper.classes()).toContain(`tag--${variant}`);
  });

  it.each(['sm', 'md'] as const)('applies the size modifier class for "%s"', (size) => {
    const wrapper = mount(Tag, {
      props: { size },
      slots: { default: 'x' },
    });
    expect(wrapper.classes()).toContain(`tag--size-${size}`);
  });

  it('renders a remove button with aria-label when removable is true', () => {
    const wrapper = mount(Tag, {
      props: { removable: true },
      slots: { default: 'Filtro activo' },
    });
    const removeBtn = wrapper.find('.tag__remove');
    expect(removeBtn.exists()).toBe(true);
    expect(removeBtn.attributes('aria-label')).toBe('Remove');
    expect(removeBtn.attributes('type')).toBe('button');
  });

  it('does not render the remove button when removable is false', () => {
    const wrapper = mount(Tag, {
      props: { removable: false },
      slots: { default: 'x' },
    });
    expect(wrapper.find('.tag__remove').exists()).toBe(false);
  });

  it('emits "remove" event when the remove button is clicked', async () => {
    const wrapper = mount(Tag, {
      props: { removable: true },
      slots: { default: 'Eliminar' },
    });
    await wrapper.find('.tag__remove').trigger('click');
    expect(wrapper.emitted('remove')).toHaveLength(1);
  });

  it.each(ALL_VARIANTS)('mounts variant "%s" without errors', (variant) => {
    expect(() =>
      mount(Tag, {
        props: { variant },
        slots: { default: variant },
      }),
    ).not.toThrow();
  });

  it.each(ALL_VARIANTS)(
    'mounts variant "%s" with removable without errors',
    (variant) => {
      expect(() =>
        mount(Tag, {
          props: { variant, removable: true },
          slots: { default: variant },
        }),
      ).not.toThrow();
    },
  );
});
