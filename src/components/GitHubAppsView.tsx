/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Раздел «Подключаемые приложения с GitHub»:
 * - Реестр встроенных и добавленных приложений с GitHub
 * - Форма добавления нового GitHub-приложения с привязкой расчётов
 * - Интерактивный тестер любого ключа
 * - Готовый сниппет для клиентских приложений
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  ExternalLink,
  Code2,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
  Copy,
  Check,
  RefreshCw,
  Cloud,
  FolderGit2,
  X,
  Play,
} from 'lucide-react';
import { GithubIcon } from './GithubIcon';
import { GitHubRepoSyncModal } from './GitHubRepoSyncModal';
import {
  RegisteredApp,
  ManagedLicenseRecord,
  StandardCalculationKey,
} from '../types/licensing';
import {
  CALCULATION_DEFINITIONS,
  STANDARD_CALCULATION_KEYS,
  appIdToLegacySubject,
  getAllRegisteredApps,
  hasAnyAccessForApp,
  isMasterForApp,
  removeConnectedGitHubApp,
  saveConnectedGitHubApp,
} from '../logic/appRegistry';
import { hashLicenseKey } from '../logic/licenseCore';
import { saveConnectedAppsCloud } from '../logic/firebaseLicense';
import {
  FirebaseConnectionDiagnostic,
  getCurrentFirebaseConfig,
  getLastConnectionDiagnostic,
  verifyFirestoreConnection,
} from '../firebase';

interface GitHubAppsViewProps {
  licenses: ManagedLicenseRecord[];
  onAppsChanged: () => void;
}

export const GitHubAppsView: React.FC<GitHubAppsViewProps> = ({
  licenses,
  onAppsChanged,
}) => {
  const [apps, setApps] = useState<RegisteredApp[]>(() => getAllRegisteredApps());
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // Форма добавления
  const [formId, setFormId] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formShortTitle, setFormShortTitle] = useState('');
  const [formRepo, setFormRepo] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formCalcs, setFormCalcs] = useState<string[]>(['thermophysics_1']);
  const [formError, setFormError] = useState<string | null>(null);

  // Тестировщик ключа
  const [testKeyInput, setTestKeyInput] = useState('');
  const [testResult, setTestResult] = useState<{
    keyFound: boolean;
    license?: ManagedLicenseRecord;
    appResults: Array<{ app: RegisteredApp; hasAccess: boolean; isMaster: boolean }>;
  } | null>(null);

  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedSnippetAppId, setSelectedSnippetAppId] = useState<string>('thermophysics');
  const [calcSimulationResult, setCalcSimulationResult] = useState<{
    appName: string;
    success: boolean;
    message: string;
    timestamp: string;
  } | null>(null);

  const handleSimulateCalculation = (app: RegisteredApp, hasAccess: boolean, isMaster: boolean) => {
    if (!hasAccess && !isMaster) {
      setCalcSimulationResult({
        appName: app.title,
        success: false,
        message: `Ошибка активации: у данного ключа нет прав доступа к расчётам приложения «${app.shortTitle}».`,
        timestamp: new Date().toLocaleTimeString(),
      });
      return;
    }
    setCalcSimulationResult({
      appName: app.title,
      success: true,
      message: `Лицензия успешно проверена и активирована! Расчёт для приложения «${app.shortTitle}» запущен (${isMaster ? 'Мастер-лицензия' : 'Сквозной доступ'}).`,
      timestamp: new Date().toLocaleTimeString(),
    });
  };
  const [diagnostic, setDiagnostic] = useState<FirebaseConnectionDiagnostic>(() =>
    getLastConnectionDiagnostic()
  );
  const [isCheckingSync, setIsCheckingSync] = useState(false);
  const [isRepoSyncOpen, setIsRepoSyncOpen] = useState(false);

  useEffect(() => {
    setApps(getAllRegisteredApps());
  }, [licenses]);

  const handleCheckFirestore = async () => {
    setIsCheckingSync(true);
    try {
      const result = await verifyFirestoreConnection();
      setDiagnostic(result);
    } finally {
      setIsCheckingSync(false);
    }
  };

  useEffect(() => {
    if (diagnostic.configured && diagnostic.status === 'unconfigured') {
      void handleCheckFirestore();
    } else if (diagnostic.configured && diagnostic.message.includes('Ожидание')) {
      void handleCheckFirestore();
    }
  }, [diagnostic.configured, diagnostic.message, diagnostic.status]);

  const handleOpenAddModal = () => {
    setFormId('');
    setFormTitle('');
    setFormShortTitle('');
    setFormRepo('');
    setFormUrl('');
    setFormDesc('');
    setFormCalcs(['thermophysics_1']);
    setFormError(null);
    setIsAddModalOpen(true);
  };

  const handleSaveApp = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      if (!formId.trim()) throw new Error('Укажите ID приложения (на английском).');
      if (!formTitle.trim()) throw new Error('Укажите название приложения.');

      saveConnectedGitHubApp({
        id: formId.trim().toLowerCase(),
        title: formTitle.trim(),
        shortTitle: formShortTitle.trim() || formTitle.trim(),
        githubRepo: formRepo.trim(),
        githubUrl: formUrl.trim() || (formRepo.trim() ? `https://github.com/${formRepo.trim()}` : ''),
        description: formDesc.trim(),
        calculationKeys: formCalcs,
      });

      const updated = getAllRegisteredApps();
      setApps(updated);
      void saveConnectedAppsCloud(updated);
      onAppsChanged();
      setIsAddModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Ошибка сохранения приложения.');
    }
  };

  const handleDeleteApp = (appId: string) => {
    removeConnectedGitHubApp(appId);
    const updated = getAllRegisteredApps();
    setApps(updated);
    setConfirmDeleteId(null);
    void saveConnectedAppsCloud(updated);
    onAppsChanged();
  };

  const handleTestKey = async () => {
    const trimmed = testKeyInput.trim();
    if (!trimmed) {
      setTestResult(null);
      return;
    }

    const hash = await hashLicenseKey(trimmed);
    const matched = licenses.find(
      (r) => r.keyCode.toUpperCase() === trimmed.toUpperCase() || r.keyHash === hash
    );

    const appResults = apps.map((app) => {
      if (!matched) {
        return { app, hasAccess: false, isMaster: false };
      }
      const isMaster = isMasterForApp(matched.masterApps, app.id, matched.isMaster, matched.subject);
      const hasAccess =
        isMaster ||
        hasAnyAccessForApp(
          matched.enabledCalculations,
          matched.masterApps,
          app.id,
          matched.isMaster,
          matched.subject
        );
      return { app, hasAccess, isMaster };
    });

    setTestResult({
      keyFound: Boolean(matched),
      license: matched,
      appResults,
    });
  };

  const snippetCode = useMemo(() => {
    const currentConfig = getCurrentFirebaseConfig();
    const targetApp = apps.find((a) => a.id === selectedSnippetAppId) || apps[0];
    const targetSubject = appIdToLegacySubject(targetApp?.id || 'thermophysics');
    const targetCalc = targetApp?.calculationKeys?.[0] || 'thermophysics_1';
    const configBlock = currentConfig
      ? JSON.stringify(
          {
            projectId: currentConfig.projectId,
            apiKey: currentConfig.apiKey,
            appId: currentConfig.appId,
            authDomain: currentConfig.authDomain,
            ...(currentConfig.firestoreDatabaseId
              ? { firestoreDatabaseId: currentConfig.firestoreDatabaseId }
              : {}),
          },
          null,
          2
        )
      : `{
  "projectId": "your-firebase-project-id",
  "apiKey": "AIzaSy...",
  "appId": "1:...",
  "authDomain": "your-firebase-project-id.firebaseapp.com"
}`;

    return `// Сквозная проверка лицензий строго через Единый Центр (без локальных ключей внутри ${targetApp?.githubRepo || targetApp?.id})
import {
  initCentralLicenseHub,
  activateLicenseWithCloud,
  subscribeActiveLicenseCloud,
  hasCalculationAccess,
  submitChangeRequest,
} from '@vladsinkevich3/license-core';

// 1. Подключаем общий проект Firebase Единого Центра (${currentConfig?.projectId || 'firebase-applet-config.json'})
// strictCentralOnly: true запрещает брать встроенные ключи из локального кода самого приложения!
initCentralLicenseHub(${configBlock.replace(/\n/g, '\n')}, { strictCentralOnly: true });

// 2. Активация единого ключа пользователем (SHA-256 -> /licenses/{keyHash})
const result = await activateLicenseWithCloud(
  'cipher',
  userEnteredKey,
  '${targetSubject}',
  '${targetApp?.id || 'thermophysics'}'
);

if (result.success) {
  // Проверка доступа к конкретному расчёту и мастер-лицензиям
  const canRun = hasCalculationAccess('${targetCalc}', '${targetSubject}');
  console.log('Доступ к расчёту ${targetCalc}:', canRun, 'Мастер:', result.isMaster);
}

// 3. Живая подписка onSnapshot (мгновенный отзыв ключа, смена расчётов, adminRevision)
const unsubscribe = subscribeActiveLicenseCloud(
  '${targetSubject}',
  (updatedSession) => {
    console.log('Обновлена ревизия прав:', updatedSession.adminRevision, updatedSession.enabledCalculations);
  },
  (reason) => {
    console.warn('Лицензия отозвана:', reason);
  }
);

// 4. Отправка заявки на изменение с идентификатором приложения-источника (appId)
await submitChangeRequest({
  appId: '${targetApp?.id || 'thermophysics'}',
  requesterName: 'Иванов И. И.',
  message: 'Прошу открыть дополнительный расчёт',
});`;
  }, [apps, selectedSnippetAppId]);

  const handleCopySnippet = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(snippetCode).then(() => {
        setCopiedSnippet(true);
        setTimeout(() => setCopiedSnippet(false), 2000);
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Заголовок раздела с кнопкой добавления */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <GithubIcon className="w-5 h-5 text-sky-400" />
            <h2 className="text-base sm:text-lg font-bold text-white">
              Реестр подключённых приложений с GitHub
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Здесь регистрируются приложения на GitHub (Теплофизика, Экология, ТГУ и новые проекты), в
            которых работает единый ключ.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center shrink-0">
          <button
            type="button"
            onClick={() => setIsRepoSyncOpen(true)}
            data-testid="open-github-repo-sync-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow transition cursor-pointer"
          >
            <FolderGit2 className="w-4 h-4" />
            <span>Изменить / удалить файлы в репозиториях</span>
          </button>

          <button
            type="button"
            onClick={handleOpenAddModal}
            data-testid="add-github-app-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white text-xs font-bold shadow transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Подключить приложение с GitHub</span>
          </button>
        </div>
      </div>

      {/* Список зарегистрированных приложений */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {apps.map((app) => {
          const masterCount = licenses.filter((r) =>
            isMasterForApp(r.masterApps, app.id, r.isMaster, r.subject)
          ).length;

          return (
            <div
              key={app.id}
              className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col justify-between shadow-sm space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-white">{app.title}</h3>
                      {app.isBuiltIn ? (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20">
                          Встроенное
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                          GitHub
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono mt-0.5">ID: {app.id}</div>
                  </div>

                  {!app.isBuiltIn && (
                    confirmDeleteId === app.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteApp(app.id)}
                          className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold cursor-pointer"
                        >
                          Удалить
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] cursor-pointer"
                        >
                          Отмена
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(app.id)}
                        title="Удалить приложение из реестра"
                        aria-label={`Удалить приложение ${app.title}`}
                        className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )
                  )}
                </div>

                {app.description && (
                  <p className="text-xs text-slate-300 leading-relaxed">{app.description}</p>
                )}

                {/* Репозиторий GitHub */}
                {app.githubRepo && (
                  <div className="text-xs flex items-center gap-1.5 text-slate-400">
                    <GithubIcon className="w-3.5 h-3.5 text-slate-500" />
                    <a
                      href={app.githubUrl || `https://github.com/${app.githubRepo}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sky-400 hover:text-sky-300 hover:underline truncate"
                    >
                      {app.githubRepo}
                    </a>
                    <ExternalLink className="w-3 h-3 text-slate-500 ml-auto opacity-70" />
                  </div>
                )}

                {/* Связанные расчёты */}
                <div className="space-y-1 pt-1">
                  <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    Связанные расчёты:
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {app.calculationKeys.length > 0 ? (
                      app.calculationKeys.map((key) => {
                        const def = CALCULATION_DEFINITIONS[key as StandardCalculationKey];
                        return (
                          <span
                            key={key}
                            className="text-[10px] font-medium px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-slate-300"
                          >
                            {def ? def.shortLabel : key}
                          </span>
                        );
                      })
                    ) : (
                      <span className="text-[10px] text-slate-500 italic">
                        Расчёты не привязаны
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Статус мастер-лицензий для приложения */}
              <div className="pt-3 border-t border-slate-800 text-xs flex items-center justify-between text-slate-400">
                <span>Мастер-лицензий:</span>
                <span className="font-bold text-amber-300 font-mono">{masterCount} / 3</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Интерактивный тестер любого ключа */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-sky-400" />
          <h3 className="text-sm font-bold text-white">
            Интерактивная проверка любого ключа по всем приложениям
          </h3>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 max-w-xl">
          <input
            type="text"
            value={testKeyInput}
            onChange={(e) => setTestKeyInput(e.target.value)}
            placeholder="Введите ключ (UNI-..., TF-..., TGU-...) или хеш..."
            className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono placeholder-slate-500 focus:outline-none focus:border-sky-500"
          />
          <button
            type="button"
            onClick={handleTestKey}
            className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition cursor-pointer"
          >
            Проверить доступ
          </button>
        </div>

        {testResult && (
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3 text-xs">
            {testResult.keyFound && testResult.license ? (
              <div className="space-y-1 pb-2 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span className="font-bold text-white">Ключ найден в реестре:</span>
                  <span className="font-mono text-sky-300 font-bold">
                    {testResult.license.keyCode}
                  </span>
                  <span className="text-slate-400">({testResult.license.ownerName})</span>
                </div>
                <div className="text-[11px] text-slate-400">
                  Статус: {testResult.license.active ? 'Активен' : 'Отключён'}, Зафиксирован:{' '}
                  {testResult.license.locked ? 'Да' : 'Нет'}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-amber-300 pb-2 border-b border-slate-800">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <span>
                  Ключ не найден в реестре (будет проверен по встроенным и префиксным правилам).
                </span>
              </div>
            )}

            {calcSimulationResult && (
              <div
                className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                  calcSimulationResult.success
                    ? 'bg-emerald-950/50 border-emerald-500/50 text-emerald-200'
                    : 'bg-rose-950/50 border-rose-500/50 text-rose-200'
                }`}
              >
                {calcSimulationResult.success ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                )}
                <div className="space-y-0.5 flex-1">
                  <div className="font-bold flex items-center justify-between">
                    <span>
                      {calcSimulationResult.success
                        ? 'Лицензия успешно активирована и расчёт запущен!'
                        : 'Ошибка проверки лицензии'}
                    </span>
                    <span className="text-[10px] opacity-70 font-mono">
                      {calcSimulationResult.timestamp}
                    </span>
                  </div>
                  <div>{calcSimulationResult.message}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setCalcSimulationResult(null)}
                  className="text-slate-400 hover:text-white cursor-pointer p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Доступность и запуск расчётов по приложениям:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {testResult.appResults.map(({ app, hasAccess, isMaster }) => (
                  <div
                    key={app.id}
                    className={`p-3 rounded-xl border text-xs flex flex-col justify-between gap-3 ${
                      hasAccess
                        ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
                        : 'bg-slate-900 border-slate-800 text-slate-400'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-bold text-white">{app.shortTitle}</div>
                        <div className="text-[10px] text-slate-400">
                          {isMaster
                            ? '👑 Мастер-доступ'
                            : hasAccess
                            ? '✓ Доступ открыт'
                            : '✗ Нет прав'}
                        </div>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${
                          hasAccess ? 'bg-emerald-500 text-slate-950 font-bold' : 'bg-slate-800 text-slate-500'
                        }`}
                      >
                        {hasAccess ? '✓' : '—'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSimulateCalculation(app, hasAccess, isMaster)}
                      className={`w-full py-1.5 px-3 rounded-lg text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                        hasAccess
                          ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                      }`}
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Рассчитать</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Диагностика сквозной синхронизации Firestore */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 text-xs">
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-sky-400" />
            <span className="font-bold text-white">
              Статус сквозной синхронизации с Firestore:
            </span>
            <span
              className={`px-2 py-0.5 rounded font-semibold ${
                diagnostic.status === 'connected'
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : diagnostic.status === 'permission-denied'
                  ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                  : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
              }`}
            >
              {diagnostic.status === 'connected'
                ? `Активна (${diagnostic.projectId})`
                : diagnostic.status === 'permission-denied'
                ? 'Ошибка прав доступа'
                : diagnostic.configured
                ? 'Автономный кеш / проверка'
                : 'Локальный режим (Firebase не подключён)'}
            </span>
          </div>
          <p className="text-[11px] text-slate-400">
            {diagnostic.message}{' '}
            {diagnostic.hostname && (
              <>
                Текущий домен: <code className="text-sky-300 font-mono">{diagnostic.hostname}</code>
              </>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={handleCheckFirestore}
          disabled={isCheckingSync}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer shrink-0 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isCheckingSync ? 'animate-spin' : ''}`} />
          <span>{isCheckingSync ? 'Проверка...' : 'Проверить Firestore'}</span>
        </button>
      </div>

      {/* Интеграционный сниппет для клиентских приложений */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="bg-sky-950/30 border border-sky-500/30 rounded-xl p-4 space-y-2 text-xs">
          <div className="font-bold text-white flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-sky-400" />
            <span>Как сделать, чтобы 3 приложения проверяли ключи строго здесь, а не брали из себя</span>
          </div>
          <ol className="list-decimal list-inside space-y-1 text-slate-300 leading-relaxed">
            <li>
              Удалите или отключите локальные встроенные списки ключей внутри{' '}
              <code className="text-sky-300">teplofiz-lock</code>,{' '}
              <code className="text-sky-300">E-c-o-l-o-g-y-lock</code> и{' '}
              <code className="text-sky-300">TGU-lock</code> — при вызове{' '}
              <code className="text-sky-300">initCentralLicenseHub(config, &#123; strictCentralOnly: true &#125;)</code>{' '}
              fallback на встроенные ключи полностью отключается.
            </li>
            <li>
              Подставьте в конфиг всех 3 приложений один и тот же проект{' '}
              <code className="text-sky-300">firebase-applet-config.json</code> (кнопка копирования в настройках Firebase в шапке) и добавьте{' '}
              <code className="text-sky-300">vladsinkevich3.github.io</code> в Authorized Domains этого проекта.
            </li>
            <li>
              В <code className="text-sky-300">teplofiz-lock</code> и{' '}
              <code className="text-sky-300">E-c-o-l-o-g-y-lock</code> переведите проверку с устаревших полей{' '}
              <code className="text-slate-200">scope / appDomain</code> на единую функцию{' '}
              <code className="text-sky-300">activateLicenseWithCloud</code> и подписку{' '}
              <code className="text-sky-300">subscribeActiveLicenseCloud</code> по полям{' '}
              <code className="text-emerald-300">enabledCalculations</code> и{' '}
              <code className="text-amber-300">masterApps</code>.
            </li>
          </ol>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Code2 className="w-4 h-4 text-indigo-400" />
            <h3 className="text-sm font-bold text-white">
              Интеграция в подключаемые GitHub-приложения (onSnapshot + offline кеш)
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Выберите приложение для сниппета"
              value={selectedSnippetAppId}
              onChange={(e) => setSelectedSnippetAppId(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-200 focus:outline-none focus:border-sky-500"
            >
              {apps.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.shortTitle} ({a.id})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleCopySnippet}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
            >
              {copiedSnippet ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedSnippet ? 'Скопировано!' : 'Скопировать'}</span>
            </button>
          </div>
        </div>

        <pre className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 text-xs text-sky-200 font-mono overflow-x-auto leading-relaxed">
          {snippetCode}
        </pre>
      </div>

      {/* Модальное окно добавления нового GitHub-приложения */}
      {isAddModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <GithubIcon className="w-4 h-4 text-sky-400" />
                <h3 className="text-sm font-bold text-white">
                  Подключение нового приложения с GitHub
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                aria-label="Закрыть окно добавления приложения"
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveApp} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-slate-300 font-medium block">
                    ID приложения (на английском) *
                  </label>
                  <input
                    type="text"
                    required
                    value={formId}
                    onChange={(e) => setFormId(e.target.value)}
                    placeholder="например: aerodynamics"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono placeholder-slate-500 focus:outline-none focus:border-sky-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-slate-300 font-medium block">
                    Короткое название *
                  </label>
                  <input
                    type="text"
                    required
                    value={formShortTitle}
                    onChange={(e) => setFormShortTitle(e.target.value)}
                    placeholder="Аэродинамика"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-slate-300 font-medium block">
                  Полное название приложения *
                </label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Аэродинамический расчёт котельной установки"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-slate-300 font-medium block">
                    Репозиторий GitHub (owner/repo)
                  </label>
                  <input
                    type="text"
                    value={formRepo}
                    onChange={(e) => setFormRepo(e.target.value)}
                    placeholder="vladsinkevich3/aerodynamics-calc"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono placeholder-slate-500 focus:outline-none focus:border-sky-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-slate-300 font-medium block">
                    Ссылка на сайт / GitHub URL
                  </label>
                  <input
                    type="url"
                    value={formUrl}
                    onChange={(e) => setFormUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-slate-300 font-medium block">
                  Описание приложения
                </label>
                <textarea
                  rows={2}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Для чего предназначено приложение..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-sky-500 resize-y"
                />
              </div>

              {/* Привязка расчётов */}
              <div className="space-y-1.5 pt-1">
                <label className="text-slate-300 font-medium block">
                  Привязанные расчёты для лицензирования:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                  {STANDARD_CALCULATION_KEYS.map((k) => {
                    const def = CALCULATION_DEFINITIONS[k];
                    const checked = formCalcs.includes(k);
                    return (
                      <label
                        key={k}
                        className="flex items-center gap-2 text-slate-300 cursor-pointer select-none"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) setFormCalcs((prev) => [...prev, k]);
                            else setFormCalcs((prev) => prev.filter((x) => x !== k));
                          }}
                          className="rounded border-slate-700 bg-slate-900 text-sky-500"
                        />
                        <span className="text-[11px] truncate">{def.shortLabel}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {formError && (
                <div className="bg-rose-950/60 border border-rose-700 px-3 py-2 rounded-xl text-rose-200 text-xs">
                  {formError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer"
                >
                  Зарегистрировать приложение
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <GitHubRepoSyncModal
        isOpen={isRepoSyncOpen}
        onClose={() => setIsRepoSyncOpen(false)}
      />
    </div>
  );
};
