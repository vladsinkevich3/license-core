/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модальное окно редактирования существующей лицензии
 */

import React, { useEffect, useState } from 'react';
import {
  X,
  Save,
  KeyRound,
  User,
  MessageCircle,
  Phone,
  Layers,
  Crown,
  Lock,
  Unlock,
  Check,
  Zap,
} from 'lucide-react';
import { ManagedLicenseRecord, EnabledCalculationsMap } from '../types/licensing';
import {
  CALCULATION_DEFINITIONS,
  STANDARD_CALCULATION_KEYS,
  detectPresetFromCalculations,
  getAllRegisteredApps,
  getPresetCalculations,
  normalizeEnabledCalculations,
} from '../logic/appRegistry';

interface EditLicenseModalProps {
  license: ManagedLicenseRecord | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (
    keyHash: string,
    params: {
      ownerName: string;
      telegram?: string;
      phone?: string;
      notes?: string;
      enabledCalculations: EnabledCalculationsMap;
      autoApproveChangeRequests?: boolean;
    }
  ) => Promise<void>;
  onToggleMasterForApp: (keyHash: string, appId: string, makeMaster: boolean) => void;
}

export const EditLicenseModal: React.FC<EditLicenseModalProps> = ({
  license,
  isOpen,
  onClose,
  onSave,
  onToggleMasterForApp,
}) => {
  const [ownerName, setOwnerName] = useState(license?.ownerName || '');
  const [telegram, setTelegram] = useState(license?.telegram || '');
  const [phone, setPhone] = useState(license?.phone || '');
  const [notes, setNotes] = useState(license?.notes || '');
  const [calcs, setCalcs] = useState<EnabledCalculationsMap>(() =>
    normalizeEnabledCalculations(license?.enabledCalculations)
  );
  const [autoApproveChangeRequests, setAutoApproveChangeRequests] = useState<boolean>(
    Boolean(license?.autoApproveChangeRequests)
  );
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!license || !isOpen) return;
    setOwnerName(license.ownerName || '');
    setTelegram(license.telegram || '');
    setPhone(license.phone || '');
    setNotes(license.notes || '');
    setCalcs(normalizeEnabledCalculations(license.enabledCalculations));
    setAutoApproveChangeRequests(Boolean(license.autoApproveChangeRequests));
    setErrorMsg(null);
  }, [license, isOpen]);

  if (!isOpen || !license) return null;

  const registeredApps = getAllRegisteredApps();
  const currentPreset = detectPresetFromCalculations(calcs);

  const handleToggleCalc = (key: string) => {
    setCalcs((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleApplyPreset = (presetId: string) => {
    setCalcs(getPresetCalculations(presetId));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!ownerName.trim()) {
      setErrorMsg('Укажите имя владельца.');
      return;
    }

    setIsSaving(true);
    try {
      await onSave(license.keyHash, {
        ownerName: ownerName.trim(),
        telegram: telegram.trim(),
        phone: phone.trim(),
        notes: notes.trim(),
        enabledCalculations: calcs,
        autoApproveChangeRequests,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка сохранения лицензии.');
    } finally {
      setIsSaving(false);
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
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs sm:text-sm font-bold text-sky-400 bg-slate-950 px-2 py-0.5 rounded border border-slate-800">
                {license.keyCode}
              </span>
              <span className="text-xs text-slate-400">Редактирование</span>
            </div>
            <div className="text-[11px] text-slate-400 font-mono">хеш: {license.keyHash}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Поля владельца */}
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
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-slate-300 font-medium block">Telegram пользователя</label>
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
                placeholder="Заметки..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>

          {/* 5 расчётов + пресеты */}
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
              <span>Мастер-статус по приложениям:</span>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {registeredApps.map((app) => {
                const isMaster = license.masterApps?.includes(app.id);
                return (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => onToggleMasterForApp(license.keyHash, app.id, !isMaster)}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition ${
                      isMaster
                        ? 'bg-amber-950/50 border-amber-500/60 text-amber-200 font-bold'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Crown className="w-3.5 h-3.5" />
                    <span>{app.shortTitle}</span>
                    <span className="text-[10px] ml-1">{isMaster ? '(мастер)' : ''}</span>
                  </button>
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
                При включении заявки этого пользователя будут одобряться автоматически, а фиксация варианта — сниматься сразу после отправки.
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
              disabled={isSaving}
              className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Сохранение...' : 'Сохранить изменения'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
