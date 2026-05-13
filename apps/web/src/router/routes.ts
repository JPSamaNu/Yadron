/**
 * Route table for the Yadron SPA (task 10.2).
 *
 * Every record carries a typed `meta` object whose shape is declared
 * in the `vue-router` module augmentation at the bottom of this file:
 *   - `requiresAuth`       — guard redirects to `/login` on miss
 *   - `requiredPermission` — guard redirects to `/403` on deny
 *   - `layout`             — which shell component wraps the view
 *
 * Placeholder views live under `@/views/*`; real screens land in
 * tasks 10.7 / 10.8 / feature-specific tasks.
 */

import type { RouteRecordRaw } from 'vue-router';

import type { PermissionCode } from '@/types/global';

export const routes: readonly RouteRecordRaw[] = [
  // ---- Auth layout (anonymous) ------------------------------------------
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: { layout: 'auth', requiresAuth: false },
  },
  {
    path: '/register',
    name: 'register',
    component: () => import('@/views/RegisterView.vue'),
    meta: { layout: 'auth', requiresAuth: false },
  },
  {
    path: '/verify-email',
    name: 'verify-email',
    component: () => import('@/views/VerifyEmailView.vue'),
    meta: { layout: 'auth', requiresAuth: false },
  },
  {
    path: '/forgot-password',
    name: 'forgot-password',
    component: () => import('@/views/ForgotPasswordView.vue'),
    meta: { layout: 'auth', requiresAuth: false },
  },
  {
    path: '/reset-password',
    name: 'reset-password',
    component: () => import('@/views/ResetPasswordView.vue'),
    meta: { layout: 'auth', requiresAuth: false },
  },

  // ---- App layout (requires session) ------------------------------------
  {
    path: '/app/dashboard',
    name: 'dashboard',
    component: () => import('@/views/DashboardView.vue'),
    meta: { layout: 'app', requiresAuth: true },
  },
  {
    path: '/app/quotes',
    name: 'quotes',
    component: () => import('@/views/QuotesView.vue'),
    meta: {
      layout: 'app',
      requiresAuth: true,
      requiredPermission: 'shipment.quote.create' as PermissionCode,
    },
  },
  {
    path: '/app/shipments',
    name: 'shipments',
    component: () => import('@/views/ShipmentsView.vue'),
    meta: {
      layout: 'app',
      requiresAuth: true,
      requiredPermission: 'shipment.label.read' as PermissionCode,
    },
  },

  // ---- Error views (no layout constraint) -------------------------------
  {
    path: '/403',
    name: 'forbidden',
    component: () => import('@/views/ForbiddenView.vue'),
    meta: { layout: 'auth', requiresAuth: false },
  },
  {
    path: '/404',
    name: 'not-found',
    component: () => import('@/views/NotFoundView.vue'),
    meta: { layout: 'auth', requiresAuth: false },
  },
  {
    path: '/500',
    name: 'server-error',
    component: () => import('@/views/ServerErrorView.vue'),
    meta: { layout: 'auth', requiresAuth: false },
  },

  // ---- Root + catch-all --------------------------------------------------
  {
    path: '/',
    redirect: { name: 'dashboard' },
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: { name: 'not-found' },
  },
];

/**
 * Strongly-typed route meta. The router picks this declaration up via
 * the `declare module` below; any route record that deviates is a
 * compile error.
 */
export interface AppRouteMeta {
  requiresAuth?: boolean;
  requiredPermission?: PermissionCode;
  layout?: 'auth' | 'app';
}

declare module 'vue-router' {
  interface RouteMeta extends AppRouteMeta {
    // Intentionally empty — extends AppRouteMeta.
    readonly _?: never;
  }
}
