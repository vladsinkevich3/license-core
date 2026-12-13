/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Верхняя навигационная панель и статусы подключения Cloudflare Workers + D1
 */

import React from 'react';
import {
  KeyRound,
  Crown,
  Inbox,
  Settings,
  ShieldCheck,
  Cloud,
  CloudOff,
  LogIn,
  LogOut,
  SlidersHorizontal,
} from 'lucide-react';
import { GithubIcon } from './GithubIcon';
import { CloudflareHealthStatus } from '../logic/cloudflareApi';

export type NavTabId = 'licenses' | 'masters' | 'requests' | 'apps' | 'settings';

interface NavbarProps {
  activeTab: NavTabId;
  onTabChange: (tab: NavTabId) => void;
  isCloudAdmin: boolean;
  health: CloudflareHealthStatus;
  totalLicensesCount: number;
  totalMasterCount: number;
  pendingRequestsCount: number;
  appsCount: number;
  onFocusLogin: () => void;
  onSignOut: () => void;
  onOpenCloudConfig: () => void;
  onExitEcul?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onTabChange,
  isCloudAdmin,
  health,
  totalLicensesCount,
  totalMasterCount,
  pendingRequestsCount,
  appsCount,
  onFocusLogin,
  onSignOut,
  onOpenCloudConfig,
  onExitEcul,
}) => {
  const tabs = [
    {
      id: 'licenses' as NavTabId,
      label: 'Лицензии и доступы',
      icon: KeyRound,
      badge: totalLicensesCount,
      badgeColor: 'bg-slate-800 text-slate-300',
    },
    {
      id: 'masters' as NavTabId,
      label: 'Мастер-лицензии',
      icon: Crown,
      badge: totalMasterCount,
      badgeColor: 'bg-amber-500/20 text-amber-300 border border-amber-500/30',
    },
    {
      id: 'requests' as NavTabId,
      label: 'Центр заявок',
      icon: Inbox,
      badge: pendingRequestsCount,
      badgeColor:
        pendingRequestsCount > 0
          ? 'bg-rose-600 text-white font-bold'
          : 'bg-slate-800 text-slate-400',
    },
    {
      id: 'apps' as NavTabId,
      label: 'Приложения GitHub',
      icon: GithubIcon,
      badge: appsCount,
      badgeColor: 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30',
    },
    {
      id: 'settings' as NavTabId,
      label: 'Контакты и настройки',
      icon: Settings,
      badge: null,
      badgeColor: '',
    },
  ];

  const workerHostLabel = (() => {
    if (!health.workerUrl) return 'Cloudflare D1 не настроен';
    try {
      return new URL(health.workerUrl).hostname;
    } catch {
      return 'Cloudflare Worker';
    }
  })();

  const isHealthy = health.configured && health.ok;

  return (
    <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur-md sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-sky-500/20 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-bold text-white tracking-tight">
                Единый Центр Управления Лицензиями
              </h1>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20 whitespace-nowrap shrink-0">
                Cloudflare D1
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Лицензии, 5 расчётов и заявки для приложений на GitHub (Теплофизика, Экология, ТГУ)
            </p>
          </div>
        </div>

        {/* Статус Cloudflare Worker + Сессия администратора */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenCloudConfig}
            data-testid="open-cloud-config-btn"
            title="Настройка Cloudflare Workers + D1, код worker.js и миграция ключей"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition hover:brightness-110 bg-slate-950/80 border-slate-700/80 text-slate-300 whitespace-nowrap shrink-0"
          >
            {health.configured ? (
              <>
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isHealthy && isCloudAdmin
                      ? 'bg-emerald-400'
                      : isHealthy
                      ? 'bg-amber-400'
                      : 'bg-rose-400'
                  }`}
                />
                <Cloud
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isHealthy && isCloudAdmin
                      ? 'text-emerald-400'
                      : isHealthy
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  }`}
                />
                <span
                  className={`font-mono text-[11px] max-w-[190px] truncate ${
                    isHealthy && isCloudAdmin
                      ? 'text-emerald-300'
                      : isHealthy
                      ? 'text-amber-300'
                      : 'text-rose-300'
                  }`}
                >
                  {workerHostLabel}
                </span>
              </>
            ) : (
              <>
                <span className="w-2 h-2 rounded-full bg-rose-400 shrink-0" />
                <CloudOff className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span className="text-rose-300 text-[11px]">Подключить Cloudflare D1</span>
              </>
            )}
            <SlidersHorizontal className="w-3 h-3 text-slate-500 ml-1 shrink-0" />
          </button>

          {isCloudAdmin ? (
            <div className="flex items-center gap-2 bg-emerald-950/30 border border-emerald-500/30 rounded-lg px-2.5 py-1 text-xs shrink-0">
              <div className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[10px] font-bold shrink-0">
                A
              </div>
              <div className="text-left leading-tight hidden sm:block">
                <div className="text-[11px] font-semibold text-emerald-300 whitespace-nowrap">
                  Администратор
                </div>
                <div className="text-[10px] text-slate-400 font-mono whitespace-nowrap">
                  Сессия D1 активна
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                title="Выйти из панели администратора"
                aria-label="Выйти из панели администратора"
                className="p-1 rounded text-slate-400 hover:text-rose-300 hover:bg-slate-800 transition cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onFocusLogin}
              data-testid="cloud-admin-login-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold shadow-sm transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Войти по паролю</span>
            </button>
          )}
          {onExitEcul && (
            <button
              type="button"
              onClick={onExitEcul}
              data-testid="ecul-exit-btn"
              title="Вернуться к калькуляторам"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>К калькуляторам</span>
            </button>
          )}
        </div>
      </div>

      {/* Панель вкладок */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex overflow-x-auto gap-1 border-t border-slate-800/80 pt-1 pb-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              data-testid={`nav-tab-${tab.id}`}
              className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-medium whitespace-nowrap transition cursor-pointer shrink-0 ${
                isActive
                  ? 'bg-sky-600/20 text-sky-300 border border-sky-500/30 font-semibold'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-sky-400' : 'text-slate-400'}`} />
              <span>{tab.label}</span>
              {tab.badge !== null && (
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono tabular-nums ${tab.badgeColor}`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </header>
  );
};
