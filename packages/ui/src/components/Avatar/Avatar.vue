<script setup lang="ts">
  /**
   * Avatar.vue — user avatar with image/initials fallback and optional
   * status indicator (design §6.7, requirement 31.1).
   *
   * Used in the app header, account switcher, and user lists.
   *
   * Behavior:
   *   - When `src` is provided and loads successfully, renders an `<img>`.
   *   - When `src` is absent or fails to load, renders initials derived
   *     from the `name` prop (first letter of first + last word).
   *   - Always circular via `border-radius: var(--radius-full)`.
   *   - Optional `status` prop renders a small colored dot at the
   *     bottom-right corner indicating online presence.
   *
   * Styling uses design tokens exclusively:
   *   - `--color-surface-muted` for the fallback background
   *   - `--color-text-secondary` for initials text
   *   - `--color-feedback-success-fg` for online dot
   *   - `--color-feedback-error-fg` for busy dot
   *   - `--color-text-disabled` for offline dot
   */
  import { computed, ref } from 'vue';

  import type { AvatarProps } from './types.js';

  const props = withDefaults(defineProps<AvatarProps>(), {
    src: undefined,
    name: undefined,
    alt: undefined,
    size: 'md',
    status: undefined,
  });

  const imgFailed = ref(false);

  const showImage = computed(() => props.src && !imgFailed.value);

  const initials = computed(() => {
    if (!props.name) return '';
    const parts = props.name.trim().split(/\s+/);
    if (parts.length === 0) return '';
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  });

  const altText = computed(() => props.alt ?? props.name ?? '');

  const classes = computed(() => [
    'avatar',
    `avatar--${props.size}`,
  ]);

  function onImgError() {
    imgFailed.value = true;
  }
</script>

<template>
  <span :class="classes" role="img" :aria-label="altText">
    <img
      v-if="showImage"
      :src="src"
      :alt="altText"
      class="avatar__img"
      @error="onImgError"
    />
    <span v-else class="avatar__initials" aria-hidden="true">
      {{ initials }}
    </span>
    <span
      v-if="status"
      :class="['avatar__status', `avatar__status--${status}`]"
      aria-hidden="true"
    />
  </span>
</template>

<style scoped>
  .avatar {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--radius-full);
    background-color: var(--color-surface-muted);
    overflow: hidden;
    flex-shrink: 0;
  }

  /* ── sizes ─────────────────────────────────────────────────────────── */

  .avatar--sm {
    width: 1.5rem;   /* 24px */
    height: 1.5rem;
    font-size: var(--font-size-xs);
  }

  .avatar--md {
    width: 2rem;     /* 32px */
    height: 2rem;
    font-size: var(--font-size-sm);
  }

  .avatar--lg {
    width: 2.5rem;   /* 40px */
    height: 2.5rem;
    font-size: var(--font-size-base);
  }

  .avatar--xl {
    width: 3rem;     /* 48px */
    height: 3rem;
    font-size: var(--font-size-lg);
  }

  /* ── image ─────────────────────────────────────────────────────────── */

  .avatar__img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: var(--radius-full);
  }

  /* ── initials fallback ─────────────────────────────────────────────── */

  .avatar__initials {
    font-family: var(--font-family-sans);
    font-weight: var(--font-weight-medium);
    color: var(--color-text-secondary);
    line-height: 1;
    user-select: none;
  }

  /* ── status dot ────────────────────────────────────────────────────── */

  .avatar__status {
    position: absolute;
    bottom: 0;
    right: 0;
    width: 0.5rem;   /* 8px */
    height: 0.5rem;
    border-radius: var(--radius-full);
    border: 2px solid var(--color-surface-base);
    box-sizing: content-box;
  }

  .avatar__status--online {
    background-color: var(--color-feedback-success-fg);
  }

  .avatar__status--offline {
    background-color: var(--color-text-disabled);
  }

  .avatar__status--busy {
    background-color: var(--color-feedback-error-fg);
  }
</style>
