/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Диалог статуса и конфигурации Firebase (Firestore + Google Auth)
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
} from 'lucide-react';
import {
  ADMIN_EMAILS,
  FIREBASE_AUTH_SETTINGS_URL,
  FIREBASE_PROJECT_ID,
  FirebaseConnectionDiagnostic,
  getCurrentFirebaseConfig,
  getLastConnectionDiagnostic,
  isFirebaseConfigured,
  saveCustomFirebaseConfig,
  clearCustomFirebaseConfig,
  verifyFirestoreConnection,
} from '../firebase';

interface FirebaseConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfigSaved: () => void;
}

export const FirebaseConfigModal: React.FC<FirebaseConfigModalProps> = ({
  isOpen,
  onClose,
  onConfigSaved,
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
    void runCheck();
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

  const handleResetToLocal = () => {
    clearCustomFirebaseConfig();
    setSuccessMsg('Переключено в локальный автономный режим.');
    setDiagnostic(getLastConnectionDiagnostic());
    onConfigSaved();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="firebase-config-title"
      data-testid="firebase-config-modal"
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto text-xs">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Cloud className="w-5 h-5 text-sky-400" />
            <div>
              <h3 id="firebase-config-title" className="text-sm font-bold text-white">
                Статус подключения к Firebase
              </h3>
              <p className="text-[11px] text-slate-400">Firestore Database + Google Authentication</p>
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

        {/* Текущий статус и живая проверка */}
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-400">Режим работы:</span>
            {isFirebaseConfigured ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-400 font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Облачный проект ({FIREBASE_PROJECT_ID})</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-amber-400 font-bold">
                <HardDrive className="w-3.5 h-3.5" />
                <span>Локальный автономный режим (localStorage)</span>
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-900">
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

          <div className="flex items-start justify-between gap-2 pt-1.5 border-t border-slate-900">
            <span className="text-slate-400">Администраторы (Google Auth):</span>
            <div className="text-right font-mono text-[11px] text-sky-300">
              {ADMIN_EMAILS.map((email) => (
                <div key={email}>{email}</div>
              ))}
            </div>
          </div>
        </div>

        {/* Авторизованные домены и перенос конфигурации в 3 GitHub-приложения */}
        <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 space-y-2.5 text-slate-300">
          <div className="font-semibold text-white flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-sky-400" />
            <span>Авторизованные домены и единый проект для 3 GitHub-приложений:</span>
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
              Чтобы все 3 приложения с GitHub (<code className="text-sky-300">teplofiz-lock</code>,{' '}
              <code className="text-sky-300">E-c-o-l-o-g-y-lock</code>,{' '}
              <code className="text-sky-300">TGU-lock</code>) мгновенно синхронизировали лицензии,
              подключите один и тот же <code className="text-sky-300">firebase-applet-config.json</code>{' '}
              и добавьте домены (<code className="text-sky-300">vladsinkevich3.github.io</code>,{' '}
              <code className="text-sky-300">localhost</code>) в Authorized Domains.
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
              Вставить firebase-applet-config.json или credentials:
            </label>
            <textarea
              rows={4}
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
