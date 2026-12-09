/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Диалог статуса и конфигурации Firebase (Firestore + Google Auth)
 */

import React, { useState } from 'react';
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
} from 'lucide-react';
import {
  ADMIN_EMAILS,
  FIREBASE_PROJECT_ID,
  isFirebaseConfigured,
  saveCustomFirebaseConfig,
  clearCustomFirebaseConfig,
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
  if (!isOpen) return null;

  const [rawJson, setRawJson] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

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
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Некорректный JSON конфигурации.');
    }
  };

  const handleResetToLocal = () => {
    clearCustomFirebaseConfig();
    setSuccessMsg('Переключено в локальный автономный режим.');
    onConfigSaved();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto text-xs">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Cloud className="w-5 h-5 text-sky-400" />
            <div>
              <h3 className="text-sm font-bold text-white">Статус подключения к Firebase</h3>
              <p className="text-[11px] text-slate-400">Firestore Database + Google Authentication</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Текущий статус */}
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2">
          <div className="flex items-center justify-between">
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

          <div className="flex items-start justify-between gap-2 pt-1 border-t border-slate-900">
            <span className="text-slate-400">Администраторы (Google Auth):</span>
            <div className="text-right font-mono text-[11px] text-sky-300">
              {ADMIN_EMAILS.map((email) => (
                <div key={email}>{email}</div>
              ))}
            </div>
          </div>
        </div>

        {/* Инструкция по авторизации */}
        <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 space-y-1.5 text-slate-300">
          <div className="font-semibold text-white flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
            <span>Требование прав администратора:</span>
          </div>
          <p className="leading-relaxed">
            Для редактирования облачного реестра в Firestore выполните вход через Google с одного
            из разрешённых email: <b className="text-sky-300">vladsinkevich3@gmail.com</b> или{' '}
            <b className="text-sky-300">vladautodesk2024@gmail.com</b>. В локальном режиме все
            функции доступны без входа.
          </p>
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
