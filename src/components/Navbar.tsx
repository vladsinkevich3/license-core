/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Верхняя навигационная панель и статусы авторизации / Firebase
 */

import React from 'react';
import {
  KeyRound,
  Crown,
  Inbox,
  Settings,
  ShieldCheck,
  Cloud,
  HardDrive,
  LogIn,
  LogOut,
  SlidersHorizontal,
  BellRing,
} from 'lucide-react';
import { GithubIcon } from './GithubIcon';
import { User } from 'firebase/auth';
import { ADMIN_EMAILS } from '../firebase';

export type NavTabId = 'licenses' | 'masters' | 'requests' | 'apps' | 'settings';

interface NavbarProps {
  activeTab: NavTabId;
  onTabChange: (tab: NavTabId) => void;
  currentUser: User | null;
  isCloudAdmin: boolean;
  isFirebaseConfigured: boolean;
  projectId?: string;
  totalLicensesCount: number;
  totalMasterCount: number;
  pendingRequestsCount: number;
  appsCount: number;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onOpenFirebaseConfig: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  onTabChange,
  currentUser,
  isCloudAdmin,
  isFirebaseConfigured,
  projectId,
  totalLicensesCount,
  totalMasterCount,
  pendingRequestsCount,
  appsCount,
  onGoogleSignIn,
  onGoogleSignOut,
  onOpenFirebaseConfig,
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
          ? 'bg-rose-500 text-white font-bold animate-pulse'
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

  return (
    <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur-md sticky top-0 z-40">
      {/* Верхняя строка с брендингом, статусом подключения и Google Auth */}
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
                Core v2.0
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Лицензии, 5 расчётов и заявки для приложений на GitHub (Теплофизика, Экология, ТГУ)
            </p>
          </div>
        </div>

        {/* Правый блок: статус Firebase + вход Google */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Статус соединения */}
          <button
            type="button"
            onClick={onOpenFirebaseConfig}
            title="Нажмите для проверки или настройки Firebase"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition hover:brightness-110 bg-slate-950/80 border-slate-700/80 text-slate-300"
          >
            {isFirebaseConfigured ? (
              <>
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <Cloud className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-300 font-mono text-[11px]">
                  {projectId || 'Firebase'}
                </span>
              </>
            ) : (
              <>
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                <HardDrive className="w-3.5 h-3.5 text-amber-400" />
                <span className="text-amber-300 text-[11px]">Локальный режим</span>
              </>
            )}
            <SlidersHorizontal className="w-3 h-3 text-slate-500 ml-1" />
          </button>

          {/* Авторизация Google */}
          {currentUser && isCloudAdmin ? (
            <div className="flex items-center gap-2 bg-emerald-950/30 border border-emerald-500/30 rounded-lg px-2.5 py-1 text-xs">
              {currentUser.photoURL ? (
                <img
                  src={currentUser.photoURL}
                  alt={currentUser.displayName || 'Admin'}
                  className="w-5 h-5 rounded-full ring-1 ring-emerald-400"
                />
              ) : (
                <div className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[10px] font-bold">
                  {(currentUser.email || 'A')[0].toUpperCase()}
                </div>
              )}
              <div className="text-left leading-tight hidden sm:block">
                <div className="text-[11px] font-semibold text-emerald-300">Администратор</div>
                <div className="text-[10px] text-slate-400 font-mono truncate max-w-[140px]">
                  {currentUser.email}
                </div>
              </div>
              <button
                type="button"
                onClick={onGoogleSignOut}
                title="Выйти из аккаунта Google"
                className="p-1 rounded text-slate-400 hover:text-rose-300 hover:bg-slate-800 transition cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : currentUser ? (
            <div className="flex items-center gap-2 bg-amber-950/40 border border-amber-500/30 rounded-lg px-2.5 py-1 text-xs">
              <span className="text-amber-300 text-[11px]">
                {currentUser.email} (нет прав админа)
              </span>
              <button
                type="button"
                onClick={onGoogleSignOut}
                className="text-slate-400 hover:text-white p-1"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onGoogleSignIn}
              data-testid="google-admin-login-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold shadow-sm transition cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Войти через Google</span>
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
                  className={`text-[10px] px-1.5 py-0.5 rounded-full font-mono ${tab.badgeColor}`}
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
