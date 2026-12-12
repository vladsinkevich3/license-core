/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модальное окно автоматического изменения и удаления файлов в GitHub-репозиториях
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Trash2,
  FileEdit,
  FilePlus2,
  ExternalLink,
  FolderGit2,
  Play,
  ShieldCheck,
  KeyRound,
  Plus,
} from 'lucide-react';
import { GithubIcon } from './GithubIcon';
import { getCurrentFirebaseConfig } from '../firebase';
import { getConfiguredWorkerUrl } from '../logic/cloudflareApi';
import {
  RepoActionExecutionResult,
  RepoAnalysisResult,
  RepoPlannedAction,
  RepoTargetSpec,
  analyzeGitHubRepository,
  applyGitHubRepositoryActions,
  getRepoTargetsForSync,
  verifyGitHubToken,
} from '../logic/githubRepoSync';

interface GitHubRepoSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCompleted?: (summary: string) => void;
}

export const GitHubRepoSyncModal: React.FC<GitHubRepoSyncModalProps> = ({
  isOpen,
  onClose,
  onCompleted,
}) => {
  const [targets, setTargets] = useState<RepoTargetSpec[]>(() => getRepoTargetsForSync());
  const [selectedRepos, setSelectedRepos] = useState<string[]>(() =>
    getRepoTargetsForSync().map((t) => t.repo)
  );
  const [githubToken, setGithubToken] = useState('');
  const [tokenInfo, setTokenInfo] = useState<{
    login: string;
    scopes: string[];
  } | null>(null);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [isVerifyingToken, setIsVerifyingToken] = useState(false);

  const [analyses, setAnalyses] = useState<RepoAnalysisResult[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [execResults, setExecResults] = useState<RepoActionExecutionResult[]>([]);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [customDeleteByRepo, setCustomDeleteByRepo] = useState<Record<string, string>>({});
  const [workerUrlInput, setWorkerUrlInput] = useState(() => getConfiguredWorkerUrl());
  const [hybridLegacySupport, setHybridLegacySupport] = useState(true);
  const [includeCleanup, setIncludeCleanup] = useState(true);

  useEffect(() => {
    if (!isOpen) return;
    const nextTargets = getRepoTargetsForSync();
    setTargets(nextTargets);
    setSelectedRepos((prev) => (prev.length > 0 ? prev : nextTargets.map((t) => t.repo)));
    setWorkerUrlInput(getConfiguredWorkerUrl());
    setGlobalError(null);
    setExecResults([]);
  }, [isOpen]);

  const hubConfig = getCurrentFirebaseConfig();

  const allPlannedActions = useMemo(() => {
    return analyses.flatMap((a) => a.actions);
  }, [analyses]);

  const selectedActionsCount = useMemo(() => {
    return allPlannedActions.filter((a) => a.selected).length;
  }, [allPlannedActions]);

  if (!isOpen) return null;

  const handleToggleRepoTarget = (repo: string) => {
    setSelectedRepos((prev) =>
      prev.includes(repo) ? prev.filter((r) => r !== repo) : [...prev, repo]
    );
  };

  const handleVerifyToken = async () => {
    setTokenError(null);
    setTokenInfo(null);
    setIsVerifyingToken(true);
    try {
      const info = await verifyGitHubToken(githubToken);
      setTokenInfo({ login: info.login, scopes: info.scopes });
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'Не удалось проверить токен.');
    } finally {
      setIsVerifyingToken(false);
    }
  };

  const handleAnalyze = async () => {
    setGlobalError(null);
    setExecResults([]);
    const picked = targets.filter((t) => selectedRepos.includes(t.repo));
    if (picked.length === 0) {
      setGlobalError('Выберите хотя бы один репозиторий для анализа.');
      return;
    }

    setIsAnalyzing(true);
    try {
      const results = await Promise.all(
        picked.map((t) =>
          analyzeGitHubRepository(
            t,
            {
              workerUrl: workerUrlInput.trim(),
              firebaseConfig: hubConfig,
              hybridLegacySupport,
              includeCleanup,
            },
            githubToken || undefined
          )
        )
      );
      setAnalyses(results);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Ошибка анализа репозиториев.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleToggleAction = (actionId: string) => {
    setAnalyses((prev) =>
      prev.map((repoRes) => ({
        ...repoRes,
        actions: repoRes.actions.map((act) =>
          act.id === actionId ? { ...act, selected: !act.selected } : act
        ),
      }))
    );
  };

  const handleToggleAllActions = (selected: boolean) => {
    setAnalyses((prev) =>
      prev.map((repoRes) => ({
        ...repoRes,
        actions: repoRes.actions.map((act) => ({ ...act, selected })),
      }))
    );
  };

  const handleAddDeleteFile = (repo: string) => {
    const filePath = (customDeleteByRepo[repo] || '').trim().replace(/^\/+/, '');
    if (!filePath) return;

    setAnalyses((prev) =>
      prev.map((repoRes) => {
        if (repoRes.target.repo !== repo) return repoRes;
        const already = repoRes.actions.some(
          (a) => a.path === filePath && a.kind === 'delete'
        );
        if (already) return repoRes;
        const nextAction: RepoPlannedAction = {
          id: `${repo}:custom-del:${filePath}`,
          repo,
          path: filePath,
          kind: 'delete',
          reason: 'Выбрано пользователем для удаления из репозитория',
          selected: true,
          dangerous: true,
        };
        return {
          ...repoRes,
          actions: [...repoRes.actions, nextAction],
        };
      })
    );
    setCustomDeleteByRepo((prev) => ({ ...prev, [repo]: '' }));
  };

  const handleApplyChanges = async () => {
    setGlobalError(null);
    if (!githubToken.trim()) {
      setGlobalError(
        'Укажите GitHub Personal Access Token (с правами repo и workflow), чтобы записать или удалить файлы.'
      );
      return;
    }
    if (selectedActionsCount === 0) {
      setGlobalError('Отметьте хотя бы один файл для изменения или удаления.');
      return;
    }

    setIsApplying(true);
    try {
      const branchMap: Record<string, string> = {};
      for (const a of analyses) {
        branchMap[a.target.repo] = a.defaultBranch;
      }
      const selected = allPlannedActions.filter((a) => a.selected);
      const results = await applyGitHubRepositoryActions(branchMap, selected, githubToken);
      setExecResults(results);

      const okCount = results.filter((r) => r.ok).length;
      const failCount = results.length - okCount;
      onCompleted?.(
        failCount === 0
          ? `Успешно обновлено/удалено файлов в GitHub: ${okCount}.`
          : `Выполнено: ${okCount}, ошибок: ${failCount}. Проверьте детали в окне.`
      );
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Ошибка применения изменений в GitHub.');
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90"
      role="dialog"
      aria-modal="true"
      aria-labelledby="github-repo-sync-title"
      data-testid="github-repo-sync-modal"
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-3xl w-full p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto text-xs">
        {/* Заголовок */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-start gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 shrink-0">
              <FolderGit2 className="w-5 h-5" />
            </div>
            <div>
              <h3 id="github-repo-sync-title" className="text-sm font-bold text-white">
                Обновление и синхронизация репозиториев GitHub
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Записывает <code className="text-sky-300">central-hub-config.json</code>,{' '}
                подключает все 3 приложения к <strong className="text-slate-200">Cloudflare Workers + D1</strong>, настраивает реакцию на новые и старые ключи, заявки на изменения и переходы <code className="text-emerald-300">?autoKey</code>.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно изменения репозиториев"
            className="text-slate-400 hover:text-white cursor-pointer p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Шаг 1: Выбор целевых репозиториев */}
        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-white flex items-center gap-1.5">
              <GithubIcon className="w-3.5 h-3.5 text-sky-400" />
              <span>1. Выберите репозитории для анализа и синхронизации:</span>
            </span>
            <button
              type="button"
              onClick={handleAnalyze}
              disabled={isAnalyzing || selectedRepos.length === 0}
              data-testid="analyze-repos-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin' : ''}`} />
              <span>{isAnalyzing ? 'Анализируем...' : 'Проанализировать репозитории'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {targets.map((t) => {
              const checked = selectedRepos.includes(t.repo);
              return (
                <label
                  key={t.repo}
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                    checked
                      ? 'bg-sky-950/30 border-sky-500/40 text-white'
                      : 'bg-slate-900/60 border-slate-800 text-slate-400'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => handleToggleRepoTarget(t.repo)}
                    className="mt-0.5 rounded border-slate-700 bg-slate-950 text-sky-500"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-[11px] truncate">{t.title}</div>
                    <div className="text-[10px] font-mono text-sky-300 truncate">{t.repo}</div>
                  </div>
                  <span
                    className={`text-[9px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                      t.role === 'hub'
                        ? 'bg-indigo-500/20 text-indigo-300'
                        : 'bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    {t.role === 'hub' ? 'Центр' : 'Приложение'}
                  </span>
                </label>
              );
            })}
          </div>
          <div className="mt-2 pt-2.5 border-t border-slate-800/80 space-y-2.5">
            <div className="space-y-1">
              <label
                htmlFor="github-sync-worker-url"
                className="text-[11px] font-semibold text-slate-300 block"
              >
                URL вашего Cloudflare Worker (будет записан в <code className="text-sky-300">central-hub-config.json</code>):
              </label>
              <input
                id="github-sync-worker-url"
                type="url"
                value={workerUrlInput}
                onChange={(e) => setWorkerUrlInput(e.target.value)}
                placeholder="https://license-hub.your-subdomain.workers.dev"
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white font-mono text-[11px] placeholder-slate-500 focus:outline-none focus:border-sky-500"
              />
              {!workerUrlInput.trim() && (
                <p className="text-[10px] text-amber-300">
                  Укажите адрес Cloudflare Worker перед синхронизацией, чтобы приложения сразу начали проверять лицензии онлайн.
                </p>
              )}
            </div>

            <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-900/70 border border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={hybridLegacySupport}
                onChange={(e) => setHybridLegacySupport(e.target.checked)}
                className="mt-0.5 rounded border-slate-700 bg-slate-950 text-emerald-500"
              />
              <div className="text-[11px] leading-snug">
                <div className="font-semibold text-emerald-300">
                  Поддерживать старые встроенные ключи (CIPHER / BASEMENT / BNTU / TGU / ECO) + новые (UNI-...)
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  Приложения сначала проверяют любой ключ в Cloudflare D1 (можно управлять и отключать даже старые ключи), а если старого ключа ещё нет в базе D1 — принимают встроенный ключ как резервный.
                </div>
              </div>
            </label>
            <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-900/70 border border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={includeCleanup}
                onChange={(e) => setIncludeCleanup(e.target.checked)}
                className="mt-0.5 rounded border-slate-700 bg-slate-950 text-rose-500"
              />
              <div className="text-[11px] leading-snug">
                <div className="font-semibold text-rose-300">
                  Разрешить автоматическое удаление ненужных и устаревших файлов
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  При анализе автоматически помечаются к удалению мешающие сборке или временные файлы (например,{' '}
                  <code className="text-slate-300">.github/workflows/deno.yml</code>, <code className="text-slate-300">server.js</code>,{' '}
                  <code className="text-slate-300">*.bak</code>, <code className="text-slate-300">dist/</code>), а также можно выбрать любые лишние файлы вручную ниже.
                </div>
              </div>
            </label>
          </div>
        </div>

        {/* Шаг 2: Результаты анализа и чекбоксы изменяемых/удаляемых файлов */}
        {analyses.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-white">
                2. План изменения и удаления файлов ({selectedActionsCount} выбрано):
              </span>
              <div className="flex items-center gap-2">
                {allPlannedActions.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleToggleAllActions(true)}
                      className="text-[10px] text-sky-400 hover:underline cursor-pointer"
                    >
                      Выбрать все
                    </button>
                    <span className="text-slate-600">•</span>
                    <button
                      type="button"
                      onClick={() => handleToggleAllActions(false)}
                      className="text-[10px] text-slate-400 hover:underline cursor-pointer"
                    >
                      Снять все
                    </button>
                  </>
                )}
                <span className="text-slate-400 font-mono text-[10px] ml-2">
                  Worker: <code className="text-emerald-300">{workerUrlInput.trim() || 'не задан'}</code>
                </span>
              </div>
            </div>

            {analyses.map((res) => (
              <div
                key={res.target.repo}
                className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
                  <div>
                    <span className="font-bold text-white">{res.target.repo}</span>
                    <span className="ml-2 text-[10px] font-mono text-slate-400">
                      ветка: {res.defaultBranch}
                    </span>
                  </div>
                  <a
                    href={`https://github.com/${res.target.repo}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[10px] text-sky-400 hover:underline"
                  >
                    <span>Открыть на GitHub</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                </div>

                {res.error ? (
                  <div className="text-[11px] text-rose-300 bg-rose-950/40 border border-rose-800/60 rounded-lg px-2.5 py-1.5">
                    {res.error}
                  </div>
                ) : res.actions.length === 0 ? (
                  <div className="flex items-center gap-1.5 text-[11px] text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Все основные файлы уже синхронизированы с Единым Центром!</span>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {res.actions.map((act) => (
                      <label
                        key={act.id}
                        className="flex items-start gap-2.5 p-2 rounded-lg bg-slate-900/70 border border-slate-800/80 cursor-pointer hover:border-slate-700"
                      >
                        <input
                          type="checkbox"
                          checked={act.selected}
                          onChange={() => handleToggleAction(act.id)}
                          className="mt-0.5 rounded border-slate-700 bg-slate-950 text-sky-500"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {act.kind === 'delete' ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 text-[9px] font-bold">
                                <Trash2 className="w-2.5 h-2.5" />
                                УДАЛИТЬ
                              </span>
                            ) : act.kind === 'create' ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[9px] font-bold">
                                <FilePlus2 className="w-2.5 h-2.5" />
                                СОЗДАТЬ
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[9px] font-bold">
                                <FileEdit className="w-2.5 h-2.5" />
                                ИЗМЕНИТЬ
                              </span>
                            )}
                            <code className="font-mono text-[11px] text-white break-all">
                              {act.path}
                            </code>
                          </div>
                          <div className="text-[10px] text-slate-400 leading-snug">
                            {act.reason}
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                )}

                {/* Добавить произвольный файл для удаления из репозитория */}
                {!res.error && (
                  <div className="pt-2 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center gap-2">
                    {res.allFiles.length > 0 ? (
                      <select
                        aria-label={`Выбрать файл для удаления из ${res.target.repo}`}
                        value={customDeleteByRepo[res.target.repo] || ''}
                        onChange={(e) =>
                          setCustomDeleteByRepo((prev) => ({
                            ...prev,
                            [res.target.repo]: e.target.value,
                          }))
                        }
                        className="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-[11px] text-slate-200 font-mono focus:outline-none focus:border-rose-500"
                      >
                        <option value="">
                          + Выбрать лишний файл для удаления из {res.target.repo}...
                        </option>
                        {res.allFiles.map((filePath) => (
                          <option key={filePath} value={filePath}>
                            {filePath}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        aria-label={`Указать путь файла для удаления из ${res.target.repo}`}
                        value={customDeleteByRepo[res.target.repo] || ''}
                        onChange={(e) =>
                          setCustomDeleteByRepo((prev) => ({
                            ...prev,
                            [res.target.repo]: e.target.value,
                          }))
                        }
                        placeholder="Путь файла для удаления (напр. .github/workflows/deno.yml)"
                        className="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-[11px] text-slate-200 font-mono placeholder-slate-500 focus:outline-none focus:border-rose-500"
                      />
                    )}
                    <button
                      type="button"
                      disabled={!customDeleteByRepo[res.target.repo]?.trim()}
                      onClick={() => handleAddDeleteFile(res.target.repo)}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/30 text-rose-300 text-[10px] font-semibold cursor-pointer disabled:opacity-40 shrink-0"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Добавить к удалению</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Шаг 3: Токен GitHub и кнопка записи */}
        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-white flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-amber-400" />
              <span>3. GitHub Token для записи и удаления файлов:</span>
            </span>
            <a
              href="https://github.com/settings/tokens/new?scopes=repo,workflow&description=license-core-repo-sync"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[10px] text-sky-400 hover:underline"
            >
              <span>Создать токен (repo + workflow)</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              value={githubToken}
              onChange={(e) => {
                setGithubToken(e.target.value);
                setTokenInfo(null);
                setTokenError(null);
              }}
              placeholder="ghp_... или github_pat_... (хранится только в памяти этой вкладки)"
              className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white font-mono text-[11px] placeholder-slate-500 focus:outline-none focus:border-sky-500"
            />
            <button
              type="button"
              onClick={handleVerifyToken}
              disabled={!githubToken.trim() || isVerifyingToken}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium cursor-pointer disabled:opacity-40 shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>{isVerifyingToken ? 'Проверка...' : 'Проверить доступ'}</span>
            </button>
          </div>

          {tokenInfo && (
            <div className="text-[11px] text-emerald-300 flex flex-wrap items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Авторизован аккаунт GitHub: @{tokenInfo.login}</span>
              {tokenInfo.scopes.length > 0 && (
                <span className="text-slate-400 font-mono text-[10px]">
                  ({tokenInfo.scopes.join(', ')})
                </span>
              )}
            </div>
          )}

          {tokenError && (
            <div className="text-[11px] text-rose-300 bg-rose-950/50 border border-rose-800/60 rounded-lg px-2.5 py-1.5">
              {tokenError}
            </div>
          )}

          <p className="text-[10px] text-slate-400 leading-relaxed">
            Токен не отправляется на сторонние серверы и не сохраняется в базе — запросы идут напрямую из вашего браузера в <code className="text-slate-300">api.github.com</code>. Для правки <code className="text-slate-300">.github/workflows/*</code> отметьте права <code className="text-sky-300">repo</code> и <code className="text-sky-300">workflow</code>.
          </p>
        </div>

        {/* Результаты выполнения */}
        {execResults.length > 0 && (
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2">
            <div className="font-bold text-white">Результаты применения изменений в GitHub:</div>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {execResults.map((r) => (
                <div
                  key={r.actionId}
                  className={`flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] ${
                    r.ok
                      ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-200'
                      : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-mono font-semibold">{r.repo}/{r.path}</span>
                    <span className="ml-2 text-slate-300">— {r.message}</span>
                  </div>
                  {r.commitUrl && (
                    <a
                      href={r.commitUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] text-sky-300 hover:underline inline-flex items-center gap-1 shrink-0"
                    >
                      <span>Commit</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {globalError && (
          <div className="flex items-start gap-2 bg-rose-950/60 border border-rose-700 px-3 py-2 rounded-xl text-rose-200 text-xs">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{globalError}</span>
          </div>
        )}

        {/* Нижняя панель кнопок */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
          <span className="text-[10px] text-slate-400">
            Сначала нажмите «Проанализировать репозитории», затем отметьте нужные файлы.
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            >
              Закрыть
            </button>
            <button
              type="button"
              onClick={handleApplyChanges}
              disabled={isApplying || selectedActionsCount === 0}
              data-testid="apply-repo-changes-btn"
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-sky-600 hover:from-emerald-500 hover:to-sky-500 text-white font-bold cursor-pointer disabled:opacity-40"
            >
              <Play className="w-3.5 h-3.5" />
              <span>
                {isApplying
                  ? 'Обновляем репозитории...'
                  : `Изменить / удалить в GitHub (${selectedActionsCount})`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
