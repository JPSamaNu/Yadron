# packages/config

Shared tooling configuration: `tsconfig.base.json`, base ESLint config, Prettier config, and custom ESLint rules.

Placeholder — contents land in task 1.3.

See design §4.1 for the repository layout and §5 for code conventions.

## Usage

### TypeScript

```jsonc
// apps/api/tsconfig.json
{
  "extends": "@yadron/config/tsconfig.base.json",
  "compilerOptions": { "outDir": "dist", "rootDir": "src" },
  "include": ["src/**/*.ts"]
}
```

### ESLint

```js
// apps/api/.eslintrc.cjs
const yadronPlugin = require('@yadron/config/eslint-plugin-yadron.cjs');
module.exports = {
  extends: ['@yadron/config/eslint.base.cjs'],
  plugins: { yadron: yadronPlugin },
};
```

The custom plugin exposes three rule ids: `yadron/no-direct-env`,
`yadron/no-hardcoded-strings`, and `yadron/prefer-prisma-include`. The last two
currently ship as no-op placeholders and become fully enforced in later phase
tasks (P0.9, P1.11).

### Prettier

```js
// apps/api/prettier.config.cjs
module.exports = require('@yadron/config/prettier.config.cjs');
```
