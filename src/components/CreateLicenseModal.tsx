/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модальное окно выдачи единого ключа лицензии (UNI-...)
 */

import React, { useState } from 'react';
import {
  X,
  Plus,
  KeyRound,
  User,
  MessageCircle,
  Phone,
  Layers,
  Crown,
  Sparkles,
  Check,
  Zap,
} from 'lucide-react';
import {
  CALCULATION_DEFINITIONS,
  STANDARD_CALCULATION_KEYS,
  detectPresetFromCalculations,
  fullEnabledCalculations,
  getAllRegisteredApps,
  getPresetCalculations,
} from '../logic/appRegistry';
import { CreateUnifiedLicenseParams, EnabledCalculationsMap } from '../types/licensing';

interface CreateLicenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (params: CreateUnifiedLicenseParams) => Promise<void>;
}

export const CreateLicenseModal: React.FC<CreateLicenseModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
}) => {
  const [ownerName, setOwnerName] = useState('');
  const [telegram, setTelegram] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [calcs, setCalcs] = useState<EnabledCalculationsMap>(() => fullEnabledCalculations());
  const [masterApps, setMasterApps] = useState<string[]>([]);
  const [autoApproveChangeRequests, setAutoApproveChangeRequests] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const registeredApps = getAllRegisteredApps();
  const currentPreset = detectPresetFromCalculations(calcs);

  if (!isOpen) return null;

  const handleToggleCalc = (key: string) => {
    setCalcs((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleApplyPreset = (presetId: string) => {
    setCalcs(getPresetCalculations(presetId));
  };

  const handleToggleMasterApp = (appId: string) => {
    setMasterApps((prev) =>
      prev.includes(appId) ? prev.filter((a) => a !== appId) : [...prev, appId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!ownerName.trim()) {
      setErrorMsg('Укажите имя владельца или организации.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmit({
        ownerName: ownerName.trim(),
        telegram: telegram.trim(),
        phone: phone.trim(),
        notes: notes.trim(),
        enabledCalculations: calcs,
        masterApps,
        autoApproveChangeRequests,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка при создании лицензии.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-xl w-full p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-sky-500/20 text-sky-400 flex items-center justify-center">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Выдача нового единого ключа</h3>
              <p className="text-[11px] text-slate-400">Формат UNI-XXXX-XXXX-XXXX для всех приложений</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Данные владельца */}
          <div className="space-y-2">
            <div className="space-y-1">
              <label className="text-slate-300 font-medium block">
                ФИО владельца / Организация *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="Иванов Иван Иванович (БНТУ)"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-slate-300 font-medium block">
                  Telegram пользователя (@ник или t.me)
                </label>
                <input
                  type="text"
                  maxLength={64}
                  value={telegram}
                  onChange={(e) => setTelegram(e.target.value)}
                  placeholder="@username"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-slate-300 font-medium block">Телефон</label>
                <input
                  type="tel"
                  maxLength={32}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+375 29 123-45-67"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-slate-300 font-medium block">Заметки администратора</label>
              <input
                type="text"
                maxLength={300}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Особые условия, номер заказа или договор..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>

          {/* Выбор 5 расчётов + пресеты */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
              <div className="font-semibold text-slate-300 text-[11px] flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-sky-400" />
                <span>Права доступа к 5 расчётам:</span>
              </div>

              {/* Пресеты */}
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => handleApplyPreset('all')}
                  className={`text-[10px] px-2 py-0.5 rounded cursor-pointer ${
                    currentPreset === 'all'
                      ? 'bg-sky-600 text-white font-bold'
                      : 'bg-slate-900 text-slate-400 border border-slate-800'
                  }`}
                >
                  Все 5
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyPreset('thermophysics')}
                  className={`text-[10px] px-2 py-0.5 rounded cursor-pointer ${
                    currentPreset === 'thermophysics'
                      ? 'bg-sky-600 text-white font-bold'
                      : 'bg-slate-900 text-slate-400 border border-slate-800'
                  }`}
                >
                  Теплофизика
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyPreset('ecology')}
                  className={`text-[10px] px-2 py-0.5 rounded cursor-pointer ${
                    currentPreset === 'ecology'
                      ? 'bg-sky-600 text-white font-bold'
                      : 'bg-slate-900 text-slate-400 border border-slate-800'
                  }`}
                >
                  Экология
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyPreset('tgu')}
                  className={`text-[10px] px-2 py-0.5 rounded cursor-pointer ${
                    currentPreset === 'tgu'
                      ? 'bg-sky-600 text-white font-bold'
                      : 'bg-slate-900 text-slate-400 border border-slate-800'
                  }`}
                >
                  ТГУ
                </button>
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              {STANDARD_CALCULATION_KEYS.map((k) => {
                const def = CALCULATION_DEFINITIONS[k];
                const checked = Boolean(calcs[k]);
                return (
                  <label
                    key={k}
                    className={`flex items-center justify-between p-2 rounded-lg border cursor-pointer select-none transition ${
                      checked
                        ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
                        : 'bg-slate-900/60 border-slate-800 text-slate-400'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleCalc(k)}
                        className="rounded border-slate-700 bg-slate-900 text-emerald-500"
                      />
                      <div>
                        <div className="font-semibold text-white leading-tight">{def.label}</div>
                        <div className="text-[10px] text-slate-400">{def.description}</div>
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Мастер-лицензия по приложениям */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-1.5">
            <div className="font-semibold text-slate-300 text-[11px] flex items-center gap-1.5">
              <Crown className="w-3.5 h-3.5 text-amber-400" />
              <span>Назначить мастер-лицензией (без ограничений по количеству):</span>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {registeredApps.map((app) => {
                const isMaster = masterApps.includes(app.id);
                return (
                  <label
                    key={app.id}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border cursor-pointer select-none text-xs transition ${
                      isMaster
                        ? 'bg-amber-950/40 border-amber-500/50 text-amber-200 font-semibold'
                        : 'bg-slate-900 border-slate-800 text-slate-400'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isMaster}
                      onChange={() => handleToggleMasterApp(app.id)}
                      className="rounded border-slate-700 bg-slate-900 text-amber-500"
                    />
                    <span>{app.shortTitle}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Автоматический ответ на Запрос на изменение */}
          <label
            className={`flex items-start gap-2.5 p-3 rounded-xl border cursor-pointer select-none transition ${
              autoApproveChangeRequests
                ? 'bg-teal-950/35 border-teal-500/50 text-teal-100'
                : 'bg-slate-950/70 border-slate-800 text-slate-300'
            }`}
          >
            <input
              type="checkbox"
              checked={autoApproveChangeRequests}
              onChange={(e) => setAutoApproveChangeRequests(e.target.checked)}
              className="mt-0.5 rounded border-slate-700 bg-slate-900 text-teal-500"
            />
            <div className="space-y-0.5">
              <div className="font-semibold text-white flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-teal-400" />
                <span>Автоматический ответ на «Запрос на изменение»</span>
              </div>
              <div className="text-[11px] text-slate-400 leading-snug">
                Заявки этого пользователя будут одобряться автоматически сразу при отправке.
              </div>
            </div>
          </label>

          {errorMsg && (
            <div className="bg-rose-950/60 border border-rose-700 px-3 py-2 rounded-xl text-rose-200 text-xs">
              {errorMsg}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isSubmitting ? 'Генерация...' : 'Создать и выдать ключ'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
