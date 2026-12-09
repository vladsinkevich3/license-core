/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Раздел «Подключаемые приложения с GitHub»:
 * - Реестр встроенных и добавленных приложений с GitHub
 * - Форма добавления нового GitHub-приложения с привязкой расчётов
 * - Интерактивный тестер любого ключа
 * - Готовый сниппет для клиентских приложений
 */

import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  ExternalLink,
  Code2,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
  Layers,
  Copy,
  Check,
  Sparkles,
  Info,
} from 'lucide-react';
import { GithubIcon } from './GithubIcon';
import { RegisteredApp, ManagedLicenseRecord } from '../types/licensing';
import {
  CALCULATION_DEFINITIONS,
  STANDARD_CALCULATION_KEYS,
  getAllRegisteredApps,
  hasAnyAccessForApp,
  isMasterForApp,
  removeConnectedGitHubApp,
  saveConnectedGitHubApp,
} from '../logic/appRegistry';
import { hashLicenseKey } from '../logic/licenseCore';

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

      setApps(getAllRegisteredApps());
      onAppsChanged();
      setIsAddModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Ошибка сохранения приложения.');
    }
  };

  const handleDeleteApp = (appId: string) => {
    if (confirm(`Удалить подключённое приложение «${appId}» из реестра?`)) {
      removeConnectedGitHubApp(appId);
      setApps(getAllRegisteredApps());
      onAppsChanged();
    }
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

  const snippetCode = `// Подключение единой лицензии в клиентском GitHub-приложении
import { initLicenseFirebase, activateLicenseWithCloud } from '@vladsinkevich3/license-core';

// 1. Инициализация Firebase
initLicenseFirebase({
  projectId: 'your-firebase-project-id',
  apiKey: 'AIzaSy...',
  appId: '1:...',
  authDomain: 'your-firebase-project-id.firebaseapp.com',
});

// 2. Активация ключа пользователем
const result = await activateLicenseWithCloud('cipher', userEnteredKey, 'thermophysics');
if (result.success) {
  console.log('Лицензия валидна! Доступ открыт:', result.enabledCalculations);
}`;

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

        <button
          type="button"
          onClick={handleOpenAddModal}
          data-testid="add-github-app-btn"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white text-xs font-bold shadow transition cursor-pointer self-start sm:self-center shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Подключить приложение с GitHub</span>
        </button>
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
                    <button
                      type="button"
                      onClick={() => handleDeleteApp(app.id)}
                      title="Удалить приложение из реестра"
                      className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {app.description && (
                  <p className="text-xs text-slate-300 leading-relaxed">{app.description}</p>
                )}

                {/* Репозиторий GitHub */}
                {app.githubRepo && (
                  <div className="text-xs flex items-center gap-1.5 text-slate-400">
                    <Github className="w-3.5 h-3.5 text-slate-500" />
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
                        const def = CALCULATION_DEFINITIONS[key as any];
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

            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Доступность по приложениям:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {testResult.appResults.map(({ app, hasAccess, isMaster }) => (
                  <div
                    key={app.id}
                    className={`p-2.5 rounded-lg border text-xs flex items-center justify-between ${
                      hasAccess
                        ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
                        : 'bg-slate-900 border-slate-800 text-slate-500'
                    }`}
                  >
                    <div>
                      <div className="font-bold">{app.shortTitle}</div>
                      <div className="text-[10px] text-slate-400">
                        {isMaster
                          ? '👑 Мастер-доступ'
                          : hasAccess
                          ? '✓ Доступ открыт'
                          : '✗ Нет прав'}
                      </div>
                    </div>
                    <span
                      className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] ${
                        hasAccess ? 'bg-emerald-500 text-slate-950 font-bold' : 'bg-slate-800'
                      }`}
                    >
                      {hasAccess ? '✓' : '—'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Интеграционный сниппет для клиентских приложений */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Code2 className="w-4 h-4 text-indigo-400" />
            <h3 className="text-sm font-bold text-white">
              Интеграция в подключаемые GitHub-приложения
            </h3>
          </div>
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
                <Github className="w-4 h-4 text-sky-400" />
                <h3 className="text-sm font-bold text-white">
                  Подключение нового приложения с GitHub
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="text-slate-400 hover:text-white"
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
    </div>
  );
};
