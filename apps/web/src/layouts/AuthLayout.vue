<!--
  AuthLayout — shell for unauthenticated screens (task 10.7).

  Renders a centered card on a neutral background so the login,
  register, forgot-password, reset-password, verify-email, and the
  error routes (403/404/500) share a single visual rhythm. The card
  exposes a single `<router-view />` slot; the active view owns its
  own title/fields.

  Yadron brand notes:
    - Persimmon `#F25A1C` is the primary accent (design §8 palette).
    - The header uses the short wordmark "Yadron" in bold — swapped
      for the real SVG logo once asset sourcing lands.

  Styling is intentionally minimal (inline + a single scoped block);
  the design-system token layer in task 11.1 + 11.6 will replace the
  literal colors with `var(--color-primary-500)` etc.
-->

<template>
  <main class="auth-layout" role="main">
    <div class="auth-layout__card" role="region" aria-labelledby="auth-layout-brand">
      <header class="auth-layout__header">
        <p id="auth-layout-brand" class="auth-layout__brand" data-testid="auth-brand">
          {{ t('auth.brand') }}
        </p>
      </header>
      <div class="auth-layout__content">
        <router-view />
      </div>
    </div>
  </main>
</template>

<script setup lang="ts">
/**
 * Uses the shared `vue-i18n` composer via `useI18n()`. The brand string
 * is the only surface-level string this shell renders — every other
 * label lives in the view embedded through `<router-view />`.
 */
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
</script>

<style scoped>
.auth-layout {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.5rem;
  background-color: #f7f7f7;
}

.auth-layout__card {
  width: 100%;
  max-width: 420px;
  background-color: #ffffff;
  border-radius: 12px;
  box-shadow: 0 2px 12px rgba(15, 23, 42, 0.08);
  padding: 2rem;
  box-sizing: border-box;
  border-top: 4px solid #f25a1c;
}

.auth-layout__header {
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 1.5rem;
}

.auth-layout__brand {
  font-weight: 700;
  font-size: 1.5rem;
  letter-spacing: 0.02em;
  color: #f25a1c;
  margin: 0;
}

.auth-layout__content {
  display: block;
}

@media (max-width: 480px) {
  .auth-layout {
    padding: 0.75rem;
  }

  .auth-layout__card {
    padding: 1.5rem;
  }
}
</style>
