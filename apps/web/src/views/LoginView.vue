<!--
  Login view (task 10.8).

  Flow:
    - Form collects email + password (and, once the first attempt
      surfaces MFA_REQUIRED, a 6-digit TOTP code).
    - Submit calls `useAuthStore().login(email, password, totp?)` and
      branches on the typed `LoginResult`:
        * 'ok'           → redirect to `/app/dashboard` (or the
                           `?redirect=` query if set by the guard).
        * 'mfa_required' → swap to the MFA step, re-prompt.
        * 'error'        → render an i18n-keyed message via
                           `auth.login.errors.<code>`, with a generic
                           fallback for unknown codes.

  Styling is minimal; design-system polishing is task 11.x.
-->

<template>
  <section class="login-view" aria-labelledby="login-title">
    <header class="login-view__header">
      <h1 id="login-title" class="login-view__title">
        {{ mfaRequired ? t('auth.login.mfaTitle') : t('auth.login.title') }}
      </h1>
      <p class="login-view__subtitle">
        {{ mfaRequired ? t('auth.login.mfaHint') : t('auth.login.subtitle') }}
      </p>
    </header>

    <form class="login-view__form" novalidate @submit.prevent="onSubmit">
      <label class="login-view__field">
        <span class="login-view__label">{{ t('auth.login.emailLabel') }}</span>
        <input
          v-model="email"
          type="email"
          name="email"
          autocomplete="email"
          required
          :placeholder="t('auth.login.emailPlaceholder')"
          :disabled="submitting || mfaRequired"
          data-testid="login-email"
        />
      </label>

      <label class="login-view__field">
        <span class="login-view__label">{{ t('auth.login.passwordLabel') }}</span>
        <input
          v-model="password"
          type="password"
          name="password"
          autocomplete="current-password"
          required
          :disabled="submitting || mfaRequired"
          data-testid="login-password"
        />
      </label>

      <label v-if="mfaRequired" class="login-view__field">
        <span class="login-view__label">{{ t('auth.login.mfaCodeLabel') }}</span>
        <input
          v-model="totpToken"
          type="text"
          name="totpToken"
          inputmode="numeric"
          pattern="[0-9]*"
          autocomplete="one-time-code"
          maxlength="6"
          required
          :disabled="submitting"
          data-testid="login-totp"
        />
      </label>

      <p
        v-if="errorMessage !== ''"
        class="login-view__error"
        role="alert"
        data-testid="login-error"
      >
        {{ errorMessage }}
      </p>

      <button
        type="submit"
        class="login-view__submit"
        :disabled="submitting"
        data-testid="login-submit"
      >
        {{ submitting ? t('auth.login.submitting') : t('auth.login.submit') }}
      </button>
    </form>

    <footer class="login-view__footer">
      <router-link :to="{ name: 'forgot-password' }" data-testid="login-forgot">
        {{ t('auth.login.forgotPassword') }}
      </router-link>
      <p class="login-view__signup">
        <span>{{ t('auth.login.noAccount') }}</span>
        <router-link :to="{ name: 'register' }" data-testid="login-register">
          {{ t('auth.login.signUp') }}
        </router-link>
      </p>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';

import { useAuthStore } from '@/stores/auth.store';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

const email = ref('');
const password = ref('');
const totpToken = ref('');
const mfaRequired = ref(false);
const submitting = ref(false);
const errorCode = ref<string>('');

/**
 * Known error codes from `POST /auth/login` map into the dedicated
 * key set under `auth.login.errors.*`. Anything else falls back to
 * the generic `default` message so users see *some* localized text
 * even when the backend introduces a new code before the FE ships a
 * matching translation.
 */
const errorMessage = computed<string>(() => {
  if (errorCode.value === '') return '';
  switch (errorCode.value) {
    case 'AUTH_INVALID_CREDENTIALS':
      return t('auth.login.errors.invalidCredentials');
    case 'AUTH_ACCOUNT_LOCKED':
      return t('auth.login.errors.accountLocked');
    case 'AUTH_MFA_INVALID':
      return t('auth.login.errors.mfaInvalid');
    case 'AUTH_EMAIL_NOT_VERIFIED':
      return t('auth.login.errors.emailNotVerified');
    default:
      return t('auth.login.errors.default');
  }
});

/**
 * Resolve where to bounce after a successful login. The router guard
 * forwards the original target in `?redirect=` when an anonymous user
 * hits a protected route; we honor that query so the post-login hop
 * lands exactly where the user asked to go.
 */
function resolveRedirect(): string {
  const raw = route.query['redirect'];
  if (typeof raw === 'string' && raw.startsWith('/')) {
    return raw;
  }
  return '/app/dashboard';
}

async function onSubmit(): Promise<void> {
  if (submitting.value) return;
  submitting.value = true;
  errorCode.value = '';

  try {
    const totp = mfaRequired.value ? totpToken.value.trim() : undefined;
    const result = await auth.login(
      email.value.trim(),
      password.value,
      totp !== undefined && totp.length > 0 ? totp : undefined,
    );

    switch (result.status) {
      case 'ok':
        await router.push(resolveRedirect());
        return;
      case 'mfa_required':
        mfaRequired.value = true;
        totpToken.value = '';
        return;
      case 'error':
        errorCode.value = result.code;
        return;
    }
  } finally {
    submitting.value = false;
  }
}
</script>

<style scoped>
.login-view {
  display: block;
}

.login-view__header {
  text-align: center;
  margin-bottom: 1.5rem;
}

.login-view__title {
  font-size: 1.5rem;
  margin: 0 0 0.5rem;
  color: #1a1a1a;
}

.login-view__subtitle {
  margin: 0;
  color: #555555;
  font-size: 0.95rem;
}

.login-view__form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.login-view__field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.login-view__label {
  font-size: 0.875rem;
  color: #333333;
  font-weight: 500;
}

.login-view__field input {
  border: 1px solid #cccccc;
  border-radius: 6px;
  padding: 0.55rem 0.75rem;
  font-size: 1rem;
  background-color: #ffffff;
}

.login-view__field input:focus {
  outline: 2px solid #f25a1c;
  outline-offset: 1px;
  border-color: #f25a1c;
}

.login-view__field input:disabled {
  background-color: #f3f3f3;
}

.login-view__error {
  color: #b91c1c;
  background-color: #fef2f2;
  border: 1px solid #fecaca;
  border-radius: 6px;
  padding: 0.5rem 0.75rem;
  margin: 0;
  font-size: 0.9rem;
}

.login-view__submit {
  background-color: #f25a1c;
  color: #ffffff;
  border: none;
  border-radius: 6px;
  padding: 0.65rem 1rem;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  margin-top: 0.5rem;
}

.login-view__submit:hover:not(:disabled) {
  background-color: #d94a11;
}

.login-view__submit:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.login-view__footer {
  margin-top: 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  align-items: center;
  font-size: 0.9rem;
}

.login-view__footer a {
  color: #f25a1c;
  text-decoration: none;
}

.login-view__footer a:hover {
  text-decoration: underline;
}

.login-view__signup {
  margin: 0;
  display: flex;
  gap: 0.35rem;
  color: #555555;
}
</style>
