/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Автоматический анализатор и патчер GitHub-репозиториев:
 * - Переводит приложения Теплофизика, Экология и ТГУ на строгую проверку через Единый Центр
 * - Чинит и автовосстанавливает синтаксис после устаревших regex-правок (Vite / Rollup / TSC)
 * - Синхронизирует рабочий модуль заявок на изменение (change_requests) во всех 3 приложениях
 * - Встраивает поддержку прямого перехода ?autoKey=...&adminMode=true из панели администратора
 */

import { FirebaseAppletConfig } from '../firebase';
import { AppId } from '../types/licensing';
import { getAllRegisteredApps } from './appRegistry';
import { BUILT_IN_KEYS } from './licenseCore';

export type RepoTargetRole = 'hub' | 'client';
export type RepoFileActionKind = 'create' | 'update' | 'delete';

export interface HubSyncOptions {
  workerUrl?: string;
  firebaseConfig?: FirebaseAppletConfig | null;
  hybridLegacySupport?: boolean;
  includeCleanup?: boolean;
}

export interface RepoTargetSpec {
  id: string;
  repo: string;
  title: string;
  role: RepoTargetRole;
  appId?: AppId;
}

export interface RepoPlannedAction {
  id: string;
  repo: string;
  path: string;
  kind: RepoFileActionKind;
  reason: string;
  selected: boolean;
  sha?: string;
  content?: string;
  diffPreview?: string;
  dangerous?: boolean;
}

export interface RepoAnalysisResult {
  target: RepoTargetSpec;
  defaultBranch: string;
  allFiles: string[];
  actions: RepoPlannedAction[];
  error?: string;
}

export interface RepoActionExecutionResult {
  actionId: string;
  repo: string;
  path: string;
  kind: RepoFileActionKind;
  ok: boolean;
  message: string;
  commitUrl?: string;
}

export const HUB_GITHUB_REPO = 'vladsinkevich3/license-core';

const ALLOWED_ADMIN_EMAILS_LIST = [
  'vladsinkevich3@gmail.com',
  'vladautodesk2024@gmail.com',
  'vladantigravity05122026@gmail.com',
];

export function getRepoTargetsForSync(): RepoTargetSpec[] {
  const registered = getAllRegisteredApps();
  const list: RepoTargetSpec[] = [
    {
      id: 'license-core',
      repo: HUB_GITHUB_REPO,
      title: 'Единый Центр Лицензий (GitHub Pages)',
      role: 'hub',
    },
  ];

  const seenRepos = new Set<string>([HUB_GITHUB_REPO.toLowerCase()]);
  for (const app of registered) {
    const repo = (app.githubRepo || '').trim();
    if (!repo || !repo.includes('/')) continue;
    if (seenRepos.has(repo.toLowerCase())) continue;
    seenRepos.add(repo.toLowerCase());
    list.push({
      id: app.id,
      repo,
      title: app.title,
      role: 'client',
      appId: app.id,
    });
  }

  return list;
}

export function encodeUtf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function decodeBase64ToUtf8(base64: string): string {
  const cleaned = base64.replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

export function buildGitHubPagesStaticWorkflow(): string {
  return `# Workflow for building Vite + React app and deploying ./dist to GitHub Pages
name: Deploy Vite app to GitHub Pages

on:
  push:
    branches: ["main"]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: "pages"
  cancel-in-progress: false

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@v4
      - name: Set up Node.js
        uses: actions/setup-node@v4
        with:
          node-version: "22"
          cache: ""
      - name: Install dependencies
        run: npm install --legacy-peer-deps
      - name: Build app
        run: npm run build
      - name: Setup Pages
        uses: actions/configure-pages@v5
      - name: Upload built artifact
        uses: actions/upload-pages-artifact@v3
        with:
          path: "./dist"

  deploy:
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    needs: build
    steps:
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v5
`;
}

export function patchViteConfigContent(original: string | null): string {
  if (!original || !original.trim()) {
    return `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
});
`;
  }

  if (/\bbase\s*:\s*['"`]\.\/['"`]/.test(original)) {
    return original;
  }

  if (/\bbase\s*:\s*['"`][^'"`]*['"`]/.test(original)) {
    return original.replace(/\bbase\s*:\s*['"`][^'"`]*['"`]/, "base: './'");
  }

  if (/defineConfig\s*\(\s*\{/.test(original)) {
    return original.replace(/defineConfig\s*\(\s*\{/, "defineConfig({\n  base: './',");
  }

  return original;
}

// ============================================================================
// Лексер / сканер сбалансированных скобок (безопасен при шаблонных строках ${...})
// ============================================================================

function findMatchingDelim(source: string, openIdx: number, openChar: '{' | '[', closeChar: '}' | ']'): number {
  if (openIdx < 0 || source[openIdx] !== openChar) return -1;

  type LexState =
    | { kind: 'code' }
    | { kind: 'single' }
    | { kind: 'double' }
    | { kind: 'line_comment' }
    | { kind: 'block_comment' }
    | { kind: 'template' }
    | { kind: 'template_expr'; braceDepth: number };

  const stack: LexState[] = [{ kind: 'code' }];
  let depth = 0;

  for (let i = openIdx; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1] || '';
    const top = stack[stack.length - 1];

    if (top.kind === 'line_comment') {
      if (ch === '\n') stack.pop();
      continue;
    }

    if (top.kind === 'block_comment') {
      if (ch === '*' && next === '/') {
        stack.pop();
        i++;
      }
      continue;
    }

    if (top.kind === 'single') {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === "'") stack.pop();
      continue;
    }

    if (top.kind === 'double') {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === '"') stack.pop();
      continue;
    }

    if (top.kind === 'template') {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === '`') {
        stack.pop();
        continue;
      }
      if (ch === '$' && next === '{') {
        stack.push({ kind: 'template_expr', braceDepth: 0 });
        i++;
        continue;
      }
      continue;
    }

    // top is 'code' or 'template_expr'
    if (ch === '/' && next === '/') {
      stack.push({ kind: 'line_comment' });
      i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      stack.push({ kind: 'block_comment' });
      i++;
      continue;
    }
    if (ch === "'") {
      stack.push({ kind: 'single' });
      continue;
    }
    if (ch === '"') {
      stack.push({ kind: 'double' });
      continue;
    }
    if (ch === '`') {
      stack.push({ kind: 'template' });
      continue;
    }

    if (top.kind === 'template_expr') {
      if (ch === '{') {
        top.braceDepth++;
      } else if (ch === '}') {
        if (top.braceDepth === 0) {
          stack.pop(); // return to 'template'
        } else {
          top.braceDepth--;
        }
      }
      continue;
    }

    if (ch === openChar) {
      depth++;
    } else if (ch === closeChar) {
      depth--;
      if (depth === 0) {
        return i;
      }
    }
  }

  return -1;
}

function findMatchingParen(source: string, openParenIdx: number): number {
  if (openParenIdx < 0 || source[openParenIdx] !== '(') return -1;
  let depth = 0;
  let quote: string | null = null;
  for (let i = openParenIdx; i < source.length; i++) {
    const ch = source[i];
    if (quote) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function replaceIfConditionBlock(
  source: string,
  headerRegex: RegExp,
  replacement: string
): string {
  let cursor = 0;
  let result = '';

  while (cursor < source.length) {
    const slice = source.slice(cursor);
    const match = slice.match(headerRegex);
    if (!match || match.index === undefined) {
      result += slice;
      break;
    }

    const matchStart = cursor + match.index;
    const parenIdx = source.indexOf('(', matchStart);
    const parenEnd = parenIdx !== -1 ? findMatchingParen(source, parenIdx) : -1;
    if (parenEnd === -1) {
      result += source.slice(cursor, matchStart + match[0].length);
      cursor = matchStart + match[0].length;
      continue;
    }

    let braceStart = parenEnd + 1;
    while (braceStart < source.length && /\s/.test(source[braceStart])) {
      braceStart++;
    }
    if (source[braceStart] !== '{') {
      result += source.slice(cursor, matchStart + match[0].length);
      cursor = matchStart + match[0].length;
      continue;
    }

    const braceEnd = findMatchingDelim(source, braceStart, '{', '}');
    if (braceEnd === -1) {
      result += source.slice(cursor);
      break;
    }

    result += source.slice(cursor, matchStart) + replacement;
    cursor = braceEnd + 1;
  }

  return result;
}

function replaceFunctionBlock(
  source: string,
  signatureRegex: RegExp,
  replacement: string
): string {
  const match = source.match(signatureRegex);
  if (!match || match.index === undefined) return source;
  const startIdx = match.index;
  // Find body opening brace: after parameter list ')' and optional return type
  const parenIdx = source.indexOf('(', startIdx);
  const parenEnd = parenIdx !== -1 ? findMatchingParen(source, parenIdx) : -1;
  if (parenEnd === -1) return source;
  // Find the first '{' at top-level after parenEnd (skipping return type annotations with '{ ... }')
  let braceStart = -1;
  let angleOrTypeDepth = 0;
  for (let i = parenEnd + 1; i < source.length; i++) {
    const ch = source[i];
    if (ch === '<') angleOrTypeDepth++;
    else if (ch === '>' && angleOrTypeDepth > 0) angleOrTypeDepth--;
    else if (ch === '{') {
      // Check if previous non-space char is ':' (return type object literal like `{ allowed: boolean }`)
      let j = i - 1;
      while (j > parenEnd && /\s/.test(source[j])) j--;
      if (source[j] === ':' || source[j] === '|') {
        const typeEnd = findMatchingDelim(source, i, '{', '}');
        if (typeEnd !== -1) {
          i = typeEnd;
          continue;
        }
      }
      braceStart = i;
      break;
    }
  }
  if (braceStart === -1) return source;
  const braceEnd = findMatchingDelim(source, braceStart, '{', '}');
  if (braceEnd === -1) return source;
  return `${source.slice(0, startIdx)}${replacement}${source.slice(braceEnd + 1)}`;
}

function getAppCalcMappingSnippet(appId: string): {
  calc1: string;
  calc2: string;
  mod1: string;
  mod2: string;
} {
  if (appId === 'ecology') {
    return { calc1: 'ecology_1', calc2: 'ecology_2', mod1: 'calc_3', mod2: 'calc_4' };
  }
  if (appId === 'tgu') {
    return { calc1: 'tgu_1', calc2: 'tgu_1', mod1: 'calc_5', mod2: 'calc_5' };
  }
  return { calc1: 'thermophysics_1', calc2: 'thermophysics_2', mod1: 'calc_1', mod2: 'calc_2' };
}

function ensureNamedImports(
  source: string,
  modulePath: string,
  names: string[]
): string {
  const escaped = modulePath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const importStmtRegex = new RegExp(
    `^[ \\t]*import[ \\t]+(?!type\\b)(?:([A-Za-z_$][\\w$]*)[ \\t]*(?:,[ \\t]*\\{([^}]*)\\})?|\\{([^}]*)\\})[ \\t]*from[ \\t]*['"]${escaped}['"];?[ \\t]*\\r?\\n?`,
    'gm'
  );
  const matches = [...source.matchAll(importStmtRegex)];

  if (matches.length > 0) {
    let defaultIdent = '';
    let wasMultiLine = false;
    const rawTokens: string[] = [];

    for (const m of matches) {
      if (!defaultIdent && m[1]) defaultIdent = m[1].trim();
      const namedBody = m[2] ?? m[3] ?? '';
      if (namedBody.includes('\n')) wasMultiLine = true;
      for (const piece of namedBody.split(',')) {
        const cleaned = piece.trim();
        if (cleaned) rawTokens.push(cleaned);
      }
    }

    const seenKeys = new Set<string>();
    const dedupedTokens: string[] = [];
    for (const token of rawTokens) {
      const withoutType = token.replace(/^type\s+/, '');
      const asParts = withoutType.split(/\s+as\s+/);
      const localKey = (asParts[asParts.length - 1] || '').trim();
      if (!localKey || seenKeys.has(localKey)) continue;
      seenKeys.add(localKey);
      dedupedTokens.push(token);
    }

    const hadDuplicates = matches.length > 1 || dedupedTokens.length !== rawTokens.length;
    const missing = names.filter((n) => !seenKeys.has(n));
    if (!hadDuplicates && missing.length === 0) {
      return source;
    }

    const finalTokens = [...dedupedTokens, ...missing];
    let mergedImport: string;
    if (finalTokens.length === 0 && defaultIdent) {
      mergedImport = `import ${defaultIdent} from '${modulePath}';\n`;
    } else if (defaultIdent) {
      mergedImport = wasMultiLine
        ? `import ${defaultIdent}, {\n  ${finalTokens.join(',\n  ')},\n} from '${modulePath}';\n`
        : `import ${defaultIdent}, { ${finalTokens.join(', ')} } from '${modulePath}';\n`;
    } else {
      mergedImport = wasMultiLine
        ? `import {\n  ${finalTokens.join(',\n  ')},\n} from '${modulePath}';\n`
        : `import { ${finalTokens.join(', ')} } from '${modulePath}';\n`;
    }

    let result = '';
    let cursor = 0;
    matches.forEach((m, idx) => {
      const start = m.index ?? 0;
      const end = start + m[0].length;
      result += source.slice(cursor, start);
      if (idx === 0) {
        result += mergedImport;
      }
      cursor = end;
    });
    result += source.slice(cursor);
    return result;
  }

  // Insert right after last top-level import
  const importLine = `import { ${names.join(', ')} } from '${modulePath}';\n`;
  const lastImportMatch = [...source.matchAll(/^import[\s\S]*?from\s+['"][^'"]+['"];?[ \t]*\n/gm)].pop();
  if (lastImportMatch && lastImportMatch.index !== undefined) {
    const insertAt = lastImportMatch.index + lastImportMatch[0].length;
    return `${source.slice(0, insertAt)}${importLine}${source.slice(insertAt)}`;
  }
  return `${importLine}${source}`;
}

function extractFunctionParamNames(paramsText: string): string[] {
  const result: string[] = [];
  let depthParen = 0;
  let depthAngle = 0;
  let depthBrace = 0;
  let depthBracket = 0;
  let current = '';

  const flush = () => {
    const cleaned = current.trim();
    current = '';
    if (!cleaned) return;
    const beforeDefault = cleaned.split('=')[0].trim();
    const beforeType = beforeDefault.split(':')[0].trim().replace(/\?$/, '').replace(/^\.\.\./, '');
    if (/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(beforeType)) {
      result.push(beforeType);
    }
  };

  for (let i = 0; i < paramsText.length; i++) {
    const ch = paramsText[i];
    if (ch === '(') depthParen++;
    else if (ch === ')' && depthParen > 0) depthParen--;
    else if (ch === '<') depthAngle++;
    else if (ch === '>' && depthAngle > 0) depthAngle--;
    else if (ch === '{') depthBrace++;
    else if (ch === '}' && depthBrace > 0) depthBrace--;
    else if (ch === '[') depthBracket++;
    else if (ch === ']' && depthBracket > 0) depthBracket--;
    else if (ch === ',' && depthParen === 0 && depthAngle === 0 && depthBrace === 0 && depthBracket === 0) {
      flush();
      continue;
    }
    current += ch;
  }
  flush();
  return result;
}

function injectOrReplaceFunctionHook(
  source: string,
  fnName: string,
  marker: string,
  buildHook: (params: string[], body: string) => string
): string {
  // Самолечение: удаляем ошибочно вставленный ранее блок CENTRAL_CF_ADMIN_* из return-типа Promise<{ ... }>
  let cleanSource = source.replace(
    /(\):\s*Promise<\{[ \t]*\r?\n)[ \t]*\/\/\s*CENTRAL_CF_ADMIN_[A-Z0-9_]+[\s\S]*?\/\/\s*END_CENTRAL_CF_ADMIN_[A-Z0-9_]+[ \t]*\r?\n/g,
    '$1'
  );

  const sigRegex = new RegExp(`export\\s+(?:async\\s+)?function\\s+${fnName}\\s*\\(`);
  const match = cleanSource.match(sigRegex);
  if (!match || match.index === undefined) return cleanSource;

  const startIdx = match.index;
  const openParenIdx = cleanSource.indexOf('(', startIdx);
  const closeParenIdx = openParenIdx !== -1 ? findMatchingParen(cleanSource, openParenIdx) : -1;
  if (closeParenIdx === -1) return cleanSource;

  const paramsText = cleanSource.slice(openParenIdx + 1, closeParenIdx);
  const params = extractFunctionParamNames(paramsText);

  let braceStart = -1;
  let angleDepth = 0;
  for (let i = closeParenIdx + 1; i < cleanSource.length; i++) {
    const ch = cleanSource[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i++;
      while (i < cleanSource.length) {
        if (cleanSource[i] === '\\') {
          i += 2;
          continue;
        }
        if (cleanSource[i] === quote) break;
        i++;
      }
      continue;
    }
    if (ch === '<') {
      angleDepth++;
    } else if (ch === '>' && cleanSource[i - 1] !== '=' && angleDepth > 0) {
      angleDepth--;
    } else if (ch === '{') {
      let j = i - 1;
      while (j > closeParenIdx && /\s/.test(cleanSource[j])) j--;
      if (
        angleDepth > 0 ||
        cleanSource[j] === ':' ||
        cleanSource[j] === '|' ||
        cleanSource[j] === '&' ||
        cleanSource[j] === '<' ||
        cleanSource[j] === ','
      ) {
        const typeEnd = findMatchingDelim(cleanSource, i, '{', '}');
        if (typeEnd !== -1) {
          i = typeEnd;
          continue;
        }
      }
      braceStart = i;
      break;
    }
  }
  if (braceStart === -1) return cleanSource;
  const braceEnd = findMatchingDelim(cleanSource, braceStart, '{', '}');
  if (braceEnd === -1) return cleanSource;

  const body = cleanSource.slice(braceStart + 1, braceEnd);
  const startMarker = `// ${marker}`;
  const endMarker = `// END_${marker}`;
  const hookCode = buildHook(params, body).trim();
  if (!hookCode) return cleanSource;

  const wrappedHook = `\n  ${startMarker}\n  ${hookCode.replace(/\n/g, '\n  ')}\n  ${endMarker}\n`;

  const existingStart = body.indexOf(startMarker);
  const existingEnd = existingStart !== -1 ? body.indexOf(endMarker, existingStart) : -1;
  let nextBody: string;
  if (existingStart !== -1 && existingEnd !== -1) {
    const lineStart = body.lastIndexOf('\n', existingStart);
    const sliceFrom = lineStart !== -1 ? lineStart : existingStart;
    const afterEnd = existingEnd + endMarker.length;
    nextBody = `${body.slice(0, sliceFrom)}${wrappedHook}${body.slice(afterEnd).replace(/^\s*\n/, '')}`;
  } else {
    nextBody = `${wrappedHook}${body.replace(/^\n/, '')}`;
  }

  return `${cleanSource.slice(0, braceStart + 1)}${nextBody}${cleanSource.slice(braceEnd)}`;
}

// ============================================================================
// Патчинг src/logic/license.ts (с поддержкой старых ключей и авто-лечением синтаксиса)
// ============================================================================

function formatBuiltInKeysForApp(appId: string, originalSource: string): string {
  const targetSubject =
    appId === 'ecology' ? 'ecology' : appId === 'tgu' ? 'tgu' : 'teplofiz';
  const keys = BUILT_IN_KEYS.filter((k) => k.subject === targetSubject);
  const includeSubject = /\bsubject\s*[?:]/.test(originalSource);
  const includeAppDomain = /\bappDomain\s*[?:]/.test(originalSource);

  const items = keys.map((k) => {
    const lines = [
      `    scope: '${k.scope}',`,
      ...(includeSubject ? [`    subject: '${k.subject}',`] : []),
      ...(includeAppDomain
        ? [`    appDomain: '${k.subject === 'teplofiz' ? 'teplofizika' : k.subject}',`]
        : []),
      `    code: '${k.code}',`,
      `    hash: '${k.hash}',`,
      `    pairId: '${k.pairId}',`,
      `    ownerName: '${k.ownerName.replace(/'/g, "\\'")}',`,
    ];
    return `  {\n${lines.join('\n')}\n  }`;
  });

  return `[\n${items.join(',\n')},\n]`;
}

export function patchLocalLicenseTsStrictCentral(
  original: string,
  appId: string,
  options?: { hybridLegacySupport?: boolean }
): string {
  const hybridLegacySupport = options?.hybridLegacySupport ?? true;
  let next = original;

  if (hybridLegacySupport) {
    // 1a. Гибридный режим: восстанавливаем встроенные (старые) ключи, если они были ранее очищены,
    //     или сохраняем существующий массив BUILT_IN_KEYS без очистки.
    const clearedPattern =
      /(export const BUILT_IN_KEYS[^=]*=\s*)\[\]\s*(?:\/\*\s*очищено:[^*]*\*\/\s*)+/g;
    if (clearedPattern.test(next)) {
      const restoredArray = formatBuiltInKeysForApp(appId, next);
      next = next.replace(
        /(export const BUILT_IN_KEYS[^=]*=\s*)\[\]\s*(?:\/\*\s*очищено:[^*]*\*\/\s*)+/g,
        `$1${restoredArray}`
      );
    } else {
      const emptyMatch = next.match(/(export const BUILT_IN_KEYS[^=]*=\s*)\[\s*\]/);
      if (emptyMatch) {
        const restoredArray = formatBuiltInKeysForApp(appId, next);
        next = next.replace(
          /(export const BUILT_IN_KEYS[^=]*=\s*)\[\s*\]/,
          `$1${restoredArray}`
        );
      }
    }
  } else {
    // 1b. Строгий режим без резервных ключей: безопасная очистка BUILT_IN_KEYS
    next = next.replace(
      /(\[\]\s*(?:\/\*\s*очищено:[^*]*\*\/\s*){2,})/g,
      `[] /* очищено: строгая проверка через Единый Центр (${appId}) */`
    );
    const builtInMatch = next.match(/export const BUILT_IN_KEYS[^=]*=\s*\[/);
    if (
      builtInMatch &&
      builtInMatch.index !== undefined &&
      !next.includes('очищено: строгая проверка через Единый Центр')
    ) {
      const startIdx = builtInMatch.index;
      const eqIdx = next.indexOf('=', startIdx);
      const eqBracketIdx = eqIdx !== -1 ? next.indexOf('[', eqIdx) : -1;
      if (eqBracketIdx !== -1) {
        const endIdx = findMatchingDelim(next, eqBracketIdx, '[', ']');
        if (endIdx !== -1) {
          const before = next.slice(0, eqBracketIdx);
          const after = next.slice(endIdx + 1);
          next = `${before}[] /* очищено: строгая проверка через Единый Центр (${appId}) */${after}`;
        }
      }
    }
  }

  // 2. Авто-лечение сломанного блока из прошлой версии патчера:
  //    /* Единый ключ Центра поддерживается во всех расчётах Экологии */;\n    }
  next = next.replace(
    /\/\*\s*Единый ключ Центра поддерживается во всех расчётах Экологии\s*\*\/\s*;?[ \t]*\n[ \t]*\}/g,
    '/* Единый ключ Центра поддерживается во всех расчётах Экологии */'
  );

  // 3. Безопасная замена неповреждённого блока appDomain === 'teplofizika'
  if (appId === 'ecology') {
    next = replaceIfConditionBlock(
      next,
      /if\s*\(\s*localRec\.appDomain\s*===\s*'teplofizika'\s*\)/,
      `/* Единый ключ Центра поддерживается во всех расчётах Экологии */`
    );
  }

  // 4. Неограниченное количество мастер-лицензий (снимаем проверку лимита 3 в локальной логике)
  next = next.replace(
    /if\s*\(\s*currentForApp\.length\s*>=\s*MAX_MASTER_KEYS_PER_APP\s*\)/g,
    'if (false)'
  );
  next = next.replace(
    /&&\s*byApp\[appId\]\.length\s*<\s*MAX_MASTER_KEYS_PER_APP/g,
    ''
  );
  next = next.replace(
    /\.slice\(0,\s*MAX_MASTER_KEYS_PER_APP\)/g,
    ''
  );

  // 5. Гарантируем dispatchLicenseChangeEvent() внутри lockCalculation и clearCalculationLock,
  //    чтобы React UI мгновенно получал обновление статуса фиксации расчёта
  const lockStart = next.indexOf('export function lockCalculation');
  const lockEnd = next.indexOf('export function clearCalculationLock');
  if (lockStart !== -1 && lockEnd !== -1 && lockEnd > lockStart) {
    let lockFn = next.slice(lockStart, lockEnd);
    if (!lockFn.includes('dispatchLicenseChangeEvent')) {
      lockFn = lockFn.replace(
        /(\n[ \t]*\}\s*catch\s*\(err\)\s*\{\s*\n\s*console\.error\('Ошибка сохранения фиксации расчета)/,
        `\n    dispatchLicenseChangeEvent();$1`
      );
      next = `${next.slice(0, lockStart)}${lockFn}${next.slice(lockEnd)}`;
    }
  }

  const clearLockStart = next.indexOf('export function clearCalculationLock');
  const clearLicStart = next.indexOf('export function clearLicense');
  if (clearLockStart !== -1 && clearLicStart !== -1 && clearLicStart > clearLockStart) {
    let clearFn = next.slice(clearLockStart, clearLicStart);
    if (!clearFn.includes('dispatchLicenseChangeEvent')) {
      clearFn = clearFn.replace(
        /(storage\.removeItem\([^)]+\);)/,
        `$1\n    dispatchLicenseChangeEvent();`
      );
      next = `${next.slice(0, clearLockStart)}${clearFn}${next.slice(clearLicStart)}`;
    }
  }

  return next;
}

// ============================================================================
// Патчинг src/logic/firebaseLicense.ts (Cloudflare Workers + D1 + Legacy Keys)
// ============================================================================

function buildCloudflareClientHelperSnippet(options?: {
  workerUrl?: string;
  hybridLegacySupport?: boolean;
}): string {
  const defaultHybrid = options?.hybridLegacySupport !== false ? 'true' : 'false';
  const fallbackWorkerUrl =
    (options?.workerUrl || '').trim().replace(/\/+$/, '').replace(/'/g, '') ||
    'https://license-core-api.vladsinkevich4.workers.dev';
  const legacyHashes = BUILT_IN_KEYS.map((k) => `'${k.hash}'`).join(', ');
  return `
// CENTRAL_CLOUDFLARE_CLIENT_V1
interface CentralHubJsonConfig {
  provider?: string;
  workerUrl?: string;
  hybridLegacySupport?: boolean;
}

const CENTRAL_HUB_CONFIG_GLOB = import.meta.glob<{ default?: CentralHubJsonConfig }>(
  ['../central-hub-config.json', '../../central-hub-config.json', '/central-hub-config.json'],
  { eager: true }
);

const KNOWN_LEGACY_KEY_HASHES = new Set<string>([
  ${legacyHashes},
]);

export function getCentralCloudflareConfig(): { workerUrl: string; hybridLegacySupport: boolean } {
  let cfg: CentralHubJsonConfig | null = null;
  for (const key of Object.keys(CENTRAL_HUB_CONFIG_GLOB)) {
    const mod = CENTRAL_HUB_CONFIG_GLOB[key];
    const candidate =
      mod && typeof mod === 'object'
        ? mod.default ?? (mod as unknown as CentralHubJsonConfig)
        : null;
    if (
      candidate &&
      typeof candidate === 'object' &&
      ('workerUrl' in candidate || 'provider' in candidate)
    ) {
      cfg = candidate;
      break;
    }
  }
  const rawUrl =
    (typeof cfg?.workerUrl === 'string' && cfg.workerUrl.trim()
      ? cfg.workerUrl.trim().replace(/\\/+$/, '')
      : '') ||
    (typeof import.meta !== 'undefined' &&
    typeof (import.meta as any).env?.VITE_CLOUDFLARE_WORKER_URL === 'string' &&
    (import.meta as any).env.VITE_CLOUDFLARE_WORKER_URL.trim()
      ? (import.meta as any).env.VITE_CLOUDFLARE_WORKER_URL.trim().replace(/\\/+$/, '')
      : '') ||
    '${fallbackWorkerUrl}';
  const hybridLegacySupport =
    typeof cfg?.hybridLegacySupport === 'boolean'
      ? cfg.hybridLegacySupport
      : ${defaultHybrid};
  return { workerUrl: rawUrl, hybridLegacySupport };
}

// Сессия администратора ЕЦУЛ (Cloudflare D1) в рамках текущей вкладки браузера
const CF_ADMIN_TOKEN_STORAGE_KEY = 'cf_hub_admin_token_v1';
let _cfAdminToken: string | null = (() => {
  try {
    if (typeof window !== 'undefined') {
      const urlObj = new URL(window.location.href);
      const qToken = urlObj.searchParams.get('adminToken');
      if (qToken) {
        sessionStorage.setItem(CF_ADMIN_TOKEN_STORAGE_KEY, qToken);
        urlObj.searchParams.delete('adminToken');
        try {
          window.history.replaceState(null, '', urlObj.toString());
        } catch {
          // ignore history errors
        }
        return qToken;
      }
    }
    return typeof sessionStorage !== 'undefined'
      ? sessionStorage.getItem(CF_ADMIN_TOKEN_STORAGE_KEY)
      : null;
  } catch {
    return null;
  }
})();
const _cfAdminListeners = new Set<(signedIn: boolean) => void>();
const _cfAdminDataListeners = new Set<() => void>();

export function isCloudflareAdminSignedIn(): boolean {
  return Boolean(_cfAdminToken);
}

export function getCloudflareAdminToken(): string | null {
  return _cfAdminToken;
}

export function storeCloudflareAdminToken(token: string): void {
  const clean = token.trim();
  _cfAdminToken = clean || null;
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (clean) sessionStorage.setItem(CF_ADMIN_TOKEN_STORAGE_KEY, clean);
      else sessionStorage.removeItem(CF_ADMIN_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
  _cfAdminListeners.forEach((fn) => {
    try {
      fn(Boolean(_cfAdminToken));
    } catch {
      // ignore
    }
  });
  if (clean) notifyCloudflareAdminDataRefresh();
}

export function subscribeCloudflareAdminSession(cb: (signedIn: boolean) => void): () => void {
  _cfAdminListeners.add(cb);
  cb(isCloudflareAdminSignedIn());
  return () => {
    _cfAdminListeners.delete(cb);
  };
}

export function subscribeCloudflareAdminDataChanges(cb: () => void): () => void {
  _cfAdminDataListeners.add(cb);
  const onDomRefresh = () => cb();
  if (typeof window !== 'undefined') {
    window.addEventListener('cf_hub_admin_data_refresh', onDomRefresh);
  }
  return () => {
    _cfAdminDataListeners.delete(cb);
    if (typeof window !== 'undefined') {
      window.removeEventListener('cf_hub_admin_data_refresh', onDomRefresh);
    }
  };
}

export function notifyCloudflareAdminDataRefresh(): void {
  _cfAdminDataListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore
    }
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('cf_hub_admin_data_refresh'));
  }
}

export function notifyCloudflareLicenseUpdated(keyHash?: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('cf_hub_license_updated', { detail: { keyHash } }));
  }
}

export function subscribeCloudflareLicenseUpdated(
  keyHash: string | null | undefined,
  cb: () => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const customEv = ev as CustomEvent<{ keyHash?: string }>;
    if (!keyHash || !customEv.detail?.keyHash || customEv.detail.keyHash === keyHash) {
      cb();
    }
  };
  window.addEventListener('cf_hub_license_updated', handler);
  return () => window.removeEventListener('cf_hub_license_updated', handler);
}

export async function loginCentralCloudflareAdmin(
  password: string
): Promise<{ success: boolean; message?: string }> {
  const { workerUrl } = getCentralCloudflareConfig();
  if (!workerUrl) return { success: false, message: 'Cloudflare Worker URL не настроен.' };
  try {
    const res = await fetch(\`\${workerUrl}/api/auth/login\`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ password }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      return { success: false, message: err?.error || \`Ошибка входа (HTTP \${res.status})\` };
    }
    const data = (await res.json()) as { token?: string };
    if (data?.token) {
      storeCloudflareAdminToken(data.token);
      return { success: true };
    }
    return { success: false, message: 'Токен администратора не получен.' };
  } catch (e) {
    return {
      success: false,
      message:
        e instanceof Error && !e.message.includes('Failed to fetch')
          ? e.message
          : 'Ошибка сети при подключении к серверу ЕЦУЛ (Cloudflare Worker).',
    };
  }
}

export function logoutCentralCloudflareAdmin(): void {
  storeCloudflareAdminToken('');
}

export async function cfAdminRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const { workerUrl } = getCentralCloudflareConfig();
  if (!workerUrl) throw new Error('Cloudflare Worker URL не настроен.');
  if (!_cfAdminToken) throw new Error('ADMIN_CF_AUTH_REQUIRED: Требуется вход администратора ЕЦУЛ.');
  const headers = new Headers(init?.headers);
  headers.set('Authorization', \`Bearer \${_cfAdminToken}\`);
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  if (init?.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  let res: Response;
  try {
    res = await fetch(\`\${workerUrl}\${path}\`, {
      cache: 'no-store',
      ...init,
      headers,
    });
  } catch {
    throw new Error('Ошибка сети при подключении к серверу ЕЦУЛ (Cloudflare Worker).');
  }
  if (res.status === 401) {
    logoutCentralCloudflareAdmin();
    throw new Error('ADMIN_CF_AUTH_REQUIRED: Сессия администратора ЕЦУЛ истекла. Введите пароль снова.');
  }
  if (!res.ok) {
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData?.error || \`HTTP \${res.status}: Ошибка операции ЕЦУЛ\`);
  }
  return res.json() as Promise<T>;
}

export function buildManagedLicenseFromCloudflare(
  raw: Record<string, unknown>,
  fallbackAppId = 'thermophysics'
): any {
  const keyHash = String(raw.keyHash || raw.key_hash || '');
  const masterApps = Array.isArray(raw.masterApps) ? raw.masterApps : [];
  const enabledCalculations =
    raw.enabledCalculations && typeof raw.enabledCalculations === 'object'
      ? raw.enabledCalculations
      : {};
  const scopeRaw = raw.scope === 'basement' ? 'basement' : 'cipher';
  const subjectRaw =
    typeof raw.subject === 'string' && raw.subject
      ? raw.subject
      : fallbackAppId === 'ecology'
      ? 'ecology'
      : fallbackAppId === 'tgu'
      ? 'tgu'
      : 'teplofiz';
  return {
    keyHash,
    keyCode: String(raw.keyCode || raw.key_code || \`\${keyHash.slice(0, 12).toUpperCase()}...\`),
    ownerName: String(raw.ownerName || raw.owner_name || 'Пользователь'),
    telegram: typeof raw.telegram === 'string' ? raw.telegram : '',
    phone: typeof raw.phone === 'string' ? raw.phone : '',
    scope: scopeRaw,
    subject: subjectRaw,
    pairId: String(raw.pairId || raw.pair_id || keyHash.slice(0, 12)),
    active: raw.active !== false && raw.active !== 0,
    activated: Boolean(raw.activated),
    activatedAt: raw.activatedAt ?? raw.activated_at ?? null,
    locked: Boolean(raw.locked),
    lockedAt: raw.lockedAt ?? raw.locked_at ?? null,
    rawCipherPreview: String(raw.rawCipherPreview || raw.raw_cipher_preview || ''),
    cipherSnapshot: raw.cipherSnapshot ?? raw.cipher_snapshot ?? null,
    basementOverrides: raw.basementOverrides ?? raw.basement_overrides ?? null,
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    isBuiltIn: Boolean(raw.isBuiltIn ?? raw.is_built_in),
    archived: Boolean(raw.archived),
    isMaster: Boolean(raw.isMaster) || masterApps.length > 0,
    masterApps,
    enabledCalculations,
    autoApproveChangeRequests: Boolean(
      raw.autoApproveChangeRequests ?? raw.auto_approve_change_requests
    ),
    lastAppId:
      typeof (raw.lastAppId ?? raw.last_app_id) === 'string'
        ? String(raw.lastAppId ?? raw.last_app_id)
        : null,
    adminRevision: Number(raw.adminRevision ?? raw.admin_revision ?? 0),
    auditLog: Array.isArray(raw.auditLog) ? raw.auditLog : [],
    createdAt: raw.createdAt ?? raw.created_at ?? null,
    updatedAt: raw.updatedAt ?? raw.updated_at ?? null,
    source: 'cloud',
  };
}

export function buildClientChangeRequestFromCloudflare(raw: Record<string, unknown>): any {
  const statusRaw = String(raw.status || 'pending');
  const changesArr = Array.isArray(raw.requestedChanges)
    ? raw.requestedChanges
    : Array.isArray(raw.changes)
    ? raw.changes
    : [];
  const mappedChanges = changesArr.map((c: any) => ({
    fieldKey: String(c?.fieldKey || 'custom'),
    fieldLabel: String(c?.fieldLabel || 'Параметр'),
    currentValue: String(c?.currentValue || ''),
    requestedValue: String(c?.targetValue ?? c?.requestedValue ?? ''),
    targetValue: String(c?.targetValue ?? c?.requestedValue ?? ''),
    isCustomProposal: Boolean(c?.isCustomProposal || c?.fieldKey === 'custom'),
  }));
  return {
    id: String(raw.id || ''),
    appId: String(raw.appId || raw.app_id || 'thermophysics'),
    scope: raw.scope === 'basement' ? 'basement' : 'cipher',
    pairId: raw.pairId ?? raw.pair_id ?? null,
    keyHash: raw.keyHash ?? raw.key_hash ?? null,
    keyPreview: raw.keyPreview ?? raw.key_preview ?? null,
    requesterName: String(raw.requesterName || raw.requester_name || 'Пользователь'),
    requesterContact: String(
      raw.requesterContact ||
        [raw.telegram, raw.phone].filter(Boolean).join(' · ') ||
        ''
    ),
    telegram: String(raw.telegram || ''),
    phone: String(raw.phone || ''),
    comment: String(raw.message || raw.comment || ''),
    message: String(raw.message || raw.comment || ''),
    requestedCalculations: Array.isArray(raw.requestedCalculations) ? raw.requestedCalculations : [],
    requestedChanges: mappedChanges,
    changes: mappedChanges,
    status: statusRaw,
    autoApproved: Boolean(raw.autoApproved),
    adminComment: typeof raw.adminNote === 'string' ? raw.adminNote : String(raw.adminComment || ''),
    adminNote: typeof raw.adminNote === 'string' ? raw.adminNote : String(raw.adminComment || ''),
    resolvedBy: raw.reviewedBy ?? raw.resolvedBy ?? undefined,
    reviewedBy: raw.reviewedBy ?? raw.resolvedBy ?? undefined,
    resolvedAt: raw.reviewedAt ?? raw.resolvedAt ?? null,
    reviewedAt: raw.reviewedAt ?? raw.resolvedAt ?? null,
    createdAt: raw.createdAt ?? raw.created_at ?? new Date().toISOString(),
    source: 'cloud',
  };
}

// Административные функции для работы с D1 напрямую из клиентских приложений
export async function fetchAdminCloudflareLicenses(): Promise<{ licenses: any[]; masterKeys: any }> {
  return cfAdminRequest<{ licenses: any[]; masterKeys: any }>('/api/admin/licenses');
}

export async function postAdminCloudflareCreateLicense(payload: any): Promise<any> {
  const res = await cfAdminRequest('/api/admin/licenses', { method: 'POST', body: JSON.stringify(payload) });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function postAdminCloudflareImportLicenses(licenses: any[]): Promise<any> {
  const res = await cfAdminRequest('/api/admin/licenses/import', { method: 'POST', body: JSON.stringify({ licenses }) });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function postAdminCloudflareBulkActive(hashes: string[], active: boolean): Promise<any> {
  const res = await cfAdminRequest('/api/admin/licenses/bulk-active', {
    method: 'POST',
    body: JSON.stringify({ keyHashes: hashes, hashes, active }),
  });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function postAdminCloudflareBulkArchive(hashes: string[], archived: boolean): Promise<any> {
  const res = await cfAdminRequest('/api/admin/licenses/bulk-archive', {
    method: 'POST',
    body: JSON.stringify({ keyHashes: hashes, hashes, archived }),
  });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function postAdminCloudflareBulkDelete(hashes: string[]): Promise<any> {
  const res = await cfAdminRequest('/api/admin/licenses/bulk-delete', {
    method: 'POST',
    body: JSON.stringify({ keyHashes: hashes, hashes }),
  });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function patchAdminCloudflareLicense(keyHash: string, payload: any): Promise<any> {
  const res = await cfAdminRequest(\`/api/admin/licenses/\${encodeURIComponent(keyHash)}\`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  notifyCloudflareAdminDataRefresh();
  notifyCloudflareLicenseUpdated(keyHash);
  return res;
}

export async function postAdminCloudflareSetMasters(appId: string, hashes: string[]): Promise<any> {
  const res = await cfAdminRequest('/api/admin/masters', { method: 'POST', body: JSON.stringify({ appId, hashes }) });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function fetchAdminCloudflareChangeRequests(): Promise<any[]> {
  const data = await cfAdminRequest<{ requests?: any[]; changeRequests?: any[] }>('/api/admin/change-requests');
  return data.requests ?? data.changeRequests ?? [];
}

export async function patchAdminCloudflareChangeRequest(
  id: string,
  status: string,
  adminNote?: string,
  applyChanges = false
): Promise<any> {
  const mappedStatus = status === 'resolved' ? 'approved' : status;
  const res = await cfAdminRequest(\`/api/admin/change-requests/\${encodeURIComponent(id)}\`, {
    method: 'PATCH',
    body: JSON.stringify({ status: mappedStatus, adminNote, applyChanges }),
  });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function deleteAdminCloudflareChangeRequest(id: string): Promise<any> {
  const res = await cfAdminRequest(\`/api/admin/change-requests/\${encodeURIComponent(id)}\`, { method: 'DELETE' });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function fetchAdminCloudflareChangeLogs(): Promise<any[]> {
  const data = await cfAdminRequest<{ logs?: any[] }>('/api/admin/change-logs');
  return data.logs || [];
}

export async function postAdminCloudflareManualChangeLog(payload: any): Promise<any> {
  const res = await cfAdminRequest('/api/admin/change-logs', { method: 'POST', body: JSON.stringify(payload) });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function deleteAdminCloudflareChangeLog(id: string): Promise<any> {
  const res = await cfAdminRequest(\`/api/admin/change-logs/\${encodeURIComponent(id)}\`, { method: 'DELETE' });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function putAdminCloudflareCreatorContact(contact: any): Promise<any> {
  const res = await cfAdminRequest('/api/admin/settings/creator_contact', {
    method: 'PUT',
    body: JSON.stringify({ value: contact }),
  });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function fetchPublicCloudflareCreatorContact(): Promise<any | null> {
  const { workerUrl } = getCentralCloudflareConfig();
  if (!workerUrl) return null;
  try {
    const res = await fetch(\`\${workerUrl}/api/settings/public\`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as { creatorContact?: any; creator_contact?: any };
    return data?.creatorContact ?? data?.creator_contact ?? null;
  } catch {
    return null;
  }
}

async function fetchCloudflareLicenseDoc(keyHash: string): Promise<{
  configured: boolean;
  exists: boolean;
  license: Record<string, unknown> | null;
}> {
  const { workerUrl } = getCentralCloudflareConfig();
  if (!workerUrl) {
    return { configured: false, exists: false, license: null };
  }
  let res: Response;
  try {
    res = await fetch(\`\${workerUrl}/api/licenses/\${encodeURIComponent(keyHash)}\`, {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw new Error('Ошибка сети при обращении к ЕЦУЛ (Cloudflare Worker).');
  }
  if (res.status === 404) {
    return { configured: true, exists: false, license: null };
  }
  if (!res.ok) {
    throw new Error(\`Cloudflare Worker HTTP \${res.status}\`);
  }
  const data = (await res.json()) as {
    exists?: boolean;
    license?: Record<string, unknown> | null;
  };
  return {
    configured: true,
    exists: Boolean(data?.exists && data?.license),
    license: data?.license ?? null,
  };
}

async function postCloudflareClientUpdate(
  keyHash: string,
  payload: Record<string, unknown>
): Promise<boolean> {
  const { workerUrl } = getCentralCloudflareConfig();
  if (!workerUrl) return false;
  try {
    const res = await fetch(
      \`\${workerUrl}/api/licenses/\${encodeURIComponent(keyHash)}/client-update\`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      }
    );
    if (res.ok) {
      notifyCloudflareLicenseUpdated(keyHash);
    }
    return res.ok;
  } catch {
    return false;
  }
}

async function postCloudflareChangeRequest(
  payload: Record<string, unknown>
): Promise<{
  configured: boolean;
  ok: boolean;
  id?: string;
  status?: string;
  autoApproved?: boolean;
  adminNote?: string;
}> {
  const { workerUrl } = getCentralCloudflareConfig();
  if (!workerUrl) return { configured: false, ok: false };
  let res: Response;
  try {
    res = await fetch(\`\${workerUrl}/api/change-requests\`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    return { configured: true, ok: false };
  }
  if (!res.ok) {
    return { configured: true, ok: false };
  }
  const data = (await res.json()) as {
    id?: string;
    status?: string;
    autoApproved?: boolean;
    adminNote?: string;
  };
  return {
    configured: true,
    ok: true,
    id: data.id,
    status: data.status,
    autoApproved: Boolean(data.autoApproved),
    adminNote: data.adminNote,
  };
}
// END_CENTRAL_CLOUDFLARE_CLIENT_V1`;
}

function buildAdminDeepLinkHelperSnippet(appId: string): string {
  const safeAppId = (appId || 'thermophysics').replace(/[^a-zA-Z0-9_-]/g, '');
  return `
// CENTRAL_ADMIN_DEEPLINK_HELPER_V1
export interface CentralAdminLoadedKey {
  keyHash: string;
  keyCode: string;
  pairId: string;
  ownerName: string;
  notes?: string;
  locked: boolean;
  adminRevision: number;
  rawCipherPreview?: string;
  cipherSnapshot?: unknown;
  basementOverrides?: unknown;
  lastAppId?: string | null;
  active: boolean;
  isAdminSignedIn: boolean;
}

export async function loadCentralLicenseByKeyForAdmin(
  rawKey: string
): Promise<CentralAdminLoadedKey | null> {
  const trimmed = rawKey.trim().toUpperCase();
  if (!trimmed) return null;
  const keyHash = await hashLicenseKey(trimmed);
  if (!keyHash) return null;

  try {
    const cfRes = await fetchCloudflareLicenseDoc(keyHash);
    if (cfRes.configured && cfRes.exists && cfRes.license) {
      const cfData = cfRes.license;
      const snapName =
        cfData.cipherSnapshot &&
        typeof cfData.cipherSnapshot === 'object' &&
        'studentName' in cfData.cipherSnapshot &&
        typeof (cfData.cipherSnapshot as Record<string, unknown>).studentName === 'string'
          ? ((cfData.cipherSnapshot as Record<string, unknown>).studentName as string).trim()
          : '';
      return {
        keyHash,
        keyCode: trimmed,
        pairId: typeof cfData.pairId === 'string' && cfData.pairId ? cfData.pairId : keyHash.slice(0, 12),
        ownerName:
          (typeof cfData.ownerName === 'string' && cfData.ownerName.trim()) ||
          snapName ||
          \`Ключ \${trimmed} (${safeAppId})\`,
        notes: typeof cfData.notes === 'string' ? cfData.notes : '',
        locked: Boolean(cfData.locked),
        adminRevision: typeof cfData.adminRevision === 'number' ? cfData.adminRevision : 0,
        rawCipherPreview: typeof cfData.rawCipherPreview === 'string' ? cfData.rawCipherPreview : '',
        cipherSnapshot: cfData.cipherSnapshot ?? null,
        basementOverrides: cfData.basementOverrides ?? null,
        lastAppId: typeof cfData.lastAppId === 'string' ? cfData.lastAppId : null,
        active: cfData.active !== false,
        isAdminSignedIn: isCloudflareAdminSignedIn(),
      };
    }
    if (cfRes.configured && !cfRes.exists) return null;
  } catch {
    // fallback to Firestore only if Worker unavailable
  }

  if (!db) return null;
  const snap = await getDoc(doc(db, LICENSES_COL, keyHash));
  if (!snap.exists()) return null;
  const data = snap.data() as CloudLicenseStateDoc;

  const isAdminSignedIn = Boolean(auth?.currentUser && isSignedInAdmin(auth.currentUser));
  let ownerName =
    (data.cipherSnapshot &&
      typeof data.cipherSnapshot === 'object' &&
      'studentName' in data.cipherSnapshot &&
      typeof (data.cipherSnapshot as Record<string, unknown>).studentName === 'string' &&
      ((data.cipherSnapshot as Record<string, unknown>).studentName as string).trim()) ||
    '';
  let notes = '';

  if (isAdminSignedIn) {
    try {
      const metaSnap = await getDoc(doc(db, ADMIN_LICENSES_COL, keyHash));
      if (metaSnap.exists()) {
        const meta = metaSnap.data() as CloudAdminLicenseMetaDoc;
        if (meta.ownerName) ownerName = meta.ownerName;
        if (meta.notes) notes = meta.notes;
      }
    } catch {
      // ignore if meta read skipped
    }
  }

  return {
    keyHash,
    keyCode: trimmed,
    pairId: data.pairId || keyHash.slice(0, 12),
    ownerName: ownerName || \`Ключ \${trimmed} (${safeAppId})\`,
    notes,
    locked: Boolean(data.locked),
    adminRevision: typeof data.adminRevision === 'number' ? data.adminRevision : 0,
    rawCipherPreview: data.rawCipherPreview || '',
    cipherSnapshot: data.cipherSnapshot ?? null,
    basementOverrides: data.basementOverrides ?? null,
    active: data.active !== false,
    isAdminSignedIn,
  };
}
`;
}

function patchTeplofizSubmitChangeRequestCloud(source: string): string {
  if (!source.includes('export async function submitChangeRequestCloud')) {
    return source;
  }

  const fnStart = source.indexOf('export async function submitChangeRequestCloud');
  const nextExport = source.indexOf('export ', fnStart + 20);
  if (fnStart === -1 || nextExport === -1) return source;

  let fnBody = source.slice(fnStart, nextExport);

  fnBody = fnBody.replace(
    /if\s*\(\s*!cloudPairId\s*\)\s*\{\s*\n\s*return\s*\{\s*syncedToCloud:\s*false,\s*id,\s*reason:\s*'not_in_cloud'\s*\};\s*\n\s*\}/,
    `const resolvedPairId = cloudPairId || input.pairId || input.keyHash.slice(0, 12);`
  );
  fnBody = fnBody.replace(/pairId:\s*cloudPairId,/g, 'pairId: resolvedPairId,');

  if (!fnBody.includes("appId: 'thermophysics'") && !fnBody.includes("payload.appId = 'thermophysics'")) {
    fnBody = fnBody.replace(
      /const cleanContact = \(input\.requesterContact \?\? ''\)\.trim\(\)\.slice\(0, 100\);\s*\n\s*const cleanComment = \(input\.comment \?\? ''\)\.trim\(\)\.slice\(0, 500\);\s*\n\s*if \(cleanName\) payload\.requesterName = cleanName;\s*\n\s*if \(cleanContact\) payload\.requesterContact = cleanContact;\s*\n\s*if \(cleanComment\) payload\.comment = cleanComment;/,
      `const cleanContact = (input.requesterContact ?? '').trim().slice(0, 100);
  const cleanComment = (input.comment ?? '').trim().slice(0, 500);
  const looksLikeTg = cleanContact.startsWith('@') || cleanContact.toLowerCase().includes('t.me/');
  payload.appId = 'thermophysics';
  payload.requesterName = cleanName || 'Пользователь';
  payload.keyPreview = \`Ключ \${input.keyHash.slice(0, 8).toUpperCase()}…\`;
  payload.requestedChanges = cleanChanges.map((c, idx) => {
    const rawC = input.changes?.[idx] as { isCustomProposal?: boolean } | undefined;
    const isCustom = Boolean((c as { isCustomProposal?: boolean }).isCustomProposal || rawC?.isCustomProposal || c.fieldKey === 'custom');
    return {
      fieldKey: c.fieldKey,
      fieldLabel: c.fieldLabel,
      currentValue: c.currentValue || '',
      targetValue: c.requestedValue,
      ...(isCustom ? { isCustomProposal: true } : {}),
    };
  });
  payload.message = cleanComment;
  if (cleanContact) {
    payload.requesterContact = cleanContact;
    if (looksLikeTg) payload.telegram = cleanContact;
    else payload.phone = cleanContact;
  }
  if (cleanComment) payload.comment = cleanComment;`
    );
  } else {
    // Обновляем уже вставленный payload.requestedChanges, чтобы гарантировать передачу isCustomProposal
    fnBody = fnBody.replace(
      /payload\.requestedChanges\s*=\s*cleanChanges\.map\([\s\S]*?\}\)\);/,
      `payload.requestedChanges = cleanChanges.map((c, idx) => {
    const rawC = input.changes?.[idx] as { isCustomProposal?: boolean } | undefined;
    const isCustom = Boolean((c as { isCustomProposal?: boolean }).isCustomProposal || rawC?.isCustomProposal || c.fieldKey === 'custom');
    return {
      fieldKey: c.fieldKey,
      fieldLabel: c.fieldLabel,
      currentValue: c.currentValue || '',
      targetValue: c.requestedValue,
      ...(isCustom ? { isCustomProposal: true } : {}),
    };
  });`
    );
  }

  const cfSubmitReplacement = `try {
    // CENTRAL_CF_CR_SUBMIT_V1: отправка заявки в Cloudflare Workers + D1 (с сохранением фиксации при авто-применении)
    const cfSubmit = await postCloudflareChangeRequest({
      ...payload,
      id,
      appId: 'thermophysics',
      keyHash: input.keyHash,
      pairId: payload.pairId ?? input.pairId ?? input.keyHash.slice(0, 12),
      requestedCalculations: [input.scope === 'basement' ? 'thermophysics_2' : 'thermophysics_1'],
      createdAt: new Date().toISOString(),
    });
    if (cfSubmit.ok) {
      if (cfSubmit.autoApproved) {
        const wantsUnlock = cleanChanges.some(
          (c) => c.fieldKey === 'unlock' || c.fieldKey === 'unlockEconomics'
        );
        try {
          if (wantsUnlock) {
            clearCalculationLock(input.scope);
          } else {
            const refreshed = await fetchCloudflareLicenseDoc(input.keyHash);
            if (refreshed.exists && refreshed.license) {
              const lic = refreshed.license;
              const nextSnap =
                input.scope === 'basement'
                  ? lic.basementOverrides ?? {}
                  : lic.cipherSnapshot ?? {};
              const preview =
                typeof lic.rawCipherPreview === 'string' ? lic.rawCipherPreview : undefined;
              if (lic.locked === false) {
                clearCalculationLock(input.scope);
              } else {
                lockCalculation(input.scope, nextSnap as any, preview);
              }
            }
          }
          notifyCloudflareLicenseUpdated(input.keyHash);
          dispatchLicenseChangeEvent();
        } catch {
          // ignore
        }
      }
      return { syncedToCloud: true, id: cfSubmit.id || id };
    }
    if (!db) {
      return { syncedToCloud: false, id, reason: 'offline' };
    }
`;

  if (fnBody.includes('// CENTRAL_CF_CR_SUBMIT_V1')) {
    fnBody = fnBody.replace(
      /try\s*\{\s*\n\s*\/\/\s*CENTRAL_CF_CR_SUBMIT_V1[\s\S]*?return\s*\{\s*syncedToCloud:\s*false,\s*id,\s*reason:\s*'offline'\s*\};\s*\n\s*\}\s*\n/,
      cfSubmitReplacement
    );
  } else {
    fnBody = fnBody.replace(
      /try\s*\{\s*\n(?:\s*\/\/\s*CENTRAL_AUTO_APPROVE_CR_V1[\s\S]*?)?(?=\s*await setDoc|\s*let isAutoApproved)/,
      cfSubmitReplacement
    );
  }

  const autoApproveFallbackBlock = `// CENTRAL_AUTO_APPROVE_CR_V1: автоматический ответ на заявку, если включён в Едином Центре
    let isAutoApproved = false;
    const hasCustomProposal = cleanChanges.some((c, idx) => {
      const rawC = input.changes?.[idx] as { isCustomProposal?: boolean } | undefined;
      return Boolean((c as { isCustomProposal?: boolean }).isCustomProposal || rawC?.isCustomProposal || c.fieldKey === 'custom');
    });
    try {
      const licSnap = await getDoc(doc(db, LICENSES_COL, input.keyHash));
      if (licSnap.exists() && !hasCustomProposal) {
        const licData = licSnap.data() as Record<string, unknown>;
        if (licData.active !== false && licData.autoApproveChangeRequests === true) {
          isAutoApproved = true;
          payload.status = 'approved';
          payload.autoApproved = true;
          payload.appliedAutomatically = true;
          payload.adminNote = 'Автоматический ответ: заявка одобрена автоматически.';
          payload.adminComment = 'Автоматический ответ: заявка одобрена автоматически.';
          payload.reviewedBy = 'auto_approve';
          payload.resolvedBy = 'auto_approve';
          payload.reviewedAt = now;
          payload.resolvedAt = now;
        }
      }
    } catch {
      // fallback to pending
    }
    await setDoc(doc(db, CHANGE_REQUESTS_COL, id), payload);
    const wantsUnlockFallback = cleanChanges.some(
      (c) => c.fieldKey === 'unlock' || c.fieldKey === 'unlockEconomics'
    );
    if (isAutoApproved && wantsUnlockFallback) {
      try {
        await updateDoc(doc(db, LICENSES_COL, input.keyHash), {
          locked: false,
          lockedAt: null,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // ignore unlock failure
      }
      try {
        clearCalculationLock(input.scope);
        dispatchLicenseChangeEvent();
      } catch {
        // ignore
      }
    }
    return { syncedToCloud: true, id };`;

  if (fnBody.includes('// CENTRAL_AUTO_APPROVE_CR_V1')) {
    fnBody = fnBody.replace(
      /\/\/\s*CENTRAL_AUTO_APPROVE_CR_V1[\s\S]*?return\s*\{\s*syncedToCloud:\s*true,\s*id\s*\};/,
      autoApproveFallbackBlock
    );
  } else {
    fnBody = fnBody.replace(
      /await setDoc\(doc\(db,\s*CHANGE_REQUESTS_COL,\s*id\),\s*payload\);\s*\n\s*return\s*\{\s*syncedToCloud:\s*true,\s*id\s*\};/,
      autoApproveFallbackBlock
    );
  }

  return `${source.slice(0, fnStart)}${fnBody}${source.slice(nextExport)}`;
}

function patchSyncAndParamsForCloudflare(source: string, safeAppId: string): string {
  let next = source;

  // Удаляем первичный отказ if (!db) return; в начале syncLockToCloud, если он ещё есть
  next = next.replace(
    /(export\s+async\s+function\s+syncLockToCloud[^{]*\{)\s*\n\s*if\s*\(\s*!db\s*\)\s*return;\s*/,
    '$1\n  '
  );

  // Удаляем старые маркеры без END_..., чтобы чисто обновить на актуальный V2-блок (сохраняя CENTRAL_CF_CLIENT_UPDATE_V1)
  const syncStart = next.indexOf('export async function syncLockToCloud');
  if (syncStart !== -1) {
    const nextFn = next.indexOf('export ', syncStart + 20);
    const endPos = nextFn !== -1 ? nextFn : next.length;
    let syncBody = next.slice(syncStart, endPos);
    if (syncBody.includes('// CENTRAL_CF_CLIENT_UPDATE_V1') && !syncBody.includes('// END_CENTRAL_CF_CLIENT_UPDATE_V1')) {
      syncBody = syncBody.replace(
        /\n\s*\/\/\s*CENTRAL_CF_CLIENT_UPDATE_V1[\s\S]*?if\s*\(\s*cfOk\s*\|\|\s*!db\s*\)\s*return;\s*\n\s*\}/,
        ''
      );
      next = `${next.slice(0, syncStart)}${syncBody}${next.slice(endPos)}`;
    }
  }

  // Инжектим актуальный блок syncLockToCloud с поддержкой любых сигнатур + lastAppId
  const syncBodyMatch = next.match(/export\s+async\s+function\s+syncLockToCloud\s*\(([^)]*)\)/);
  if (syncBodyMatch) {
    const syncFull = next.slice(next.indexOf('export async function syncLockToCloud'));
    const hasSafePreview = /const\s+safePreview\s*=/.test(syncFull.slice(0, syncFull.indexOf('\nexport ', 20) === -1 ? undefined : syncFull.indexOf('\nexport ', 20)));
    if (hasSafePreview && !syncFull.includes('// CENTRAL_CF_CLIENT_UPDATE_V1')) {
      const sIdx = next.indexOf('export async function syncLockToCloud');
      const nIdx = next.indexOf('export ', sIdx + 20);
      const eIdx = nIdx !== -1 ? nIdx : next.length;
      let sBody = next.slice(sIdx, eIdx);
      const sParams = extractFunctionParamNames(syncBodyMatch[1]);
      const p0 = sParams[0] || 'scope';
      sBody = sBody.replace(
        /(const safePreview\s*=\s*[^;]+;)/,
        `$1\n\n  // CENTRAL_CF_CLIENT_UPDATE_V1\n  const _cfSyncCfg = getCentralCloudflareConfig();\n  const _cfEffectiveHash = (typeof getActiveKeyHash === 'function' ? (getActiveKeyHash(${p0}) || getActiveKeyHash('cipher') || getActiveKeyHash('basement')) : '') || '';\n  if (_cfSyncCfg.workerUrl && _cfEffectiveHash) {\n    const cfPayload: Record<string, unknown> = {\n      locked: true,\n      rawCipherPreview: safePreview,\n      lastAppId: '${safeAppId}',\n      ...(${p0} === 'cipher' ? { cipherSnapshot: cleanSnapshot } : { basementOverrides: cleanSnapshot }),\n    };\n    const cfOk = await postCloudflareClientUpdate(_cfEffectiveHash, cfPayload);\n    if (cfOk || !db) return;\n  }\n  // END_CENTRAL_CF_CLIENT_UPDATE_V1`
      );
      next = `${next.slice(0, sIdx)}${sBody}${next.slice(eIdx)}`;
    } else {
      next = injectOrReplaceFunctionHook(next, 'syncLockToCloud', 'CENTRAL_CF_CLIENT_UPDATE_V1', (params, body) => {
        if (body.includes('const safePreview') && body.includes('// END_CENTRAL_CF_CLIENT_UPDATE_V1')) {
          return '';
        }
        const p0 = params[0] || 'keyHash';
        const p1 = params[1];
        const p2 = params[2];
        if (p0.toLowerCase().includes('scope')) {
          const snapArg = p1 || 'undefined';
          const prevArg = p2 || 'undefined';
          return `const _cfSyncCfg = getCentralCloudflareConfig();
const _cfEffectiveHash = (typeof getActiveKeyHash === 'function' ? (getActiveKeyHash(${p0}) || getActiveKeyHash('cipher') || getActiveKeyHash('basement')) : '') || '';
if (_cfSyncCfg.workerUrl && _cfEffectiveHash) {
  const cfPayload: Record<string, unknown> = {
    locked: true,
    lastAppId: '${safeAppId}',
    ...(typeof ${prevArg} === 'string' ? { rawCipherPreview: String(${prevArg}).slice(0, 200) } : {}),
    ...(${snapArg} !== undefined ? (${p0} === 'cipher' ? { cipherSnapshot: ${snapArg} } : { basementOverrides: ${snapArg} }) : {}),
  };
  const cfOk = await postCloudflareClientUpdate(_cfEffectiveHash, cfPayload);
  if (cfOk || !db) return;
}`;
        }
        const lockExpr = p1 && p1.toLowerCase().includes('lock') ? `Boolean(${p1})` : 'true';
        const snapExpr = p1 && !p1.toLowerCase().includes('lock') ? p1 : undefined;
        return `const _cfSyncCfg = getCentralCloudflareConfig();
const _cfEffectiveHash = (${p0} || '').trim();
if (_cfSyncCfg.workerUrl && _cfEffectiveHash) {
  const cfPayload: Record<string, unknown> = {
    locked: ${lockExpr},
    lastAppId: '${safeAppId}',
    ${snapExpr ? `...(typeof ${snapExpr} === 'object' && ${snapExpr} !== null ? { cipherSnapshot: ${snapExpr} } : {}),` : ''}
    ${p2 ? `...(typeof ${p2} === 'string' ? { rawCipherPreview: String(${p2}).slice(0, 200) } : {}),` : ''}
  };
  const cfOk = await postCloudflareClientUpdate(_cfEffectiveHash, cfPayload);
  if (cfOk || !db) return;
}`;
      });
    }
  }

  // Удаляем старый блок без END_CENTRAL_CF_PARAMS_UPDATE_V1 перед обновлением updateLicenseParamsCloud
  const paramsStart = next.indexOf('export async function updateLicenseParamsCloud');
  if (paramsStart !== -1) {
    const nextFn = next.indexOf('export ', paramsStart + 20);
    const endPos = nextFn !== -1 ? nextFn : next.length;
    let paramsBody = next.slice(paramsStart, endPos);
    if (paramsBody.includes('// CENTRAL_CF_PARAMS_UPDATE_V1') && !paramsBody.includes('// END_CENTRAL_CF_PARAMS_UPDATE_V1')) {
      paramsBody = paramsBody.replace(
        /\n\s*\/\/\s*CENTRAL_CF_PARAMS_UPDATE_V1[\s\S]*?if\s*\(\s*cfOk\s*\|\|\s*!db\s*\)\s*return;\s*\n\s*\}\s*\n\s*\}/,
        ''
      );
      next = `${next.slice(0, paramsStart)}${paramsBody}${next.slice(endPos)}`;
    }
  }

  next = injectOrReplaceFunctionHook(next, 'updateLicenseParamsCloud', 'CENTRAL_CF_PARAMS_UPDATE_V1', (params) => {
    const keyParam = params[0] || 'keyHash';
    const lastParam = params[params.length - 1] || 'payload';
    const payloadParam = params.includes('payload')
      ? 'payload'
      : params.includes('params')
      ? 'params'
      : lastParam !== keyParam
      ? lastParam
      : 'payload';
    return `if (getCentralCloudflareConfig().workerUrl && ${keyParam}) {
  const rawObj = (${payloadParam} && typeof ${payloadParam} === 'object' ? ${payloadParam} : {}) as Record<string, unknown>;
  const cfPayload: Record<string, unknown> = { lastAppId: '${safeAppId}' };
  if ('locked' in rawObj) cfPayload.locked = Boolean(rawObj.locked);
  if ('rawCipherPreview' in rawObj) cfPayload.rawCipherPreview = rawObj.rawCipherPreview;
  if ('cipherSnapshot' in rawObj) cfPayload.cipherSnapshot = rawObj.cipherSnapshot;
  if ('basementOverrides' in rawObj) cfPayload.basementOverrides = rawObj.basementOverrides;
  if ('actionLabel' in rawObj) cfPayload.actionLabel = rawObj.actionLabel;
  if ('details' in rawObj) cfPayload.details = rawObj.details;
  if (!isCloudflareAdminSignedIn()) {
    throw new Error('ADMIN_CF_AUTH_REQUIRED: Введите пароль администратора ЕЦУЛ для сохранения изменений.');
  }
  await patchAdminCloudflareLicense(${keyParam}, cfPayload);
  return;
}`;
  });

  return next;
}

export function patchFirebaseLicenseTsStrictCentral(
  original: string,
  appId: string,
  options?: { workerUrl?: string; hybridLegacySupport?: boolean }
): string {
  const safeAppId = (appId || 'thermophysics').replace(/[^a-zA-Z0-9_-]/g, '');
  const mapping = getAppCalcMappingSnippet(safeAppId);
  const hybridLegacySupport = options?.hybridLegacySupport !== false;
  let next = original;

  // 0. Инжектим актуальный блок CENTRAL_CLOUDFLARE_CLIENT_V1
  const helperSnippet = buildCloudflareClientHelperSnippet({
    workerUrl: options?.workerUrl,
    hybridLegacySupport,
  }).trim();
  const cfEndMarker = '// END_CENTRAL_CLOUDFLARE_CLIENT_V1';
  if (next.includes('// CENTRAL_CLOUDFLARE_CLIENT_V1') && next.includes(cfEndMarker)) {
    const startIdx = next.indexOf('// CENTRAL_CLOUDFLARE_CLIENT_V1');
    const endIdx = next.indexOf(cfEndMarker, startIdx) + cfEndMarker.length;
    next = `${next.slice(0, startIdx)}${helperSnippet}${next.slice(endIdx)}`;
  } else {
    const colAnchor = next.search(/(?:export\s+)?const\s+LICENSES_COL\s*=/);
    if (colAnchor !== -1) {
      next = `${next.slice(0, colAnchor)}${helperSnippet}\n\n${next.slice(colAnchor)}`;
    } else {
      const lastImportMatch = [
        ...next.matchAll(/^import[\s\S]*?from\s+['"][^'"]+['"];?[ \t]*\n/gm),
      ].pop();
      if (lastImportMatch && lastImportMatch.index !== undefined) {
        const insertAt = lastImportMatch.index + lastImportMatch[0].length;
        next = `${next.slice(0, insertAt)}\n${helperSnippet}\n\n${next.slice(insertAt)}`;
      } else {
        next = `${helperSnippet}\n\n${next}`;
      }
    }
  }

  // Определяем, является ли файл уже нативно-единым (как TGU-lock)
  const isNativeUnified =
    next.includes('normalizeEnabledCalculations') && next.includes('hasAnyAccessForApp');

  if (isNativeUnified) {
    // 1. Удаляем лишний ранее вставленный helper hasCentralGranularAccess, если он есть
    if (next.includes('// CENTRAL_STRICT_ACCESS_HELPER_V1')) {
      next = replaceFunctionBlock(
        next,
        /\/\/\s*CENTRAL_STRICT_ACCESS_HELPER_V1\s*\n\s*function\s+hasCentralGranularAccess/,
        ''
      );
    }

    // 2. Удаляем дублированные поля из CloudLicenseStateDoc (приведшие к конфликту типов в TGU-lock)
    next = next.replace(
      /isMaster\?:\s*boolean;\s*\n\s*masterApps\?:\s*string\[\];\s*\n\s*enabledCalculations\?:\s*Record<string,\s*boolean>;\s*\n\s*allowedModules\?:\s*Record<string,\s*boolean>;\s*\n(\s*masterApps\?:)/g,
      'isMaster?: boolean;\n$1'
    );

    // 3. Гибридный или строгий режим в activateLicenseWithCloud
    const actStart = next.indexOf('export async function activateLicenseWithCloud');
    const syncStart = next.indexOf('export async function syncLockToCloud');
    if (actStart !== -1 && syncStart !== -1) {
      let actBody = next.slice(actStart, syncStart);
      const localCallMatch = actBody.match(/activateLicenseLocal\([^)]+\)/);
      const localCall = localCallMatch
        ? localCallMatch[0]
        : 'activateLicenseLocal(scope, trimmed, expectedSubject)';

      if (!hybridLegacySupport) {
        actBody = actBody.replace(
          /if\s*\(\s*VALID_HASHES\[scope\]\.has\(keyHash\)\s*\|\|\s*BUILT_IN_KEYS\.some\([^\n]*\)\s*\)\s*\{[\s\S]*?return activateLicenseLocal\([^)]*\);\s*\}/g,
          `if (getSavedKeySnapshot(keyHash)) {
          return ${localCall};
        }`
        );

        actBody = actBody.replace(
          /const localAttempt\s*=\s*await activateLicenseLocal\([^)]*\);/g,
          `const localAttempt = getSavedKeySnapshot(keyHash)
        ? await ${localCall}
        : ({
            success: false,
            message: 'Ключ не найден в локальном кеше. Подключитесь к интернету для проверки в Едином Центре.',
          } as Awaited<ReturnType<typeof activateLicenseLocal>>);`
        );

        if (!actBody.includes('STRICT_CENTRAL_MISS_RETURN')) {
          actBody = actBody.replace(
            /\/\/\s*Запасной путь:[^\n]*\n\s*return activateLicenseLocal\([^)]*\);/,
            `// STRICT_CENTRAL_MISS_RETURN: локальные встроенные ключи отключены
  return {
    success: false,
    message: 'Ключ не найден в Едином Центре Лицензий. Проверьте правильность ключа или подключение к интернету.',
  };`
          );
        }
      } else {
        // Гибридный режим: снимаем старую блокировку резервных ключей, если она была вставлена ранее
        actBody = actBody.replace(
          /\/\/\s*STRICT_CENTRAL_MISS_RETURN:[^\n]*\n\s*return\s*\{[\s\S]*?\};/,
          `// HYBRID_LEGACY_FALLBACK: поддержка старых/встроенных ключей как резервных\n  return ${localCall};`
        );
      }

      // Инжектим/обновляем проверку Cloudflare Workers + D1 перед обращением к Firestore
      const unifiedCfProbe = `// CENTRAL_CF_ACTIVATE_PROBE_V1: сначала проверяем ключ в Едином Центре (Cloudflare Workers + D1)
  const _cfCfg = getCentralCloudflareConfig();
  let _cfSnap: { exists: () => boolean; data: () => CloudLicenseStateDoc } | null = null;
  let _cfOnline = false;
  let _cfError: string | null = null;
  if (_cfCfg.workerUrl) {
    try {
      const _cfRes = await fetchCloudflareLicenseDoc(keyHash);
      if (_cfRes.configured) {
        if (_cfRes.exists && _cfRes.license) {
          _cfOnline = true;
          _cfSnap = {
            exists: () => true,
            data: () => _cfRes.license as unknown as CloudLicenseStateDoc,
          };
        } else {
          if (_cfCfg.hybridLegacySupport) {
            const _legacyAttempt = await ${localCall};
            if (_legacyAttempt.success) return _legacyAttempt;
          }
          return {
            success: false,
            message: 'Ключ не найден в Едином Центре Лицензий (Cloudflare D1). Проверьте правильность ввода.',
          };
        }
      }
    } catch (cfErr) {
      _cfError = cfErr instanceof Error ? cfErr.message : 'Ошибка сети';
      console.warn('[Cloudflare D1] Ошибка сети при проверке ключа:', cfErr);
    }
  }
  // END_CENTRAL_CF_ACTIVATE_PROBE_V1`;

      if (actBody.includes('// CENTRAL_CF_ACTIVATE_PROBE_V1') && actBody.includes('// END_CENTRAL_CF_ACTIVATE_PROBE_V1')) {
        actBody = actBody.replace(
          /\/\/\s*CENTRAL_CF_ACTIVATE_PROBE_V1[\s\S]*?\/\/\s*END_CENTRAL_CF_ACTIVATE_PROBE_V1/,
          unifiedCfProbe
        );
      } else if (actBody.includes('// CENTRAL_CF_ACTIVATE_PROBE_V1')) {
        actBody = actBody.replace(
          /\/\/\s*CENTRAL_CF_ACTIVATE_PROBE_V1[\s\S]*?\n\s*console\.warn\('\[Cloudflare D1\][^']*', cfErr\);\s*\n\s*\}\s*\n\s*\}/,
          unifiedCfProbe
        );
      } else {
        actBody = actBody.replace(
          /(const keyHash = await hashLicenseKey\(trimmed\);)/,
          `$1\n  ${unifiedCfProbe}`
        );
      }

      // В ТГУ проверка онлайн: заменяем if (db && ...) на if ((_cfSnap || db) && ...)
      actBody = actBody.replace(
        /if\s*\(\s*db\s*&&\s*\/[^^]+\.test\(keyHash\)\s*\)/,
        'if ((_cfSnap || db) && /^[a-f0-9]{64}$/.test(keyHash))'
      );

      // В ТГУ чтение документа: если есть _cfSnap, используем его без ожидания Firestore Promise.race
      actBody = actBody.replace(
        /const snap\s*=\s*await Promise\.race\(\[\s*\n\s*getDoc\(doc\(db,\s*LICENSES_COL,\s*keyHash\)\),[\s\S]*?\]\);/,
        `const snap = _cfSnap ?? (db ? await Promise.race([
        getDoc(doc(db, LICENSES_COL, keyHash)),
        new Promise<never>((_, reject) =>
          window.setTimeout(() => reject(new Error('firestore-timeout')), 3500)
        ),
      ]) : { exists: () => false, data: () => ({} as CloudLicenseStateDoc) });`
      );

      actBody = actBody.replace(/if\s*\(\s*!db\s*\)/g, 'if (!_cfSnap && !db)');
      actBody = actBody.replace(
        /const docRef = doc\(db,\s*LICENSES_COL,\s*keyHash\);\s*\n\s*const snap = await getDoc\(docRef\);/,
        `const docRef = !_cfSnap && db ? doc(db, LICENSES_COL, keyHash) : null;\n    const snap = _cfSnap ?? (docRef ? await getDoc(docRef) : { exists: () => false, data: () => ({} as CloudLicenseStateDoc) });`
      );
      actBody = actBody.replace(
        /const snap = await getDoc\(doc\(db,\s*LICENSES_COL,\s*keyHash\)\);/,
        `const snap = _cfSnap ?? (db ? await getDoc(doc(db, LICENSES_COL, keyHash)) : { exists: () => false, data: () => ({} as CloudLicenseStateDoc) });`
      );

      // Обновление activated: при наличии _cfOnline отправляем в Cloudflare D1
      if (!actBody.includes('postCloudflareClientUpdate(keyHash, { activated: true')) {
        actBody = actBody.replace(
          /await updateDoc\(doc\(db,\s*LICENSES_COL,\s*keyHash\),\s*\{([\s\S]*?activated:\s*true[\s\S]*?)\}\);/,
          `if (_cfOnline) {
          await postCloudflareClientUpdate(keyHash, { activated: true, lastAppId: '${safeAppId}' });
        } else if (db) {
          await updateDoc(doc(db, LICENSES_COL, keyHash), {$1});
        }`
        );

        actBody = actBody.replace(
          /await updateDoc\(docRef,\s*\{(\s*activated:\s*true[\s\S]*?)\}\);/,
          `if (_cfOnline) {\n        await postCloudflareClientUpdate(keyHash, { activated: true, lastAppId: '${safeAppId}' });\n      } else if (docRef) {\n        await updateDoc(docRef, {$1});\n      }`
        );
      }

      // Предотвращаем ложные сообщения «Подключитесь к интернету» при работе через Cloudflare Worker
      if (!actBody.includes('if (_cfCfg.workerUrl && !_cfSnap)')) {
        actBody = actBody.replace(
          /(const\s*\{\s*isOffline\s*\}\s*=\s*isPermissionOrOfflineError\(err\);)/,
          `$1\n      if (_cfCfg.workerUrl && !_cfSnap) {\n        return {\n          success: false,\n          message: _cfError ? \`Не удалось связаться с ЕЦУЛ: \${_cfError}\` : 'Ключ не найден в Едином Центре Лицензий. Проверьте правильность ввода.',\n        };\n      }`
        );
      }

      next = `${next.slice(0, actStart)}${actBody}${next.slice(syncStart)}`;
    }
  } else {
    // Legacy-репозитории (E-c-o-l-o-g-y-lock и teplofiz-lock)

    // 1. Авто-лечение сломанного блока /* Единый ключ Центра поддерживается напрямую... */;\n        }
    next = next.replace(
      /\/\*\s*Единый ключ Центра поддерживается напрямую через enabledCalculations\/masterApps\s*\*\/\s*;?[ \t]*\n[ \t]*\}/g,
      '/* Единый ключ Центра поддерживается напрямую через enabledCalculations/masterApps */'
    );

    // 2. Авто-лечение сломанного хвоста «», а не «${SCOPES_INFO[scope].title}».» от прошлой небалансной regex-замены
    next = next.replace(
      /(\bmessage:\s*['"]Для этого ключа не открыт доступ к выбранному расчёту в Едином Центре Лицензий\.['"],?\s*\n\s*\};\s*\n\s*\})[ \t]*»,[^\n]*SCOPES_INFO\[scope\]\.title[^\n]*\n\s*\};\s*\n\s*\}/g,
      '$1'
    );

    // 3. Дедупликация полей в CloudLicenseStateDoc, если они были вставлены дважды
    next = next.replace(
      /(masterApps\?:\s*string\[\];\s*\n\s*enabledCalculations\?:\s*Record<string,\s*boolean>;\s*\n\s*allowedModules\?:\s*Record<string,\s*boolean>;\s*\n)\s*masterApps\?:\s*string\[\];\s*\n\s*enabledCalculations\?:\s*Record<string,\s*boolean>;\s*\n\s*allowedModules\?:\s*Record<string,\s*boolean>;\s*\n/g,
      '$1'
    );

    // 4. Вставка helper hasCentralGranularAccess
    const helperMarker = 'CENTRAL_STRICT_ACCESS_HELPER_V1';
    if (!next.includes(helperMarker)) {
      const helperCode = `
// ${helperMarker}
function hasCentralGranularAccess(
  data: Record<string, unknown>,
  scope: string
): { allowed: boolean; isMasterForApp: boolean } {
  const targetApp = '${safeAppId}';
  const masterApps = Array.isArray(data.masterApps) ? (data.masterApps as string[]) : null;
  const isMasterForApp = masterApps
    ? masterApps.includes(targetApp)
    : Boolean(data.isMaster);

  if (isMasterForApp) {
    return { allowed: true, isMasterForApp: true };
  }

  const calcs =
    data.enabledCalculations && typeof data.enabledCalculations === 'object'
      ? (data.enabledCalculations as Record<string, unknown>)
      : null;
  if (calcs) {
    const wantedCalc = scope === 'basement' ? '${mapping.calc2}' : '${mapping.calc1}';
    if (wantedCalc in calcs) {
      return { allowed: Boolean(calcs[wantedCalc]), isMasterForApp: false };
    }
    if ('${mapping.calc1}' in calcs || '${mapping.calc2}' in calcs) {
      return {
        allowed: Boolean(calcs['${mapping.calc1}'] || calcs['${mapping.calc2}']),
        isMasterForApp: false,
      };
    }
  }

  const mods =
    data.allowedModules && typeof data.allowedModules === 'object' && !Array.isArray(data.allowedModules)
      ? (data.allowedModules as Record<string, unknown>)
      : null;
  if (mods) {
    const wantedMod = scope === 'basement' ? '${mapping.mod2}' : '${mapping.mod1}';
    if (wantedMod in mods) {
      return { allowed: Boolean(mods[wantedMod]), isMasterForApp: false };
    }
  }

  return {
    allowed: data.scope === scope,
    isMasterForApp: false,
  };
}
`;
      const colAnchor = next.indexOf("const LICENSES_COL = 'licenses';");
      if (colAnchor !== -1) {
        next = `${next.slice(0, colAnchor)}${helperCode}\n${next.slice(colAnchor)}`;
      } else {
        next = `${helperCode}\n${next}`;
      }
    }

    // 5. Безопасная замена блока data.appDomain === 'teplofizika'
    next = replaceIfConditionBlock(
      next,
      /if\s*\(\s*data\.appDomain\s*===\s*'teplofizika'\s*\)/,
      `/* Единый ключ Центра поддерживается напрямую через enabledCalculations/masterApps */`
    );

    // 6. Поля в CloudLicenseStateDoc
    if (!next.includes('masterApps?:')) {
      next = next.replace(
        /isMaster\?:\s*boolean;/,
        `isMaster?: boolean;\n  masterApps?: string[];\n  enabledCalculations?: Record<string, boolean>;\n  allowedModules?: Record<string, boolean>;`
      );
    }

    // 7. Безопасная замена старой проверки isKeyMaster / active / scope
    if (next.includes('const isKeyMaster = Boolean(data.isMaster);')) {
      next = next.replace(
        'const isKeyMaster = Boolean(data.isMaster);',
        `const centralAccess = hasCentralGranularAccess(data as unknown as Record<string, unknown>, scope);\n        const isKeyMaster = centralAccess.isMasterForApp;`
      );
    }
    next = replaceIfConditionBlock(
      next,
      /if\s*\(\s*data\.scope\s*!==\s*scope\s*&&\s*!isKeyMaster\s*\)/,
      `if (!centralAccess.allowed) {
          return {
            success: false,
            message: 'Для этого ключа не открыт доступ к выбранному расчёту в Едином Центре Лицензий.',
          };
        }`
    );

    // 8. Исправление activateLicenseWithCloud + Cloudflare D1 + Hybrid Legacy fallback
    const actStart = next.indexOf('export async function activateLicenseWithCloud');
    const syncStart = next.indexOf('export async function syncLockToCloud');
    if (actStart !== -1 && syncStart !== -1) {
      let actBody = next.slice(actStart, syncStart);
      const localCallMatch = actBody.match(/activateLicenseLocal\([^)]+\)/);
      const localCall = localCallMatch ? localCallMatch[0] : 'activateLicenseLocal(scope, trimmed)';

      // Фикс master targetScope и одновременной активации cipher + basement для мастер-ключа
      actBody = actBody.replace(
        /const targetScope:\s*(?:LicenseScope|string)\s*=\s*data\.scope;/g,
        'const targetScope: LicenseScope = scope;'
      );

      if (!actBody.includes('CENTRAL_MASTER_BOTH_SCOPES_V1')) {
        actBody = actBody.replace(
          /saveActiveLicenseSession\(targetScope,\s*keyHash,\s*\{([\s\S]*?)\}\);/,
          `// CENTRAL_MASTER_BOTH_SCOPES_V1: мастер открывает обе области приложения
          saveActiveLicenseSession('cipher', keyHash, {$1});
          saveActiveLicenseSession('basement', keyHash, {$1});`
        );
      }

      // Авто-активация смежной области (cipher <-> basement), если единый ключ открывает оба расчёта
      if (!actBody.includes('CENTRAL_SIBLING_SYNC_V1')) {
        actBody = actBody.replace(
          /(\n\s*return\s*\{\s*\n\s*success:\s*true,\s*\n\s*keyHash,\s*\n\s*activatedScope:\s*scope,\s*\n\s*isCloud:\s*true,\s*\n\s*restored:\s*Boolean\(cloudSnap\))/,
          `
        // CENTRAL_SIBLING_SYNC_V1: единый ключ (UNI-...) может открывать сразу оба расчёта
        const siblingScope: LicenseScope = scope === 'cipher' ? 'basement' : 'cipher';
        const siblingAccess = hasCentralGranularAccess(
          data as unknown as Record<string, unknown>,
          siblingScope
        );
        if (siblingAccess.allowed) {
          saveActiveLicenseSession(siblingScope, keyHash, {
            isCloud: true,
            adminRevision: data.adminRevision ?? 0,
            isMaster: siblingAccess.isMasterForApp,
          });
          const siblingSnap =
            siblingScope === 'cipher' ? data.cipherSnapshot ?? null : data.basementOverrides ?? null;
          if (data.locked && !siblingAccess.isMasterForApp) {
            lockCalculation(siblingScope, (siblingSnap ?? {}) as any, data.rawCipherPreview);
          }
        }
$1`
        );
      } else {
        actBody = actBody.replace(
          /if\s*\(\s*data\.locked\s*&&\s*siblingSnap\s*\)\s*\{\s*\n\s*lockCalculation\(siblingScope,\s*siblingSnap,\s*data\.rawCipherPreview\);\s*\n\s*\}/,
          `if (data.locked && !siblingAccess.isMasterForApp) {\n            lockCalculation(siblingScope, (siblingSnap ?? {}) as any, data.rawCipherPreview);\n          }`
        );
      }

      if (!hybridLegacySupport) {
        actBody = actBody.replace(
          /if\s*\(\s*VALID_HASHES\[scope\]\.has\(keyHash\)\s*\|\|\s*BUILT_IN_KEYS\.some\([^\n]*\)\s*\)\s*\{[\s\S]*?return activateLicenseLocal\([^)]*\);\s*\}/g,
          `if (getSavedKeySnapshot(keyHash)) {
          return ${localCall};
        }`
        );

        if (!actBody.includes('STRICT_CENTRAL_MISS_RETURN')) {
          actBody = actBody.replace(
            /\/\/\s*Если облачной записи нет и ключ старого формата[\s\S]*?return activateLicenseLocal\([^)]*\);/,
            `// STRICT_CENTRAL_MISS_RETURN: строгая проверка только через Единый Центр
  return {
    success: false,
    message: 'Ключ не найден в Едином Центре Лицензий. Проверьте правильность ключа или подключение к интернету.',
  };`
          );
        }

        if (!actBody.includes('if (!snap.exists())')) {
          actBody = actBody.replace(
            /(const snap = [\s\S]*?\);\s*\n\s*)(if\s*\(\s*snap\.exists\(\)\s*\)\s*\{)/,
            `$1if (!snap.exists()) {
        return {
          success: false,
          message: 'Ключ не найден в Едином Центре Лицензий. Проверьте правильность ввода.',
        };
      }
      $2`
          );
        }
      } else {
        // Гибридный режим: снимаем жёсткий отказ, если !snap.exists(), и разрешаем резервный локальный ключ
        actBody = actBody.replace(
          /\/\/\s*STRICT_CENTRAL_MISS_RETURN:[^\n]*\n\s*return\s*\{[\s\S]*?\};/,
          `// HYBRID_LEGACY_FALLBACK: проверяем старые/встроенные ключи\n  return ${localCall};`
        );
        actBody = actBody.replace(
          /if\s*\(\s*!snap\.exists\(\)\s*\)\s*\{\s*\n\s*return\s*\{\s*\n\s*success:\s*false,\s*\n\s*message:\s*'Ключ не найден в Едином Центре Лицензий\. Проверьте правильность ввода\.',?\s*\n\s*\};\s*\n\s*\}/g,
          `if (!snap.exists()) {
        if (getCentralCloudflareConfig().hybridLegacySupport) {
          const legacyRes = await ${localCall};
          if (legacyRes.success) return legacyRes;
        }
        return {
          success: false,
          message: 'Ключ не найден в Едином Центре Лицензий. Проверьте правильность ввода.',
        };
      }`
        );
      }

      // Подключаем/обновляем Cloudflare Workers + D1 внутрь activateLicenseWithCloud
      const legacyCfProbe = `// CENTRAL_CF_ACTIVATE_PROBE_V1: проверка ключа в Едином Центре (Cloudflare Workers + D1)
  const _cfCfg = getCentralCloudflareConfig();
  let _cfSnap: { exists: () => boolean; data: () => CloudLicenseStateDoc } | null = null;
  let _cfOnline = false;
  let _cfError: string | null = null;
  if (_cfCfg.workerUrl) {
    try {
      const _cfRes = await fetchCloudflareLicenseDoc(keyHash);
      if (_cfRes.configured) {
        if (_cfRes.exists && _cfRes.license) {
          _cfOnline = true;
          _cfSnap = {
            exists: () => true,
            data: () => _cfRes.license as unknown as CloudLicenseStateDoc,
          };
        } else {
          if (_cfCfg.hybridLegacySupport) {
            const _legacyAttempt = await ${localCall};
            if (_legacyAttempt.success) return _legacyAttempt;
          }
          return {
            success: false,
            message: 'Ключ не найден в Едином Центре Лицензий (Cloudflare D1). Проверьте правильность ввода.',
          };
        }
      }
    } catch (cfErr) {
      _cfError = cfErr instanceof Error ? cfErr.message : 'Ошибка сети';
      console.warn('[Cloudflare D1] Ошибка сети при проверке ключа:', cfErr);
    }
  }
  // END_CENTRAL_CF_ACTIVATE_PROBE_V1`;

      if (actBody.includes('// CENTRAL_CF_ACTIVATE_PROBE_V1') && actBody.includes('// END_CENTRAL_CF_ACTIVATE_PROBE_V1')) {
        actBody = actBody.replace(
          /\/\/\s*CENTRAL_CF_ACTIVATE_PROBE_V1[\s\S]*?\/\/\s*END_CENTRAL_CF_ACTIVATE_PROBE_V1/,
          legacyCfProbe
        );
      } else if (actBody.includes('// CENTRAL_CF_ACTIVATE_PROBE_V1')) {
        actBody = actBody.replace(
          /\/\/\s*CENTRAL_CF_ACTIVATE_PROBE_V1[\s\S]*?\n\s*console\.warn\('\[Cloudflare D1\][^']*', cfErr\);\s*\n\s*\}\s*\n\s*\}/,
          legacyCfProbe
        );
      } else {
        actBody = actBody.replace(
          /(const keyHash = await hashLicenseKey\(trimmed\);)/,
          `$1\n  ${legacyCfProbe}`
        );
      }

      actBody = actBody.replace(/if\s*\(\s*!db\s*\)/g, 'if (!_cfSnap && !db)');
      actBody = actBody.replace(
        /const docRef = doc\(db,\s*LICENSES_COL,\s*keyHash\);\s*\n\s*const snap = await getDoc\(docRef\);/,
        `const docRef = !_cfSnap && db ? doc(db, LICENSES_COL, keyHash) : null;\n    const snap = _cfSnap ?? (docRef ? await getDoc(docRef) : { exists: () => false, data: () => ({} as CloudLicenseStateDoc) });`
      );
      actBody = actBody.replace(
        /const snap = await getDoc\(doc\(db,\s*LICENSES_COL,\s*keyHash\)\);/,
        `const snap = _cfSnap ?? (db ? await getDoc(doc(db, LICENSES_COL, keyHash)) : { exists: () => false, data: () => ({} as CloudLicenseStateDoc) });`
      );
      if (!actBody.includes('postCloudflareClientUpdate(keyHash, { activated: true')) {
        actBody = actBody.replace(
          /await updateDoc\(docRef,\s*\{([\s\S]*?)\}\);/,
          `if (_cfOnline) {\n        await postCloudflareClientUpdate(keyHash, { activated: true, lastAppId: '${safeAppId}' });\n      } else if (docRef) {\n        await updateDoc(docRef, {$1});\n      }`
        );
        actBody = actBody.replace(
          /await updateDoc\(doc\(db,\s*LICENSES_COL,\s*keyHash\),\s*\{([\s\S]*?)\}\);/,
          `if (_cfOnline) {\n        await postCloudflareClientUpdate(keyHash, { activated: true, lastAppId: '${safeAppId}' });\n      } else if (db) {\n        await updateDoc(doc(db, LICENSES_COL, keyHash), {$1});\n      }`
        );
      }

      // Предотвращаем ложный сброс в catch "Подключитесь к интернету" при работе через Cloudflare Worker
      if (!actBody.includes('if (_cfCfg.workerUrl && !_cfSnap)')) {
        actBody = actBody.replace(
          /(const\s*\{\s*isOffline\s*\}\s*=\s*isPermissionOrOfflineError\(err\);)/,
          `$1\n      if (_cfCfg.workerUrl && !_cfSnap) {\n        return {\n          success: false,\n          message: _cfError ? \`Не удалось связаться с ЕЦУЛ: \${_cfError}\` : 'Ключ не найден в Едином Центре Лицензий. Проверьте правильность ввода.',\n        };\n      }`
        );
      }

      // При повторном вводе не-мастер ключа: если расчёт зафиксирован в ЕЦУЛ, гарантированно восстанавливаем блокировку даже при пустом snapshot
      actBody = actBody.replace(
        /if\s*\(\s*data\.locked\s*&&\s*cloudSnap\s*\)\s*\{\s*\n\s*lockCalculation\([^)]+\);\s*\n\s*\}/g,
        `if (data.locked && !isKeyMaster) {\n        const effectiveSnap = (scope === 'cipher' ? data.cipherSnapshot : data.basementOverrides) || {};\n        lockCalculation(targetScope, effectiveSnap as any, data.rawCipherPreview);\n      }`
      );

      next = `${next.slice(0, actStart)}${actBody}${next.slice(syncStart)}`;
    }

    // 9. syncLockToCloud: проверяем isMasterForApp, а не общий data.isMaster
    next = next.replace(
      /if\s*\(\s*!existingData\.active\s*\|\|\s*existingData\.isMaster\s*\)\s*return;/g,
      `if (!existingData.active || hasCentralGranularAccess(existingData as unknown as Record<string, unknown>, scope).isMasterForApp) return;`
    );

    // 10. subscribeToActiveLicenseCloud: cache-aware удаление, Cloudflare polling и мгновенная синхронизация параметров с фиксацией
    next = next.replace(
      /if\s*\(\s*!snap\.exists\(\)\s*\)\s*\{\s*\n(?:\s*\/\/[^\n]*\n)?\s*return;\s*\n\s*\}/,
      `if (!snap.exists()) {
        const allowLegacyKeep = getCentralCloudflareConfig().hybridLegacySupport && KNOWN_LEGACY_KEY_HASHES.has(keyHash);
        if (!snap.metadata?.fromCache && !allowLegacyKeep) {
          clearLicense(scope);
          callbacks.onRevoked();
        }
        return;
      }`
    );

    const subStart = next.indexOf('export function subscribeToActiveLicenseCloud');
    if (subStart !== -1) {
      let subPart = next.slice(subStart);
      if (!subPart.includes('hasCentralGranularAccess')) {
        subPart = subPart.replace(
          /(if\s*\(\s*data\.active\s*===\s*false\s*\)\s*\{\s*\n\s*clearLicense\(scope\);\s*\n\s*callbacks\.onRevoked\(\);\s*\n\s*return;\s*\n\s*\})/,
          `$1
      const centralCheck = hasCentralGranularAccess(data as unknown as Record<string, unknown>, scope);
      if (!centralCheck.allowed) {
        clearLicense(scope);
        callbacks.onRevoked();
        return;
      }`
        );
      }
      subPart = subPart.replace(
        /const incomingMaster\s*=\s*Boolean\(data\.isMaster\);/g,
        'const incomingMaster = centralCheck.isMasterForApp;'
      );

      const cfPollBlock = `// CENTRAL_CF_SUB_POLL_V1: периодическая сверка активной лицензии с Cloudflare D1
  let _cfDisposed = false;
  let _cfTimer: ReturnType<typeof setInterval> | null = null;
  let _cfUnsubLocalUpdate: (() => void) | null = null;
  let _lastCfRevision = -1;
  const _pollCloudflare = async () => {
    if (_cfDisposed || typeof keyHash !== 'string' || !keyHash) return;
    const _cfg = getCentralCloudflareConfig();
    if (!_cfg.workerUrl) return;
    try {
      const cfRes = await fetchCloudflareLicenseDoc(keyHash);
      if (_cfDisposed || !cfRes.configured) return;
      if (!cfRes.exists || !cfRes.license) {
        const allowLegacyKeep = _cfg.hybridLegacySupport && KNOWN_LEGACY_KEY_HASHES.has(keyHash);
        if (!allowLegacyKeep) {
          clearLicense(scope);
          callbacks.onRevoked();
        }
        return;
      }
      const cfData = cfRes.license;
      if (cfData.active === false) {
        clearLicense(scope);
        callbacks.onRevoked();
        return;
      }
      const cfAccess = hasCentralGranularAccess(cfData, scope);
      if (!cfAccess.allowed) {
        clearLicense(scope);
        callbacks.onRevoked();
        return;
      }
      const rev = typeof cfData.adminRevision === 'number' ? cfData.adminRevision : 0;
      const localSess = typeof getLicenseSession === 'function' ? getLicenseSession(scope) : null;
      const localRev = typeof localSess?.adminRevision === 'number' ? localSess.adminRevision : -1;
      const hasNewRevision = (_lastCfRevision !== -1 && rev !== _lastCfRevision) || (localRev !== -1 && rev > localRev);
      if (hasNewRevision) {
        if (typeof saveActiveLicenseSession === 'function') {
          saveActiveLicenseSession(scope, keyHash, {
            isCloud: true,
            adminRevision: rev,
            isMaster: cfAccess.isMasterForApp,
          });
        }
        if (cfData.locked && !cfAccess.isMasterForApp) {
          const nextSnap = (scope === 'cipher' ? cfData.cipherSnapshot : cfData.basementOverrides) ?? {};
          lockCalculation(scope, nextSnap as any, typeof cfData.rawCipherPreview === 'string' ? cfData.rawCipherPreview : undefined);
        } else if (cfData.locked === false) {
          clearCalculationLock(scope);
        }
        const shaped = {
          ...cfData,
          isMaster: cfAccess.isMasterForApp,
          isAdminPush: true,
        };
        if (typeof (callbacks as { onRemoteUpdate?: (d: unknown, p?: boolean) => void }).onRemoteUpdate === 'function') {
          (callbacks as { onRemoteUpdate: (d: unknown, p?: boolean) => void }).onRemoteUpdate(shaped, true);
        } else if (typeof dispatchLicenseChangeEvent === 'function') {
          dispatchLicenseChangeEvent();
        }
      }
      _lastCfRevision = rev;
    } catch {
      // network error: retry next tick
    }
  };
  if (typeof window !== 'undefined' && getCentralCloudflareConfig().workerUrl) {
    void _pollCloudflare();
    _cfTimer = setInterval(() => void _pollCloudflare(), 25000);
    window.addEventListener('focus', _pollCloudflare);
    _cfUnsubLocalUpdate = subscribeCloudflareLicenseUpdated(keyHash, () => {
      void _pollCloudflare();
    });
  }
  // END_CENTRAL_CF_SUB_POLL_V1`;

      if (subPart.includes('// CENTRAL_CF_SUB_POLL_V1') && subPart.includes('// END_CENTRAL_CF_SUB_POLL_V1')) {
        subPart = subPart.replace(
          /\/\/\s*CENTRAL_CF_SUB_POLL_V1[\s\S]*?\/\/\s*END_CENTRAL_CF_SUB_POLL_V1/,
          cfPollBlock
        );
      } else if (subPart.includes('// CENTRAL_CF_SUB_POLL_V1')) {
        subPart = subPart.replace(
          /\/\/\s*CENTRAL_CF_SUB_POLL_V1[\s\S]*?window\.addEventListener\('focus',\s*_pollCloudflare\);\s*\n\s*\}/,
          cfPollBlock
        );
      } else {
        subPart = subPart.replace(
          /(export\s+function\s+subscribeToActiveLicenseCloud\s*\([^)]*\)[^{]*\{)/,
          `$1\n  ${cfPollBlock}`
        );
      }

      if (subPart.includes('CENTRAL_CF_SUB_POLL_V1')) {
        subPart = subPart.replace(
          /if\s*\(\s*!db\s*(?:\|\|\s*!keyHash)?\s*\)\s*return\s*\(\)\s*=>\s*\{\s*\};/,
          `if (!db || !keyHash) {\n    return () => {\n      _cfDisposed = true;\n      if (_cfTimer) clearInterval(_cfTimer);\n      _cfUnsubLocalUpdate?.();\n      if (typeof window !== 'undefined') window.removeEventListener('focus', _pollCloudflare);\n    };\n  }`
        );
        subPart = subPart.replace(
          /if\s*\(\s*_cfTimer\s*\)\s*clearInterval\(_cfTimer\);([ \t]*\r?\n[ \t]*)([^\n]*)/g,
          (m, ws, nextLine) =>
            nextLine.includes('_cfUnsubLocalUpdate')
              ? m
              : `if (_cfTimer) clearInterval(_cfTimer);${ws}_cfUnsubLocalUpdate?.();${ws}${nextLine}`
        );
      }

      next = `${next.slice(0, subStart)}${subPart}`;
    }

    // 11. Для Теплофизики: чиним отправку заявок на изменение (Cloudflare D1 + Firestore fallback)
    if (safeAppId === 'thermophysics') {
      next = patchTeplofizSubmitChangeRequestCloud(next);
    }
  }

  // 12. Обновляем syncLockToCloud / updateLicenseParamsCloud для прямой отправки в Cloudflare Workers + D1
  next = patchSyncAndParamsForCloudflare(next, safeAppId);

  // 13. Для TGU (isNativeUnified): опрос Cloudflare D1 внутри subscribeActiveLicenseCloud (с синхронизацией locked + snapshot)
  if (isNativeUnified && next.includes('export function subscribeActiveLicenseCloud')) {
    const unifiedPollBlock = `// CENTRAL_CF_UNIFIED_POLL_V1: периодическая синхронизация сессий с Cloudflare D1
  let _cfUnifiedTimer: ReturnType<typeof setInterval> | null = null;
  let _cfUnsubUnifiedLocal: (() => void) | null = null;
  const _pollAllUnifiedCf = async () => {
    const _cfg = getCentralCloudflareConfig();
    if (!_cfg.workerUrl || typeof window === 'undefined') return;
    const activeSessions = getAllActiveSessionsForSubject(subject);
    for (const s of activeSessions) {
      try {
        const cfRes = await fetchCloudflareLicenseDoc(s.keyHash);
        if (!cfRes.configured) continue;
        if (!cfRes.exists || !cfRes.license) {
          const allowLegacyKeep = _cfg.hybridLegacySupport && KNOWN_LEGACY_KEY_HASHES.has(s.keyHash);
          if (!allowLegacyKeep) {
            saveActiveSession({ ...s, active: false });
            onRevoked?.('Лицензия была удалена администратором.');
          }
          continue;
        }
        const st = cfRes.license as unknown as CloudLicenseStateDoc;
        const nextEnabled = normalizeEnabledCalculations(st.enabledCalculations, {
          subject: st.subject ?? s.subject,
          scope: st.scope ?? s.scope,
          pairId: st.pairId,
        });
        const nextMasterApps = normalizeMasterApps(st.masterApps, st.isMaster, st.subject ?? s.subject);
        const nextIsMaster = isMasterForApp(nextMasterApps, subjectToAppId(subject), st.isMaster, st.subject);
        const nextRev = st.adminRevision ?? 0;
        const nextActive = st.active !== false;
        const nextLocked = Boolean(st.locked);
        if (typeof cacheLicenseSnapshot === 'function') {
          cacheLicenseSnapshot({
            keyHash: s.keyHash,
            scope: st.scope ?? s.scope,
            subject: st.subject ?? s.subject,
            pairId: st.pairId ?? s.keyHash.slice(0, 12),
            active: nextActive,
            activated: Boolean(st.activated),
            locked: nextLocked,
            isMaster: nextIsMaster,
            masterApps: nextMasterApps,
            enabledCalculations: nextEnabled,
            adminRevision: nextRev,
            cipherSnapshot: st.cipherSnapshot ?? null,
            basementOverrides: st.basementOverrides ?? null,
            rawCipherPreview: st.rawCipherPreview ?? '',
            cachedAt: new Date().toISOString(),
          });
        }
        if (
          nextActive !== s.active ||
          nextRev !== (s.adminRevision ?? 0) ||
          nextIsMaster !== Boolean(s.isMaster)
        ) {
          const upd: ActiveLicenseSession = {
            ...s,
            active: nextActive,
            isMaster: nextIsMaster,
            masterApps: nextMasterApps,
            enabledCalculations: nextEnabled,
            adminRevision: nextRev,
          };
          saveActiveSession(upd);
          if (typeof dispatchLicenseChangeEvent === 'function') dispatchLicenseChangeEvent();
          onSync?.(upd);
          if (!nextActive) {
            onRevoked?.('Лицензия была отключена администратором.');
          }
        }
      } catch {
        // network error: retry next tick
      }
    }
  };
  if (typeof window !== 'undefined' && getCentralCloudflareConfig().workerUrl) {
    void _pollAllUnifiedCf();
    _cfUnifiedTimer = setInterval(() => void _pollAllUnifiedCf(), 25000);
    window.addEventListener('focus', _pollAllUnifiedCf);
    _cfUnsubUnifiedLocal = subscribeCloudflareLicenseUpdated(null, () => {
      void _pollAllUnifiedCf();
    });
  }
  // END_CENTRAL_CF_UNIFIED_POLL_V1`;

    if (next.includes('// CENTRAL_CF_UNIFIED_POLL_V1') && next.includes('// END_CENTRAL_CF_UNIFIED_POLL_V1')) {
      next = next.replace(
        /\/\/\s*CENTRAL_CF_UNIFIED_POLL_V1[\s\S]*?\/\/\s*END_CENTRAL_CF_UNIFIED_POLL_V1/,
        unifiedPollBlock
      );
    } else if (next.includes('// CENTRAL_CF_UNIFIED_POLL_V1')) {
      next = next.replace(
        /\/\/\s*CENTRAL_CF_UNIFIED_POLL_V1[\s\S]*?window\.addEventListener\('focus',\s*_pollAllUnifiedCf\);\s*\n\s*\}/,
        unifiedPollBlock
      );
    } else {
      next = next.replace(
        /(export\s+function\s+subscribeActiveLicenseCloud\s*\([^)]*\)[^{]*\{)/,
        `$1\n  ${unifiedPollBlock}`
      );
    }

    next = next.replace(
      /(if\s*\(\s*typeof window === 'undefined' \|\| !db\s*\)\s*\{\s*\n\s*return )\(\)\s*=>\s*\{\};/,
      `$1() => {\n      if (_cfUnifiedTimer) clearInterval(_cfUnifiedTimer);\n      _cfUnsubUnifiedLocal?.();\n      if (typeof window !== 'undefined') window.removeEventListener('focus', _pollAllUnifiedCf);\n    };`
    );
  }

  // 14. Админ-операции внутри клиентских приложений через Cloudflare Workers + D1 (ЕЦУЛ)
  next = injectOrReplaceFunctionHook(next, 'subscribeAdminCloudLicenses', 'CENTRAL_CF_ADMIN_SUB_LICENSES_V2', (params) => {
    const onData = params[0] || 'onData';
    const onError = params[1] || 'onError';
    return `if (getCentralCloudflareConfig().workerUrl) {
  if (!isCloudflareAdminSignedIn()) {
    if (!db || !auth || !isSignedInAdmin(auth.currentUser)) {
      ${onError}(new Error('ADMIN_CF_AUTH_REQUIRED: Подключитесь к ЕЦУЛ с паролем администратора.'));
      return () => {};
    }
  } else {
    let disposed = false;
    const loadFromCf = async () => {
      if (disposed || !isCloudflareAdminSignedIn()) return;
      try {
        const res = await fetchAdminCloudflareLicenses();
        if (disposed) return;
        const rows = Array.isArray(res?.licenses) ? res.licenses : [];
        ${onData}(rows.map((r: any) => buildManagedLicenseFromCloudflare(r, '${safeAppId}')));
      } catch (err) {
        if (!disposed) ${onError}(err instanceof Error ? err : new Error(String(err)));
      }
    };
    void loadFromCf();
    const timer = typeof window !== 'undefined' ? window.setInterval(() => void loadFromCf(), 20000) : 0;
    const unsubRefresh = subscribeCloudflareAdminDataChanges(() => void loadFromCf());
    return () => {
      disposed = true;
      if (timer && typeof window !== 'undefined') window.clearInterval(timer);
      unsubRefresh();
    };
  }
}`;
  });

  for (const createFn of ['createUnifiedLicenseCloud', 'createLicensePairCloud', 'createLicenseCloud']) {
    next = injectOrReplaceFunctionHook(next, createFn, 'CENTRAL_CF_ADMIN_CREATE_V2', (params) => {
      const p0 = params[0] || 'params';
      const p1 = params[1];
      const p2 = params[2];
      return `if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
  const payload = typeof ${p0} === 'object' && ${p0} !== null
    ? { subject: '${safeAppId === 'ecology' ? 'ecology' : safeAppId === 'tgu' ? 'tgu' : 'teplofiz'}', ...${p0} }
    : { ownerName: String(${p0} || 'Пользователь'), ${p1 ? `scope: ${p1},` : ''} ${p2 ? `notes: ${p2},` : ''} subject: '${safeAppId === 'ecology' ? 'ecology' : safeAppId === 'tgu' ? 'tgu' : 'teplofiz'}' };
  const res = await postAdminCloudflareCreateLicense(payload);
  return ({
    ...res,
    cipherCode: res?.keyCode,
    basementCode: res?.keyCode,
    keyCode: res?.keyCode,
    keyHash: res?.keyHash,
    pairId: res?.pairId,
  }) as any;
}`;
    });
  }

  next = injectOrReplaceFunctionHook(next, 'setLicensesActiveCloud', 'CENTRAL_CF_ADMIN_ACTIVE_V2', (params) => {
    const p0 = params[0] || 'keyHashes';
    const p1 = params[1] || 'active';
    return `if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
  if (Array.isArray(${p0}) && ${p0}.length > 0) await postAdminCloudflareBulkActive(${p0}, Boolean(${p1}));
  return;
}`;
  });

  next = injectOrReplaceFunctionHook(next, 'setLicensesArchivedCloud', 'CENTRAL_CF_ADMIN_ARCHIVE_V2', (params) => {
    const p0 = params[0] || 'keyHashes';
    const p1 = params[1] || 'archived';
    return `if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
  if (Array.isArray(${p0}) && ${p0}.length > 0) await postAdminCloudflareBulkArchive(${p0}, Boolean(${p1}));
  return;
}`;
  });

  next = injectOrReplaceFunctionHook(next, 'deleteLicensesCloud', 'CENTRAL_CF_ADMIN_DELETE_V2', (params) => {
    const p0 = params[0] || 'keyHashes';
    return `if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
  if (Array.isArray(${p0}) && ${p0}.length > 0) await postAdminCloudflareBulkDelete(${p0});
  return;
}`;
  });

  next = injectOrReplaceFunctionHook(next, 'updateLicenseCalculationsCloud', 'CENTRAL_CF_ADMIN_CALCS_V2', (params) => {
    const p0 = params[0] || 'keyHash';
    const p1 = params[1] || 'enabledCalculations';
    return `if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
  await patchAdminCloudflareLicense(${p0}, { enabledCalculations: ${p1} });
  return;
}`;
  });

  next = injectOrReplaceFunctionHook(next, 'setLicenseAutoApproveCloud', 'CENTRAL_CF_ADMIN_AUTOAPPROVE_V2', (params) => {
    const p0 = params[0] || 'keyHash';
    const p1 = params[1] || 'enabled';
    return `if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
  await patchAdminCloudflareLicense(${p0}, { autoApproveChangeRequests: Boolean(${p1}) });
  return;
}`;
  });

  for (const metaFn of ['updateLicensePermissionsAndContactsCloud', 'updateLicenseOwnerCloud', 'updateLicenseMetaCloud']) {
    next = injectOrReplaceFunctionHook(next, metaFn, 'CENTRAL_CF_ADMIN_META_V2', (params) => {
      const p0 = params[0] || 'keyHash';
      const p1 = params[1] || 'params';
      return `if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
  const obj = typeof ${p1} === 'object' && ${p1} !== null ? ${p1} : { ownerName: ${p1} };
  await patchAdminCloudflareLicense(${p0}, obj);
  return;
}`;
    });
  }

  next = injectOrReplaceFunctionHook(next, 'setMasterKeysForAppCloud', 'CENTRAL_CF_ADMIN_MASTERS_V2', (params) => {
    const p1 = params[1] || 'appId';
    const p2 = params[2] || 'targetKeyHashes';
    return `if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
  await postAdminCloudflareSetMasters(${p1}, Array.isArray(${p2}) ? ${p2} : []);
  return;
}`;
  });

  next = injectOrReplaceFunctionHook(next, 'toggleMasterKeyForAppCloud', 'CENTRAL_CF_ADMIN_TOGGLE_MASTER_V2', (params) => {
    const p0 = params[0] || 'allRecords';
    const p1 = params[1] || 'targetKeyHash';
    const p2 = params[2] || 'appId';
    const p3 = params[3] || 'makeMaster';
    return `if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
  const curForApp = (Array.isArray(${p0}) ? ${p0} : [])
    .filter((r: any) => Array.isArray(r?.masterApps) ? r.masterApps.includes(${p2}) : Boolean(r?.isMaster))
    .map((r: any) => r.keyHash);
  const nextHashes = ${p3}
    ? Array.from(new Set([...curForApp, ${p1}]))
    : curForApp.filter((h: string) => h !== ${p1});
  await postAdminCloudflareSetMasters(${p2}, nextHashes);
  return;
}`;
  });

  next = injectOrReplaceFunctionHook(next, 'setMasterPairCloud', 'CENTRAL_CF_ADMIN_MASTER_PAIR_V2', (params) => {
    const p0 = params[0] || 'keyHash';
    const p1 = params[1] || 'isMaster';
    return `if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
  await patchAdminCloudflareLicense(${p0}, {
    isMaster: Boolean(${p1}),
    masterApps: ${p1} ? ['${safeAppId}'] : [],
  });
  return;
}`;
  });

  for (const crSubFn of ['subscribeAdminCloudChangeRequests', 'subscribeCloudChangeRequests']) {
    next = injectOrReplaceFunctionHook(next, crSubFn, 'CENTRAL_CF_ADMIN_SUB_CR_V2', (params) => {
      const onData = params[0] || 'onData';
      const onError = params[1] || 'onError';
      return `if (getCentralCloudflareConfig().workerUrl) {
  if (!isCloudflareAdminSignedIn()) {
    if (!db || !auth || !isSignedInAdmin(auth.currentUser)) {
      ${onError}?.(new Error('ADMIN_CF_AUTH_REQUIRED: Подключитесь к ЕЦУЛ с паролем администратора.'));
      return () => {};
    }
  } else {
    let disposed = false;
    const loadFromCf = async () => {
      if (disposed || !isCloudflareAdminSignedIn()) return;
      try {
        const list = await fetchAdminCloudflareChangeRequests();
        if (!disposed) ${onData}(list.map((r: any) => buildClientChangeRequestFromCloudflare(r)));
      } catch (err) {
        if (!disposed) ${onError}?.(err instanceof Error ? err : new Error(String(err)));
      }
    };
    void loadFromCf();
    const timer = typeof window !== 'undefined' ? window.setInterval(() => void loadFromCf(), 20000) : 0;
    const unsubRefresh = subscribeCloudflareAdminDataChanges(() => void loadFromCf());
    return () => {
      disposed = true;
      if (timer && typeof window !== 'undefined') window.clearInterval(timer);
      unsubRefresh();
    };
  }
}`;
    });
  }

  for (const resolveCrFn of ['resolveChangeRequestCloud', 'updateChangeRequestStatusCloud']) {
    next = injectOrReplaceFunctionHook(next, resolveCrFn, 'CENTRAL_CF_ADMIN_RESOLVE_CR_V2', (params) => {
      const p0 = params[0] || 'id';
      const p1 = params[1] || 'status';
      const p2 = params[2];
      return `if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
  const st = String(${p1} || 'approved');
  const apply = st === 'approved' || st === 'resolved';
  await patchAdminCloudflareChangeRequest(${p0}, st, ${p2 ? `typeof ${p2} === 'string' ? ${p2} : undefined` : 'undefined'}, apply);
  return;
}`;
    });
  }

  next = injectOrReplaceFunctionHook(next, 'deleteChangeRequestCloud', 'CENTRAL_CF_ADMIN_DEL_CR_V2', (params) => {
    const p0 = params[0] || 'id';
    return `if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
  await deleteAdminCloudflareChangeRequest(${p0});
  return;
}`;
  });

  // 15. Для всех 3 приложений: добавляем loadCentralLicenseByKeyForAdmin для прямого перехода по ?autoKey=...
  if (next.includes('CENTRAL_ADMIN_DEEPLINK_HELPER_V1')) {
    const startIdx = next.indexOf('// CENTRAL_ADMIN_DEEPLINK_HELPER_V1');
    next = `${next.slice(0, startIdx).trimEnd()}\n${buildAdminDeepLinkHelperSnippet(safeAppId)}`;
  } else {
    next = `${next.trimEnd()}\n${buildAdminDeepLinkHelperSnippet(safeAppId)}`;
  }

  return next;
}

// ============================================================================
// Выравнивание ADMIN_EMAILS в src/firebase.ts клиентских приложений
// ============================================================================

export function patchClientFirebaseTs(original: string): string {
  let next = original;

  // Проверяем, есть ли уже все 3 разрешённых email
  const missingEmails = ALLOWED_ADMIN_EMAILS_LIST.filter(
    (email) => !next.toLowerCase().includes(email.toLowerCase())
  );
  if (missingEmails.length === 0 && next.includes('isSignedInAdmin')) {
    return next;
  }

  if (next.includes('export const ADMIN_EMAILS')) {
    next = next.replace(
      /export const ADMIN_EMAILS\s*=\s*\[[^\]]*\](\s*as const)?;/,
      `export const ADMIN_EMAILS = [\n  'vladsinkevich3@gmail.com',\n  'vladautodesk2024@gmail.com',\n  'vladantigravity05122026@gmail.com',\n] as const;`
    );
  } else if (next.includes('export const ADMIN_EMAIL')) {
    next = next.replace(
      /export const ADMIN_EMAIL\s*=\s*['"][^'"]+['"];/,
      `export const ADMIN_EMAIL = 'vladsinkevich3@gmail.com';\nexport const ADMIN_EMAILS = [\n  'vladsinkevich3@gmail.com',\n  'vladautodesk2024@gmail.com',\n  'vladantigravity05122026@gmail.com',\n] as const;`
    );
  }

  if (
    next.includes('export function isSignedInAdmin') &&
    next.includes('ADMIN_EMAILS') &&
    !next.includes('ADMIN_EMAILS.some')
  ) {
    next = replaceFunctionBlock(
      next,
      /export function isSignedInAdmin\(/,
      `export function isSignedInAdmin(user: User | null | undefined): boolean {
  const email = user?.email?.toLowerCase();
  return Boolean(
    user &&
      user.emailVerified &&
      email &&
      ADMIN_EMAILS.some((allowed) => allowed.toLowerCase() === email)
  );
}`
    );
  }

  return next;
}

// ============================================================================
// Патчинг заявок на изменение (change_requests) для TGU-lock и E-c-o-l-o-g-y-lock
// ============================================================================

export function patchTguChangeRequestsTs(
  original: string,
  options?: { workerUrl?: string }
): string {
  let next = ensureNamedImports(original, 'firebase/firestore', ['getDoc']);
  const fallbackUrl = (options?.workerUrl || '').trim().replace(/\/+$/, '').replace(/'/g, '');

  // 0. Helper для отправки заявок TGU в Cloudflare Workers + D1
  if (!next.includes('CENTRAL_CF_TGU_CR_V1')) {
    const cfCrHelper = `
// CENTRAL_CF_TGU_CR_V1
const CENTRAL_TGU_HUB_GLOB = import.meta.glob<{ default?: { workerUrl?: string } }>(
  ['../central-hub-config.json', '../../central-hub-config.json', '/central-hub-config.json'],
  { eager: true }
);

function getTguCentralWorkerUrl(): string {
  for (const k of Object.keys(CENTRAL_TGU_HUB_GLOB)) {
    const mod = CENTRAL_TGU_HUB_GLOB[k];
    const url = mod?.default?.workerUrl;
    if (typeof url === 'string' && url.trim()) {
      return url.trim().replace(/\\/+$/, '');
    }
  }
  return '${fallbackUrl}';
}
`;
    const lastImportMatch = [
      ...next.matchAll(/^import[\s\S]*?from\s+['"][^'"]+['"];?[ \t]*\n/gm),
    ].pop();
    if (lastImportMatch && lastImportMatch.index !== undefined) {
      const insertAt = lastImportMatch.index + lastImportMatch[0].length;
      next = `${next.slice(0, insertAt)}\n${cfCrHelper}${next.slice(insertAt)}`;
    } else {
      next = `${cfCrHelper}\n${next}`;
    }
  }

  // 1. В Firestore rule требуется status == 'pending' при создании документа!
  next = next.replace(
    /(const payload:\s*Record<string,\s*unknown>\s*=\s*\{[\s\S]*?status:\s*)'new'/,
    "$1'pending'"
  );

  // 1b. Отправка в Cloudflare Workers + D1 + авто-одобрение для ТГУ (сохраняя фиксацию, если не unlock)
  const upgradedTguAutoBlock = `// CENTRAL_TGU_AUTO_APPROVE_V1
  const _tguCleanChanges = (Array.isArray(cleanRequestedChanges) ? cleanRequestedChanges : []).map((c: any) => ({
    ...c,
    isCustomProposal: Boolean(c?.isCustomProposal || c?.fieldKey === 'custom'),
  }));
  const _tguHasCustomProposal = _tguCleanChanges.some(
    (c: any) => Boolean(c?.isCustomProposal) || c?.fieldKey === 'custom'
  );
  const _tguWantsUnlock = _tguCleanChanges.some(
    (c: any) => c?.fieldKey === 'unlock' || c?.fieldKey === 'unlockEconomics'
  );
  const _tguWorkerUrl = getTguCentralWorkerUrl();
  if (_tguWorkerUrl) {
    try {
      const cfRes = await fetch(\`\${_tguWorkerUrl}/api/change-requests\`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          ...payload,
          id,
          appId: 'tgu',
          keyHash: validKeyHash || payload.keyHash || null,
          requestedCalculations: ['tgu_1'],
          requestedChanges: _tguCleanChanges,
          createdAt: new Date().toISOString(),
        }),
      });
      if (cfRes.ok) {
        const cfJson = (await cfRes.json().catch(() => ({}))) as { id?: string; status?: string; autoApproved?: boolean };
        if ((cfJson.status === 'approved' || cfJson.autoApproved) && validKeyHash && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('cf_hub_license_updated', { detail: { keyHash: validKeyHash } }));
        }
        return {
          syncedToCloud: true,
          id: cfJson.id || id,
          status: cfJson.status === 'approved' ? 'resolved' : 'new',
        };
      }
    } catch {
      // fallback to Firestore if available
    }
  }
  let isAutoApproved = false;
  if (validKeyHash && db && !_tguHasCustomProposal) {
    try {
      const licSnap = await getDoc(doc(db, 'licenses', validKeyHash));
      if (licSnap.exists()) {
        const licData = licSnap.data() as Record<string, unknown>;
        if (licData.active !== false && licData.autoApproveChangeRequests === true) {
          isAutoApproved = true;
          payload.status = 'approved';
          payload.autoApproved = true;
          payload.adminNote = 'Автоматический ответ: заявка одобрена автоматически.';
          payload.adminComment = 'Автоматический ответ: заявка одобрена автоматически.';
          payload.reviewedBy = 'auto_approve';
          payload.resolvedBy = 'auto_approve';
          payload.reviewedAt = serverTimestamp();
          payload.resolvedAt = serverTimestamp();
        }
      }
    } catch {
      // fallback to pending
    }
  }
  try {
    await setDoc(doc(db, CHANGE_REQUESTS_COL, id), payload);
    if (isAutoApproved && validKeyHash && _tguWantsUnlock) {
      try {
        await updateDoc(doc(db, 'licenses', validKeyHash), {
          locked: false,
          lockedAt: null,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // ignore unlock failure
      }
    }
  // END_CENTRAL_TGU_AUTO_APPROVE_V1`;

  if (next.includes('// CENTRAL_TGU_AUTO_APPROVE_V1') && next.includes('// END_CENTRAL_TGU_AUTO_APPROVE_V1')) {
    next = next.replace(
      /\/\/ CENTRAL_TGU_AUTO_APPROVE_V1[\s\S]*?\/\/ END_CENTRAL_TGU_AUTO_APPROVE_V1/,
      upgradedTguAutoBlock
    );
  } else if (next.includes('// CENTRAL_TGU_AUTO_APPROVE_V1')) {
    next = next.replace(
      /\/\/ CENTRAL_TGU_AUTO_APPROVE_V1[\s\S]*?catch\s*\{\s*\n\s*\/\/ ignore unlock failure\s*\n\s*\}\s*\n\s*\}/,
      upgradedTguAutoBlock
    );
  } else {
    next = next.replace(
      /(try\s*\{\s*\n\s*await setDoc\(doc\(db,\s*CHANGE_REQUESTS_COL,\s*id\),\s*payload\);)/,
      upgradedTguAutoBlock
    );
  }

  // 1c. Если в файле присутствуют админские функции заявок ТГУ, подключаем их к Cloudflare Workers + D1
  if (
    next.includes('subscribeAllChangeRequestsCloud') ||
    next.includes('updateChangeRequestStatusCloud') ||
    next.includes('deleteChangeRequestCloud')
  ) {
    next = ensureNamedImports(next, '../logic/firebaseLicense', [
      'getCentralCloudflareConfig',
      'isCloudflareAdminSignedIn',
      'fetchAdminCloudflareChangeRequests',
      'buildClientChangeRequestFromCloudflare',
      'patchAdminCloudflareChangeRequest',
      'deleteAdminCloudflareChangeRequest',
      'subscribeCloudflareAdminDataChanges',
    ]);

    next = injectOrReplaceFunctionHook(
      next,
      'subscribeAllChangeRequestsCloud',
      'CENTRAL_CF_TGU_ADMIN_SUB_CR_V1',
      (params) => {
        const onData = params[0] || 'onData';
        const onError = params[1] || 'onError';
        return `if (getCentralCloudflareConfig().workerUrl) {
  if (!isCloudflareAdminSignedIn()) {
    ${onError}?.(new Error('ADMIN_CF_AUTH_REQUIRED: Подключитесь к ЕЦУЛ с паролем администратора.'));
    return () => {};
  }
  let disposed = false;
  const loadFromCf = async () => {
    if (disposed || !isCloudflareAdminSignedIn()) return;
    try {
      const list = await fetchAdminCloudflareChangeRequests();
      if (!disposed) ${onData}(list.map((r: any) => buildClientChangeRequestFromCloudflare(r)));
    } catch (err) {
      if (!disposed) ${onError}?.(err instanceof Error ? err : new Error(String(err)));
    }
  };
  void loadFromCf();
  const timer = typeof window !== 'undefined' ? window.setInterval(() => void loadFromCf(), 20000) : 0;
  const unsubRefresh = subscribeCloudflareAdminDataChanges(() => void loadFromCf());
  return () => {
    disposed = true;
    if (timer && typeof window !== 'undefined') window.clearInterval(timer);
    unsubRefresh();
  };
}`;
      }
    );

    next = injectOrReplaceFunctionHook(
      next,
      'updateChangeRequestStatusCloud',
      'CENTRAL_CF_TGU_ADMIN_RESOLVE_CR_V1',
      (params) => {
        const p0 = params[0] || 'id';
        const p1 = params[1] || 'status';
        const p2 = params[2];
        return `if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
  const st = String(${p1} || 'approved');
  const apply = st === 'approved' || st === 'resolved';
  await patchAdminCloudflareChangeRequest(${p0}, st, ${p2 ? `typeof ${p2} === 'string' ? ${p2} : undefined` : 'undefined'}, apply);
  return;
}`;
      }
    );

    next = injectOrReplaceFunctionHook(
      next,
      'deleteChangeRequestCloud',
      'CENTRAL_CF_TGU_ADMIN_DEL_CR_V1',
      (params) => {
        const p0 = params[0] || 'id';
        return `if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
  await deleteAdminCloudflareChangeRequest(${p0});
  return;
}`;
      }
    );
  }

  // 2. В mapCloudDocToRequest принимаем 'pending' как 'new', 'approved' как 'resolved',
  //    а также adminNote / reviewedBy / reviewedAt из Единого Центра
  next = next.replace(
    /status:\s*\n\s*data\.status === 'in_progress' \|\|\s*\n\s*data\.status === 'resolved' \|\|\s*\n\s*data\.status === 'rejected'\s*\n\s*\? data\.status\s*\n\s*: 'new',/,
    `status:
      data.status === 'approved' || data.status === 'resolved'
        ? 'resolved'
        : data.status === 'in_progress' || data.status === 'rejected'
        ? data.status
        : 'new',`
  );

  next = next.replace(
    /adminComment:\s*typeof data\.adminComment === 'string' \? data\.adminComment : undefined,/,
    `adminComment: typeof data.adminComment === 'string' ? data.adminComment : typeof data.adminNote === 'string' ? data.adminNote : undefined,`
  );
  next = next.replace(
    /resolvedBy:\s*typeof data\.resolvedBy === 'string' \? data\.resolvedBy : undefined,/,
    `resolvedBy: typeof data.resolvedBy === 'string' ? data.resolvedBy : typeof data.reviewedBy === 'string' ? data.reviewedBy : undefined,`
  );
  next = next.replace(
    /resolvedAt:\s*tsToIso\(data\.resolvedAt as Timestamp \| null \| undefined\),/,
    `resolvedAt: tsToIso((data.resolvedAt ?? data.reviewedAt) as Timestamp | null | undefined),`
  );

  return next;
}

export function buildEcologyChangeRequestsLogicTs(options?: { workerUrl?: string }): string {
  const fallbackWorkerUrl = (options?.workerUrl || '').trim().replace(/\/+$/, '').replace(/'/g, '');
  return `/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модуль заявок на изменение параметров и прав расчёта (Инженерная экология)
 * - Сохраняет локальную историю заявок в localStorage
 * - Отправляет заявки в Cloudflare Workers + D1 (или Firebase Firestore fallback) с appId='ecology'
 * - Поддерживает автоматическое одобрение заявок с применением параметров без снятия фиксации (кроме unlock)
 * - Формирует быстрые ссылки уведомления администратора в Telegram и по Email
 */

import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import type { DecodedCipher } from './decodeCipher';
import {
  LicenseScope,
  clearCalculationLock,
  dispatchLicenseChangeEvent,
  getActiveKeyHash,
  getSavedKeySnapshot,
} from './license';
import {
  CreatorContactInfo,
  DEFAULT_CREATOR_CONTACT,
  getSafeTelegramUrl,
  sanitizeCreatorContact,
} from './creatorSettings';

const CENTRAL_ECO_HUB_GLOB = import.meta.glob<{ default?: { workerUrl?: string } }>(
  ['../central-hub-config.json', '../../central-hub-config.json', '/central-hub-config.json'],
  { eager: true }
);

function getEcologyCentralWorkerUrl(): string {
  for (const k of Object.keys(CENTRAL_ECO_HUB_GLOB)) {
    const mod = CENTRAL_ECO_HUB_GLOB[k];
    const url = mod?.default?.workerUrl;
    if (typeof url === 'string' && url.trim()) {
      return url.trim().replace(/\\/+$/, '');
    }
  }
  return '${fallbackWorkerUrl}';
}

export const ADMIN_NOTIFICATION_EMAIL = 'vladsinkevich3@gmail.com';
const LOCAL_ECOLOGY_REQUESTS_KEY = 'ecology_change_requests_v1';
const CHANGE_REQUESTS_EVENT = 'ecology_change_requests_changed_v1';

export type EcologyChangeRequestStatus = 'pending' | 'approved' | 'rejected';

export interface EcologyChangeRequestItem {
  fieldKey: string;
  fieldLabel: string;
  currentValue: string;
  targetValue: string;
  isCustomProposal?: boolean;
}

export interface EcologyChangeRequestRecord {
  id: string;
  appId: 'ecology';
  scope: LicenseScope;
  pairId: string | null;
  keyHash: string | null;
  keyPreview: string | null;
  requesterName: string;
  telegram: string;
  phone: string;
  message: string;
  requestedCalculations: string[];
  requestedChanges: EcologyChangeRequestItem[];
  status: EcologyChangeRequestStatus;
  autoApproved?: boolean;
  adminNote?: string;
  createdAt: string;
  source: 'cloud' | 'local';
}

export interface EcologyFieldPreset {
  key: string;
  label: string;
  placeholder: string;
}

export const ECOLOGY_CIPHER_FIELD_PRESETS: EcologyFieldPreset[] = [
  { key: 'cipher', label: 'Шифр задания целиком', placeholder: 'Например: Котельная – МНСК – ДМ – ...' },
  { key: 'city', label: 'Город и климатология (cityCode)', placeholder: 'Например: ХАБ / МНСК / КЛГ' },
  { key: 'fuel', label: 'Вид топлива (wallCode)', placeholder: 'Например: Природный газ' },
  { key: 'furnace', label: 'Топка (roofCode)', placeholder: 'Укажите требуемую модель топки' },
  { key: 'collector', label: 'Золоуловитель (basementCode)', placeholder: 'Укажите аппарат очистки' },
  { key: 'fuelMode', label: 'Расход топлива Bт и часы τ', placeholder: 'Например: Bт = 1800, τ = 2100' },
  { key: 'stack', label: 'Труба (H, w₀, tд)', placeholder: 'Например: H = 30 м, w₀ = 12 м/с' },
  { key: 'unlock', label: 'Снять фиксацию ЭКО-1 (Шифр)', placeholder: 'Снять фиксацию (разблокировать)' },
  { key: 'permissions', label: 'Права на расчёты (ЭКО-1 / ЭКО-2)', placeholder: 'Открыть оба раздела' },
  { key: 'custom', label: 'Другой параметр', placeholder: 'Укажите желаемое значение' },
];

export const ECOLOGY_ECONOMICS_FIELD_PRESETS: EcologyFieldPreset[] = [
  { key: 'economicsZone', label: 'Территория / коэффициент δ', placeholder: 'Например: Промышленная зона (δ = 0.8)' },
  { key: 'economicsCurrency', label: 'Валюта экономики (BYN / у.е.)', placeholder: 'Переключить на BYN / у.е.' },
  { key: 'economicsRates', label: 'Параметры ущерба и штрафов (γ, kн)', placeholder: 'Укажите требуемые значения' },
  { key: 'unlockEconomics', label: 'Снять фиксацию ЭКО-2 (Экономика)', placeholder: 'Снять фиксацию (разблокировать)' },
  { key: 'permissions', label: 'Права на расчёты (ЭКО-1 / ЭКО-2)', placeholder: 'Открыть ЭКО-2 (Экономика)' },
  { key: 'custom', label: 'Другой параметр экономики', placeholder: 'Укажите желаемое значение' },
];

export function getEcologyFieldPresets(scope: LicenseScope): EcologyFieldPreset[] {
  return scope === 'basement' ? ECOLOGY_ECONOMICS_FIELD_PRESETS : ECOLOGY_CIPHER_FIELD_PRESETS;
}

export function getEcologyCurrentFieldValue(
  fieldKey: string,
  cipher: DecodedCipher
): string {
  const ov = cipher.overrides || {};
  const econ = ov.economicsOverrides || {};
  switch (fieldKey) {
    case 'cipher':
      return cipher.rawCipher || \`\${cipher.cityCode}, \${cipher.wallCode}\`;
    case 'city':
      return cipher.cityCode || '';
    case 'fuel':
      return cipher.wallCode || '';
    case 'furnace':
      return cipher.roofCode || '';
    case 'collector':
      return cipher.basementCode || '';
    case 'fuelMode':
      return \`Bт=\${ov.fuelAnnual ?? '—'}, τ=\${ov.operatingHours ?? '—'}\`;
    case 'stack':
      return \`H=\${ov.stackHeight ?? cipher.floorsCount ?? '—'} м, w₀=\${ov.gasVelocity ?? '—'} м/с\`;
    case 'economicsZone':
      return econ.zoneId ? \`\${econ.zoneId} (δ=\${econ.delta ?? '—'})\` : econ.delta !== undefined ? \`δ=\${econ.delta}\` : 'По умолчанию';
    case 'economicsCurrency':
      return econ.currencyUnit === 'BYN' ? 'BYN' : 'у.е.';
    case 'economicsRates':
      return \`γ=\${econ.gamma ?? 2.4}, kн=\${econ.normEfficiency ?? 0.12}\`;
    case 'unlock':
    case 'unlockEconomics':
      return 'Вариант зафиксирован';
    case 'permissions':
      return 'Текущие права ключа';
    default:
      return '';
  }
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function getLocalEcologyChangeRequests(): EcologyChangeRequestRecord[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(LOCAL_ECOLOGY_REQUESTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as EcologyChangeRequestRecord[]).sort(
      (a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '')
    );
  } catch {
    return [];
  }
}

function writeLocalEcologyChangeRequests(list: EcologyChangeRequestRecord[]): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(LOCAL_ECOLOGY_REQUESTS_KEY, JSON.stringify(list.slice(0, 150)));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CHANGE_REQUESTS_EVENT));
    }
  } catch {
    // ignore quota errors
  }
}

export function subscribeLocalEcologyChangeRequests(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onCustom = () => cb();
  const onStorage = (e: StorageEvent) => {
    if (e.key === LOCAL_ECOLOGY_REQUESTS_KEY) cb();
  };
  window.addEventListener(CHANGE_REQUESTS_EVENT, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGE_REQUESTS_EVENT, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}

export function formatEcologyChangeRequestText(req: EcologyChangeRequestRecord): string {
  const scopeLabel = req.scope === 'basement' ? 'ЭКО-2 (Экономика)' : 'ЭКО-1 (Шифр)';
  const lines: string[] = [
    \`Заявка на изменение расчёта Экологии (\${scopeLabel})\`,
    \`ID: \${req.id}\`,
    \`От: \${req.requesterName}\`,
  ];
  if (req.keyPreview) lines.push(\`Ключ: \${req.keyPreview}\`);
  if (req.telegram) lines.push(\`Telegram: \${req.telegram}\`);
  if (req.phone) lines.push(\`Телефон: \${req.phone}\`);
  if (req.requestedChanges.length > 0) {
    lines.push('');
    lines.push('Что изменить:');
    req.requestedChanges.forEach((ch, idx) => {
      const fromPart = ch.currentValue ? \`\${ch.currentValue} -> \` : '';
      lines.push(\`\${idx + 1}. \${ch.fieldLabel}: \${fromPart}\${ch.targetValue}\`);
    });
  }
  if (req.message) {
    lines.push('');
    lines.push(\`Комментарий: \${req.message}\`);
  }
  return lines.join('\\n');
}

export function buildEcologyTelegramNotifyUrl(
  req: EcologyChangeRequestRecord,
  creatorInfo?: CreatorContactInfo
): string {
  const contact = creatorInfo ? sanitizeCreatorContact(creatorInfo) : DEFAULT_CREATOR_CONTACT;
  const base = getSafeTelegramUrl(contact.telegram);
  return \`\${base}?text=\${encodeURIComponent(formatEcologyChangeRequestText(req))}\`;
}

export function buildEcologyMailtoNotifyUrl(
  req: EcologyChangeRequestRecord,
  adminEmail = ADMIN_NOTIFICATION_EMAIL
): string {
  const scopeLabel = req.scope === 'basement' ? 'ЭКО-2 Экономика' : 'ЭКО-1 Шифр';
  const subject = \`Запрос на изменение Экологии (\${scopeLabel}) — \${req.requesterName} [\${req.id}]\`;
  const body = formatEcologyChangeRequestText(req);
  const safeEmail = adminEmail.replace(/[\\r\\n\\s<>]/g, '');
  return \`mailto:\${safeEmail}?subject=\${encodeURIComponent(subject)}&body=\${encodeURIComponent(body)}\`;
}

export async function submitEcologyChangeRequest(input: {
  scope: LicenseScope;
  requesterName: string;
  telegram?: string;
  phone?: string;
  message?: string;
  requestedChanges: EcologyChangeRequestItem[];
}): Promise<EcologyChangeRequestRecord> {
  const cleanName = input.requesterName.trim().slice(0, 120);
  if (!cleanName) {
    throw new Error('Укажите ваше имя или ФИО.');
  }

  const cleanChanges = input.requestedChanges
    .map((c) => {
      const fk = (c.fieldKey || 'custom').trim().slice(0, 64);
      return {
        fieldKey: fk,
        fieldLabel: (c.fieldLabel || 'Параметр').trim().slice(0, 120),
        currentValue: (c.currentValue || '').trim().slice(0, 240),
        targetValue: (c.targetValue || '').trim().slice(0, 240),
        isCustomProposal: Boolean(c.isCustomProposal || fk === 'custom'),
      };
    })
    .filter((c) => Boolean(c.targetValue));

  const cleanMessage = (input.message || '').trim().slice(0, 1000);
  if (cleanChanges.length === 0 && !cleanMessage) {
    throw new Error('Укажите хотя бы одно изменение или напишите комментарий.');
  }

  const activeHash =
    getActiveKeyHash(input.scope) ||
    getActiveKeyHash('cipher') ||
    getActiveKeyHash('basement') ||
    null;
  const pairId = activeHash
    ? getSavedKeySnapshot(activeHash)?.pairId || activeHash.slice(0, 12)
    : null;
  const keyPreview = activeHash ? \`Ключ \${activeHash.slice(0, 8).toUpperCase()}…\` : null;
  const cleanTg = (input.telegram || '').trim().slice(0, 64);
  const cleanPhone = (input.phone || '').trim().slice(0, 32);
  const requesterContact = [cleanTg, cleanPhone].filter(Boolean).join(' · ').slice(0, 100);
  const id = \`req_\${Date.now().toString(36)}_\${Math.random().toString(36).slice(2, 7)}\`;
  const nowIso = new Date().toISOString();

  let syncedToCloud = false;
  let isAutoApproved = false;
  let autoAdminNote = '';

  const unlockEcologyLocally = () => {
    try {
      const touchesBasement =
        input.scope === 'basement' ||
        cleanChanges.some(
          (c) => c.fieldKey === 'unlockEconomics' || c.fieldKey.startsWith('economics')
        );
      const touchesCipher =
        input.scope === 'cipher' ||
        cleanChanges.some((c) =>
          ['unlock', 'cipher', 'city', 'fuel', 'furnace', 'collector', 'fuelMode', 'stack'].includes(
            c.fieldKey
          )
        );
      if (touchesBasement) clearCalculationLock('basement');
      if (touchesCipher) clearCalculationLock('cipher');
      dispatchLicenseChangeEvent();
    } catch {
      // ignore local unlock error
    }
  };

  // Фиксация снимается только при явном запросе разблокировки (unlock / unlockEconomics);
  // при изменении параметров расчёт остаётся зафиксированным (locked: true)
  const wantsUnlock = cleanChanges.some(
    (c) => c.fieldKey === 'unlock' || c.fieldKey === 'unlockEconomics'
  );
  const hasCustomProposal = cleanChanges.some((c) => c.isCustomProposal || c.fieldKey === 'custom');

  const workerUrl = getEcologyCentralWorkerUrl();
  if (workerUrl) {
    try {
      const cfRes = await fetch(\`\${workerUrl}/api/change-requests\`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          id,
          appId: 'ecology',
          scope: input.scope,
          pairId,
          requesterName: cleanName,
          requesterContact,
          telegram: cleanTg,
          phone: cleanPhone,
          keyHash: activeHash,
          keyPreview,
          message: cleanMessage,
          requestedCalculations:
            input.scope === 'basement' ? ['ecology_2'] : ['ecology_1', 'ecology_2'],
          requestedChanges: cleanChanges,
          createdAt: nowIso,
        }),
      });
      if (cfRes.ok) {
        const cfData = (await cfRes.json().catch(() => ({}))) as {
          autoApproved?: boolean;
          adminNote?: string;
        };
        syncedToCloud = true;
        if (cfData.autoApproved) {
          isAutoApproved = true;
          autoAdminNote =
            cfData.adminNote || 'Автоматический ответ: заявка одобрена автоматически.';
          if (wantsUnlock) {
            unlockEcologyLocally();
          } else if (activeHash && typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('cf_hub_license_updated', { detail: { keyHash: activeHash } }));
            dispatchLicenseChangeEvent();
          }
        }
      }
    } catch (err) {
      console.warn('Ошибка отправки заявки в Cloudflare Worker, проверяем резерв:', err);
    }
  }

  if (!syncedToCloud && db) {
    try {
      if (activeHash && !hasCustomProposal) {
        try {
          const licSnap = await getDoc(doc(db, 'licenses', activeHash));
          if (licSnap.exists()) {
            const licData = licSnap.data() as Record<string, unknown>;
            if (licData.active !== false && licData.autoApproveChangeRequests === true) {
              isAutoApproved = true;
              autoAdminNote = 'Автоматический ответ: заявка одобрена автоматически.';
            }
          }
        } catch {
          // ignore license check fallback
        }
      }

      const cloudPayload: Record<string, unknown> = {
        id,
        appId: 'ecology',
        scope: input.scope,
        pairId,
        requesterName: cleanName,
        requesterContact,
        telegram: cleanTg,
        phone: cleanPhone,
        keyHash: activeHash,
        keyPreview,
        message: cleanMessage,
        comment: cleanMessage,
        requestedCalculations:
          input.scope === 'basement' ? ['ecology_2'] : ['ecology_1', 'ecology_2'],
        requestedChanges: cleanChanges,
        changes: cleanChanges.map((c) => ({
          fieldKey: c.fieldKey,
          fieldLabel: c.fieldLabel,
          currentValue: c.currentValue,
          requestedValue: c.targetValue,
          isCustomProposal: Boolean(c.isCustomProposal),
        })),
        status: isAutoApproved ? 'approved' : 'pending',
        autoApproved: isAutoApproved,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      if (isAutoApproved) {
        cloudPayload.adminNote = autoAdminNote;
        cloudPayload.adminComment = autoAdminNote;
        cloudPayload.reviewedBy = 'auto_approve';
        cloudPayload.resolvedBy = 'auto_approve';
        cloudPayload.reviewedAt = serverTimestamp();
        cloudPayload.resolvedAt = serverTimestamp();
      }

      await setDoc(doc(db, 'change_requests', id), cloudPayload);
      syncedToCloud = true;

      if (isAutoApproved && activeHash && wantsUnlock) {
        try {
          await updateDoc(doc(db, 'licenses', activeHash), {
            locked: false,
            lockedAt: null,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // ignore remote unlock failure
        }
        unlockEcologyLocally();
      }
    } catch (err) {
      console.warn('Ошибка отправки заявки в Firestore, сохранено локально:', err);
    }
  }

  const record: EcologyChangeRequestRecord = {
    id,
    appId: 'ecology',
    scope: input.scope,
    pairId,
    keyHash: activeHash,
    keyPreview,
    requesterName: cleanName,
    telegram: cleanTg,
    phone: cleanPhone,
    message: cleanMessage,
    requestedCalculations:
      input.scope === 'basement' ? ['ecology_2'] : ['ecology_1', 'ecology_2'],
    requestedChanges: cleanChanges,
    status: isAutoApproved ? 'approved' : 'pending',
    autoApproved: isAutoApproved,
    adminNote: autoAdminNote || undefined,
    createdAt: nowIso,
    source: syncedToCloud ? 'cloud' : 'local',
  };

  const prev = getLocalEcologyChangeRequests().filter((r) => r.id !== id);
  writeLocalEcologyChangeRequests([record, ...prev]);

  return record;
}
`;
}

export function buildEcologyChangeRequestModalTsx(): string {
  return `/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модальное окно отправки и истории заявок администратору (Инженерная экология)
 * Синхронизировано по возможностям с Теплофизикой и ТГУ:
 * - Переключение разделов ЭКО-1 (Шифр) / ЭКО-2 (Экономика)
 * - Таблица конкретных изменений (Параметр -> Текущее -> Желаемое) с автоподстановкой
 * - Кнопки уведомления в Telegram, на Email и копирование текста
 * - Вкладка «Мои заявки» с историей обращений
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Send,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  MessageCircle,
  ExternalLink,
  Mail,
  Copy,
  Check,
  History,
  ArrowRight,
  Clock,
} from 'lucide-react';
import { DecodedCipher } from '../logic/decodeCipher';
import { LicenseScope } from '../logic/license';
import {
  CreatorContactInfo,
  DEFAULT_CREATOR_CONTACT,
  sanitizeCreatorContact,
} from '../logic/creatorSettings';
import {
  EcologyChangeRequestItem,
  EcologyChangeRequestRecord,
  buildEcologyMailtoNotifyUrl,
  buildEcologyTelegramNotifyUrl,
  formatEcologyChangeRequestText,
  getEcologyCurrentFieldValue,
  getEcologyFieldPresets,
  getLocalEcologyChangeRequests,
  submitEcologyChangeRequest,
  subscribeLocalEcologyChangeRequests,
} from '../logic/changeRequests';

// CENTRAL_ECOLOGY_VARIANTS_V1: выпадающие списки вариантов для заявок Экологии
const ECO_CITY_VARIANTS = [
  'МНСК (Минск)',
  'ГМЛ (Гомель)',
  'БРСТ (Брест)',
  'ВТБ (Витебск)',
  'ГРД (Гродно)',
  'МГЛ (Могилёв)',
  'ХАБ (Хабаровск)',
  'МСК (Москва)',
  'СПБ (Санкт-Петербург)',
  'БРН (Барановичи)',
  'ББР (Бобруйск)',
  'МЗР (Мозырь)',
  'НВП (Новополоцк)',
  'ПЛЦ (Полоцк)',
];

const ECO_FUEL_VARIANTS = [
  'gorlovsky_dm — Уголь каменный ДМ',
  'gorlovsky_ar — Антрацит АР',
  'donetsk_dr — Уголь ДР',
  'peat_brick — Торфобрикет (БТ)',
  'wood_dry — Древесное топливо (щепа / дрова)',
  'mazut_low — Мазут малосернистый М100',
  'natural_gas — Природный газ',
];

const ECO_FURNACE_VARIANTS = [
  'ТПР — Пневмомеханическая + неподвижная решётка',
  'СТР — Слоевая ручная решётка',
  'ТЦР — Цепная решётка прямого/обратного хода',
  'КТС — Камерная пылеугольная (сухое шлакоудаление)',
  'КТЖ — Камерная пылеугольная (жидкое шлакоудаление)',
  'ГМГ — Газомазутная горелочная топка',
];

const ECO_COLLECTOR_VARIANTS = [
  'ЦН-15 (циклон одиночный)',
  'ЦН-15-4 (групповой циклон)',
  'МВ-УО (мокрый золоуловитель)',
  'ЭГА (электрофильтр)',
];

const ECOLOGY_FIELD_VARIANTS: Record<string, string[]> = {
  region: [
    'Минская область',
    'Брестская область',
    'Витебская область',
    'Гомельская область',
    'Гродненская область',
    'Могилёвская область',
  ],
  enterpriseCategory: [
    'I категория (значительное воздействие)',
    'II категория (умеренное воздействие)',
    'III категория (незначительное воздействие)',
    'IV категория (минимальное воздействие)',
  ],
  hazardClass: [
    '1 класс опасности (чрезвычайно опасные)',
    '2 класс опасности (высокоопасные)',
    '3 класс опасности (умеренно опасные)',
    '4 класс опасности (малоопасные)',
  ],
  pollutant: [
    'Диоксид азота (NO2)',
    'Оксид углерода (CO)',
    'Диоксид серы (SO2)',
    'Твёрдые частицы (пыль недифференцированная)',
    'Аммиак (NH3)',
    'Формальдегид',
    'Бенз(а)пирен',
  ],
  economicsZone: [
    'Зона 1: Населённый пункт с населением свыше 250 тыс. чел. (коэфф. 1.25)',
    'Зона 2: Населённый пункт от 50 до 250 тыс. чел. (коэфф. 1.15)',
    'Зона 3: Населённый пункт до 50 тыс. чел. (коэфф. 1.0)',
    'Курортная / рекреационная территория (коэфф. 1.5)',
  ],
  economicsCurrency: ['у.е.', 'BYN'],
  city: ECO_CITY_VARIANTS,
  cityId: ECO_CITY_VARIANTS,
  fuel: ECO_FUEL_VARIANTS,
  fuelId: ECO_FUEL_VARIANTS,
  furnace: ECO_FURNACE_VARIANTS,
  furnaceId: ECO_FURNACE_VARIANTS,
  collector: ECO_COLLECTOR_VARIANTS,
  collectorId: ECO_COLLECTOR_VARIANTS,
};

interface ChangeRequestModalProps {
  isOpen: boolean;
  initialScope?: LicenseScope;
  currentCipher: DecodedCipher;
  creatorInfo?: CreatorContactInfo;
  onClose: () => void;
  onSubmitted?: (message: string) => void;
}

function fmtDateShort(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ChangeRequestModal: React.FC<ChangeRequestModalProps> = ({
  isOpen,
  initialScope = 'cipher',
  currentCipher,
  creatorInfo = DEFAULT_CREATOR_CONTACT,
  onClose,
  onSubmitted,
}) => {
  const contact = useMemo(() => sanitizeCreatorContact(creatorInfo), [creatorInfo]);
  const [viewMode, setViewMode] = useState<'form' | 'sent' | 'history'>('form');
  const [scope, setScope] = useState<LicenseScope>(initialScope);
  const [requesterName, setRequesterName] = useState('');
  const [telegram, setTelegram] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [rows, setRows] = useState<EcologyChangeRequestItem[]>([]);
  const [fieldKey, setFieldKey] = useState<string>(initialScope === 'basement' ? 'economicsZone' : 'cipher');
  const [customLabel, setCustomLabel] = useState('');
  const [currentVal, setCurrentVal] = useState('');
  const [targetVal, setTargetVal] = useState('');
  const [isCustomTargetMode, setIsCustomTargetMode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastRecord, setLastRecord] = useState<EcologyChangeRequestRecord | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [historyList, setHistoryList] = useState<EcologyChangeRequestRecord[]>(() =>
    getLocalEcologyChangeRequests()
  );

  const presets = useMemo(() => getEcologyFieldPresets(scope), [scope]);
  const activePreset = presets.find((p) => p.key === fieldKey) ?? presets[0];

  useEffect(() => {
    const refresh = () => setHistoryList(getLocalEcologyChangeRequests());
    refresh();
    return subscribeLocalEcologyChangeRequests(refresh);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setViewMode('form');
    setErrorMsg(null);
    setLastRecord(null);
    setCopiedId(false);
    setScope(initialScope);
    setRows([]);
    const defaultField = initialScope === 'basement' ? 'economicsZone' : 'cipher';
    setFieldKey(defaultField);
    setCustomLabel('');
    setCurrentVal(getEcologyCurrentFieldValue(defaultField, currentCipher));
    setTargetVal('');
    setIsCustomTargetMode(false);
    if (currentCipher.studentName && !requesterName) {
      const full = currentCipher.groupName
        ? \`\${currentCipher.studentName} (\${currentCipher.groupName})\`
        : currentCipher.studentName;
      setRequesterName(full);
    }
  }, [isOpen, initialScope, currentCipher, requesterName]);

  if (!isOpen) return null;

  const handleScopeSwitch = (nextScope: LicenseScope) => {
    setScope(nextScope);
    const nextField = nextScope === 'basement' ? 'economicsZone' : 'cipher';
    setFieldKey(nextField);
    setCurrentVal(getEcologyCurrentFieldValue(nextField, currentCipher));
    setTargetVal('');
    setIsCustomTargetMode(false);
  };

  const handleFieldChange = (nextKey: string) => {
    setFieldKey(nextKey);
    setCurrentVal(getEcologyCurrentFieldValue(nextKey, currentCipher));
    setIsCustomTargetMode(false);
    setTargetVal(
      nextKey === 'unlock' || nextKey === 'unlockEconomics'
        ? 'Снять фиксацию (разблокировать)'
        : ''
    );
  };

  const buildPendingRow = (): EcologyChangeRequestItem | null => {
    const tv = targetVal.trim();
    if (!tv) return null;
    const label = fieldKey === 'custom' ? customLabel.trim() || 'Параметр' : activePreset.label;
    return {
      fieldKey,
      fieldLabel: label,
      currentValue: currentVal.trim(),
      targetValue: tv,
      isCustomProposal: isCustomTargetMode || fieldKey === 'custom',
    };
  };

  const handleAddRow = () => {
    const row = buildPendingRow();
    if (!row) {
      setErrorMsg('Укажите новое желаемое значение параметра.');
      return;
    }
    setRows((prev) => [...prev, row]);
    setTargetVal('');
    setIsCustomTargetMode(false);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const pending = buildPendingRow();
    const allChanges = pending ? [...rows, pending] : [...rows];

    setIsSubmitting(true);
    try {
      const record = await submitEcologyChangeRequest({
        scope,
        requesterName,
        telegram,
        phone,
        message,
        requestedChanges: allChanges,
      });
      setLastRecord(record);
      setViewMode('sent');
      setHistoryList(getLocalEcologyChangeRequests());
      onSubmitted?.(
        record.status === 'approved'
          ? 'Заявка одобрена автоматически! Параметры расчёта обновлены.'
          : record.source === 'cloud'
          ? 'Заявка на изменение отправлена в Единый Центр Лицензий!'
          : 'Заявка сохранена локально. Для мгновенной реакции отправьте уведомление в Telegram.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Не удалось отправить заявку в Единый Центр.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyText = async (rec: EcologyChangeRequestRecord) => {
    try {
      await navigator.clipboard.writeText(formatEcologyChangeRequestText(rec));
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Запрос на изменение расчёта"
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-xl w-full p-5 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto text-xs text-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Send className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-bold text-white">Запрос на изменение расчёта (Экология)</h3>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setViewMode('form')}
              className={\`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer \${
                viewMode === 'form' || viewMode === 'sent'
                  ? 'bg-amber-600/20 text-amber-200 border border-amber-500/40'
                  : 'bg-slate-800 text-slate-300 hover:text-white'
              }\`}
            >
              Новая заявка
            </button>
            <button
              type="button"
              onClick={() => setViewMode('history')}
              className={\`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium transition cursor-pointer \${
                viewMode === 'history'
                  ? 'bg-sky-600/20 text-sky-200 border border-sky-500/40'
                  : 'bg-slate-800 text-slate-300 hover:text-white'
              }\`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Мои заявки ({historyList.length})</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {viewMode === 'history' ? (
          <div className="space-y-2.5">
            {historyList.length === 0 ? (
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-6 text-center text-slate-400">
                Вы ещё не отправляли заявок на изменение из этого браузера.
              </div>
            ) : (
              historyList.map((rec) => (
                <div
                  key={rec.id}
                  className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-semibold">
                        {rec.scope === 'basement' ? 'ЭКО-2 · Экономика' : 'ЭКО-1 · Шифр'}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">{rec.id}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                      <Clock className="w-3 h-3" />
                      <span>{fmtDateShort(rec.createdAt)}</span>
                      {rec.status === 'approved' && (
                        <span className="px-2 py-0.5 rounded font-semibold bg-teal-500/20 text-teal-300 border border-teal-500/30">
                          {rec.autoApproved ? 'Одобрена авто-ответом' : 'Одобрена'}
                        </span>
                      )}
                      <span
                        className={\`px-2 py-0.5 rounded font-semibold \${
                          rec.source === 'cloud'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-amber-500/15 text-amber-300'
                        }\`}
                      >
                        {rec.source === 'cloud' ? 'В облаке' : 'Локально'}
                      </span>
                    </div>
                  </div>
                  {rec.requestedChanges.length > 0 && (
                    <div className="space-y-1 text-[11px]">
                      {rec.requestedChanges.map((c, idx) => (
                        <div key={idx} className="flex flex-wrap items-center gap-1 text-slate-200">
                          <span className="font-semibold text-slate-300">{c.fieldLabel}:</span>
                          {c.currentValue && (
                            <>
                              <span className="text-slate-400">{c.currentValue}</span>
                              <ArrowRight className="w-3 h-3 text-slate-500" />
                            </>
                          )}
                          <span className="text-emerald-300 font-medium">{c.targetValue}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {rec.message && (
                    <div className="text-[11px] text-slate-400 italic">«{rec.message}»</div>
                  )}
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <a
                      href={buildEcologyTelegramNotifyUrl(rec, contact)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 text-sky-300 border border-sky-500/30"
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>Telegram</span>
                    </a>
                    <a
                      href={buildEcologyMailtoNotifyUrl(rec)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                    >
                      <Mail className="w-3 h-3" />
                      <span>Email</span>
                    </a>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : viewMode === 'sent' && lastRecord ? (
          <div className="space-y-4 py-1">
            <div className="flex items-start gap-2.5 bg-emerald-950/60 border border-emerald-500/40 rounded-xl p-3.5 text-emerald-200">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold text-white">
                  {lastRecord.status === 'approved'
                    ? 'Заявка одобрена автоматически!'
                    : 'Заявка оформлена и сохранена!'}
                </div>
                <div className="text-[11px] text-emerald-300">
                  ID: <span className="font-mono">{lastRecord.id}</span> ·{' '}
                  {lastRecord.status === 'approved'
                    ? lastRecord.adminNote || 'Автоматический ответ: изменение применено к расчёту.'
                    : lastRecord.source === 'cloud'
                    ? 'Отправлена администратору в Единый Центр Лицензий.'
                    : 'Сохранена локально — отправьте текст администратору в Telegram или на Email.'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={buildEcologyTelegramNotifyUrl(lastRecord, contact)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-semibold"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Написать в Telegram ({contact.telegram})</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={buildEcologyMailtoNotifyUrl(lastRecord)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-medium"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>На Email</span>
              </a>
              <button
                type="button"
                onClick={() => void handleCopyText(lastRecord)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-medium cursor-pointer"
              >
                {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId ? 'Скопировано' : 'Копировать текст'}</span>
              </button>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setViewMode('history')}
                className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                Мои заявки
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
              >
                Готово
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleScopeSwitch('cipher')}
                className={\`py-2 px-3 rounded-xl font-semibold border transition cursor-pointer \${
                  scope === 'cipher'
                    ? 'bg-emerald-600/20 border-emerald-500 text-emerald-200'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                }\`}
              >
                ЭКО-1 · Основной расчёт (Шифр)
              </button>
              <button
                type="button"
                onClick={() => handleScopeSwitch('basement')}
                className={\`py-2 px-3 rounded-xl font-semibold border transition cursor-pointer \${
                  scope === 'basement'
                    ? 'bg-sky-600/20 border-sky-500 text-sky-200'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                }\`}
              >
                ЭКО-2 · Экономика и штрафы
              </button>
            </div>

            <div className="space-y-1">
              <label className="text-slate-300 font-medium block">ФИО / Группа *</label>
              <input
                type="text"
                required
                value={requesterName}
                onChange={(e) => setRequesterName(e.target.value)}
                placeholder="Иванов Иван (гр. 10402122)"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-slate-300 font-medium block">Telegram</label>
                <input
                  type="text"
                  value={telegram}
                  onChange={(e) => setTelegram(e.target.value)}
                  placeholder="@username"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-slate-300 font-medium block">Телефон</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+375 29 ..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2">
              <div className="font-semibold text-slate-300">Что нужно изменить:</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={fieldKey}
                  onChange={(e) => handleFieldChange(e.target.value)}
                  className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                >
                  {presets.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>
                {fieldKey === 'custom' && (
                  <input
                    type="text"
                    value={customLabel}
                    onChange={(e) => setCustomLabel(e.target.value)}
                    placeholder="Название параметра"
                    className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                  />
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={currentVal}
                  onChange={(e) => setCurrentVal(e.target.value)}
                  placeholder="Текущее значение"
                  className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-300"
                />
                {ECOLOGY_FIELD_VARIANTS[fieldKey] ? (
                  <div className="space-y-1">
                    <select
                      value={
                        isCustomTargetMode
                          ? '__CUSTOM__'
                          : ECOLOGY_FIELD_VARIANTS[fieldKey].includes(targetVal)
                          ? targetVal
                          : ''
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__CUSTOM__') {
                          setIsCustomTargetMode(true);
                          setTargetVal('');
                        } else {
                          setIsCustomTargetMode(false);
                          setTargetVal(val);
                        }
                      }}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                    >
                      <option value="">Выберите вариант из списка...</option>
                      {ECOLOGY_FIELD_VARIANTS[fieldKey].map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                      <option value="__CUSTOM__">Предложить своё изменение...</option>
                    </select>
                    {isCustomTargetMode && (
                      <input
                        type="text"
                        value={targetVal}
                        onChange={(e) => setTargetVal(e.target.value)}
                        placeholder="Введите своё предложение..."
                        className="w-full bg-slate-900 border border-emerald-500/50 rounded-lg px-2.5 py-1.5 text-white"
                      />
                    )}
                  </div>
                ) : (
                  <input
                    type="text"
                    value={targetVal}
                    onChange={(e) => setTargetVal(e.target.value)}
                    placeholder={activePreset.placeholder}
                    className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                  />
                )}
              </div>

              {(isCustomTargetMode || fieldKey === 'custom') && (
                <div className="text-[11px] text-amber-300/90 bg-amber-950/35 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                  Своё предложение всегда направляется на ручную проверку администратору.
                </div>
              )}

              <button
                type="button"
                onClick={handleAddRow}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Добавить ещё строку</span>
              </button>

              {rows.length > 0 && (
                <div className="space-y-1 pt-1">
                  {rows.map((r, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5"
                    >
                      <span className="truncate">
                        <b>{r.fieldLabel}:</b> {r.currentValue ? \`\${r.currentValue} → \` : ''}
                        <span className="text-emerald-300">{r.targetValue}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-rose-400 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-slate-300 font-medium block">Комментарий</label>
              <textarea
                rows={2}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Дополнительные пояснения для администратора..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 resize-y"
              />
            </div>

            {errorMsg && (
              <div className="flex items-start gap-2 bg-rose-950/60 border border-rose-700 px-3 py-2 rounded-xl text-rose-200">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-4 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isSubmitting ? 'Отправка...' : 'Отправить заявку'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
`;
}

export function patchEcologyHeaderTsxForChangeRequests(original: string): string {
  let next = original;
  next = ensureNamedImports(next, 'lucide-react', ['Send']);

  if (!next.includes('onOpenChangeRequest?:')) {
    next = next.replace(
      /onOpenLicenseModal\?:\s*\(scope\?:\s*LicenseScope\)\s*=>\s*void;/,
      `onOpenLicenseModal?: (scope?: LicenseScope) => void;\n  onOpenChangeRequest?: (scope?: LicenseScope) => void;`
    );
    next = next.replace(
      /onOpenLicenseModal,\n/,
      `onOpenLicenseModal,\n  onOpenChangeRequest,\n`
    );
  }

  if (!next.includes('header-drawer-change-request')) {
    next = next.replace(
      /(<span>Управление ключами доступа<\/span>\s*<\/button>)/,
      `$1
                    {onOpenChangeRequest && !isMasterMode && (
                      <button
                        type="button"
                        data-testid="header-drawer-change-request"
                        onClick={() =>
                          runAndClose(() =>
                            onOpenChangeRequest(activeTab === 'economics' ? 'basement' : 'cipher')
                          )
                        }
                        className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold bg-amber-600/15 hover:bg-amber-600/25 text-amber-200 border border-amber-500/40 transition cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5 text-amber-300" />
                        <span>Запрос на изменение</span>
                      </button>
                    )}`
    );
  }

  return next;
}

export function patchEcologyLicenseModalTsxForChangeRequests(original: string): string {
  let next = original;
  next = ensureNamedImports(next, 'lucide-react', ['Send']);

  if (!next.includes('onOpenChangeRequest?:')) {
    next = next.replace(
      /onSuccess\?:\s*\(scope:\s*LicenseScope,\s*result:\s*ActivationResult\)\s*=>\s*void;/,
      `onSuccess?: (scope: LicenseScope, result: ActivationResult) => void;\n  onOpenChangeRequest?: (scope: LicenseScope) => void;`
    );
    next = next.replace(
      /onSuccess,\n\s*\}\)\s*=>/,
      `onSuccess,\n  onOpenChangeRequest,\n}) =>`
    );
  }

  if (!next.includes('Запросить изменение у админа')) {
    next = next.replace(
      /(<div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">)/,
      `{isCurrentActive && !isMaster && onOpenChangeRequest && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenChangeRequest(activeScope);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs text-amber-300 hover:text-amber-200 hover:underline cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Запросить изменение у админа</span>
                </button>
              </div>
            )}
            $1`
    );
  }

  return next;
}

export function patchEcologyTaskCipherInputTsx(original: string): string {
  let next = original;
  next = ensureNamedImports(next, 'lucide-react', ['Send']);
  next = ensureNamedImports(next, '../logic/license', ['LicenseScope']);

  if (!next.includes('onOpenChangeRequest?:')) {
    next = next.replace(
      /onOpenLicenseModal:\s*\(\)\s*=>\s*void;/,
      `onOpenLicenseModal: () => void;\n  onOpenChangeRequest?: (scope?: LicenseScope) => void;`
    );
    next = next.replace(
      /onOpenLicenseModal,\n\}\)\s*=>/,
      `onOpenLicenseModal,\n  onOpenChangeRequest,\n}) =>`
    );
  }

  if (!next.includes('task-change-request-btn')) {
    next = next.replace(
      /(<span>\{isCipherLocked \? 'Вариант рассчитан и зафиксирован' : 'Рассчитать и зафиксировать'\}<\/span>\s*<\/button>)/,
      `$1
          {isCipherLicensed && onOpenChangeRequest && (
            <button
              type="button"
              data-testid="task-change-request-btn"
              onClick={() => onOpenChangeRequest('cipher')}
              className={\`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer border \${
                isCipherLocked
                  ? 'bg-amber-600/20 hover:bg-amber-600/30 text-amber-200 border-amber-500/40'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
              }\`}
            >
              <Send className="w-3.5 h-3.5 text-amber-300" />
              <span>Запросить изменение</span>
            </button>
          )}`
    );
  }

  return next;
}

export function patchEcologyEconomicsCalculatorTsx(original: string): string {
  let next = original;
  next = ensureNamedImports(next, 'lucide-react', ['Send']);
  next = ensureNamedImports(next, '../logic/license', ['LicenseScope']);

  if (!next.includes('onOpenChangeRequest?:')) {
    next = next.replace(
      /onOpenLicenseModal:\s*\(\)\s*=>\s*void;/,
      `onOpenLicenseModal: () => void;\n  onOpenChangeRequest?: (scope?: LicenseScope) => void;`
    );
    next = next.replace(
      /onOpenLicenseModal,\n\}\)\s*=>/,
      `onOpenLicenseModal,\n  onOpenChangeRequest,\n}) =>`
    );
  }

  if (!next.includes('economics-change-request-btn')) {
    next = next.replace(
      /(<span>\{isEconomicsLocked \? 'Экономика рассчитана' : 'Рассчитать и зафиксировать'\}<\/span>\s*<\/button>)/,
      `$1
          {isEconomicsLicensed && onOpenChangeRequest && (
            <button
              type="button"
              data-testid="economics-change-request-btn"
              onClick={() => onOpenChangeRequest('basement')}
              className="px-3.5 py-2 rounded-xl bg-amber-600/20 hover:bg-amber-600/30 text-amber-200 border border-amber-500/40 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
            >
              <Send className="w-3.5 h-3.5 text-amber-300" />
              <span>Запросить изменение</span>
            </button>
          )}`
    );
  }

  return next;
}

export function patchEcologyAppTsxForChangeRequests(original: string): string {
  let next = original;
  if (!next.includes("from './components/ChangeRequestModal'")) {
    next = next.replace(
      /(import\s*\{\s*LicenseModal\s*\}\s*from\s*['"]\.\/components\/LicenseModal['"];?)/,
      `$1\nimport { ChangeRequestModal } from './components/ChangeRequestModal';`
    );
  }

  if (!next.includes('isChangeRequestModalOpen')) {
    next = next.replace(
      /(const \[licenseModalScope,\s*setLicenseModalScope\]\s*=\s*useState<LicenseScope>\('cipher'\);)/,
      `$1\n  const [isChangeRequestModalOpen, setIsChangeRequestModalOpen] = useState<boolean>(false);\n  const [changeRequestScope, setChangeRequestScope] = useState<LicenseScope>('cipher');`
    );
  }

  // 1. Вставляем onOpenChangeRequest внутрь <Header ... /> (строго внутри тега <Header, не проваливаясь ниже!)
  const headerStart = next.indexOf('<Header');
  if (headerStart !== -1) {
    const headerClose = next.indexOf('/>', headerStart);
    if (headerClose !== -1) {
      const headerTag = next.slice(headerStart, headerClose + 2);
      if (!headerTag.includes('onOpenChangeRequest')) {
        const updatedHeader = headerTag.replace(
          /onOpenLicenseModal=\{[^\n}]+\}/,
          `$&
        onOpenChangeRequest={(scope) => {
          setChangeRequestScope(scope ?? (activeTab === 'economics' ? 'basement' : 'cipher'));
          setIsChangeRequestModalOpen(true);
        }}`
        );
        next = `${next.slice(0, headerStart)}${updatedHeader}${next.slice(headerClose + 2)}`;
      }
    }
  }

  // 2. Передаём onOpenChangeRequest в <TaskCipherInput ... />
  const taskStart = next.indexOf('<TaskCipherInput');
  if (taskStart !== -1) {
    const taskClose = next.indexOf('/>', taskStart);
    if (taskClose !== -1) {
      const taskTag = next.slice(taskStart, taskClose + 2);
      if (!taskTag.includes('onOpenChangeRequest')) {
        const updatedTask = taskTag.replace(
          /onOpenLicenseModal=\{\(\)\s*=>\s*openLicenseModal\('cipher'\)\}/,
          `$&
            onOpenChangeRequest={(scope) => {
              setChangeRequestScope(scope ?? 'cipher');
              setIsChangeRequestModalOpen(true);
            }}`
        );
        next = `${next.slice(0, taskStart)}${updatedTask}${next.slice(taskClose + 2)}`;
      }
    }
  }

  // 3. Передаём onOpenChangeRequest в <EconomicsCalculator ... />
  const econStart = next.indexOf('<EconomicsCalculator');
  if (econStart !== -1) {
    const econClose = next.indexOf('/>', econStart);
    if (econClose !== -1) {
      const econTag = next.slice(econStart, econClose + 2);
      if (!econTag.includes('onOpenChangeRequest')) {
        const updatedEcon = econTag.replace(
          /onOpenLicenseModal=\{\(\)\s*=>\s*openLicenseModal\('basement'\)\}/,
          `$&
            onOpenChangeRequest={(scope) => {
              setChangeRequestScope(scope ?? 'basement');
              setIsChangeRequestModalOpen(true);
            }}`
        );
        next = `${next.slice(0, econStart)}${updatedEcon}${next.slice(econClose + 2)}`;
      }
    }
  }

  if (!next.includes('<ChangeRequestModal')) {
    next = next.replace(
      /(<LicenseModal[\s\S]*?onSuccess=\{handleLicenseActivated\}\s*\/>)/,
      `<LicenseModal
        isOpen={isLicenseModalOpen}
        initialScope={licenseModalScope}
        onClose={() => setIsLicenseModalOpen(false)}
        onSuccess={handleLicenseActivated}
        onOpenChangeRequest={(scope) => {
          setChangeRequestScope(scope);
          setIsChangeRequestModalOpen(true);
        }}
      />

      <ChangeRequestModal
        isOpen={isChangeRequestModalOpen}
        initialScope={changeRequestScope}
        currentCipher={cipher}
        creatorInfo={creatorInfo}
        onClose={() => setIsChangeRequestModalOpen(false)}
        onSubmitted={(msg) => showToast(msg)}
      />`
    );
  }

  return next;
}

// ============================================================================
// Патчер appConfig.ts (ТГУ: снятие лимита на 3 мастер-лицензии)
// ============================================================================

export function patchTguAppConfigTs(original: string): string {
  let next = original;
  next = next.replace(
    /export\s+const\s+MAX_MASTER_KEYS_PER_APP\s*=\s*\d+;/,
    'export const MAX_MASTER_KEYS_PER_APP = Number.POSITIVE_INFINITY;'
  );
  return next;
}

// ============================================================================
// Патчер creatorSettings.ts (авто-синхронизация контактов автора из Центра)
// ============================================================================

export function patchClientCreatorSettingsTs(original: string): string {
  let next = original;

  if (!next.includes('CENTRAL_CREATOR_SETTINGS_CF_V1')) {
    const helperCode = `
// CENTRAL_CREATOR_SETTINGS_CF_V1
const CENTRAL_HUB_CONFIG_GLOB = import.meta.glob<{ default?: { workerUrl?: string } }>(
  ['../central-hub-config.json', '../../central-hub-config.json', '/central-hub-config.json'],
  { eager: true }
);

function getCentralHubWorkerUrl(): string {
  for (const k of Object.keys(CENTRAL_HUB_CONFIG_GLOB)) {
    const mod = CENTRAL_HUB_CONFIG_GLOB[k];
    const candidate = mod && typeof mod === 'object' ? mod.default ?? (mod as unknown as { workerUrl?: string }) : null;
    if (candidate && typeof candidate === 'object' && typeof candidate.workerUrl === 'string' && candidate.workerUrl.trim()) {
      return candidate.workerUrl.trim().replace(/\\/+$/, '');
    }
  }
  return 'https://license-core-api.vladsinkevich4.workers.dev';
}
`;
    const colAnchor = next.indexOf('const FIRESTORE_SETTINGS_COL');
    if (colAnchor !== -1) {
      next = `${next.slice(0, colAnchor)}${helperCode}\n${next.slice(colAnchor)}`;
    } else {
      next = `${helperCode}\n${next}`;
    }
  }

  if (!next.includes('CENTRAL_CF_CREATOR_FETCH_V1')) {
    next = next.replace(
      /(export\s+async\s+function\s+fetchCreatorContactFromCloud\s*\(\s*\)[^{]*\{)/,
      `$1
  // CENTRAL_CF_CREATOR_FETCH_V1: чтение контактов автора из Единого Центра (Cloudflare Workers + D1)
  const workerUrl = getCentralHubWorkerUrl();
  if (workerUrl) {
    try {
      const res = await fetch(\`\${workerUrl}/api/settings/public\`, { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as { creatorContact?: Partial<CreatorContactInfo>; creator_contact?: Partial<CreatorContactInfo> };
        const contactObj = data?.creatorContact || data?.creator_contact;
        if (contactObj) {
          const sanitized = saveLocalCreatorContact(contactObj);
          return sanitized;
        }
      }
    } catch {
      // fallback to Firestore
    }
  }`
    );
  }

  if (!next.includes('CENTRAL_CF_CREATOR_SAVE_V1')) {
    next = next.replace(
      /(export\s+async\s+function\s+saveCreatorContactWithSync\s*\([^)]*\)[^{]*\{)/,
      `$1
  // CENTRAL_CF_CREATOR_SAVE_V1: сохранение контактов автора в ЕЦУЛ через Cloudflare D1
  const workerUrl = getCentralHubWorkerUrl();
  if (workerUrl && typeof window !== 'undefined') {
    try {
      const { isCloudflareAdminSignedIn, putAdminCloudflareCreatorContact } = await import('./firebaseLicense');
      if (typeof isCloudflareAdminSignedIn === 'function' && isCloudflareAdminSignedIn()) {
        await putAdminCloudflareCreatorContact(contact);
        return { contact, cloudSynced: true };
      }
    } catch {
      // fallback to Firestore
    }
  }`
    );
  }

  const autoRefreshBlock = `// CENTRAL_CREATOR_AUTO_REFRESH_V1: периодическое авто-обновление контактов автора во всех клиентских приложениях
export function subscribeCreatorContactAutoRefresh(): () => void {
  if (typeof window === 'undefined') return () => {};
  void fetchCreatorContactFromCloud();
  const timer = window.setInterval(() => {
    void fetchCreatorContactFromCloud();
  }, 30000);
  const handleFocus = () => {
    void fetchCreatorContactFromCloud();
  };
  window.addEventListener('focus', handleFocus);
  window.addEventListener('cf_hub_admin_data_refresh', handleFocus);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener('focus', handleFocus);
    window.removeEventListener('cf_hub_admin_data_refresh', handleFocus);
  };
}
// END_CENTRAL_CREATOR_AUTO_REFRESH_V1`;

  if (next.includes('// CENTRAL_CREATOR_AUTO_REFRESH_V1') && next.includes('// END_CENTRAL_CREATOR_AUTO_REFRESH_V1')) {
    next = next.replace(
      /\/\/ CENTRAL_CREATOR_AUTO_REFRESH_V1[\s\S]*?\/\/ END_CENTRAL_CREATOR_AUTO_REFRESH_V1/,
      autoRefreshBlock
    );
  } else if (next.includes('export function subscribeCreatorContactAutoRefresh')) {
    next = next.replace(
      /\/\/ CENTRAL_CREATOR_AUTO_REFRESH_V1[\s\S]*?export function subscribeCreatorContactAutoRefresh\(\)[\s\S]*?\}\s*\n\s*\}/,
      autoRefreshBlock
    );
  } else {
    next = `${next.trimEnd()}\n\n${autoRefreshBlock}\n`;
  }

  return next;
}

// ============================================================================
// Патчер AdminLicensesTab.tsx (управление лицензиями через ЕЦУЛ + безлимит)
// ============================================================================

export function patchClientAdminLicensesTabTsx(original: string, _appId: string): string {
  let next = original;

  // 1. Снимаем лимит на 3 мастер-лицензии
  next = next.replace(
    /const\s+MAX_MASTER_KEYS_PER_APP\s*=\s*\d+;/,
    'const MAX_MASTER_KEYS_PER_APP = Number.POSITIVE_INFINITY;'
  );
  next = next.replace(
    /export\s+const\s+MAX_MASTER_KEYS_PER_APP\s*=\s*\d+;/,
    'export const MAX_MASTER_KEYS_PER_APP = Number.POSITIVE_INFINITY;'
  );
  next = next.replace(
    /const\s+limitReached\s*=\s*selectedMasters\.length\s*>=\s*MAX_MASTER_KEYS_PER_APP;/g,
    'const limitReached = false;'
  );
  next = next.replace(
    /\.slice\(0,\s*MAX_MASTER_KEYS_PER_APP\)/g,
    '.slice(0, Number.isFinite(MAX_MASTER_KEYS_PER_APP) ? MAX_MASTER_KEYS_PER_APP : undefined)'
  );
  next = next.replace(/\{selectedMasters\.length\}\s*\/\s*\{MAX_MASTER_KEYS_PER_APP\}/g, '{selectedMasters.length} (безлимит)');
  next = next.replace(/до\s*\{MAX_MASTER_KEYS_PER_APP\}\s*на\s*каждое\s*приложение/g, 'без ограничений по количеству');
  next = next.replace(/до\s*3\s*мастер-ключей/g, 'безлимитное количество мастер-ключей');

  // 2. Импортируем auth-хелперы Cloudflare D1
  next = ensureNamedImports(next, '../logic/firebaseLicense', [
    'getCentralCloudflareConfig',
    'isCloudflareAdminSignedIn',
    'loginCentralCloudflareAdmin',
    'logoutCentralCloudflareAdmin',
    'subscribeCloudflareAdminSession',
  ]);
  if (/\bfrom\s+['"]react['"]/.test(next)) {
    next = ensureNamedImports(next, 'react', ['useEffect', 'useState']);
  }

  // 3. Реактивная сессия ЕЦУЛ + поддержка управления через Cloudflare D1 (без Google Auth)
  const cfStateSnippet = `// CENTRAL_CF_ADMIN_STATE_V2
  const [cfAdminSignedIn, setCfAdminSignedIn] = useState<boolean>(() => isCloudflareAdminSignedIn());
  const [cfAdminPwInput, setCfAdminPwInput] = useState('');
  const [cfAdminAuthBusy, setCfAdminAuthBusy] = useState(false);
  const [cfAdminAuthErr, setCfAdminAuthErr] = useState<string | null>(null);
  useEffect(() => {
    return subscribeCloudflareAdminSession((signed) => {
      setCfAdminSignedIn(signed);
      if (signed) setCfAdminAuthErr(null);
    });
  }, []);
  // END_CENTRAL_CF_ADMIN_STATE_V2`;

  if (next.includes('// CENTRAL_CF_ADMIN_STATE_V2') && next.includes('// END_CENTRAL_CF_ADMIN_STATE_V2')) {
    next = next.replace(
      /\/\/ CENTRAL_CF_ADMIN_STATE_V2[\s\S]*?\/\/ END_CENTRAL_CF_ADMIN_STATE_V2/,
      cfStateSnippet
    );
  } else if (next.includes('const isCloudAdmin =')) {
    next = next.replace(
      /(const\s+isCloudAdmin\s*=)/,
      `${cfStateSnippet}\n  $1`
    );
  }

  next = next.replace(
    /const\s+isCloudAdmin\s*=\s*(?:Boolean\()?(?:isCloudflareAdminSignedIn\(\)\s*\|\|\s*)?isSignedInAdmin\(([^)]+)\)\)?;/,
    'const isCloudAdmin = Boolean(cfAdminSignedIn || isSignedInAdmin($1));'
  );

  // Заменяем прямые проверки isSignedInAdmin(...) вне объявления isCloudAdmin на проверку с cfAdminSignedIn
  next = next.replace(
    /(?:\(\s*!cfAdminSignedIn\s*&&\s*!isSignedInAdmin\(([^)]+)\)\s*\)|!isSignedInAdmin\(([^)]+)\))/g,
    (_m, g1, g2) => `(!cfAdminSignedIn && !isSignedInAdmin(${g1 || g2}))`
  );

  // Добавляем cfAdminSignedIn в зависимости useEffect, чтобы панель сразу грузилась после входа в ЕЦУЛ
  next = next.replace(
    /(\}\s*,\s*\[[^\]]*\b(?:isCloudAdmin|fbUser)\b[^\]]*\]\s*\);)/g,
    (block) => (block.includes('cfAdminSignedIn') ? block : block.replace(/\]/, ', cfAdminSignedIn]'))
  );

  // 4. При вводе пароля администратора в форму разблокировки панели автоматически подключаемся к ЕЦУЛ
  const unlockLoginHook = `// CENTRAL_CF_ADMIN_TAB_LOGIN_V1: параллельный вход в ЕЦУЛ Cloudflare D1 по паролю
    void loginCentralCloudflareAdmin(passwordInput).then((res) => {
      if (!res.success && res.message) setCfAdminAuthErr(res.message);
    }).catch(() => {});
    // END_CENTRAL_CF_ADMIN_TAB_LOGIN_V1`;

  if (next.includes('// CENTRAL_CF_ADMIN_TAB_LOGIN_V1') && next.includes('// END_CENTRAL_CF_ADMIN_TAB_LOGIN_V1')) {
    next = next.replace(
      /\/\/ CENTRAL_CF_ADMIN_TAB_LOGIN_V1[\s\S]*?\/\/ END_CENTRAL_CF_ADMIN_TAB_LOGIN_V1/,
      unlockLoginHook
    );
  } else if (next.includes('// CENTRAL_CF_ADMIN_TAB_LOGIN_V1')) {
    next = next.replace(
      /\/\/ CENTRAL_CF_ADMIN_TAB_LOGIN_V1[^\n]*\n[^\n]*loginCentralCloudflareAdmin\([^;]+;/,
      unlockLoginHook
    );
  } else {
    next = next.replace(
      /(const\s+handleUnlockSubmit\s*=\s*\(e:\s*React\.FormEvent\)\s*=>\s*\{[\s\S]*?if\s*\(\s*verifyAdminPanelPassword\(passwordInput\)\s*\)\s*\{)/,
      `$1\n    ${unlockLoginHook}`
    );
  }

  // 5. Встроенная панель подключения / выхода из ЕЦУЛ (Cloudflare D1) внутри админки приложения
  const cfBarHelper = `// CENTRAL_CF_ADMIN_BAR_V2
  const renderCentralCfAdminBar = () => {
    const _cfg = getCentralCloudflareConfig();
    if (!_cfg.workerUrl) return null;
    if (cfAdminSignedIn) {
      return (
        <div className="bg-emerald-950/40 border border-emerald-500/40 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-emerald-200">
            <span className="font-semibold text-white">ЕЦУЛ (Cloudflare D1) подключён:</span>{' '}
            лицензии и заявки автоматически синхронизируются с Единым Центром.
          </div>
          <button
            type="button"
            onClick={() => logoutCentralCloudflareAdmin()}
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-medium cursor-pointer"
          >
            Выйти из ЕЦУЛ
          </button>
        </div>
      );
    }
    return (
      <div className="bg-amber-950/40 border border-amber-500/40 rounded-xl p-3 space-y-2 text-xs">
        <div className="font-semibold text-amber-200">
          Подключение админки к Единому Центру (Cloudflare Workers + D1)
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="password"
            value={cfAdminPwInput}
            onChange={(e) => setCfAdminPwInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && cfAdminPwInput.trim() && !cfAdminAuthBusy) {
                e.preventDefault();
                setCfAdminAuthBusy(true);
                setCfAdminAuthErr(null);
                void loginCentralCloudflareAdmin(cfAdminPwInput)
                  .then((res) => {
                    if (res.success) {
                      setCfAdminPwInput('');
                    } else {
                      setCfAdminAuthErr(res.message || 'Неверный пароль ЕЦУЛ.');
                    }
                  })
                  .finally(() => setCfAdminAuthBusy(false));
              }
            }}
            placeholder="Пароль администратора Worker ЕЦУЛ..."
            className="flex-1 min-w-[200px] bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
          />
          <button
            type="button"
            disabled={cfAdminAuthBusy || !cfAdminPwInput.trim()}
            onClick={() => {
              setCfAdminAuthBusy(true);
              setCfAdminAuthErr(null);
              void loginCentralCloudflareAdmin(cfAdminPwInput)
                .then((res) => {
                  if (res.success) {
                    setCfAdminPwInput('');
                  } else {
                    setCfAdminAuthErr(res.message || 'Неверный пароль ЕЦУЛ.');
                  }
                })
                .finally(() => setCfAdminAuthBusy(false));
            }}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer disabled:opacity-50"
          >
            {cfAdminAuthBusy ? 'Вход...' : 'Подключиться к ЕЦУЛ'}
          </button>
        </div>
        {cfAdminAuthErr && <div className="text-rose-300 text-[11px]">{cfAdminAuthErr}</div>}
      </div>
    );
  };
  // END_CENTRAL_CF_ADMIN_BAR_V2`;

  if (next.includes('// CENTRAL_CF_ADMIN_BAR_V2') && next.includes('// END_CENTRAL_CF_ADMIN_BAR_V2')) {
    next = next.replace(
      /\/\/ CENTRAL_CF_ADMIN_BAR_V2[\s\S]*?\/\/ END_CENTRAL_CF_ADMIN_BAR_V2/,
      cfBarHelper
    );
  } else if (next.includes('// END_CENTRAL_CF_ADMIN_STATE_V2')) {
    next = next.replace(
      '// END_CENTRAL_CF_ADMIN_STATE_V2',
      `// END_CENTRAL_CF_ADMIN_STATE_V2\n  ${cfBarHelper}`
    );
  }

  // Вставляем отображение {renderCentralCfAdminBar()} над {cloudError && ...} или {!isCloudAdmin && ...}
  next = next.replace(
    /\{cloudError && \(/g,
    '{!cfAdminSignedIn && cloudError && !String(cloudError).includes(\'ADMIN_CF_AUTH_REQUIRED\') && ('
  );
  if (!next.includes('{renderCentralCfAdminBar()}')) {
    if (next.includes('cloudError &&')) {
      next = next.replace(
        /(\{!cfAdminSignedIn && cloudError && !String\(cloudError\)\.includes\('ADMIN_CF_AUTH_REQUIRED'\) && \()/,
        `{renderCentralCfAdminBar()}\n      $1`
      );
    } else if (next.includes('{!isCloudAdmin && (')) {
      next = next.replace(
        /(\{!isCloudAdmin && \()/,
        `{renderCentralCfAdminBar()}\n      $1`
      );
    }
  }

  return next;
}

// ============================================================================
// Патчер ChangeRequestModal.tsx для Теплофизики (варианты + своё предложение)
// ============================================================================

export function patchTeplofizChangeRequestModalTsx(original: string): string {
  let next = original;

  const variantsDef = `// CENTRAL_VARIANT_DROPDOWNS_V1: выпадающие списки вариантов для запроса на изменение
const THERMOPHYSICS_FIELD_VARIANTS: Record<string, string[]> = {
  city: [
    'Минск (t = -24 °C, z = 202 сут, t_от = -1.6 °C)',
    'Брест (t = -22 °C, z = 186 сут, t_от = -0.5 °C)',
    'Витебск (t = -26 °C, z = 212 сут, t_от = -2.2 °C)',
    'Гомель (t = -24 °C, z = 197 сут, t_от = -1.3 °C)',
    'Гродно (t = -23 °C, z = 197 сут, t_от = -1.0 °C)',
    'Могилёв (t = -25 °C, z = 207 сут, t_от = -1.8 °C)',
    'Полоцк (t = -26 °C, z = 214 сут, t_от = -2.3 °C)',
    'Барановичи (t = -23 °C, z = 198 сут, t_от = -1.1 °C)',
    'Пинск (t = -22 °C, z = 189 сут, t_от = -0.6 °C)',
    'Борисов (t = -25 °C, z = 205 сут, t_от = -1.7 °C)',
    'Мозырь (t = -24 °C, z = 195 сут, t_от = -1.1 °C)',
    'Орша (t = -26 °C, z = 210 сут, t_от = -2.1 °C)',
    'Лида (t = -23 °C, z = 199 сут, t_от = -1.2 °C)',
    'Новополоцк (t = -26 °C, z = 214 сут, t_от = -2.3 °C)',
    'Солигорск (t = -24 °C, z = 200 сут, t_от = -1.4 °C)',
  ],
  cityCode: [
    'Г1 (Минск)',
    'Г2 (Брест)',
    'Г3 (Витебск)',
    'Г4 (Гомель)',
    'Г5 (Гродно)',
    'Г6 (Могилёв)',
    'Г7 (Барановичи)',
    'Г8 (Бобруйск)',
    'Г9 (Борисов)',
    'Г10 (Лида)',
    'Г11 (Мозырь)',
    'Г12 (Новополоцк)',
    'Г13 (Орша)',
    'Г14 (Пинск)',
    'Г15 (Полоцк)',
    'Г16 (Солигорск)',
  ],
  buildingType: [
    'Жилое (t_в = +18 °C)',
    'Гостиница / общежитие (t_в = +18 °C)',
    'Больница / лечебное учреждение (t_в = +20 °C)',
    'Детский ясли-сад (t_в = +20 °C)',
    'Общеобразовательная школа (t_в = +18 °C)',
    'Административное здание (t_в = +18 °C)',
    'Торговое предприятие (t_в = +16 °C)',
  ],
  buildingTypeId: [
    'Жилое',
    'Административное',
    'Общественное',
    'Школа',
    'Детский сад',
    'Больница',
    'Производственное',
  ],
  wallCode: Array.from({ length: 30 }, (_, i) => 'С' + (i + 1)),
  roofCode: Array.from({ length: 30 }, (_, i) => 'П' + (i + 1)),
  basementCode: Array.from({ length: 20 }, (_, i) => 'ПТП' + (i + 1)),
  insulationCode: Array.from({ length: 50 }, (_, i) => 'У' + (i + 1)),
  windowCode: Array.from({ length: 44 }, (_, i) => 'О' + (i + 1)),
  wallInsulation: [
    'Минераловатные плиты (λ = 0.040 Вт/(м·°C))',
    'Пенополистирол (λ = 0.038 Вт/(м·°C))',
    'Экструдированный пенополистирол (λ = 0.034 Вт/(м·°C))',
    'Стекловата (λ = 0.042 Вт/(м·°C))',
    'Пеностекло (λ = 0.050 Вт/(м·°C))',
  ],
  roofInsulation: [
    'Минераловатные жесткие плиты (λ = 0.042 Вт/(м·°C))',
    'Экструдированный пенополистирол XPS (λ = 0.034 Вт/(м·°C))',
    'Базальтовая вата высокой плотности (λ = 0.039 Вт/(м·°C))',
    'PIR-плиты фольгированные (λ = 0.023 Вт/(м·°C))',
  ],
  windowType: [
    'Двухкамерный стеклопакет (4M1-10-4M1-10-4M1, R = 0.55)',
    'Двухкамерный с И-покрытием (4M1-10Ar-4M1-10Ar-И4, R = 0.72)',
    'Однокамерный стеклопакет (4M1-16-4M1, R = 0.35)',
    'Трёхкамерный энергоэффективный стеклопакет (R = 1.0)',
  ],
  basementType: ['Отапливаемый подвал', 'Неотапливаемый подвал', 'Техническое подполье', 'Полы по грунту'],
  basementFloorArea: ['120 м²', '180 м²', '240 м²', '320 м²', '450 м²', '600 м²'],
  basementPerimeter: ['12 м', '15 м', '18 м', '24 м', '30 м', '36 м'],
  floorsCount: ['1', '2', '3', '4', '5', '9', '12', '16'],
  floors: ['1', '2', '3', '4', '5', '9', '12', '16'],
};
// END_CENTRAL_VARIANT_DROPDOWNS_V1`;

  if (next.includes('// CENTRAL_VARIANT_DROPDOWNS_V1') && next.includes('// END_CENTRAL_VARIANT_DROPDOWNS_V1')) {
    next = next.replace(
      /\/\/ CENTRAL_VARIANT_DROPDOWNS_V1[\s\S]*?\/\/ END_CENTRAL_VARIANT_DROPDOWNS_V1/,
      variantsDef
    );
  } else if (next.includes('// CENTRAL_VARIANT_DROPDOWNS_V1')) {
    next = next.replace(
      /\/\/ CENTRAL_VARIANT_DROPDOWNS_V1[\s\S]*?(?=interface\s+ChangeRequestModalProps)/,
      `${variantsDef}\n\n`
    );
  } else {
    next = next.replace(/(interface\s+ChangeRequestModalProps\s*\{)/, `${variantsDef}\n\n$1`);
  }

  if (!next.includes('customRowUids')) {
    next = next.replace(
      /(const\s+\[rows,\s*setRows\]\s*=\s*useState[^\n]+;)/,
      `$1\n  const [customRowUids, setCustomRowUids] = useState<Record<string, boolean>>({});`
    );
  }

  const buildDropdownJsx = (inputTag: string): string => `{/* CENTRAL_TEPLO_DROPDOWN_V2 */}
                              {THERMOPHYSICS_FIELD_VARIANTS[row.fieldKey] ? (
                                <div className="space-y-1">
                                  <select
                                    data-testid={\`change-request-variant-select-\${idx}\`}
                                    value={
                                      customRowUids[row.uid]
                                        ? '__CUSTOM__'
                                        : THERMOPHYSICS_FIELD_VARIANTS[row.fieldKey].includes(row.requestedValue)
                                        ? row.requestedValue
                                        : row.requestedValue
                                        ? '__CUSTOM__'
                                        : ''
                                    }
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      if (val === '__CUSTOM__') {
                                        setCustomRowUids((prev) => ({ ...prev, [row.uid]: true }));
                                        setRows((prev) =>
                                          prev.map((x) =>
                                            x.uid === row.uid ? { ...x, requestedValue: '', isCustomProposal: true } : x
                                          )
                                        );
                                      } else {
                                        setCustomRowUids((prev) => ({ ...prev, [row.uid]: false }));
                                        setRows((prev) =>
                                          prev.map((x) =>
                                            x.uid === row.uid ? { ...x, requestedValue: val, isCustomProposal: false } : x
                                          )
                                        );
                                      }
                                    }}
                                    className="w-full bg-slate-900 border border-amber-500/50 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                                  >
                                    <option value="">Выберите вариант из списка...</option>
                                    {THERMOPHYSICS_FIELD_VARIANTS[row.fieldKey].map((opt) => (
                                      <option key={opt} value={opt}>
                                        {opt}
                                      </option>
                                    ))}
                                    <option value="__CUSTOM__">Предложить своё изменение...</option>
                                  </select>
                                  {(customRowUids[row.uid] ||
                                    (Boolean(row.requestedValue) &&
                                      !THERMOPHYSICS_FIELD_VARIANTS[row.fieldKey].includes(row.requestedValue))) && (
                                    <div className="space-y-1">
                                      ${inputTag}
                                      <div className="text-[10px] text-amber-300/90">
                                        Своё предложение всегда направляется на ручную проверку администратору.
                                      </div>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                ${inputTag}
                              )}
                              {/* END_CENTRAL_TEPLO_DROPDOWN_V2 */}`;

  if (next.includes('{/* CENTRAL_TEPLO_DROPDOWN_V2 */}') && next.includes('{/* END_CENTRAL_TEPLO_DROPDOWN_V2 */}')) {
    const existingInputMatch = next.match(/<input\s+type="text"\s+data-testid=\{\`change-request-value-input-\$\{idx\}\`\}[\s\S]*?\/>/);
    if (existingInputMatch) {
      next = next.replace(
        /\{\/\* CENTRAL_TEPLO_DROPDOWN_V2 \*\/\}[\s\S]*?\{\/\* END_CENTRAL_TEPLO_DROPDOWN_V2 \*\/\}/,
        buildDropdownJsx(existingInputMatch[0])
      );
    }
  } else if (next.includes('THERMOPHYSICS_FIELD_VARIANTS[row.fieldKey] ? (')) {
    const existingInputMatch = next.match(/<input\s+type="text"\s+data-testid=\{\`change-request-value-input-\$\{idx\}\`\}[\s\S]*?\/>/);
    if (existingInputMatch) {
      next = next.replace(
        /\{THERMOPHYSICS_FIELD_VARIANTS\[row\.fieldKey\] \? \([\s\S]*?\)\s*\}/,
        buildDropdownJsx(existingInputMatch[0])
      );
    }
  } else {
    next = next.replace(
      /(<input\s+type="text"\s+data-testid=\{\`change-request-value-input-\$\{idx\}\`\}[\s\S]*?\/>)/,
      (m) => buildDropdownJsx(m)
    );
  }

  // Проставляем isCustomProposal при формировании списка изменений (строго идемпотентно)
  next = next.replace(
    /(requestedValue:\s*r\.requestedValue\.trim\(\),)([ \t]*\r?\n[ \t]*)([^\n]*)/g,
    (m, p1, ws, nextLine) =>
      nextLine.trimStart().startsWith('isCustomProposal')
        ? m
        : `${p1}${ws}isCustomProposal: Boolean(customRowUids[r.uid] || (r as { isCustomProposal?: boolean }).isCustomProposal || r.fieldKey === 'custom'),${ws}${nextLine}`
  );

  return next;
}

// ============================================================================
// Патчер ChangeRequestModal.tsx для ТГУ (выпадающие списки + своё предложение)
// ============================================================================

export function patchTguChangeRequestModalTsx(original: string): string {
  let next = original;

  const tguVariants = `// CENTRAL_TGU_VARIANTS_V1: выпадающие списки вариантов для заявок ТГУ
const TGU_STATIC_FIELD_VARIANTS: Record<string, string[]> = {
  variantNumber: Array.from({ length: 47 }, (_, i) => \`Вариант \${i + 1}\`),
  boilerId: [
    'ДЕ-25-14 ГМ',
    'ДЕ-16-14 ГМ',
    'ДЕ-10-14 ГМ',
    'ДЕ-6.5-14 ГМ',
    'ДЕ-4-14 ГМ',
    'ДКВР-20-13',
    'ДКВР-10-13',
    'ДКВР-6.5-13',
    'ДКВР-4-13',
    'КЕ-25-14 С',
    'КЕ-10-14 С',
    'КЕ-6.5-14 С',
    'КЕ-4-14 С',
  ],
  fuelCode: [
    '31 — Природный газ (Саратов — Москва)',
    '32 — Природный газ (Ставрополь — Москва)',
    '33 — Природный газ (Дашава — Киев)',
    '34 — Природный газ (Бухара — Урал)',
    '35 — Газ Средняя Азия — Центр',
    '36 — Мазут топочный М40',
    '37 — Мазут высокосернистый М100',
    '1 — Донецкий АШ',
    '2 — Донецкий Т',
    '3 — Кузнецкий Т',
    '4 — Печорский Д',
    '5 — Подмосковный Б2',
    '6 — Экибастузский СС',
  ],
  loadRatio: ['1.0 (100% номинала)', '0.9 (90% нагрузки)', '0.8 (80% нагрузки)', '0.7 (70% нагрузки)', '0.6 (60% нагрузки)'],
  exitGasTempC: ['130 °C', '135 °C', '140 °C', '145 °C', '150 °C', '155 °C', '160 °C'],
  coldAirTempC: ['15 °C', '20 °C', '25 °C', '30 °C'],
  hotAirTempC: ['180 °C', '200 °C', '220 °C', '240 °C'],
  feedWaterTempC: ['100 °C', '104 °C', '105 °C', '145 °C', '150 °C'],
  steamCapacity: ['4.0 т/ч', '6.5 т/ч', '10.0 т/ч', '16.0 т/ч', '20.0 т/ч', '25.0 т/ч'],
  steamPressure: ['1.3 МПа (13 ата)', '1.4 МПа (14 ата)', '2.4 МПа (24 ата)'],
  feedWaterTemp: ['100 °C', '105 °C', '145 °C', '150 °C'],
  economizerPipeLengthMm: ['1500 мм', '2000 мм', '2500 мм', '3000 мм'],
  economizerPipesPerRow: ['10 шт.', '12 шт.', '14 шт.', '16 шт.', '18 шт.', '20 шт.'],
  economizerPasses: ['2 хода', '4 хода', '6 ходов'],
  unlock: ['Снять фиксацию (разблокировать)'],
  permissions: ['Открыть доступ к расчёту ТГУ'],
};
// END_CENTRAL_TGU_VARIANTS_V1`;

  if (next.includes('// CENTRAL_TGU_VARIANTS_V1') && next.includes('// END_CENTRAL_TGU_VARIANTS_V1')) {
    next = next.replace(
      /\/\/ CENTRAL_TGU_VARIANTS_V1[\s\S]*?\/\/ END_CENTRAL_TGU_VARIANTS_V1/,
      tguVariants
    );
  } else if (next.includes('// CENTRAL_TGU_VARIANTS_V1')) {
    next = next.replace(
      /\/\/ CENTRAL_TGU_VARIANTS_V1[\s\S]*?(?=interface\s+ChangeRequestModalProps)/,
      `${tguVariants}\n\n`
    );
  } else {
    next = next.replace(/(interface\s+ChangeRequestModalProps\s*\{)/, `${tguVariants}\n\n$1`);
  }

  if (!next.includes('isCustomTargetMode')) {
    next = next.replace(
      /(const\s+\[draftTargetValue,\s*setDraftTargetValue\]\s*=\s*useState[^\n]+;)/,
      `$1\n  const [isCustomTargetMode, setIsCustomTargetMode] = useState(false);`
    );
    next = next.replace(
      /(const\s+initDraftForField\s*=\s*\([^)]*\)\s*=>\s*\{)/,
      `$1\n    setIsCustomTargetMode(false);`
    );
  }

  const tguTargetPicker = `{/* CENTRAL_TGU_TARGET_PICKER_V2 */}
                    {(() => {
                      let dropdownOptions: Array<{ value: string; label: string }> | null = null;
                      if (draftFieldKey === 'fuelCode' && typeof fuelOptions !== 'undefined' && Array.isArray(fuelOptions) && fuelOptions.length > 0) {
                        dropdownOptions = fuelOptions.map((f: any) => ({
                          value: \`\${f.code} — \${f.name}\`,
                          label: \`\${f.code} — \${f.name}\`,
                        }));
                      } else if (draftFieldKey === 'boilerId' && typeof boilerOptions !== 'undefined' && Array.isArray(boilerOptions) && boilerOptions.length > 0) {
                        dropdownOptions = boilerOptions.map((b: any) => ({
                          value: \`\${b.id} (\${b.name})\`,
                          label: \`\${b.name}\${b.nominalCapacity ? \` (\${b.nominalCapacity} \${b.capacityUnit || ''})\` : ''}\`,
                        }));
                      } else if (TGU_STATIC_FIELD_VARIANTS[draftFieldKey]) {
                        dropdownOptions = TGU_STATIC_FIELD_VARIANTS[draftFieldKey].map((opt) => ({
                          value: opt,
                          label: opt,
                        }));
                      }

                      if (dropdownOptions && dropdownOptions.length > 0) {
                        const selectValue = isCustomTargetMode
                          ? '__CUSTOM__'
                          : dropdownOptions.some((o) => o.value === draftTargetValue)
                          ? draftTargetValue
                          : '';

                        return (
                          <div className="space-y-1.5">
                            <select
                              value={selectValue}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === '__CUSTOM__') {
                                  setIsCustomTargetMode(true);
                                  setDraftTargetValue('');
                                } else {
                                  setIsCustomTargetMode(false);
                                  setDraftTargetValue(val);
                                }
                              }}
                              data-testid="change-request-target-value"
                              className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-white outline-none focus:border-sky-500"
                            >
                              <option value="">Выберите вариант из списка...</option>
                              {dropdownOptions.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                              <option value="__CUSTOM__">Предложить своё изменение...</option>
                            </select>

                            {isCustomTargetMode && (
                              <input
                                type="text"
                                maxLength={240}
                                value={draftTargetValue}
                                onChange={(e) => setDraftTargetValue(e.target.value)}
                                placeholder="Введите свой вариант изменения..."
                                data-testid="change-request-target-custom-input"
                                className="w-full rounded-lg bg-slate-950 border border-sky-500/60 px-2.5 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-sky-400"
                              />
                            )}
                            {(isCustomTargetMode || draftFieldKey === 'custom') && (
                              <div className="text-[10px] text-amber-300/90">
                                Своё предложение всегда направляется на ручную проверку администратору.
                              </div>
                            )}
                          </div>
                        );
                      }

                      return (
                        <div className="space-y-1">
                          <input
                            type="text"
                            maxLength={240}
                            value={draftTargetValue}
                            onChange={(e) => setDraftTargetValue(e.target.value)}
                            placeholder="Желаемое значение или своё предложение"
                            data-testid="change-request-target-value"
                            className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-white placeholder-slate-600 outline-none focus:border-sky-500"
                          />
                          {draftFieldKey === 'custom' && (
                            <div className="text-[10px] text-amber-300/90">
                              Своё предложение всегда направляется на ручную проверку администратору.
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    {/* END_CENTRAL_TGU_TARGET_PICKER_V2 */}`;

  if (next.includes('{/* CENTRAL_TGU_TARGET_PICKER_V2 */}') && next.includes('{/* END_CENTRAL_TGU_TARGET_PICKER_V2 */}')) {
    next = next.replace(
      /\{\/\* CENTRAL_TGU_TARGET_PICKER_V2 \*\/\}[\s\S]*?\{\/\* END_CENTRAL_TGU_TARGET_PICKER_V2 \*\/\}/,
      tguTargetPicker
    );
  } else if (/\{\(\(\)\s*=>\s*\{[\s\S]*?data-testid="change-request-target-value"[\s\S]*?\}\)\(\)\}/.test(next)) {
    next = next.replace(
      /\{\(\(\)\s*=>\s*\{[\s\S]*?data-testid="change-request-target-value"[\s\S]*?\}\)\(\)\}/,
      tguTargetPicker
    );
  } else {
    next = next.replace(
      /(<select[^>]*data-testid="change-request-target-value"[^>]*>[\s\S]*?<\/select>)/g,
      (selectBlock) => {
        if (selectBlock.includes('Предложить своё изменение...')) return selectBlock;
        return selectBlock.replace('</select>', '  <option value="__CUSTOM__">Предложить своё изменение...</option>\n</select>');
      }
    );
  }

  // Добавляем isCustomProposal к создаваемым строкам изменений (строго идемпотентно)
  next = next.replace(
    /(targetValue:\s*draftTargetValue\.trim\(\),)([ \t]*\r?\n[ \t]*)([^\n]*)/g,
    (m, p1, ws, nextLine) =>
      nextLine.trimStart().startsWith('isCustomProposal')
        ? m
        : `${p1}${ws}isCustomProposal: isCustomTargetMode || draftFieldKey === 'custom',${ws}${nextLine}`
  );
  next = next.replace(
    /(requestedValue:\s*draftTargetValue\.trim\(\),)([ \t]*\r?\n[ \t]*)([^\n]*)/g,
    (m, p1, ws, nextLine) =>
      nextLine.trimStart().startsWith('isCustomProposal')
        ? m
        : `${p1}${ws}isCustomProposal: isCustomTargetMode || draftFieldKey === 'custom',${ws}${nextLine}`
  );

  return next;
}

// ============================================================================
// Патчинг ?autoKey=...&adminMode=true (прямой переход из Единого Центра)
// ============================================================================

export function patchClientAppTsxAutoKey(original: string, appId: string): string {
  let next = original;

  // 1. В Экологии предварительно гарантируем импорт и интеграцию ChangeRequestModal
  if (appId === 'ecology') {
    next = patchEcologyAppTsxForChangeRequests(next);
  }

  // 2. Гарантируем нужные импорты из ./logic/firebaseLicense и ./firebase
  const neededLicenseFns =
    appId === 'tgu'
      ? [
          'activateLicenseWithCloud',
          'loadCentralLicenseByKeyForAdmin',
          'updateLicenseParamsCloud',
          'getCentralCloudflareConfig',
          'isCloudflareAdminSignedIn',
          'loginCentralCloudflareAdmin',
        ]
      : [
          'activateLicenseWithCloud',
          'loadCentralLicenseByKeyForAdmin',
          'getCentralCloudflareConfig',
          'isCloudflareAdminSignedIn',
          'loginCentralCloudflareAdmin',
        ];
  next = ensureNamedImports(next, './logic/firebaseLicense', neededLicenseFns);
  next = ensureNamedImports(next, './firebase', ['auth', 'isSignedInAdmin', 'signInAdminWithGoogle']);
  if (/\bfrom\s+['"]react['"]/.test(next)) {
    next = ensureNamedImports(next, 'react', ['useEffect', 'useRef', 'useState']);
  }

  // Авто-обновление контактов автора из Единого Центра (если модуль creatorSettings подключён)
  if (next.includes('./logic/creatorSettings') || next.includes('./licensing/creatorSettings')) {
    const csImportPath = next.includes('./licensing/creatorSettings')
      ? './licensing/creatorSettings'
      : './logic/creatorSettings';
    next = ensureNamedImports(next, csImportPath, ['subscribeCreatorContactAutoRefresh']);
    if (!next.includes('CENTRAL_CREATOR_SYNC_EFFECT_V1')) {
      next = next.replace(
        /(export\s+(?:default\s+)?function\s+App\s*\([^)]*\)\s*\{)/,
        `$1
  // CENTRAL_CREATOR_SYNC_EFFECT_V1: авто-синхронизация контактов автора из ЕЦУЛ
  useEffect(() => subscribeCreatorContactAutoRefresh(), []);`
      );
    }
  }

  // Состояние встроенной модальной формы пароля Worker ЕЦУЛ (без window.prompt и без Firebase)
  const cfPromptStateSnippet = `// CENTRAL_CF_ADMIN_PROMPT_STATE_V1
  const [showCfAdminPrompt, setShowCfAdminPrompt] = useState(false);
  const [cfAdminPromptPw, setCfAdminPromptPw] = useState('');
  const [cfAdminPromptErr, setCfAdminPromptErr] = useState<string | null>(null);
  const [cfAdminPromptBusy, setCfAdminPromptBusy] = useState(false);
  const [cfPendingRetryAction, setCfPendingRetryAction] = useState<(() => void) | null>(null);
  // END_CENTRAL_CF_ADMIN_PROMPT_STATE_V1`;

  if (next.includes('// CENTRAL_CF_ADMIN_PROMPT_STATE_V1') && next.includes('// END_CENTRAL_CF_ADMIN_PROMPT_STATE_V1')) {
    next = next.replace(
      /\/\/ CENTRAL_CF_ADMIN_PROMPT_STATE_V1[\s\S]*?\/\/ END_CENTRAL_CF_ADMIN_PROMPT_STATE_V1/,
      cfPromptStateSnippet
    );
  } else {
    next = next.replace(
      /(export\s+(?:default\s+)?function\s+App\s*\([^)]*\)\s*\{)/,
      `$1\n  ${cfPromptStateSnippet}`
    );
  }

  const cfPromptModalJsx = `{/* CENTRAL_CF_ADMIN_PROMPT_MODAL_V1 */}
      {showCfAdminPrompt && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm print:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Авторизация ЕЦУЛ"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-5 space-y-3.5 shadow-2xl text-xs text-slate-100">
            <h3 className="text-sm font-bold text-white">Подтверждение прав администратора ЕЦУЛ</h3>
            <p className="text-slate-300 leading-relaxed">
              Введите пароль администратора Cloudflare Worker ЕЦУЛ, чтобы сохранить расчёт пользователя напрямую в облако без Google-авторизации.
            </p>
            <input
              type="password"
              autoFocus
              value={cfAdminPromptPw}
              onChange={(e) => setCfAdminPromptPw(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && cfAdminPromptPw.trim() && !cfAdminPromptBusy) {
                  e.preventDefault();
                  setCfAdminPromptBusy(true);
                  setCfAdminPromptErr(null);
                  void loginCentralCloudflareAdmin(cfAdminPromptPw)
                    .then((res) => {
                      if (res.success) {
                        const retry = cfPendingRetryAction;
                        setCfPendingRetryAction(null);
                        setShowCfAdminPrompt(false);
                        setCfAdminPromptPw('');
                        retry?.();
                      } else {
                        setCfAdminPromptErr(res.message || 'Неверный пароль администратора ЕЦУЛ.');
                      }
                    })
                    .finally(() => setCfAdminPromptBusy(false));
                }
              }}
              placeholder="Пароль Worker ЕЦУЛ..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
            {cfAdminPromptErr && (
              <div className="text-rose-300 text-[11px]">{cfAdminPromptErr}</div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={cfAdminPromptBusy}
                onClick={() => {
                  setShowCfAdminPrompt(false);
                  setCfPendingRetryAction(null);
                  setCfAdminPromptErr(null);
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={cfAdminPromptBusy || !cfAdminPromptPw.trim()}
                onClick={() => {
                  setCfAdminPromptBusy(true);
                  setCfAdminPromptErr(null);
                  void loginCentralCloudflareAdmin(cfAdminPromptPw)
                    .then((res) => {
                      if (res.success) {
                        const retry = cfPendingRetryAction;
                        setCfPendingRetryAction(null);
                        setShowCfAdminPrompt(false);
                        setCfAdminPromptPw('');
                        retry?.();
                      } else {
                        setCfAdminPromptErr(res.message || 'Неверный пароль администратора ЕЦУЛ.');
                      }
                    })
                    .finally(() => setCfAdminPromptBusy(false));
                }}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {cfAdminPromptBusy ? 'Проверка...' : 'Войти и сохранить'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* END_CENTRAL_CF_ADMIN_PROMPT_MODAL_V1 */}`;

  if (appId === 'thermophysics' || appId === 'ecology') {
    // Полностью исключаем Firebase Google Auth при сохранении расчёта, если подключён Cloudflare Worker ЕЦУЛ
    const saveGuardV2 = `// CENTRAL_CF_ADMIN_SAVE_GUARD_V2
    if (req.mode === 'cloud' && getCentralCloudflareConfig().workerUrl) {
      if (!isCloudflareAdminSignedIn()) {
        setCfAdminPromptErr(null);
        setCfPendingRetryAction(() => () => { void handleSaveAdminWorkspaceEdit(req); });
        setShowCfAdminPrompt(true);
        return;
      }
    } else if (req.mode === 'cloud' && auth?.app && !isSignedInAdmin(auth?.currentUser)) {
      showToast('Войдите в Google как администратор (или подключите Cloudflare Worker ЕЦУЛ).');
      return;
    }
    // END_CENTRAL_CF_ADMIN_SAVE_GUARD_V2`;

    if (next.includes('// CENTRAL_CF_ADMIN_SAVE_GUARD_V2') && next.includes('// END_CENTRAL_CF_ADMIN_SAVE_GUARD_V2')) {
      next = next.replace(
        /\/\/ CENTRAL_CF_ADMIN_SAVE_GUARD_V2[\s\S]*?\/\/ END_CENTRAL_CF_ADMIN_SAVE_GUARD_V2/,
        saveGuardV2
      );
    } else if (/if \(req\.mode === 'cloud' && !getCentralCloudflareConfig\(\)\.workerUrl[\s\S]*?catch\s*\{[\s\S]*?\}\s*\n\s*\}/.test(next)) {
      next = next.replace(
        /if \(req\.mode === 'cloud' && !getCentralCloudflareConfig\(\)\.workerUrl[\s\S]*?catch\s*\{[\s\S]*?\}\s*\n\s*\}/,
        saveGuardV2
      );
    } else {
      next = next.replace(
        /if \(req\.mode === 'cloud' && !isSignedInAdmin\(auth\?\.currentUser\)\) \{\s*\n\s*showToast\('Войдите в Google как администратор[^']*'\);\s*\n\s*return;\s*\n\s*\}/,
        saveGuardV2
      );
    }

    if (!next.includes('CENTRAL_AUTO_KEY_EFFECT_V1')) {
      const targetLine = "  const handleCipherChange =";
      const insertCode = `
  // CENTRAL_AUTO_KEY_EFFECT_V1: автоматическая активация ключа и загрузка расчёта из Единого Центра (?autoKey=...&adminMode=true)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const autoKey = (params.get('autoKey') || '').trim();
    if (!autoKey) return;
    const isAdminLink = params.get('adminMode') === 'true';
    const scopeParam = params.get('scope') === 'basement' ? 'basement' : 'cipher';
    let cancelled = false;

    (async () => {
      try {
        await activateLicenseWithCloud(scopeParam, autoKey);
        if (cancelled) return;
        setLicenseStatus(getLicenseStatus());
        setIsMasterMode(isMasterLicenseActive());
        setCipherKeyHash(getActiveKeyHash('cipher'));
        setBasementKeyHash(getActiveKeyHash('basement'));
        if (!isAdminLink) return;
        const loaded = await loadCentralLicenseByKeyForAdmin(autoKey);
        if (cancelled || !loaded) return;

        const baseRecord: ManagedLicenseRecord = {
          keyHash: loaded.keyHash,
          keyCode: loaded.keyCode,
          ownerName: loaded.ownerName,
          scope: scopeParam,
          pairId: loaded.pairId,
          active: loaded.active,
          activated: true,
          locked: loaded.locked,
          rawCipherPreview: loaded.rawCipherPreview || '',
          cipherSnapshot: (loaded.cipherSnapshot as DecodedCipher | null) ?? null,
          basementOverrides: (loaded.basementOverrides as Partial<CalculationOverrides> | null) ?? null,
          notes: loaded.notes || '',
          adminRevision: loaded.adminRevision,
        };

        handleStartAdminWorkspaceEdit({
          mode: 'cloud',
          ownerName: loaded.ownerName,
          pairId: loaded.pairId,
          cipherRecord: baseRecord,
          basementRecord: baseRecord,
          initialTab: params.get('scope') === 'basement' ? '${appId === 'ecology' ? 'economics' : 'basement'}' : 'task',
        });
      } catch (err) {
        console.warn('Ошибка авто-загрузки ?autoKey:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

`;
      if (next.includes(targetLine)) {
        next = next.replace(targetLine, `${insertCode}${targetLine}`);
      }
    }
  } else if (appId === 'tgu') {
    if (!next.includes('CENTRAL_TGU_ADMIN_EDIT_V1')) {
      // Добавляем состояние режима редактирования из Единого Центра для ТГУ
      next = next.replace(
        /(const \[isVariantLocked,\s*setIsVariantLocked\]\s*=\s*useState<boolean>\([^\n]*\);)/,
        `$1
  // CENTRAL_TGU_ADMIN_EDIT_V1
  const [centralAdminEdit, setCentralAdminEdit] = useState<{
    keyHash: string;
    keyCode: string;
    ownerName: string;
    keepLocked: boolean;
    saving: boolean;
  } | null>(null);`
      );

      // Разблокируем ввод, пока админ редактирует через ?adminMode=true
      next = next.replace(
        'const effectiveTguMaster = isTguMasterMode;',
        'const effectiveTguMaster = isTguMasterMode || centralAdminEdit !== null;'
      );
    }

    const tguEffectAndSaveBlock = `// CENTRAL_AUTO_KEY_EFFECT_V1
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const autoKey = (params.get('autoKey') || '').trim();
    if (!autoKey) return;
    const isAdminLink = params.get('adminMode') === 'true';
    let cancelled = false;

    (async () => {
      try {
        const res = await activateLicenseWithCloud('cipher', autoKey, 'tgu');
        if (cancelled) return;
        const nextStatus = getLicenseStatus('tgu');
        setTguLicenseStatus(nextStatus);
        setTguCipherKeyHash(getActiveKeyHash('cipher', 'tgu'));
        setTguBasementKeyHash(getActiveKeyHash('basement', 'tgu'));
        setIsTguMasterMode(isMasterLicenseActive('tgu') || Boolean(res.isMaster));

        if (!isAdminLink) {
          if (typeof (res as any).locked === 'boolean' && !res.isMaster) {
            setIsVariantLocked(Boolean((res as any).locked));
          }
          return;
        }
        const loaded = await loadCentralLicenseByKeyForAdmin(autoKey);
        if (cancelled || !loaded) return;

        if (isTguSnapshot(loaded.cipherSnapshot)) {
          const restored = { ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT, ...loaded.cipherSnapshot };
          setDraftInput(restored);
          setCommittedInput(restored);
        }
        setIsVariantLocked(false);
        setCentralAdminEdit({
          keyHash: loaded.keyHash,
          keyCode: loaded.keyCode,
          ownerName: loaded.ownerName,
          keepLocked: loaded.locked,
          saving: false,
        });
        showToast(\`Открыт расчёт ТГУ пользователя «\${loaded.ownerName}» в режиме редактирования.\`);
      } catch (err) {
        console.warn('Ошибка авто-загрузки ?autoKey в ТГУ:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveCentralTguAdminEdit = async () => {
    if (!centralAdminEdit || centralAdminEdit.saving) return;
    if (getCentralCloudflareConfig().workerUrl) {
      if (!isCloudflareAdminSignedIn()) {
        setCfAdminPromptErr(null);
        setCfPendingRetryAction(() => () => { void handleSaveCentralTguAdminEdit(); });
        setShowCfAdminPrompt(true);
        return;
      }
    } else if (auth?.app && !isSignedInAdmin(auth?.currentUser)) {
      showToast('Войдите в Google как администратор (или подключите Cloudflare Worker ЕЦУЛ).');
      return;
    }
    setCentralAdminEdit((prev) => (prev ? { ...prev, saving: true } : null));
    try {
      const nextInput: TguCourseworkInput = { ...draftInput };
      setCommittedInput(nextInput);
      const preview = formatTguVariantPreview(nextInput);
      await updateLicenseParamsCloud(centralAdminEdit.keyHash, 'cipher', {
        cipherSnapshot: nextInput as unknown as Record<string, unknown>,
        locked: centralAdminEdit.keepLocked,
        rawCipherPreview: preview,
      });
      setIsVariantLocked(centralAdminEdit.keepLocked);
      setCentralAdminEdit(null);
      showToast(\`Параметры ТГУ сохранены пользователю (\${preview})!\`);
    } catch (err) {
      setCentralAdminEdit((prev) => (prev ? { ...prev, saving: false } : null));
      showToast(err instanceof Error ? err.message : 'Ошибка сохранения параметров расчёта.');
    }
  };
  // END_CENTRAL_AUTO_KEY_EFFECT_V1`;

    if (next.includes('// CENTRAL_AUTO_KEY_EFFECT_V1') && next.includes('// END_CENTRAL_AUTO_KEY_EFFECT_V1')) {
      next = next.replace(
        /\/\/ CENTRAL_AUTO_KEY_EFFECT_V1[\s\S]*?\/\/ END_CENTRAL_AUTO_KEY_EFFECT_V1/,
        tguEffectAndSaveBlock
      );
    } else if (next.includes('// CENTRAL_AUTO_KEY_EFFECT_V1')) {
      next = next.replace(
        /\/\/ CENTRAL_AUTO_KEY_EFFECT_V1[\s\S]*?(?=const handleCalculate = useCallback\()/,
        `${tguEffectAndSaveBlock}\n\n  `
      );
    } else {
      next = next.replace(
        /(const handleCalculate = useCallback\()/,
        `${tguEffectAndSaveBlock}\n\n  $1`
      );
    }

    if (!next.includes('{centralAdminEdit && (')) {
      // Добавляем плавающую панель сохранения над <main>
      next = next.replace(
        /(<main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">)/,
        `{centralAdminEdit && (
        <div className="bg-indigo-950/95 border-b border-indigo-500/50 px-4 py-2.5 text-xs text-white sticky top-[57px] z-30 shadow-lg print:hidden">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-bold text-indigo-200">
                Редактирование ТГУ: {centralAdminEdit.ownerName} ({centralAdminEdit.keyCode})
              </span>
              <label className="inline-flex items-center gap-1.5 text-indigo-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={centralAdminEdit.keepLocked}
                  onChange={(e) =>
                    setCentralAdminEdit((prev) =>
                      prev ? { ...prev, keepLocked: e.target.checked } : null
                    )
                  }
                />
                <span>Фиксировать вариант</span>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={centralAdminEdit.saving}
                onClick={() => setCentralAdminEdit(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
              >
                Закрыть панель
              </button>
              <button
                type="button"
                disabled={centralAdminEdit.saving}
                onClick={() => void handleSaveCentralTguAdminEdit()}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {centralAdminEdit.saving ? 'Сохранение...' : 'Сохранить пользователю'}
              </button>
            </div>
          </div>
        </div>
      )}

      $1`
      );
    }
  }

  // Вставляем или обновляем встроенное модальное окно пароля ЕЦУЛ (для всех 3 приложений)
  if (next.includes('{/* CENTRAL_CF_ADMIN_PROMPT_MODAL_V1 */}') && next.includes('{/* END_CENTRAL_CF_ADMIN_PROMPT_MODAL_V1 */}')) {
    next = next.replace(
      /\{\/\* CENTRAL_CF_ADMIN_PROMPT_MODAL_V1 \*\/\}[\s\S]*?\{\/\* END_CENTRAL_CF_ADMIN_PROMPT_MODAL_V1 \*\/\}/,
      cfPromptModalJsx
    );
  } else if (next.includes('<LicenseModal')) {
    next = next.replace(/(<LicenseModal\b)/, `${cfPromptModalJsx}\n\n      $1`);
  } else if (next.includes('<main')) {
    next = next.replace(/(<main\b)/, `${cfPromptModalJsx}\n\n      $1`);
  }

  return next;
}

// ============================================================================
// GitHub REST API (fetch / analyze / apply)
// ============================================================================

async function githubFetch(
  url: string,
  token?: string,
  init?: RequestInit
): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (token && token.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }
  return fetch(url, { ...init, headers });
}

export async function verifyGitHubToken(token: string): Promise<{
  login: string;
  name: string | null;
  scopes: string[];
}> {
  const trimmed = token.trim();
  if (!trimmed) {
    throw new Error('Введите GitHub Personal Access Token.');
  }
  const res = await githubFetch('https://api.github.com/user', trimmed);
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      res.status === 401
        ? 'Неверный или просроченный токен GitHub (401).'
        : `Ошибка проверки токена GitHub (${res.status}): ${errText.slice(0, 140)}`
    );
  }
  const data = (await res.json()) as { login: string; name?: string | null };
  const rawScopes = res.headers.get('X-OAuth-Scopes') || '';
  const scopes = rawScopes
    .split(',')
    .map((s: string) => s.trim())
    .filter(Boolean);
  return {
    login: data.login,
    name: data.name ?? null,
    scopes,
  };
}

async function fetchRawGitHubFile(
  repo: string,
  path: string,
  branch: string
): Promise<{ exists: boolean; content: string }> {
  const encodedPath = path.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(
    `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(branch)}/${encodedPath}`
  );
  if (res.status === 404) {
    return { exists: false, content: '' };
  }
  if (!res.ok) {
    throw new Error(`Не удалось прочитать ${repo}/${path} (HTTP ${res.status})`);
  }
  return { exists: true, content: await res.text() };
}

async function fetchRepoFileWithSha(
  repo: string,
  path: string,
  branch: string,
  token?: string
): Promise<{ exists: boolean; sha?: string; content: string }> {
  const trimmedToken = token?.trim();
  if (!trimmedToken) {
    try {
      return await fetchRawGitHubFile(repo, path, branch);
    } catch {
      // fallback
    }
  }

  const res = await githubFetch(
    `https://api.github.com/repos/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(branch)}`,
    trimmedToken
  );
  if (res.status === 404) {
    return { exists: false, content: '' };
  }
  if (res.status === 403 || res.status === 429) {
    return fetchRawGitHubFile(repo, path, branch);
  }
  if (!res.ok) {
    throw new Error(`Не удалось прочитать ${repo}/${path} (HTTP ${res.status})`);
  }
  const data = (await res.json()) as { sha?: string; content?: string };
  return {
    exists: true,
    sha: data.sha,
    content: data.content ? decodeBase64ToUtf8(data.content) : '',
  };
}

function buildCentralHubConfigJsonContent(
  workerUrl: string,
  hybridLegacySupport: boolean
): string {
  return `${JSON.stringify(
    {
      provider: 'cloudflare-d1',
      workerUrl: workerUrl.trim().replace(/\/+$/, ''),
      hybridLegacySupport,
    },
    null,
    2
  )}\n`;
}

export async function analyzeGitHubRepository(
  target: RepoTargetSpec,
  hubConfigOrOptions: FirebaseAppletConfig | HubSyncOptions | null,
  token?: string
): Promise<RepoAnalysisResult> {
  const isOptionsObj =
    Boolean(hubConfigOrOptions) &&
    typeof hubConfigOrOptions === 'object' &&
    ('workerUrl' in (hubConfigOrOptions as object) ||
      'hybridLegacySupport' in (hubConfigOrOptions as object) ||
      'firebaseConfig' in (hubConfigOrOptions as object));

  const syncOpts: HubSyncOptions = isOptionsObj
    ? (hubConfigOrOptions as HubSyncOptions)
    : {
        firebaseConfig: (hubConfigOrOptions as FirebaseAppletConfig | null) ?? null,
        hybridLegacySupport: true,
      };

  const hubConfig = syncOpts.firebaseConfig ?? null;
  const workerUrl = (syncOpts.workerUrl || '').trim().replace(/\/+$/, '');
  const hybridLegacySupport = syncOpts.hybridLegacySupport !== false;
  const includeCleanup = syncOpts.includeCleanup !== false;

  try {
    let defaultBranch = 'main';
    const fileShaMap = new Map<string, string>();
    const allFiles: string[] = [];
    let treeAvailable = false;

    const repoRes = await githubFetch(`https://api.github.com/repos/${target.repo}`, token);
    if (repoRes.ok) {
      const repoMeta = (await repoRes.json()) as { default_branch?: string };
      defaultBranch = repoMeta.default_branch || 'main';

      const treeRes = await githubFetch(
        `https://api.github.com/repos/${target.repo}/git/trees/${encodeURIComponent(defaultBranch)}?recursive=1`,
        token
      );
      if (treeRes.ok) {
        const treeData = (await treeRes.json()) as {
          tree?: Array<{ path: string; type: string; sha: string }>;
        };
        for (const entry of treeData.tree || []) {
          if (entry.type === 'blob') {
            allFiles.push(entry.path);
            fileShaMap.set(entry.path, entry.sha);
          }
        }
        treeAvailable = true;
      }
    } else if (repoRes.status !== 403 && repoRes.status !== 429) {
      throw new Error(`Репозиторий ${target.repo} недоступен (HTTP ${repoRes.status}).`);
    }

    const actions: RepoPlannedAction[] = [];

    const denoCheck = treeAvailable
      ? { exists: fileShaMap.has('.github/workflows/deno.yml'), sha: fileShaMap.get('.github/workflows/deno.yml') }
      : await fetchRepoFileWithSha(target.repo, '.github/workflows/deno.yml', defaultBranch, token);
    if (denoCheck.exists) {
      actions.push({
        id: `${target.repo}:delete:deno`,
        repo: target.repo,
        path: '.github/workflows/deno.yml',
        kind: 'delete',
        reason: 'Устаревший Deno workflow мешает деплою Vite-приложения на GitHub Pages',
        selected: true,
        sha: denoCheck.sha,
      });
    }

    if (includeCleanup && treeAvailable) {
      const obsoletePatterns: Array<{ test: (p: string) => boolean; reason: string; autoSelect: boolean }> = [
        {
          test: (p) => p === 'server.js' || p === '.DS_Store' || p === 'Thumbs.db',
          reason: 'Лишний служебный/временный файл, неиспользуемый при статической сборке Vite',
          autoSelect: true,
        },
        {
          test: (p) => /\.(?:bak|orig|tmp)$/i.test(p) || p.endsWith('~'),
          reason: 'Резервная копия или временный файл, оставшийся после правок',
          autoSelect: true,
        },
        {
          test: (p) => p.startsWith('dist/'),
          reason: 'Собранная папка dist/ не должна храниться в репозитории (генерируется в GitHub Actions)',
          autoSelect: true,
        },
      ];
      for (const filePath of allFiles) {
        if (actions.some((a) => a.path === filePath && a.kind === 'delete')) continue;
        const matchedRule = obsoletePatterns.find((rule) => rule.test(filePath));
        if (matchedRule) {
          actions.push({
            id: `${target.repo}:cleanup:${filePath}`,
            repo: target.repo,
            path: filePath,
            kind: 'delete',
            reason: matchedRule.reason,
            selected: matchedRule.autoSelect,
            sha: fileShaMap.get(filePath),
            dangerous: !matchedRule.autoSelect,
          });
        }
      }
    }

    // Общий конфиг подключения к Cloudflare Workers + D1 для центра и всех клиентских приложений
    const centralCfgFile = await fetchRepoFileWithSha(
      target.repo,
      'central-hub-config.json',
      defaultBranch,
      token
    );
    if (workerUrl || centralCfgFile.exists) {
      const desiredCentralCfg = buildCentralHubConfigJsonContent(workerUrl, hybridLegacySupport);
      if (!centralCfgFile.exists || centralCfgFile.content.trim() !== desiredCentralCfg.trim()) {
        actions.push({
          id: `${target.repo}:cf-hub-cfg`,
          repo: target.repo,
          path: 'central-hub-config.json',
          kind: centralCfgFile.exists ? 'update' : 'create',
          reason: workerUrl
            ? `Подключает репозиторий к онлайн-базе Cloudflare Workers + D1 (${hybridLegacySupport ? 'новые и старые ключи' : 'только новые ключи'})`
            : 'Синхронизирует режим совместимости центра лицензий (central-hub-config.json)',
          selected: true,
          sha: centralCfgFile.sha,
          content: desiredCentralCfg,
        });
      }
    }

    if (target.role === 'hub') {
      const wfPath = '.github/workflows/static.yml';
      const existingWf = await fetchRepoFileWithSha(target.repo, wfPath, defaultBranch, token);
      const desiredWf = buildGitHubPagesStaticWorkflow();
      if (!existingWf.exists || existingWf.content.trim() !== desiredWf.trim()) {
        actions.push({
          id: `${target.repo}:wf:static`,
          repo: target.repo,
          path: wfPath,
          kind: existingWf.exists ? 'update' : 'create',
          reason: 'Собирает Vite (npm run build) и публикует ./dist вместо сырых исходников',
          selected: true,
          sha: existingWf.sha,
          content: desiredWf,
        });
      }

      const viteFile = await fetchRepoFileWithSha(target.repo, 'vite.config.ts', defaultBranch, token);
      const patchedVite = patchViteConfigContent(viteFile.exists ? viteFile.content : null);
      if (!viteFile.exists || patchedVite !== viteFile.content) {
        actions.push({
          id: `${target.repo}:vite`,
          repo: target.repo,
          path: 'vite.config.ts',
          kind: viteFile.exists ? 'update' : 'create',
          reason: "Добавляет base: './' для поддержки GitHub Pages",
          selected: true,
          sha: viteFile.sha,
          content: patchedVite,
        });
      }

      if (hubConfig) {
        const cfgFile = await fetchRepoFileWithSha(
          target.repo,
          'firebase-applet-config.json',
          defaultBranch,
          token
        );
        const desiredCfg = `${JSON.stringify(hubConfig, null, 2)}\n`;
        if (!cfgFile.exists || cfgFile.content.trim() !== desiredCfg.trim()) {
          actions.push({
            id: `${target.repo}:fb-cfg`,
            repo: target.repo,
            path: 'firebase-applet-config.json',
            kind: cfgFile.exists ? 'update' : 'create',
            reason: `Синхронизирует резервную конфигурацию Firebase с проектом ${hubConfig.projectId}`,
            selected: true,
            sha: cfgFile.sha,
            content: desiredCfg,
          });
        }
      }
    } else {
      const appId = target.appId || 'thermophysics';

      // 1. Синхронизация firebase-applet-config.json (если задан резервный Firebase)
      if (hubConfig) {
        const cfgFile = await fetchRepoFileWithSha(
          target.repo,
          'firebase-applet-config.json',
          defaultBranch,
          token
        );
        const desiredCfg = `${JSON.stringify(hubConfig, null, 2)}\n`;
        if (!cfgFile.exists || cfgFile.content.trim() !== desiredCfg.trim()) {
          actions.push({
            id: `${target.repo}:fb-cfg`,
            repo: target.repo,
            path: 'firebase-applet-config.json',
            kind: cfgFile.exists ? 'update' : 'create',
            reason: `Синхронизирует конфигурацию резервной базы (${hubConfig.projectId})`,
            selected: true,
            sha: cfgFile.sha,
            content: desiredCfg,
          });
        }
      }

      // 2. Выравнивание admin email-ов в src/firebase.ts
      if (!treeAvailable || fileShaMap.has('src/firebase.ts')) {
        const fbFile = await fetchRepoFileWithSha(target.repo, 'src/firebase.ts', defaultBranch, token);
        if (fbFile.exists) {
          const patchedFb = patchClientFirebaseTs(fbFile.content);
          if (patchedFb !== fbFile.content) {
            actions.push({
              id: `${target.repo}:fb-ts`,
              repo: target.repo,
              path: 'src/firebase.ts',
              kind: 'update',
              reason: 'Синхронизирует список администраторов Google Auth с правилами Центра',
              selected: true,
              sha: fbFile.sha,
              content: patchedFb,
            });
          }
        }
      }

      // 3. Проверка через Cloudflare Workers + D1, старые/новые ключи и авто-лечение src/logic/firebaseLicense.ts
      if (!treeAvailable || fileShaMap.has('src/logic/firebaseLicense.ts')) {
        const fl = await fetchRepoFileWithSha(
          target.repo,
          'src/logic/firebaseLicense.ts',
          defaultBranch,
          token
        );
        if (fl.exists) {
          const patchedFl = patchFirebaseLicenseTsStrictCentral(fl.content, appId, {
            workerUrl,
            hybridLegacySupport,
          });
          if (patchedFl !== fl.content) {
            actions.push({
              id: `${target.repo}:fb-license`,
              repo: target.repo,
              path: 'src/logic/firebaseLicense.ts',
              kind: 'update',
              reason: `Подключает Cloudflare Workers + D1 (${hybridLegacySupport ? 'поддержка новых и старых ключей' : 'только новые ключи из D1'}) для «${appId}»`,
              selected: true,
              sha: fl.sha,
              content: patchedFl,
            });
          }
        }
      }

      // 4. Восстановление/очистка встроенных старых ключей и авто-лечение src/logic/license.ts
      if (!treeAvailable || fileShaMap.has('src/logic/license.ts')) {
        const loc = await fetchRepoFileWithSha(
          target.repo,
          'src/logic/license.ts',
          defaultBranch,
          token
        );
        if (loc.exists) {
          const patchedLoc = patchLocalLicenseTsStrictCentral(loc.content, appId, {
            hybridLegacySupport,
          });
          if (patchedLoc !== loc.content) {
            actions.push({
              id: `${target.repo}:local-license`,
              repo: target.repo,
              path: 'src/logic/license.ts',
              kind: 'update',
              reason: hybridLegacySupport
                ? 'Сохраняет/восстанавливает старые встроенные ключи (BUILT_IN_KEYS) как резерв и чинит синтаксис'
                : 'Удаляет BUILT_IN_KEYS (строгий режим только через облако) и чинит синтаксис',
              selected: true,
              sha: loc.sha,
              content: patchedLoc,
            });
          }
        }
      }

      // 5. Заявки на изменение (TGU: Cloudflare D1 + status='pending', Ecology: ChangeRequestModal + UI)
      if (appId === 'tgu' && (!treeAvailable || fileShaMap.has('src/licensing/changeRequests.ts'))) {
        const cr = await fetchRepoFileWithSha(
          target.repo,
          'src/licensing/changeRequests.ts',
          defaultBranch,
          token
        );
        if (cr.exists) {
          const patchedCr = patchTguChangeRequestsTs(cr.content, { workerUrl });
          if (patchedCr !== cr.content) {
            actions.push({
              id: `${target.repo}:tgu-cr`,
              repo: target.repo,
              path: 'src/licensing/changeRequests.ts',
              kind: 'update',
              reason: 'Подключает отправку заявок ТГУ в Cloudflare D1 (+ совместимость статусов)',
              selected: true,
              sha: cr.sha,
              content: patchedCr,
            });
          }
        }
      }

      if (appId === 'ecology') {
        const crLogic = await fetchRepoFileWithSha(
          target.repo,
          'src/logic/changeRequests.ts',
          defaultBranch,
          token
        );
        const desiredCrLogic = buildEcologyChangeRequestsLogicTs({ workerUrl });
        if (!crLogic.exists || crLogic.content.trim() !== desiredCrLogic.trim()) {
          actions.push({
            id: `${target.repo}:eco-cr-logic`,
            repo: target.repo,
            path: 'src/logic/changeRequests.ts',
            kind: crLogic.exists ? 'update' : 'create',
            reason:
              'Обновляет сервис заявок на изменение (Cloudflare Workers + D1, авто-одобрение, Telegram/Email)',
            selected: true,
            sha: crLogic.sha,
            content: desiredCrLogic,
          });
        }

        const crm = await fetchRepoFileWithSha(
          target.repo,
          'src/components/ChangeRequestModal.tsx',
          defaultBranch,
          token
        );
        const desiredCrm = buildEcologyChangeRequestModalTsx();
        if (!crm.exists || crm.content.trim() !== desiredCrm.trim()) {
          actions.push({
            id: `${target.repo}:eco-crm`,
            repo: target.repo,
            path: 'src/components/ChangeRequestModal.tsx',
            kind: crm.exists ? 'update' : 'create',
            reason:
              'Обновляет окно «Запрос на изменение» для Экологии (история «Мои заявки», ЭКО-1/ЭКО-2, Telegram/Email)',
            selected: true,
            sha: crm.sha,
            content: desiredCrm,
          });
        }

        if (!treeAvailable || fileShaMap.has('src/components/Header.tsx')) {
          const hdr = await fetchRepoFileWithSha(target.repo, 'src/components/Header.tsx', defaultBranch, token);
          if (hdr.exists) {
            const patchedHdr = patchEcologyHeaderTsxForChangeRequests(hdr.content);
            if (patchedHdr !== hdr.content) {
              actions.push({
                id: `${target.repo}:eco-hdr`,
                repo: target.repo,
                path: 'src/components/Header.tsx',
                kind: 'update',
                reason: 'Добавляет кнопку «Запрос на изменение» в меню Экологии',
                selected: true,
                sha: hdr.sha,
                content: patchedHdr,
              });
            }
          }
        }

        if (!treeAvailable || fileShaMap.has('src/components/LicenseModal.tsx')) {
          const lm = await fetchRepoFileWithSha(target.repo, 'src/components/LicenseModal.tsx', defaultBranch, token);
          if (lm.exists) {
            const patchedLm = patchEcologyLicenseModalTsxForChangeRequests(lm.content);
            if (patchedLm !== lm.content) {
              actions.push({
                id: `${target.repo}:eco-lm`,
                repo: target.repo,
                path: 'src/components/LicenseModal.tsx',
                kind: 'update',
                reason: 'Добавляет кнопку запроса изменений в окно лицензий Экологии',
                selected: true,
                sha: lm.sha,
                content: patchedLm,
              });
            }
          }
        }

        if (!treeAvailable || fileShaMap.has('src/components/TaskCipherInput.tsx')) {
          const taskFile = await fetchRepoFileWithSha(
            target.repo,
            'src/components/TaskCipherInput.tsx',
            defaultBranch,
            token
          );
          if (taskFile.exists) {
            const patchedTask = patchEcologyTaskCipherInputTsx(taskFile.content);
            if (patchedTask !== taskFile.content) {
              actions.push({
                id: `${target.repo}:eco-task`,
                repo: target.repo,
                path: 'src/components/TaskCipherInput.tsx',
                kind: 'update',
                reason: 'Добавляет кнопку «Запросить изменение» на баннер расчёта ЭКО-1',
                selected: true,
                sha: taskFile.sha,
                content: patchedTask,
              });
            }
          }
        }

        if (!treeAvailable || fileShaMap.has('src/components/EconomicsCalculator.tsx')) {
          const econFile = await fetchRepoFileWithSha(
            target.repo,
            'src/components/EconomicsCalculator.tsx',
            defaultBranch,
            token
          );
          if (econFile.exists) {
            const patchedEcon = patchEcologyEconomicsCalculatorTsx(econFile.content);
            if (patchedEcon !== econFile.content) {
              actions.push({
                id: `${target.repo}:eco-econ`,
                repo: target.repo,
                path: 'src/components/EconomicsCalculator.tsx',
                kind: 'update',
                reason: 'Добавляет кнопку «Запросить изменение» на экран экономики ЭКО-2',
                selected: true,
                sha: econFile.sha,
                content: patchedEcon,
              });
            }
          }
        }
      }

      // 5.1. ТГУ: снятие лимита на 3 мастер-лицензии в src/licensing/appConfig.ts
      if (appId === 'tgu') {
        for (const cfgPath of ['src/licensing/appConfig.ts', 'src/logic/appConfig.ts']) {
          if (!treeAvailable || fileShaMap.has(cfgPath)) {
            const cfg = await fetchRepoFileWithSha(target.repo, cfgPath, defaultBranch, token);
            if (cfg.exists) {
              const patchedCfg = patchTguAppConfigTs(cfg.content);
              if (patchedCfg !== cfg.content) {
                actions.push({
                  id: `${target.repo}:tgu-app-cfg`,
                  repo: target.repo,
                  path: cfgPath,
                  kind: 'update',
                  reason: 'Снимает ограничение на количество мастер-лицензий ТГУ (безлимит)',
                  selected: true,
                  sha: cfg.sha,
                  content: patchedCfg,
                });
              }
            }
          }
        }
      }

      // 5.2. Авто-синхронизация контактов автора из ЕЦУЛ (creatorSettings.ts)
      for (const csPath of ['src/logic/creatorSettings.ts', 'src/licensing/creatorSettings.ts']) {
        if (!treeAvailable || fileShaMap.has(csPath)) {
          const csFile = await fetchRepoFileWithSha(target.repo, csPath, defaultBranch, token);
          if (csFile.exists) {
            const patchedCs = patchClientCreatorSettingsTs(csFile.content);
            if (patchedCs !== csFile.content) {
              actions.push({
                id: `${target.repo}:creator-settings`,
                repo: target.repo,
                path: csPath,
                kind: 'update',
                reason: 'Включает авто-синхронизацию контактов автора из Единого Центра (Cloudflare D1)',
                selected: true,
                sha: csFile.sha,
                content: patchedCs,
              });
            }
          }
        }
      }

      // 5.3. Вкладка администрирования внутри приложения (AdminLicensesTab.tsx): ЕЦУЛ + безлимит мастер-ключей
      for (const adminTabPath of ['src/components/AdminLicensesTab.tsx', 'src/licensing/AdminLicensesTab.tsx']) {
        if (!treeAvailable || fileShaMap.has(adminTabPath)) {
          const tabFile = await fetchRepoFileWithSha(target.repo, adminTabPath, defaultBranch, token);
          if (tabFile.exists) {
            const patchedTab = patchClientAdminLicensesTabTsx(tabFile.content, appId);
            if (patchedTab !== tabFile.content) {
              actions.push({
                id: `${target.repo}:admin-tab`,
                repo: target.repo,
                path: adminTabPath,
                kind: 'update',
                reason: 'Подключает админ-панель приложения к ЕЦУЛ (Cloudflare D1) и снимает лимит мастер-ключей',
                selected: true,
                sha: tabFile.sha,
                content: patchedTab,
              });
            }
          }
        }
      }

      // 5.4. Выпадающие списки + «Предложить своё изменение...» в ChangeRequestModal.tsx (Теплофизика и ТГУ)
      if (appId === 'thermophysics' && (!treeAvailable || fileShaMap.has('src/components/ChangeRequestModal.tsx'))) {
        const crmFile = await fetchRepoFileWithSha(
          target.repo,
          'src/components/ChangeRequestModal.tsx',
          defaultBranch,
          token
        );
        if (crmFile.exists) {
          const patchedCrm = patchTeplofizChangeRequestModalTsx(crmFile.content);
          if (patchedCrm !== crmFile.content) {
            actions.push({
              id: `${target.repo}:teplo-crm`,
              repo: target.repo,
              path: 'src/components/ChangeRequestModal.tsx',
              kind: 'update',
              reason: 'Добавляет выбор вариантов из списка и пункт «Предложить своё изменение...»',
              selected: true,
              sha: crmFile.sha,
              content: patchedCrm,
            });
          }
        }
      }

      if (appId === 'tgu' && (!treeAvailable || fileShaMap.has('src/components/ChangeRequestModal.tsx'))) {
        const crmFile = await fetchRepoFileWithSha(
          target.repo,
          'src/components/ChangeRequestModal.tsx',
          defaultBranch,
          token
        );
        if (crmFile.exists) {
          const patchedCrm = patchTguChangeRequestModalTsx(crmFile.content);
          if (patchedCrm !== crmFile.content) {
            actions.push({
              id: `${target.repo}:tgu-crm`,
              repo: target.repo,
              path: 'src/components/ChangeRequestModal.tsx',
              kind: 'update',
              reason: 'Добавляет выпадающие списки вариантов и пункт «Предложить своё изменение...» для ТГУ',
              selected: true,
              sha: crmFile.sha,
              content: patchedCrm,
            });
          }
        }
      }

      // 6. Прямой переход ?autoKey=...&adminMode=true (+ ChangeRequestModal в Экологии) в src/App.tsx
      if (!treeAvailable || fileShaMap.has('src/App.tsx')) {
        const appFile = await fetchRepoFileWithSha(target.repo, 'src/App.tsx', defaultBranch, token);
        if (appFile.exists) {
          const patchedApp = patchClientAppTsxAutoKey(appFile.content, appId);
          if (patchedApp !== appFile.content) {
            actions.push({
              id: `${target.repo}:app-autokey`,
              repo: target.repo,
              path: 'src/App.tsx',
              kind: 'update',
              reason:
                appId === 'ecology'
                  ? 'Подключает «Запрос на изменение», авто-синхронизацию контактов и вход ЕЦУЛ по ?autoKey=...&adminMode=true'
                  : 'Подключает авто-синхронизацию контактов и сохранение расчёта через ЕЦУЛ по ?autoKey=...&adminMode=true',
              selected: true,
              sha: appFile.sha,
              content: patchedApp,
            });
          }
        }
      }
    }

    return {
      target,
      defaultBranch,
      allFiles,
      actions,
    };
  } catch (err) {
    return {
      target,
      defaultBranch: 'main',
      allFiles: [],
      actions: [],
      error: err instanceof Error ? err.message : 'Ошибка анализа репозитория.',
    };
  }
}

export async function applyGitHubRepositoryActions(
  branchMap: Record<string, string>,
  actions: RepoPlannedAction[],
  token: string,
  commitMessage = 'chore: sync central licensing, change requests & deep links'
): Promise<RepoActionExecutionResult[]> {
  const results: RepoActionExecutionResult[] = [];
  const trimmedToken = token.trim();
  if (!trimmedToken) {
    throw new Error('Для записи или удаления файлов в репозиториях требуется GitHub Token.');
  }

  for (const action of actions) {
    if (!action.selected) continue;
    const branch = branchMap[action.repo] || 'main';
    const encodedPath = action.path.split('/').map(encodeURIComponent).join('/');
    const apiUrl = `https://api.github.com/repos/${action.repo}/contents/${encodedPath}`;

    try {
      let currentSha = action.sha;
      if (!currentSha || action.kind !== 'create') {
        const probe = await fetchRepoFileWithSha(action.repo, action.path, branch, trimmedToken);
        if (action.kind === 'delete' && !probe.exists) {
          results.push({
            actionId: action.id,
            repo: action.repo,
            path: action.path,
            kind: action.kind,
            ok: true,
            message: 'Файл уже отсутствует в репозитории.',
          });
          continue;
        }
        currentSha = probe.sha ?? currentSha;
      }

      if (action.kind === 'delete') {
        const delRes = await githubFetch(apiUrl, trimmedToken, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: `${commitMessage} (remove ${action.path})`,
            sha: currentSha,
            branch,
          }),
        });
        if (!delRes.ok) {
          const errBody = await delRes.text().catch(() => '');
          throw new Error(`HTTP ${delRes.status}: ${errBody.slice(0, 160)}`);
        }
        const delJson = (await delRes.json()) as { commit?: { html_url?: string } };
        results.push({
          actionId: action.id,
          repo: action.repo,
          path: action.path,
          kind: 'delete',
          ok: true,
          message: 'Файл удалён из репозитория.',
          commitUrl: delJson.commit?.html_url,
        });
      } else {
        const putRes = await githubFetch(apiUrl, trimmedToken, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: `${commitMessage} (${action.path})`,
            content: encodeUtf8ToBase64(action.content || ''),
            ...(currentSha ? { sha: currentSha } : {}),
            branch,
          }),
        });
        if (!putRes.ok) {
          const errBody = await putRes.text().catch(() => '');
          throw new Error(`HTTP ${putRes.status}: ${errBody.slice(0, 160)}`);
        }
        const putJson = (await putRes.json()) as { commit?: { html_url?: string } };
        results.push({
          actionId: action.id,
          repo: action.repo,
          path: action.path,
          kind: action.kind,
          ok: true,
          message: action.kind === 'create' ? 'Файл создан.' : 'Файл обновлён.',
          commitUrl: putJson.commit?.html_url,
        });
      }
    } catch (err) {
      results.push({
        actionId: action.id,
        repo: action.repo,
        path: action.path,
        kind: action.kind,
        ok: false,
        message: err instanceof Error ? err.message : 'Ошибка операции GitHub API',
      });
    }
  }

  return results;
}
