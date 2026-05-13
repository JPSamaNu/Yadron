/**
 * Conventional Commits configuration.
 *
 * Mirrors design §5.9 and `CONTRIBUTING.md`:
 *   <type>(<scope>): <subject>
 *
 *   <body>
 *
 *   <footer>
 *
 * - `type` ∈ the ten allowed values below.
 * - `subject` is imperative, ≤ 72 chars, no PascalCase/UPPER-CASE starts.
 * - Body and footer must be preceded by a blank line.
 */
module.exports = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'type-enum': [
      2,
      'always',
      ['feat', 'fix', 'refactor', 'docs', 'test', 'chore', 'perf', 'build', 'ci', 'style'],
    ],
    'subject-case': [2, 'never', ['pascal-case', 'upper-case']],
    'subject-max-length': [2, 'always', 72],
    'body-leading-blank': [2, 'always'],
    'footer-leading-blank': [2, 'always'],
  },
};
