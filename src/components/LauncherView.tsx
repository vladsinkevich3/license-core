/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Стартовый экран выбора расчётного модуля: Теплофизика, Экология, ТГУ.
 * Полностью без видимых ссылок на административную панель ЕЦУЛ.
 */

import React, { useEffect, useRef, useState } from 'react';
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
} from 'lucide-react';
import { BuiltInAppId, LicenseSubject } from '../types/licensing';
import {
  getLicenseStatus,
  getLockedStateForSubject,
  isMasterLicenseActive,
  subscribeLicenseChanges,
} from '../logic/licenseCore';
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
      'Эколого-экономический раздел и экспорт Word/Excel/PDF/DWG',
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

function getAppAccessBadge(subject: LicenseSubject) {
  const isMaster = isMasterLicenseActive(subject);
  const status = getLicenseStatus(subject);
  const lockState = getLockedStateForSubject(subject);

  if (isMaster) {
    return {
      label: 'Мастер-доступ активен',
      tone: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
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
      label: locked ? 'Ключ активен · вариант зафиксирован' : 'Ключ активирован',
      tone: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
      Icon: ShieldCheck,
      preview: lockState.rawCipherPreview || '',
    };
  }
  return {
    label: 'Демо-пример (эталон)',
    tone: 'bg-slate-800/80 text-slate-300 border-slate-700',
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
  const [, setLicenseTick] = useState(0);
  const logoClicksRef = useRef<number[]>([]);

  useEffect(() => {
    return subscribeLicenseChanges(() => {
      setLicenseTick((t) => t + 1);
    });
  }, []);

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
            className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer shrink-0"
          >
            <BookOpen className="w-4 h-4 text-sky-400" />
            <span className="sm:hidden">Инструкции</span>
            <span className="hidden sm:inline">Инструкции к расчётам</span>
          </button>
        </div>
      </header>

      {/* Основной экран выбора дисциплины */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 flex flex-col justify-center">
        <div className="max-w-2xl space-y-2.5 mb-8">
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Выберите дисциплину для работы
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            Все три расчётных комплекса объединены в едином окне. Переключаться между предметами, просматривать инструкции и выгружать готовые отчёты можно в любой момент через боковое меню.
          </p>
        </div>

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
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium ${badge.tone}`}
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
                    <div className="bg-slate-950/90 border border-slate-800 rounded-xl px-3 py-2 text-[11px] font-mono text-sky-200 break-words">
                      Закреплено: {badge.preview}
                    </div>
                  )}

                  <ul className="space-y-1.5 pt-1 border-t border-slate-800/80 text-xs text-slate-400">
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
                    className={`flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${card.accentButton}`}
                  >
                    <span>Открыть расчёт</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenInstructions(card.id)}
                    data-testid={`launcher-guide-${card.id}`}
                    title={`Открыть инструкцию по модулю «${card.title}»`}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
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
