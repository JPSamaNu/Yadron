/**
 * Vite configuration for `@yadron/web` (task 10.1).
 *
 * - Uses `@vitejs/plugin-vue` to compile single-file components.
 * - `@/` alias resolves to `src/` so feature folders import with
 *   stable paths regardless of their nesting depth.
 * - Dev-mode proxy forwards `/api/v1/*` requests to the Nest backend
 *   on `http://localhost:3000`, so the SPA runs cookie-based auth
 *   against the real API without CORS gymnastics. `cookieDomainRewrite`
 *   is unset because the proxy already targets the same origin the
 *   browser sees (Vite serves both the HTML and the proxied API).
 *
 * Design refs: §4.3 (`apps/web` layout), §1.7 (cookie-based auth).
 * Requirement refs: 29.1 (TypeScript everywhere).
 */

import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    strictPort: false,
    proxy: {
      '/api/v1': {
        target: 'http://localhost:3000',
        changeOrigin: false,
        secure: false,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    target: 'es2022',
  },
});
