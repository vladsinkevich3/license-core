/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Единый Центр Управления Лицензиями и Доступами к Расчётам для Приложений на GitHub
 * (Основное облачное хранилище и авторизация: Cloudflare Workers + D1)
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Navbar, NavTabId } from './components/Navbar';
import { LicensesView } from './components/LicensesView';
import { MasterLicensesView } from './components/MasterLicensesView';
import { ChangeRequestsView } from './components/ChangeRequestsView';
import { GitHubAppsView } from './components/GitHubAppsView';
import { AdminCreatorContactCard } from './components/AdminCreatorContactCard';
import { CreateLicenseModal } from './components/CreateLicenseModal';
import { EditLicenseModal } from './components/EditLicenseModal';
import { FirebaseConfigModal } from './components/FirebaseConfigModal';
import {
  CloudflareHealthStatus,
  checkCloudflareHealth,
  getConfiguredWorkerUrl,
  getLastCloudflareHealth,
  isCloudflareAdminAuthenticated,
  loginCloudflareAdmin,
  logoutCloudflareAdmin,
  saveWorkerUrl,
  setupCloudflareAdminPassword,
  subscribeCloudflareAuthChanges,
  subscribeCloudflareConfigChanges,
} from './logic/cloudflareApi';
import {
  createUnifiedLicenseCloudflare,
  deleteChangeRequestCloudflare,
  deleteLicensesCloudflare,
  fetchPublicSettingsCloudflare,
  seedBuiltInLicensesCloudflare,
  setLicenseAutoApproveCloudflare,
  setLicensesActiveCloudflare,
  setLicensesArchivedCloudflare,
  subscribeAdminCloudflareChangeRequests,
  subscribeAdminCloudflareLicenses,
  toggleMasterKeyForAppCloudflare,
  updateChangeRequestStatusCloudflare,
  updateLicenseCalculationParamsCloudflare,
  updateLicenseCalculationsCloudflare,
  updateLicensePermissionsAndContactsCloudflare,
} from './logic/cloudflareHubService';
import {
  ChangeRequestItem,
  ChangeRequestRecord,
  ChangeRequestStatus,
  CreateUnifiedLicenseParams,
  EnabledCalculationsMap,
  ManagedLicenseRecord,
} from './types/licensing';
import { applyChangeRequestToLicense } from './logic/applyChangeRequest';
import { getAllRegisteredApps, subscribeConnectedApps } from './logic/appRegistry';
import { initEnabledMirrorClients } from './logic/firebaseMirrors';
import {
  CreatorContactInfo,
  getLocalCreatorContact,
  subscribeCreatorContactChanges,
} from './logic/creatorSettings';
import {
  Shield,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  X,
  LogIn,
  SlidersHorizontal,
  Cloud,
  Lock,
  KeyRound,
  RefreshCw,
} from 'lucide-react';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTabId>('licenses');
  const [health, setHealth] = useState<CloudflareHealthStatus>(() => getLastCloudflareHealth());
  const [healthReady, setHealthReady] = useState<boolean>(() => !getConfiguredWorkerUrl());
  const [isCloudAdmin, setIsCloudAdmin] = useState<boolean>(() =>
    isCloudflareAdminAuthenticated()
  );

  // Формы входа / первичной настройки пароля / быстрого подключения Worker URL
  const [loginPassword, setLoginPassword] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupPasswordConfirm, setSetupPasswordConfirm] = useState('');
  const [quickWorkerUrl, setQuickWorkerUrl] = useState(() => getConfiguredWorkerUrl());
  const [authError, setAuthError] = useState<string | null>(null);
  const [isAuthBusy, setIsAuthBusy] = useState(false);

  const [licenses, setLicenses] = useState<ManagedLicenseRecord[]>([]);
  const [requests, setRequests] = useState<ChangeRequestRecord[]>([]);
  const [registeredApps, setRegisteredApps] = useState(() => getAllRegisteredApps());
  const [creatorContact, setCreatorContact] = useState<CreatorContactInfo>(() =>
    getLocalCreatorContact()
  );

  // Модальные окна
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingLicense, setEditingLicense] = useState<ManagedLicenseRecord | null>(null);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [cloudErrorBanner, setCloudErrorBanner] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'error' | 'info';
  } | null>(null);
  const autoProcessedRequestIdsRef = useRef<Set<string>>(new Set());
  const loginInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 5000);
  };

  const refreshHealth = async () => {
    const res = await checkCloudflareHealth();
    setHealth(res);
    setHealthReady(true);
    return res;
  };

  // Отслеживание изменений конфигурации Worker URL и состояния авторизации в памяти
  useEffect(() => {
    void refreshHealth();
    const unsubConfig = subscribeCloudflareConfigChanges(() => {
      setQuickWorkerUrl(getConfiguredWorkerUrl());
      setIsCloudAdmin(isCloudflareAdminAuthenticated());
      void refreshHealth();
    });
    const unsubAuth = subscribeCloudflareAuthChanges(() => {
      setIsCloudAdmin(isCloudflareAdminAuthenticated());
    });
    return () => {
      unsubConfig();
      unsubAuth();
    };
  }, []);

  // Инициализация зеркальных Firebase-клиентов только для опционального переноса старых записей
  useEffect(() => {
    initEnabledMirrorClients();
  }, []);

  // Слушатель локального реестра подключённых приложений и контактов автора
  useEffect(() => {
    const unsubApps = subscribeConnectedApps((apps) => {
      setRegisteredApps(apps);
    });
    const unsubContacts = subscribeCreatorContactChanges((next) => {
      setCreatorContact(next);
    });
    return () => {
      unsubApps();
      unsubContacts();
    };
  }, []);

  // Загрузка публичных настроек (приложения и контакты автора) из Cloudflare D1 при наличии Worker URL
  useEffect(() => {
    if (!health.configured || !health.ok) return;
    void fetchPublicSettingsCloudflare()
      .then((res) => {
        if (res.creatorContact) {
          setCreatorContact(getLocalCreatorContact());
        }
      })
      .catch(() => {
        // ignore if settings table empty
      });
  }, [health.configured, health.ok, isCloudAdmin]);

  // Строгая облачная подписка на лицензии в Cloudflare D1 (без локального обхода)
  useEffect(() => {
    setCloudErrorBanner(null);
    if (!isCloudAdmin) {
      setLicenses([]);
      return;
    }
    const unsub = subscribeAdminCloudflareLicenses(
      (cloudRecords) => {
        setCloudErrorBanner(null);
        setLicenses(cloudRecords);
      },
      (err) => {
        console.error('Ошибка загрузки лицензий из Cloudflare D1:', err);
        setCloudErrorBanner(
          err.message || 'Не удалось загрузить реестр лицензий из Cloudflare D1.'
        );
      }
    );
    return unsub;
  }, [isCloudAdmin, health.workerUrl]);

  // Строгая облачная подписка на заявки в Cloudflare D1
  useEffect(() => {
    if (!isCloudAdmin) {
      setRequests([]);
      return;
    }
    const unsub = subscribeAdminCloudflareChangeRequests(
      (nextRequests) => {
        setRequests(nextRequests);
      },
      (err) => {
        console.error('Ошибка загрузки заявок из Cloudflare D1:', err);
        setCloudErrorBanner(
          err.message || 'Ошибка чтения заявок из Cloudflare D1.'
        );
      }
    );
    return unsub;
  }, [isCloudAdmin, health.workerUrl]);

  const totalMasterCount = useMemo(() => {
    return licenses.filter((r) => r.masterApps && r.masterApps.length > 0).length;
  }, [licenses]);

  const pendingRequestsCount = useMemo(() => {
    return requests.filter((r) => r.status === 'pending').length;
  }, [requests]);

  const requireCloudSessionOrToast = (): boolean => {
    if (isCloudAdmin) return true;
    showToast('Выполните вход администратора по паролю Cloudflare D1.', 'error');
    return false;
  };

  // --- Действия над лицензиями (Cloudflare Workers + D1) ---

  const handleCreateLicense = async (params: CreateUnifiedLicenseParams) => {
    if (!requireCloudSessionOrToast()) return;
    const created = await createUnifiedLicenseCloudflare(params);
    showToast(`Единый ключ ${created.keyCode} создан и сохранён в Cloudflare D1!`, 'success');
  };

  const handleSaveEdit = async (
    keyHash: string,
    params: {
      ownerName: string;
      telegram?: string;
      phone?: string;
      notes?: string;
      enabledCalculations: EnabledCalculationsMap;
      autoApproveChangeRequests?: boolean;
    }
  ) => {
    if (!requireCloudSessionOrToast()) return;
    await updateLicensePermissionsAndContactsCloudflare(keyHash, params);
    showToast('Лицензия обновлена в Cloudflare D1 с ростом adminRevision.', 'success');
  };

  const handleToggleAutoApprove = async (license: ManagedLicenseRecord) => {
    if (!requireCloudSessionOrToast()) return;
    const nextEnabled = !license.autoApproveChangeRequests;
    await setLicenseAutoApproveCloudflare(license.keyHash, nextEnabled, license.auditLog);
    showToast(
      `Авто-одобрение заявок для «${license.ownerName}» ${nextEnabled ? 'включено' : 'отключено'}.`,
      'success'
    );
  };

  const handleToggleActive = async (license: ManagedLicenseRecord) => {
    if (!requireCloudSessionOrToast()) return;
    const nextActive = !license.active;
    await setLicensesActiveCloudflare([license.keyHash], nextActive);
    showToast(
      `Лицензия ${license.keyCode} ${nextActive ? 'активирована' : 'деактивирована'} в D1.`,
      'success'
    );
  };

  const handleToggleArchive = async (license: ManagedLicenseRecord) => {
    if (!requireCloudSessionOrToast()) return;
    const nextArchived = !license.archived;
    await setLicensesArchivedCloudflare([license.keyHash], nextArchived);
    showToast(
      `Лицензия ${license.keyCode} ${nextArchived ? 'перенесена в архив' : 'восстановлена'}.`,
      'success'
    );
  };

  const handleDeleteLicense = async (license: ManagedLicenseRecord) => {
    if (!requireCloudSessionOrToast()) return;
    setPendingConfirm({
      title: 'Удаление лицензии',
      message: `Вы уверены, что хотите безвозвратно удалить лицензию ${license.keyCode} (${license.ownerName}) из Cloudflare D1?`,
      confirmLabel: 'Удалить лицензию',
      onConfirm: async () => {
        await deleteLicensesCloudflare([license.keyHash]);
        showToast(`Лицензия ${license.keyCode} удалена из D1.`, 'success');
      },
    });
  };

  const handleUpdateCalculations = async (
    keyHash: string,
    nextCalculations: Record<string, boolean>
  ) => {
    if (!requireCloudSessionOrToast()) return;
    await updateLicenseCalculationsCloudflare(keyHash, nextCalculations);
    showToast('Права доступа к расчётам мгновенно сохранены в D1.', 'success');
  };

  const handleSaveCalculationParams = async (
    license: ManagedLicenseRecord,
    params: {
      rawCipherPreview?: string;
      cipherSnapshot?: Record<string, unknown> | null;
      basementOverrides?: Record<string, unknown> | null;
      locked: boolean;
      actionLabel?: string;
      details?: string;
    }
  ) => {
    if (!requireCloudSessionOrToast()) return;
    await updateLicenseCalculationParamsCloudflare(license.keyHash, {
      ...params,
      existingAuditLog: license.auditLog,
    });
    showToast(
      params.locked
        ? `Параметры расчёта «${license.ownerName}» сохранены в D1!`
        : `Фиксация варианта «${license.ownerName}» снята, параметры обновлены в D1!`,
      'success'
    );
  };

  const handleToggleMasterForApp = async (
    keyHash: string,
    appId: string,
    makeMaster: boolean
  ) => {
    if (!requireCloudSessionOrToast()) return;
    try {
      await toggleMasterKeyForAppCloudflare(licenses, keyHash, appId, makeMaster);
      showToast(
        makeMaster
          ? `Ключ назначен мастером для «${appId}»!`
          : `Ключ снят с мастера «${appId}».`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка назначения мастера', 'error');
    }
  };

  // Автоматическое одобрение входящих pending-заявок при включённом autoApproveChangeRequests
  useEffect(() => {
    if (!isCloudAdmin) return;
    if (requests.length === 0 || licenses.length === 0) return;

    const autoCandidates = requests.filter((req) => {
      if (req.status !== 'pending' || !req.keyHash) return false;
      if (autoProcessedRequestIdsRef.current.has(req.id)) return false;
      const changes = Array.isArray(req.requestedChanges) ? req.requestedChanges : [];
      const hasCustomProposal = changes.some(
        (c) =>
          c.isCustomProposal ||
          c.fieldKey === 'custom' ||
          (c.fieldLabel || '').toLowerCase().includes('своё предложение') ||
          (c.fieldLabel || '').toLowerCase().includes('свое предложение')
      );
      if (hasCustomProposal) return false;
      if (changes.length === 0 && (!req.requestedCalculations || req.requestedCalculations.length === 0)) {
        return false;
      }
      const matched = licenses.find((l) => l.keyHash === req.keyHash);
      return Boolean(matched && matched.active && matched.autoApproveChangeRequests);
    });

    if (autoCandidates.length === 0) return;

    for (const req of autoCandidates) {
      const lic = licenses.find((l) => l.keyHash === req.keyHash);
      if (!lic) continue;
      autoProcessedRequestIdsRef.current.add(req.id);

      const patch = applyChangeRequestToLicense(lic, req, { isAutoApprove: true });

      void (async () => {
        try {
          await updateChangeRequestStatusCloudflare(
            req.id,
            'approved',
            'Автоматический ответ: заявка одобрена автоматически и применена к расчёту.',
            { reviewedBy: 'auto_approve', autoApproved: true, applyChanges: true }
          );

          await updateLicenseCalculationParamsCloudflare(lic.keyHash, {
            rawCipherPreview: patch.rawCipherPreview,
            cipherSnapshot: patch.cipherSnapshot,
            basementOverrides: patch.basementOverrides,
            locked: patch.locked,
            actionLabel: patch.auditEntry.action,
            details: patch.auditEntry.details,
            existingAuditLog: lic.auditLog,
          });

          if (patch.appliedDetails.some((d) => d.startsWith('Доступ к расчётам:'))) {
            await updateLicenseCalculationsCloudflare(lic.keyHash, patch.enabledCalculations);
          }

          showToast(
            `Заявка ${req.id} (${req.requesterName}) одобрена автоматически и применена!`,
            'success'
          );
        } catch (err) {
          autoProcessedRequestIdsRef.current.delete(req.id);
          console.warn('Ошибка авто-одобрения заявки:', err);
        }
      })();
    }
  }, [requests, licenses, isCloudAdmin]);

  // --- Действия над заявками ---

  const handleUpdateChangeRequestStatus = async (
    requestId: string,
    status: ChangeRequestStatus,
    adminNote: string,
    options?: {
      requestedChanges?: ChangeRequestItem[];
      applyChanges?: boolean;
    }
  ) => {
    if (!requireCloudSessionOrToast()) return;
    try {
      const req = requests.find((r) => r.id === requestId);
      const effectiveReq =
        req && Array.isArray(options?.requestedChanges)
          ? { ...req, requestedChanges: options.requestedChanges }
          : req;
      const shouldApply = status === 'approved' && options?.applyChanges !== false;

      await updateChangeRequestStatusCloudflare(requestId, status, adminNote, {
        applyChanges: shouldApply,
        requestedChanges: options?.requestedChanges,
      });

      if (shouldApply && effectiveReq?.keyHash) {
        const lic = licenses.find((l) => l.keyHash === effectiveReq.keyHash);
        if (lic) {
          const patch = applyChangeRequestToLicense(lic, effectiveReq, { isAutoApprove: false });
          await updateLicenseCalculationParamsCloudflare(lic.keyHash, {
            rawCipherPreview: patch.rawCipherPreview,
            cipherSnapshot: patch.cipherSnapshot,
            basementOverrides: patch.basementOverrides,
            locked: patch.locked,
            actionLabel: patch.auditEntry.action,
            details: patch.auditEntry.details,
            existingAuditLog: lic.auditLog,
          });
          if (patch.appliedDetails.some((d) => d.startsWith('Доступ к расчётам:'))) {
            await updateLicenseCalculationsCloudflare(lic.keyHash, patch.enabledCalculations);
          }
        }
      }

      showToast(
        status === 'approved'
          ? 'Заявка одобрена — изменения применены к заблокированному расчёту!'
          : 'Заявка пользователя отклонена.',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка обновления заявки.', 'error');
    }
  };

  const handleDeleteChangeRequest = async (requestId: string) => {
    if (!requireCloudSessionOrToast()) return;
    setPendingConfirm({
      title: 'Удаление заявки',
      message: 'Удалить эту заявку пользователя из Cloudflare D1?',
      confirmLabel: 'Удалить заявку',
      onConfirm: async () => {
        await deleteChangeRequestCloudflare(requestId);
        showToast('Заявка удалена из D1.', 'info');
      },
    });
  };

  // --- Авторизация администратора Cloudflare Worker + D1 ---

  const handleQuickConnectWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setIsAuthBusy(true);
    try {
      const normalized = saveWorkerUrl(quickWorkerUrl);
      setQuickWorkerUrl(normalized);
      const nextHealth = await refreshHealth();
      if (!nextHealth.ok) {
        setAuthError(nextHealth.message);
      } else {
        showToast(`Worker подключён (${normalized}).`, 'success');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Некорректный URL Worker.');
    } finally {
      setIsAuthBusy(false);
    }
  };

  const handleSetupPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (setupPassword.trim().length < 6) {
      setAuthError('Пароль администратора должен содержать не менее 6 символов.');
      return;
    }
    if (setupPassword !== setupPasswordConfirm) {
      setAuthError('Пароли не совпадают.');
      return;
    }
    setIsAuthBusy(true);
    try {
      await setupCloudflareAdminPassword(setupPassword.trim());
      setSetupPassword('');
      setSetupPasswordConfirm('');
      setIsCloudAdmin(true);
      await refreshHealth();
      showToast('Пароль администратора сохранён в D1, вход выполнен!', 'success');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Ошибка настройки пароля.');
    } finally {
      setIsAuthBusy(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!loginPassword) {
      setAuthError('Введите пароль администратора.');
      return;
    }
    setIsAuthBusy(true);
    try {
      await loginCloudflareAdmin(loginPassword);
      setLoginPassword('');
      setIsCloudAdmin(true);
      showToast('Выполнен вход администратора в Cloudflare D1.', 'success');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Неверный пароль или ошибка сети.');
    } finally {
      setIsAuthBusy(false);
    }
  };

  const handleSignOut = () => {
    logoutCloudflareAdmin();
    setIsCloudAdmin(false);
    setAuthError(null);
    showToast('Вы вышли из панели администратора.', 'info');
  };

  const handleSeedDemoKeys = async () => {
    if (!requireCloudSessionOrToast()) return;
    try {
      const added = await seedBuiltInLicensesCloudflare(licenses);
      showToast(
        added > 0
          ? `Перенесено встроенных/старых ключей в D1: ${added}`
          : 'Все встроенные ключи уже есть в D1.',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка импорта ключей в D1', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col antialiased">
      {/* Навигационная панель */}
      <Navbar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        isCloudAdmin={isCloudAdmin}
        health={health}
        totalLicensesCount={licenses.length}
        totalMasterCount={totalMasterCount}
        pendingRequestsCount={pendingRequestsCount}
        appsCount={registeredApps.length}
        onFocusLogin={() => {
          loginInputRef.current?.focus();
          if (!health.configured) setIsConfigModalOpen(true);
        }}
        onSignOut={handleSignOut}
        onOpenCloudConfig={() => setIsConfigModalOpen(true)}
      />

      {/* Основной контент */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {cloudErrorBanner && (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-rose-950/60 border border-rose-700/60 text-xs text-rose-200"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{cloudErrorBanner}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsConfigModalOpen(true)}
                className="px-2.5 py-1 rounded-lg bg-rose-800/60 hover:bg-rose-700 text-white font-semibold cursor-pointer"
              >
                Настройки Cloudflare
              </button>
              <button
                type="button"
                onClick={() => setCloudErrorBanner(null)}
                aria-label="Скрыть предупреждение"
                className="p-1 rounded text-rose-300 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {!healthReady ? (
          <div className="max-w-xl mx-auto mt-10 bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-3">
            <div className="w-10 h-10 mx-auto rounded-full border-2 border-sky-500 border-t-transparent animate-spin" />
            <div className="text-sm font-semibold text-white">
              Подключение к Cloudflare Worker и базе D1...
            </div>
            <p className="text-xs text-slate-400 font-mono truncate">
              {health.workerUrl || 'Проверка конфигурации...'}
            </p>
          </div>
        ) : !isCloudAdmin ? (
          <div
            data-testid="cloud-auth-gate"
            className="max-w-xl mx-auto mt-6 bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-7 space-y-5 shadow-xl"
          >
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-sky-600/20 border border-sky-500/40 flex items-center justify-center text-sky-400 shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-bold text-white">
                  {!health.configured
                    ? 'Подключите бесплатную базу Cloudflare Workers + D1'
                    : health.needsSetup
                    ? 'Первый запуск: задайте пароль администратора'
                    : 'Вход администратора в Единый Центр (Cloudflare D1)'}
                </h2>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {!health.configured
                    ? 'Автоматический локальный режим отключён. Разверните бесплатный Cloudflare Worker с базой D1 (без Google Auth и без привязки карты) и вставьте его URL ниже.'
                    : health.needsSetup
                    ? 'Ваш Cloudflare Worker и база D1 подключены! Придумайте пароль администратора (минимум 6 символов) для защиты реестра лицензий.'
                    : 'Введите пароль администратора. Сессионный токен удерживается только в памяти вкладки и сбрасывается после её закрытия.'}
                </p>
              </div>
            </div>

            {!health.configured ? (
              <form onSubmit={handleQuickConnectWorker} className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-300 block">
                    URL вашего Cloudflare Worker:
                  </label>
                  <input
                    type="url"
                    required
                    value={quickWorkerUrl}
                    onChange={(e) => setQuickWorkerUrl(e.target.value)}
                    placeholder="https://license-core-api.your-name.workers.dev"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white font-mono placeholder-slate-600 focus:outline-none focus:border-sky-500"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="submit"
                    disabled={isAuthBusy || !quickWorkerUrl.trim()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold shadow cursor-pointer disabled:opacity-50"
                  >
                    <Cloud className="w-4 h-4" />
                    <span>{isAuthBusy ? 'Подключение...' : 'Подключить Worker'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsConfigModalOpen(true)}
                    data-testid="auth-gate-open-cloud-btn"
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300 text-xs font-semibold cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Инструкция, worker.js и перенос ключей</span>
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-slate-400">Cloudflare Worker:</span>
                    <span className="inline-flex items-center gap-1.5 font-mono text-sky-300 font-semibold break-all">
                      <Cloud className="w-3.5 h-3.5 shrink-0" />
                      <span>{health.workerUrl}</span>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-900 text-[11px]">
                    <span className="text-slate-400">Статус соединения:</span>
                    <span
                      className={
                        health.ok ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'
                      }
                    >
                      {health.ok ? 'Готово к работе (D1 SQLite)' : health.message}
                    </span>
                  </div>
                </div>

                {health.ok && health.needsSetup ? (
                  <form onSubmit={handleSetupPasswordSubmit} className="space-y-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-300 block">
                        Придумайте пароль администратора (от 6 символов):
                      </label>
                      <input
                        ref={loginInputRef}
                        type="password"
                        required
                        minLength={6}
                        value={setupPassword}
                        onChange={(e) => setSetupPassword(e.target.value)}
                        placeholder="Минимум 6 символов"
                        data-testid="setup-admin-password-input"
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-sky-500"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-300 block">
                        Повторите пароль:
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={setupPasswordConfirm}
                        onChange={(e) => setSetupPasswordConfirm(e.target.value)}
                        placeholder="Повторите пароль"
                        data-testid="setup-admin-password-confirm-input"
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-sky-500"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        type="submit"
                        disabled={isAuthBusy}
                        data-testid="setup-admin-password-btn"
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow cursor-pointer disabled:opacity-50"
                      >
                        <KeyRound className="w-4 h-4" />
                        <span>{isAuthBusy ? 'Сохранение...' : 'Задать пароль и войти'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsConfigModalOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300 text-xs font-semibold cursor-pointer"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span>Настройки и миграция</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleLoginSubmit} className="space-y-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-slate-300 block">
                        Пароль администратора:
                      </label>
                      <input
                        ref={loginInputRef}
                        type="password"
                        required
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Введите пароль администратора Cloudflare D1"
                        data-testid="admin-password-input"
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-sky-500"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <button
                        type="submit"
                        disabled={isAuthBusy || !health.ok}
                        data-testid="auth-gate-login-btn"
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold shadow cursor-pointer disabled:opacity-50"
                      >
                        <LogIn className="w-4 h-4" />
                        <span>{isAuthBusy ? 'Проверка...' : 'Войти в Центр'}</span>
                      </button>
                      {!health.ok && (
                        <button
                          type="button"
                          onClick={() => void refreshHealth()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Повторить проверку</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setIsConfigModalOpen(true)}
                        data-testid="auth-gate-open-cloud-btn"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300 text-xs font-semibold cursor-pointer"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span>Настройки Worker / Перенос ключей</span>
                      </button>
                    </div>
                  </form>
                )}
              </>
            )}

            {authError && (
              <div
                role="alert"
                className="bg-rose-950/60 border border-rose-700/70 rounded-xl p-3.5 flex items-start gap-2 text-xs text-rose-100"
              >
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}
          </div>
        ) : (
          <>
            {activeTab === 'licenses' && (
              <LicensesView
                licenses={licenses}
                isCloudAdmin={isCloudAdmin}
                registeredApps={registeredApps}
                onOpenCreateModal={() => setIsCreateModalOpen(true)}
                onOpenEditModal={(rec) => setEditingLicense(rec)}
                onToggleActive={handleToggleActive}
                onToggleArchive={handleToggleArchive}
                onToggleAutoApprove={handleToggleAutoApprove}
                onDeleteLicense={handleDeleteLicense}
                onUpdateCalculations={handleUpdateCalculations}
                onSaveCalculationParams={handleSaveCalculationParams}
                onSeedDemoKeys={handleSeedDemoKeys}
              />
            )}

            {activeTab === 'masters' && (
              <MasterLicensesView
                licenses={licenses}
                onToggleMasterForApp={handleToggleMasterForApp}
              />
            )}

            {activeTab === 'requests' && (
              <ChangeRequestsView
                requests={requests}
                licenses={licenses}
                onUpdateStatus={handleUpdateChangeRequestStatus}
                onDeleteRequest={handleDeleteChangeRequest}
              />
            )}

            {activeTab === 'apps' && (
              <GitHubAppsView
                licenses={licenses}
                onAppsChanged={() => setRegisteredApps(getAllRegisteredApps())}
              />
            )}

            {activeTab === 'settings' && (
              <div className="space-y-6">
                <AdminCreatorContactCard
                  isCloudAdmin={isCloudAdmin}
                  onNotify={(msg) => showToast(msg, 'info')}
                />

                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Shield className="w-5 h-5 text-emerald-400" />
                      <h3 className="text-sm font-bold text-white">
                        Безопасность Cloudflare Workers + D1 и контроль доступа
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsConfigModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300 text-xs font-semibold cursor-pointer"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Настройки Worker / Сменить пароль / Импорт</span>
                    </button>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed max-w-3xl">
                    Управление лицензиями защищено PBKDF2-хешем пароля и HMAC-SHA256 сессионным токеном администратора в Cloudflare Worker. Личные контакты пользователей (Telegram, телефон) изолированы в таблице{' '}
                    <code className="text-sky-300 font-mono">admin_licenses</code>, а клиентские приложения получают доступ только к хэшу и правам ключа через публичный маршрут{' '}
                    <code className="text-sky-300 font-mono">/api/licenses/:keyHash</code>.
                  </p>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* Подвал страницы */}
      <footer className="border-t border-slate-800/80 bg-slate-900/60 py-4 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>
            Единый Центр Управления Лицензиями • {creatorContact.university}
          </span>
          <span className="font-mono text-slate-400">
            Автор: {creatorContact.shortName} ({creatorContact.telegram})
          </span>
        </div>
      </footer>

      {/* Модальные окна */}
      <CreateLicenseModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={handleCreateLicense}
      />

      <EditLicenseModal
        isOpen={Boolean(editingLicense)}
        license={editingLicense}
        onClose={() => setEditingLicense(null)}
        onSave={handleSaveEdit}
        onToggleMasterForApp={handleToggleMasterForApp}
      />

      <FirebaseConfigModal
        isOpen={isConfigModalOpen}
        onClose={() => setIsConfigModalOpen(false)}
        licenses={licenses}
        requests={requests}
        isCloudAdmin={isCloudAdmin}
        onConfigSaved={() => {
          setQuickWorkerUrl(getConfiguredWorkerUrl());
          setIsCloudAdmin(isCloudflareAdminAuthenticated());
          void refreshHealth();
        }}
      />

      {pendingConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl text-xs">
            <div className="flex items-center gap-2 text-rose-300 font-bold text-sm">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{pendingConfirm.title}</span>
            </div>
            <p className="text-slate-300 leading-relaxed">{pendingConfirm.message}</p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={async () => {
                  const action = pendingConfirm.onConfirm;
                  setPendingConfirm(null);
                  await action();
                }}
                className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
              >
                {pendingConfirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Всплывающий тост */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-2xl border backdrop-blur-md transition-all animate-in fade-in slide-in-from-bottom-3 duration-200 bg-slate-900/95 border-slate-700 text-white text-xs max-w-md">
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : toast.type === 'error' ? (
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : (
            <Sparkles className="w-4 h-4 text-sky-400 shrink-0" />
          )}
          <span className="flex-1 leading-snug">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
