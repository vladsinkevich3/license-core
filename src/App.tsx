/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Единый Центр Управления Лицензиями и Доступами к Расчётам для Приложений на GitHub
 */

import React, { useEffect, useMemo, useState } from 'react';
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
  auth,
  db,
  isFirebaseConfigured as initialFirebaseConfigured,
  FIREBASE_PROJECT_ID,
  isSignedInAdmin,
  signInAdminWithGoogle,
  signOutAdmin,
  tryAutoInitFirebase,
  getGoogleAuthErrorDetails,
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
  setLocalLicensesActive,
  setLocalLicensesArchived,
  subscribeLicenseChanges,
  toggleLocalMasterKeyForApp,
  updateLocalLicenseCalculations,
  updateLocalLicenseOwnerAndContacts,
} from './logic/licenseCore';
import {
  createUnifiedLicenseCloud,
  deleteLicensesCloud,
  seedBuiltInLicensesCloud,
  setLicensesActiveCloud,
  setLicensesArchivedCloud,
  setMasterKeysForAppCloud,
  subscribeAdminCloudLicenses,
  toggleMasterKeyForAppCloud,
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

  // Всплывающее уведомление (Toast)
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(
    null
  );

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
    if (!auth) return;
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      if (user && isSignedInAdmin(user)) {
        showToast(`Выполнен вход администратора: ${user.email}`, 'success');
      }
    });
    return unsub;
  }, [isFirebaseReady]);

  // Слушатель реестра подключённых приложений
  useEffect(() => {
    return subscribeConnectedApps((apps) => {
      setRegisteredApps(apps);
    });
  }, []);

  // Синхронизация лицензий (Cloud или Local)
  useEffect(() => {
    if (isCloudAdmin && db) {
      const unsub = subscribeAdminCloudLicenses(
        (cloudRecords) => {
          setLicenses(cloudRecords);
        },
        (err) => {
          console.warn('Ошибка загрузки лицензий из Firestore:', err);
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
    if (
      !confirm(
        `Вы уверены, что хотите безвозвратно удалить лицензию ${license.keyCode} (${license.ownerName})?`
      )
    ) {
      return;
    }

    if (isCloudAdmin && db) {
      await deleteLicensesCloud([license.keyHash]);
      showToast(`Лицензия ${license.keyCode} удалена из Firebase.`, 'success');
    } else {
      deleteLocalLicense(license.keyHash);
      showToast(`Лицензия ${license.keyCode} удалена локально.`, 'info');
    }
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
    if (confirm('Удалить эту заявку из реестра?')) {
      await deleteChangeRequest(requestId);
      showToast('Заявка удалена.', 'info');
    }
  };

  // Вход / Выход через Google
  const handleGoogleSignIn = async () => {
    try {
      await signInAdminWithGoogle();
    } catch (err) {
      const details = getGoogleAuthErrorDetails(err);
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
        {activeTab === 'licenses' && (
          <LicensesView
            licenses={licenses}
            isCloudAdmin={isCloudAdmin}
            onOpenCreateModal={() => setIsCreateModalOpen(true)}
            onOpenEditModal={(rec) => setEditingLicense(rec)}
            onToggleActive={handleToggleActive}
            onToggleArchive={handleToggleArchive}
            onDeleteLicense={handleDeleteLicense}
            onUpdateCalculations={handleUpdateCalculations}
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
                Реестр лицензий защищён правилом <code className="text-sky-300 font-mono">isAdmin()</code> (вход через Google с разрешённых адресов{' '}
                <span className="font-mono text-emerald-300">vladsinkevich3@gmail.com</span> и{' '}
                <span className="font-mono text-emerald-300">vladautodesk2024@gmail.com</span>). Личные контакты пользователей (телефон, Telegram) хранятся исключительно в изолированной коллекции{' '}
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
        onConfigSaved={() => {
          setIsFirebaseReady(true);
          showToast('Конфигурация Firebase обновлена.', 'success');
        }}
      />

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
