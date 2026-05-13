/**
 * Breadcrumb barrel — re-exports the component and its public types.
 *
 * Feature code imports from `@yadron/ui`:
 *
 *   import { Breadcrumb, type BreadcrumbItem } from '@yadron/ui';
 *
 * Covers design §6.7 (MVP component vocabulary — Breadcrumb).
 */

export { default as Breadcrumb } from './Breadcrumb.vue';
export type { BreadcrumbItem, BreadcrumbProps } from './types.js';
