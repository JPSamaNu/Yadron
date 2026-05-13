/// <reference types="vite/client" />

/* eslint-disable no-restricted-syntax, @typescript-eslint/no-explicit-any */
declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent<{}, {}, any>;
  export default component;
}
/* eslint-enable no-restricted-syntax, @typescript-eslint/no-explicit-any */
