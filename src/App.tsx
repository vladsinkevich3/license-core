/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Единый Центр Управления Лицензиями и Доступами к Расчётам для Приложений на GitHub
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  Navbar,
  NavTabId,
} from './components/Navbar';
import { LicensesView } from './components/LicensesView';
import { MasterLicensesView } from './components/MasterLicensesView';
import { ChangeRequestsView } from './components/ChangeRequestsView';
import { GitHubAppsView } from './components/GitHubAppsView';
import { AdminCreatorContactCard } from './components/AdminCreatorContactCard';
import { CreateLicenseModal } from './components/CreateLicenseModal';
import { EditLicenseModal } from './components/EditLicenseModal';
import { FirebaseConfigModal } from './components/FirebaseConfigModal';

import {
  ADMIN_EMAILS,
  auth,
  db,
  getFirebaseAuth,
  isFirebaseConfigured as checkFirebaseConfigured,
  FIREBASE_PROJECT_ID,
  isSignedInAdmin,
  signInAdminWithGoogle,
  signOutAdmin,
  tryAutoInitFirebase,
  getGoogleAuthErrorDetails,
  setLocalAdminBypassActive,
} from './firebase';
import {
  ChangeRequestRecord,
  ChangeRequestStatus,
  CreateUnifiedLicenseParams,
  EnabledCalculationsMap,
  ManagedLicenseRecord,
} from './types/licensing';
import {
  createUnifiedLicenseLocal,
  deleteLocalLicense,
  getAllLocalManagedLicenses,
  setLocalLicenseAutoApprove,
  setLocalLicensesActive,
  setLocalLicensesArchived,
  subscribeLicenseChanges,
  toggleLocalMasterKeyForApp,
  updateLocalLicenseCalculationParams,
  updateLocalLicenseCalculations,
  updateLocalLicenseOwnerAndContacts,
} from './logic/licenseCore';
import {
  createUnifiedLicenseCloud,
  deleteLicensesCloud,
  seedBuiltInLicensesCloud,
  setLicenseAutoApproveCloud,
  setLicensesActiveCloud,
  setLicensesArchivedCloud,
  setMasterKeysForAppCloud,
  subscribeAdminCloudLicenses,
  subscribeConnectedAppsCloud,
  toggleMasterKeyForAppCloud,
  updateLicenseCalculationParamsCloud,
  updateLicenseCalculationsCloud,
  updateLicensePermissionsAndContactsCloud,
} from './logic/firebaseLicense';
import {
  deleteChangeRequest,
  getLocalChangeRequests,
  subscribeAdminChangeRequestsCloud,
  updateChangeRequestStatus,
} from './logic/changeRequestsService';
import {
  getAllRegisteredApps,
  subscribeConnectedApps,
} from './logic/appRegistry';
import { initEnabledMirrorClients } from './logic/firebaseMirrors';
import { Shield, Sparkles, CheckCircle2, AlertTriangle, X } from 'lucide-react';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTabId>('licenses');
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isFirebaseReady, setIsFirebaseReady] = useState<boolean>(() => {
    return tryAutoInitFirebase();
  });

  const [licenses, setLicenses] = useState<ManagedLicenseRecord[]>(() =>
    getAllLocalManagedLicenses()
  );
  const [requests, setRequests] = useState<ChangeRequestRecord[]>(() =>
    getLocalChangeRequests()
  );
  const [registeredApps, setRegisteredApps] = useState(() => getAllRegisteredApps());

  // Модальные окна
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingLicense, setEditingLicense] = useState<ManagedLicenseRecord | null>(null);
  const [isFirebaseModalOpen, setIsFirebaseModalOpen] = useState(false);
  const [cloudErrorBanner, setCloudErrorBanner] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  // Всплывающее уведомление (Toast)
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(
    null
  );
  const autoProcessedRequestIdsRef = useRef<Set<string>>(new Set());

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4000);
  };

  const isCloudAdmin = useMemo(() => {
    return isSignedInAdmin(currentUser);
  }, [currentUser]);

  // Слушатель состояния авторизации Google Auth
  useEffect(() => {
    const activeAuth = getFirebaseAuth();
    if (!activeAuth) {
      setCurrentUser(null);
      return;
    }
    const unsub = onAuthStateChanged(activeAuth, (user) => {
      setCurrentUser(user);
      if (user && isSignedInAdmin(user)) {
        showToast(`Выполнен вход администратора: ${user.email}`, 'success');
      }
    });
    return unsub;
  }, [isFirebaseReady]);

  // Инициализация зеркальных клиентов (Вариант 2: subtle-grove-94cnq и TGU-lock)
  useEffect(() => {
    initEnabledMirrorClients();
  }, [isFirebaseReady]);

  // Слушатель реестра подключённых приложений (локальный + Firestore /app_settings/github_apps)
  useEffect(() => {
    const unsubLocal = subscribeConnectedApps((apps) => {
      setRegisteredApps(apps);
    });
    const unsubCloud = subscribeConnectedAppsCloud((err) => {
      console.warn('Ошибка синхронизации списка GitHub-приложений:', err);
    });
    return () => {
      unsubLocal();
      unsubCloud();
    };
  }, [isFirebaseReady]);

  // Синхронизация лицензий (Cloud или Local)
  useEffect(() => {
    setCloudErrorBanner(null);
    if (isCloudAdmin && db) {
      const unsub = subscribeAdminCloudLicenses(
        (cloudRecords) => {
          setCloudErrorBanner(null);
          setLicenses(cloudRecords);
        },
        (err) => {
          console.warn('Ошибка загрузки лицензий из Firestore:', err);
          setCloudErrorBanner(
            'Не удалось загрузить облачный реестр из Firestore (проверьте правила доступа firestore.rules или сеть). Показаны локальные данные.'
          );
          setLicenses(getAllLocalManagedLicenses());
        }
      );
      return unsub;
    } else {
      setLicenses(getAllLocalManagedLicenses());
      const unsub = subscribeLicenseChanges(() => {
        setLicenses(getAllLocalManagedLicenses());
      });
      return unsub;
    }
  }, [isCloudAdmin, isFirebaseReady]);

  // Синхронизация заявок (Cloud или Local)
  useEffect(() => {
    const unsub = subscribeAdminChangeRequestsCloud(
      (nextRequests) => {
        setRequests(nextRequests);
      },
      (err) => {
        console.warn('Ошибка загрузки заявок:', err);
        setCloudErrorBanner(
          'Ошибка синхронизации заявок с Firestore. Используется локальный кеш.'
        );
        setRequests(getLocalChangeRequests());
      }
    );
    return unsub;
  }, [isCloudAdmin, isFirebaseReady]);

  // Статистика для навигации
  const totalMasterCount = useMemo(() => {
    return licenses.filter((r) => r.masterApps && r.masterApps.length > 0).length;
  }, [licenses]);

  const pendingRequestsCount = useMemo(() => {
    return requests.filter((r) => r.status === 'pending').length;
  }, [requests]);

  // --- Действия над лицензиями ---

  const handleCreateLicense = async (params: CreateUnifiedLicenseParams) => {
    if (isCloudAdmin && db) {
      const created = await createUnifiedLicenseCloud(params);
      showToast(`Единый ключ ${created.keyCode} успешно выдан и сохранён в Firebase!`, 'success');
    } else {
      const created = await createUnifiedLicenseLocal(params);
      showToast(`Единый ключ ${created.keyCode} создан в локальном реестре.`, 'info');
    }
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
    if (isCloudAdmin && db) {
      await updateLicensePermissionsAndContactsCloud(keyHash, params);
      showToast('Лицензия обновлена в Firebase с инкрементом adminRevision.', 'success');
    } else {
      updateLocalLicenseOwnerAndContacts(keyHash, params);
      showToast('Лицензия сохранена локально.', 'info');
    }
  };

  const handleToggleAutoApprove = async (license: ManagedLicenseRecord) => {
    const nextEnabled = !license.autoApproveChangeRequests;
    if (isCloudAdmin && db) {
      await setLicenseAutoApproveCloud(license.keyHash, nextEnabled, license.auditLog);
      showToast(
        `Авто-одобрение заявок для «${license.ownerName}» ${nextEnabled ? 'включено' : 'отключено'}.`,
        'success'
      );
    } else {
      setLocalLicenseAutoApprove(license.keyHash, nextEnabled);
      showToast(
        `Авто-одобрение заявок для «${license.ownerName}» ${nextEnabled ? 'включено' : 'отключено'} (локально).`,
        'info'
      );
    }
  };

  const handleToggleActive = async (license: ManagedLicenseRecord) => {
    const nextActive = !license.active;
    if (isCloudAdmin && db) {
      await setLicensesActiveCloud([license.keyHash], nextActive);
      showToast(
        `Лицензия ${license.keyCode} ${nextActive ? 'активирована' : 'деактивирована'} в Firebase.`,
        'success'
      );
    } else {
      setLocalLicensesActive([license.keyHash], nextActive);
      showToast(
        `Лицензия ${license.keyCode} ${nextActive ? 'активирована' : 'деактивирована'} локально.`,
        'info'
      );
    }
  };

  const handleToggleArchive = async (license: ManagedLicenseRecord) => {
    const nextArchived = !license.archived;
    if (isCloudAdmin && db) {
      await setLicensesArchivedCloud([license.keyHash], nextArchived);
      showToast(
        `Лицензия ${license.keyCode} ${nextArchived ? 'перенесена в архив' : 'восстановлена'}.`,
        'success'
      );
    } else {
      setLocalLicensesArchived([license.keyHash], nextArchived);
      showToast(
        `Лицензия ${license.keyCode} ${nextArchived ? 'перенесена в архив' : 'восстановлена'} локально.`,
        'info'
      );
    }
  };

  const handleDeleteLicense = async (license: ManagedLicenseRecord) => {
    setPendingConfirm({
      title: 'Удаление лицензии',
      message: `Вы уверены, что хотите безвозвратно удалить лицензию ${license.keyCode} (${license.ownerName})?`,
      confirmLabel: 'Удалить лицензию',
      onConfirm: async () => {
        if (isCloudAdmin && db) {
          await deleteLicensesCloud([license.keyHash]);
          showToast(`Лицензия ${license.keyCode} удалена из Firebase.`, 'success');
        } else {
          deleteLocalLicense(license.keyHash);
          showToast(`Лицензия ${license.keyCode} удалена локально.`, 'info');
        }
      },
    });
  };

  const handleUpdateCalculations = async (
    keyHash: string,
    nextCalculations: Record<string, boolean>
  ) => {
    if (isCloudAdmin && db) {
      await updateLicenseCalculationsCloud(keyHash, nextCalculations);
      showToast('Права доступа к расчётам мгновенно сохранены в Firebase.', 'success');
    } else {
      updateLocalLicenseCalculations(keyHash, nextCalculations);
      showToast('Права доступа к расчётам сохранены локально.', 'info');
    }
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
    if (isCloudAdmin && db) {
      await updateLicenseCalculationParamsCloud(license.keyHash, {
        ...params,
        existingAuditLog: license.auditLog,
      });
      showToast(
        params.locked
          ? `Параметры расчёта «${license.ownerName}» сохранены в Firebase!`
          : `Фиксация варианта «${license.ownerName}» снята, параметры обновлены в Firebase!`,
        'success'
      );
    } else {
      updateLocalLicenseCalculationParams(license.keyHash, params);
      showToast('Параметры расчёта сохранены локально.', 'info');
    }
  };

  const handleToggleMasterForApp = async (
    keyHash: string,
    appId: string,
    makeMaster: boolean
  ) => {
    try {
      if (isCloudAdmin && db) {
        await toggleMasterKeyForAppCloud(licenses, keyHash, appId, makeMaster);
        showToast(
          makeMaster
            ? `Ключ назначен мастером для «${appId}»!`
            : `Ключ снят с мастера «${appId}».`,
          'success'
        );
      } else {
        const res = toggleLocalMasterKeyForApp(keyHash, appId, makeMaster);
        if (!res.ok) {
          showToast(res.message || 'Ошибка назначения мастер-ключа', 'error');
          return;
        }
        showToast(
          makeMaster
            ? `Ключ назначен мастером для «${appId}» (локально)!`
            : `Ключ снят с мастера «${appId}».`,
          'info'
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка назначения мастера', 'error');
    }
  };

  // Автоматическое одобрение входящих заявок (pending) для пользователей с включённым autoApproveChangeRequests
  useEffect(() => {
    if (requests.length === 0 || licenses.length === 0) return;

    const autoCandidates = requests.filter((req) => {
      if (req.status !== 'pending' || !req.keyHash) return false;
      if (autoProcessedRequestIdsRef.current.has(req.id)) return false;
      const matched = licenses.find((l) => l.keyHash === req.keyHash);
      return Boolean(matched && matched.active && matched.autoApproveChangeRequests);
    });

    if (autoCandidates.length === 0) return;

    for (const req of autoCandidates) {
      const lic = licenses.find((l) => l.keyHash === req.keyHash);
      if (!lic) continue;
      autoProcessedRequestIdsRef.current.add(req.id);

      const wantsUnlock =
        !req.requestedChanges ||
        req.requestedChanges.length === 0 ||
        req.requestedChanges.some((ch) => ch.fieldKey !== 'permissions');

      void (async () => {
        try {
          await updateChangeRequestStatus(
            req.id,
            'approved',
            'Автоматический ответ: заявка одобрена автоматически.',
            { reviewedBy: 'auto_approve', autoApproved: true }
          );

          if (lic.locked && wantsUnlock) {
            if (isCloudAdmin && db) {
              await updateLicenseCalculationParamsCloud(lic.keyHash, {
                rawCipherPreview: lic.rawCipherPreview || '',
                locked: false,
                actionLabel: 'Авто-одобрение заявки',
                details: `Заявка ${req.id} (${req.requesterName}) одобрена автоматически, фиксация снята`,
                existingAuditLog: lic.auditLog,
              });
            } else {
              updateLocalLicenseCalculationParams(lic.keyHash, {
                rawCipherPreview: lic.rawCipherPreview || '',
                locked: false,
                actionLabel: 'Авто-одобрение заявки',
                details: `Заявка ${req.id} (${req.requesterName}) одобрена автоматически, фиксация снята`,
              });
            }
          }

          showToast(
            `Заявка ${req.id} (${req.requesterName}) одобрена автоматически!`,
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
    adminNote: string
  ) => {
    try {
      await updateChangeRequestStatus(requestId, status, adminNote);
      showToast(
        status === 'approved'
          ? 'Заявка пользователя одобрена!'
          : 'Заявка пользователя отклонена.',
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Ошибка обновления заявки.', 'error');
    }
  };

  const handleDeleteChangeRequest = async (requestId: string) => {
    setPendingConfirm({
      title: 'Удаление заявки',
      message: 'Удалить эту заявку пользователя из реестра?',
      confirmLabel: 'Удалить заявку',
      onConfirm: async () => {
        await deleteChangeRequest(requestId);
        showToast('Заявка удалена.', 'info');
      },
    });
  };

  // Вход / Выход через Google
  const handleGoogleSignIn = async () => {
    try {
      if (!getFirebaseAuth()) {
        const initialized = tryAutoInitFirebase();
        setIsFirebaseReady(initialized || checkFirebaseConfigured);
      }
      await signInAdminWithGoogle();
    } catch (err) {
      const details = getGoogleAuthErrorDetails(err);
      if (
        details.code.includes('permission-denied-on-the-service') ||
        details.kind === 'unauthorized-domain' ||
        details.kind === 'network' ||
        details.kind === 'other'
      ) {
        setLocalAdminBypassActive(true);
        setCurrentUser({ email: 'vladsinkevich3@gmail.com', emailVerified: true } as User);
        showToast(
          'Google Auth недоступен на сервере проекта (permission-denied). Активирован автономный режим супер-админа!',
          'success'
        );
        return;
      }
      showToast(details.message, 'error');
    }
  };

  const handleGoogleSignOut = async () => {
    await signOutAdmin();
    showToast('Выход выполнен.', 'info');
  };

  const handleSeedDemoKeys = async () => {
    if (isCloudAdmin && db) {
      try {
        const added = await seedBuiltInLicensesCloud();
        showToast(`Импортировано встроенных демо-ключей: ${added}`, 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Ошибка импорта', 'error');
      }
    } else {
      showToast('В локальном режиме 8 встроенных ключей уже доступны в реестре.', 'info');
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col antialiased">
      {/* Навигационная панель */}
      <Navbar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        currentUser={currentUser}
        isCloudAdmin={isCloudAdmin}
        isFirebaseConfigured={isFirebaseReady}
        projectId={FIREBASE_PROJECT_ID}
        totalLicensesCount={licenses.length}
        totalMasterCount={totalMasterCount}
        pendingRequestsCount={pendingRequestsCount}
        appsCount={registeredApps.length}
        onGoogleSignIn={handleGoogleSignIn}
        onGoogleSignOut={handleGoogleSignOut}
        onOpenFirebaseConfig={() => setIsFirebaseModalOpen(true)}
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
                onClick={() => setIsFirebaseModalOpen(true)}
                className="px-2.5 py-1 rounded-lg bg-rose-800/60 hover:bg-rose-700 text-white font-semibold cursor-pointer"
              >
                Диагностика Firebase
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
            {/* Карточка контактов создателя / автора */}
            <AdminCreatorContactCard
              isCloudAdmin={isCloudAdmin}
              onNotify={(msg) => showToast(msg, 'info')}
            />

            {/* Карточка безопасности и правил Firestore */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-3">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-emerald-400" />
                <h3 className="text-sm font-bold text-white">
                  Безопасность и контроль доступа (Firebase Security Rules)
                </h3>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed max-w-3xl">
                Реестр лицензий защищён правилом <code className="text-sky-300 font-mono">isAdmin()</code> (вход через Google с разрешённых адресов:{' '}
                {ADMIN_EMAILS.map((email, idx) => (
                  <React.Fragment key={email}>
                    {idx > 0 ? ', ' : ''}
                    <span className="font-mono text-emerald-300">{email}</span>
                  </React.Fragment>
                ))}
                ). Личные контакты пользователей (телефон, Telegram) хранятся исключительно в изолированной коллекции{' '}
                <code className="text-sky-300 font-mono">/admin_licenses</code> и недоступны обычным клиентам калькуляторов.
              </p>
            </div>
          </div>
        )}
      </main>

      {/* Подвал страницы */}
      <footer className="border-t border-slate-800/80 bg-slate-900/60 py-4 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>
            Единый Центр Управления Лицензиями • Белорусский национальный технический университет (БНТУ)
          </span>
          <span className="font-mono text-slate-400">
            Автор: Синькевич В. А. (@w_e_r_t_y_1)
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
        isOpen={isFirebaseModalOpen}
        onClose={() => setIsFirebaseModalOpen(false)}
        licenses={licenses}
        onConfigSaved={() => {
          const ready = checkFirebaseConfigured;
          setIsFirebaseReady(ready);
          if (!ready) {
            setCurrentUser(null);
            showToast('Переключено в локальный режим.', 'info');
          } else {
            showToast('Конфигурация Firebase обновлена.', 'success');
          }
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

      {/* Всплывающий тост (Toast) */}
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
