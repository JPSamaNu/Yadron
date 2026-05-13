/**
 * `useAuthStore` — session anchor for the Yadron SPA (task 10.3).
 *
 * Holds the authenticated principal (`userId`, `accountId`, `permVersion`)
 * plus an `isAuthenticated` flag that the router guard reads. Because
 * the server-issued JWT lives in an HttpOnly cookie, the store never
 * sees the raw token; `isAuthenticated` is a post-login mirror set from
 * the login response body + hydrated from `GET /me/permissions`
 * bootstrap (task 10.6+).
 *
 * Actions are thin wrappers over `/api/v1/auth/*`. Login surfaces the
 * MFA-required case as a typed result (`{ status: 'mfa_required' }`)
 * instead of throwing, so the UI can swap into the TOTP step without
 * parsing error codes.
 *
 * Design refs: §1.7 (cookie-based session), §3.4 (permVersion + FE store).
 * Requirement refs: 5.6, 5.7 (store populated on login / after 401).
 */

import { defineStore } from 'pinia';

import { api, ApiError } from '@/api/client';
import type { UserContext } from '@/types/global';

export interface AuthState {
  userId: string | null;
  accountId: string | null;
  permVersion: number | null;
  isAuthenticated: boolean;
}

export type LoginResult =
  | { readonly status: 'ok'; readonly user: UserContext }
  | { readonly status: 'mfa_required' }
  | { readonly status: 'error'; readonly code: string; readonly message: string };

interface LoginResponseBody {
  readonly ok: true;
  readonly user: { readonly userId: string; readonly accountId: string };
}

export const useAuthStore = defineStore('auth', {
  state: (): AuthState => ({
    userId: null,
    accountId: null,
    permVersion: null,
    isAuthenticated: false,
  }),
  getters: {
    user(state): UserContext | null {
      if (state.userId === null || state.accountId === null) return null;
      return { userId: state.userId, accountId: state.accountId };
    },
  },
  actions: {
    /**
     * Exchange credentials for a session. On success the browser holds
     * the access + refresh cookies; on MFA required the caller re-calls
     * `login` with the `totpToken` field.
     */
    async login(
      email: string,
      password: string,
      totpToken?: string,
    ): Promise<LoginResult> {
      const body: Record<string, string> = { email, password };
      if (totpToken !== undefined) body['totpToken'] = totpToken;

      try {
        const res = await api.post<LoginResponseBody>('/auth/login', body, {
          skipCsrf: true,
        });
        this.userId = res.user.userId;
        this.accountId = res.user.accountId;
        this.isAuthenticated = true;
        return { status: 'ok', user: res.user };
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.code === 'AUTH_MFA_REQUIRED') {
            return { status: 'mfa_required' };
          }
          return { status: 'error', code: err.code, message: err.message };
        }
        throw err;
      }
    },

    /**
     * Rotate the access cookie using the refresh cookie. No body, no
     * reply payload — the server replies `{ ok: true }` and emits
     * fresh Set-Cookie headers. The store clears local state on any
     * failure so downstream code does not keep optimistic flags.
     */
    async refresh(): Promise<boolean> {
      try {
        await api.post<{ ok: true }>('/auth/refresh');
        return true;
      } catch {
        this.reset();
        return false;
      }
    },

    /**
     * Revoke the refresh family and clear cookies. Idempotent — the
     * backend always replies `{ ok: true }`, so we mirror that at the
     * store level by never throwing to the caller.
     */
    async logout(): Promise<void> {
      try {
        await api.post<{ ok: true }>('/auth/logout');
      } catch {
        // Logout is idempotent; swallow transport errors so the UI
        // can still transition to the anonymous state.
      } finally {
        this.reset();
      }
    },

    /**
     * Hydrate the auth anchor from a known `UserContext` (e.g. the
     * `GET /me/permissions` response carries userId/accountId + the
     * live `permVersion`). Called by the permissions store after its
     * initial load so a full-page refresh rehydrates both stores
     * without a second HTTP roundtrip.
     */
    hydrate(user: UserContext, permVersion: number): void {
      this.userId = user.userId;
      this.accountId = user.accountId;
      this.permVersion = permVersion;
      this.isAuthenticated = true;
    },

    reset(): void {
      this.userId = null;
      this.accountId = null;
      this.permVersion = null;
      this.isAuthenticated = false;
    },
  },
});
