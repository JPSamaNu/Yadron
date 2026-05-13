<!--
  Root component (task 10.7).

  Picks the correct layout shell based on `route.meta.layout`:
    - `app`  → `AppLayout` (authenticated screens)
    - `auth` → `AuthLayout` (anonymous screens)
    - undefined / anything else → `AuthLayout` (used by /403, /404,
      /500 and any view that omits the meta — safer default because
      it assumes the visitor is not yet authenticated).

  The layout component itself renders `<router-view />` in its main
  slot, so App.vue only has to resolve which shell to mount. Using
  `<component :is="...">` means the shell swaps on navigation without
  us having to nest `<router-view>` instances.
-->

<template>
  <component :is="layoutComponent" />
</template>

<script setup lang="ts">
import { computed, type Component } from 'vue';
import { useRoute } from 'vue-router';

import AppLayout from '@/layouts/AppLayout.vue';
import AuthLayout from '@/layouts/AuthLayout.vue';

const route = useRoute();

const layoutComponent = computed<Component>(() => {
  return route.meta.layout === 'app' ? AppLayout : AuthLayout;
});
</script>
