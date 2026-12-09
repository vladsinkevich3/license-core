/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Диалог статуса, конфигурации Firebase и межпроектного зеркалирования (Вариант 2)
 */

import React, { useEffect, useState } from 'react';
import {
  X,
  Cloud,
  CheckCircle2,
  AlertTriangle,
  HardDrive,
  Copy,
  Check,
  ExternalLink,
  ShieldAlert,
  RefreshCw,
  Globe,
  Database,
  LogIn,
  LogOut,
  UploadCloud,
  DownloadCloud,
} from 'lucide-react';
import {
  ADMIN_EMAILS,
  FIREBASE_AUTH_SETTINGS_URL,
  FIREBASE_PROJECT_ID,
  FirebaseConnectionDiagnostic,
  getCurrentFirebaseConfig,
  getGoogleAuthErrorDetails,
  getLastConnectionDiagnostic,
  hasCustomFirebaseOverride,
  isFirebaseConfigured,
  resetToDefaultFirebaseConfig,
  saveCustomFirebaseConfig,
  clearCustomFirebaseConfig,
  verifyFirestoreConnection,
  isLocalAdminBypassActive,
  setLocalAdminBypassActive,
  signInAdminWithGoogleRedirect,
} from '../firebase';
import {
  BUILT_IN_MIRROR_TARGETS,
  MirrorRuntimeStatus,
  getMirrorStatuses,
  pullLicensesFromMirror,
  pushLicensesToMirror,
  setMirrorTargetEnabled,
  signInMirrorWithGoogle,
  signOutMirror,
  subscribeMirrorStatusChanges,
} from '../logic/firebaseMirrors';
import { importLicensesIntoPrimaryCloud } from '../logic/firebaseLicense';
import { ManagedLicenseRecord } from '../types/licensing';

interface FirebaseConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfigSaved: () => void;
  licenses?: ManagedLicenseRecord[];
}

export const FirebaseConfigModal: React.FC<FirebaseConfigModalProps> = ({
  isOpen,
  onClose,
  onConfigSaved,
  licenses = [],
}) => {
  const [rawJson, setRawJson] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [diagnostic, setDiagnostic] = useState<FirebaseConnectionDiagnostic>(() =>
    getLastConnectionDiagnostic()
  );
  const [isChecking, setIsChecking] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [copiedConfig, setCopiedConfig] = useState(false);
  const [mirrorStatuses, setMirrorStatuses] = useState<MirrorRuntimeStatus[]>(() =>
    getMirrorStatuses()
  );
  const [busyMirrorId, setBusyMirrorId] = useState<string | null>(null);
  const [localAdminActive, setLocalAdminActive] = useState(() => isLocalAdminBypassActive());

  const runCheck = async () => {
    setIsChecking(true);
    try {
      const res = await verifyFirestoreConnection();
      setDiagnostic(res);
    } finally {
      setIsChecking(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setMirrorStatuses(getMirrorStatuses());
    void runCheck();
    return subscribeMirrorStatusChanges(() => {
      setMirrorStatuses(getMirrorStatuses());
    });
  }, [isOpen]);

  if (!isOpen) return null;

  const currentConfig = getCurrentFirebaseConfig();
  const hostname =
    diagnostic.hostname || (typeof window !== 'undefined' ? window.location.hostname : '');

  const handleCopyDomain = () => {
    if (!hostname || typeof navigator === 'undefined' || !navigator.clipboard) return;
    navigator.clipboard.writeText(hostname).then(() => {
      setCopiedDomain(true);
      setTimeout(() => setCopiedDomain(false), 2000);
    });
  };

  const handleCopyActiveConfig = () => {
    if (!currentConfig || typeof navigator === 'undefined' || !navigator.clipboard) return;
    navigator.clipboard.writeText(JSON.stringify(currentConfig, null, 2)).then(() => {
      setCopiedConfig(true);
      setTimeout(() => setCopiedConfig(false), 2000);
    });
  };

  const handleSaveJson = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const parsed = JSON.parse(rawJson.trim());
      if (!parsed.projectId || !parsed.apiKey) {
        throw new Error('JSON должен содержать поля projectId и apiKey.');
      }
      saveCustomFirebaseConfig({
        projectId: parsed.projectId,
        apiKey: parsed.apiKey,
        appId: parsed.appId || `${parsed.projectId}-app`,
        authDomain: parsed.authDomain || `${parsed.projectId}.firebaseapp.com`,
        firestoreDatabaseId: parsed.firestoreDatabaseId,
        storageBucket: parsed.storageBucket,
      });
      setSuccessMsg('Конфигурация Firebase успешно сохранена и подключена!');
      onConfigSaved();
      void runCheck();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Некорректный JSON конфигурации.');
    }
  };

  const handleSwitchPrimaryToSubtleGrove = () => {
    const subtle = BUILT_IN_MIRROR_TARGETS.find((t) => t.id === 'subtle_grove_legacy');
    if (!subtle) return;
    setErrorMsg(null);
    saveCustomFirebaseConfig(subtle.config);
    setSuccessMsg(
      'Основная база переключена на исходный проект subtle-grove-94cnq! Выполните вход через Google для управления ключами.'
    );
    setMirrorStatuses(getMirrorStatuses());
    onConfigSaved();
    void runCheck();
  };

  const handleResetToLocal = () => {
    clearCustomFirebaseConfig();
    setSuccessMsg('Переключено в локальный автономный режим.');
    setDiagnostic(getLastConnectionDiagnostic());
    setMirrorStatuses(getMirrorStatuses());
    onConfigSaved();
  };

  const handleRestoreDefaultHub = () => {
    setErrorMsg(null);
    const restored = resetToDefaultFirebaseConfig();
    setSuccessMsg(
      restored
        ? 'Основная база возвращена к стандартной базе Единого Центра.'
        : 'Сброшена пользовательская конфигурация Firebase.'
    );
    setMirrorStatuses(getMirrorStatuses());
    onConfigSaved();
    void runCheck();
  };

  const handleMirrorSignIn = async (mirrorId: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyMirrorId(mirrorId);
    try {
      const user = await signInMirrorWithGoogle(mirrorId);
      setSuccessMsg(`Зеркало подключено под аккаунтом ${user.email}. Теперь изменения синхронизируются автоматически.`);
    } catch (err) {
      const details = getGoogleAuthErrorDetails(err);
      setErrorMsg(details.message);
    } finally {
      setBusyMirrorId(null);
    }
  };

  const handlePushToMirror = async (mirrorId: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyMirrorId(mirrorId);
    try {
      const { uploaded } = await pushLicensesToMirror(mirrorId, licenses);
      setSuccessMsg(`Выгружено ключей в зеркальную базу: ${uploaded}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка выгрузки ключей в зеркало.');
    } finally {
      setBusyMirrorId(null);
    }
  };

  const handlePullFromMirror = async (mirrorId: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusyMirrorId(mirrorId);
    try {
      const pulled = await pullLicensesFromMirror(mirrorId);
      if (pulled.length === 0) {
        setSuccessMsg('В выбранной базе пока нет ключей для импорта.');
        return;
      }
      const { imported } = await importLicensesIntoPrimaryCloud(pulled);
      setSuccessMsg(`Импортировано ключей в Единый Центр: ${imported}.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Ошибка импорта. Убедитесь, что выполнен вход администратора и в основной базе, и в зеркале.'
      );
    } finally {
      setBusyMirrorId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90"
      role="dialog"
      aria-modal="true"
      aria-labelledby="firebase-config-title"
      data-testid="firebase-config-modal"
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto text-xs">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Cloud className="w-5 h-5 text-sky-400" />
            <div>
              <h3 id="firebase-config-title" className="text-sm font-bold text-white">
                Статус подключения к Firebase и зеркалирование баз
              </h3>
              <p className="text-[11px] text-slate-400">
                Единый Центр + автоматическая синхронизация в subtle-grove-94cnq и TGU-lock
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно настроек Firebase"
            className="text-slate-400 hover:text-white cursor-pointer p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Текущий статус основной базы */}
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-slate-400">Основная база Центра:</span>
            {isFirebaseConfigured ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-400 font-bold break-all">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{FIREBASE_PROJECT_ID}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-amber-400 font-bold">
                <HardDrive className="w-3.5 h-3.5 shrink-0" />
                <span>Локальный автономный режим (localStorage)</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-900">
            <span className="text-slate-400">Синхронизация Firestore:</span>
            <div className="flex items-center gap-2">
              {diagnostic.status === 'connected' ? (
                <span className="text-emerald-400 font-semibold">Активна (без ошибок прав)</span>
              ) : diagnostic.status === 'permission-denied' ? (
                <span className="text-rose-400 font-semibold flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Нет прав (permission-denied)</span>
                </span>
              ) : diagnostic.status === 'offline' ? (
                <span className="text-amber-300 font-semibold">Офлайн (работает кеш)</span>
              ) : (
                <span className="text-slate-400">
                  {diagnostic.configured ? 'Проверка...' : 'Не настроено'}
                </span>
              )}
              <button
                type="button"
                onClick={runCheck}
                disabled={isChecking}
                aria-label="Проверить подключение к Firestore"
                className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${isChecking ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="text-[11px] text-slate-400 bg-slate-900/60 border border-slate-800/80 rounded-lg px-2.5 py-1.5">
            {diagnostic.message}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-1.5 sm:gap-2 pt-1.5 border-t border-slate-900">
            <span className="text-slate-400 shrink-0">Администраторы (Google Auth):</span>
            <div className="sm:text-right font-mono text-[11px] text-sky-300 min-w-0 break-all space-y-0.5">
              {ADMIN_EMAILS.map((email) => (
                <div key={email}>{email}</div>
              ))}
            </div>
          </div>

          {FIREBASE_PROJECT_ID !== 'subtle-grove-94cnq' ? (
            <div className="pt-2 border-t border-slate-900 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">
                Хотите работать напрямую в исходной базе <code className="text-sky-300">subtle-grove-94cnq</code>?
              </span>
              <button
                type="button"
                onClick={handleSwitchPrimaryToSubtleGrove}
                className="px-2.5 py-1 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/30 text-sky-300 text-[11px] font-semibold cursor-pointer"
              >
                Переключить основную базу на subtle-grove-94cnq
              </button>
            </div>
          ) : (
            hasCustomFirebaseOverride() && (
              <div className="pt-2 border-t border-slate-900 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">
                  Активна переключённая база <code className="text-sky-300">{FIREBASE_PROJECT_ID}</code>.
                </span>
                <button
                  type="button"
                  onClick={handleRestoreDefaultHub}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-semibold cursor-pointer"
                >
                  Вернуть базу Единого Центра
                </button>
              </div>
            )
          )}

          <div className="pt-2 border-t border-slate-900 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-white">Локальный режим администратора (обход Google Auth)</div>
              <div className="text-[10px] text-slate-400">Помогает при ошибках Google Auth (auth/permission-denied-on-the-service)</div>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = !localAdminActive;
                setLocalAdminActive(next);
                setLocalAdminBypassActive(next);
                setSuccessMsg(next ? 'Локальный режим администратора включен! Права админа активированы.' : 'Локальный режим администратора выключен.');
                onConfigSaved();
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${localAdminActive ? 'bg-emerald-600 hover:bg-emerald-500 text-white' : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'}`}
            >
              {localAdminActive ? 'Админ-режим ВКЛ (Выключить)' : 'Включить админ-режим'}
            </button>
          </div>

          <div className="pt-2 border-t border-slate-900 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-white">Онлайн вход в Google (через редирект)</div>
              <div className="text-[10px] text-slate-400">Надежный онлайн-доступ без блокировки всплывающих окон</div>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await signInAdminWithGoogleRedirect();
                } catch (err) {
                  setErrorMsg(err instanceof Error ? err.message : 'Ошибка редиректа входа');
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold text-xs cursor-pointer inline-flex items-center gap-1.5"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Войти через Google (Online Redirect)</span>
            </button>
          </div>
        </div>

        {/* Вариант 2: Межпроектная синхронизация в существующие базы 3 приложений */}
        {mirrorStatuses.length > 0 && (
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-white flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-emerald-400" />
                <span>Зеркалирование ключей в базы 3 приложений (Вариант 2)</span>
              </div>
              <span className="text-[10px] text-slate-400">
                Авто-копирование при создании и правке
              </span>
            </div>

            <div className="space-y-2.5">
              {mirrorStatuses.map((m) => (
                <div
                  key={m.id}
                  className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-white">{m.label}</div>
                      <div className="text-[10px] text-slate-400">
                        Приложения: <span className="text-sky-300">{m.appsLabel}</span> • Проект:{' '}
                        <code className="text-slate-300">{m.projectId}</code>
                      </div>
                    </div>

                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={m.enabled}
                        onChange={(e) => setMirrorTargetEnabled(m.id, e.target.checked)}
                        className="rounded border-slate-700 bg-slate-950 text-emerald-500"
                      />
                      <span>Авто-синк</span>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
                    <div className="text-[11px]">
                      {m.isAdminSignedIn ? (
                        <span className="text-emerald-400 font-medium">
                          Подключено ({m.userEmail})
                        </span>
                      ) : m.userEmail ? (
                        <span className="text-amber-300">
                          {m.userEmail} (нет прав админа)
                        </span>
                      ) : (
                        <span className="text-amber-300">
                          Требуется вход через Google для записи в эту базу
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <a
                        href={m.authSettingsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`Открыть Authorized Domains для ${m.projectId}`}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-[10px]"
                      >
                        <span>Auth Domains</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                      {m.userEmail ? (
                        <>
                          <button
                            type="button"
                            disabled={busyMirrorId === m.id || !m.isAdminSignedIn}
                            onClick={() => handlePullFromMirror(m.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] cursor-pointer disabled:opacity-40"
                          >
                            <DownloadCloud className="w-3 h-3 text-sky-400" />
                            <span>Импорт в Центр</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyMirrorId === m.id || !m.isAdminSignedIn}
                            onClick={() => handlePushToMirror(m.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] cursor-pointer disabled:opacity-40"
                          >
                            <UploadCloud className="w-3 h-3 text-emerald-400" />
                            <span>Выгрузить все</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => signOutMirror(m.id)}
                            aria-label={`Выйти из зеркала ${m.label}`}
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
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <LogIn className="w-3 h-3" />
                          <span>Войти Google в {m.projectId}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {m.lastError && (
                    <div className="text-[10px] text-rose-300 bg-rose-950/50 border border-rose-800/60 rounded-lg px-2 py-1">
                      {m.lastError}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Авторизованные домены и перенос конфигурации */}
        <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 space-y-2.5 text-slate-300">
          <div className="font-semibold text-white flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-sky-400" />
            <span>Авторизованные домены и единый конфиг для 3 GitHub-приложений:</span>
          </div>
          {hostname && (
            <div className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5">
              <span className="text-[11px] text-slate-400 truncate">
                Домен: <b className="font-mono text-sky-300">{hostname}</b>
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyDomain}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] cursor-pointer"
                >
                  {copiedDomain ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{copiedDomain ? 'Скопировано' : 'Копировать домен'}</span>
                </button>
                <a
                  href={FIREBASE_AUTH_SETTINGS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-600/20 hover:bg-sky-600/35 text-sky-300 text-[10px]"
                >
                  <span>Auth Domains</span>
                  <ExternalLink className="w-2.5 h-2.5" />
                </a>
              </div>
            </div>
          )}
          <div className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-300">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
            <span>
              Чтобы все 3 приложения (<code className="text-sky-300">teplofiz-lock</code>,{' '}
              <code className="text-sky-300">E-c-o-l-o-g-y-lock</code>,{' '}
              <code className="text-sky-300">TGU-lock</code>) проверяли ключи напрямую через этот Центр и не брали их из локальных баз, скопируйте конфиг ниже и подключите{' '}
              <code className="text-sky-300">initCentralLicenseHub(..., &#123; strictCentralOnly: true &#125;)</code>.
            </span>
          </div>
          {currentConfig && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleCopyActiveConfig}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-[11px] font-medium cursor-pointer"
              >
                {copiedConfig ? (
                  <Check className="w-3 h-3 text-emerald-400" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>
                  {copiedConfig
                    ? 'Конфиг скопирован!'
                    : 'Скопировать активный конфиг JSON для 3 приложений'}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Форма ручного подключения config JSON */}
        <form onSubmit={handleSaveJson} className="space-y-3">
          <div className="space-y-1">
            <label className="text-slate-300 font-medium block">
              Вставить произвольный firebase-applet-config.json:
            </label>
            <textarea
              rows={3}
              value={rawJson}
              onChange={(e) => setRawJson(e.target.value)}
              placeholder='{"projectId": "...", "apiKey": "...", "authDomain": "..."}'
              className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-white font-mono text-[11px] placeholder-slate-600 focus:outline-none focus:border-sky-500 resize-y"
            />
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

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
            {isFirebaseConfigured ? (
              <button
                type="button"
                onClick={handleResetToLocal}
                className="text-xs text-amber-400 hover:text-amber-300 hover:underline cursor-pointer"
              >
                Сбросить в локальный режим
              </button>
            ) : (
              <span />
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                Закрыть
              </button>
              <button
                type="submit"
                disabled={!rawJson.trim()}
                className="px-4 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold cursor-pointer disabled:opacity-40"
              >
                Сохранить и подключить
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
