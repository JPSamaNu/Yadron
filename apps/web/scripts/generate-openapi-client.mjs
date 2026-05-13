#!/usr/bin/env node
/**
 * Regenerate the typed OpenAPI client for `@yadron/web` (task 10.6).
 *
 * Workflow:
 *   1. Fetch the live schema from a running backend at
 *      `${API_BASE_URL}/api/v1/openapi.json` (defaults to
 *      `http://localhost:3000`). The backend is the single source of
 *      truth for the contract — design §1.21 — so the generator never
 *      consumes a committed schema file.
 *   2. Persist it to `tmp/openapi.json` under `apps/web` so the codegen
 *      CLI can consume it off disk. The `tmp` folder is gitignored.
 *   3. Invoke the `openapi-typescript-codegen` CLI in
 *      `fetch` mode, emitting into `src/api/generated/`. The generated
 *      tree is gitignored (task requirement); each developer runs this
 *      script once after pulling to materialize the typed client.
 *
 * Design refs: §1.21 (typed FE client via `openapi-typescript-codegen`),
 * §8.3 (`openapi-client-regenerator` Power), §4.3 (frontend folder
 * layout — `core/api/` hosts generated + hand-written clients).
 * Requirement refs: 29.1 (typed everywhere), 29.2 (module boundaries
 * — only `src/api/index.ts` is importable outside `src/api/`).
 *
 * Usage:
 *   corepack pnpm generate:client
 *   # or with a remote backend:
 *   API_BASE_URL=https://api.yadron.dev corepack pnpm generate:client
 */

import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = resolve(SCRIPT_DIR, '..');
const API_BASE_URL = process.env.API_BASE_URL ?? 'http://localhost:3000';
const SCHEMA_URL = `${API_BASE_URL.replace(/\/+$/, '')}/api/v1/openapi.json`;
const SCHEMA_TMP = resolve(WEB_ROOT, 'tmp', 'openapi.json');
const OUTPUT_DIR = resolve(WEB_ROOT, 'src', 'api', 'generated');

/**
 * Fetch the OpenAPI document. Fails fast on non-2xx so the codegen
 * CLI does not get asked to parse an HTML error page.
 */
async function fetchSchema() {
  const response = await fetch(SCHEMA_URL, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(
      `Failed to fetch OpenAPI schema from ${SCHEMA_URL}: ` +
        `${response.status} ${response.statusText}`,
    );
  }
  const text = await response.text();
  // Sanity-check: parse so a broken backend surfaces here, not inside
  // the codegen's AST walker with a less legible stack trace.
  JSON.parse(text);
  await mkdir(dirname(SCHEMA_TMP), { recursive: true });
  await writeFile(SCHEMA_TMP, text, 'utf8');
  return SCHEMA_TMP;
}

/**
 * Invoke the `openapi` CLI from `openapi-typescript-codegen`. We
 * resolve it via `corepack pnpm exec` so the right binary is picked
 * up regardless of hoisting; no global install required.
 */
async function runCodegen(schemaPath) {
  const isWindows = process.platform === 'win32';
  const cmd = isWindows ? 'corepack.cmd' : 'corepack';
  const args = [
    'pnpm',
    'exec',
    'openapi',
    '--input',
    schemaPath,
    '--output',
    OUTPUT_DIR,
    '--client',
    'fetch',
    '--name',
    'YadronClient',
    '--useOptions',
    '--useUnionTypes',
    '--exportCore',
    'true',
    '--exportModels',
    'true',
    '--exportServices',
    'true',
    '--exportSchemas',
    'false',
    '--indent',
    '2',
  ];

  await new Promise((resolveExec, rejectExec) => {
    const child = spawn(cmd, args, {
      cwd: WEB_ROOT,
      stdio: 'inherit',
      shell: false,
    });
    child.on('error', rejectExec);
    child.on('exit', (code) => {
      if (code === 0) resolveExec(undefined);
      else rejectExec(new Error(`openapi codegen exited with code ${code}`));
    });
  });
}

async function main() {
  console.log(`[generate-openapi-client] fetching ${SCHEMA_URL}`);
  const schemaPath = await fetchSchema();
  console.log(`[generate-openapi-client] wrote ${schemaPath}`);
  console.log(`[generate-openapi-client] emitting client → ${OUTPUT_DIR}`);
  await mkdir(OUTPUT_DIR, { recursive: true });
  await runCodegen(schemaPath);
  console.log('[generate-openapi-client] done');
}

main().catch((err) => {
  console.error('[generate-openapi-client] failed:', err.message ?? err);
  process.exit(1);
});
