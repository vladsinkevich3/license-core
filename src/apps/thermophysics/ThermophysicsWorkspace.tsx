/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Рабочее пространство модуля «Теплофизика-Калькулятор» (БНТУ)
 * без локальной админ-панели и Firebase — полностью на единой лицензии Cloudflare D1 (ЕЦУЛ).
 */

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import confetti from 'canvas-confetti';
import { Shield, Save, RotateCcw } from 'lucide-react';
import { Header } from './components/Header';
import { TaskCipherInput } from './components/TaskCipherInput';
import { WallCalculator } from './components/WallCalculator';
import { MoistureChart } from './components/MoistureChart';
import { RoofCalculator } from './components/RoofCalculator';
import {
  BasementCalculator,
  BASEMENT_OVERRIDE_KEYS,
  extractBasementOverrides,
  preserveLockedBasementOverrides,
} from './components/BasementCalculator';
import { WindowCalculator } from './components/WindowCalculator';
import { AutoCadCalculator } from './components/AutoCadCalculator';
import { ReportPreview } from './components/ReportPreview';
import { ProjectsModal } from './components/ProjectsModal';
import { ExcelPasswordModal, ExportPasswordTarget } from './components/ExcelPasswordModal';
import { CalculationOverridesEditor } from './components/CalculationOverridesEditor';
import { MaterialsCatalogModal } from './components/MaterialsCatalogModal';
import { InstructionModal } from './components/InstructionModal';
import { NormativeWarningBanner } from './components/NormativeWarningBanner';
import { ChangeRequestModal } from '../../components/ChangeRequestModal';
import {
  DecodedCipher,
  CalculationOverrides,
  PDF_REFERENCE_CIPHER,
  formatCipherString,
  parseTaskCipher,
} from './logic/decodeCipher';
import { calculateCoursework } from './logic/calculations';
import { exportCourseworkToExcel } from './export/excelExport';
import { exportCourseworkToWord } from './export/wordExport';
import { exportReportToPdf } from './export/pdfExport';
import { saveProject } from './db/projectsDb';
import {
  LicenseScope,
  LicenseStatus,
  ManagedLicenseRecord,
  getLicenseStatus,
  getActiveKeyHash,
  isMasterLicenseActive,
  isWordExportLicensed,
  subscribeLicenseChanges,
  isCalculationLocked,
  getLockedSnapshot,
  lockCalculation,
  clearCalculationLock,
  formatBasementPreview,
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

const TUNING_OVERRIDE_KEYS: ReadonlyArray<keyof CalculationOverrides> = [
  'wallVaporBarrier',
  'roofVaporBarrier',
  'wallInsulationThickness',
  'roofInsulationThickness',
  'windowOverride',
  'windowTerrainType',
];

function mirrorTuningOverrides(
  target: CalculationOverrides | undefined,
  source: CalculationOverrides | undefined
): CalculationOverrides | undefined {
  const next: CalculationOverrides = { ...(target || {}) };
  for (const key of TUNING_OVERRIDE_KEYS) {
    const val = source?.[key];
    if (val === undefined) {
      delete next[key];
    } else {
      (next as Record<string, unknown>)[key] = val;
    }
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

export interface ThermophysicsAdminInspectTarget {
  license: ManagedLicenseRecord;
  initialSection?: 'cipher' | 'basement';
  sourceMode?: 'cloud' | 'local';
}

export interface ThermophysicsWorkspaceProps {
  adminInspectTarget?: ThermophysicsAdminInspectTarget | null;
  onExitAdminInspect?: () => void;
  onAdminInspectSaved?: (license: ManagedLicenseRecord) => void;
  instructionOpenSignal?: number;
  onSecretAdminTrigger?: () => void;
  onBackToLauncher?: () => void;
}

interface AdminEditState {
  target: ThermophysicsAdminInspectTarget;
  keepLocked: boolean;
  saving: boolean;
  prevCipher: DecodedCipher;
  prevDraftCipher: DecodedCipher;
  prevBasementDraft: Partial<CalculationOverrides>;
  prevCipherLocked: boolean;
  prevBasementLocked: boolean;
}

function mergeBasementOverrides(
  baseOverrides: CalculationOverrides | undefined,
  basementOv: Partial<CalculationOverrides>
): CalculationOverrides | undefined {
  const next: CalculationOverrides = { ...(baseOverrides || {}) };
  for (const key of BASEMENT_OVERRIDE_KEYS) {
    if (basementOv[key] === undefined) {
      delete next[key];
    } else {
      (next as Record<string, unknown>)[key] = basementOv[key];
    }
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

function stripBasementOverrides(
  baseOverrides: CalculationOverrides | undefined
): CalculationOverrides | undefined {
  if (!baseOverrides) return undefined;
  const next: CalculationOverrides = { ...baseOverrides };
  for (const key of BASEMENT_OVERRIDE_KEYS) {
    delete next[key];
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

function cloneDecodedCipher(source: DecodedCipher): DecodedCipher {
  try {
    return JSON.parse(JSON.stringify(source)) as DecodedCipher;
  } catch {
    return {
      ...source,
      overrides: source.overrides ? { ...source.overrides } : undefined,
    };
  }
}

function normalizeRemoteBasementOverrides(
  raw: Record<string, unknown> | null | undefined,
  fallback?: Partial<CalculationOverrides>
): Partial<CalculationOverrides> {
  if (!raw || typeof raw !== 'object') return fallback || {};
  const base = extractBasementOverrides(raw as Partial<CalculationOverrides>);
  const rawPlan =
    raw.basementPlan && typeof raw.basementPlan === 'object'
      ? { ...(raw.basementPlan as Record<string, unknown>) }
      : { ...(base.basementPlan || {}) };

  const toNum = (v: unknown): number | undefined => {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim()) {
      const n = Number(v.replace(',', '.'));
      if (Number.isFinite(n)) return n;
    }
    return undefined;
  };

  const fArea = toNum(raw.floorArea ?? raw.floorAreaM2);
  if (fArea !== undefined) rawPlan.floorArea = fArea;
  const lSide = toNum(raw.longSide);
  if (lSide !== undefined) rawPlan.longSide = lSide;
  const sSide = toNum(raw.shortSide);
  if (sSide !== undefined) rawPlan.shortSide = sSide;
  const bHeight = toNum(raw.basementHeight ?? raw.basementHeightM);
  if (bHeight !== undefined) rawPlan.basementHeight = bHeight;
  const rPlinth = toNum(raw.R_plinth);
  if (rPlinth !== undefined) rawPlan.R_plinth = rPlinth;
  const airEx = toNum(raw.airExchangeRate);
  if (airEx !== undefined) rawPlan.airExchangeRate = airEx;

  if (Object.keys(rawPlan).length > 0) {
    base.basementPlan = rawPlan as CalculationOverrides['basementPlan'];
  }
  return base;
}

function resolveRemoteCipher(
  snap: Partial<DecodedCipher>,
  currentCipher: DecodedCipher
): DecodedCipher {
  const trimmedRaw = typeof snap.rawCipher === 'string' ? snap.rawCipher.trim() : '';
  const rawChanged = Boolean(trimmedRaw && trimmedRaw !== (currentCipher.rawCipher || '').trim());
  const needsParse = Boolean(trimmedRaw && (!snap.cityCode || !snap.wallCode || rawChanged));
  const parsed = needsParse ? parseTaskCipher(trimmedRaw) : {};
  const cleanSnap: Partial<DecodedCipher> = {};
  for (const [k, v] of Object.entries(snap)) {
    if (v !== undefined) {
      (cleanSnap as Record<string, unknown>)[k] = v;
    }
  }
  const preservedBasement = extractBasementOverrides(currentCipher.overrides);
  const rawOverrides = (cleanSnap.overrides ?? currentCipher.overrides) as
    | CalculationOverrides
    | undefined;
  const merged: DecodedCipher = {
    ...PDF_REFERENCE_CIPHER,
    ...currentCipher,
    ...(rawChanged ? cleanSnap : parsed),
    ...(rawChanged ? parsed : cleanSnap),
    overrides: mergeBasementOverrides(rawOverrides, preservedBasement),
  };
  if (rawChanged && parsed.buildingTypeId) {
    merged.overrides = {
      ...(merged.overrides || {}),
      buildingTypeId: parsed.buildingTypeId,
    };
  } else if (cleanSnap.buildingTypeId && !cleanSnap.overrides?.buildingTypeId) {
    merged.overrides = {
      ...(merged.overrides || {}),
      buildingTypeId: cleanSnap.buildingTypeId,
    };
  }
  merged.rawCipher = formatCipherString(merged) || trimmedRaw || merged.rawCipher;
  return merged;
}

function loadInitialCipher(): DecodedCipher {
  if (isMasterLicenseActive()) {
    return PDF_REFERENCE_CIPHER;
  }
  const status = getLicenseStatus();
  let initial: DecodedCipher = PDF_REFERENCE_CIPHER;
  if (status.cipher && isCalculationLocked('cipher')) {
    const snap = getLockedSnapshot<Partial<DecodedCipher>>('cipher');
    if (snap && (snap.cityCode || snap.rawCipher)) {
      initial = resolveRemoteCipher(snap, initial);
    }
  }
  if (status.basement && isCalculationLocked('basement')) {
    const bSnap = getLockedSnapshot<Record<string, unknown>>('basement');
    if (bSnap) {
      const normalizedB = normalizeRemoteBasementOverrides(bSnap);
      initial = {
        ...initial,
        overrides: mergeBasementOverrides(initial.overrides, normalizedB),
      };
    }
  }
  return initial;
}

export const ThermophysicsWorkspace: React.FC<ThermophysicsWorkspaceProps> = ({
  adminInspectTarget = null,
  onExitAdminInspect,
  onAdminInspectSaved,
  instructionOpenSignal = 0,
  onSecretAdminTrigger,
  onBackToLauncher,
}) => {
  const [showCfAdminPrompt, setShowCfAdminPrompt] = useState(false);
  const [cfAdminPromptPw, setCfAdminPromptPw] = useState('');
  const [cfAdminPromptErr, setCfAdminPromptErr] = useState<string | null>(null);
  const [cfAdminPromptBusy, setCfAdminPromptBusy] = useState(false);

  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus>(() => getLicenseStatus());
  const [isMasterMode, setIsMasterMode] = useState<boolean>(() => isMasterLicenseActive());
  const [cipherKeyHash, setCipherKeyHash] = useState<string | null>(() =>
    getActiveKeyHash('cipher')
  );
  const [basementKeyHash, setBasementKeyHash] = useState<string | null>(() =>
    getActiveKeyHash('basement')
  );
  const [cipher, setCipher] = useState<DecodedCipher>(() => loadInitialCipher());
  const [draftCipher, setDraftCipher] = useState<DecodedCipher>(() => loadInitialCipher());
  const [basementDraftOverrides, setBasementDraftOverrides] = useState<
    Partial<CalculationOverrides>
  >(() => extractBasementOverrides(loadInitialCipher().overrides));
  const [isCipherLocked, setIsCipherLocked] = useState<boolean>(
    () => !isMasterLicenseActive() && getLicenseStatus().cipher && isCalculationLocked('cipher')
  );
  const [isBasementLocked, setIsBasementLocked] = useState<boolean>(
    () => !isMasterLicenseActive() && getLicenseStatus().basement && isCalculationLocked('basement')
  );
  const [activeTab, setActiveTab] = useState<string>('task');
  const [isProjectsModalOpen, setIsProjectsModalOpen] = useState<boolean>(false);
  const [passwordModalTarget, setPasswordModalTarget] = useState<ExportPasswordTarget | null>(null);
  const [isMaterialsCatalogOpen, setIsMaterialsCatalogOpen] = useState<boolean>(false);
  const [isOverridesEditorOpen, setIsOverridesEditorOpen] = useState<boolean>(false);
  const [isChangeRequestModalOpen, setIsChangeRequestModalOpen] = useState<boolean>(false);
  const [changeRequestScope, setChangeRequestScope] = useState<LicenseScope>('cipher');
  const [isInstructionModalOpen, setIsInstructionModalOpen] = useState<boolean>(false);
  const [autoCadTarget, setAutoCadTarget] = useState<'wall' | 'roof_void' | 'basement'>('wall');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [adminEditState, setAdminEditState] = useState<AdminEditState | null>(null);
  const [creatorInfo, setCreatorInfo] = useState<CreatorContactInfo>(() =>
    getLocalCreatorContact()
  );

  const toastTimerRef = useRef<number | null>(null);
  const isApplyingRemoteRef = useRef<boolean>(false);
  const isAdminEditModeRef = useRef<boolean>(false);
  const lastInspectKeyRef = useRef<string | null>(null);
  const prevSignalRef = useRef<number>(instructionOpenSignal);
  const cipherRef = useRef<DecodedCipher>(cipher);

  isAdminEditModeRef.current = adminEditState !== null;
  cipherRef.current = cipher;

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
    if (instructionOpenSignal !== prevSignalRef.current) {
      prevSignalRef.current = instructionOpenSignal;
      setIsInstructionModalOpen(true);
    }
  }, [instructionOpenSignal]);

  // Синхронизация контактов автора
  useEffect(() => {
    const unsub = subscribeCreatorContactChanges((next) => setCreatorInfo(next));
    void fetchCreatorContactFromCloud();
    return unsub;
  }, []);

  // Загрузка расчёта пользователя при переходе из ЕЦУЛ («Загрузить себе»)
  useEffect(() => {
    if (!adminInspectTarget) {
      lastInspectKeyRef.current = null;
      return;
    }
    const inspectSignature = `${adminInspectTarget.license.keyHash}:${adminInspectTarget.initialSection || 'cipher'}:${adminInspectTarget.license.adminRevision ?? 0}`;
    if (lastInspectKeyRef.current === inspectSignature) return;
    lastInspectKeyRef.current = inspectSignature;

    const rec = adminInspectTarget.license;
    const slotTf1 = rec.calculationStates?.thermophysics_1;
    const slotTf2 = rec.calculationStates?.thermophysics_2;
    const rawSnap = (slotTf1?.snapshot ?? rec.cipherSnapshot) as Partial<DecodedCipher> | null | undefined;
    const baseCipher: DecodedCipher =
      rawSnap && (rawSnap.cityCode || rawSnap.rawCipher)
        ? resolveRemoteCipher(rawSnap, cloneDecodedCipher(PDF_REFERENCE_CIPHER))
        : cloneDecodedCipher(PDF_REFERENCE_CIPHER);

    const rawBasementSnap =
      slotTf2?.snapshot && Object.keys(slotTf2.snapshot).length > 0
        ? slotTf2.snapshot
        : rec.basementOverrides && Object.keys(rec.basementOverrides).length > 0
        ? rec.basementOverrides
        : null;
    const bOv = rawBasementSnap
      ? normalizeRemoteBasementOverrides(rawBasementSnap)
      : extractBasementOverrides(baseCipher.overrides);

    const merged: DecodedCipher = {
      ...baseCipher,
      overrides: mergeBasementOverrides(baseCipher.overrides, bOv),
    };

    const targetSlotLocked =
      adminInspectTarget.initialSection === 'basement'
        ? Boolean(slotTf2 ? slotTf2.locked : rec.locked)
        : Boolean(slotTf1 ? slotTf1.locked : rec.locked);

    setAdminEditState((prev) => ({
      target: adminInspectTarget,
      keepLocked: targetSlotLocked,
      saving: false,
      prevCipher: prev ? prev.prevCipher : cipher,
      prevDraftCipher: prev ? prev.prevDraftCipher : draftCipher,
      prevBasementDraft: prev ? prev.prevBasementDraft : basementDraftOverrides,
      prevCipherLocked: prev ? prev.prevCipherLocked : isCipherLocked,
      prevBasementLocked: prev ? prev.prevBasementLocked : isBasementLocked,
    }));

    setCipher(merged);
    setDraftCipher(merged);
    setBasementDraftOverrides(extractBasementOverrides(merged.overrides));
    setActiveTab(adminInspectTarget.initialSection === 'basement' ? 'basement' : 'task');
    setIsInstructionModalOpen(false);
    showToast(
      `Загружен расчёт «${rec.ownerName}». Меняйте любые параметры и нажмите «Сохранить пользователю».`
    );
  }, [adminInspectTarget, basementDraftOverrides, cipher, draftCipher, isBasementLocked, isCipherLocked, showToast]);

  // Синхронизация статусов лицензий и восстановление/сброс снапшотов
  useEffect(() => {
    const syncLocal = () => {
      const nextMaster = isMasterLicenseActive();
      const nextStatus = getLicenseStatus();
      const nextCipherHash = getActiveKeyHash('cipher');
      const nextBasementHash = getActiveKeyHash('basement');
      const nextCipherLocked = !nextMaster && nextStatus.cipher && isCalculationLocked('cipher');
      const nextBasementLocked =
        !nextMaster && nextStatus.basement && isCalculationLocked('basement');

      setIsMasterMode(nextMaster);
      setCipherKeyHash(nextCipherHash);
      setBasementKeyHash(nextBasementHash);

      if (!isAdminEditModeRef.current && !nextMaster) {
        if (nextStatus.cipher && nextCipherLocked) {
          const snap = getLockedSnapshot<Partial<DecodedCipher>>('cipher');
          if (snap && (snap.cityCode || snap.rawCipher)) {
            const resolved = resolveRemoteCipher(snap, cipherRef.current);
            if (JSON.stringify(resolved) !== JSON.stringify(cipherRef.current)) {
              setCipher(resolved);
              setDraftCipher(resolved);
            }
          }
        }
        if (nextStatus.basement && nextBasementLocked) {
          const bSnap = getLockedSnapshot<Record<string, unknown>>('basement');
          if (bSnap && Object.keys(bSnap).length > 0) {
            const normalizedB = normalizeRemoteBasementOverrides(bSnap);
            const curB = extractBasementOverrides(cipherRef.current.overrides);
            if (JSON.stringify(normalizedB) !== JSON.stringify(curB)) {
              setCipher((cur) => ({
                ...cur,
                overrides: mergeBasementOverrides(cur.overrides, normalizedB),
              }));
              setBasementDraftOverrides(normalizedB);
            }
          }
        }
      }

      setLicenseStatus((prev) => {
        if (!isAdminEditModeRef.current && prev.cipher && !nextStatus.cipher) {
          const preservedBasement = nextStatus.basement
            ? extractBasementOverrides(cipherRef.current.overrides)
            : {};
          const reset: DecodedCipher = {
            ...PDF_REFERENCE_CIPHER,
            overrides: mergeBasementOverrides(PDF_REFERENCE_CIPHER.overrides, preservedBasement),
          };
          setCipher(reset);
          setDraftCipher(reset);
        }
        if (!isAdminEditModeRef.current && prev.basement && !nextStatus.basement) {
          const cleaned: DecodedCipher = {
            ...cipherRef.current,
            overrides: stripBasementOverrides(cipherRef.current.overrides),
          };
          setCipher(cleaned);
          setBasementDraftOverrides(extractBasementOverrides(cleaned.overrides));
        }
        return nextStatus;
      });

      setIsCipherLocked(nextCipherLocked);
      setIsBasementLocked(nextBasementLocked);
    };
    syncLocal();
    return subscribeLicenseChanges(syncLocal);
  }, []);

  // Облачная синхронизация слота thermophysics_1 ('cipher') через Cloudflare D1
  useEffect(() => {
    if (!licenseStatus.cipher || !cipherKeyHash) return;
    return subscribeToActiveLicenseCloud('cipher', cipherKeyHash, {
      onRevoked: () => {
        showToast('Ваша лицензия на расчёт по шифру отключена администратором.');
      },
      onRemoteUpdate: (payload, isAdminPush) => {
        setIsMasterMode(isMasterLicenseActive());
        if (isAdminEditModeRef.current) return;
        if (payload.isMaster) {
          clearCalculationLock('cipher');
          clearCalculationLock('basement');
          setIsCipherLocked(false);
          setIsBasementLocked(false);
          if (isAdminPush) {
            showToast('Администратор включил мастер-доступ: все ограничения и пароли сняты!');
          }
          return;
        }
        isApplyingRemoteRef.current = true;
        try {
          const snap = payload.cipherSnapshot as Partial<DecodedCipher> | null | undefined;
          if (snap && (snap.cityCode || snap.wallCode || snap.rawCipher)) {
            const merged = resolveRemoteCipher(snap, cipherRef.current);
            setCipher(merged);
            setDraftCipher(merged);
            if (payload.locked) {
              lockCalculation('cipher', merged, payload.rawCipherPreview || merged.rawCipher);
            } else {
              clearCalculationLock('cipher');
            }
          } else if (!payload.locked) {
            clearCalculationLock('cipher');
          }
          setIsCipherLocked(payload.locked);
          if (isAdminPush) {
            showToast(
              payload.locked
                ? 'Шифр Теплофизики обновлён, расчёт пересчитан и зафиксирован!'
                : 'Администратор снял фиксацию шифра — вы можете выбрать новый вариант.'
            );
          }
        } finally {
          isApplyingRemoteRef.current = false;
        }
      },
    });
  }, [licenseStatus.cipher, cipherKeyHash, showToast]);

  // Облачная синхронизация слота thermophysics_2 ('basement') через Cloudflare D1
  useEffect(() => {
    if (!licenseStatus.basement || !basementKeyHash) return;
    return subscribeToActiveLicenseCloud('basement', basementKeyHash, {
      onRevoked: () => {
        showToast('Ваша лицензия на расчёт подвала отключена администратором.');
      },
      onRemoteUpdate: (payload, isAdminPush) => {
        setIsMasterMode(isMasterLicenseActive());
        if (isAdminEditModeRef.current) return;
        if (payload.isMaster) {
          clearCalculationLock('cipher');
          clearCalculationLock('basement');
          setIsCipherLocked(false);
          setIsBasementLocked(false);
          if (isAdminPush) {
            showToast('Администратор включил мастер-доступ: все ограничения и пароли сняты!');
          }
          return;
        }
        isApplyingRemoteRef.current = true;
        try {
          if (payload.basementOverrides) {
            const bOv = normalizeRemoteBasementOverrides(payload.basementOverrides);
            const updatedCipher: DecodedCipher = {
              ...cipherRef.current,
              overrides: mergeBasementOverrides(cipherRef.current.overrides, bOv),
            };
            setCipher(updatedCipher);
            setBasementDraftOverrides(bOv);
            if (!isCipherLocked) {
              setDraftCipher((prev) => ({
                ...prev,
                overrides: mergeBasementOverrides(prev.overrides, bOv),
              }));
            }
            if (payload.locked) {
              lockCalculation(
                'basement',
                bOv,
                payload.rawCipherPreview || formatBasementPreview(bOv as Record<string, unknown>)
              );
            } else {
              clearCalculationLock('basement');
            }
          } else if (!payload.locked) {
            clearCalculationLock('basement');
          }
          setIsBasementLocked(payload.locked);
          if (isAdminPush) {
            showToast(
              payload.locked
                ? 'Параметры подвала обновлены, расчёт пересчитан и зафиксирован!'
                : 'Администратор снял фиксацию подвала — можно ввести новые параметры.'
            );
          }
        } finally {
          isApplyingRemoteRef.current = false;
        }
      },
    });
  }, [licenseStatus.basement, basementKeyHash, isCipherLocked, showToast]);

  const isAdminEditMode = adminEditState !== null;
  const isUnrestricted = isAdminEditMode || isMasterMode;
  const effectiveCipherLicensed = isUnrestricted || licenseStatus.cipher;
  const effectiveBasementLicensed = isUnrestricted || licenseStatus.basement;
  const effectiveCipherLocked = isUnrestricted ? false : isCipherLocked;
  const effectiveBasementLocked = isUnrestricted ? false : isBasementLocked;
  const isWordLicensed = isUnrestricted || isWordExportLicensed(licenseStatus);
  const isExcelLicensed = isUnrestricted;

  const handleCancelAdminWorkspaceEdit = useCallback(() => {
    if (!adminEditState) return;
    setCipher(adminEditState.prevCipher);
    setDraftCipher(adminEditState.prevDraftCipher);
    setBasementDraftOverrides(adminEditState.prevBasementDraft);
    setIsCipherLocked(adminEditState.prevCipherLocked);
    setIsBasementLocked(adminEditState.prevBasementLocked);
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
      const nowIso = new Date().toISOString();
      const normalizedRaw = formatCipherString(cipher) || cipher.rawCipher;
      const cipherWithoutBasement: DecodedCipher = {
        ...cipher,
        rawCipher: normalizedRaw,
        overrides: stripBasementOverrides(cipher.overrides),
      };
      const cipherToSave: DecodedCipher = {
        ...cipher,
        rawCipher: normalizedRaw,
      };
      const basementToSave = extractBasementOverrides(cipherToSave.overrides);
      const basementPreview = formatBasementPreview(basementToSave as Record<string, unknown>);
      const editingBasement = target.initialSection === 'basement';
      const targetCalcKey = editingBasement ? 'thermophysics_2' : 'thermophysics_1';

      const prevStates = target.license.calculationStates || {};
      const nextCalcStates = {
        ...prevStates,
        thermophysics_1: {
          locked: editingBasement
            ? Boolean(prevStates.thermophysics_1?.locked)
            : keepLocked,
          lockedAt: (
            editingBasement
              ? Boolean(prevStates.thermophysics_1?.locked)
              : keepLocked
          )
            ? prevStates.thermophysics_1?.lockedAt || nowIso
            : null,
          rawCipherPreview: normalizedRaw,
          snapshot: cipherWithoutBasement as unknown as Record<string, unknown>,
          updatedAt: nowIso,
          revision: (prevStates.thermophysics_1?.revision ?? 0) + (editingBasement ? 0 : 1),
        },
        thermophysics_2: {
          locked: editingBasement
            ? keepLocked
            : Boolean(prevStates.thermophysics_2?.locked),
          lockedAt: (
            editingBasement
              ? keepLocked
              : Boolean(prevStates.thermophysics_2?.locked)
          )
            ? prevStates.thermophysics_2?.lockedAt || nowIso
            : null,
          rawCipherPreview: basementPreview,
          snapshot: basementToSave as unknown as Record<string, unknown>,
          updatedAt: nowIso,
          revision: (prevStates.thermophysics_2?.revision ?? 0) + (editingBasement ? 1 : 0),
        },
      };

      const anyLocked = Object.values(nextCalcStates).some((s) => Boolean(s?.locked));
      const targetPreview = editingBasement ? basementPreview : normalizedRaw;
      const targetSnapshot = editingBasement
        ? (basementToSave as unknown as Record<string, unknown>)
        : (cipherWithoutBasement as unknown as Record<string, unknown>);

      if (isCloud) {
        await updateLicenseCalculationParamsCloudflare(target.license.keyHash, {
          calcKey: targetCalcKey,
          rawCipherPreview: targetPreview,
          slotSnapshot: targetSnapshot,
          calculationStates: nextCalcStates,
          lastAppId: 'thermophysics',
          locked: keepLocked,
          actionLabel: 'Обновление расчёта Теплофизики из ЕЦУЛ',
          details: `Шифр: ${normalizedRaw}; подвал: ${basementPreview}`,
          existingAuditLog: target.license.auditLog,
        });
      } else {
        updateLocalLicenseCalculationParams(target.license.keyHash, {
          calcKey: targetCalcKey,
          rawCipherPreview: targetPreview,
          calculationStates: nextCalcStates,
          cipherSnapshot: cipherWithoutBasement as unknown as Record<string, unknown>,
          basementOverrides: basementToSave as unknown as Record<string, unknown>,
          locked: keepLocked,
          actionLabel: 'Обновление расчёта Теплофизики',
        });
      }

      // Если редактируемый ключ активен в этом же браузере — обновляем его локальную сессию
      const activeC = getActiveKeyHash('cipher');
      const activeB = getActiveKeyHash('basement');
      const editedActive =
        activeC === target.license.keyHash || activeB === target.license.keyHash;

      if (editedActive) {
        const tf1Locked = Boolean(nextCalcStates.thermophysics_1.locked);
        const tf2Locked = Boolean(nextCalcStates.thermophysics_2.locked);
        setCipher(cipherToSave);
        setDraftCipher(cipherToSave);
        setBasementDraftOverrides(basementToSave);
        setIsCipherLocked(tf1Locked);
        setIsBasementLocked(tf2Locked);
        if (tf1Locked) {
          lockCalculation('cipher', cipherWithoutBasement, normalizedRaw);
        } else {
          clearCalculationLock('cipher');
        }
        if (tf2Locked) {
          lockCalculation('basement', basementToSave, basementPreview);
        } else {
          clearCalculationLock('basement');
        }
      } else {
        setCipher(adminEditState.prevCipher);
        setDraftCipher(adminEditState.prevDraftCipher);
        setBasementDraftOverrides(adminEditState.prevBasementDraft);
        setIsCipherLocked(adminEditState.prevCipherLocked);
        setIsBasementLocked(adminEditState.prevBasementLocked);
      }

      const updatedRecord: ManagedLicenseRecord = {
        ...target.license,
        locked: anyLocked,
        rawCipherPreview: normalizedRaw,
        calculationStates: nextCalcStates,
        lastAppId: 'thermophysics',
        adminRevision: (target.license.adminRevision || 0) + 1,
        updatedAt: nowIso,
      };

      setAdminEditState(null);
      lastInspectKeyRef.current = null;
      confetti({ particleCount: 45, spread: 60, origin: { y: 0.2 } });
      showToast(`Изменения для «${target.license.ownerName}» сохранены в ЕЦУЛ (Cloudflare D1)!`);
      onAdminInspectSaved?.(updatedRecord);
    } catch (err) {
      console.error('Ошибка сохранения расчёта администратором:', err);
      setAdminEditState((prev) => (prev ? { ...prev, saving: false } : null));
      showToast(
        err instanceof Error
          ? `Не удалось сохранить изменения: ${err.message.slice(0, 140)}`
          : 'Не удалось сохранить изменения.'
      );
    }
  }, [adminEditState, cipher, onAdminInspectSaved, showToast]);

  const hasOverrides = Boolean(
    cipher.overrides &&
      Object.values(cipher.overrides).some((v) => v !== undefined && v !== null)
  );

  const calculation = useMemo(() => {
    return calculateCoursework(cipher);
  }, [cipher]);

  const requireCipherLicense = (message?: string) => {
    showToast(
      message ||
        'Для изменения параметров или ввода шифра перейдите на главный экран (кнопка «Главный экран») и активируйте ключ.'
    );
  };

  const requireBasementLicense = (message?: string) => {
    showToast(
      message ||
        'Для расчёта подвала перейдите на главный экран (кнопка «Главный экран») и активируйте ключ с доступом «Подвал».'
    );
  };

  const handleCipherChange = (newCipher: DecodedCipher) => {
    if (!effectiveCipherLicensed) {
      requireCipherLicense(
        'Для смены параметров здания или шифра активируйте ключ расчёта по шифру.'
      );
      return;
    }
    setCipher(newCipher);
    if (isUnrestricted) {
      setDraftCipher(newCipher);
      setBasementDraftOverrides(extractBasementOverrides(newCipher.overrides));
      return;
    }
    if (isCipherLocked) {
      setDraftCipher(newCipher);
      if (!isApplyingRemoteRef.current) {
        lockCalculation('cipher', newCipher, newCipher.rawCipher);
        void syncLockToCloud('cipher', newCipher, newCipher.rawCipher, false);
      }
    } else {
      setDraftCipher((prev) => ({
        ...prev,
        overrides: mirrorTuningOverrides(prev.overrides, newCipher.overrides),
      }));
    }
  };

  const handleWindowCipherChange = (newCipher: DecodedCipher) => {
    if (isUnrestricted) {
      handleCipherChange(newCipher);
      return;
    }
    const nextWindowOv = newCipher.overrides?.windowOverride;
    const nextTerrain = newCipher.overrides?.windowTerrainType;
    const applyWindowPatch = (
      base: CalculationOverrides | undefined
    ): CalculationOverrides | undefined => {
      const next: CalculationOverrides = { ...(base || {}) };
      if (nextWindowOv === undefined) {
        delete next.windowOverride;
      } else {
        next.windowOverride = nextWindowOv;
      }
      if (nextTerrain === undefined) {
        delete next.windowTerrainType;
      } else {
        next.windowTerrainType = nextTerrain;
      }
      return Object.keys(next).length > 0 ? next : undefined;
    };

    const patchedCipher: DecodedCipher = {
      ...cipher,
      overrides: applyWindowPatch(cipher.overrides),
    };
    setCipher(patchedCipher);
    setDraftCipher((prev) => ({
      ...prev,
      overrides: applyWindowPatch(prev.overrides),
    }));

    if (licenseStatus.cipher && isCipherLocked && !isApplyingRemoteRef.current) {
      lockCalculation('cipher', patchedCipher, patchedCipher.rawCipher);
      void syncLockToCloud('cipher', patchedCipher, patchedCipher.rawCipher, false);
    }
  };

  const handleCommitCipher = () => {
    if (isAdminEditMode) {
      setCipher(draftCipher);
      showToast('Черновик шифра применён. Для отправки пользователю нажмите «Сохранить пользователю».');
      return;
    }
    if (isMasterMode) {
      const committedBasement = extractBasementOverrides(cipher.overrides);
      const committed: DecodedCipher = {
        ...draftCipher,
        overrides: mergeBasementOverrides(draftCipher.overrides, committedBasement),
      };
      setCipher(committed);
      setDraftCipher(committed);
      setIsCipherLocked(false);
      confetti({ particleCount: 40, spread: 55, origin: { y: 0.25 } });
      showToast(
        `Расчёт выполнен (${committed.cityCode}, ${committed.wallCode}). Мастер-лицензия: без фиксации.`
      );
      return;
    }
    if (!licenseStatus.cipher) {
      requireCipherLicense('Для расчёта по собственному шифру активируйте ключ расчёта по шифру.');
      return;
    }
    if (isCipherLocked) {
      showToast('Шифр уже зафиксирован после расчёта и не может быть изменён.');
      return;
    }
    const committedBasement = extractBasementOverrides(cipher.overrides);
    const mergedOverrides = mergeBasementOverrides(draftCipher.overrides, committedBasement);
    const committed: DecodedCipher = {
      ...draftCipher,
      overrides: mergedOverrides,
    };
    setCipher(committed);
    setDraftCipher(committed);
    setIsCipherLocked(true);
    lockCalculation('cipher', committed, committed.rawCipher);
    void syncLockToCloud('cipher', committed, committed.rawCipher, true);
    confetti({ particleCount: 40, spread: 55, origin: { y: 0.25 } });
    showToast(`Расчёт выполнен (${committed.cityCode}, ${committed.wallCode})! Шифр зафиксирован за ключом.`);
  };

  const handleResetDraftCipher = () => {
    setDraftCipher(cipher);
    showToast('Нерассчитанные правки шифра отменены.');
  };

  const handleUpdateStudentInfo = (patch: { studentName?: string; groupName?: string }) => {
    if (!effectiveCipherLicensed) {
      requireCipherLicense('Для изменения данных студента активируйте ключ расчёта по шифру.');
      return;
    }
    setDraftCipher((prev) => ({ ...prev, ...patch }));
    setCipher((prev) => {
      const updated = { ...prev, ...patch };
      if (!isUnrestricted && isCipherLocked && !isApplyingRemoteRef.current) {
        lockCalculation('cipher', updated, updated.rawCipher);
        void syncLockToCloud('cipher', updated, updated.rawCipher, false);
      }
      return updated;
    });
  };

  const handleUpdateOperatingConditions = (patch: {
    operatingConditionMode?: 'auto' | 'A' | 'B';
    operatingConditionOverride?: 'A' | 'B' | undefined;
    basementOperatingConditionMode?: 'A' | 'B' | undefined;
  }) => {
    if (!effectiveCipherLicensed) {
      requireCipherLicense('Для смены условий эксплуатации активируйте ключ расчёта по шифру.');
      return;
    }
    const applyPatch = (c: DecodedCipher): DecodedCipher => {
      const nextOverrides = { ...c.overrides };
      if ('operatingConditionMode' in patch) {
        nextOverrides.operatingConditionMode = patch.operatingConditionMode;
      }
      if ('operatingConditionOverride' in patch) {
        nextOverrides.operatingConditionOverride = patch.operatingConditionOverride;
      }
      if ('basementOperatingConditionMode' in patch) {
        nextOverrides.basementOperatingConditionMode = patch.basementOperatingConditionMode;
      }
      return { ...c, overrides: nextOverrides };
    };
    setDraftCipher((prev) => applyPatch(prev));
    if ('basementOperatingConditionMode' in patch) {
      setBasementDraftOverrides((prev) => ({
        ...prev,
        basementOperatingConditionMode: patch.basementOperatingConditionMode,
      }));
    }
    if (isUnrestricted || isCipherLocked) {
      setCipher((prev) => {
        const updated = applyPatch(prev);
      if (!isUnrestricted && isCipherLocked && !isApplyingRemoteRef.current) {
        const hasCipherOpChange =
          'operatingConditionMode' in patch || 'operatingConditionOverride' in patch;
        if (hasCipherOpChange) {
          lockCalculation('cipher', updated, updated.rawCipher);
          void syncLockToCloud('cipher', updated, updated.rawCipher, false);
        }
      }
      if (
        'basementOperatingConditionMode' in patch &&
        !isUnrestricted &&
        isBasementLocked &&
        !isApplyingRemoteRef.current
      ) {
        const bOv = extractBasementOverrides(updated.overrides);
        const preview = formatBasementPreview(bOv as Record<string, unknown>);
        lockCalculation('basement', bOv, preview);
        void syncLockToCloud('basement', bOv, preview, false);
      }
      return updated;
    });
  }
};

  const handleBasementCipherChange = (newCipher: DecodedCipher) => {
    if (!effectiveBasementLicensed) {
      requireBasementLicense('Для изменения параметров подвала активируйте ключ для раздела подвала.');
      return;
    }
    const safeOverrides = effectiveBasementLocked
      ? preserveLockedBasementOverrides(cipher.overrides, newCipher.overrides)
      : newCipher.overrides;
    const safeCipher: DecodedCipher = { ...newCipher, overrides: safeOverrides };
    setCipher(safeCipher);
    const bOv = extractBasementOverrides(safeCipher.overrides);
    setBasementDraftOverrides(bOv);
    if (isUnrestricted) {
      setDraftCipher(safeCipher);
      return;
    }
    if (isBasementLocked && !isApplyingRemoteRef.current) {
      const preview = formatBasementPreview(bOv as Record<string, unknown>);
      lockCalculation('basement', bOv, preview);
      void syncLockToCloud('basement', bOv, preview, false);
    }
  };

  const handleCommitBasement = () => {
    if (isAdminEditMode) {
      const nextCipher: DecodedCipher = {
        ...cipher,
        overrides: mergeBasementOverrides(cipher.overrides, basementDraftOverrides),
      };
      setCipher(nextCipher);
      setDraftCipher(nextCipher);
      showToast('Параметры подвала применены. Для отправки пользователю нажмите «Сохранить пользователю».');
      return;
    }
    if (isMasterMode) {
      const nextCipher: DecodedCipher = {
        ...cipher,
        overrides: mergeBasementOverrides(cipher.overrides, basementDraftOverrides),
      };
      setCipher(nextCipher);
      setDraftCipher(nextCipher);
      setIsBasementLocked(false);
      confetti({ particleCount: 40, spread: 55, origin: { y: 0.25 } });
      showToast('Расчёт подвала выполнен! Мастер-лицензия: без фиксации, можно менять повторно.');
      return;
    }
    if (!licenseStatus.basement) {
      requireBasementLicense('Для выполнения расчёта подвала активируйте ключ для раздела подвала.');
      return;
    }
    if (isBasementLocked) {
      showToast('Геометрия и характеристики сетей подвала уже зафиксированы.');
      return;
    }
    const nextCipher: DecodedCipher = {
      ...cipher,
      overrides: mergeBasementOverrides(cipher.overrides, basementDraftOverrides),
    };
    const preview = formatBasementPreview(basementDraftOverrides as Record<string, unknown>);
    setCipher(nextCipher);
    if (isCipherLocked) {
      setDraftCipher((prev) => ({
        ...prev,
        overrides: mergeBasementOverrides(prev.overrides, basementDraftOverrides),
      }));
    }
    setIsBasementLocked(true);
    lockCalculation('basement', basementDraftOverrides, preview);
    void syncLockToCloud('basement', basementDraftOverrides, preview, true);
    confetti({ particleCount: 40, spread: 55, origin: { y: 0.25 } });
    showToast('Расчёт подвала выполнен! Блок плана (кроме Rцок и nа) и характеристики сетей (кроме lобщ) зафиксированы.');
  };

  const handleResetBasementDraft = () => {
    setBasementDraftOverrides(extractBasementOverrides(cipher.overrides));
    showToast('Нерассчитанные правки подвала отменены.');
  };

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeTab]);

  const handleExportExcel = () => {
    if (!isMasterMode) {
      showToast('Экспорт в Excel (.xlsx) доступен только при активации мастер-лицензии.');
      return;
    }
    void handleConfirmedExportExcel();
  };

  const handleConfirmedExportExcel = async () => {
    try {
      await exportCourseworkToExcel(calculation);
      showToast(
        'Автономная книга Excel (.xlsx, 16 листов, В_отчет, Формулы_расчета, графики Шибеко и AutoCAD) сформирована!'
      );
    } catch (err) {
      console.error('Ошибка экспорта в Excel:', err);
      showToast('Не удалось сформировать файл Excel. Попробуйте снова.');
    }
  };

  const handleExportWord = () => {
    if (isWordLicensed) {
      void handleConfirmedExportWord();
      return;
    }
    setPasswordModalTarget('word');
  };

  const handleConfirmedExportWord = async () => {
    try {
      await exportCourseworkToWord(calculation);
      showToast('Пояснительная записка Microsoft Word (.docx) успешно сформирована!');
    } catch (err) {
      console.error('Ошибка экспорта в Word:', err);
      showToast('Не удалось сформировать файл Word (.docx). Попробуйте снова.');
    }
  };

  const handleExportPdf = async () => {
    if (!effectiveCipherLicensed) {
      requireCipherLicense(
        'Формирование академического PDF-отчета доступно после активации ключа расчёта по шифру.'
      );
      return;
    }
    setActiveTab('report');
    showToast('Формируем PDF-отчет (ГОСТ 2.105-95)...');

    const waitForReportEl = (): Promise<HTMLElement | null> =>
      new Promise((resolve) => {
        const deadline = Date.now() + 3000;
        const tick = () => {
          const el = document.getElementById('academic-report-document');
          if (el) {
            requestAnimationFrame(() => resolve(el));
            return;
          }
          if (Date.now() >= deadline) {
            resolve(null);
            return;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });

    try {
      const el = await waitForReportEl();
      if (!el) {
        showToast('Не удалось найти документ отчета на странице. Попробуйте снова.');
        return;
      }
      await exportReportToPdf('academic-report-document', calculation);
      showToast('Академический отчет PDF успешно сформирован!');
    } catch (err) {
      console.error('Ошибка экспорта в PDF:', err);
      showToast(
        'Не удалось сформировать PDF-отчет. Проверьте вкладку «Отчет (ГОСТ)» и попробуйте снова.'
      );
    }
  };

  const handlePrint = () => {
    setActiveTab('report');
    setTimeout(() => {
      window.print();
    }, 200);
  };

  const projectSaveCipher = useMemo<DecodedCipher>(() => {
    const base = effectiveCipherLicensed && !effectiveCipherLocked ? draftCipher : cipher;
    const basementOv =
      effectiveBasementLicensed && !effectiveBasementLocked
        ? basementDraftOverrides
        : extractBasementOverrides(cipher.overrides);
    return {
      ...base,
      overrides: mergeBasementOverrides(base.overrides, basementOv),
    };
  }, [
    cipher,
    draftCipher,
    basementDraftOverrides,
    effectiveCipherLicensed,
    effectiveCipherLocked,
    effectiveBasementLicensed,
    effectiveBasementLocked,
  ]);

  const handleLoadProject = (loaded: DecodedCipher) => {
    const cloned = cloneDecodedCipher(loaded);
    const loadedBasement = extractBasementOverrides(cloned.overrides);
    const hasLoadedBasement = Object.keys(loadedBasement).length > 0;

    if (isAdminEditMode) {
      setCipher(cloned);
      setDraftCipher(cloned);
      setBasementDraftOverrides(loadedBasement);
      setActiveTab('task');
      showToast(
        `Вариант ${cloned.cityCode} (${cloned.wallCode})${hasLoadedBasement ? ' и параметры подвала' : ''} загружены в режим редактирования админа.`
      );
      return;
    }

    if (isMasterMode) {
      setCipher(cloned);
      setDraftCipher(cloned);
      setBasementDraftOverrides(loadedBasement);
      setActiveTab('task');
      showToast(
        `Вариант ${cloned.cityCode} (${cloned.wallCode})${hasLoadedBasement ? ' и параметры подвала' : ''} загружены (мастер-доступ, без фиксации).`
      );
      return;
    }

    if (!effectiveCipherLicensed) {
      if (effectiveBasementLicensed && !effectiveBasementLocked) {
        if (hasLoadedBasement) {
          setBasementDraftOverrides(loadedBasement);
          setActiveTab('basement');
          showToast(
            `Параметры подвала из варианта ${cloned.cityCode} (${cloned.wallCode}) загружены в черновик — нажмите «Рассчитать» на вкладке подвала.`
          );
        } else {
          showToast(
            'В выбранном проекте нет сохранённых изменений подвала. Для загрузки шифра активируйте ключ расчёта по шифру.'
          );
        }
        return;
      }
      requireCipherLicense(
        'Загрузка сохраненного варианта доступна после активации ключа расчёта по шифру или подвалу.'
      );
      return;
    }

    if (effectiveCipherLocked) {
      if (effectiveBasementLicensed && !effectiveBasementLocked) {
        if (hasLoadedBasement) {
          setBasementDraftOverrides(loadedBasement);
          setActiveTab('basement');
          showToast(
            `Шифр зафиксирован, а сохранённые параметры подвала (${cloned.cityCode}) загружены в черновик — нажмите «Рассчитать».`
          );
        } else {
          showToast(
            'Шифр зафиксирован за вашим ключом, а в выбранном проекте нет сохранённых изменений подвала.'
          );
        }
        return;
      }
      showToast(
        effectiveBasementLicensed && effectiveBasementLocked
          ? 'Шифр и геометрия подвала уже зафиксированы за вашими ключами. Для изменения подайте заявку администратору.'
          : hasLoadedBasement
          ? 'Шифр зафиксирован за вашим ключом. Для загрузки сохранённых параметров подвала активируйте ключ подвала.'
          : 'Шифр зафиксирован за вашим ключом. Для изменения подайте заявку администратору.'
      );
      return;
    }

    setDraftCipher(cloned);
    if (effectiveBasementLicensed && !effectiveBasementLocked) {
      setBasementDraftOverrides(loadedBasement);
      setActiveTab('task');
      showToast(
        hasLoadedBasement
          ? `Вариант ${cloned.cityCode} (${cloned.wallCode}) и сохранённые параметры подвала загружены в черновик.`
          : `Вариант ${cloned.cityCode} (${cloned.wallCode}) загружен в черновик.`
      );
      return;
    }

    setActiveTab('task');
    showToast(
      `Шифр ${cloned.cityCode} (${cloned.wallCode}) загружен в черновик — нажмите «Рассчитать».`
    );
  };

  const handleQuickSave = async () => {
    if (!effectiveCipherLicensed && !effectiveBasementLicensed) {
      requireCipherLicense(
        'Сохранение вариантов в базу проектов доступно после активации ключа расчёта по шифру.'
      );
      return;
    }
    const snapshotToSave = cloneDecodedCipher(projectSaveCipher);
    await saveProject({
      name: `Проект ${snapshotToSave.cityCode} (${snapshotToSave.wallCode}) - ${snapshotToSave.studentName || 'Студент'}`,
      cipher: snapshotToSave,
      notes: `Автоматическое сохранение ${new Date().toLocaleTimeString()}`,
    });
    confetti({ particleCount: 50, spread: 60, origin: { y: 0.1 } });
    showToast('Текущий вариант (включая параметры подвала) сохранен в локальную базу данных!');
  };

  const lockedState = getLockedStateForSubject('teplofiz');
  const activeKeyHash = cipherKeyHash || basementKeyHash || lockedState.keyHash;

  return (
    <div
      data-testid="thermophysics-workspace"
      className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-blue-600 selection:text-white"
    >
      <Header
        calc={calculation}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenProjects={() => setIsProjectsModalOpen(true)}
        onSaveCurrentProject={handleQuickSave}
        onOpenMaterialsCatalog={() => setIsMaterialsCatalogOpen(true)}
        onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
        hasOverrides={hasOverrides}
        onExportExcel={isMasterMode ? handleExportExcel : undefined}
        onExportWord={handleExportWord}
        onExportPdf={handleExportPdf}
        onPrint={handlePrint}
        onOpenInstructions={() => setIsInstructionModalOpen(true)}
        isCipherLicensed={effectiveCipherLicensed}
        isBasementLicensed={effectiveBasementLicensed}
        isMasterMode={isMasterMode}
        isExcelUnlocked={isExcelLicensed}
        onBackToLauncher={isAdminEditMode ? undefined : onBackToLauncher}
        onOpenChangeRequest={(scope) => {
          setChangeRequestScope(scope ?? (activeTab === 'basement' ? 'basement' : 'cipher'));
          setIsChangeRequestModalOpen(true);
        }}
        onRequireCipherLicense={requireCipherLicense}
        onSecretAdminTrigger={onSecretAdminTrigger}
      />

      {/* Закреплённая панель режима редактирования расчёта пользователя администратором из ЕЦУЛ */}
      {adminEditState && (
        <div
          data-testid="admin-workspace-edit-banner"
          className="sticky top-0 z-40 bg-indigo-950/95 backdrop-blur border-b border-indigo-500/70 shadow-lg print:hidden"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 text-xs">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-indigo-500/25 border border-indigo-400/50 flex items-center justify-center text-indigo-200 shrink-0">
                <Shield className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-bold text-white">
                    Редактирование расчёта: {adminEditState.target.license.ownerName}
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/25 border border-indigo-400/40 text-indigo-200">
                    Cloudflare D1 (ЕЦУЛ)
                  </span>
                  <span className="text-[10px] font-mono text-sky-200 truncate">
                    {formatCipherString(cipher) || cipher.rawCipher}
                  </span>
                </div>
                <div className="text-[11px] text-indigo-200/85 flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
                  <span>Все блокировки сняты (включая слои и тип здания).</span>
                  <label className="inline-flex items-center gap-1 cursor-pointer text-indigo-100">
                    <input
                      type="checkbox"
                      checked={adminEditState.keepLocked}
                      onChange={(e) =>
                        setAdminEditState((prev) =>
                          prev ? { ...prev, keepLocked: e.target.checked } : null
                        )
                      }
                      className="accent-indigo-400 cursor-pointer"
                    />
                    <span>Фиксировать расчёт у пользователя</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={adminEditState.saving}
                onClick={handleCancelAdminWorkspaceEdit}
                className="px-3 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 text-slate-200 border border-slate-700 font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Назад в ЕЦУЛ</span>
              </button>
              <button
                type="button"
                disabled={adminEditState.saving}
                onClick={() => void executeSaveAdminWorkspaceEdit()}
                data-testid="admin-workspace-save-btn"
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold shadow flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {adminEditState.saving ? 'Сохранение...' : 'Сохранить пользователю в ЕЦУЛ'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-emerald-600 text-white px-4 py-2.5 rounded-xl shadow-xl border border-emerald-500 font-medium text-xs flex items-center space-x-2 max-w-md">
          <span>{toastMessage}</span>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <NormativeWarningBanner
          variant="global"
          warnings={calculation.normativeWarnings}
          onNavigateTab={setActiveTab}
          onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
        />

        {activeTab === 'task' && (
          <TaskCipherInput
            cipher={cipher}
            draftCipher={draftCipher}
            calc={calculation}
            onChangeCipher={handleCipherChange}
            onChangeDraftCipher={(nextDraft) => {
              setDraftCipher(nextDraft);
              if (isUnrestricted) {
                setCipher(nextDraft);
                setBasementDraftOverrides(extractBasementOverrides(nextDraft.overrides));
              }
            }}
            onCommitCipher={handleCommitCipher}
            onResetDraftCipher={handleResetDraftCipher}
            onUpdateStudentInfo={handleUpdateStudentInfo}
            onUpdateOperatingConditions={handleUpdateOperatingConditions}
            isCipherLocked={effectiveCipherLocked}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
            onExportExcel={isMasterMode ? handleExportExcel : undefined}
            onExportWord={handleExportWord}
            isCipherLicensed={effectiveCipherLicensed}
            isBasementLicensed={effectiveBasementLicensed}
            onRequireCipherLicense={requireCipherLicense}
            onBackToLauncher={isAdminEditMode ? undefined : onBackToLauncher}
          />
        )}

        {activeTab === 'wall' && (
          <WallCalculator
            calc={calculation}
            cipher={cipher}
            onChangeCipher={handleCipherChange}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
          />
        )}

        {activeTab === 'moisture' && (
          <MoistureChart
            calc={calculation}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
            onOpenAutoCad={(t) => {
              if (t) setAutoCadTarget(t);
              setActiveTab('autocad');
            }}
          />
        )}

        {activeTab === 'roof' && (
          <RoofCalculator
            calc={calculation}
            cipher={cipher}
            onChangeCipher={handleCipherChange}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
            onViewMoistureChart={() => setActiveTab('moisture')}
          />
        )}

        {activeTab === 'basement' && (
          <BasementCalculator
            calc={calculation}
            cipher={cipher}
            draftOverrides={basementDraftOverrides}
            onChangeCipher={handleBasementCipherChange}
            onChangeDraftOverrides={(nextOv) => {
              setBasementDraftOverrides(nextOv);
              if (isUnrestricted) {
                setCipher((cur) => {
                  const updated: DecodedCipher = {
                    ...cur,
                    overrides: mergeBasementOverrides(cur.overrides, nextOv),
                  };
                  setDraftCipher(updated);
                  return updated;
                });
              }
            }}
            onCommitBasement={handleCommitBasement}
            onResetBasementDraft={handleResetBasementDraft}
            isBasementLicensed={effectiveBasementLicensed}
            isBasementLocked={effectiveBasementLocked}
            onRequireBasementLicense={requireBasementLicense}
            onBackToLauncher={isAdminEditMode ? undefined : onBackToLauncher}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
            onViewMoistureChart={() => setActiveTab('moisture')}
            onOpenAutoCad={() => {
              setAutoCadTarget('basement');
              setActiveTab('autocad');
            }}
          />
        )}

        {activeTab === 'windows' && (
          <WindowCalculator
            calc={calculation}
            cipher={cipher}
            onChangeCipher={handleWindowCipherChange}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
          />
        )}

        {activeTab === 'autocad' && (
          <AutoCadCalculator
            calc={calculation}
            onExportExcel={isMasterMode ? handleExportExcel : undefined}
            initialTarget={autoCadTarget}
            onTargetChange={setAutoCadTarget}
          />
        )}

        {activeTab === 'report' && (
          <ReportPreview
            calc={calculation}
            onPrint={handlePrint}
            onExportPdf={handleExportPdf}
            onExportWord={handleExportWord}
            onExportExcel={isMasterMode ? handleExportExcel : undefined}
            isWordLicensed={isWordLicensed}
          />
        )}
      </main>

      <footer className="border-t border-slate-900 bg-slate-950/80 text-center py-4 text-xs text-slate-500 print:hidden">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2.5">
          <span>
            «Теплофизика-Калькулятор» — автоматизированное проектирование по СП 2.04.01-2020 и СН 2.04.02-2020
          </span>
          <div className="flex flex-wrap items-center justify-center gap-2 text-slate-400">
            <span>{creatorInfo.university} (БНТУ)</span>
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

      <ProjectsModal
        isOpen={isProjectsModalOpen}
        onClose={() => setIsProjectsModalOpen(false)}
        currentCipher={projectSaveCipher}
        isCipherLicensed={effectiveCipherLicensed}
        isBasementLicensed={effectiveBasementLicensed}
        onRequireCipherLicense={requireCipherLicense}
        onLoadProject={handleLoadProject}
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
              Введите пароль администратора Cloudflare Worker ЕЦУЛ для сохранения расчёта в облако.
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
              placeholder="Пароль администратора ЕЦУЛ..."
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
        appId="thermophysics"
        scope={changeRequestScope}
        activeKeyHash={
          changeRequestScope === 'basement'
            ? basementKeyHash || cipherKeyHash || activeKeyHash
            : cipherKeyHash || basementKeyHash || activeKeyHash
        }
        activeKeyPreview={
          changeRequestScope === 'basement'
            ? formatBasementPreview(
                extractBasementOverrides(cipher.overrides) as Record<string, unknown>
              )
            : lockedState.rawCipherPreview || formatCipherString(cipher)
        }
        currentSnapshot={
          (changeRequestScope === 'basement'
            ? extractBasementOverrides(cipher.overrides)
            : cipher) as unknown as Record<string, unknown>
        }
        adminTelegram={creatorInfo.telegram}
        onClose={() => setIsChangeRequestModalOpen(false)}
        onSubmitted={(msg, rec) => {
          showToast(msg);
          if (rec?.status === 'approved') {
            const snapC = getLockedSnapshot<Partial<DecodedCipher>>('cipher');
            if (snapC && (snapC.cityCode || snapC.rawCipher)) {
              const resolvedC = resolveRemoteCipher(snapC, cipherRef.current);
              setCipher(resolvedC);
              setDraftCipher(resolvedC);
              setIsCipherLocked(isCalculationLocked('cipher'));
            }
            const snapB = getLockedSnapshot<Record<string, unknown>>('basement');
            if (snapB && Object.keys(snapB).length > 0) {
              const normalizedB = normalizeRemoteBasementOverrides(snapB);
              setCipher((cur) => ({
                ...cur,
                overrides: mergeBasementOverrides(cur.overrides, normalizedB),
              }));
              setBasementDraftOverrides(normalizedB);
              setIsBasementLocked(isCalculationLocked('basement'));
            }
          }
        }}
      />

      <ExcelPasswordModal
        isOpen={passwordModalTarget !== null}
        target={passwordModalTarget ?? 'excel'}
        onClose={() => setPasswordModalTarget(null)}
        onAuthorizedExport={
          passwordModalTarget === 'word' ? handleConfirmedExportWord : handleConfirmedExportExcel
        }
        onBackToLauncher={isAdminEditMode ? undefined : onBackToLauncher}
      />

      <MaterialsCatalogModal
        isOpen={isMaterialsCatalogOpen}
        onClose={() => setIsMaterialsCatalogOpen(false)}
        activeCondition={calculation.internalConditions.exploitationConditions}
      />

      <CalculationOverridesEditor
        isOpen={isOverridesEditorOpen}
        onClose={() => setIsOverridesEditorOpen(false)}
        cipher={cipher}
        calc={calculation}
        isAdminMode={isUnrestricted}
        onUpdateCipher={(updated) => {
          if (isUnrestricted) {
            const adminUpdated: DecodedCipher = {
              ...updated,
              rawCipher: formatCipherString(updated) || updated.rawCipher,
            };
            setCipher(adminUpdated);
            setDraftCipher(adminUpdated);
            setBasementDraftOverrides(extractBasementOverrides(adminUpdated.overrides));
            showToast(
              isAdminEditMode
                ? 'Параметры обновлены в режиме администратора (не забудьте сохранить пользователю).'
                : 'Параметры и слои обновлены (мастер-лицензия — без ограничений).'
            );
            return;
          }

          const baseNextOv: CalculationOverrides | undefined = updated.overrides
            ? {
                ...updated.overrides,
                buildingTypeId: cipher.overrides?.buildingTypeId,
              }
            : undefined;
          const nextOv = isBasementLocked
            ? preserveLockedBasementOverrides(cipher.overrides, baseNextOv)
            : baseNextOv;

          const safeCipher: DecodedCipher = {
            ...updated,
            buildingType: cipher.buildingType,
            buildingTypeId: cipher.buildingTypeId,
            ...(isCipherLocked
              ? {
                  rawCipher: cipher.rawCipher,
                  cityCode: cipher.cityCode,
                  floorsCount: cipher.floorsCount,
                  wallCode: cipher.wallCode,
                  roofCode: cipher.roofCode,
                  basementCode: cipher.basementCode,
                  insulationCode: cipher.insulationCode,
                  windowCode: cipher.windowCode,
                }
              : {}),
            overrides: nextOv,
          };
          const prevCommittedBasement = extractBasementOverrides(cipher.overrides);
          const bOv = extractBasementOverrides(safeCipher.overrides);
          const basementChanged = JSON.stringify(bOv) !== JSON.stringify(prevCommittedBasement);
          const prevNonBasement = stripBasementOverrides(cipher.overrides);
          const nextNonBasement = stripBasementOverrides(safeCipher.overrides);
          const nonBasementChanged =
            JSON.stringify(nextNonBasement) !== JSON.stringify(prevNonBasement);

          setCipher(safeCipher);
          if (isCipherLocked) {
            setDraftCipher(safeCipher);
            if (!isApplyingRemoteRef.current && nonBasementChanged) {
              lockCalculation('cipher', safeCipher, safeCipher.rawCipher);
              void syncLockToCloud('cipher', safeCipher, safeCipher.rawCipher, false);
            }
          } else {
            setDraftCipher((prev) => ({
              ...prev,
              overrides: nextOv,
            }));
          }
          if (isBasementLocked || basementChanged) {
            setBasementDraftOverrides(bOv);
          }
          if (isBasementLocked && basementChanged && !isApplyingRemoteRef.current) {
            const preview = formatBasementPreview(bOv as Record<string, unknown>);
            lockCalculation('basement', bOv, preview);
            void syncLockToCloud('basement', bOv, preview, false);
          }
          showToast('Расчетные параметры и толщины обновлены!');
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
export default ThermophysicsWorkspace;
