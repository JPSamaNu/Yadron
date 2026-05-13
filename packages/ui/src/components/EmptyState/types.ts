/**
 * EmptyState public types (design §6.7, requirements 31.1, 39.2).
 *
 * Kept in a sibling `.ts` file rather than inside `EmptyState.vue` so
 * the package's Vue SFC shim in `env.d.ts` — which only re-exports the
 * component's default — does not hide these types from consumers.
 * `EmptyState.vue` re-imports from here and the barrel in `./index.ts`
 * re-exports the types verbatim.
 */

/** Public props contract for the EmptyState component. */
export interface EmptyStateProps {
  /**
   * Lucide icon name (PascalCase) rendered large and muted above the
   * title. Examples: `Package`, `Search`, `FileX`.
   *
   * @default 'Inbox'
   */
  icon?: string;
  /**
   * Bold heading text describing the empty state.
   * Example: "Sin guías" or "No hay resultados".
   */
  title: string;
  /**
   * Optional muted body text providing additional context or guidance.
   * Can also be provided via the `description` slot for rich content.
   */
  description?: string;
}
