/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Мастер подключения бесплатной базы Cloudflare Workers + D1, генератор worker.js/schema.sql
 * и миграция лицензий (из встроенных ключей, JSON-бэкапов и зеркал Firebase).
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Cloud,
  CloudOff,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  ExternalLink,
  RefreshCw,
  Database,
  LogIn,
  LogOut,
  DownloadCloud,
  FileDown,
  FileUp,
  RotateCcw,
  KeyRound,
  Code2,
  Sparkles,
  Lock,
} from 'lucide-react';
import {
  getGoogleAuthErrorDetails,
} from '../firebase';
import {
  MirrorRuntimeStatus,
  getMirrorStatuses,
  pullChangeRequestsFromMirror,
  pullLicensesFromMirror,
  signInMirrorWithGoogle,
  signOutMirror,
  subscribeMirrorStatusChanges,
} from '../logic/firebaseMirrors';
import {
  CLOUDFLARE_D1_SCHEMA_SQL,
  buildCloudflareWorkerScript,
  buildWranglerToml,
} from '../logic/cloudflareTemplate';
import {
  CloudflareHealthStatus,
  changeCloudflareAdminPassword,
  checkCloudflareHealth,
  getConfiguredWorkerUrl,
  getLastCloudflareHealth,
  hasCustomWorkerUrlOverride,
  resetWorkerUrlOverride,
  saveWorkerUrl,
} from '../logic/cloudflareApi';
import {
  importRecordsIntoCloudflare,
  seedBuiltInLicensesCloudflare,
} from '../logic/cloudflareHubService';
import { ChangeRequestRecord, ManagedLicenseRecord } from '../types/licensing';

interface FirebaseConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfigSaved: () => void;
  licenses?: ManagedLicenseRecord[];
  requests?: ChangeRequestRecord[];
  isCloudAdmin?: boolean;
}

type BundleTabId = 'worker' | 'schema' | 'wrangler';

function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const FirebaseConfigModal: React.FC<FirebaseConfigModalProps> = ({
  isOpen,
  onClose,
  onConfigSaved,
  licenses = [],
  requests = [],
  isCloudAdmin = false,
}) => {
  const [workerUrlInput, setWorkerUrlInput] = useState<string>(() => getConfiguredWorkerUrl());
  const [health, setHealth] = useState<CloudflareHealthStatus>(() => getLastCloudflareHealth());
  const [isChecking, setIsChecking] = useState(false);

  const [bundleExpanded, setBundleExpanded] = useState<boolean>(() => !getConfiguredWorkerUrl());
  const [bundleTab, setBundleTab] = useState<BundleTabId>('worker');
  const [copiedBundle, setCopiedBundle] = useState<BundleTabId | null>(null);
  const [copiedHubJson, setCopiedHubJson] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [isSeedingBuiltIn, setIsSeedingBuiltIn] = useState(false);
  const [isMigratingBackup, setIsMigratingBackup] = useState(false);
  const [mirrorStatuses, setMirrorStatuses] = useState<MirrorRuntimeStatus[]>(() =>
    getMirrorStatuses()
  );
  const [busyMirrorId, setBusyMirrorId] = useState<string | null>(null);

  // Смена пароля администратора
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const runCheck = async (explicitUrl?: string) => {
    setIsChecking(true);
    try {
      const res = await checkCloudflareHealth(explicitUrl);
      setHealth(res);
      if (!res.configured || !res.ok) {
        setBundleExpanded(true);
      }
    } finally {
      setIsChecking(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    const current = getConfiguredWorkerUrl();
    setWorkerUrlInput(current);
    setMirrorStatuses(getMirrorStatuses());
    void runCheck(current || undefined);
    return subscribeMirrorStatusChanges(() => {
      setMirrorStatuses(getMirrorStatuses());
    });
  }, [isOpen]);

  if (!isOpen) return null;

  const activeWorkerUrl = getConfiguredWorkerUrl();
  const workerScript = buildCloudflareWorkerScript();
  const wranglerToml = buildWranglerToml();

  const activeBundleText =
    bundleTab === 'worker'
      ? workerScript
      : bundleTab === 'schema'
      ? CLOUDFLARE_D1_SCHEMA_SQL
      : wranglerToml;

  const activeBundleFilename =
    bundleTab === 'worker' ? 'worker.js' : bundleTab === 'schema' ? 'schema.sql' : 'wrangler.toml';

  const handleSaveWorkerUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const normalized = saveWorkerUrl(workerUrlInput);
      setWorkerUrlInput(normalized);
      onConfigSaved();
      const checkRes = await checkCloudflareHealth(normalized);
      setHealth(checkRes);
      if (checkRes.ok) {
        setSuccessMsg(
          checkRes.needsSetup
            ? `Worker подключён (${normalized})! Закройте окно и задайте пароль администратора на экране входа.`
            : `Worker подключён (${normalized})! Выполните вход по паролю администратора.`
        );
      } else {
        setErrorMsg(checkRes.message);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Некорректный URL Cloudflare Worker.');
    }
  };

  const handleResetWorkerUrl = () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const fallback = resetWorkerUrlOverride();
    setWorkerUrlInput(fallback);
    onConfigSaved();
    void runCheck(fallback || undefined);
    setSuccessMsg(
      fallback
        ? `Восстановлен базовый URL Worker: ${fallback}`
        : 'Пользовательский URL Worker очищен.'
    );
  };

  const handleCopyBundle = () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    navigator.clipboard.writeText(activeBundleText).then(() => {
      setCopiedBundle(bundleTab);
      window.setTimeout(() => setCopiedBundle(null), 2000);
    });
  };

  const handleCopyHubConfigJson = () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    const payload = JSON.stringify(
      {
        provider: 'cloudflare-d1',
        workerUrl: activeWorkerUrl,
        hybridLegacySupport: true,
      },
      null,
      2
    );
    navigator.clipboard.writeText(payload).then(() => {
      setCopiedHubJson(true);
      window.setTimeout(() => setCopiedHubJson(false), 2000);
    });
  };

  const handleSeedBuiltInKeys = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!isCloudAdmin) {
      setErrorMsg('Сначала войдите по паролю администратора в Cloudflare D1.');
      return;
    }
    setIsSeedingBuiltIn(true);
    try {
      const count = await seedBuiltInLicensesCloudflare(licenses);
      setSuccessMsg(
        count > 0
          ? `В базу Cloudflare D1 перенесено встроенных/старых ключей: ${count}.`
          : 'Все встроенные/старые ключи уже присутствуют в базе D1.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка загрузки встроенных ключей в D1.');
    } finally {
      setIsSeedingBuiltIn(false);
    }
  };

  const handleExportBackupJson = () => {
    setErrorMsg(null);
    const payload = {
      exportedAt: new Date().toISOString(),
      provider: 'cloudflare-d1',
      workerUrl: activeWorkerUrl || null,
      licenses,
      changeRequests: requests,
    };
    const dateSlug = new Date().toISOString().slice(0, 10);
    downloadTextFile(
      `license-core-backup-${dateSlug}.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
    setSuccessMsg(`Экспортировано лицензий: ${licenses.length}, заявок: ${requests.length}.`);
  };

  const handleImportBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!isCloudAdmin) {
      setErrorMsg('Для импорта сначала выполните вход администратора Cloudflare D1.');
      return;
    }

    setIsMigratingBackup(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        licenses?: ManagedLicenseRecord[];
        changeRequests?: ChangeRequestRecord[];
      };
      const nextLicenses = Array.isArray(parsed.licenses) ? parsed.licenses : [];
      const nextRequests = Array.isArray(parsed.changeRequests) ? parsed.changeRequests : [];

      if (nextLicenses.length === 0 && nextRequests.length === 0) {
        throw new Error('Файл резервной копии не содержит лицензий или заявок.');
      }

      const res = await importRecordsIntoCloudflare({
        licenses: nextLicenses,
        changeRequests: nextRequests,
      });
      setSuccessMsg(
        `Перенос из JSON в Cloudflare D1 завершён: лицензий — ${res.importedLicenses}, заявок — ${res.importedRequests}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка импорта JSON-бэкапа.');
    } finally {
      setIsMigratingBackup(false);
    }
  };

  const handleMirrorSignIn = async (mirrorId: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyMirrorId(mirrorId);
    try {
      const user = await signInMirrorWithGoogle(mirrorId);
      setSuccessMsg(
        `Старая база подключена под ${user.email}. Нажмите «Импортировать в D1».`
      );
    } catch (err) {
      const details = getGoogleAuthErrorDetails(err);
      setErrorMsg(details.message);
    } finally {
      setBusyMirrorId(null);
    }
  };

  const handlePullMirrorToCloudflare = async (mirrorId: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!isCloudAdmin) {
      setErrorMsg('Сначала войдите по паролю администратора Cloudflare D1.');
      return;
    }
    setBusyMirrorId(mirrorId);
    try {
      const [pulledLicenses, pulledRequests] = await Promise.all([
        pullLicensesFromMirror(mirrorId),
        pullChangeRequestsFromMirror(mirrorId).catch(() => [] as ChangeRequestRecord[]),
      ]);
      if (pulledLicenses.length === 0 && pulledRequests.length === 0) {
        setSuccessMsg('В выбранной базе Firebase пока нет записей для переноса.');
        return;
      }
      const res = await importRecordsIntoCloudflare({
        licenses: pulledLicenses,
        changeRequests: pulledRequests,
      });
      setSuccessMsg(
        `Импортировано в Cloudflare D1: лицензий — ${res.importedLicenses}, заявок — ${res.importedRequests}.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Ошибка импорта из Firebase. Проверьте вход администратора.'
      );
    } finally {
      setBusyMirrorId(null);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (newPassword.trim().length < 6) {
      setErrorMsg('Новый пароль должен содержать минимум 6 символов.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Новые пароли не совпадают.');
      return;
    }
    setIsChangingPassword(true);
    try {
      await changeCloudflareAdminPassword(currentPassword, newPassword.trim());
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccessMsg('Пароль администратора Cloudflare D1 успешно обновлён.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось изменить пароль.');
    } finally {
      setIsChangingPassword(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cloudflare-config-title"
      data-testid="firebase-config-modal"
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-3xl w-full p-5 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto text-xs">
        {/* Заголовок */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <Cloud className="w-5 h-5 text-sky-400 shrink-0" />
            <div>
              <h3 id="cloudflare-config-title" className="text-sm font-bold text-white">
                Подключение Cloudflare Workers + D1 и миграция лицензий
              </h3>
              <p className="text-[11px] text-slate-400">
                Бесплатная онлайн-база (SQLite D1, 0 $/мес) и гибридная работа старых и новых ключей
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно настроек Cloudflare"
            className="text-slate-400 hover:text-white cursor-pointer p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Текущий статус + форма ввода Worker URL */}
        <form
          onSubmit={handleSaveWorkerUrl}
          className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-slate-400">Статус базы Cloudflare D1:</span>
            <div className="flex items-center gap-2">
              {health.status === 'connected' ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-400 font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Активно</span>
                </span>
              ) : health.status === 'needs_setup' ? (
                <span className="inline-flex items-center gap-1.5 text-amber-300 font-bold">
                  <KeyRound className="w-3.5 h-3.5 shrink-0" />
                  <span>Готово к первому входу (задайте пароль)</span>
                </span>
              ) : health.configured ? (
                <span className="inline-flex items-center gap-1.5 text-rose-400 font-bold">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{health.status === 'offline' ? 'Не отвечает' : 'Ошибка подключения'}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-slate-400 font-semibold">
                  <CloudOff className="w-3.5 h-3.5 shrink-0" />
                  <span>URL Worker не задан</span>
                </span>
              )}

              <button
                type="button"
                onClick={() => void runCheck()}
                disabled={isChecking || !activeWorkerUrl}
                aria-label="Проверить подключение к Cloudflare Worker"
                className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer disabled:opacity-40"
              >
                <RefreshCw className={`w-3 h-3 ${isChecking ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="text-[11px] text-slate-300 bg-slate-900/70 border border-slate-800 rounded-lg px-2.5 py-1.5">
            {health.message}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cf-worker-url-input" className="text-slate-300 font-medium block">
              URL вашего Cloudflare Worker:
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="cf-worker-url-input"
                type="url"
                value={workerUrlInput}
                onChange={(e) => setWorkerUrlInput(e.target.value)}
                placeholder="https://license-core-api.your-name.workers.dev"
                className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-[11px] placeholder-slate-600 focus:outline-none focus:border-sky-500"
              />
              <button
                type="submit"
                disabled={!workerUrlInput.trim()}
                data-testid="save-worker-url-btn"
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                Подключить Worker
              </button>
            </div>
          </div>

          {hasCustomWorkerUrlOverride() && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-900">
              <span className="text-[11px] text-sky-300 font-mono truncate">
                Сохранённый URL: {activeWorkerUrl}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyHubConfigJson}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0"
                >
                  {copiedHubJson ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedHubJson ? 'Скопировано' : 'Копировать central-hub-config.json'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetWorkerUrl}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Сбросить</span>
                </button>
              </div>
            </div>
          )}
        </form>

        {/* Комплект для развёртывания в Cloudflare */}
        <div className="bg-slate-950/70 border border-slate-800 rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-900/80 border-b border-slate-800">
            <div className="flex items-center gap-2 font-semibold text-white">
              <Code2 className="w-4 h-4 text-sky-400" />
              <span>Комплект для 1-разового запуска в Cloudflare (Workers + D1)</span>
            </div>
            <button
              type="button"
              onClick={() => setBundleExpanded((v) => !v)}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] cursor-pointer whitespace-nowrap shrink-0"
            >
              {bundleExpanded ? 'Свернуть инструкцию' : 'Показать код worker.js и SQL'}
            </button>
          </div>

          {bundleExpanded && (
            <div className="p-3.5 space-y-3">
              <ol className="list-decimal list-inside space-y-1.5 text-[11px] text-slate-300 leading-relaxed">
                <li>
                  Откройте{' '}
                  <a
                    href="https://dash.cloudflare.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sky-300 underline inline-flex items-center gap-0.5"
                  >
                    <span>Cloudflare Dashboard</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>{' '}
                  → <b>Storage &amp; Databases → D1 SQL Database</b> и создайте бесплатную базу{' '}
                  <code className="text-emerald-300 font-mono">license_core_db</code> (таблицы создадутся автоматически при первом запросе, или выполните <code className="font-mono text-sky-300">schema.sql</code> во вкладке Console).
                </li>
                <li>
                  Перейдите в <b>Compute (Workers) → Create Worker</b> (например,{' '}
                  <code className="font-mono text-sky-300">license-core-api</code>), откройте{' '}
                  <b>Edit code</b>, вставьте целиком код <code className="font-mono text-emerald-300">worker.js</code> ниже и нажмите <b>Deploy</b>.
                </li>
                <li>
                  В настройках Worker откройте <b>Settings → Bindings → Add → D1 Database</b>, укажите Variable name:{' '}
                  <code className="font-mono text-amber-300 font-bold">DB</code> и выберите базу{' '}
                  <code className="font-mono text-emerald-300">license_core_db</code>. Затем скопируйте URL Worker (<code className="font-mono">*.workers.dev</code>) в поле выше.
                </li>
              </ol>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: 'worker', label: 'worker.js (API)' },
                      { id: 'schema', label: 'schema.sql (D1)' },
                      { id: 'wrangler', label: 'wrangler.toml' },
                    ] as Array<{ id: BundleTabId; label: string }>
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setBundleTab(t.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                        bundleTab === t.id
                          ? 'bg-sky-600/25 text-sky-200 border border-sky-500/40'
                          : 'bg-slate-800 text-slate-300 hover:text-white'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyBundle}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {copiedBundle === bundleTab ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedBundle === bundleTab ? 'Скопировано!' : `Копировать ${activeBundleFilename}`}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadTextFile(activeBundleFilename, activeBundleText)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-[11px] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <FileDown className="w-3 h-3" />
                    <span>Скачать</span>
                  </button>
                </div>
              </div>

              <pre className="bg-slate-900 border border-slate-800 rounded-xl p-3 text-[10px] text-sky-200 font-mono max-h-48 overflow-auto leading-relaxed">
                {activeBundleText}
              </pre>
            </div>
          )}
        </div>

        {/* Перенос старых/встроенных ключей и JSON-бэкапов */}
        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="font-semibold text-white flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-emerald-400" />
              <span>Перенос старых ключей и резервных копий в Cloudflare D1</span>
            </div>
            <span className="text-[10px] text-slate-400 font-mono tabular-nums">
              {licenses.length} ключей · {requests.length} заявок
            </span>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Загрузите встроенные старые ключи в базу D1 (чтобы управлять ими онлайн: отключать, редактировать или открывать расчёты), либо импортируйте JSON-архив из прежнего проекта.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!isCloudAdmin || isSeedingBuiltIn}
              onClick={handleSeedBuiltInKeys}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/35 border border-amber-500/40 text-amber-200 text-[11px] font-semibold cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isSeedingBuiltIn ? 'Загрузка...' : 'Загрузить старые/встроенные ключи в D1'}</span>
            </button>

            <button
              type="button"
              disabled={!isCloudAdmin || (licenses.length === 0 && requests.length === 0)}
              onClick={handleExportBackupJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <FileDown className="w-3.5 h-3.5 text-sky-400" />
              <span>Скачать JSON-бэкап</span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportBackupFile}
              className="hidden"
            />
            <button
              type="button"
              disabled={!isCloudAdmin || isMigratingBackup}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>{isMigratingBackup ? 'Импорт...' : 'Импортировать JSON в D1'}</span>
            </button>
          </div>
        </div>

        {/* Импорт из прежних проектов Firebase (если доступен Google Auth на том проекте) */}
        {mirrorStatuses.length > 0 && (
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-white flex items-center gap-1.5">
                <DownloadCloud className="w-3.5 h-3.5 text-sky-400" />
                <span>Импорт ключей и заявок из прежних баз Firebase в D1</span>
              </div>
              <span className="text-[10px] text-slate-400">Опционально</span>
            </div>

            <div className="space-y-2">
              {mirrorStatuses.map((m) => (
                <div
                  key={m.id}
                  className="bg-slate-900/80 border border-slate-800 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white text-[11px]">{m.label}</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {m.appsLabel} • <code className="text-slate-300">{m.projectId}</code>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {m.userEmail ? (
                      <>
                        <button
                          type="button"
                          disabled={busyMirrorId === m.id || !m.isAdminSignedIn || !isCloudAdmin}
                          onClick={() => handlePullMirrorToCloudflare(m.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-200 text-[10px] font-semibold cursor-pointer disabled:opacity-40"
                        >
                          <DownloadCloud className="w-3 h-3" />
                          <span>Импортировать в D1</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => signOutMirror(m.id)}
                          aria-label={`Выйти из базы ${m.label}`}
                          className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                        >
                          <LogOut className="w-3 h-3" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={busyMirrorId === m.id}
                        onClick={() => handleMirrorSignIn(m.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-[10px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <LogIn className="w-3 h-3" />
                        <span>Войти ({m.projectId})</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Смена пароля администратора Cloudflare D1 */}
        {isCloudAdmin && !health.needsSetup && (
          <form
            onSubmit={handleChangePassword}
            className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-2.5"
          >
            <div className="font-semibold text-white flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-sky-400" />
              <span>Смена пароля администратора Cloudflare D1</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Текущий пароль"
                className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white text-[11px] placeholder-slate-500 focus:outline-none focus:border-sky-500"
              />
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Новый пароль (от 6 симв.)"
                className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white text-[11px] placeholder-slate-500 focus:outline-none focus:border-sky-500"
              />
              <input
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Повторите новый пароль"
                className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white text-[11px] placeholder-slate-500 focus:outline-none focus:border-sky-500"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isChangingPassword}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-semibold cursor-pointer disabled:opacity-40"
              >
                {isChangingPassword ? 'Сохранение...' : 'Обновить пароль'}
              </button>
            </div>
          </form>
        )}

        {/* Подсказка о синхронизации GitHub */}
        <div className="bg-sky-950/25 border border-sky-500/30 rounded-xl p-3 text-[11px] text-slate-300 leading-relaxed">
          После подключения Worker откройте вкладку <b className="text-white">«Приложения GitHub»</b> →{' '}
          <b className="text-emerald-300">«Изменить / удалить файлы в репозиториях»</b>, чтобы автоматически подключить к новой базе{' '}
          <code className="text-sky-300">teplofiz-lock</code>,{' '}
          <code className="text-sky-300">E-c-o-l-o-g-y-lock</code>,{' '}
          <code className="text-sky-300">TGU-lock</code> и <code className="text-sky-300">license-core</code>.
        </div>

        {errorMsg && (
          <div className="bg-rose-950/60 border border-rose-700 px-3 py-2 rounded-xl text-rose-200">
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div className="bg-emerald-950/60 border border-emerald-700 px-3 py-2 rounded-xl text-emerald-200">
            {successMsg}
          </div>
        )}

        <div className="flex justify-end pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
          >
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
};

export const CloudflareConfigModal = FirebaseConfigModal;
