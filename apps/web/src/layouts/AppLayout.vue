<!--
  AppLayout — shell for authenticated screens (task 10.7).

  Structure:
    - Top nav bar: Yadron wordmark + user menu (displayName, logout).
    - Left sidebar: router-link entries for Dashboard / Quotes /
      Shipments. Permission-gated links are rendered only when the
      permissions store reports ALLOW for the backing permission code.
      (Dashboard is visible to every authenticated user.)
    - Main content area: renders `<router-view />`.

  Responsive behaviour:
    - ≥ 900px: sidebar sits flush on the left at 240px wide.
    - < 900px: sidebar collapses into an off-canvas drawer toggled by
      a hamburger button in the nav bar. Drawer state is local to the
      component so no global store coupling is introduced.

  Styles stay minimal / literal; tokenization lands in task 11.1.
-->

<template>
  <div class="app-layout" :class="{ 'app-layout--drawer-open': drawerOpen }">
    <header class="app-layout__nav" role="banner">
      <button
        type="button"
        class="app-layout__burger"
        :aria-label="drawerOpen ? t('navigation.closeSidebar') : t('navigation.openSidebar')"
        :aria-expanded="drawerOpen"
        data-testid="sidebar-toggle"
        @click="toggleDrawer"
      >
        <span aria-hidden="true">☰</span>
      </button>

      <router-link
        :to="{ name: 'dashboard' }"
        class="app-layout__brand"
        data-testid="app-brand"
      >
        {{ t('navigation.brand') }}
      </router-link>

      <div class="app-layout__user" role="group" :aria-label="t('navigation.userMenu')">
        <span class="app-layout__user-name" data-testid="user-name">
          {{ displayName }}
        </span>
        <button
          type="button"
          class="app-layout__logout"
          data-testid="logout-button"
          :disabled="loggingOut"
          @click="onLogout"
        >
          {{ t('navigation.logout') }}
        </button>
      </div>
    </header>

    <aside
      class="app-layout__sidebar"
      :class="{ 'app-layout__sidebar--open': drawerOpen }"
      role="navigation"
      :aria-label="t('navigation.userMenu')"
    >
      <nav class="app-layout__nav-list">
        <router-link
          :to="{ name: 'dashboard' }"
          class="app-layout__nav-link"
          data-testid="nav-dashboard"
          @click="closeDrawer"
        >
          {{ t('navigation.dashboard') }}
        </router-link>
        <router-link
          v-if="canViewQuotes"
          :to="{ name: 'quotes' }"
          class="app-layout__nav-link"
          data-testid="nav-quotes"
          @click="closeDrawer"
        >
          {{ t('navigation.quotes') }}
        </router-link>
        <router-link
          v-if="canViewShipments"
          :to="{ name: 'shipments' }"
          class="app-layout__nav-link"
          data-testid="nav-shipments"
          @click="closeDrawer"
        >
          {{ t('navigation.shipments') }}
        </router-link>
      </nav>
    </aside>

    <button
      v-if="drawerOpen"
      type="button"
      class="app-layout__scrim"
      :aria-label="t('navigation.closeSidebar')"
      @click="closeDrawer"
    ></button>

    <main class="app-layout__main" role="main">
      <router-view />
    </main>
  </div>
</template>

<script setup lang="ts">
/**
 * Composition:
 *   - `useAuthStore().logout()` clears the session, then the router
 *     sends the user back to `/login`.
 *   - `useCan` drives sidebar-link visibility. Permission codes mirror
 *     the `requiredPermission` meta on each gated route, so sidebar
 *     visibility and the router guard never disagree.
 */
import { ref, computed } from 'vue';
import { useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';

import { useCan } from '@/composables/useCan';
import { useAuthStore } from '@/stores/auth.store';

const { t } = useI18n();
const router = useRouter();
const auth = useAuthStore();

const canViewQuotes = useCan('shipment.quote.create');
const canViewShipments = useCan('shipment.label.read');

const drawerOpen = ref(false);
const loggingOut = ref(false);

const displayName = computed<string>(() => {
  // `UserContext` carries only userId/accountId today; the display
  // name will land in a follow-up store field. Fall back to the
  // userId prefix so the slot is never empty during the interim.
  if (auth.userId !== null && auth.userId.length > 0) {
    return auth.userId;
  }
  return '';
});

function toggleDrawer(): void {
  drawerOpen.value = !drawerOpen.value;
}

function closeDrawer(): void {
  drawerOpen.value = false;
}

async function onLogout(): Promise<void> {
  if (loggingOut.value) return;
  loggingOut.value = true;
  try {
    await auth.logout();
    await router.push({ name: 'login' });
  } finally {
    loggingOut.value = false;
  }
}
</script>

<style scoped>
.app-layout {
  min-height: 100vh;
  display: grid;
  grid-template-columns: 240px 1fr;
  grid-template-rows: 56px 1fr;
  grid-template-areas:
    'nav nav'
    'sidebar main';
  background-color: #f7f7f7;
  color: #1a1a1a;
}

.app-layout__nav {
  grid-area: nav;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0 1rem;
  background-color: #ffffff;
  border-bottom: 1px solid #e5e5e5;
  box-shadow: 0 1px 0 rgba(0, 0, 0, 0.02);
}

.app-layout__burger {
  display: none;
  background: transparent;
  border: none;
  font-size: 1.25rem;
  cursor: pointer;
  padding: 0.25rem 0.5rem;
  color: #1a1a1a;
}

.app-layout__brand {
  font-weight: 700;
  font-size: 1.125rem;
  color: #f25a1c;
  text-decoration: none;
}

.app-layout__user {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.app-layout__user-name {
  font-size: 0.9rem;
  color: #333333;
}

.app-layout__logout {
  background: transparent;
  border: 1px solid #f25a1c;
  color: #f25a1c;
  border-radius: 6px;
  padding: 0.25rem 0.75rem;
  cursor: pointer;
  font-size: 0.875rem;
}

.app-layout__logout:hover:not(:disabled) {
  background-color: #f25a1c;
  color: #ffffff;
}

.app-layout__logout:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.app-layout__sidebar {
  grid-area: sidebar;
  background-color: #ffffff;
  border-right: 1px solid #e5e5e5;
  padding: 1rem 0.5rem;
  box-sizing: border-box;
}

.app-layout__nav-list {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.app-layout__nav-link {
  display: block;
  padding: 0.5rem 0.75rem;
  color: #1a1a1a;
  text-decoration: none;
  border-radius: 6px;
  font-size: 0.95rem;
}

.app-layout__nav-link:hover {
  background-color: #fff1ea;
  color: #f25a1c;
}

.app-layout__nav-link.router-link-active,
.app-layout__nav-link.router-link-exact-active {
  background-color: #fde3d3;
  color: #f25a1c;
  font-weight: 600;
}

.app-layout__main {
  grid-area: main;
  padding: 1.5rem;
  overflow-y: auto;
}

.app-layout__scrim {
  display: none;
  position: fixed;
  top: 56px;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(15, 23, 42, 0.4);
  border: none;
  padding: 0;
  cursor: pointer;
  z-index: 1;
}

@media (max-width: 900px) {
  .app-layout {
    grid-template-columns: 1fr;
    grid-template-areas:
      'nav'
      'main';
  }

  .app-layout__burger {
    display: inline-flex;
  }

  .app-layout__sidebar {
    position: fixed;
    top: 56px;
    left: 0;
    bottom: 0;
    width: 240px;
    transform: translateX(-100%);
    transition: transform 0.2s ease-out;
    z-index: 2;
  }

  .app-layout__sidebar--open {
    transform: translateX(0);
  }

  .app-layout--drawer-open .app-layout__scrim {
    display: block;
  }
}
</style>
