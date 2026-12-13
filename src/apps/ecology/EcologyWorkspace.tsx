/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Рабочее пространство модуля «Инженерная экология — Эколого-экономическое обоснование котельной» (БНТУ)
 * без локальной админ-панели и Firebase — полностью на единой лицензии Cloudflare D1 (ЕЦУЛ).
 */

import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import confetti from 'canvas-confetti';
import { Shield, Save, RotateCcw } from 'lucide-react';
import { Header } from './components/Header';
import { TaskCipherInput } from './components/TaskCipherInput';
import { EmissionsCalculator } from './components/EmissionsCalculator';
import { AnalysisNdvCalculator } from './components/AnalysisNdvCalculator';
import { DispersionSzzCalculator } from './components/DispersionSzzCalculator';
import {
  EconomicsCalculator,
  ECONOMICS_OVERRIDE_KEYS,
  extractEconomicsOverrides,
} from './components/EconomicsCalculator';
import { EcologyDiagramsTab } from './components/EcologyDiagramsTab';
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
  EcologyEconomicsOverrides,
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
  'controlPointX',
  'controlPointY',
  'controlPointDirection',
  'windSpeedMode',
  'backgroundFraction',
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

export interface EcologyAdminInspectTarget {
  license: ManagedLicenseRecord;
  initialSection?: 'cipher' | 'economics';
  sourceMode?: 'cloud' | 'local';
}

export interface EcologyWorkspaceProps {
  adminInspectTarget?: EcologyAdminInspectTarget | null;
  onExitAdminInspect?: () => void;
  onAdminInspectSaved?: (license: ManagedLicenseRecord) => void;
  instructionOpenSignal?: number;
  onSecretAdminTrigger?: () => void;
  onBackToLauncher?: () => void;
}

interface AdminEditState {
  target: EcologyAdminInspectTarget;
  keepLocked: boolean;
  saving: boolean;
  prevCipher: DecodedCipher;
  prevDraftCipher: DecodedCipher;
  prevBasementDraft: Partial<CalculationOverrides>;
  prevCipherLocked: boolean;
  prevBasementLocked: boolean;
}

function mergeEconomicsOverrides(
  baseOverrides: CalculationOverrides | undefined,
  econOv: Partial<CalculationOverrides>
): CalculationOverrides | undefined {
  const next: CalculationOverrides = { ...(baseOverrides || {}) };
  for (const key of ECONOMICS_OVERRIDE_KEYS) {
    if (econOv[key] === undefined) {
      delete next[key];
    } else {
      (next as Record<string, unknown>)[key] = econOv[key];
    }
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

function stripEconomicsOverrides(
  baseOverrides: CalculationOverrides | undefined
): CalculationOverrides | undefined {
  if (!baseOverrides) return undefined;
  const next: CalculationOverrides = { ...baseOverrides };
  for (const key of ECONOMICS_OVERRIDE_KEYS) {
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

function normalizeRemoteEconomicsOverrides(
  raw: Record<string, unknown> | null | undefined,
  fallback?: Partial<CalculationOverrides>
): Partial<CalculationOverrides> {
  if (!raw || typeof raw !== 'object') return fallback || {};
  const base = extractEconomicsOverrides(raw as Partial<CalculationOverrides>);
  const rawEcon: Record<string, unknown> =
    raw.economicsOverrides && typeof raw.economicsOverrides === 'object'
      ? { ...(raw.economicsOverrides as Record<string, unknown>) }
      : { ...(base.economicsOverrides || {}) };

  const numKeys = [
    'gamma',
    'delta',
    'electricityPrice',
    'kFanReserve',
    'amortizationRate',
    'repairRate',
    'normEfficiency',
    'penaltyMultiplier',
    'fSolid',
    'fGas',
    'fDamageOverride',
    'collectorEtaAsh',
    'collectorEtaSO2',
    'collectorDeltaP',
    'collectorCapitalCost',
  ];
  for (const k of numKeys) {
    const val = raw[k];
    if (typeof val === 'number' && Number.isFinite(val)) {
      rawEcon[k] = val;
    } else if (typeof val === 'string' && val.trim()) {
      const n = Number(val.replace(',', '.'));
      if (Number.isFinite(n)) rawEcon[k] = n;
    }
  }
  if (typeof raw.zoneId === 'string' && raw.zoneId.trim()) {
    rawEcon.zoneId = raw.zoneId.trim();
  }
  if (raw.currencyUnit === 'BYN' || raw.currencyUnit === 'u.e.') {
    rawEcon.currencyUnit = raw.currencyUnit;
  }
  return Object.keys(rawEcon).length > 0
    ? { economicsOverrides: rawEcon as EcologyEconomicsOverrides }
    : {};
}

function resolveRemoteEcologyCipher(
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
  const preservedEcon = extractEconomicsOverrides(currentCipher.overrides);
  const mergedOverrides = mergeEconomicsOverrides(
    {
      ...(currentCipher.overrides || {}),
      ...(rawChanged ? cleanSnap.overrides || {} : parsed.overrides || {}),
      ...(rawChanged ? parsed.overrides || {} : cleanSnap.overrides || {}),
    } as CalculationOverrides,
    preservedEcon
  );
  const merged: DecodedCipher = {
    ...PDF_REFERENCE_CIPHER,
    ...currentCipher,
    ...(rawChanged ? cleanSnap : parsed),
    ...(rawChanged ? parsed : cleanSnap),
    overrides: mergedOverrides,
  };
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
      initial = resolveRemoteEcologyCipher(snap, initial);
    }
  }
  if (status.basement && isCalculationLocked('basement')) {
    const bSnap = getLockedSnapshot<Record<string, unknown>>('basement');
    if (bSnap) {
      const normalizedE = normalizeRemoteEconomicsOverrides(bSnap);
      initial = {
        ...initial,
        overrides: mergeEconomicsOverrides(initial.overrides, normalizedE),
      };
    }
  }
  return initial;
}

export const EcologyWorkspace: React.FC<EcologyWorkspaceProps> = ({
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
  const [economicsDraftOverrides, setEconomicsDraftOverrides] = useState<
    Partial<CalculationOverrides>
  >(() => extractEconomicsOverrides(loadInitialCipher().overrides));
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
    const slotEco1 = rec.calculationStates?.ecology_1;
    const slotEco2 = rec.calculationStates?.ecology_2;
    const rawSnap = (slotEco1?.snapshot ?? rec.cipherSnapshot) as Partial<DecodedCipher> | null | undefined;
    const baseCipher: DecodedCipher =
      rawSnap && (rawSnap.cityCode || rawSnap.rawCipher)
        ? resolveRemoteEcologyCipher(rawSnap, cloneDecodedCipher(PDF_REFERENCE_CIPHER))
        : cloneDecodedCipher(PDF_REFERENCE_CIPHER);

    const rawEconSnap =
      slotEco2?.snapshot && Object.keys(slotEco2.snapshot).length > 0
        ? slotEco2.snapshot
        : rec.basementOverrides && Object.keys(rec.basementOverrides).length > 0
        ? rec.basementOverrides
        : null;
    const eOv = rawEconSnap
      ? normalizeRemoteEconomicsOverrides(rawEconSnap)
      : extractEconomicsOverrides(baseCipher.overrides);

    const merged: DecodedCipher = {
      ...baseCipher,
      overrides: mergeEconomicsOverrides(baseCipher.overrides, eOv),
    };

    const targetSlotLocked =
      adminInspectTarget.initialSection === 'economics'
        ? Boolean(slotEco2 ? slotEco2.locked : rec.locked)
        : Boolean(slotEco1 ? slotEco1.locked : rec.locked);

    setAdminEditState((prev) => ({
      target: adminInspectTarget,
      keepLocked: targetSlotLocked,
      saving: false,
      prevCipher: prev ? prev.prevCipher : cipher,
      prevDraftCipher: prev ? prev.prevDraftCipher : draftCipher,
      prevBasementDraft: prev ? prev.prevBasementDraft : economicsDraftOverrides,
      prevCipherLocked: prev ? prev.prevCipherLocked : isCipherLocked,
      prevBasementLocked: prev ? prev.prevBasementLocked : isBasementLocked,
    }));

    setCipher(merged);
    setDraftCipher(merged);
    setEconomicsDraftOverrides(extractEconomicsOverrides(merged.overrides));
    setActiveTab(adminInspectTarget.initialSection === 'economics' ? 'economics' : 'task');
    setIsInstructionModalOpen(false);
    showToast(
      `Загружен расчёт «${rec.ownerName}». Меняйте любые параметры и нажмите «Сохранить пользователю».`
    );
  }, [adminInspectTarget, cipher, draftCipher, economicsDraftOverrides, isBasementLocked, isCipherLocked, showToast]);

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
            const resolved = resolveRemoteEcologyCipher(snap, cipherRef.current);
            if (JSON.stringify(resolved) !== JSON.stringify(cipherRef.current)) {
              setCipher(resolved);
              setDraftCipher(resolved);
            }
          }
        }
        if (nextStatus.basement && nextBasementLocked) {
          const eSnap = getLockedSnapshot<Record<string, unknown>>('basement');
          if (eSnap && Object.keys(eSnap).length > 0) {
            const normalizedE = normalizeRemoteEconomicsOverrides(eSnap);
            const curE = extractEconomicsOverrides(cipherRef.current.overrides);
            if (JSON.stringify(normalizedE) !== JSON.stringify(curE)) {
              setCipher((cur) => ({
                ...cur,
                overrides: mergeEconomicsOverrides(cur.overrides, normalizedE),
              }));
              setEconomicsDraftOverrides(normalizedE);
            }
          }
        }
      }

      setLicenseStatus((prev) => {
        if (!isAdminEditModeRef.current && prev.cipher && !nextStatus.cipher) {
          const preservedEcon = nextStatus.basement
            ? extractEconomicsOverrides(cipherRef.current.overrides)
            : {};
          const reset: DecodedCipher = {
            ...PDF_REFERENCE_CIPHER,
            overrides: mergeEconomicsOverrides(PDF_REFERENCE_CIPHER.overrides, preservedEcon),
          };
          setCipher(reset);
          setDraftCipher(reset);
        }
        if (!isAdminEditModeRef.current && prev.basement && !nextStatus.basement) {
          const cleaned: DecodedCipher = {
            ...cipherRef.current,
            overrides: stripEconomicsOverrides(cipherRef.current.overrides),
          };
          setCipher(cleaned);
          setEconomicsDraftOverrides(extractEconomicsOverrides(cleaned.overrides));
        }
        return nextStatus;
      });

      setIsCipherLocked(nextCipherLocked);
      setIsBasementLocked(nextBasementLocked);
    };
    syncLocal();
    return subscribeLicenseChanges(syncLocal);
  }, []);

  // Облачная синхронизация слота ecology_1 ('cipher') через Cloudflare D1
  useEffect(() => {
    if (!licenseStatus.cipher || !cipherKeyHash) return;
    return subscribeToActiveLicenseCloud('cipher', cipherKeyHash, {
      onRevoked: () => {
        showToast('Ваша лицензия на вариант задания отключена администратором.');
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
            const merged = resolveRemoteEcologyCipher(snap, cipherRef.current);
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
                ? 'Шифр Экологии обновлён, расчёт пересчитан и зафиксирован!'
                : 'Администратор снял фиксацию варианта — можно выбрать новый шифр.'
            );
          }
        } finally {
          isApplyingRemoteRef.current = false;
        }
      },
    });
  }, [licenseStatus.cipher, cipherKeyHash, showToast]);

  // Облачная синхронизация слота ecology_2 ('basement', разделы 6–7 Экономика)
  useEffect(() => {
    if (!licenseStatus.basement || !basementKeyHash) return;
    return subscribeToActiveLicenseCloud('basement', basementKeyHash, {
      onRevoked: () => {
        showToast('Ваша лицензия на экономический раздел (6–7) отключена администратором.');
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
            const eOv = normalizeRemoteEconomicsOverrides(payload.basementOverrides);
            const updatedCipher: DecodedCipher = {
              ...cipherRef.current,
              overrides: mergeEconomicsOverrides(cipherRef.current.overrides, eOv),
            };
            setCipher(updatedCipher);
            setEconomicsDraftOverrides(eOv);
            if (!isCipherLocked) {
              setDraftCipher((prev) => ({
                ...prev,
                overrides: mergeEconomicsOverrides(prev.overrides, eOv),
              }));
            }
            if (payload.locked) {
              lockCalculation(
                'basement',
                eOv,
                payload.rawCipherPreview || formatBasementPreview(eOv as Record<string, unknown>)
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
                ? 'Параметры экономики (разд. 6–7) обновлены, расчёт пересчитан и зафиксирован!'
                : 'Администратор снял фиксацию экономического раздела.'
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
    setEconomicsDraftOverrides(adminEditState.prevBasementDraft);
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
      const cipherWithoutEcon: DecodedCipher = {
        ...cipher,
        rawCipher: normalizedRaw,
        overrides: stripEconomicsOverrides(cipher.overrides),
      };
      const cipherToSave: DecodedCipher = {
        ...cipher,
        rawCipher: normalizedRaw,
      };
      const econToSave = extractEconomicsOverrides(cipherToSave.overrides);
      const econPreview = formatBasementPreview(econToSave as Record<string, unknown>);
      const editingEconomics = target.initialSection === 'economics';
      const targetCalcKey = editingEconomics ? 'ecology_2' : 'ecology_1';

      const prevStates = target.license.calculationStates || {};
      const nextCalcStates = {
        ...prevStates,
        ecology_1: {
          locked: editingEconomics ? Boolean(prevStates.ecology_1?.locked) : keepLocked,
          lockedAt: (editingEconomics ? Boolean(prevStates.ecology_1?.locked) : keepLocked)
            ? prevStates.ecology_1?.lockedAt || nowIso
            : null,
          rawCipherPreview: normalizedRaw,
          snapshot: cipherWithoutEcon as unknown as Record<string, unknown>,
          updatedAt: nowIso,
          revision: (prevStates.ecology_1?.revision ?? 0) + (editingEconomics ? 0 : 1),
        },
        ecology_2: {
          locked: editingEconomics ? keepLocked : Boolean(prevStates.ecology_2?.locked),
          lockedAt: (editingEconomics ? keepLocked : Boolean(prevStates.ecology_2?.locked))
            ? prevStates.ecology_2?.lockedAt || nowIso
            : null,
          rawCipherPreview: econPreview,
          snapshot: econToSave as unknown as Record<string, unknown>,
          updatedAt: nowIso,
          revision: (prevStates.ecology_2?.revision ?? 0) + (editingEconomics ? 1 : 0),
        },
      };

      const anyLocked = Object.values(nextCalcStates).some((s) => Boolean(s?.locked));
      const targetPreview = editingEconomics ? econPreview : normalizedRaw;
      const targetSnapshot = editingEconomics
        ? (econToSave as unknown as Record<string, unknown>)
        : (cipherWithoutEcon as unknown as Record<string, unknown>);

      if (isCloud) {
        await updateLicenseCalculationParamsCloudflare(target.license.keyHash, {
          calcKey: targetCalcKey,
          rawCipherPreview: targetPreview,
          slotSnapshot: targetSnapshot,
          calculationStates: nextCalcStates,
          lastAppId: 'ecology',
          locked: keepLocked,
          actionLabel: 'Обновление расчёта Экологии из ЕЦУЛ',
          details: `Шифр: ${normalizedRaw}; экономика: ${econPreview}`,
          existingAuditLog: target.license.auditLog,
        });
      } else {
        updateLocalLicenseCalculationParams(target.license.keyHash, {
          calcKey: targetCalcKey,
          rawCipherPreview: targetPreview,
          calculationStates: nextCalcStates,
          cipherSnapshot: cipherWithoutEcon as unknown as Record<string, unknown>,
          basementOverrides: econToSave as unknown as Record<string, unknown>,
          locked: keepLocked,
          actionLabel: 'Обновление расчёта Экологии',
        });
      }

      const activeC = getActiveKeyHash('cipher');
      const activeB = getActiveKeyHash('basement');
      const editedActive =
        activeC === target.license.keyHash || activeB === target.license.keyHash;

      if (editedActive) {
        const eco1Locked = Boolean(nextCalcStates.ecology_1.locked);
        const eco2Locked = Boolean(nextCalcStates.ecology_2.locked);
        setCipher(cipherToSave);
        setDraftCipher(cipherToSave);
        setEconomicsDraftOverrides(econToSave);
        setIsCipherLocked(eco1Locked);
        setIsBasementLocked(eco2Locked);
        if (eco1Locked) {
          lockCalculation('cipher', cipherWithoutEcon, normalizedRaw);
        } else {
          clearCalculationLock('cipher');
        }
        if (eco2Locked) {
          lockCalculation('basement', econToSave, econPreview);
        } else {
          clearCalculationLock('basement');
        }
      } else {
        setCipher(adminEditState.prevCipher);
        setDraftCipher(adminEditState.prevDraftCipher);
        setEconomicsDraftOverrides(adminEditState.prevBasementDraft);
        setIsCipherLocked(adminEditState.prevCipherLocked);
        setIsBasementLocked(adminEditState.prevBasementLocked);
      }

      const updatedRecord: ManagedLicenseRecord = {
        ...target.license,
        locked: anyLocked,
        rawCipherPreview: normalizedRaw,
        calculationStates: nextCalcStates,
        lastAppId: 'ecology',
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
        'Для изменения параметров варианта или ввода шифра перейдите на главный экран (кнопка «Главный экран») и активируйте ключ.'
    );
  };

  const requireBasementLicense = (message?: string) => {
    showToast(
      message ||
        'Для редактирования экономики (разделы 6–7) перейдите на главный экран (кнопка «Главный экран») и активируйте ключ с доступом к экономике.'
    );
  };

  const handleCipherChange = (newCipher: DecodedCipher) => {
    if (!effectiveCipherLicensed) {
      requireCipherLicense(
        'Для смены параметров котельной или шифра активируйте ключ варианта.'
      );
      return;
    }
    if (!isUnrestricted && isCipherLocked) {
      showToast('Вариант уже зафиксирован после расчёта и не может быть изменён.');
      return;
    }
    setCipher(newCipher);
    if (isUnrestricted) {
      setDraftCipher(newCipher);
      setEconomicsDraftOverrides(extractEconomicsOverrides(newCipher.overrides));
      return;
    }
    setDraftCipher((prev) => ({
      ...prev,
      overrides: mirrorTuningOverrides(prev.overrides, newCipher.overrides),
    }));
  };

  const handleDispersionPointChange = (newCipher: DecodedCipher) => {
    if (isUnrestricted) {
      handleCipherChange(newCipher);
      return;
    }
    if (!effectiveCipherLicensed) {
      requireCipherLicense('Для изменения контрольной точки активируйте ключ варианта.');
      return;
    }
    if (isCipherLocked) {
      showToast('Параметры расчёта и контрольной точки зафиксированы за ключом.');
      return;
    }
    const patch = (base: CalculationOverrides | undefined): CalculationOverrides | undefined =>
      mirrorTuningOverrides(base, newCipher.overrides);

    const patchedCipher: DecodedCipher = {
      ...cipher,
      overrides: patch(cipher.overrides),
    };
    setCipher(patchedCipher);
    setDraftCipher((prev) => ({
      ...prev,
      overrides: patch(prev.overrides),
    }));
  };

  const handleCommitCipher = () => {
    if (isAdminEditMode) {
      setCipher(draftCipher);
      showToast('Черновик варианта применён. Для отправки пользователю нажмите «Сохранить пользователю».');
      return;
    }
    if (isMasterMode) {
      const committedEcon = extractEconomicsOverrides(cipher.overrides);
      const committed: DecodedCipher = {
        ...draftCipher,
        overrides: mergeEconomicsOverrides(draftCipher.overrides, committedEcon),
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
      requireCipherLicense('Для расчёта по собственному варианту активируйте ключ варианта.');
      return;
    }
    if (isCipherLocked) {
      showToast('Вариант уже зафиксирован после расчёта и не может быть изменён.');
      return;
    }
    const committedEcon = extractEconomicsOverrides(cipher.overrides);
    const mergedOverrides = mergeEconomicsOverrides(draftCipher.overrides, committedEcon);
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
    showToast(`Расчёт выполнен (${committed.cityCode})! Вариант зафиксирован за ключом.`);
  };

  const handleResetDraftCipher = () => {
    setDraftCipher(cipher);
    showToast('Нерассчитанные правки варианта отменены.');
  };

  const handleUpdateStudentInfo = (patch: {
    studentName?: string;
    groupName?: string;
    reviewerName?: string;
  }) => {
    if (!effectiveCipherLicensed) {
      requireCipherLicense('Для изменения данных студента активируйте ключ варианта.');
      return;
    }
    if (!isUnrestricted && isCipherLocked) {
      showToast('Данные варианта и титульного листа зафиксированы после расчёта.');
      return;
    }
    setDraftCipher((prev) => ({ ...prev, ...patch }));
    setCipher((prev) => ({ ...prev, ...patch }));
  };

  const handleEconomicsCipherChange = (newCipher: DecodedCipher) => {
    if (!effectiveBasementLicensed) {
      requireBasementLicense('Для изменения экономических параметров активируйте доступ к экономике.');
      return;
    }
    if (!isUnrestricted && isBasementLocked) {
      showToast('Экономические параметры (разделы 6–7) уже зафиксированы за ключом.');
      return;
    }
    setCipher(newCipher);
    const eOv = extractEconomicsOverrides(newCipher.overrides);
    setEconomicsDraftOverrides(eOv);
    if (isUnrestricted) {
      setDraftCipher(newCipher);
    }
  };

  const handleCommitEconomics = () => {
    if (isAdminEditMode) {
      const nextCipher: DecodedCipher = {
        ...cipher,
        overrides: mergeEconomicsOverrides(cipher.overrides, economicsDraftOverrides),
      };
      setCipher(nextCipher);
      setDraftCipher(nextCipher);
      showToast('Экономические параметры применены. Для отправки нажмите «Сохранить пользователю».');
      return;
    }
    if (isMasterMode) {
      const nextCipher: DecodedCipher = {
        ...cipher,
        overrides: mergeEconomicsOverrides(cipher.overrides, economicsDraftOverrides),
      };
      setCipher(nextCipher);
      setDraftCipher(nextCipher);
      setIsBasementLocked(false);
      confetti({ particleCount: 40, spread: 55, origin: { y: 0.25 } });
      showToast('Расчёт разделов 6–7 выполнен! Мастер-лицензия: без фиксации.');
      return;
    }
    if (!licenseStatus.basement) {
      requireBasementLicense('Для фиксации расчёта разделов 6–7 активируйте ключ экономики.');
      return;
    }
    if (isBasementLocked) {
      showToast('Экономические параметры (разделы 6–7) уже зафиксированы.');
      return;
    }
    const nextCipher: DecodedCipher = {
      ...cipher,
      overrides: mergeEconomicsOverrides(cipher.overrides, economicsDraftOverrides),
    };
    const preview = formatBasementPreview(economicsDraftOverrides as Record<string, unknown>);
    setCipher(nextCipher);
    if (isCipherLocked) {
      setDraftCipher((prev) => ({
        ...prev,
        overrides: mergeEconomicsOverrides(prev.overrides, economicsDraftOverrides),
      }));
    }
    setIsBasementLocked(true);
    lockCalculation('basement', economicsDraftOverrides, preview);
    void syncLockToCloud('basement', economicsDraftOverrides, preview, true);
    confetti({ particleCount: 40, spread: 55, origin: { y: 0.25 } });
    showToast('Расчёт разделов 6–7 выполнен! Коэффициенты территории зафиксированы.');
  };

  const handleResetEconomicsDraft = () => {
    setEconomicsDraftOverrides(extractEconomicsOverrides(cipher.overrides));
    showToast('Нерассчитанные правки экономики отменены.');
  };

  const applyOverridePatchToOverrides = (
    base: CalculationOverrides | undefined,
    patch: Partial<CalculationOverrides> | undefined
  ): CalculationOverrides | undefined => {
    if (!patch) return base;
    const next: Record<string, unknown> = { ...(base || {}) };
    for (const [k, val] of Object.entries(patch)) {
      if (val === undefined || val === null || (typeof val === 'number' && Number.isNaN(val))) {
        delete next[k];
      } else {
        next[k] = val;
      }
      if ((k === 'collectorDeltaP' || k === 'collectorCapitalCost') && next.economicsOverrides) {
        const nextEcon = { ...(next.economicsOverrides as EcologyEconomicsOverrides) };
        delete nextEcon[k];
        if (Object.keys(nextEcon).length > 0) {
          next.economicsOverrides = nextEcon;
        } else {
          delete next.economicsOverrides;
        }
      }
    }
    return Object.keys(next).length > 0 ? (next as CalculationOverrides) : undefined;
  };

  const handleUpdateUnblockedParams = useCallback(
    (patch: {
      roofCode?: string;
      basementCode?: string;
      overrides?: Partial<CalculationOverrides>;
    }) => {
      setCipher((cur) => {
        const nextOv = applyOverridePatchToOverrides(cur.overrides, patch.overrides);
        const next: DecodedCipher = {
          ...cur,
          ...(patch.roofCode !== undefined ? { roofCode: patch.roofCode } : {}),
          ...(patch.basementCode !== undefined ? { basementCode: patch.basementCode } : {}),
          overrides: nextOv,
        };
        next.rawCipher = formatCipherString(next) || next.rawCipher;
        if (!isUnrestricted && licenseStatus.cipher && isCipherLocked) {
          lockCalculation('cipher', next, next.rawCipher);
          void syncLockToCloud('cipher', next, next.rawCipher, false);
        }
        return next;
      });
      setDraftCipher((prev) => {
        const nextOv = applyOverridePatchToOverrides(prev.overrides, patch.overrides);
        const next: DecodedCipher = {
          ...prev,
          ...(patch.roofCode !== undefined ? { roofCode: patch.roofCode } : {}),
          ...(patch.basementCode !== undefined ? { basementCode: patch.basementCode } : {}),
          overrides: nextOv,
        };
        next.rawCipher = formatCipherString(next) || next.rawCipher;
        return next;
      });
      if (
        patch.overrides?.collectorDeltaP !== undefined ||
        patch.overrides?.collectorCapitalCost !== undefined
      ) {
        setEconomicsDraftOverrides((prevEcon) => {
          const curEcon = { ...(prevEcon.economicsOverrides || {}) };
          if (patch.overrides?.collectorDeltaP !== undefined) delete curEcon.collectorDeltaP;
          if (patch.overrides?.collectorCapitalCost !== undefined) delete curEcon.collectorCapitalCost;
          return Object.keys(curEcon).length > 0 ? { economicsOverrides: curEcon } : {};
        });
      }
    },
    [isCipherLocked, isUnrestricted, licenseStatus.cipher]
  );

  const handleUpdateUnblockedEconomics = useCallback(
    (nextEcon: EcologyEconomicsOverrides) => {
      const eOvPatch: Partial<CalculationOverrides> =
        Object.keys(nextEcon).length > 0 ? { economicsOverrides: nextEcon } : {};
      setEconomicsDraftOverrides(eOvPatch);
      setCipher((cur) => ({
        ...cur,
        overrides: mergeEconomicsOverrides(cur.overrides, eOvPatch),
      }));
      if (!isUnrestricted && licenseStatus.basement && isBasementLocked) {
        const preview = formatBasementPreview(eOvPatch as Record<string, unknown>);
        lockCalculation('basement', eOvPatch, preview);
        void syncLockToCloud('basement', eOvPatch, preview, false);
      }
      setDraftCipher((prev) => ({
        ...prev,
        overrides: mergeEconomicsOverrides(prev.overrides, eOvPatch),
      }));
    },
    [isBasementLocked, isUnrestricted, licenseStatus.basement]
  );

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeTab]);

  const handleExportExcel = () => {
    if (isExcelLicensed) {
      void handleConfirmedExportExcel();
      return;
    }
    if (!effectiveCipherLicensed) {
      requireCipherLicense(
        'Скачивание расчётной книги Excel доступно после активации ключа варианта.'
      );
      return;
    }
    setPasswordModalTarget('excel');
  };

  const handleConfirmedExportExcel = async () => {
    try {
      await exportCourseworkToExcel(calculation);
      showToast(
        'Автономная книга Excel (.xlsx, формулы по всем 7 разделам и справочники) сформирована!'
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
        'Формирование академического PDF-отчёта доступно после активации ключа варианта.'
      );
      return;
    }
    setActiveTab('report');
    showToast('Формируем PDF-отчёт (ГОСТ 2.105-95)...');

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
        showToast('Не удалось найти документ отчёта на странице. Попробуйте снова.');
        return;
      }
      await exportReportToPdf('academic-report-document', calculation);
      showToast('Академический отчёт PDF успешно сформирован!');
    } catch (err) {
      console.error('Ошибка экспорта в PDF:', err);
      showToast('Не удалось сформировать PDF-отчёт. Проверьте вкладку «Отчёт (ГОСТ)» и попробуйте снова.');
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
    const econOv =
      effectiveBasementLicensed && !effectiveBasementLocked
        ? economicsDraftOverrides
        : extractEconomicsOverrides(cipher.overrides);
    return {
      ...base,
      overrides: mergeEconomicsOverrides(base.overrides, econOv),
    };
  }, [
    cipher,
    draftCipher,
    economicsDraftOverrides,
    effectiveCipherLicensed,
    effectiveCipherLocked,
    effectiveBasementLicensed,
    effectiveBasementLocked,
  ]);

  const handleLoadProject = (loaded: DecodedCipher) => {
    const cloned = cloneDecodedCipher(loaded);
    const loadedEcon = extractEconomicsOverrides(cloned.overrides);
    const hasLoadedEcon = Object.keys(loadedEcon).length > 0;

    if (isAdminEditMode) {
      setCipher(cloned);
      setDraftCipher(cloned);
      setEconomicsDraftOverrides(loadedEcon);
      setActiveTab('task');
      showToast(`Вариант ${cloned.cityCode} загружен в режим редактирования админа.`);
      return;
    }

    if (isMasterMode) {
      setCipher(cloned);
      setDraftCipher(cloned);
      setEconomicsDraftOverrides(loadedEcon);
      setActiveTab('task');
      showToast(`Вариант ${cloned.cityCode} загружен (мастер-доступ, без фиксации).`);
      return;
    }

    if (!effectiveCipherLicensed) {
      if (effectiveBasementLicensed && !effectiveBasementLocked) {
        if (hasLoadedEcon) {
          setEconomicsDraftOverrides(loadedEcon);
          setActiveTab('economics');
          showToast(
            `Параметры экономики (${cloned.cityCode}) загружены в черновик — нажмите «Рассчитать» на вкладке экономики.`
          );
        } else {
          showToast('В проекте нет экономических параметров. Для загрузки варианта активируйте ключ варианта.');
        }
        return;
      }
      requireCipherLicense('Загрузка сохранённого варианта доступна после активации ключа.');
      return;
    }

    if (effectiveCipherLocked) {
      if (effectiveBasementLicensed && !effectiveBasementLocked && hasLoadedEcon) {
        setEconomicsDraftOverrides(loadedEcon);
        setActiveTab('economics');
        showToast(`Вариант зафиксирован, а параметры экономики (${cloned.cityCode}) загружены в черновик.`);
        return;
      }
      showToast('Вариант уже зафиксирован за вашим ключом. Для изменения подайте заявку администратору.');
      return;
    }

    setDraftCipher(cloned);
    if (effectiveBasementLicensed && !effectiveBasementLocked) {
      setEconomicsDraftOverrides(loadedEcon);
      setActiveTab('task');
      showToast(`Вариант ${cloned.cityCode} загружен в черновик — нажмите «Рассчитать».`);
      return;
    }

    setActiveTab('task');
    showToast(`Вариант ${cloned.cityCode} загружен в черновик — нажмите «Рассчитать».`);
  };

  const handleQuickSave = async () => {
    if (!effectiveCipherLicensed && !effectiveBasementLicensed) {
      requireCipherLicense('Сохранение вариантов в базу проектов доступно после активации ключа.');
      return;
    }
    const snapshotToSave = cloneDecodedCipher(projectSaveCipher);
    await saveProject({
      name: `Котельная ${snapshotToSave.cityCode} (${snapshotToSave.studentName || 'Студент'})`,
      cipher: snapshotToSave,
      notes: `Автоматическое сохранение ${new Date().toLocaleTimeString()}`,
    });
    confetti({ particleCount: 50, spread: 60, origin: { y: 0.1 } });
    showToast('Текущий вариант сохранён в локальную базу данных!');
  };

  const lockedState = getLockedStateForSubject('ecology');
  const activeKeyHash = cipherKeyHash || basementKeyHash || lockedState.keyHash;

  return (
    <div
      data-testid="ecology-workspace"
      className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-emerald-600 selection:text-white"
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
        onExportExcel={handleExportExcel}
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
          setChangeRequestScope(scope ?? (activeTab === 'economics' ? 'basement' : 'cipher'));
          setIsChangeRequestModalOpen(true);
        }}
        onRequireCipherLicense={requireCipherLicense}
        onSecretAdminTrigger={onSecretAdminTrigger}
      />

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
                  <span>Все блокировки сняты.</span>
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
                setEconomicsDraftOverrides(extractEconomicsOverrides(nextDraft.overrides));
              }
            }}
            onUpdateUnblockedParams={handleUpdateUnblockedParams}
            onCommitCipher={handleCommitCipher}
            onResetDraftCipher={handleResetDraftCipher}
            onUpdateStudentInfo={handleUpdateStudentInfo}
            isCipherLocked={effectiveCipherLocked}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
            onExportExcel={handleExportExcel}
            onExportWord={handleExportWord}
            isCipherLicensed={effectiveCipherLicensed}
            isBasementLicensed={effectiveBasementLicensed}
            onRequireCipherLicense={requireCipherLicense}
            onBackToLauncher={isAdminEditMode ? undefined : onBackToLauncher}
            onOpenChangeRequest={(scope) => {
              setChangeRequestScope(scope ?? 'cipher');
              setIsChangeRequestModalOpen(true);
            }}
          />
        )}

        {activeTab === 'emissions' && (
          <EmissionsCalculator
            calc={calculation}
            cipher={cipher}
            onChangeCipher={handleCipherChange}
            onUpdateUnblockedKNo2={(val) =>
              handleUpdateUnblockedParams({ overrides: { kNo2Override: val } })
            }
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
            isCipherLocked={effectiveCipherLocked}
          />
        )}

        {activeTab === 'analysis' && (
          <AnalysisNdvCalculator
            calc={calculation}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
          />
        )}

        {activeTab === 'dispersion' && (
          <DispersionSzzCalculator
            calc={calculation}
            cipher={cipher}
            onChangeCipher={handleDispersionPointChange}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
            isCipherLicensed={effectiveCipherLicensed}
            isCipherLocked={effectiveCipherLocked}
          />
        )}

        {activeTab === 'economics' && (
          <EconomicsCalculator
            calc={calculation}
            cipher={cipher}
            draftOverrides={economicsDraftOverrides}
            onChangeCipher={handleEconomicsCipherChange}
            onChangeDraftOverrides={(nextOv) => {
              setEconomicsDraftOverrides(nextOv);
              if (isUnrestricted) {
                setCipher((cur) => {
                  const updated: DecodedCipher = {
                    ...cur,
                    overrides: mergeEconomicsOverrides(cur.overrides, nextOv),
                  };
                  setDraftCipher(updated);
                  return updated;
                });
              }
            }}
            onCommitEconomics={handleCommitEconomics}
            onResetDraftEconomics={handleResetEconomicsDraft}
            onUpdateUnblockedEconomics={handleUpdateUnblockedEconomics}
            isEconomicsLicensed={effectiveBasementLicensed}
            isEconomicsLocked={effectiveBasementLocked}
            onRequireEconomicsLicense={requireBasementLicense}
            onBackToLauncher={isAdminEditMode ? undefined : onBackToLauncher}
            onOpenChangeRequest={(scope) => {
              setChangeRequestScope(scope ?? 'basement');
              setIsChangeRequestModalOpen(true);
            }}
          />
        )}

        {activeTab === 'diagrams' && (
          <EcologyDiagramsTab
            calc={calculation}
            onExportExcel={handleExportExcel}
          />
        )}

        {activeTab === 'report' && (
          <ReportPreview
            calc={calculation}
            onPrint={handlePrint}
            onExportPdf={handleExportPdf}
            onExportWord={handleExportWord}
            onExportExcel={handleExportExcel}
            isWordLicensed={isWordLicensed}
          />
        )}
      </main>

      <footer className="border-t border-slate-900 bg-slate-950/80 text-center py-4 text-xs text-slate-500 print:hidden">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2.5">
          <span>
            «Инженерная экология» — эколого-экономическое обоснование котельной по ОНД-86 и Б. М. Хрусталёву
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
        appId="ecology"
        scope={changeRequestScope}
        activeKeyHash={
          changeRequestScope === 'basement'
            ? basementKeyHash || cipherKeyHash || activeKeyHash
            : cipherKeyHash || basementKeyHash || activeKeyHash
        }
        activeKeyPreview={
          changeRequestScope === 'basement'
            ? formatBasementPreview(
                extractEconomicsOverrides(cipher.overrides) as Record<string, unknown>
              )
            : lockedState.rawCipherPreview || formatCipherString(cipher)
        }
        currentSnapshot={
          (changeRequestScope === 'basement'
            ? extractEconomicsOverrides(cipher.overrides)
            : cipher) as unknown as Record<string, unknown>
        }
        adminTelegram={creatorInfo.telegram}
        onClose={() => setIsChangeRequestModalOpen(false)}
        onSubmitted={(msg, rec) => {
          showToast(msg);
          if (rec?.status === 'approved') {
            const snapC = getLockedSnapshot<Partial<DecodedCipher>>('cipher');
            if (snapC && (snapC.cityCode || snapC.rawCipher)) {
              const resolvedC = resolveRemoteEcologyCipher(snapC, cipherRef.current);
              setCipher(resolvedC);
              setDraftCipher(resolvedC);
              setIsCipherLocked(isCalculationLocked('cipher'));
            }
            const snapE = getLockedSnapshot<Record<string, unknown>>('basement');
            if (snapE && Object.keys(snapE).length > 0) {
              const normalizedE = normalizeRemoteEconomicsOverrides(snapE);
              setCipher((cur) => ({
                ...cur,
                overrides: mergeEconomicsOverrides(cur.overrides, normalizedE),
              }));
              setEconomicsDraftOverrides(normalizedE);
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
        activeCityCode={calculation.city.id}
        activeFuelId={calculation.fuel.id}
        activeFurnaceId={calculation.furnace.id}
        activeCollectorId={calculation.collector.id}
      />

      <CalculationOverridesEditor
        isOpen={isOverridesEditorOpen}
        onClose={() => setIsOverridesEditorOpen(false)}
        cipher={cipher}
        calc={calculation}
        isAdminMode={isUnrestricted}
        isCipherLocked={effectiveCipherLocked}
        isBasementLocked={effectiveBasementLocked}
        onUpdateCipher={(updated) => {
          if (isUnrestricted) {
            const adminUpdated: DecodedCipher = {
              ...updated,
              rawCipher: formatCipherString(updated) || updated.rawCipher,
            };
            setCipher(adminUpdated);
            setDraftCipher(adminUpdated);
            setEconomicsDraftOverrides(extractEconomicsOverrides(adminUpdated.overrides));
            showToast(
              isAdminEditMode
                ? 'Параметры обновлены в режиме администратора (не забудьте сохранить пользователю).'
                : 'Параметры обновлены (мастер-лицензия — без ограничений).'
            );
            return;
          }

          const UNBLOCKED_KEYS: ReadonlyArray<keyof CalculationOverrides> = [
            'furnaceF',
            'furnaceAlpha',
            'furnaceQ3',
            'furnaceQ4',
            'furnaceR',
            'furnaceEtaSO2',
            'furnaceBeta',
            'kNo2Override',
            'collectorEtaAsh',
            'collectorEtaSO2',
            'collectorDeltaP',
            'collectorCapitalCost',
          ];

          const mergeUnblockedNonEcon = (
            lockedBase: CalculationOverrides | undefined,
            source: CalculationOverrides | undefined
          ): CalculationOverrides | undefined => {
            const next: Record<string, unknown> = { ...(lockedBase || {}) };
            for (const key of UNBLOCKED_KEYS) {
              const val = source?.[key];
              if (val === undefined) {
                delete next[key];
              } else {
                next[key] = val;
              }
            }
            return Object.keys(next).length > 0 ? (next as CalculationOverrides) : undefined;
          };

          const baseOverrides = isCipherLocked
            ? mergeUnblockedNonEcon(cipher.overrides, updated.overrides)
            : updated.overrides;

          const econOverrides = extractEconomicsOverrides(updated.overrides);
          const nextOv = mergeEconomicsOverrides(baseOverrides, econOverrides);

          const safeBase: DecodedCipher = isCipherLocked
            ? {
                ...cipher,
                overrides: nextOv,
              }
            : {
                ...updated,
                buildingType: cipher.buildingType,
                overrides: nextOv,
              };
          const safeCipher: DecodedCipher = {
            ...safeBase,
            rawCipher: formatCipherString(safeBase) || safeBase.rawCipher,
          };

          const prevEcon = extractEconomicsOverrides(cipher.overrides);
          const econChanged = JSON.stringify(econOverrides) !== JSON.stringify(prevEcon);
          const prevNonEcon = stripEconomicsOverrides(cipher.overrides);
          const nextNonEcon = stripEconomicsOverrides(safeCipher.overrides);
          const nonEconChanged =
            JSON.stringify(nextNonEcon) !== JSON.stringify(prevNonEcon) ||
            safeCipher.rawCipher !== cipher.rawCipher;

          setCipher(safeCipher);
          setDraftCipher((prev) => {
            const nextDraftOv = isCipherLocked
              ? mergeEconomicsOverrides(
                  mergeUnblockedNonEcon(prev.overrides, updated.overrides),
                  econOverrides
                )
              : mergeEconomicsOverrides(updated.overrides, econOverrides);
            const nextDraft: DecodedCipher = {
              ...(isCipherLocked ? prev : safeCipher),
              overrides: nextDraftOv,
            };
            nextDraft.rawCipher = formatCipherString(nextDraft) || nextDraft.rawCipher;
            return nextDraft;
          });
          setEconomicsDraftOverrides(econOverrides);

          if (licenseStatus.cipher && isCipherLocked && nonEconChanged && !isApplyingRemoteRef.current) {
            lockCalculation('cipher', safeCipher, safeCipher.rawCipher);
            void syncLockToCloud('cipher', safeCipher, safeCipher.rawCipher, false);
          }
          if (licenseStatus.basement && isBasementLocked && econChanged && !isApplyingRemoteRef.current) {
            const preview = formatBasementPreview(econOverrides as Record<string, unknown>);
            lockCalculation('basement', econOverrides, preview);
            void syncLockToCloud('basement', econOverrides, preview, false);
          }
          showToast('Расчётные параметры обновлены!');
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
export default EcologyWorkspace;
