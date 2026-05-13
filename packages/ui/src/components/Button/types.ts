/**
 * Button public types (design §6.7).
 *
 * Kept in a sibling `.ts` file rather than inside `Button.vue` so the
 * package's Vue SFC shim in `env.d.ts` — which only re-exports the
 * component's default — does not hide these literal unions from
 * consumers. `Button.vue` re-imports from here and the barrel in
 * `./index.ts` re-exports the types verbatim.
 */

/** Visual weight / role. One `primary` per screen by convention (§6.1). */
export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'ghost'
  | 'destructive'
  | 'danger';

/** Physical size; drives padding, font-size, and the icon slot size. */
export type ButtonSize = 'sm' | 'md' | 'lg';

/**
 * Maps straight to the native `type` attribute.
 *
 * Defaults to `'button'` in the component so placing a `<Button>` inside
 * a `<form>` does not implicitly submit that form on Enter — a common
 * source of "why did this page refresh?" bugs.
 */
export type ButtonType = 'button' | 'submit' | 'reset';

/**
 * The `as` prop allows the Button to render as a different element.
 * Primarily used for rendering as an `<a>` tag for navigation links
 * that should look like buttons. When `as="a"`, the consumer should
 * also provide `href` (and optionally `target`, `rel`).
 */
export type ButtonAs = 'button' | 'a';
