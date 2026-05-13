/**
 * Entry point for the Yadron SPA (tasks 10.1, 10.4, 10.5).
 *
 * Installs Pinia, Vue Router, vue-i18n, and the `v-can` directive
 * into a fresh app instance, then mounts on `#app`. Layouts and
 * feature views land in tasks 10.7+.
 */

import { createApp } from 'vue';
import { createPinia } from 'pinia';

import App from '@/App.vue';
import { canDirective } from '@/directives/v-can';
import { i18n } from '@/locales';
import { router } from '@/router';

const app = createApp(App);
app.use(createPinia());
app.use(router);
app.use(i18n);
app.directive('can', canDirective);
app.mount('#app');
