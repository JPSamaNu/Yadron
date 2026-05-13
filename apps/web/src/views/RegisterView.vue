<!--
  Register view (task 10.8).

  Flow:
    - Form: email, password, confirmPassword, displayName, countryCode
      (dropdown with MX default, US placeholder — matches the API's
      ISO-3166 alpha-2 constraint).
    - Client-side validation mirrors the zod schema server-side so the
      user gets instant feedback: email format, password min 8 chars,
      passwords match, displayName non-empty.
    - Submit POSTs `/auth/register` via the shared `api` client. On
      success the view swaps into a "check your email" state inline
      (no new route). On 409 `AUTH_EMAIL_ALREADY_REGISTERED` it swaps
      into an "already registered, log in" state with a link to /login.

  Inline state swap keeps the route table unchanged and lets the
  browser back-button return to the form untouched — the design-
  system polish in task 11.x can replace the raw `<section>` with a
  `Stepper` later.
-->

<template>
  <!-- Success: verification email sent. -->
  <section
    v-if="view === 'check-email'"
    class="register-view"
    aria-labelledby="register-check-email-title"
    data-testid="register-check-email"
  >
    <header class="register-view__header">
      <h1 id="register-check-email-title" class="register-view__title">
        {{ t('auth.register.checkEmail.title') }}
      </h1>
      <p class="register-view__subtitle">
        {{ t('auth.register.checkEmail.message', { email: submittedEmail }) }}
      </p>
    </header>
    <router-link
      :to="{ name: 'login' }"
      class="register-view__link-button"
      data-testid="register-check-email-login"
    >
      {{ t('auth.register.checkEmail.backToLogin') }}
    </router-link>
  </section>

  <!-- Conflict: email already registered. -->
  <section
    v-else-if="view === 'already-registered'"
    class="register-view"
    aria-labelledby="register-already-title"
    data-testid="register-already-registered"
  >
    <header class="register-view__header">
      <h1 id="register-already-title" class="register-view__title">
        {{ t('auth.register.alreadyRegistered.title') }}
      </h1>
      <p class="register-view__subtitle">
        {{ t('auth.register.alreadyRegistered.message', { email: submittedEmail }) }}
      </p>
    </header>
    <router-link
      :to="{ name: 'login' }"
      class="register-view__link-button"
      data-testid="register-already-login"
    >
      {{ t('auth.register.alreadyRegistered.loginLink') }}
    </router-link>
  </section>

  <!-- Default: the registration form. -->
  <section
    v-else
    class="register-view"
    aria-labelledby="register-title"
    data-testid="register-form"
  >
    <header class="register-view__header">
      <h1 id="register-title" class="register-view__title">
        {{ t('auth.register.title') }}
      </h1>
      <p class="register-view__subtitle">{{ t('auth.register.subtitle') }}</p>
    </header>

    <form class="register-view__form" novalidate @submit.prevent="onSubmit">
      <label class="register-view__field">
        <span class="register-view__label">{{ t('auth.register.displayNameLabel') }}</span>
        <input
          v-model="displayName"
          type="text"
          name="displayName"
          autocomplete="organization"
          required
          :placeholder="t('auth.register.displayNamePlaceholder')"
          :disabled="submitting"
          data-testid="register-display-name"
        />
      </label>

      <label class="register-view__field">
        <span class="register-view__label">{{ t('auth.register.emailLabel') }}</span>
        <input
          v-model="email"
          type="email"
          name="email"
          autocomplete="email"
          required
          :disabled="submitting"
          data-testid="register-email"
        />
      </label>

      <label class="register-view__field">
        <span class="register-view__label">{{ t('auth.register.passwordLabel') }}</span>
        <input
          v-model="password"
          type="password"
          name="password"
          autocomplete="new-password"
          required
          :disabled="submitting"
          data-testid="register-password"
        />
        <small class="register-view__hint">{{ t('auth.register.passwordHint') }}</small>
      </label>

      <label class="register-view__field">
        <span class="register-view__label">{{ t('auth.register.passwordConfirmLabel') }}</span>
        <input
          v-model="passwordConfirm"
          type="password"
          name="passwordConfirm"
          autocomplete="new-password"
          required
          :disabled="submitting"
          data-testid="register-password-confirm"
        />
      </label>

      <label class="register-view__field">
        <span class="register-view__label">{{ t('auth.register.countryLabel') }}</span>
        <select
          v-model="countryCode"
          name="countryCode"
          :disabled="submitting"
          data-testid="register-country"
        >
          <option value="MX">{{ t('auth.register.countryOptions.MX') }}</option>
          <option value="US">{{ t('auth.register.countryOptions.US') }}</option>
        </select>
      </label>

      <p
        v-if="errorMessage !== ''"
        class="register-view__error"
        role="alert"
        data-testid="register-error"
      >
        {{ errorMessage }}
      </p>

      <button
        type="submit"
        class="register-view__submit"
        :disabled="submitting"
        data-testid="register-submit"
      >
        {{ submitting ? t('auth.register.submitting') : t('auth.register.submit') }}
      </button>
    </form>

    <footer class="register-view__footer">
      <span>{{ t('auth.register.haveAccount') }}</span>
      <router-link :to="{ name: 'login' }" data-testid="register-login">
        {{ t('auth.register.signIn') }}
      </router-link>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { api, ApiError } from '@/api/client';

type ViewState = 'form' | 'check-email' | 'already-registered';

const { t } = useI18n();

const displayName = ref('');
const email = ref('');
const password = ref('');
const passwordConfirm = ref('');
const countryCode = ref<'MX' | 'US'>('MX');

const submitting = ref(false);
const submittedEmail = ref('');
const view = ref<ViewState>('form');

/**
 * `errorKey` holds either a localization path (for client-side
 * validation) or an API error code (translated via the `errors.*`
 * bucket). Splitting the two keeps the template free of conditional
 * logic and lets future codes map in without template churn.
 */
const errorKey = ref<string>('');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

const errorMessage = computed<string>(() => {
  if (errorKey.value === '') return '';
  // Client-side validation errors already carry a full i18n path
  // starting with `auth.register.errors.`.
  if (errorKey.value.startsWith('auth.register.errors.')) {
    return t(errorKey.value);
  }
  switch (errorKey.value) {
    case 'AUTH_EMAIL_ALREADY_REGISTERED':
      return t('auth.register.errors.emailInUse');
    case 'AUTH_WEAK_PASSWORD':
      return t('auth.register.errors.weakPassword');
    case 'VALIDATION_FAILED':
      return t('auth.register.errors.default');
    default:
      return t('auth.register.errors.default');
  }
});

/**
 * Run the client-side validation matrix. Returns the i18n key for the
 * first failing rule, or an empty string when the payload is valid.
 * Keeping the rule set identical to the server's zod schema means the
 * user only ever hits the backend with a payload it can accept.
 */
function validate(): string {
  const name = displayName.value.trim();
  if (name.length === 0) {
    return 'auth.register.errors.displayNameRequired';
  }
  const mail = email.value.trim();
  if (!EMAIL_PATTERN.test(mail)) {
    return 'auth.register.errors.invalidEmail';
  }
  if (password.value.length < MIN_PASSWORD_LENGTH) {
    return 'auth.register.errors.passwordTooShort';
  }
  if (password.value !== passwordConfirm.value) {
    return 'auth.register.errors.passwordMismatch';
  }
  return '';
}

async function onSubmit(): Promise<void> {
  if (submitting.value) return;
  errorKey.value = '';

  const clientError = validate();
  if (clientError !== '') {
    errorKey.value = clientError;
    return;
  }

  submitting.value = true;
  const payload = {
    email: email.value.trim().toLowerCase(),
    password: password.value,
    displayName: displayName.value.trim(),
    countryCode: countryCode.value,
  };

  try {
    await api.post<{ ok: true; userId: string }>('/auth/register', payload, {
      skipCsrf: true,
    });
    submittedEmail.value = payload.email;
    view.value = 'check-email';
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.code === 'AUTH_EMAIL_ALREADY_REGISTERED') {
        submittedEmail.value = payload.email;
        view.value = 'already-registered';
        return;
      }
      errorKey.value = err.code;
      return;
    }
    errorKey.value = 'UNEXPECTED';
  } finally {
    submitting.value = false;
  }
}
</script>

<style scoped>
.register-view {
  display: block;
}

.register-view__header {
  text-align: center;
  margin-bottom: 1.5rem;
}

.register-view__title {
  font-size: 1.5rem;
  margin: 0 0 0.5rem;
  color: #1a1a1a;
}

.register-view__subtitle {
  margin: 0;
  color: #555555;
  font-size: 0.95rem;
}

.register-view__form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.register-view__field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.register-view__label {
  font-size: 0.875rem;
  color: #333333;
  font-weight: 500;
}

.register-view__field input,
.register-view__field select {
  border: 1px solid #cccccc;
  border-radius: 6px;
  padding: 0.55rem 0.75rem;
  font-size: 1rem;
  background-color: #ffffff;
}

.register-view__field input:focus,
.register-view__field select:focus {
  outline: 2px solid #f25a1c;
  outline-offset: 1px;
  border-color: #f25a1c;
}

.register-view__hint {
  color: #666666;
  font-size: 0.8rem;
}

.register-view__error {
  color: #b91c1c;
  background-color: #fef2f2;
  border: 1px solid #fecaca;
  border-radius: 6px;
  padding: 0.5rem 0.75rem;
  margin: 0;
  font-size: 0.9rem;
}

.register-view__submit {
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

.register-view__submit:hover:not(:disabled) {
  background-color: #d94a11;
}

.register-view__submit:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.register-view__footer {
  margin-top: 1.5rem;
  display: flex;
  gap: 0.35rem;
  justify-content: center;
  font-size: 0.9rem;
  color: #555555;
}

.register-view__footer a {
  color: #f25a1c;
  text-decoration: none;
}

.register-view__footer a:hover {
  text-decoration: underline;
}

.register-view__link-button {
  display: inline-block;
  margin-top: 1rem;
  color: #f25a1c;
  text-decoration: none;
  font-weight: 600;
}

.register-view__link-button:hover {
  text-decoration: underline;
}
</style>
