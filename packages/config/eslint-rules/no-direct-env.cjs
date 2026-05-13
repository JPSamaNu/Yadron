/**
 * @yadron/config — `no-direct-env` ESLint rule.
 *
 * Enforces requirement 23.6: reading `process.env` is forbidden everywhere
 * except the single config entrypoint at `apps/api/src/infra/config/env.ts`.
 * All other code MUST read configuration through the typed `ConfigService`.
 *
 * Reports every `process.env.X` (or `process.env['X']`) `MemberExpression`
 * in files whose absolute path does not end with the allowed env loader.
 */

'use strict';

/** Files that are allowed to read `process.env` directly. */
const ALLOWED_SUFFIXES = [
  'apps/api/src/infra/config/env.ts',
  // Allow Windows-style separators too.
  'apps\\api\\src\\infra\\config\\env.ts',
];

/**
 * Normalize a filesystem path so we can match against the Unix-style allowlist
 * regardless of whether ESLint emits `/` or `\` separators.
 */
function normalize(filename) {
  return String(filename || '').replace(/\\/g, '/');
}

function isAllowedFile(filename) {
  const normalized = normalize(filename);
  return ALLOWED_SUFFIXES.some((suffix) => normalized.endsWith(normalize(suffix)));
}

/** True if `node` is a `process.env` reference (identifier or computed string). */
function isProcessEnv(node) {
  if (!node || node.type !== 'MemberExpression') return false;
  const object = node.object;
  const property = node.property;
  if (!object || object.type !== 'Identifier' || object.name !== 'process') return false;
  if (!property) return false;
  if (!node.computed && property.type === 'Identifier' && property.name === 'env') return true;
  if (node.computed && property.type === 'Literal' && property.value === 'env') return true;
  return false;
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Reading process.env directly is forbidden. Use ConfigService from apps/api/src/infra/config. (requirement 23.6)',
      recommended: true,
    },
    schema: [],
    messages: {
      noDirectEnv:
        'Reading process.env directly is forbidden. Use ConfigService from apps/api/src/infra/config. (requirement 23.6)',
    },
  },
  create(context) {
    const filename = context.getFilename ? context.getFilename() : context.filename;
    if (isAllowedFile(filename)) return {};

    return {
      MemberExpression(node) {
        // Flag any `process.env.X` or `process.env['X']` access — i.e. a
        // MemberExpression whose object is itself `process.env`.
        if (isProcessEnv(node.object)) {
          context.report({ node, messageId: 'noDirectEnv' });
        }
      },
    };
  },
};
