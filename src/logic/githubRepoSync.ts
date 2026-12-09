/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Автоматический анализатор и патчер GitHub-репозиториев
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

function getAppCalcMappingSnippet(appId: string): { calc1: string; calc2: string; mod1: string; mod2: string } {
  if (appId === 'ecology') {
    return { calc1: 'ecology_1', calc2: 'ecology_2', mod1: 'calc_3', mod2: 'calc_4' };
  }
  if (appId === 'tgu') {
    return { calc1: 'tgu_1', calc2: 'tgu_1', mod1: 'calc_5', mod2: 'calc_5' };
  }
  return { calc1: 'thermophysics_1', calc2: 'thermophysics_2', mod1: 'calc_1', mod2: 'calc_2' };
}

export function patchLocalLicenseTsStrictCentral(original: string, appId: string): string {
  let next = original;
  const builtInMatch = next.match(/export const BUILT_IN_KEYS[^=]*=\s*\[/);
  if (builtInMatch && builtInMatch.index !== undefined) {
    const startIdx = builtInMatch.index;
    const eqIdx = next.indexOf('=', startIdx);
    const eqBracketIdx = eqIdx !== -1 ? next.indexOf('[', eqIdx) : -1;
    if (eqBracketIdx !== -1) {
      let depth = 0;
      let endIdx = -1;
      let quote: string | null = null;
      for (let i = eqBracketIdx; i < next.length; i++) {
        const ch = next[i];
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
        if (ch === '[') depth++;
        else if (ch === ']') {
          depth--;
          if (depth === 0) {
            endIdx = i;
            break;
          }
        }
      }
      if (endIdx !== -1) {
        const before = next.slice(0, eqBracketIdx);
        const after = next.slice(endIdx + 1);
        next = `${before}[] /* очищено: строгая проверка через Единый Центр (${appId}) */${after}`;
      }
    }
  }

  if (appId === 'ecology') {
    next = next.replace(
      /if\s*\(\s*localRec\.appDomain\s*===\s*'teplofizika'\s*\)\s*\{[\s\S]*?\n\s*\}/g,
      `/* Единый ключ Центра поддерживается во всех расчётах Экологии */`
    );
  }

  return next;
}

export function patchFirebaseLicenseTsStrictCentral(original: string, appId: string): string {
  const safeAppId = (appId || 'thermophysics').replace(/[^a-zA-Z0-9_-]/g, '');
  const mapping = getAppCalcMappingSnippet(safeAppId);
  let next = original;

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

  next = next.replace(
    /if\s*\(\s*data\.appDomain\s*===\s*'teplofizika'\s*\)\s*\{[\s\S]*?\n\s*\}/g,
    `/* Единый ключ Центра поддерживается напрямую через enabledCalculations/masterApps */`
  );

  if (!next.includes('masterApps?: string[]')) {
    next = next.replace(
      /isMaster\?:\s*boolean;/,
      `isMaster?: boolean;\n  masterApps?: string[];\n  enabledCalculations?: Record<string, boolean>;\n  allowedModules?: Record<string, boolean>;`
    );
  }

  next = next.replace(
    /const isKeyMaster\s*=\s*Boolean\(data\.isMaster\);\s*if\s*\(data\.active\s*===\s*false\)\s*\{([\s\S]*?)\}\s*(?:if\s*\(data\.scope\s*!==\s*scope\s*&&\s*!isKeyMaster\)\s*\{[\s\S]*?\}|[\s\S]*?SCOPES_INFO[\s\S]*?\})/,
    `const centralAccess = hasCentralGranularAccess(data as unknown as Record<string, unknown>, scope);
        const isKeyMaster = centralAccess.isMasterForApp;
        if (data.active === false) {$1}
        if (!centralAccess.allowed) {
          return {
            success: false,
            message: 'Для этого ключа не открыт доступ к выбранному расчёту в Едином Центре Лицензий.',
          };
        }`
  );

  const actStart = next.indexOf('export async function activateLicenseWithCloud');
  const syncStart = next.indexOf('export async function syncLockToCloud');
  if (actStart !== -1 && syncStart !== -1 && !next.includes('STRICT_CENTRAL_MISS_RETURN')) {
    let actBody = next.slice(actStart, syncStart);

    actBody = actBody.replace(
      /const targetScope:\s*string\s*=\s*data\.scope;/g,
      'const targetScope: string = scope;'
    );

    actBody = actBody.replace(
      /if\s*\(\s*VALID_HASHES\[scope\]\.has\(keyHash\)\s*\|\|\s*BUILT_IN_KEYS\.some\([^\n]*\)\s*\)\s*\{[\s\S]*?return activateLicenseLocal\([^)]*\);\s*\}/g,
      `if (getSavedKeySnapshot(keyHash)) {
          return activateLicenseLocal(scope, trimmed);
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

    actBody = actBody.replace(
      /\/\/\s*Запасной путь:[^\n]*\n\s*return activateLicenseLocal\([^)]*\);/,
      `// STRICT_CENTRAL_MISS_RETURN: локальные встроенные ключи отключены
  return {
    success: false,
    message: 'Ключ не найден в Едином Центре Лицензий. Проверьте правильность ключа или подключение к интернету.',
  };`
    );

    actBody = actBody.replace(
      /\/\/\s*Если облачной записи нет и ключ старого формата[\s\S]*?return activateLicenseLocal\([^)]*\);/,
      `// STRICT_CENTRAL_MISS_RETURN: строгая проверка только через Единый Центр
  return {
    success: false,
    message: 'Ключ не найден в Едином Центре Лицензий. Проверьте правильность ключа или подключение к интернету.',
  };`
    );

    if (!actBody.includes('!snap.exists()')) {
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

  const usesSubjectClear = next.includes('clearAllLicenses(expectedSubject)');
  const clearCall = usesSubjectClear ? 'clearAllLicenses(expectedSubject);' : 'clearLicense(scope);';

  next = next.replace(
    /if\s*\(\s*!snap\.exists\(\)\s*\)\s*\{\s*\n(?:\s*\/\/[^\n]*\n)?\s*return;\s*\n\s*\}/,
    `if (!snap.exists()) {
        if (!snap.metadata?.fromCache) {
          ${clearCall}
          callbacks.onRevoked();
        }
        return;
      }`
  );

  const subStart = next.indexOf('export function subscribeToActiveLicenseCloud');
  if (subStart !== -1) {
    let subPart = next.slice(subStart);
    if (!subPart.includes('hasCentralGranularAccess') && !subPart.includes('!hasAppAccess')) {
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
      next = `${next.slice(0, subStart)}${subPart}`;
    }
  }

  return next;
}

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
              reason: `Включает строгую проверку через Единый Центр для «${appId}»`,
              selected: true,
              sha: fl.sha,
              content: patchedFl,
            });
          }
        }
      }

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
              reason: 'Удаляет встроенные ключи (BUILT_IN_KEYS) из клиентского приложения',
              selected: true,
              sha: loc.sha,
              content: patchedLoc,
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
  commitMessage = 'chore: sync central licensing & GitHub Pages deployment'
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
