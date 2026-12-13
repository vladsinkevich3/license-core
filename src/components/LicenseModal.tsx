/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модальное окно управления лицензиями и активации ключей (Cloudflare D1)
 * с отображением статуса фиксации расчёта и закреплённого шифра/параметров.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  KeyRound,
  CheckCircle2,
  AlertTriangle,
  X,
  Lock,
  Unlock,
  RotateCcw,
  Layers,
  Building,
  Eye,
  EyeOff,
  Crown,
  MessageSquarePlus,
} from 'lucide-react';
import {
  ActivationResult,
  CALCULATION_DEFINITIONS,
  CURRENT_APP_SUBJECT,
  LicenseScope,
  LicenseStatus,
  LicenseSubject,
  SUBJECTS_INFO,
  StandardCalculationKey,
  clearAllLicenses,
  clearLicense,
  getAnyActiveSessionForSubject,
  getAppById,
  getLicenseStatus,
  getLockedStateForSubject,
  isMasterLicenseActive,
  subjectToAppId,
  subscribeLicenseChanges,
} from '../logic/license';
import {
  activateLicenseWithCloud,
  subscribeActiveLicenseCloud,
} from '../logic/cloudflareLicense';

interface LicenseModalProps {
  isOpen: boolean;
  subject?: LicenseSubject;
  initialScope?: LicenseScope;
  onClose: () => void;
  onSuccess?: (scope: LicenseScope, result: ActivationResult) => void;
  onOpenChangeRequest?: () => void;
}

function getAppSpecificCopy(subject: LicenseSubject, scope: LicenseScope) {
  if (subject === 'tgu') {
    return {
      tab1: 'Расчёт ТГУ',
      tab2: '',
      masterTitle: 'Мастер-лицензия ТГУ активна (без ограничений)',
      masterDesc:
        'Открыты все 47 вариантов топлива (00–46), все котлы, расчёт, векторные чертежи, печать и экспорт Word (.docx) без фиксации варианта.',
      activeTitle: 'Единый ключ ТГУ активен',
      activeDesc:
        'Один ключ открывает расчёты котлоагрегата, чертежи и отчёт Word (.docx). После нажатия «Рассчитать» выбранный вариант закрепляется за этим ключом.',
      demoTitle: 'Демо-режим ТГУ (ознакомительный вариант)',
      demoDesc:
        'Для полного доступа к выбору любого из 47 вариантов (00–46), расчётам, чертежам и отчётам введите лицензионный ключ, выданный администратором.',
      rightBannerNeedKey: 'Нужен ключ ТГУ',
      features: [
        'Все 47 вариантов топлив (угли, мазуты, природные газы)',
        'Полный каталог котлов (ДКВР, Е/ГМ, КЕ, ДЕ, КВ-ГМ, КВ-ТС)',
        'Подробный тепловой расчёт, экономайзер ВЭ ВТИ, ТДМ, ВПУ и ТЭП',
        'Чертежи, печать пояснительной записки (PDF) и отчёт Word (.docx)',
      ],
      placeholder: 'Например: UNI-XXXX-XXXX-XXXX или TGU-XXXX-XXXX-XXXX',
    };
  }

  if (subject === 'ecology') {
    return {
      tab1: '1. Выбросы',
      tab2: '2. Рассеивание / Экономика',
      masterTitle: 'Мастер-лицензия Экологии активна (без ограничений)',
      masterDesc:
        'Открыты расчёты выбросов, рассеивания и экономики без фиксации исходного шифра.',
      activeTitle:
        scope === 'basement'
          ? 'Лицензия активна: 2. Рассеивание / Экономика'
          : 'Лицензия активна: 1. Выбросы',
      activeDesc:
        'После нажатия кнопки расчёта выбранные параметры закрепляются за вашим ключом. Изменить их можно только через заявку администратору.',
      demoTitle: scope === 'basement' ? 'Раздел закрыт (Экономика / Рассеивание)' : 'Демо-режим Экологии',
      demoDesc:
        scope === 'basement'
          ? 'Дополнительный модуль открывается ключом с правом «ЭКО: Рассеивание» или единым ключом (UNI-...).'
          : 'Для снятия ограничений демо-режима и экспорта полных расчётов введите лицензионный ключ.',
      rightBannerNeedKey: 'Нужен ключ Экологии',
      features: [
        'Инвентаризация выбросов котельных (SO₂, NOx, CO, зола/сажа)',
        'Моделирование рассеивания, нормативы ПДВ и экономика ущерба',
        'Автоматическая облачная синхронизация прав доступа и фиксации расчёта',
      ],
      placeholder:
        scope === 'basement'
          ? 'Например: UNI-XXXX-XXXX-XXXX или ECO-B-XXXX-XXXX-XXXX'
          : 'Например: UNI-XXXX-XXXX-XXXX или ECO-C-XXXX-XXXX-XXXX',
    };
  }

  return {
    tab1: '1. Шифр (Ограждения)',
    tab2: '2. Подвал / Полы',
    masterTitle: 'Мастер-лицензия Теплофизики активна (без ограничений)',
    masterDesc:
      'Открыты все конструкции, шифры, модуль подвала и полов, печать и отчёты Excel/Word без фиксации варианта.',
    activeTitle:
      scope === 'basement'
        ? 'Лицензия активна: 2. Подвал и полы по грунту'
        : 'Лицензия активна: 1. Основной расчёт (Шифр)',
    activeDesc:
      'После нажатия «Рассчитать» шифр или параметры подвала фиксируются за вашим ключом. Повторный ввод ключа восстанавливает этот расчёт.',
    demoTitle: scope === 'basement' ? 'Раздел «Подвал» закрыт' : 'Демо-режим Теплофизики',
    demoDesc:
      scope === 'basement'
        ? 'Для доступа к расчёту подвала и полов по грунту введите ключ с правом «ТФ: Подвал/Полы» или единый ключ.'
        : 'Для работы со своим шифром, расчёта и полного экспорта введите лицензионный ключ.',
    rightBannerNeedKey: 'Нужен ключ Теплофизики',
    features: [
      'Теплотехнический расчёт наружных стен, покрытий, перекрытий и окон',
      'Расчёт теплопотерь подвала и полов по грунту по зонам',
      'Формирование ведомостей, графиков, PDF, Word (.docx) и Excel (.xlsx)',
    ],
    placeholder:
      scope === 'basement'
        ? 'Например: UNI-XXXX-XXXX-XXXX или B-XXXX-XXXX-XXXX'
        : 'Например: UNI-XXXX-XXXX-XXXX или C-XXXX-XXXX-XXXX',
  };
}

function formatSnapshotSummary(
  snapshot?: Record<string, unknown> | null,
  basementOverrides?: Record<string, unknown> | null
): string[] {
  const rows: string[] = [];
  if (snapshot && typeof snapshot === 'object') {
    const labelMap: Array<[string, string]> = [
      ['rawCipher', 'Шифр'],
      ['buildingType', 'Тип здания'],
      ['cityCode', 'Город'],
      ['cityId', 'Город'],
      ['floors', 'Этажность'],
      ['floorsCount', 'Этажность'],
      ['wallCode', 'Стена'],
      ['roofCode', 'Покрытие'],
      ['basementCode', 'Подвал'],
      ['insulationCode', 'Утеплитель'],
      ['windowCode', 'Окна'],
      ['fuelCode', 'Вариант топлива'],
      ['boilerId', 'Котлоагрегат'],
      ['fuelId', 'Топливо'],
      ['furnaceId', 'Топка'],
      ['collectorId', 'Золоуловитель'],
      ['loadRatio', 'Нагрузка β'],
      ['exitGasTempC', 'θух (°C)'],
      ['studentName', 'Студент'],
      ['groupName', 'Группа'],
    ];
    for (const [key, label] of labelMap) {
      const val = snapshot[key];
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        rows.push(`${label}: ${String(val)}`);
      }
      if (rows.length >= 6) break;
    }
  }
  if (basementOverrides && typeof basementOverrides === 'object') {
    const keys = Object.keys(basementOverrides).filter(
      (k) => basementOverrides[k] !== undefined && basementOverrides[k] !== null && String(basementOverrides[k]).trim() !== ''
    );
    if (keys.length > 0) {
      rows.push(`Доп. раздел (Подвал/Экономика): ${keys.length} парам. зафиксировано`);
    }
  }
  return rows;
}

export const LicenseModal: React.FC<LicenseModalProps> = ({
  isOpen,
  subject = CURRENT_APP_SUBJECT,
  initialScope = 'cipher',
  onClose,
  onSuccess,
  onOpenChangeRequest,
}) => {
  const [activeScope, setActiveScope] = useState<LicenseScope>(initialScope);
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus>(() =>
    getLicenseStatus(subject)
  );
  const [isMaster, setIsMaster] = useState<boolean>(() => isMasterLicenseActive(subject));
  const [lockedState, setLockedState] = useState(() => getLockedStateForSubject(subject));
  const [keyInput, setKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const subjectInfo = SUBJECTS_INFO[subject] || SUBJECTS_INFO.teplofiz;

  useEffect(() => {
    const syncLocal = () => {
      setLicenseStatus(getLicenseStatus(subject));
      setIsMaster(isMasterLicenseActive(subject));
      setLockedState(getLockedStateForSubject(subject));
    };
    syncLocal();
    const unsubscribeLocal = subscribeLicenseChanges(syncLocal);
    const unsubscribeCloud = subscribeActiveLicenseCloud(
      subject,
      () => syncLocal(),
      (reason) => {
        setErrorMessage(reason);
        syncLocal();
      }
    );
    return () => {
      unsubscribeLocal();
      unsubscribeCloud();
    };
  }, [subject]);

  useEffect(() => {
    if (!isOpen) return;
    setActiveScope(initialScope);
    setKeyInput('');
    setErrorMessage(null);
    setSuccessMessage(null);
    setLicenseStatus(getLicenseStatus(subject));
    setIsMaster(isMasterLicenseActive(subject));
    setLockedState(getLockedStateForSubject(subject));
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 50);
    return () => {
      window.clearTimeout(timer);
    };
  }, [isOpen, initialScope, subject]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isSubmitting, onClose]);

  useEffect(() => {
    setKeyInput('');
    setErrorMessage(null);
    setSuccessMessage(null);
    inputRef.current?.focus();
  }, [activeScope]);

  if (!isOpen) return null;

  const isSingleKey = subject === 'tgu';
  const copy = getAppSpecificCopy(subject, activeScope);
  const isCurrentActive = isSingleKey ? licenseStatus.cipher || licenseStatus.basement : licenseStatus[activeScope];
  const appId = subjectToAppId(subject);
  const activeSession = getAnyActiveSessionForSubject(subject);
  const appCalcKeys = getAppById(appId).calculationKeys;
  const snapshotLines = formatSnapshotSummary(
    lockedState.cipherSnapshot,
    lockedState.basementOverrides
  );

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setErrorMessage(null);
    setSuccessMessage(null);

    if (!keyInput.trim()) {
      setErrorMessage('Пожалуйста, введите ключ активации.');
      return;
    }

    setIsSubmitting(true);
    try {
      const targetScope = isSingleKey ? 'cipher' : activeScope;
      const res = await activateLicenseWithCloud(targetScope, keyInput, subject, appId);
      if (res.success) {
        setSuccessMessage(res.message);
        setKeyInput('');
        setLicenseStatus(getLicenseStatus(subject));
        setIsMaster(isMasterLicenseActive(subject));
        setLockedState(getLockedStateForSubject(subject));
        if (onSuccess) {
          onSuccess(targetScope, res);
        }
      } else {
        setErrorMessage(res.message);
      }
    } catch (err) {
      console.error('Ошибка активации:', err);
      setErrorMessage('Произошла ошибка при проверке ключа. Попробуйте ещё раз.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetCurrent = () => {
    if (isMaster || isSingleKey) {
      clearAllLicenses(subject);
      setLicenseStatus(getLicenseStatus(subject));
      setIsMaster(isMasterLicenseActive(subject));
      setLockedState(getLockedStateForSubject(subject));
      setSuccessMessage(
        isMaster
          ? 'Вы вышли из мастер-лицензии. Ограничения обычного режима восстановлены.'
          : 'Вы вышли из ключа. Ранее зафиксированный вариант расчёта остался привязан к этому ключу и восстановится при повторном вводе.'
      );
      setErrorMessage(null);
      return;
    }
    clearLicense(activeScope, subject);
    setLicenseStatus(getLicenseStatus(subject));
    setLockedState(getLockedStateForSubject(subject));
    setSuccessMessage(
      `Вы вышли из ключа «${activeScope === 'basement' ? copy.tab2 : copy.tab1}». Ранее зафиксированный расчёт остался привязан к этому ключу и восстановится при повторном вводе.`
    );
    setErrorMessage(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm print:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="license-modal-title"
      data-testid="license-modal"
    >
      <div
        className="fixed inset-0"
        onClick={() => {
          if (!isSubmitting) onClose();
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-lg bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-900/95">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400 shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h2 id="license-modal-title" className="text-sm sm:text-base font-bold text-white leading-tight">
                Управление доступом ({subjectInfo.label})
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {subject === 'tgu'
                  ? 'Подходит единый ключ (UNI-...) или ключ ТГУ (TGU-...)'
                  : subject === 'ecology'
                  ? 'Подходит единый ключ (UNI-...) или ключ Экологии (ECO-... / E...)'
                  : 'Подходит единый ключ (UNI-...) или ключи Теплофизики (C... / B...)'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Закрыть окно лицензий"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!isSingleKey && (
          <div className="flex border-b border-slate-800 bg-slate-950/50 p-1.5 gap-1.5">
            <button
              type="button"
              onClick={() => setActiveScope('cipher')}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-semibold transition cursor-pointer ${
                activeScope === 'cipher'
                  ? 'bg-orange-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Building className="w-3.5 h-3.5 shrink-0" />
              <span>{copy.tab1}</span>
              {licenseStatus.cipher ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveScope('basement')}
              className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-semibold transition cursor-pointer ${
                activeScope === 'basement'
                  ? 'bg-orange-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>{copy.tab2}</span>
              {licenseStatus.basement ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-rose-300 shrink-0" />
              )}
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div
            className={`flex items-start gap-3 p-3.5 rounded-xl border text-xs ${
              isMaster
                ? 'bg-amber-950/50 border-amber-400/50 text-amber-100'
                : isCurrentActive
                ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200'
                : !isSingleKey && activeScope === 'basement'
                ? 'bg-rose-950/40 border-rose-500/30 text-rose-200'
                : 'bg-amber-950/40 border-amber-500/30 text-amber-200'
            }`}
          >
            {isMaster ? (
              <Crown className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
            ) : isCurrentActive ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <Lock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <div className="font-bold text-sm">
                {isMaster ? copy.masterTitle : isCurrentActive ? copy.activeTitle : copy.demoTitle}
              </div>
              <p className="text-[11px] opacity-90 leading-relaxed">
                {isMaster ? copy.masterDesc : isCurrentActive ? copy.activeDesc : copy.demoDesc}
              </p>
            </div>
          </div>

          <div
            className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-[11px] ${
              isMaster || isCurrentActive
                ? 'bg-indigo-950/50 border-indigo-500/40 text-indigo-200'
                : 'bg-slate-950/70 border-slate-800 text-slate-400'
            }`}
          >
            <span className="flex items-center gap-2">
              {isMaster || isCurrentActive ? (
                <Unlock className={`w-3.5 h-3.5 shrink-0 ${isMaster ? 'text-amber-300' : 'text-indigo-400'}`} />
              ) : (
                <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              )}
              <span>Расчёты, чертежи, печать и экспорт ({subjectInfo.label}):</span>
            </span>
            <span
              className={`font-semibold shrink-0 ${
                isMaster ? 'text-amber-200' : isCurrentActive ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {isMaster ? 'ОТКРЫТО (мастер)' : isCurrentActive ? 'ОТКРЫТО' : copy.rightBannerNeedKey}
            </span>
          </div>

          {/* Панель фиксации шифра и сохранённых значений */}
          {isCurrentActive && !isMaster && (
            <div
              data-testid="license-lock-status-panel"
              className={`rounded-xl border p-3.5 space-y-2 text-xs ${
                lockedState.locked
                  ? 'bg-amber-950/35 border-amber-500/45 text-amber-100'
                  : 'bg-slate-950/70 border-slate-800 text-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold flex items-center gap-1.5">
                  {lockedState.locked ? (
                    <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  ) : (
                    <Unlock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  )}
                  <span>
                    Фиксация расчёта:{' '}
                    {lockedState.locked ? 'ЗАФИКСИРОВАН ЗА КЛЮЧОМ' : 'Ещё не зафиксирован'}
                  </span>
                </span>
              </div>

              {lockedState.rawCipherPreview && (
                <div className="bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-1.5 font-mono text-[11px] text-amber-200 break-words">
                  Введённый шифр / вариант: {lockedState.rawCipherPreview}
                </div>
              )}

              {snapshotLines.length > 0 && (
                <div className="space-y-1 text-[11px] text-slate-300">
                  <div className="text-slate-400 font-medium">Закреплённые значения:</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                    {snapshotLines.map((line, i) => (
                      <div
                        key={i}
                        className="bg-slate-900/70 border border-slate-800/80 rounded px-2 py-1 text-[11px] truncate"
                        title={line}
                      >
                        {line}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-[11px] text-slate-400 leading-relaxed">
                {lockedState.locked
                  ? 'После нажатия кнопки расчёта этот шифр и параметры закреплены за вашим ключом. Для изменения подайте заявку администратору.'
                  : 'Вы можете один раз ввести нужные параметры и нажать кнопку расчёта — после этого расчёт зафиксируется за этим ключом.'}
              </p>
            </div>
          )}

          {activeSession?.enabledCalculations && (
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 space-y-2">
              <div className="text-[11px] font-semibold text-slate-400">
                Права активного ключа в «{subjectInfo.label}»:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {appCalcKeys.map((ck) => {
                  const enabled = isMaster || Boolean(activeSession.enabledCalculations?.[ck]);
                  const calcDef = CALCULATION_DEFINITIONS[ck as StandardCalculationKey];
                  return (
                    <div
                      key={ck}
                      className={`text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 ${
                        enabled
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                          : 'bg-slate-900 text-slate-500 border-slate-800'
                      }`}
                    >
                      <span className="truncate">{calcDef ? calcDef.shortLabel : ck}</span>
                      <span>{enabled ? 'Открыт' : 'Закрыт'}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Возможности лицензии:
            </div>
            <ul className="space-y-1.5 text-xs text-slate-300">
              {copy.features.map((feat: string, idx: number) => (
                <li key={idx} className="flex items-center gap-2">
                  <span className="text-blue-400 font-bold shrink-0">•</span>
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>

          <form onSubmit={handleActivate} className="space-y-3 pt-1">
            <div className="space-y-1.5">
              <label
                htmlFor="license-key-field"
                className="block text-xs font-medium text-slate-300"
              >
                {isSingleKey
                  ? 'Ключ активации ТГУ'
                  : `Ключ активации (${activeScope === 'basement' ? copy.tab2 : copy.tab1})`}
              </label>
              <div className="relative">
                <input
                  ref={inputRef}
                  id="license-key-field"
                  data-testid="license-key-input"
                  type={showKey ? 'text' : 'password'}
                  value={keyInput}
                  onChange={(e) => {
                    setKeyInput(e.target.value.toUpperCase());
                    if (errorMessage) setErrorMessage(null);
                  }}
                  autoComplete="off"
                  placeholder={copy.placeholder}
                  disabled={isSubmitting}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 pr-10 text-sm font-mono text-white placeholder-slate-600 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((prev) => !prev)}
                  aria-label={showKey ? 'Скрыть ключ' : 'Показать ключ'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-200 transition cursor-pointer"
                >
                  {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {errorMessage && (
              <div
                data-testid="license-error-banner"
                className="flex items-start gap-2.5 rounded-xl bg-rose-950/60 border border-rose-700/60 px-3.5 py-2.5 text-xs text-rose-200"
                role="alert"
              >
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            {successMessage && (
              <div
                data-testid="license-success-banner"
                className="flex items-start gap-2.5 rounded-xl bg-emerald-950/60 border border-emerald-700/60 px-3.5 py-2.5 text-xs text-emerald-200"
                role="alert"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{successMessage}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
              {isCurrentActive ? (
                <button
                  type="button"
                  onClick={handleResetCurrent}
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-rose-900/40 text-slate-300 hover:text-rose-200 border border-slate-700 hover:border-rose-700/50 transition cursor-pointer disabled:opacity-50"
                  title="Выйти из текущего ключа (при повторном вводе прежний расчёт восстановится)"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isMaster ? 'Выйти из мастер-ключа' : 'Выйти из ключа'}</span>
                </button>
              ) : (
                <div className="text-[11px] text-slate-500">
                  Проверка ключа выполняется онлайн
                </div>
              )}

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer disabled:opacity-50"
                >
                  Закрыть
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !keyInput.trim()}
                  data-testid="license-submit-btn"
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 shadow-md shadow-blue-950/50 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? 'Проверка...' : 'Активировать'}</span>
                </button>
              </div>
            </div>
          </form>

          {onOpenChangeRequest && (
            <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">
                Нужно открыть расчёт или сменить зафиксированный вариант?
              </span>
              <button
                type="button"
                data-testid="license-open-change-request"
                onClick={() => {
                  onClose();
                  onOpenChangeRequest();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-600/20 hover:bg-sky-600/35 text-sky-300 border border-sky-500/40 transition cursor-pointer shrink-0"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                <span>Подать заявку</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
