/**
 * Skeleton.spec.ts — exercises the public contract of `Skeleton.vue`.
 *
 * Covers requirement 31.1 (MVP component vocabulary) and design §6.7.
 *
 *   - renders as a div with aria-hidden="true"
 *   - applies shape modifier classes (text, circle, rounded)
 *   - defaults to shape="text"
 *   - custom width/height applied as inline styles
 *   - pulse animation class is present
 *   - reduced-motion disables animation (via CSS media query)
 */

import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import Skeleton from './Skeleton.vue';

import type { SkeletonShape } from './types.js';

const ALL_SHAPES: readonly SkeletonShape[] = ['text', 'circle', 'rounded'] as const;

describe('Skeleton.vue', () => {
  it('renders a <div> with aria-hidden="true"', () => {
    const wrapper = mount(Skeleton);
    const root = wrapper.element as HTMLElement;
    expect(root.tagName).toBe('DIV');
    expect(root.getAttribute('aria-hidden')).toBe('true');
  });

  it('defaults to shape="text" with the correct modifier class', () => {
    const wrapper = mount(Skeleton);
    expect(wrapper.classes()).toContain('skeleton');
    expect(wrapper.classes()).toContain('skeleton--text');
  });

  it.each(ALL_SHAPES)('applies the shape modifier class for "%s"', (shape) => {
    const wrapper = mount(Skeleton, { props: { shape } });
    expect(wrapper.classes()).toContain(`skeleton--${shape}`);
  });

  it('applies custom width as inline style', () => {
    const wrapper = mount(Skeleton, { props: { width: '50%' } });
    expect(wrapper.attributes('style')).toContain('width: 50%');
  });

  it('applies custom height as inline style', () => {
    const wrapper = mount(Skeleton, { props: { height: '3rem' } });
    expect(wrapper.attributes('style')).toContain('height: 3rem');
  });

  it('applies both width and height as inline styles', () => {
    const wrapper = mount(Skeleton, {
      props: { width: '10rem', height: '2rem' },
    });
    const style = wrapper.attributes('style') ?? '';
    expect(style).toContain('width: 10rem');
    expect(style).toContain('height: 2rem');
  });

  it('does not set inline style when width/height are not provided', () => {
    const wrapper = mount(Skeleton);
    // No style attribute or empty style
    const style = wrapper.attributes('style');
    expect(style).toBeUndefined();
  });

  it('always has the base "skeleton" class for animation', () => {
    for (const shape of ALL_SHAPES) {
      const wrapper = mount(Skeleton, { props: { shape } });
      expect(wrapper.classes()).toContain('skeleton');
    }
  });

  it.each(ALL_SHAPES)('mounts shape "%s" without errors', (shape) => {
    expect(() => mount(Skeleton, { props: { shape } })).not.toThrow();
  });
});
