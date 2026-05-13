#!/usr/bin/env node
/**
 * lint-tokens.mjs — Yadron design token hygiene guard.
 *
 * Scans Vue/CSS/SCSS sources (and Vue <style> blocks) for raw hex colors
 * and raw px values. Raw values are only allowed inside the token source
 * of truth (`packages/ui/src/tokens/**`).
 *
 * Why a bespoke script? Stylelint drags in ~40 transitive deps and our
 * ruleset is exactly two regexes. See design §6.2 and the
 * `design-token-compliance` hook in §8.4.
 *
 * Usage:
 *   node scripts/lint-tokens.mjs                 # scan default roots
 *   node scripts/lint-tokens.mjs --include-fixtures
 *   node scripts/lint-tokens.mjs <path> [<path>] # additional scan roots
 *
 * Exit: 0 clean, 1 on any violation.
 */

import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const DEFAULT_ROOTS = ['apps/web/src', 'packages/ui/src'];
const FIXTURE_ROOT = 'packages/ui/test-fixtures';

// Allowlisted paths — raw hex/px permitted here.
const ALLOWLIST_PREFIXES = [
  'packages/ui/src/tokens',
  'apps/web/src/locales',
];

const EXCLUDE_DIR_NAMES = new Set(['node_modules', 'dist', '.turbo', 'coverage']);

const STYLE_EXT = new Set(['.css', '.scss', '.vue']);
const TS_EXT = new Set(['.ts']);

const HEX_RE = /#(?:[0-9a-fA-F]{3,8})\b/g;
// Match raw px values; `0px` is permitted (used for flex/reset patterns).
const PX_RE = /\b\d+(?:\.\d+)?px\b/g;

const args = process.argv.slice(2);
const includeFixtures = args.includes('--include-fixtures');
const extraRoots = args.filter((a) => !a.startsWith('--'));

const scanRoots = new Set(DEFAULT_ROOTS);
if (includeFixtures) scanRoots.add(FIXTURE_ROOT);
for (const r of extraRoots) scanRoots.add(toPosix(path.relative(repoRoot, path.resolve(repoRoot, r))));

/** Normalize to forward slashes so matching is Windows-safe. */
function toPosix(p) {
  return p.split(path.sep).join('/');
}

function isAllowlisted(relPath) {
  const posix = toPosix(relPath);
  return ALLOWLIST_PREFIXES.some((prefix) => posix.startsWith(prefix + '/') || posix === prefix);
}

async function walk(rootRel) {
  const abs = path.resolve(repoRoot, rootRel);
  let entryStat;
  try {
    entryStat = await stat(abs);
  } catch {
    return [];
  }
  if (entryStat.isFile()) return [abs];
  const out = [];
  async function recurse(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (EXCLUDE_DIR_NAMES.has(e.name)) continue;
        await recurse(full);
      } else if (e.isFile()) {
        const ext = path.extname(e.name).toLowerCase();
        if (STYLE_EXT.has(ext) || TS_EXT.has(ext)) out.push(full);
      }
    }
  }
  await recurse(abs);
  return out;
}

/** Extract <style> block contents from a .vue SFC, preserving offsets. */
function extractVueStyleBlocks(source) {
  const blocks = [];
  const re = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let m;
  while ((m = re.exec(source)) !== null) {
    const inner = m[1];
    const innerStart = m.index + m[0].indexOf('>') + 1;
    blocks.push({ content: inner, offset: innerStart });
  }
  return blocks;
}

function lineColAt(source, index) {
  // Fast-ish single pass; files are small so no memoization needed.
  let line = 1;
  let lastNl = -1;
  for (let i = 0; i < index; i++) {
    if (source.charCodeAt(i) === 10) {
      line++;
      lastNl = i;
    }
  }
  return { line, col: index - lastNl };
}

function scanText(source, baseOffset, fullSource, isTsFile) {
  const hits = [];
  for (const m of source.matchAll(HEX_RE)) {
    const absIdx = baseOffset + m.index;
    const { line, col } = lineColAt(fullSource, absIdx);
    hits.push({ rule: 'raw-hex', match: m[0], line, col });
  }
  if (isTsFile) return hits; // px checks are style-only
  for (const m of source.matchAll(PX_RE)) {
    if (m[0] === '0px') continue;
    const absIdx = baseOffset + m.index;
    const { line, col } = lineColAt(fullSource, absIdx);
    hits.push({ rule: 'raw-px', match: m[0], line, col });
  }
  return hits;
}

async function lintFile(absPath) {
  const rel = toPosix(path.relative(repoRoot, absPath));
  if (isAllowlisted(rel)) return [];
  const ext = path.extname(absPath).toLowerCase();
  const source = await readFile(absPath, 'utf8');
  if (ext === '.vue') {
    const blocks = extractVueStyleBlocks(source);
    return blocks.flatMap((b) => scanText(b.content, b.offset, source, false)).map((h) => ({ ...h, file: rel }));
  }
  if (ext === '.ts') {
    return scanText(source, 0, source, true).map((h) => ({ ...h, file: rel }));
  }
  return scanText(source, 0, source, false).map((h) => ({ ...h, file: rel }));
}

async function main() {
  const files = [];
  for (const root of scanRoots) {
    files.push(...(await walk(root)));
  }
  // Dedupe (in case caller passes overlapping roots).
  const uniq = Array.from(new Set(files));
  const all = [];
  for (const f of uniq) {
    const hits = await lintFile(f);
    all.push(...hits);
  }
  if (all.length === 0) {
    console.log(`lint-tokens: clean (${uniq.length} files scanned)`);
    process.exit(0);
  }
  for (const h of all) {
    console.error(`${h.file}:${h.line}:${h.col}  ${h.rule}  "${h.match}"`);
  }
  console.error(`\nlint-tokens: ${all.length} violation(s) across ${new Set(all.map((h) => h.file)).size} file(s)`);
  console.error('Use design tokens from @yadron/ui instead of raw values. See packages/ui/src/tokens/.');
  process.exit(1);
}

main().catch((err) => {
  console.error('lint-tokens: fatal error');
  console.error(err);
  process.exit(2);
});
