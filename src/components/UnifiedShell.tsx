/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Единая оболочка с сворачиваемым боковым меню для переключения между 3 расчётными модулями,
 * перехода на стартовый экран и вызова сохранённых инструкций.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Leaf,
  Flame,
  BookOpen,
  LayoutGrid,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  Compass,
  ShieldCheck,
  Crown,
  Lock,
  HelpCircle,
} from 'lucide-react';
import { BuiltInAppId, LicenseSubject } from '../types/licensing';
import {
  getLicenseStatus,
  isMasterLicenseActive,
  subscribeLicenseChanges,
} from '../logic/licenseCore';
import {
  CreatorContactInfo,
  getSafeTelegramUrl,
} from '../logic/creatorSettings';

interface UnifiedShellProps {
  activeAppId: BuiltInAppId;
  onSelectApp: (appId: BuiltInAppId) => void;
  onBackToLauncher: () => void;
  onOpenCurrentAppGuide: () => void;
  onOpenAllGuides: () => void;
  creatorInfo: CreatorContactInfo;
  onSecretAdminTrigger: () => void;
  children: React.ReactNode;
}

const SIDEBAR_APPS: Array<{
  id: BuiltInAppId;
  subject: LicenseSubject;
  label: string;
  sublabel: string;
  icon: React.ElementType;
  activeClass: string;
  iconColor: string;
}> = [
  {
    id: 'thermophysics',
    subject: 'teplofiz',
    label: 'Теплофизика',
    sublabel: 'Ограждения и подвал',
    icon: Building2,
    activeClass: 'bg-sky-600/20 text-white border-sky-500/45',
    iconColor: 'text-sky-400',
  },
  {
    id: 'ecology',
    subject: 'ecology',
    label: 'Экология',
    sublabel: 'Выбросы, СЗЗ, смета',
    icon: Leaf,
    activeClass: 'bg-emerald-600/20 text-white border-emerald-500/45',
    iconColor: 'text-emerald-400',
  },
  {
    id: 'tgu',
    subject: 'tgu',
    label: 'ТГУ',
    sublabel: 'Котлоагрегаты БНТУ',
    icon: Flame,
    activeClass: 'bg-orange-600/20 text-white border-orange-500/45',
    iconColor: 'text-orange-400',
  },
];

function getAppStatusIcon(subject: LicenseSubject) {
  if (isMasterLicenseActive(subject)) {
    return <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
  }
  const st = getLicenseStatus(subject);
  if (st.cipher || st.basement) {
    return <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
  }
  return <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />;
}

export const UnifiedShell: React.FC<UnifiedShellProps> = ({
  activeAppId,
  onSelectApp,
  onBackToLauncher,
  onOpenCurrentAppGuide,
  onOpenAllGuides,
  creatorInfo,
  onSecretAdminTrigger,
  children,
}) => {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('unified_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [, setLicenseTick] = useState(0);
  const logoClicksRef = useRef<number[]>([]);

  useEffect(() => {
    return subscribeLicenseChanges(() => {
      setLicenseTick((t) => t + 1);
    });
  }, []);

  const toggleCollapsed = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('unified_sidebar_collapsed', next ? 'true' : 'false');
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  };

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

  const renderSidebarBody = (compact: boolean, closeDrawer?: () => void) => (
    <div className="flex flex-col h-full justify-between p-3 gap-4 select-none">
      <div className="space-y-4">
        {/* Верхний брендовый блок */}
        <div
          className={`flex items-center ${
            compact ? 'justify-center' : 'justify-between'
          } gap-2 pb-3 border-b border-slate-800/90`}
        >
          <button
            type="button"
            onClick={handleSecretEmblemClick}
            data-testid="sidebar-brand-emblem"
            title="Комплекс расчётов БНТУ"
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-center text-sky-400 shrink-0">
              <Compass className="w-5 h-5" />
            </div>
            {!compact && (
              <div className="min-w-0">
                <div className="text-xs font-bold text-white leading-tight truncate">
                  Комплекс БНТУ
                </div>
                <div className="text-[10px] text-slate-400 truncate">3 расчётных модуля</div>
              </div>
            )}
          </button>

          {!closeDrawer && !compact && (
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label="Свернуть боковое меню"
              data-testid="sidebar-collapse-btn"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}

          {closeDrawer && (
            <button
              type="button"
              onClick={closeDrawer}
              aria-label="Закрыть навигацию"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {!closeDrawer && compact && (
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label="Развернуть боковое меню"
            data-testid="sidebar-expand-btn"
            className="w-full flex items-center justify-center py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 transition cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        )}

        {/* Возврат на стартовый экран */}
        <button
          type="button"
          onClick={() => {
            closeDrawer?.();
            onBackToLauncher();
          }}
          data-testid="sidebar-launcher-btn"
          title="Выбор приложения"
          className={`w-full flex items-center ${
            compact ? 'justify-center px-2' : 'gap-2.5 px-3'
          } py-2 rounded-xl text-xs font-medium bg-slate-900/90 hover:bg-slate-800 text-slate-200 border border-slate-800 transition cursor-pointer`}
        >
          <LayoutGrid className="w-4 h-4 text-slate-400 shrink-0" />
          {!compact && <span>Стартовый экран</span>}
        </button>

        {/* Переключатель 3 приложений */}
        <div className="space-y-1.5">
          {!compact && (
            <div className="px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Расчётные модули
            </div>
          )}
          <nav aria-label="Выбор приложения" className="space-y-1.5">
            {SIDEBAR_APPS.map((item) => {
              const Icon = item.icon;
              const isActive = activeAppId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    closeDrawer?.();
                    onSelectApp(item.id);
                  }}
                  data-testid={`sidebar-app-${item.id}`}
                  title={item.label}
                  className={`w-full flex items-center ${
                    compact ? 'justify-center px-2 py-2.5' : 'justify-between gap-2 px-3 py-2.5'
                  } rounded-xl border text-left transition cursor-pointer ${
                    isActive
                      ? item.activeClass
                      : 'border-transparent hover:bg-slate-900 text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? item.iconColor : 'text-slate-400'
                      }`}
                    />
                    {!compact && (
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{item.label}</div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {item.sublabel}
                        </div>
                      </div>
                    )}
                  </div>
                  {!compact && getAppStatusIcon(item.subject)}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Справочник и инструкции */}
        <div className="space-y-1.5 pt-2 border-t border-slate-800/80">
          {!compact && (
            <div className="px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Справка
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              closeDrawer?.();
              onOpenCurrentAppGuide();
            }}
            data-testid="sidebar-current-guide-btn"
            title="Инструкция текущего модуля"
            className={`w-full flex items-center ${
              compact ? 'justify-center px-2' : 'gap-2.5 px-3'
            } py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-900 transition cursor-pointer`}
          >
            <HelpCircle className="w-4 h-4 text-sky-400 shrink-0" />
            {!compact && <span>Инструкция к модулю</span>}
          </button>

          <button
            type="button"
            onClick={() => {
              closeDrawer?.();
              onOpenAllGuides();
            }}
            data-testid="sidebar-all-guides-btn"
            title="Инструкции ко всем 3 приложениям"
            className={`w-full flex items-center ${
              compact ? 'justify-center px-2' : 'gap-2.5 px-3'
            } py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-900 transition cursor-pointer`}
          >
            <BookOpen className="w-4 h-4 text-slate-400 shrink-0" />
            {!compact && <span>Все инструкции</span>}
          </button>
        </div>
      </div>

      {/* Нижняя карточка контакта */}
      {!compact && (
        <div className="border-t border-slate-800/90 pt-3 px-2 space-y-1 text-[11px] text-slate-400">
          <div className="truncate font-medium text-slate-300">{creatorInfo.shortName}</div>
          <a
            href={getSafeTelegramUrl(creatorInfo.telegram)}
            target="_blank"
            rel="noopener noreferrer"
            className="block font-mono text-sky-400 hover:text-sky-300 hover:underline truncate"
          >
            tg: {creatorInfo.telegram}
          </a>
        </div>
      )}
    </div>
  );

  const currentAppMeta = SIDEBAR_APPS.find((a) => a.id === activeAppId) || SIDEBAR_APPS[0];

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex flex-col lg:flex-row">
      {/* Десктопное боковое меню */}
      <aside
        data-testid="unified-sidebar"
        className={`hidden lg:flex flex-col shrink-0 bg-slate-950 border-r border-slate-800/90 sticky top-0 h-screen transition-all duration-200 print:hidden ${
          isCollapsed ? 'w-[68px]' : 'w-[244px]'
        }`}
      >
        {renderSidebarBody(isCollapsed)}
      </aside>

      {/* Мобильная верхняя полоса переключения приложений */}
      <div className="lg:hidden flex items-center justify-between gap-2 px-3 py-2 bg-slate-950 border-b border-slate-800 print:hidden">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(true)}
            aria-label="Открыть меню приложений"
            data-testid="mobile-sidebar-toggle"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-semibold text-white cursor-pointer"
          >
            <Menu className="w-4 h-4 text-sky-400" />
            <span>Модули</span>
          </button>
          <span className="text-xs font-semibold text-slate-300 truncate">
            {currentAppMeta.label}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenCurrentAppGuide}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-medium text-slate-200 cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-sky-400" />
            <span>Справка</span>
          </button>
          <button
            type="button"
            onClick={onBackToLauncher}
            className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-[11px] font-medium text-slate-300 cursor-pointer"
          >
            Главная
          </button>
        </div>
      </div>

      {/* Выдвижное мобильное меню */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden print:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Навигация по приложениям"
        >
          <div
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs"
            onClick={() => setIsMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[85vw] h-full bg-slate-950 border-r border-slate-800 shadow-2xl">
            {renderSidebarBody(false, () => setIsMobileMenuOpen(false))}
          </aside>
        </div>
      )}

      {/* Активный расчётный модуль */}
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
};
