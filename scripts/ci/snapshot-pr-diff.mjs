#!/usr/bin/env node
/**
 * PR snapshot-diff comment (change `ci-snapshot-test-optimization`).
 *
 * Compara los snapshots externos (`.snap`) y los inline
 * (`toMatchInlineSnapshot`) de un PR contra el merge-base con la rama base.
 * Extrae entries added/modified/removed por componente y publica o actualiza
 * un sticky comment en el PR (identificado por un marcador HTML).
 *
 * Uso local (dry-run, imprime el markdown):
 *   node scripts/ci/snapshot-pr-diff.mjs --base origin/main
 *
 * Uso en CI:
 *   node scripts/ci/snapshot-pr-diff.mjs --post-comment
 *   (requiere GITHUB_TOKEN, GITHUB_REPOSITORY y PR_NUMBER; PR_BASE_SHA
 *   opcional como --base)
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export const STICKY_MARKER = '<!-- snapshot-pr-diff:v1 -->';

const SNAPSHOT_PATH_PATTERN =
  /^apps\/client\/src\/.*\.(snap|test\.(?:jsx|js|tsx|ts))$/;
const MAX_PREVIEW_LINES = 12;

function findUnescapedBacktick(text, start) {
  for (let i = start; i < text.length; i++) {
    if (text[i] !== '`') continue;
    let backslashes = 0;
    for (let j = i - 1; j >= start && text[j] === '\\'; j--) backslashes++;
    if (backslashes % 2 === 0) return i;
  }
  return -1;
}

function findKeyEnd(text, start) {
  const token = '`] = `';
  let index = start;
  while (index < text.length) {
    const found = text.indexOf(token, index);
    if (found === -1) return -1;
    let backslashes = 0;
    for (let j = found - 1; j >= start && text[j] === '\\'; j--) backslashes++;
    if (backslashes % 2 === 0) return found;
    index = found + 1;
  }
  return -1;
}

/** Parsea un `.snap` de Vitest a un Map key -> contenido serializado. */
export function parseExternalSnapshots(content) {
  const entries = new Map();
  const startToken = 'exports[`';
  let index = 0;
  while ((index = content.indexOf(startToken, index)) !== -1) {
    const keyStart = index + startToken.length;
    const keyEnd = findKeyEnd(content, keyStart);
    if (keyEnd === -1) break;
    const key = content.slice(keyStart, keyEnd);
    const valueStart = keyEnd + '`] = `'.length;
    const valueEnd = findUnescapedBacktick(content, valueStart);
    if (valueEnd === -1) break;
    entries.set(key, content.slice(valueStart, valueEnd));
    index = valueEnd + 1;
  }
  return entries;
}

function skipSpaceAndComments(source, start) {
  let i = start;
  while (i < source.length) {
    if (/\s/.test(source[i])) {
      i++;
      continue;
    }
    if (source.startsWith('//', i)) {
      const nl = source.indexOf('\n', i);
      i = nl === -1 ? source.length : nl + 1;
      continue;
    }
    if (source.startsWith('/*', i)) {
      const end = source.indexOf('*/', i + 2);
      i = end === -1 ? source.length : end + 2;
      continue;
    }
    break;
  }
  return i;
}

function parseQuotedString(source, start) {
  const quote = source[start];
  if (quote !== "'" && quote !== '"') return null;
  let value = '';
  for (let i = start + 1; i < source.length; i++) {
    const ch = source[i];
    if (ch === '\\') {
      const next = source[++i];
      if (next === 'n') value += '\n';
      else if (next === 't') value += '\t';
      else value += next ?? '';
      continue;
    }
    if (ch === quote) return { value, end: i + 1 };
    value += ch;
  }
  return null;
}

function parseTemplateLiteral(source, start) {
  if (source[start] !== '`') return null;
  const end = findUnescapedBacktick(source, start + 1);
  if (end === -1) return null;
  return { value: source.slice(start + 1, end), end: end + 1 };
}

function parseInlineArgs(source, start) {
  let i = skipSpaceAndComments(source, start);
  let value;
  if (source[i] === '`') {
    const parsed = parseTemplateLiteral(source, i);
    if (!parsed) return null;
    value = parsed.value;
    i = parsed.end;
  } else {
    // Property matchers u otros argumentos sin baseline inline: no es una
    // entry comparable en texto.
    return null;
  }
  let hint = null;
  i = skipSpaceAndComments(source, i);
  if (source[i] === ',') {
    i = skipSpaceAndComments(source, i + 1);
    const parsedHint =
      source[i] === '`'
        ? parseTemplateLiteral(source, i)
        : parseQuotedString(source, i);
    if (parsedHint) {
      hint = parsedHint.value;
      i = parsedHint.end;
    }
  }
  return { value, hint, end: i };
}

function findPrecedingTestTitle(source, position) {
  const pattern =
    /(?:^|\n)\s*(?:it|test)(?:\.\w+)?\s*\(\s*['"`]([^'"`\n]+)['"`]/g;
  let title = null;
  let match;
  while ((match = pattern.exec(source)) !== null) {
    if (match.index >= position) break;
    title = match[1];
  }
  return title;
}

/**
 * Parsea los snapshots inline de un fichero de test.
 * Devuelve un Map key -> contenido; la key es el hint, o el título del test
 * más el ordinal dentro de ese test cuando no hay hint.
 */
export function parseInlineSnapshots(source) {
  const entries = new Map();
  const token = 'toMatchInlineSnapshot';
  let index = 0;
  let ordinal = 0;
  const occurrencesByTitle = new Map();
  while ((index = source.indexOf(token, index)) !== -1) {
    let cursor = index + token.length;
    while (cursor < source.length && /\s/.test(source[cursor])) cursor++;
    if (source[cursor] !== '(') {
      index = cursor;
      continue;
    }
    const parsed = parseInlineArgs(source, cursor + 1);
    if (!parsed) {
      index = cursor + 1;
      continue;
    }
    ordinal++;
    let key;
    if (parsed.hint) {
      key = parsed.hint;
    } else {
      const title = findPrecedingTestTitle(source, index);
      if (title) {
        const count = (occurrencesByTitle.get(title) ?? 0) + 1;
        occurrencesByTitle.set(title, count);
        key = `${title} > inline snapshot #${count}`;
      } else {
        key = `inline snapshot #${ordinal}`;
      }
    }
    if (entries.has(key)) key = `${key} (${ordinal})`;
    entries.set(key, parsed.value);
    index = parsed.end;
  }
  return entries;
}

function normalizeSnapshotText(value) {
  return String(value).replace(/\r\n/g, '\n').trim();
}

/** Diff de dos Map de snapshots: added / modified / removed. */
export function diffSnapshotEntries(oldEntries, newEntries) {
  const added = [];
  const modified = [];
  const removed = [];
  for (const [key, value] of newEntries) {
    if (!oldEntries.has(key)) {
      added.push({ key, value });
      continue;
    }
    if (
      normalizeSnapshotText(oldEntries.get(key)) !==
      normalizeSnapshotText(value)
    ) {
      modified.push({ key, before: oldEntries.get(key), after: value });
    }
  }
  for (const [key, value] of oldEntries) {
    if (!newEntries.has(key)) removed.push({ key, value });
  }
  return { added, modified, removed };
}

export function componentFromSnapshotPath(filePath) {
  const name = basename(filePath).replace(/\.snap$/, '');
  const stripped = name.replace(
    /\.(?:(?:ui|unit|integration|browser)\.)?test\.(?:jsx|js|tsx|ts)$/,
    ''
  );
  return stripped || name;
}

/** Diff de un fichero (`.snap` externo o `*.ui.test.jsx` con inline). */
export function computeFileSnapshotDiff(filePath, oldContent, newContent) {
  const external = filePath.endsWith('.snap');
  const oldEntries = external
    ? parseExternalSnapshots(oldContent ?? '')
    : parseInlineSnapshots(oldContent ?? '');
  const newEntries = external
    ? parseExternalSnapshots(newContent ?? '')
    : parseInlineSnapshots(newContent ?? '');
  const diff = diffSnapshotEntries(oldEntries, newEntries);
  return {
    file: filePath,
    component: componentFromSnapshotPath(filePath),
    type: external ? 'external' : 'inline',
    ...diff,
  };
}

export function isSnapshotFile(filePath) {
  return SNAPSHOT_PATH_PATTERN.test(filePath.split('\\').join('/'));
}

function previewLines(value, maxLines = MAX_PREVIEW_LINES) {
  const lines = normalizeSnapshotText(value).split('\n');
  const shown = lines.slice(0, maxLines);
  const suffix = lines.length > maxLines ? '\n… (truncated)' : '';
  return `${shown.join('\n')}${suffix}`.replace(/```/g, "'''");
}

function formatEntryKey(key) {
  return String(key)
    .replace(/`/g, "'")
    .replace(/\s*\n\s*/g, ' ')
    .trim();
}

function renderComponentSection(group) {
  const lines = [`### ${group.component}`, ''];
  for (const entry of group.added) {
    lines.push(`- **Added:** \`${formatEntryKey(entry.key)}\``);
  }
  for (const entry of group.removed) {
    lines.push(`- **Removed:** \`${formatEntryKey(entry.key)}\``);
  }
  for (const entry of group.modified) {
    lines.push(`- **Modified:** \`${formatEntryKey(entry.key)}\``);
    lines.push('');
    lines.push('  <details><summary>Ver before / after</summary>');
    lines.push('');
    lines.push('  Before:');
    lines.push('  ```text');
    lines.push(
      previewLines(entry.before)
        .split('\n')
        .map((line) => `  ${line}`)
        .join('\n')
    );
    lines.push('  ```');
    lines.push('  After:');
    lines.push('  ```text');
    lines.push(
      previewLines(entry.after)
        .split('\n')
        .map((line) => `  ${line}`)
        .join('\n')
    );
    lines.push('  ```');
    lines.push('  </details>');
  }
  lines.push('');
  return lines;
}

/**
 * Construye el markdown del sticky comment. Devuelve null si el PR no cambia
 * ninguna entry de snapshot (en ese caso no se publica comentario).
 */
export function buildSnapshotDiffMarkdown(changes, { mergeBase = '' } = {}) {
  const nonEmpty = changes.filter(
    (change) =>
      change.added.length > 0 ||
      change.modified.length > 0 ||
      change.removed.length > 0
  );
  if (nonEmpty.length === 0) return null;
  const totals = nonEmpty.reduce(
    (acc, change) => ({
      added: acc.added + change.added.length,
      modified: acc.modified + change.modified.length,
      removed: acc.removed + change.removed.length,
    }),
    { added: 0, modified: 0, removed: 0 }
  );
  const groups = new Map();
  for (const change of nonEmpty) {
    const group = groups.get(change.component) ?? {
      component: change.component,
      files: [],
      added: [],
      modified: [],
      removed: [],
    };
    group.files.push(`${change.file} (${change.type})`);
    group.added.push(...change.added);
    group.modified.push(...change.modified);
    group.removed.push(...change.removed);
    groups.set(change.component, group);
  }
  const sortedGroups = [...groups.values()].sort((a, b) =>
    a.component.localeCompare(b.component)
  );
  const lines = [
    STICKY_MARKER,
    '## Snapshot diff',
    '',
    `Comparado contra merge-base \`${mergeBase || '(desconocido)'}\`.`,
    '',
    `**Resumen:** ${totals.added} added, ${totals.modified} modified, ${totals.removed} removed en ${sortedGroups.length} componente(s).`,
    '',
  ];
  for (const group of sortedGroups) {
    lines.push(
      `<sub>${group.files.map((f) => `\`${f}\``).join(' · ')}</sub>`,
      ''
    );
    lines.push(...renderComponentSection(group));
  }
  let markdown = lines.join('\n').trimEnd();
  if (markdown.length > 60000) {
    markdown = `${markdown.slice(0, 59000)}\n\n… (comentario truncado por tamaño)`;
  }
  return markdown;
}

function githubHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
  };
}

/** Busca el sticky comment por su primera línea (el marcador exacto). */
export async function findStickyComment({
  fetchImpl = fetch,
  apiBase = 'https://api.github.com',
  repo,
  prNumber,
  token,
  marker = STICKY_MARKER,
}) {
  if (!repo || !prNumber || !token) {
    throw new Error('repo, prNumber y token son obligatorios');
  }
  const headers = githubHeaders(token);
  for (let page = 1; page <= 10; page++) {
    const response = await fetchImpl(
      `${apiBase}/repos/${repo}/issues/${prNumber}/comments?per_page=100&page=${page}`,
      { headers }
    );
    if (!response.ok) {
      throw new Error(`list comments failed: HTTP ${response.status}`);
    }
    const comments = await response.json();
    const existing = comments.find(
      (comment) =>
        String(comment.body ?? '')
          .split(/\r?\n/)[0]
          .trim() === marker
    );
    if (existing) return existing;
    if (comments.length < 100) break;
  }
  return null;
}

/**
 * Crea o actualiza el sticky comment del PR. Exportada para tests con un
 * `fetchImpl` falso.
 */
export async function upsertStickyComment({
  fetchImpl = fetch,
  apiBase = 'https://api.github.com',
  repo,
  prNumber,
  token,
  body,
  marker = STICKY_MARKER,
}) {
  const existing = await findStickyComment({
    fetchImpl,
    apiBase,
    repo,
    prNumber,
    token,
    marker,
  });
  const headers = githubHeaders(token);
  if (existing) {
    const response = await fetchImpl(
      `${apiBase}/repos/${repo}/issues/comments/${existing.id}`,
      { method: 'PATCH', headers, body: JSON.stringify({ body }) }
    );
    if (!response.ok) {
      throw new Error(`update comment failed: HTTP ${response.status}`);
    }
    return { action: 'updated', id: existing.id };
  }
  const response = await fetchImpl(
    `${apiBase}/repos/${repo}/issues/${prNumber}/comments`,
    { method: 'POST', headers, body: JSON.stringify({ body }) }
  );
  if (!response.ok) {
    throw new Error(`create comment failed: HTTP ${response.status}`);
  }
  const created = await response.json();
  return { action: 'created', id: created.id };
}

/** Elimina el sticky comment si existe (el PR ya no tiene cambios de snapshots). */
export async function removeStickyComment({
  fetchImpl = fetch,
  apiBase = 'https://api.github.com',
  repo,
  prNumber,
  token,
  marker = STICKY_MARKER,
}) {
  const existing = await findStickyComment({
    fetchImpl,
    apiBase,
    repo,
    prNumber,
    token,
    marker,
  });
  if (!existing) return { action: 'none', id: null };
  const response = await fetchImpl(
    `${apiBase}/repos/${repo}/issues/comments/${existing.id}`,
    { method: 'DELETE', headers: githubHeaders(token) }
  );
  if (!response.ok) {
    throw new Error(`delete comment failed: HTTP ${response.status}`);
  }
  return { action: 'removed', id: existing.id };
}

/** Publica sin bloquear el pipeline si la API falla (p. ej. token read-only en forks). */
export async function publishStickyCommentSafely(options) {
  try {
    return await upsertStickyComment(options);
  } catch (error) {
    console.warn(
      `::warning::snapshot-pr-diff no pudo publicar el comentario: ${error.message}`
    );
    return null;
  }
}

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

/** Lista los ficheros de snapshot relevantes cambiados respecto a mergeBase. */
export function listSnapshotChanges({ root = repoRoot, mergeBase }) {
  const changed = git(['diff', '--name-only', mergeBase], root)
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/\\/g, '/'))
    .filter(Boolean);
  // Incluye ficheros nuevos no trackeados que el PR pudiera añadir.
  const untracked = git(['ls-files', '--others', '--exclude-standard'], root)
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/\\/g, '/'))
    .filter(Boolean);
  return [...new Set([...changed, ...untracked])].filter(isSnapshotFile).sort();
}

function readOldContent(root, mergeBase, filePath) {
  try {
    return execFileSync('git', ['show', `${mergeBase}:${filePath}`], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return '';
  }
}

export function computePrSnapshotChanges({ root = repoRoot, mergeBase }) {
  const files = listSnapshotChanges({ root, mergeBase });
  const changes = [];
  for (const filePath of files) {
    const oldContent = readOldContent(root, mergeBase, filePath);
    const fullPath = join(root, filePath);
    const newContent = existsSync(fullPath)
      ? readFileSync(fullPath, 'utf8')
      : '';
    const change = computeFileSnapshotDiff(filePath, oldContent, newContent);
    if (
      change.added.length > 0 ||
      change.modified.length > 0 ||
      change.removed.length > 0
    ) {
      changes.push(change);
    }
  }
  return changes;
}

function writeOut(filePath, content) {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, content);
}

function parseArgs(argv) {
  const args = {
    root: repoRoot,
    base: process.env.PR_BASE_SHA || 'origin/main',
    postComment: false,
    jsonOut: null,
    markdownOut: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--base') args.base = argv[++i];
    else if (arg === '--post-comment') args.postComment = true;
    else if (arg === '--json-out') args.jsonOut = argv[++i];
    else if (arg === '--markdown-out') args.markdownOut = argv[++i];
    else if (arg === '--root') args.root = argv[++i];
  }
  return args;
}

const isMain =
  process.argv[1] &&
  import.meta.url ===
    new URL(`file:///${process.argv[1].replace(/\\/g, '/')}`).href;
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  let mergeBase;
  try {
    mergeBase = git(['merge-base', args.base, 'HEAD'], args.root);
  } catch (error) {
    console.error(
      `snapshot-pr-diff: no se pudo calcular merge-base con "${args.base}": ${error.message}`
    );
    process.exit(1);
  }
  const changes = computePrSnapshotChanges({
    root: args.root,
    mergeBase,
  });
  if (args.jsonOut) {
    writeOut(
      args.jsonOut,
      `${JSON.stringify({ mergeBase, changes }, null, 2)}\n`
    );
  }
  const markdown = buildSnapshotDiffMarkdown(changes, { mergeBase });
  if (!markdown) {
    // Un push posterior puede quitar todos los cambios de snapshots: eliminar el
    // sticky comment previo para no dejar un diff obsoleto en el PR.
    if (
      args.postComment &&
      process.env.GITHUB_REPOSITORY &&
      process.env.PR_NUMBER &&
      process.env.GITHUB_TOKEN
    ) {
      try {
        const removed = await removeStickyComment({
          repo: process.env.GITHUB_REPOSITORY,
          prNumber: process.env.PR_NUMBER,
          token: process.env.GITHUB_TOKEN,
        });
        if (removed.action === 'removed') {
          console.log(
            `snapshot-pr-diff: comentario obsoleto eliminado (id ${removed.id}).`
          );
        }
      } catch (error) {
        console.warn(
          `::warning::snapshot-pr-diff no pudo eliminar el comentario: ${error.message}`
        );
      }
    }
    console.log(
      'snapshot-pr-diff: sin cambios en entries de snapshot — no se publica comentario.'
    );
    process.exit(0);
  }
  if (args.markdownOut) writeOut(args.markdownOut, `${markdown}\n`);
  if (!args.postComment) {
    console.log(markdown);
    process.exit(0);
  }
  const result = await publishStickyCommentSafely({
    repo: process.env.GITHUB_REPOSITORY,
    prNumber: process.env.PR_NUMBER,
    token: process.env.GITHUB_TOKEN,
    body: markdown,
  });
  if (result) {
    console.log(
      `snapshot-pr-diff: comentario ${result.action} (id ${result.id}).`
    );
  }
  process.exit(0);
}
