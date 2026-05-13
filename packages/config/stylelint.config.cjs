/**
 * @yadron/config — stylelint configuration (stub).
 *
 * For phase P0 the design-token hygiene rules (no raw hex / no raw px)
 * are enforced by `scripts/lint-tokens.mjs`, which is a dependency-free
 * Node script. Adding stylelint would pull in ~40 transitive packages
 * for what is effectively two regexes, so enforcement intentionally
 * lives in the bespoke script until the design system grows enough to
 * justify the tooling.
 *
 * This file is kept as a marker so downstream tooling (IDE plugins,
 * CI matchers, steering docs) has a predictable path to point at, and
 * so the promotion to full stylelint in a later phase is a content swap
 * instead of a new file. See task 11.2 and design §6.2 / §8.4.
 */

module.exports = {
  // Intentionally empty. Enforcement lives in `scripts/lint-tokens.mjs`.
  // When we adopt stylelint proper, populate `rules`, `plugins`, etc.
  rules: {},
};
