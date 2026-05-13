/**
 * Ambient module declaration so the test suite can default-import the custom
 * ESLint rules, which ship as CommonJS `.cjs` files without bundled types.
 *
 * The rules themselves follow the standard `Rule.RuleModule` shape from
 * `eslint`; we keep the ambient module `unknown` here so each test site is
 * free to type-narrow via the `Rule.RuleModule` import from `eslint`.
 */
declare module '*.cjs' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const value: any;
  export default value;
}
