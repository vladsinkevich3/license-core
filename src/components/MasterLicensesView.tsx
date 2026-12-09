/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Раздел «Мастер-лицензии»:
 * - Выбор до 3 независимых мастер-лицензий отдельно для каждого приложения
 * - Поддержка встроенных (Теплофизика, Экология, ТГУ) и добавленных с GitHub приложений
 * - Явное отображение назначенных ключей и строгий контроль лимита (≤ 3 на приложение)
 */

import React, { useMemo, useState } from 'react';
import {
  Crown,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  KeyRound,
  ExternalLink,
  ShieldAlert,
  Copy,
  Check,
  Sparkles,
} from 'lucide-react';
import { GithubIcon } from './GithubIcon';
import { ManagedLicenseRecord, RegisteredApp } from '../types/licensing';
import {
  MAX_MASTER_KEYS_PER_APP,
  getAllRegisteredApps,
  isMasterForApp,
} from '../logic/appRegistry';

interface MasterLicensesViewProps {
  licenses: ManagedLicenseRecord[];
  onToggleMasterForApp: (
    keyHash: string,
    appId: string,
    makeMaster: boolean
  ) => void;
}

export const MasterLicensesView: React.FC<MasterLicensesViewProps> = ({
  licenses,
  onToggleMasterForApp,
}) => {
  const registeredApps = useMemo(() => getAllRegisteredApps(), []);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [selectedKeyToAdd, setSelectedKeyToAdd] = useState<Record<string, string>>({});

  const handleCopy = (code: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(code).then(() => {
        setCopiedKey(code);
        setTimeout(() => setCopiedKey(null), 2000);
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Информационный баннер о мастер-лицензиях */}
      <div className="bg-gradient-to-r from-amber-950/40 via-slate-900 to-indigo-950/40 border border-amber-500/30 rounded-2xl p-4 sm:p-5">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
            <Crown className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-sm sm:text-base font-bold text-white">
              Независимые мастер-лицензии (до 3 на каждое приложение)
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed max-w-3xl">
              Мастер-лицензия открывает в выбранном приложении полный доступ ко всем вариантам и
              расчётам <b>без привязки к одному шифру или ограничений</b>. Для каждого приложения
              (включая новые подключённые с GitHub) можно назначить до 3 отдельных мастер-ключей.
            </p>
          </div>
        </div>
      </div>

      {/* Список приложений с их мастер-лицензиями */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {registeredApps.map((app) => {
          // Мастер-лицензии для этого приложения
          const appMasterLicenses = licenses.filter((r) =>
            isMasterForApp(r.masterApps, app.id, r.isMaster, r.subject)
          );
          const slotsUsed = appMasterLicenses.length;
          const slotsRemaining = MAX_MASTER_KEYS_PER_APP - slotsUsed;
          const isFull = slotsRemaining <= 0;

          // Доступные для добавления ключи (активные, не в архиве и ещё не мастера для этого приложения)
          const availableKeys = licenses.filter(
            (r) =>
              r.active &&
              !r.archived &&
              !isMasterForApp(r.masterApps, app.id, r.isMaster, r.subject)
          );

          const currentSelectedHash = selectedKeyToAdd[app.id] || '';

          const handleAddMaster = () => {
            if (!currentSelectedHash) return;
            onToggleMasterForApp(currentSelectedHash, app.id, true);
            setSelectedKeyToAdd((prev) => ({ ...prev, [app.id]: '' }));
          };

          return (
            <div
              key={app.id}
              className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col justify-between shadow-sm space-y-4"
            >
              {/* Заголовок приложения */}
              <div>
                <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-white truncate">{app.title}</h3>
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
                    <p className="text-[11px] text-slate-400 font-mono truncate">ID: {app.id}</p>
                  </div>

                  {/* Счётчик слотов */}
                  <div className="text-right shrink-0">
                    <div
                      className={`inline-flex items-center gap-1 text-xs font-bold px-2 py-1 rounded-lg border ${
                        slotsUsed > 0
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                          : 'bg-slate-800 text-slate-400 border-slate-700'
                      }`}
                    >
                      <Crown className="w-3.5 h-3.5" />
                      <span>
                        {slotsUsed} / {MAX_MASTER_KEYS_PER_APP}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Репозиторий GitHub */}
                {app.githubRepo && (
                  <div className="pt-2 text-[11px] flex items-center gap-1.5 text-slate-400">
                    <GithubIcon className="w-3 h-3 text-slate-500" />
                    <a
                      href={app.githubUrl || `https://github.com/${app.githubRepo}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sky-400 hover:text-sky-300 hover:underline truncate"
                    >
                      {app.githubRepo}
                    </a>
                  </div>
                )}
              </div>

              {/* Список текущих мастер-ключей приложения */}
              <div className="space-y-2 flex-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Назначенные мастер-ключи ({slotsUsed} из {MAX_MASTER_KEYS_PER_APP}):
                </div>

                {appMasterLicenses.length === 0 ? (
                  <div className="bg-slate-950/60 border border-dashed border-slate-800 rounded-xl p-4 text-center text-xs text-slate-500">
                    Мастер-лицензии для этого приложения ещё не назначены.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {appMasterLicenses.map((rec) => {
                      const isCopied = copiedKey === rec.keyCode;
                      return (
                        <div
                          key={rec.keyHash}
                          className="bg-slate-950 border border-amber-500/30 rounded-xl p-3 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5 font-mono text-white font-bold">
                              <span>{rec.keyCode}</span>
                              <button
                                type="button"
                                onClick={() => handleCopy(rec.keyCode)}
                                className="p-0.5 text-slate-400 hover:text-white"
                                title="Скопировать"
                              >
                                {isCopied ? (
                                  <Check className="w-3 h-3 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                            </div>
                            <div className="text-[11px] text-slate-300 truncate">
                              {rec.ownerName}{' '}
                              {rec.telegram ? (
                                <span className="text-sky-400 font-mono">({rec.telegram})</span>
                              ) : null}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => onToggleMasterForApp(rec.keyHash, app.id, false)}
                            title="Снять статус мастер-лицензии для этого приложения"
                            className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-950/60 text-slate-400 hover:text-rose-400 border border-slate-800 transition cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Назначение нового мастер-ключа */}
              <div className="pt-2 border-t border-slate-800/80 space-y-2">
                {isFull ? (
                  <div className="bg-amber-950/30 border border-amber-500/30 rounded-xl p-2.5 text-[11px] text-amber-200 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>Лимит исчерпан: 3 из 3 мастер-лицензий уже назначены.</span>
                  </div>
                ) : availableKeys.length === 0 ? (
                  <div className="text-[11px] text-slate-500 italic">
                    Нет доступных свободных ключей для назначения.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label className="text-[11px] text-slate-400 block font-medium">
                      Назначить ещё один ключ мастером (осталось слотов: {slotsRemaining}):
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <select
                        value={currentSelectedHash}
                        onChange={(e) =>
                          setSelectedKeyToAdd((prev) => ({
                            ...prev,
                            [app.id]: e.target.value,
                          }))
                        }
                        className="w-full min-w-0 sm:flex-1 bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500 truncate"
                      >
                        <option value="">Выберите ключ из реестра...</option>
                        {availableKeys.map((r) => (
                          <option key={r.keyHash} value={r.keyHash}>
                            {r.keyCode} — {r.ownerName}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!currentSelectedHash}
                        onClick={handleAddMaster}
                        className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition cursor-pointer disabled:opacity-40 shrink-0 flex items-center justify-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Назначить</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
