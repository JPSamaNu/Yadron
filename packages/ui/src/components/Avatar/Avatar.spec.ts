/**
 * Avatar.spec.ts — exercises the public contract of `Avatar.vue`.
 *
 * Covers requirement 31.1 (MVP component vocabulary) and design §6.7.
 *
 *   - image rendering when src is provided
 *   - fallback initials when image is absent or fails
 *   - all four sizes apply the correct modifier class
 *   - status dot renders with correct variant class
 *   - alt text / aria-label for accessibility
 */

import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import Avatar from './Avatar.vue';

import type { AvatarSize, AvatarStatus } from './types.js';

const ALL_SIZES: readonly AvatarSize[] = ['sm', 'md', 'lg', 'xl'] as const;
const ALL_STATUSES: readonly AvatarStatus[] = ['online', 'offline', 'busy'] as const;

describe('Avatar.vue', () => {
  describe('image rendering', () => {
    it('renders an <img> when src is provided', () => {
      const wrapper = mount(Avatar, {
        props: { src: 'https://example.com/photo.jpg', name: 'Carlos Mendoza' },
      });
      const img = wrapper.find('img');
      expect(img.exists()).toBe(true);
      expect(img.attributes('src')).toBe('https://example.com/photo.jpg');
    });

    it('sets alt attribute on the image from alt prop', () => {
      const wrapper = mount(Avatar, {
        props: { src: 'https://example.com/photo.jpg', alt: 'User photo' },
      });
      expect(wrapper.find('img').attributes('alt')).toBe('User photo');
    });

    it('falls back alt to name when alt prop is not provided', () => {
      const wrapper = mount(Avatar, {
        props: { src: 'https://example.com/photo.jpg', name: 'Carlos Mendoza' },
      });
      expect(wrapper.find('img').attributes('alt')).toBe('Carlos Mendoza');
    });

    it('shows initials when image fails to load', async () => {
      const wrapper = mount(Avatar, {
        props: { src: 'https://example.com/broken.jpg', name: 'Carlos Mendoza' },
      });
      // Simulate image error
      await wrapper.find('img').trigger('error');
      expect(wrapper.find('img').exists()).toBe(false);
      expect(wrapper.find('.avatar__initials').text()).toBe('CM');
    });
  });

  describe('initials fallback', () => {
    it('derives initials from first and last name', () => {
      const wrapper = mount(Avatar, {
        props: { name: 'Carlos Mendoza' },
      });
      expect(wrapper.find('.avatar__initials').text()).toBe('CM');
    });

    it('uses first letter only for single-word names', () => {
      const wrapper = mount(Avatar, {
        props: { name: 'Carlos' },
      });
      expect(wrapper.find('.avatar__initials').text()).toBe('C');
    });

    it('uses first and last word for multi-word names', () => {
      const wrapper = mount(Avatar, {
        props: { name: 'Ana García López' },
      });
      expect(wrapper.find('.avatar__initials').text()).toBe('AL');
    });

    it('renders empty initials when name is not provided', () => {
      const wrapper = mount(Avatar);
      expect(wrapper.find('.avatar__initials').text()).toBe('');
    });

    it('uppercases initials', () => {
      const wrapper = mount(Avatar, {
        props: { name: 'carlos mendoza' },
      });
      expect(wrapper.find('.avatar__initials').text()).toBe('CM');
    });

    it('marks initials as aria-hidden', () => {
      const wrapper = mount(Avatar, {
        props: { name: 'Carlos Mendoza' },
      });
      expect(wrapper.find('.avatar__initials').attributes('aria-hidden')).toBe('true');
    });
  });

  describe('sizes', () => {
    it.each(ALL_SIZES)('applies the size modifier class for "%s"', (size) => {
      const wrapper = mount(Avatar, {
        props: { size, name: 'Test' },
      });
      expect(wrapper.classes()).toContain(`avatar--${size}`);
    });

    it('defaults to size="md"', () => {
      const wrapper = mount(Avatar, {
        props: { name: 'Test' },
      });
      expect(wrapper.classes()).toContain('avatar--md');
    });
  });

  describe('status dot', () => {
    it.each(ALL_STATUSES)('renders status dot with class for "%s"', (status) => {
      const wrapper = mount(Avatar, {
        props: { status, name: 'Test' },
      });
      const dot = wrapper.find('.avatar__status');
      expect(dot.exists()).toBe(true);
      expect(dot.classes()).toContain(`avatar__status--${status}`);
    });

    it('does not render status dot when status is not provided', () => {
      const wrapper = mount(Avatar, {
        props: { name: 'Test' },
      });
      expect(wrapper.find('.avatar__status').exists()).toBe(false);
    });

    it('marks status dot as aria-hidden', () => {
      const wrapper = mount(Avatar, {
        props: { status: 'online', name: 'Test' },
      });
      expect(wrapper.find('.avatar__status').attributes('aria-hidden')).toBe('true');
    });
  });

  describe('accessibility', () => {
    it('has role="img" on the root element', () => {
      const wrapper = mount(Avatar, {
        props: { name: 'Carlos Mendoza' },
      });
      expect(wrapper.attributes('role')).toBe('img');
    });

    it('sets aria-label from name when alt is not provided', () => {
      const wrapper = mount(Avatar, {
        props: { name: 'Carlos Mendoza' },
      });
      expect(wrapper.attributes('aria-label')).toBe('Carlos Mendoza');
    });

    it('sets aria-label from alt prop when provided', () => {
      const wrapper = mount(Avatar, {
        props: { name: 'Carlos Mendoza', alt: 'Avatar de Carlos' },
      });
      expect(wrapper.attributes('aria-label')).toBe('Avatar de Carlos');
    });
  });
});
