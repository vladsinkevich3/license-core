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

export type RepoTargetRole = 'hub' | 'client';
export type RepoFileActionKind = 'create' | 'update' | 'delete';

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
  const importRegex = new RegExp(
    `(^|\\n)(import\\s*\\{)([^}]*)(\\}\\s*from\\s*['"]${escaped}['"];?)`
  );
  const match = source.match(importRegex);
  if (match && match.index !== undefined) {
    const leadingNewline = match[1];
    const existingBody = match[3];
    const rawTokens = existingBody
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const seenKeys = new Set<string>();
    const dedupedTokens: string[] = [];
    for (const token of rawTokens) {
      const localKey = token.replace(/^type\s+/, '').split(/\s+as\s+/)[0].trim();
      if (!localKey || seenKeys.has(localKey)) continue;
      seenKeys.add(localKey);
      dedupedTokens.push(token);
    }

    const hadDuplicates = dedupedTokens.length !== rawTokens.length;
    const missing = names.filter((n) => !seenKeys.has(n));
    if (!hadDuplicates && missing.length === 0) {
      return source;
    }

    const finalTokens = [...dedupedTokens, ...missing];
    const isMultiLine = existingBody.includes('\n');
    const replacement = isMultiLine
      ? `${leadingNewline}import {\n  ${finalTokens.join(',\n  ')},\n} from '${modulePath}';`
      : `${leadingNewline}import { ${finalTokens.join(', ')} } from '${modulePath}';`;

    return source.replace(importRegex, replacement);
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

// ============================================================================
// Патчинг src/logic/license.ts (с авто-восстановлением после прошлых regex-ошибок)
// ============================================================================

export function patchLocalLicenseTsStrictCentral(original: string, appId: string): string {
  let next = original;

  // 1. Безопасная очистка BUILT_IN_KEYS через сбалансированные скобки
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

  return next;
}

// ============================================================================
// Патчинг src/logic/firebaseLicense.ts
// ============================================================================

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
  active: boolean;
  isAdminSignedIn: boolean;
}

export async function loadCentralLicenseByKeyForAdmin(
  rawKey: string
): Promise<CentralAdminLoadedKey | null> {
  const trimmed = rawKey.trim().toUpperCase();
  if (!trimmed || !db) return null;
  const keyHash = await hashLicenseKey(trimmed);
  if (!keyHash) return null;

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
  if (
    !source.includes('export async function submitChangeRequestCloud') ||
    source.includes('CENTRAL_AUTO_APPROVE_CR_V1')
  ) {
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
  payload.requestedChanges = cleanChanges.map((c) => ({
    fieldKey: c.fieldKey,
    fieldLabel: c.fieldLabel,
    currentValue: c.currentValue || '',
    targetValue: c.requestedValue,
  }));
  payload.message = cleanComment;
  if (cleanContact) {
    payload.requesterContact = cleanContact;
    if (looksLikeTg) payload.telegram = cleanContact;
    else payload.phone = cleanContact;
  }
  if (cleanComment) payload.comment = cleanComment;`
    );
  }

  // CENTRAL_AUTO_APPROVE_CR_V1: проверка autoApproveChangeRequests на /licenses/{keyHash}
  fnBody = fnBody.replace(
    /try\s*\{\s*\n\s*await setDoc\(doc\(db,\s*CHANGE_REQUESTS_COL,\s*id\),\s*payload\);\s*\n\s*return\s*\{\s*syncedToCloud:\s*true,\s*id\s*\};/,
    `try {
    // CENTRAL_AUTO_APPROVE_CR_V1: автоматический ответ на заявку, если включён в Едином Центре
    let isAutoApproved = false;
    try {
      const licSnap = await getDoc(doc(db, LICENSES_COL, input.keyHash));
      if (licSnap.exists()) {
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
    if (isAutoApproved && cleanChanges.some((c) => c.fieldKey !== 'permissions')) {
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
    return { syncedToCloud: true, id };`
  );

  return `${source.slice(0, fnStart)}${fnBody}${source.slice(nextExport)}`;
}

export function patchFirebaseLicenseTsStrictCentral(original: string, appId: string): string {
  const safeAppId = (appId || 'thermophysics').replace(/[^a-zA-Z0-9_-]/g, '');
  const mapping = getAppCalcMappingSnippet(safeAppId);
  let next = original;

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

    // 3. Гарантируем строгую централизованную проверку без fallback на BUILT_IN_KEYS
    const actStart = next.indexOf('export async function activateLicenseWithCloud');
    const syncStart = next.indexOf('export async function syncLockToCloud');
    if (actStart !== -1 && syncStart !== -1) {
      let actBody = next.slice(actStart, syncStart);

      actBody = actBody.replace(
        /if\s*\(\s*VALID_HASHES\[scope\]\.has\(keyHash\)\s*\|\|\s*BUILT_IN_KEYS\.some\([^\n]*\)\s*\)\s*\{[\s\S]*?return activateLicenseLocal\([^)]*\);\s*\}/g,
        `if (getSavedKeySnapshot(keyHash)) {
          return activateLicenseLocal(scope, trimmed, expectedSubject);
        }`
      );

      actBody = actBody.replace(
        /const localAttempt\s*=\s*await activateLicenseLocal\(scope,\s*trimmed,\s*expectedSubject\);/g,
        `const localAttempt = getSavedKeySnapshot(keyHash)
        ? await activateLicenseLocal(scope, trimmed, expectedSubject)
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

    // 8. Исправление activateLicenseWithCloud
    const actStart = next.indexOf('export async function activateLicenseWithCloud');
    const syncStart = next.indexOf('export async function syncLockToCloud');
    if (actStart !== -1 && syncStart !== -1) {
      let actBody = next.slice(actStart, syncStart);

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
          if (data.locked && siblingSnap) {
            lockCalculation(siblingScope, siblingSnap, data.rawCipherPreview);
          }
        }
$1`
        );
      }

      actBody = actBody.replace(
        /if\s*\(\s*VALID_HASHES\[scope\]\.has\(keyHash\)\s*\|\|\s*BUILT_IN_KEYS\.some\([^\n]*\)\s*\)\s*\{[\s\S]*?return activateLicenseLocal\([^)]*\);\s*\}/g,
        `if (getSavedKeySnapshot(keyHash)) {
          return activateLicenseLocal(scope, trimmed);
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

      next = `${next.slice(0, actStart)}${actBody}${next.slice(syncStart)}`;
    }

    // 9. syncLockToCloud: проверяем isMasterForApp, а не общий data.isMaster
    next = next.replace(
      /if\s*\(\s*!existingData\.active\s*\|\|\s*existingData\.isMaster\s*\)\s*return;/g,
      `if (!existingData.active || hasCentralGranularAccess(existingData as unknown as Record<string, unknown>, scope).isMasterForApp) return;`
    );

    // 10. subscribeToActiveLicenseCloud: cache-aware удаление и проверка centralCheck.isMasterForApp
    next = next.replace(
      /if\s*\(\s*!snap\.exists\(\)\s*\)\s*\{\s*\n(?:\s*\/\/[^\n]*\n)?\s*return;\s*\n\s*\}/,
      `if (!snap.exists()) {
        if (!snap.metadata?.fromCache) {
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
      next = `${next.slice(0, subStart)}${subPart}`;
    }

    // 11. Для Теплофизики: чиним отправку заявок на изменение (appId, requesterName, requestedChanges)
    if (safeAppId === 'thermophysics') {
      next = patchTeplofizSubmitChangeRequestCloud(next);
    }
  }

  // 12. Для всех 3 приложений: добавляем loadCentralLicenseByKeyForAdmin для прямого перехода по ?autoKey=...
  if (!next.includes('CENTRAL_ADMIN_DEEPLINK_HELPER_V1')) {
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

export function patchTguChangeRequestsTs(original: string): string {
  let next = ensureNamedImports(original, 'firebase/firestore', ['getDoc']);

  // 1. В Firestore rule требуется status == 'pending' при создании документа!
  next = next.replace(
    /(const payload:\s*Record<string,\s*unknown>\s*=\s*\{[\s\S]*?status:\s*)'new'/,
    "$1'pending'"
  );

  // 1b. Авто-одобрение для ТГУ при наличии флага autoApproveChangeRequests на /licenses/{keyHash}
  if (!next.includes('CENTRAL_TGU_AUTO_APPROVE_V1')) {
    next = next.replace(
      /(try\s*\{\s*\n\s*await setDoc\(doc\(db,\s*CHANGE_REQUESTS_COL,\s*id\),\s*payload\);)/,
      `// CENTRAL_TGU_AUTO_APPROVE_V1
  let isAutoApproved = false;
  if (validKeyHash) {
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
    if (
      isAutoApproved &&
      validKeyHash &&
      (cleanRequestedChanges.length === 0 ||
        cleanRequestedChanges.some((c) => c.fieldKey !== 'permissions'))
    ) {
      try {
        await updateDoc(doc(db, 'licenses', validKeyHash), {
          locked: false,
          lockedAt: null,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // ignore unlock failure
      }
    }`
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

export function buildEcologyChangeRequestsLogicTs(): string {
  return `/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модуль заявок на изменение параметров и прав расчёта (Инженерная экология)
 * - Сохраняет локальную историю заявок в localStorage
 * - Отправляет заявки в Firebase Firestore (/change_requests) с appId='ecology'
 * - Поддерживает автоматическое одобрение заявок при включённом авто-ответе в Едином Центре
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

export const ADMIN_NOTIFICATION_EMAIL = 'vladsinkevich3@gmail.com';
const LOCAL_ECOLOGY_REQUESTS_KEY = 'ecology_change_requests_v1';
const CHANGE_REQUESTS_EVENT = 'ecology_change_requests_changed_v1';

export type EcologyChangeRequestStatus = 'pending' | 'approved' | 'rejected';

export interface EcologyChangeRequestItem {
  fieldKey: string;
  fieldLabel: string;
  currentValue: string;
  targetValue: string;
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
    .map((c) => ({
      fieldKey: (c.fieldKey || 'custom').trim().slice(0, 64),
      fieldLabel: (c.fieldLabel || 'Параметр').trim().slice(0, 120),
      currentValue: (c.currentValue || '').trim().slice(0, 240),
      targetValue: (c.targetValue || '').trim().slice(0, 240),
    }))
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

  if (db) {
    try {
      if (activeHash) {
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

      const wantsUnlock =
        cleanChanges.length === 0 || cleanChanges.some((c) => c.fieldKey !== 'permissions');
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
  };

  const handleFieldChange = (nextKey: string) => {
    setFieldKey(nextKey);
    setCurrentVal(getEcologyCurrentFieldValue(nextKey, currentCipher));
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
          ? 'Заявка одобрена автоматически! Изменение параметров доступно сразу.'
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
                    ? lastRecord.adminNote || 'Автоматический ответ активирован: можно сразу вносить изменения в расчёт.'
                    : lastRecord.source === 'cloud'
                    ? 'Отправлена администратору в Единый Центр Лицензий (Firebase).'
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
                <input
                  type="text"
                  value={targetVal}
                  onChange={(e) => setTargetVal(e.target.value)}
                  placeholder={activePreset.placeholder}
                  className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                />
              </div>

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
      ? ['activateLicenseWithCloud', 'loadCentralLicenseByKeyForAdmin', 'updateLicenseParamsCloud']
      : ['activateLicenseWithCloud', 'loadCentralLicenseByKeyForAdmin'];
  next = ensureNamedImports(next, './logic/firebaseLicense', neededLicenseFns);
  next = ensureNamedImports(next, './firebase', ['auth', 'isSignedInAdmin', 'signInAdminWithGoogle']);

  if (appId === 'thermophysics' || appId === 'ecology') {
    // Разрешаем автоматический вход Google прямо при нажатии «Сохранить пользователю», если сессия на домене ещё не открыта
    next = next.replace(
      /if \(req\.mode === 'cloud' && !isSignedInAdmin\(auth\?\.currentUser\)\) \{\s*\n\s*showToast\('Войдите в Google как администратор[^']*'\);\s*\n\s*return;\s*\n\s*\}/,
      `if (req.mode === 'cloud' && !isSignedInAdmin(auth?.currentUser)) {
      try {
        const signedUser = await signInAdminWithGoogle();
        if (!isSignedInAdmin(signedUser)) {
          showToast('Выбранный аккаунт Google не имеет прав администратора.');
          return;
        }
      } catch {
        showToast('Войдите в Google как администратор для сохранения изменений в облако Firebase.');
        return;
      }
    }`
    );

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

    if (!next.includes('CENTRAL_AUTO_KEY_EFFECT_V1')) {
      // Добавляем useEffect для ?autoKey=...&adminMode=true
      next = next.replace(
        /(const handleCalculate = useCallback\()/,
        `// CENTRAL_AUTO_KEY_EFFECT_V1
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

        if (!isAdminLink) return;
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
    if (!isSignedInAdmin(auth?.currentUser)) {
      try {
        const u = await signInAdminWithGoogle();
        if (!isSignedInAdmin(u)) {
          showToast('Выбранный аккаунт не имеет прав администратора.');
          return;
        }
      } catch {
        showToast('Войдите через Google как администратор для сохранения в Firebase.');
        return;
      }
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
      setCentralAdminEdit(null);
      showToast(\`Параметры ТГУ сохранены пользователю (\${preview})!\`);
    } catch (err) {
      setCentralAdminEdit((prev) => (prev ? { ...prev, saving: false } : null));
      showToast(err instanceof Error ? err.message : 'Ошибка сохранения в Firebase.');
    }
  };

  $1`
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

export async function analyzeGitHubRepository(
  target: RepoTargetSpec,
  hubConfig: FirebaseAppletConfig | null,
  token?: string
): Promise<RepoAnalysisResult> {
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
            reason: `Синхронизирует конфигурацию Firebase с проектом ${hubConfig.projectId}`,
            selected: true,
            sha: cfgFile.sha,
            content: desiredCfg,
          });
        }
      }
    } else {
      const appId = target.appId || 'thermophysics';

      // 1. Синхронизация firebase-applet-config.json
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
            reason: `Переключает приложение на единую базу Центра (${hubConfig.projectId})`,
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

      // 3. Строгая центральная проверка и авто-лечение src/logic/firebaseLicense.ts
      if (!treeAvailable || fileShaMap.has('src/logic/firebaseLicense.ts')) {
        const fl = await fetchRepoFileWithSha(
          target.repo,
          'src/logic/firebaseLicense.ts',
          defaultBranch,
          token
        );
        if (fl.exists) {
          const patchedFl = patchFirebaseLicenseTsStrictCentral(fl.content, appId);
          if (patchedFl !== fl.content) {
            actions.push({
              id: `${target.repo}:fb-license`,
              repo: target.repo,
              path: 'src/logic/firebaseLicense.ts',
              kind: 'update',
              reason: `Включает строгую проверку через Единый Центр, чинит сборку и заявки для «${appId}»`,
              selected: true,
              sha: fl.sha,
              content: patchedFl,
            });
          }
        }
      }

      // 4. Очистка встроенных ключей и авто-лечение src/logic/license.ts
      if (!treeAvailable || fileShaMap.has('src/logic/license.ts')) {
        const loc = await fetchRepoFileWithSha(
          target.repo,
          'src/logic/license.ts',
          defaultBranch,
          token
        );
        if (loc.exists) {
          const patchedLoc = patchLocalLicenseTsStrictCentral(loc.content, appId);
          if (patchedLoc !== loc.content) {
            actions.push({
              id: `${target.repo}:local-license`,
              repo: target.repo,
              path: 'src/logic/license.ts',
              kind: 'update',
              reason: 'Удаляет BUILT_IN_KEYS и исправляет синтаксис проверки ключей',
              selected: true,
              sha: loc.sha,
              content: patchedLoc,
            });
          }
        }
      }

      // 5. Заявки на изменение (TGU: status='pending', Ecology: ChangeRequestModal + UI)
      if (appId === 'tgu' && (!treeAvailable || fileShaMap.has('src/licensing/changeRequests.ts'))) {
        const cr = await fetchRepoFileWithSha(
          target.repo,
          'src/licensing/changeRequests.ts',
          defaultBranch,
          token
        );
        if (cr.exists) {
          const patchedCr = patchTguChangeRequestsTs(cr.content);
          if (patchedCr !== cr.content) {
            actions.push({
              id: `${target.repo}:tgu-cr`,
              repo: target.repo,
              path: 'src/licensing/changeRequests.ts',
              kind: 'update',
              reason: "Исправляет отправку заявок ТГУ (status: 'pending') для записи в базу Центра",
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
        const desiredCrLogic = buildEcologyChangeRequestsLogicTs();
        if (!crLogic.exists || crLogic.content.trim() !== desiredCrLogic.trim()) {
          actions.push({
            id: `${target.repo}:eco-cr-logic`,
            repo: target.repo,
            path: 'src/logic/changeRequests.ts',
            kind: crLogic.exists ? 'update' : 'create',
            reason:
              'Добавляет сервис заявок на изменение (история, Telegram/Email, пресеты ЭКО-1/ЭКО-2, запись в change_requests)',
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
                  ? 'Подключает «Запрос на изменение» и прямой переход по ?autoKey=...&adminMode=true'
                  : 'Подключает прямой переход к расчёту пользователя по ?autoKey=...&adminMode=true',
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
