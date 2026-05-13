/**
 * Yadron SPA router (task 10.2).
 *
 * Uses HTML5 `history` mode so URLs stay clean (`/app/dashboard`) and
 * are indexable / server-renderable in the future. The global guard is
 * declared in `./guards` and wired here so `main.ts` only needs to
 * `app.use(router)`.
 */

import { createRouter, createWebHistory } from 'vue-router';

import { authGuard } from './guards';
import { routes } from './routes';

export function createAppRouter(): ReturnType<typeof createRouter> {
  const router = createRouter({
    history: createWebHistory(),
    routes: [...routes],
  });
  router.beforeEach(authGuard);
  return router;
}

export const router = createAppRouter();
export { routes } from './routes';
export { authGuard } from './guards';
