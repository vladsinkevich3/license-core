/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Рабочее пространство модуля «ТГУ-Калькулятор» (БНТУ)
 * без локальной админ-панели и Firebase — полностью на единой лицензии Cloudflare D1 (ЕЦУЛ).
 */

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { Shield, Save, RotateCcw } from 'lucide-react';
import { Header, TguNavTab } from './components/Header';
import { TguCalculator } from './components/TguCalculator';
import { TguProjectsModal } from './components/TguProjectsModal';
import { InstructionModal } from './components/InstructionModal';
import { ChangeRequestModal } from '../../components/ChangeRequestModal';
import {
  TguCourseworkInput,
  DEFAULT_TGU_SARATOV_MOSCOW_INPUT,
  calculateTguCoursework,
} from './logic/tguCalculations';
import { TGU_BOILERS_CATALOG } from './data/tguBoilers';
import { TGU_FUEL_VARIANTS } from './data/tguFuels';
import {
  LicenseStatus,
  ManagedLicenseRecord,
  getLicenseStatus,
  getActiveKeyHash,
  getLockedSnapshot,
  isCalculationLocked,
  isMasterLicenseActive,
  isModuleAllowed,
  lockCalculation,
  clearCalculationLock,
  subscribeLicenseChanges,
  syncLockToCloud,
  subscribeToActiveLicenseCloud,
} from './logic/licenseBridge';
import {
  getLockedStateForSubject,
  updateLocalLicenseCalculationParams,
} from '../../logic/licenseCore';
import {
  isCloudflareAdminAuthenticated,
  loginCloudflareAdmin,
} from '../../logic/cloudflareApi';
import { updateLicenseCalculationParamsCloudflare } from '../../logic/cloudflareHubService';
import {
  CreatorContactInfo,
  getLocalCreatorContact,
  getSafeTelegramUrl,
  subscribeCreatorContactChanges,
  fetchCreatorContactFromCloud,
} from '../../logic/creatorSettings';

const VALID_TGU_TABS: ReadonlySet<string> = new Set([
  'overview',
  'volumes',
  'furnace',
  'economizer',
  'aerodynamics',
  'scheme',
  'tep',
  'report',
]);

const TGU_FUEL_OPTIONS = TGU_FUEL_VARIANTS.map((f) => ({ code: f.code, name: f.name }));
const TGU_BOILER_OPTIONS = TGU_BOILERS_CATALOG.map((b) => ({
  id: b.id,
  name: b.name,
  nominalCapacity: b.nominalCapacity,
  capacityUnit: b.capacityUnit,
}));

export interface TguAdminInspectTarget {
  license: ManagedLicenseRecord;
  sourceMode?: 'cloud' | 'local';
}

export interface TguWorkspaceProps {
  adminInspectTarget?: TguAdminInspectTarget | null;
  onExitAdminInspect?: () => void;
  onAdminInspectSaved?: (license: ManagedLicenseRecord) => void;
  instructionOpenSignal?: number;
  onSecretAdminTrigger?: () => void;
  onBackToLauncher?: () => void;
}

interface AdminEditState {
  target: TguAdminInspectTarget;
  keepLocked: boolean;
  saving: boolean;
  prevDraftInput: TguCourseworkInput;
  prevCommittedInput: TguCourseworkInput;
  prevLocked: boolean;
}

function hasTguSnapshotData(val: unknown): val is Partial<TguCourseworkInput> {
  return Boolean(
    val &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      Object.keys(val as Record<string, unknown>).length > 0
  );
}

function formatTguVariantPreview(inp: TguCourseworkInput): string {
  const bName = TGU_BOILERS_CATALOG.find((b) => b.id === inp.boilerId)?.name || inp.boilerId;
  return `Шифр ${inp.fuelCode}, ${bName} (β=${inp.loadRatio}, ϑух=${inp.exitGasTempC}°C)`;
}

function getInitialTguState(): {
  input: TguCourseworkInput;
  locked: boolean;
} {
  const isMaster = isMasterLicenseActive();
  const status = getLicenseStatus();
  const isLicensed = isMaster || isModuleAllowed('calc_5') || status.cipher || status.basement;
  if (isLicensed && !isMaster && isCalculationLocked('cipher')) {
    const snap = getLockedSnapshot<unknown>('cipher');
    if (hasTguSnapshotData(snap)) {
      return {
        input: { ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT, ...snap },
        locked: true,
      };
    }
  }
  return { input: DEFAULT_TGU_SARATOV_MOSCOW_INPUT, locked: false };
}

export const TguWorkspace: React.FC<TguWorkspaceProps> = ({
  adminInspectTarget,
  onExitAdminInspect,
  onAdminInspectSaved,
  instructionOpenSignal,
  onSecretAdminTrigger,
  onBackToLauncher,
}) => {
  const initialTgu = useMemo(() => getInitialTguState(), []);
  const [draftInput, setDraftInput] = useState<TguCourseworkInput>(() => initialTgu.input);
  const [committedInput, setCommittedInput] = useState<TguCourseworkInput>(() => initialTgu.input);
  const [isVariantLocked, setIsVariantLocked] = useState<boolean>(() => initialTgu.locked);

  const [tguLicenseStatus, setTguLicenseStatus] = useState<LicenseStatus>(() => getLicenseStatus());
  const [isTguMasterMode, setIsTguMasterMode] = useState<boolean>(() => isMasterLicenseActive());
  const [tguCipherKeyHash, setTguCipherKeyHash] = useState<string | null>(() =>
    getActiveKeyHash('cipher')
  );
  const [tguBasementKeyHash, setTguBasementKeyHash] = useState<string | null>(() =>
    getActiveKeyHash('basement')
  );

  const [activeTab, setActiveTab] = useState<string>('overview');
  const [isProjectsModalOpen, setIsProjectsModalOpen] = useState<boolean>(false);
  const [isChangeRequestModalOpen, setIsChangeRequestModalOpen] = useState<boolean>(false);
  const [isInstructionModalOpen, setIsInstructionModalOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem('hide_tgu_instructions_on_startup') !== 'true';
    } catch {
      return true;
    }
  });
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [creatorInfo, setCreatorInfo] = useState<CreatorContactInfo>(() =>
    getLocalCreatorContact()
  );

  const [adminEditState, setAdminEditState] = useState<AdminEditState | null>(null);
  const [showCfAdminPrompt, setShowCfAdminPrompt] = useState(false);
  const [cfAdminPromptPw, setCfAdminPromptPw] = useState('');
  const [cfAdminPromptErr, setCfAdminPromptErr] = useState<string | null>(null);
  const [cfAdminPromptBusy, setCfAdminPromptBusy] = useState(false);

  const toastTimerRef = useRef<number | null>(null);
  const lastInspectKeyRef = useRef<string | null>(null);
  const isAdminEditModeRef = useRef(false);
  const committedInputRef = useRef(committedInput);
  isAdminEditModeRef.current = adminEditState !== null;
  committedInputRef.current = committedInput;

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 3800);
  }, []);

  useEffect(() => {
    if (instructionOpenSignal && instructionOpenSignal > 0) {
      setIsInstructionModalOpen(true);
    }
  }, [instructionOpenSignal]);

  // Загрузка расчёта пользователя при переходе из ЕЦУЛ («Загрузить себе»)
  useEffect(() => {
    if (!adminInspectTarget) {
      lastInspectKeyRef.current = null;
      return;
    }
    const inspectSignature = `${adminInspectTarget.license.keyHash}_${adminInspectTarget.license.adminRevision || 0}`;
    if (lastInspectKeyRef.current === inspectSignature && adminEditState) {
      return;
    }
    lastInspectKeyRef.current = inspectSignature;

    const rec = adminInspectTarget.license;
    const slotTgu = rec.calculationStates?.tgu_1;
    const rawSnap = hasTguSnapshotData(slotTgu?.snapshot) ? slotTgu?.snapshot : rec.cipherSnapshot;
    const loadedInput = hasTguSnapshotData(rawSnap)
      ? { ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT, ...rawSnap }
      : { ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT };

    setAdminEditState((prev) => ({
      target: adminInspectTarget,
      keepLocked: Boolean(slotTgu ? slotTgu.locked : rec.locked),
      saving: false,
      prevDraftInput: prev ? prev.prevDraftInput : draftInput,
      prevCommittedInput: prev ? prev.prevCommittedInput : committedInput,
      prevLocked: prev ? prev.prevLocked : isVariantLocked,
    }));

    setDraftInput(loadedInput);
    setCommittedInput(loadedInput);
    setIsVariantLocked(false);
    setIsInstructionModalOpen(false);
    setActiveTab('overview');
    showToast(
      `Загружен расчёт ТГУ пользователя «${rec.ownerName}» (${rec.keyCode}) для редактирования.`
    );
  }, [adminInspectTarget, adminEditState, draftInput, committedInput, isVariantLocked, showToast]);

  // Контакты разработчика
  useEffect(() => {
    const unsub = subscribeCreatorContactChanges((next) => setCreatorInfo(next));
    void fetchCreatorContactFromCloud();
    return unsub;
  }, []);

  // Синхронизация локального состояния лицензии ТГУ
  useEffect(() => {
    const unsubscribe = subscribeLicenseChanges(() => {
      if (isAdminEditModeRef.current) return;
      const nextTguMaster = isMasterLicenseActive();
      const nextTguStatus = getLicenseStatus();
      const nextLocked = !nextTguMaster && isCalculationLocked('cipher');
      setIsTguMasterMode(nextTguMaster);
      setIsVariantLocked(nextLocked);
      if (nextLocked) {
        const snap = getLockedSnapshot<unknown>('cipher');
        if (hasTguSnapshotData(snap)) {
          const restored: TguCourseworkInput = {
            ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT,
            ...committedInputRef.current,
            ...snap,
          };
          if (JSON.stringify(restored) !== JSON.stringify(committedInputRef.current)) {
            setDraftInput(restored);
            setCommittedInput(restored);
          }
        }
      }
      setTguLicenseStatus((prev) => {
        const wasLicensed = prev.cipher || prev.basement;
        const nowLicensed =
          nextTguStatus.cipher ||
          nextTguStatus.basement ||
          nextTguMaster ||
          isModuleAllowed('calc_5');
        if (wasLicensed && !nowLicensed) {
          setDraftInput(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
          setCommittedInput(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
          setIsVariantLocked(false);
        }
        return nextTguStatus;
      });
      setTguCipherKeyHash(getActiveKeyHash('cipher'));
      setTguBasementKeyHash(getActiveKeyHash('basement'));
    });
    return unsubscribe;
  }, []);

  // Облачная синхронизация активного слота tgu_1 через Cloudflare D1
  useEffect(() => {
    const activeHash = tguCipherKeyHash || tguBasementKeyHash;
    if (
      (!tguLicenseStatus.cipher && !tguLicenseStatus.basement && !isModuleAllowed('calc_5')) ||
      !activeHash
    ) {
      return;
    }
    return subscribeToActiveLicenseCloud('cipher', activeHash, {
      onRevoked: () => {
        if (isAdminEditModeRef.current) return;
        setIsVariantLocked(false);
        setDraftInput(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
        setCommittedInput(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
        showToast('Ваша лицензия ТГУ отключена администратором.');
      },
      onRemoteUpdate: (payload, isAdminPush) => {
        if (isAdminEditModeRef.current) return;
        const nextStatus = getLicenseStatus();
        const nextMaster = isMasterLicenseActive() || Boolean(payload.isMaster);
        setTguLicenseStatus(nextStatus);
        setIsTguMasterMode(nextMaster);

        if (!payload.hasTguAccess) {
          setIsVariantLocked(false);
          setDraftInput(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
          setCommittedInput(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
          if (isAdminPush) {
            showToast('Доступ к модулю ТГУ отключён администратором.');
          }
          return;
        }
        if (nextMaster) {
          setIsVariantLocked(false);
          if (isAdminPush) {
            showToast('Администратор включил мастер-доступ ТГУ!');
          }
          return;
        }
        if (payload.locked && hasTguSnapshotData(payload.cipherSnapshot)) {
          const restored: TguCourseworkInput = {
            ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT,
            ...committedInputRef.current,
            ...payload.cipherSnapshot,
          };
          const preview = payload.rawCipherPreview || formatTguVariantPreview(restored);
          lockCalculation('cipher', restored, preview);
          setDraftInput(restored);
          setCommittedInput(restored);
          setIsVariantLocked(true);
          if (isAdminPush) {
            showToast('Параметры ТГУ обновлены, расчёт пересчитан и зафиксирован.');
          }
        } else if (!payload.locked && isAdminPush) {
          clearCalculationLock('cipher');
          setIsVariantLocked(false);
          showToast('Права или фиксация варианта ТГУ обновлены администратором.');
        }
      },
    });
  }, [
    tguLicenseStatus.cipher,
    tguLicenseStatus.basement,
    tguCipherKeyHash,
    tguBasementKeyHash,
    showToast,
  ]);

  const isAdminEditMode = adminEditState !== null;
  const effectiveTguMaster = isTguMasterMode || isAdminEditMode;
  const effectiveTguLicensed =
    effectiveTguMaster ||
    tguLicenseStatus.cipher ||
    tguLicenseStatus.basement ||
    isModuleAllowed('calc_5');
  const isBothTguKeysActive = effectiveTguLicensed;

  const calculation = useMemo(() => calculateTguCoursework(committedInput), [committedInput]);
  const isDirty = useMemo(
    () => JSON.stringify(draftInput) !== JSON.stringify(committedInput),
    [draftInput, committedInput]
  );

  const requireTguLicense = useCallback(
    (message?: string) => {
      showToast(
        message ||
          'Для расчёта других вариантов перейдите на главный экран (кнопка «Главный экран») и активируйте ключ с доступом к ТГУ.'
      );
    },
    [showToast]
  );

  const handleChangeDraftInput = useCallback(
    (next: TguCourseworkInput) => {
      if (isVariantLocked && effectiveTguLicensed && !effectiveTguMaster) {
        const updatedMeta: TguCourseworkInput = {
          ...draftInput,
          studentName: next.studentName,
          groupName: next.groupName,
        };
        setDraftInput(updatedMeta);
        setCommittedInput((prev) => ({
          ...prev,
          studentName: next.studentName,
          groupName: next.groupName,
        }));
        return;
      }
      setDraftInput(next);
    },
    [draftInput, isVariantLocked, effectiveTguLicensed, effectiveTguMaster]
  );

  const handleCancelAdminWorkspaceEdit = useCallback(() => {
    if (!adminEditState) return;
    setDraftInput(adminEditState.prevDraftInput);
    setCommittedInput(adminEditState.prevCommittedInput);
    setIsVariantLocked(adminEditState.prevLocked);
    setAdminEditState(null);
    lastInspectKeyRef.current = null;
    onExitAdminInspect?.();
  }, [adminEditState, onExitAdminInspect]);

  const executeSaveAdminWorkspaceEdit = useCallback(async () => {
    if (!adminEditState || adminEditState.saving) return;
    const { target, keepLocked } = adminEditState;
    const isCloud = target.sourceMode !== 'local' && target.license.source !== 'local';

    if (isCloud && !isCloudflareAdminAuthenticated()) {
      setShowCfAdminPrompt(true);
      return;
    }

    setAdminEditState((prev) => (prev ? { ...prev, saving: true } : null));
    try {
      const nextInput: TguCourseworkInput = { ...draftInput };
      setCommittedInput(nextInput);
      const preview = formatTguVariantPreview(nextInput);

      const nowIso = new Date().toISOString();
      const slotSnapshotObj = nextInput as unknown as Record<string, unknown>;
      if (isCloud) {
        await updateLicenseCalculationParamsCloudflare(target.license.keyHash, {
          calcKey: 'tgu_1',
          slotSnapshot: slotSnapshotObj,
          locked: keepLocked,
          rawCipherPreview: preview,
          lastAppId: 'tgu',
          actionLabel: 'Обновление расчёта ТГУ из ЕЦУЛ',
          details: preview,
          existingAuditLog: target.license.auditLog,
        });
      } else {
        updateLocalLicenseCalculationParams(target.license.keyHash, {
          calcKey: 'tgu_1',
          cipherSnapshot: slotSnapshotObj,
          locked: keepLocked,
          rawCipherPreview: preview,
          actionLabel: 'Обновление расчёта ТГУ',
          details: preview,
        });
      }

      const activeKey = tguCipherKeyHash || tguBasementKeyHash;
      if (activeKey === target.license.keyHash) {
        if (keepLocked) {
          lockCalculation('cipher', nextInput, preview);
          setIsVariantLocked(true);
        } else {
          clearCalculationLock('cipher');
          setIsVariantLocked(false);
        }
      }

      const nextCalcStates = {
        ...(target.license.calculationStates || {}),
        tgu_1: {
          locked: keepLocked,
          lockedAt: keepLocked ? target.license.calculationStates?.tgu_1?.lockedAt || nowIso : null,
          rawCipherPreview: preview,
          snapshot: slotSnapshotObj,
          updatedAt: nowIso,
          revision: (target.license.calculationStates?.tgu_1?.revision ?? 0) + 1,
        },
      };

      const updatedLicense: ManagedLicenseRecord = {
        ...target.license,
        calculationStates: nextCalcStates,
        locked: Object.values(nextCalcStates).some((s) => Boolean(s?.locked)),
        rawCipherPreview: preview,
        lastAppId: 'tgu',
        adminRevision: (target.license.adminRevision || 0) + 1,
        updatedAt: nowIso,
      };

      setAdminEditState(null);
      lastInspectKeyRef.current = null;
      showToast(`Параметры ТГУ сохранены пользователю ${target.license.ownerName} (${preview})!`);
      onAdminInspectSaved?.(updatedLicense);
    } catch (err) {
      setAdminEditState((prev) => (prev ? { ...prev, saving: false } : null));
      showToast(err instanceof Error ? err.message : 'Ошибка сохранения параметров расчёта.');
    }
  }, [adminEditState, draftInput, onAdminInspectSaved, showToast, tguBasementKeyHash, tguCipherKeyHash]);

  const handleCalculate = useCallback(() => {
    if (isVariantLocked && effectiveTguLicensed && !effectiveTguMaster) {
      showToast('Вариант уже зафиксирован. Изменение варианта заблокировано для этого ключа.');
      return;
    }
    const nextInput: TguCourseworkInput = { ...draftInput };
    setCommittedInput(nextInput);

    if (isAdminEditMode) {
      showToast(`Расчёт пересчитан: ${formatTguVariantPreview(nextInput)}. Нажмите «Сохранить пользователю» вверху.`);
      return;
    }

    if (effectiveTguLicensed && !effectiveTguMaster) {
      const preview = formatTguVariantPreview(nextInput);
      lockCalculation('cipher', nextInput, preview);
      void syncLockToCloud('cipher', nextInput, preview, true);
      setIsVariantLocked(true);
      showToast(`Расчёт выполнен! Вариант закреплён за ключом: ${preview}`);
    } else if (effectiveTguMaster) {
      showToast(`Расчёт выполнен: ${formatTguVariantPreview(nextInput)} (мастер-режим).`);
    } else {
      showToast('Демо-расчёт Варианта 31 выполнен. Для расчёта других вариантов активируйте ключ на главном экране.');
    }
  }, [
    draftInput,
    isAdminEditMode,
    isVariantLocked,
    effectiveTguLicensed,
    effectiveTguMaster,
    showToast,
  ]);

  const handlePrintReport = useCallback(() => {
    setActiveTab('report');
    window.setTimeout(() => {
      window.print();
    }, 200);
  }, []);

  const handleResetPreset31 = useCallback(() => {
    if (isVariantLocked && effectiveTguLicensed && !effectiveTguMaster) {
      showToast('Вариант уже зафиксирован после нажатия «Рассчитать» и заблокирован для изменения.');
      return;
    }
    setDraftInput(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
    setCommittedInput(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
    showToast('Загружен эталонный Вариант 31: ДКВР-10-13 на природном газе «Саратов — Москва».');
  }, [isVariantLocked, effectiveTguLicensed, effectiveTguMaster, showToast]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeTab]);

  const activeTguSection: TguNavTab = VALID_TGU_TABS.has(activeTab)
    ? (activeTab as TguNavTab)
    : 'overview';

  const tguState = getLockedStateForSubject('tgu');
  const resolvedActiveKeyHash = tguCipherKeyHash || tguBasementKeyHash || tguState.keyHash;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-orange-600 selection:text-white">
      <Header
        calc={calculation}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenProjects={() => setIsProjectsModalOpen(true)}
        onResetPreset31={handleResetPreset31}
        onPrintReport={handlePrintReport}
        onOpenInstructions={() => setIsInstructionModalOpen(true)}
        isTguLicensed={effectiveTguLicensed}
        isTguMasterMode={effectiveTguMaster}
        isBothTguKeysActive={isBothTguKeysActive}
        onBackToLauncher={isAdminEditMode ? undefined : onBackToLauncher}
        onOpenChangeRequest={() => setIsChangeRequestModalOpen(true)}
        onSecretAdminTrigger={onSecretAdminTrigger}
      />

      {adminEditState && (
        <div
          data-testid="tgu-admin-inspect-bar"
          className="bg-indigo-950/95 border-b border-indigo-500/50 px-4 py-2.5 text-xs text-white sticky top-[57px] z-30 shadow-lg print:hidden"
        >
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 font-bold text-indigo-200">
                <Shield className="w-4 h-4 text-indigo-300 shrink-0" />
                <span>
                  Режим ЕЦУЛ · Редактирование ТГУ: {adminEditState.target.license.ownerName} (
                  {adminEditState.target.license.keyCode})
                </span>
              </span>
              <label className="inline-flex items-center gap-1.5 text-indigo-100 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={adminEditState.keepLocked}
                  onChange={(e) =>
                    setAdminEditState((prev) =>
                      prev ? { ...prev, keepLocked: e.target.checked } : null
                    )
                  }
                />
                <span>Зафиксировать после сохранения</span>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={adminEditState.saving}
                onClick={handleCancelAdminWorkspaceEdit}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Выйти в ЕЦУЛ</span>
              </button>
              <button
                type="button"
                disabled={adminEditState.saving}
                onClick={() => void executeSaveAdminWorkspaceEdit()}
                data-testid="tgu-admin-inspect-save-btn"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{adminEditState.saving ? 'Сохранение...' : 'Сохранить пользователю'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-emerald-600 text-white px-4 py-2.5 rounded-xl shadow-xl border border-emerald-500 font-medium text-xs flex items-center space-x-2 max-w-md print:hidden">
          <span>{toastMessage}</span>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <TguCalculator
          input={draftInput}
          calc={calculation}
          activeSection={activeTguSection}
          onChangeSection={(tab) => setActiveTab(tab)}
          onChangeInput={handleChangeDraftInput}
          onCalculate={handleCalculate}
          isDirty={isDirty}
          isVariantLocked={isVariantLocked && effectiveTguLicensed && !effectiveTguMaster}
          isLicensed={effectiveTguLicensed}
          isMaster={effectiveTguMaster}
          onRequireLicense={requireTguLicense}
          onBackToLauncher={isAdminEditMode ? undefined : onBackToLauncher}
          onOpenChangeRequest={() => setIsChangeRequestModalOpen(true)}
          onOpenProjects={() => setIsProjectsModalOpen(true)}
          onPrintReport={handlePrintReport}
        />
      </main>

      <footer className="border-t border-slate-900 bg-slate-950/80 text-center py-4 text-xs text-slate-500 print:hidden">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2.5">
          <span>
            «ТГУ-Калькулятор» — курсовое проектирование теплогенерирующих установок по методическому пособию БНТУ (2005)
          </span>
          <div className="flex flex-wrap items-center justify-center gap-2 text-slate-400">
            <span>{creatorInfo.university}</span>
            <span className="text-slate-700 hidden sm:inline">•</span>
            <a
              href={getSafeTelegramUrl(creatorInfo.telegram)}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="bottom-author-link"
              className="inline-flex items-center gap-1.5 text-sky-400 hover:text-sky-300 hover:underline transition font-medium"
            >
              <span>{creatorInfo.shortName}</span>
              <span className="font-mono text-slate-400">(tg: {creatorInfo.telegram})</span>
            </a>
          </div>
        </div>
      </footer>

      <TguProjectsModal
        isOpen={isProjectsModalOpen}
        onClose={() => setIsProjectsModalOpen(false)}
        currentInput={committedInput}
        isLicensed={effectiveTguLicensed}
        onRequireLicense={requireTguLicense}
        onLoadProject={(loaded, name) => {
          if (isVariantLocked && effectiveTguLicensed && !effectiveTguMaster) {
            showToast('Вариант уже зафиксирован после расчёта — загрузка другого варианта заблокирована.');
            return;
          }
          setDraftInput(loaded);
          setCommittedInput(loaded);
          showToast(`Вариант «${name}» загружен.`);
        }}
        onNotify={showToast}
      />

      {showCfAdminPrompt && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm print:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Авторизация ЕЦУЛ"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-5 space-y-3.5 shadow-2xl text-xs text-slate-100">
            <h3 className="text-sm font-bold text-white">Подтверждение прав администратора ЕЦУЛ</h3>
            <p className="text-slate-300 leading-relaxed">
              Введите пароль администратора Cloudflare Worker ЕЦУЛ, чтобы сохранить расчёт пользователя напрямую в облако.
            </p>
            <input
              type="password"
              autoFocus
              value={cfAdminPromptPw}
              onChange={(e) => setCfAdminPromptPw(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && cfAdminPromptPw.trim() && !cfAdminPromptBusy) {
                  e.preventDefault();
                  setCfAdminPromptBusy(true);
                  setCfAdminPromptErr(null);
                  void loginCloudflareAdmin(cfAdminPromptPw)
                    .then(() => {
                      setShowCfAdminPrompt(false);
                      setCfAdminPromptPw('');
                      void executeSaveAdminWorkspaceEdit();
                    })
                    .catch((err) => {
                      setCfAdminPromptErr(
                        err instanceof Error ? err.message : 'Неверный пароль администратора ЕЦУЛ.'
                      );
                    })
                    .finally(() => setCfAdminPromptBusy(false));
                }
              }}
              placeholder="Пароль Worker ЕЦУЛ..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
            {cfAdminPromptErr && (
              <div className="text-rose-300 text-[11px]">{cfAdminPromptErr}</div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={cfAdminPromptBusy}
                onClick={() => {
                  setShowCfAdminPrompt(false);
                  setCfAdminPromptErr(null);
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={cfAdminPromptBusy || !cfAdminPromptPw.trim()}
                onClick={() => {
                  setCfAdminPromptBusy(true);
                  setCfAdminPromptErr(null);
                  void loginCloudflareAdmin(cfAdminPromptPw)
                    .then(() => {
                      setShowCfAdminPrompt(false);
                      setCfAdminPromptPw('');
                      void executeSaveAdminWorkspaceEdit();
                    })
                    .catch((err) => {
                      setCfAdminPromptErr(
                        err instanceof Error ? err.message : 'Неверный пароль администратора ЕЦУЛ.'
                      );
                    })
                    .finally(() => setCfAdminPromptBusy(false));
                }}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {cfAdminPromptBusy ? 'Проверка...' : 'Войти и сохранить'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ChangeRequestModal
        isOpen={isChangeRequestModalOpen}
        appId="tgu"
        scope="cipher"
        activeKeyHash={resolvedActiveKeyHash}
        activeKeyPreview={
          tguState.rawCipherPreview || formatTguVariantPreview(committedInput)
        }
        currentTguInput={committedInput}
        fuelOptions={TGU_FUEL_OPTIONS}
        boilerOptions={TGU_BOILER_OPTIONS}
        adminTelegram={creatorInfo.telegram}
        onClose={() => setIsChangeRequestModalOpen(false)}
        onSubmitted={(msg, rec) => {
          showToast(msg);
          if (rec?.status === 'approved') {
            const snap = getLockedSnapshot<unknown>('cipher');
            if (hasTguSnapshotData(snap)) {
              const restored: TguCourseworkInput = {
                ...DEFAULT_TGU_SARATOV_MOSCOW_INPUT,
                ...committedInputRef.current,
                ...snap,
              };
              setDraftInput(restored);
              setCommittedInput(restored);
              setIsVariantLocked(isCalculationLocked('cipher'));
            }
          }
        }}
      />

      <InstructionModal
        isOpen={isInstructionModalOpen}
        onClose={() => setIsInstructionModalOpen(false)}
        creatorInfo={creatorInfo}
      />
    </div>
  );
};
