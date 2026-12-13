/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Стартовый экран выбора расчётного модуля: Теплофизика, Экология, ТГУ.
 * Полностью без видимых ссылок на административную панель ЕЦУЛ.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Building2,
  Leaf,
  Flame,
  ArrowRight,
  BookOpen,
  Lock,
  ShieldCheck,
  Crown,
  Compass,
  KeyRound,
  RefreshCw,
  XCircle,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import {
  BuiltInAppId,
  LicenseSubject,
  StandardCalculationKey,
} from '../types/licensing';
import {
  BUILT_IN_APPS,
  CALCULATION_DEFINITIONS,
  STANDARD_CALCULATION_KEYS,
  isMasterForApp,
} from '../logic/appRegistry';
import {
  UnifiedActiveLicenseOverview,
  clearAllUnifiedLicenses,
  getLicenseStatus,
  getLockedStateForSubject,
  getUnifiedActiveLicenseOverview,
  isMasterLicenseActive,
  subscribeLicenseChanges,
} from '../logic/licenseCore';
import {
  activateUnifiedLicenseWithCloud,
  refreshUnifiedLicenseFromCloud,
} from '../logic/cloudflareLicense';
import { subscribeCloudflareDataRefresh } from '../logic/cloudflareApi';
import {
  CreatorContactInfo,
  getSafeTelegramUrl,
} from '../logic/creatorSettings';

interface LauncherViewProps {
  onSelectApp: (appId: BuiltInAppId) => void;
  onOpenInstructions: (appId?: BuiltInAppId) => void;
  creatorInfo: CreatorContactInfo;
  onSecretAdminTrigger: () => void;
}

interface AppCardDef {
  id: BuiltInAppId;
  subject: LicenseSubject;
  title: string;
  discipline: string;
  description: string;
  highlights: string[];
  icon: React.ElementType;
  accentCard: string;
  accentIcon: string;
  accentButton: string;
}

const APP_CARDS: AppCardDef[] = [
  {
    id: 'thermophysics',
    subject: 'teplofiz',
    title: 'Теплофизика зданий',
    discipline: 'Строительная теплофизика · А. С. Шибеко (БНТУ)',
    description:
      'Расчёт ограждающих конструкций, влажностного режима, теплобаланса подвала, окон и чертежей по шифру задания.',
    highlights: [
      'Стены, покрытия, перекрытия и 4 зоны пола подвала',
      'Графики t(x), E(x), e(x) и подбор пароизоляции',
      'Экспорт в Word (.docx), Excel (.xlsm), PDF и AutoCAD (.dwg)',
    ],
    icon: Building2,
    accentCard: 'hover:border-sky-500/50',
    accentIcon: 'bg-sky-500/15 border-sky-500/35 text-sky-400',
    accentButton: 'bg-sky-600 hover:bg-sky-500 text-white',
  },
  {
    id: 'ecology',
    subject: 'ecology',
    title: 'Инженерная экология',
    discipline: 'Эколого-экономическое обоснование котельной',
    description:
      'Определение выбросов вредных веществ в атмосферу, нормативов НДВ, границ СЗЗ, золоочистки и ущерба.',
    highlights: [
      'Выбросы SO₂, NOₓ, CO, золы и коэффициенты очистки',
      'Рассеивание и границы санитарно-защитной зоны (СЗЗ)',
      'Эколого-экономический раздел 6–7 и экспорт Word/Excel/PDF/DWG',
    ],
    icon: Leaf,
    accentCard: 'hover:border-emerald-500/50',
    accentIcon: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400',
    accentButton: 'bg-emerald-600 hover:bg-emerald-500 text-white',
  },
  {
    id: 'tgu',
    subject: 'tgu',
    title: 'ТГУ-Калькулятор',
    discipline: 'Теплогенерирующие установки · БНТУ (2005)',
    description:
      'Тепловой и аэродинамический расчёт котлоагрегатов ДКВР, Е, КЕ, ДЕ, КВ, экономайзеров ВТИ, ВПУ и ТЭП.',
    highlights: [
      '47 вариантов топлив, топка, пучки и водяной экономайзер',
      'Аэродинамика трактов, тягодутьевые машины и схема ВПУ',
      'Пояснительная записка ГОСТ (Word/HTML/PDF) и Excel (.xlsm)',
    ],
    icon: Flame,
    accentCard: 'hover:border-orange-500/50',
    accentIcon: 'bg-orange-500/15 border-orange-500/35 text-orange-400',
    accentButton: 'bg-orange-600 hover:bg-orange-500 text-white',
  },
];

function formatMaskedKey(overview: UnifiedActiveLicenseOverview): string {
  if (overview.keyCode && overview.keyCode.trim().length > 8) {
    const k = overview.keyCode.trim();
    return `${k.slice(0, 4)}-••••-${k.slice(-4)}`;
  }
  if (overview.keyCode && overview.keyCode.trim()) {
    return overview.keyCode.trim();
  }
  return `ID:${overview.keyHash.slice(0, 8).toUpperCase()}`;
}

function getAppAccessBadge(subject: LicenseSubject) {
  const isMaster = isMasterLicenseActive(subject);
  const status = getLicenseStatus(subject);
  const lockState = getLockedStateForSubject(subject);

  if (isMaster) {
    return {
      label: 'Мастер-доступ',
      textColor: 'text-amber-300',
      Icon: Crown,
      preview: '',
    };
  }
  if (status.cipher || status.basement) {
    const locked =
      subject === 'tgu'
        ? lockState.cipherLocked
        : lockState.cipherLocked || lockState.basementLocked;
    return {
      label: locked ? 'Активен · зафиксирован' : 'Лицензия активна',
      textColor: 'text-emerald-300',
      Icon: ShieldCheck,
      preview: lockState.rawCipherPreview || '',
    };
  }
  return {
    label: 'Демо-пример',
    textColor: 'text-slate-400',
    Icon: Lock,
    preview: '',
  };
}

export const LauncherView: React.FC<LauncherViewProps> = ({
  onSelectApp,
  onOpenInstructions,
  creatorInfo,
  onSecretAdminTrigger,
}) => {
  const [overview, setOverview] = useState<UnifiedActiveLicenseOverview | null>(() =>
    getUnifiedActiveLicenseOverview()
  );
  const [keyInput, setKeyInput] = useState('');
  const [showChangeForm, setShowChangeForm] = useState(false);
  const [isActivating, setIsActivating] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const logoClicksRef = useRef<number[]>([]);

  const reloadOverview = useCallback(() => {
    setOverview(getUnifiedActiveLicenseOverview());
  }, []);

  useEffect(() => {
    void refreshUnifiedLicenseFromCloud().then((next) => {
      if (next) setOverview(next);
    });
    const unsubLic = subscribeLicenseChanges(() => {
      reloadOverview();
    });
    const unsubCf = subscribeCloudflareDataRefresh(() => {
      void refreshUnifiedLicenseFromCloud().then(() => reloadOverview());
    });
    return () => {
      unsubLic();
      unsubCf();
    };
  }, [reloadOverview]);

  const handleSecretEmblemClick = () => {
    const now = Date.now();
    const recent = logoClicksRef.current.filter((t) => now - t <= 2500);
    recent.push(now);
    logoClicksRef.current = recent;
    if (recent.length >= 5) {
      logoClicksRef.current = [];
      onSecretAdminTrigger();
    }
  };

  const handleActivateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = keyInput.trim();
    if (!trimmed) {
      setFeedback({ type: 'error', text: 'Введите лицензионный ключ перед активацией.' });
      return;
    }

    setIsActivating(true);
    setFeedback(null);
    try {
      const res = await activateUnifiedLicenseWithCloud(trimmed);
      reloadOverview();
      if (res.success) {
        setKeyInput('');
        setShowChangeForm(false);
        setFeedback({ type: 'success', text: res.message });
      } else {
        setFeedback({ type: 'error', text: res.message });
      }
    } finally {
      setIsActivating(false);
    }
  };

  const handleRefreshCloud = async () => {
    setIsRefreshing(true);
    try {
      const next = await refreshUnifiedLicenseFromCloud();
      setOverview(next);
      setFeedback({
        type: 'success',
        text: 'Состояние лицензии и зафиксированных расчётов обновлено.',
      });
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleResetKey = () => {
    clearAllUnifiedLicenses();
    setOverview(null);
    setShowChangeForm(false);
    setKeyInput('');
    setFeedback({
      type: 'success',
      text: 'Ключ сброшен. Все расчётные модули переведены в эталонный демо-режим.',
    });
  };

  const hasActiveKey = Boolean(overview && overview.hasActiveKey && overview.active);

  return (
    <div
      data-testid="launcher-view"
      className="min-h-screen bg-[#070B14] text-slate-100 flex flex-col"
    >
      {/* Верхняя полоса */}
      <header className="border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={handleSecretEmblemClick}
              data-testid="launcher-brand-emblem"
              title="Инженерный расчётный комплекс БНТУ"
              className="w-10 h-10 rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-center text-sky-400 shrink-0 select-none cursor-pointer"
            >
              <Compass className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
                <span className="sm:hidden">Комплекс БНТУ</span>
                <span className="hidden sm:inline">Инженерный комплекс расчётов БНТУ</span>
              </div>
              <div className="text-[11px] sm:text-xs text-slate-400 truncate">
                Единая платформа расчётов
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenInstructions()}
            data-testid="launcher-open-guides-btn"
            className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer shrink-0 whitespace-nowrap"
          >
            <BookOpen className="w-4 h-4 text-sky-400" />
            <span className="sm:hidden">Инструкции</span>
            <span className="hidden sm:inline">Инструкции к расчётам</span>
          </button>
        </div>
      </header>

      {/* Основной экран: единая панель лицензии + выбор дисциплины */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 flex flex-col gap-7">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Выберите дисциплину и управляйте лицензией
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed">
              Ключ вводится один раз на главном экране и открывает разрешённые расчёты из 5 независимых модулей. Шифры и фиксации каждого расчёта хранятся изолированно.
            </p>
          </div>
        </div>

        {/* Единое окно активации лицензии и матрица 5 расчётов */}
        <section
          data-testid="launcher-license-panel"
          className="bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden"
        >
          <div className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="text-sm sm:text-base font-bold text-white">
                  Единая активация лицензионного ключа
                </div>
                {hasActiveKey && overview ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
                    <span className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      Ключ активен
                    </span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="font-mono tabular-nums text-slate-200">
                      {formatMaskedKey(overview)}
                    </span>
                    {overview.ownerName && (
                      <>
                        <span aria-hidden="true" className="text-slate-600">·</span>
                        <span className="text-slate-300 truncate max-w-xs">
                          {overview.ownerName}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      рев. {overview.adminRevision}
                    </span>
                  </div>
                ) : (
                  <div className="text-xs text-slate-400">
                    Введите полученный ключ, чтобы увидеть доступные вам расчёты и восстановить зафиксированные шифры.
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {(!hasActiveKey || showChangeForm) ? (
                <form
                  onSubmit={handleActivateSubmit}
                  data-testid="launcher-license-form"
                  className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto"
                >
                  <input
                    type="text"
                    value={keyInput}
                    onChange={(e) => setKeyInput(e.target.value.toUpperCase())}
                    placeholder="Введите лицензионный ключ..."
                    data-testid="launcher-license-input"
                    disabled={isActivating}
                    className="w-full sm:w-64 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-sky-500 focus:outline-none text-xs sm:text-sm font-mono text-white placeholder:text-slate-500"
                  />
                  <button
                    type="submit"
                    disabled={isActivating}
                    data-testid="launcher-activate-btn"
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{isActivating ? 'Проверка...' : 'Активировать'}</span>
                  </button>
                  {showChangeForm && hasActiveKey && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowChangeForm(false);
                        setFeedback(null);
                      }}
                      className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-semibold transition cursor-pointer whitespace-nowrap"
                    >
                      Отмена
                    </button>
                  )}
                </form>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleRefreshCloud}
                    disabled={isRefreshing}
                    data-testid="launcher-refresh-license-btn"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                    <span>Обновить</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowChangeForm(true);
                      setFeedback(null);
                    }}
                    data-testid="launcher-switch-key-btn"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer whitespace-nowrap"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-sky-400" />
                    <span>Сменить ключ</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetKey}
                    data-testid="launcher-reset-key-btn"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-rose-950/60 border border-slate-800 hover:border-rose-500/40 text-slate-300 hover:text-rose-200 text-xs font-semibold transition cursor-pointer whitespace-nowrap"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Сбросить</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {feedback && (
            <div
              data-testid="launcher-license-feedback"
              className={`mx-5 sm:mx-6 mb-4 px-3.5 py-2.5 rounded-xl border text-xs flex items-center gap-2 ${
                feedback.type === 'success'
                  ? 'bg-emerald-950/50 border-emerald-500/35 text-emerald-200'
                  : 'bg-rose-950/50 border-rose-500/35 text-rose-200'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Матрица 5 независимых расчётов */}
          <div className="border-t border-slate-800 bg-slate-950/55">
            <div className="px-5 sm:px-6 py-2.5 border-b border-slate-800/80 flex items-center justify-between text-[11px] font-semibold text-slate-400">
              <span>Состояние 5 расчётов по активной лицензии</span>
              <span className="font-mono tabular-nums text-slate-500">
                {hasActiveKey && overview
                  ? `${STANDARD_CALCULATION_KEYS.filter(
                      (k) =>
                        isMasterForApp(overview.masterApps, CALCULATION_DEFINITIONS[k].appId) ||
                        Boolean(overview.enabledCalculations[k])
                    ).length} / 5 открыто`
                  : '0 / 5 (демо-режим)'}
              </span>
            </div>

            <div className="divide-y divide-slate-800/70">
              {STANDARD_CALCULATION_KEYS.map((calcKey: StandardCalculationKey) => {
                const def = CALCULATION_DEFINITIONS[calcKey];
                const appInfo = BUILT_IN_APPS[def.appId];
                const isMaster = Boolean(
                  hasActiveKey && overview && isMasterForApp(overview.masterApps, def.appId)
                );
                const isEnabled = Boolean(
                  hasActiveKey &&
                    overview &&
                    (isMaster || Boolean(overview.enabledCalculations[calcKey]))
                );
                const slot = hasActiveKey && overview ? overview.calculationStates[calcKey] : undefined;
                const isLocked = Boolean(!isMaster && slot?.locked);
                const previewText = slot?.rawCipherPreview?.trim() || '';

                return (
                  <div
                    key={calcKey}
                    data-testid={`launcher-slot-${calcKey}`}
                    className="px-5 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4 text-xs hover:bg-slate-900/60 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-semibold text-slate-100">{def.shortLabel}</span>
                        <span aria-hidden="true" className="text-slate-600">·</span>
                        <span className="text-slate-400 truncate">{appInfo?.shortTitle}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                        {def.description}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 sm:gap-6 shrink-0">
                      <div className="w-32 flex items-center gap-1.5 font-medium">
                        {isMaster ? (
                          <>
                            <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span className="text-amber-300">Мастер-доступ</span>
                          </>
                        ) : isEnabled ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span className="text-emerald-300">Доступен</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                            <span className="text-slate-400">Закрыт</span>
                          </>
                        )}
                      </div>

                      <div className="sm:w-72 text-left sm:text-right font-mono tabular-nums text-[11px] truncate">
                        {!isEnabled ? (
                          <span className="text-slate-500">Демо-пример</span>
                        ) : isMaster ? (
                          <span className="text-amber-300/90">Без ограничений и фиксации</span>
                        ) : isLocked ? (
                          <span className="text-sky-300" title={previewText || 'Зафиксирован'}>
                            Зафиксирован{previewText ? `: ${previewText}` : ''}
                          </span>
                        ) : (
                          <span className="text-slate-400">Свободен · ожидает расчёта</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Карточки 3 дисциплин */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {APP_CARDS.map((card) => {
            const Icon = card.icon;
            const badge = getAppAccessBadge(card.subject);
            const StatusIcon = badge.Icon;

            return (
              <section
                key={card.id}
                data-testid={`launcher-card-${card.id}`}
                className={`bg-slate-900/90 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-5 transition-colors ${card.accentCard}`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${card.accentIcon}`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold ${badge.textColor}`}
                    >
                      <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>{badge.label}</span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-slate-400">
                      {card.discipline}
                    </div>
                    <h2 className="text-lg font-bold text-white tracking-tight">
                      {card.title}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                      {card.description}
                    </p>
                  </div>

                  {badge.preview && (
                    <div className="pt-2 border-t border-slate-800/80 text-[11px] font-mono tabular-nums text-sky-300 break-words">
                      Закреплено: {badge.preview}
                    </div>
                  )}

                  <ul className="space-y-1.5 pt-2 border-t border-slate-800/80 text-xs text-slate-400">
                    {card.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <span className="text-slate-600 select-none">•</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex items-center gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => onSelectApp(card.id)}
                    data-testid={`launcher-open-${card.id}`}
                    className={`flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap ${card.accentButton}`}
                  >
                    <span>Открыть расчёт</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenInstructions(card.id)}
                    data-testid={`launcher-guide-${card.id}`}
                    title={`Открыть инструкцию по модулю «${card.title}»`}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer whitespace-nowrap"
                  >
                    <BookOpen className="w-4 h-4 text-slate-300" />
                    <span>Справка</span>
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      </main>

      <footer className="border-t border-slate-900 bg-slate-950 py-4 text-xs text-slate-500 print:hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>{creatorInfo.university}</span>
          <a
            href={getSafeTelegramUrl(creatorInfo.telegram)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sky-400 hover:text-sky-300 hover:underline font-medium"
          >
            Разработчик: {creatorInfo.shortName} ({creatorInfo.telegram})
          </a>
        </div>
      </footer>
    </div>
  );
};

