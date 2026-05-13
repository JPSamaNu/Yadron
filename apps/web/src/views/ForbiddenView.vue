<!--
  403 view rendered when the permission guard denies a navigation
  (task 23.4).

  Uses i18n keys from `errors.forbidden.*` so the message is
  localized. Provides a "back to dashboard" affordance per
  requirement 39.1.
-->
<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';

const { t } = useI18n();
const router = useRouter();

function goToDashboard(): void {
  router.push({ name: 'dashboard' });
}
</script>

<template>
  <section class="error-view" aria-labelledby="forbidden-title">
    <h1 id="forbidden-title" class="error-view__title">
      403
    </h1>
    <h2 class="error-view__subtitle">{{ t('errors.forbidden.title') }}</h2>
    <p class="error-view__message">{{ t('errors.forbidden.message') }}</p>
    <button
      class="error-view__action"
      type="button"
      @click="goToDashboard"
    >
      {{ t('errors.forbidden.backToDashboard') }}
    </button>
  </section>
</template>

<style scoped>
.error-view {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 60vh;
  text-align: center;
  padding: var(--space-6, 24px);
}

.error-view__title {
  font-size: 4rem;
  font-weight: 700;
  color: var(--color-neutral-300, #ccc);
  margin: 0;
  line-height: 1;
}

.error-view__subtitle {
  font-size: 1.5rem;
  font-weight: 600;
  margin: var(--space-2, 8px) 0;
}

.error-view__message {
  max-width: 28rem;
  color: var(--color-neutral-500, #666);
  margin: var(--space-2, 8px) 0 var(--space-4, 16px);
}

.error-view__action {
  padding: var(--space-2, 8px) var(--space-4, 16px);
  border-radius: var(--radius-md, 6px);
  border: 1px solid var(--color-primary-500, #2563eb);
  background: var(--color-primary-500, #2563eb);
  color: #fff;
  font-weight: 500;
  cursor: pointer;
}

.error-view__action:hover {
  opacity: 0.9;
}
</style>
