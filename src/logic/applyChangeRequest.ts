/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Автоматическое и ручное применение одобренных заявок на изменение параметров
 * к изолированному слоту расчёта (из 5) в карточке лицензии пользователя
 * с сохранением фиксации расчёта (locked: true).
 */

import {
  CalculationKey,
  CalculationSlotState,
  CalculationStatesMap,
  ChangeRequestItem,
  EnabledCalculationsMap,
  ManagedLicenseRecord,
  StandardCalculationKey,
} from '../types/licensing';
import {
  STANDARD_CALCULATION_KEYS,
  normalizeCalculationStates,
  normalizeEnabledCalculations,
} from './appRegistry';

export interface AppliedChangeRequestPatch {
  targetCalcKey: StandardCalculationKey;
  slotLocked: boolean;
  slotPreview: string;
  slotSnapshot: Record<string, unknown> | null;
  calculationStates: CalculationStatesMap;
  locked: boolean;
  lockedAt: string | null;
  activated: boolean;
  activatedAt: string | null;
  rawCipherPreview: string;
  cipherSnapshot: Record<string, unknown> | null;
  basementOverrides: Record<string, unknown> | null;
  enabledCalculations: EnabledCalculationsMap;
  adminRevision: number;
  appliedDetails: string[];
  explicitUnlockRequested: boolean;
  auditEntry: {
    timestamp: string;
    action: string;
    details: string;
    author: string;
  };
}

const NUMERIC_SNAPSHOT_KEYS = new Set([
  'loadRatio',
  'exitGasTempC',
  'hotAirTempC',
  'coldAirTempC',
  'feedWaterTempC',
  'blowdownPercent',
  'economizerPipeLengthMm',
  'economizerPipesPerRow',
  'alphaFurnaceOverride',
  'floors',
  'floorsCount',
  'gradebookLastDigit',
  'stackHeightM',
  'flueGasTempC',
]);

const TF_BASEMENT_KEYS = new Set([
  'basementPlan',
  'basementOverrides',
  'floorArea',
  'floorAreaM2',
  'longSide',
  'shortSide',
  'basementLengthM',
  'basementWidthM',
  'basementHeight',
  'basementHeightM',
  'R_plinth',
  'airExchangeRate',
  'perimeterM',
  'basementAreaM2',
  'roomTempC',
  'groundTempC',
  'wallUFactor',
  'customFactor',
]);

const ECO_ECONOMICS_KEYS = new Set([
  'unlockEconomics',
  'economics',
  'zoneId',
  'currencyUnit',
  'gamma',
  'delta',
  'electricityPrice',
  'penaltyMultiplier',
  'discountRate',
  'tariffElectric',
  'tariffHeat',
  'tariffFuel',
  'investmentCost',
]);

const STALE_RAW_CIPHER_TOKENS = [
  'buildingType',
  'buildingTypeId',
  'cityCode',
  'floorsCount',
  'floors',
  'wallCode',
  'roofCode',
  'basementCode',
  'insulationCode',
  'windowCode',
  'cityId',
  'fuelId',
  'furnaceId',
  'collectorId',
  'city',
  'fuel',
  'furnace',
  'collector',
];

function cloneObj(src?: Record<string, unknown> | null): Record<string, unknown> {
  if (!src || typeof src !== 'object' || Array.isArray(src)) return {};
  try {
    return JSON.parse(JSON.stringify(src)) as Record<string, unknown>;
  } catch {
    return { ...src };
  }
}

export function extractCodePrefix(rawValue: string): string {
  const trimmed = String(rawValue || '').trim();
  if (!trimmed) return '';
  if (trimmed.includes('—')) {
    return trimmed.split('—')[0].trim();
  }
  const parenIdx = trimmed.indexOf('(');
  if (parenIdx > 0 && /^[A-Za-zА-Яа-я0-9_.-]{1,40}\s*\(/.test(trimmed)) {
    return trimmed.slice(0, parenIdx).trim();
  }
  return trimmed;
}

export function parseNumericValue(rawValue: string): number | null {
  const cleaned = String(rawValue || '')
    .replace(/,/g, '.')
    .replace(/[^\d.-]/g, ' ')
    .trim()
    .split(/\s+/)[0];
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function isExplicitUnlockChange(item: ChangeRequestItem, licenseScope?: string): boolean {
  const fk = String(item.fieldKey || '').trim();
  if (fk === 'unlock' || fk === 'unlockEconomics') return true;
  const tv = String(item.targetValue || '').trim().toLowerCase();
  if (
    (fk === 'unlockEconomics' || fk === 'custom' || (licenseScope === 'basement' && fk === 'unlock')) &&
    (tv.includes('снять фиксац') || tv.includes('разблокир'))
  ) {
    return true;
  }
  return false;
}

export function resolveTargetCalculationKeyForChangeRequest(
  appId: string,
  scope?: string,
  requestedChanges?: ChangeRequestItem[]
): StandardCalculationKey {
  if (appId === 'tgu') return 'tgu_1';
  const keys = Array.isArray(requestedChanges)
    ? requestedChanges.map((c) => String(c?.fieldKey || '').trim())
    : [];
  if (appId === 'ecology') {
    if (scope === 'basement' || keys.some((k) => ECO_ECONOMICS_KEYS.has(k))) {
      return 'ecology_2';
    }
    return 'ecology_1';
  }
  if (appId === 'thermophysics') {
    if (scope === 'basement' || keys.some((k) => TF_BASEMENT_KEYS.has(k))) {
      return 'thermophysics_2';
    }
    return 'thermophysics_1';
  }
  return scope === 'basement' ? 'thermophysics_2' : 'thermophysics_1';
}

function buildUpdatedPreviewForSlot(
  calcKey: StandardCalculationKey,
  snapshot: Record<string, unknown> | null,
  fallbackPreview: string,
  appId?: string
): string {
  if (!snapshot) return fallbackPreview;

  if (
    calcKey === 'tgu_1' ||
    appId === 'tgu' ||
    'fuelCode' in snapshot ||
    'boilerId' in snapshot ||
    'exitGasTempC' in snapshot
  ) {
    const fuel = snapshot.fuelCode ? `Вариант ${String(snapshot.fuelCode)}` : 'ТГУ';
    const boiler = snapshot.boilerId ? `, ${String(snapshot.boilerId)}` : '';
    const beta = snapshot.loadRatio !== undefined ? `β=${String(snapshot.loadRatio)}` : '';
    const theta = snapshot.exitGasTempC !== undefined ? `θух=${String(snapshot.exitGasTempC)}°C` : '';
    const extra = [beta, theta].filter(Boolean).join(', ');
    return `${fuel}${boiler}${extra ? ` (${extra})` : ''}`.trim().slice(0, 200);
  }

  if (calcKey === 'thermophysics_2') {
    const plan =
      snapshot.basementPlan && typeof snapshot.basementPlan === 'object'
        ? (snapshot.basementPlan as Record<string, unknown>)
        : snapshot;
    const l = plan.longSide ?? snapshot.basementLengthM;
    const b = plan.shortSide ?? snapshot.basementWidthM;
    const f = plan.floorArea ?? snapshot.floorArea ?? snapshot.floorAreaM2;
    const parts: string[] = [];
    if (l && b) parts.push(`${l}×${b} м`);
    if (f) parts.push(`F=${f} м²`);
    if (parts.length > 0) return parts.join(', ').slice(0, 200);
    return fallbackPreview || 'Подвал (обновлён)';
  }

  if (calcKey === 'ecology_2') {
    const econ =
      snapshot.economicsOverrides && typeof snapshot.economicsOverrides === 'object'
        ? (snapshot.economicsOverrides as Record<string, unknown>)
        : snapshot;
    const zone = econ.zoneId ? `Зона: ${String(econ.zoneId)}` : '';
    const unit = econ.currencyUnit ? String(econ.currencyUnit) : '';
    const parts = [zone, unit].filter(Boolean);
    return parts.length > 0 ? parts.join(', ').slice(0, 200) : fallbackPreview || 'Экономика (разд. 6–7)';
  }

  if (typeof snapshot.rawCipher === 'string' && snapshot.rawCipher.trim()) {
    return snapshot.rawCipher.trim().slice(0, 200);
  }

  if (
    calcKey === 'ecology_1' ||
    appId === 'ecology' ||
    'fuelId' in snapshot ||
    'furnaceId' in snapshot ||
    'collectorId' in snapshot
  ) {
    const ecoParts = [
      snapshot.cityId ?? snapshot.cityCode ?? snapshot.city,
      snapshot.fuelId ?? snapshot.fuel,
      snapshot.furnaceId ?? snapshot.furnace,
      snapshot.collectorId ?? snapshot.collector,
    ]
      .map((v) => (v !== undefined && v !== null && String(v).trim() !== '' ? String(v).trim() : ''))
      .filter(Boolean);
    if (ecoParts.length >= 2) {
      return ecoParts.join(' - ').slice(0, 200);
    }
  }

  const parts = [
    snapshot.buildingType,
    snapshot.cityCode,
    snapshot.floors ?? snapshot.floorsCount,
    snapshot.wallCode,
    snapshot.roofCode,
    snapshot.basementCode,
    snapshot.insulationCode,
    snapshot.windowCode,
  ]
    .map((v) => (v !== undefined && v !== null && String(v).trim() !== '' ? String(v).trim() : ''))
    .filter(Boolean);

  if (parts.length >= 2) {
    return parts.join(' - ').slice(0, 200);
  }

  return fallbackPreview;
}

/**
 * Вычисляет обновление параметров строго для целевого расчёта (1 из 5) в карточке лицензии.
 * По умолчанию целевой слот остаётся зафиксированным (slotLocked = true),
 * чтобы обновлённые параметры сразу применялись и пересчитывались.
 * Фиксация снимается ТОЛЬКО при явном запросе разблокировки (unlock / unlockEconomics).
 */
export function applyChangeRequestToLicense(
  license: ManagedLicenseRecord,
  req: {
    id: string;
    appId: string;
    requesterName: string;
    message?: string;
    scope?: string;
    requestedChanges?: ChangeRequestItem[];
    requestedCalculations?: string[];
  },
  options?: {
    isAutoApprove?: boolean;
    nowIso?: string;
    author?: string;
  }
): AppliedChangeRequestPatch {
  const now = options?.nowIso || new Date().toISOString();
  const changes = Array.isArray(req.requestedChanges) ? req.requestedChanges : [];
  const requestedCalcs = Array.isArray(req.requestedCalculations) ? req.requestedCalculations : [];
  const effectiveScope = req.scope || license.scope;
  const targetCalcKey = resolveTargetCalculationKeyForChangeRequest(
    req.appId,
    effectiveScope,
    changes
  );
  const isSecondarySlot =
    targetCalcKey === 'thermophysics_2' || targetCalcKey === 'ecology_2';

  const hasExplicitSlotStates = Boolean(
    license.calculationStates && Object.keys(license.calculationStates).length > 0
  );
  const baseStates = normalizeCalculationStates(license.calculationStates, {
    locked: license.locked,
    lockedAt: license.lockedAt,
    rawCipherPreview: license.rawCipherPreview,
    cipherSnapshot: license.cipherSnapshot,
    basementOverrides: license.basementOverrides,
    subject: license.subject,
    lastAppId: license.lastAppId,
    scope: license.scope,
  });

  const prevSlot: CalculationSlotState = baseStates[targetCalcKey] ?? {
    locked: false,
    lockedAt: null,
    rawCipherPreview: '',
    snapshot: null,
    updatedAt: null,
    revision: 0,
  };

  let workingSnapshot: Record<string, unknown> = prevSlot.snapshot
    ? cloneObj(prevSlot.snapshot)
    : {};
  let snapshotTouched = false;

  const nextEnabledCalcs = normalizeEnabledCalculations(license.enabledCalculations, {
    subject: license.subject,
    scope: license.scope,
    keyCode: license.keyCode,
    pairId: license.pairId,
  });

  let nextSlotPreview = String(prevSlot.rawCipherPreview || '').trim();
  let explicitUnlockRequested = false;
  const appliedDetails: string[] = [];

  for (const item of changes) {
    if (!item) continue;
    const fk = String(item.fieldKey || '').trim();
    const targetVal = String(item.targetValue || '').trim();
    if (!targetVal && fk !== 'unlock' && fk !== 'unlockEconomics') continue;

    if (isExplicitUnlockChange(item, effectiveScope)) {
      explicitUnlockRequested = true;
      appliedDetails.push(`${item.fieldLabel || 'Фиксация'}: снята по запросу`);
      continue;
    }

    if (fk === 'permissions') {
      const validSet = new Set<string>(STANDARD_CALCULATION_KEYS);
      for (const c of requestedCalcs) {
        if (validSet.has(c)) {
          nextEnabledCalcs[c as CalculationKey] = true;
        }
      }
      appliedDetails.push(
        `${item.fieldLabel || 'Доступ к расчётам'}: ${targetVal || requestedCalcs.join(', ')}`
      );
      continue;
    }

    if (fk === 'rawCipher' || fk === 'cipher') {
      workingSnapshot.rawCipher = targetVal;
      for (const staleKey of STALE_RAW_CIPHER_TOKENS) {
        delete workingSnapshot[staleKey];
      }
      nextSlotPreview = targetVal.slice(0, 200);
      snapshotTouched = true;
      appliedDetails.push(`${item.fieldLabel || 'Шифр'}: ${targetVal}`);
      continue;
    }

    if (fk === 'basementPlan' || fk === 'basementOverrides' || fk === 'economics') {
      if (targetVal) {
        workingSnapshot.requestedNote = targetVal;
        snapshotTouched = true;
      }
      appliedDetails.push(`${item.fieldLabel || 'Подвал / экономика'}: ${targetVal}`);
      continue;
    }

    if (targetCalcKey === 'ecology_2' && (ECO_ECONOMICS_KEYS.has(fk) || effectiveScope === 'basement')) {
      const numVal = parseNumericValue(targetVal);
      const parsedVal =
        numVal !== null && /^[-+\d.,\s°Cм%]+$/.test(targetVal) ? numVal : targetVal;
      const prevEcon =
        workingSnapshot.economicsOverrides &&
        typeof workingSnapshot.economicsOverrides === 'object' &&
        !Array.isArray(workingSnapshot.economicsOverrides)
          ? { ...(workingSnapshot.economicsOverrides as Record<string, unknown>) }
          : {};
      prevEcon[fk] = parsedVal;
      workingSnapshot.economicsOverrides = prevEcon;
      snapshotTouched = true;
      appliedDetails.push(`${item.fieldLabel || fk}: ${String(parsedVal)}`);
      continue;
    }

    if (targetCalcKey === 'thermophysics_2' && (TF_BASEMENT_KEYS.has(fk) || effectiveScope === 'basement')) {
      const numVal = parseNumericValue(targetVal);
      const parsedVal =
        numVal !== null && /^[-+\d.,\s°Cм%]+$/.test(targetVal) ? numVal : targetVal;
      const prevPlan =
        workingSnapshot.basementPlan &&
        typeof workingSnapshot.basementPlan === 'object' &&
        !Array.isArray(workingSnapshot.basementPlan)
          ? { ...(workingSnapshot.basementPlan as Record<string, unknown>) }
          : {};
      const planAlias =
        fk === 'floorAreaM2'
          ? 'floorArea'
          : fk === 'basementLengthM'
          ? 'longSide'
          : fk === 'basementWidthM'
          ? 'shortSide'
          : fk === 'basementHeightM'
          ? 'basementHeight'
          : fk;
      prevPlan[planAlias] = parsedVal;
      workingSnapshot.basementPlan = prevPlan;
      workingSnapshot[fk] = parsedVal;
      snapshotTouched = true;
      appliedDetails.push(`${item.fieldLabel || fk}: ${String(parsedVal)}`);
      continue;
    }

    if (fk === 'fuelCode') {
      const code = extractCodePrefix(targetVal);
      workingSnapshot.fuelCode = code || targetVal;
      snapshotTouched = true;
      appliedDetails.push(`${item.fieldLabel || 'Шифр топлива'}: ${workingSnapshot.fuelCode}`);
      continue;
    }

    if (fk === 'boilerId') {
      const boilerCode = extractCodePrefix(targetVal);
      workingSnapshot.boilerId = boilerCode || targetVal;
      snapshotTouched = true;
      appliedDetails.push(`${item.fieldLabel || 'Котёл'}: ${workingSnapshot.boilerId}`);
      continue;
    }

    if (NUMERIC_SNAPSHOT_KEYS.has(fk)) {
      const numVal = parseNumericValue(targetVal);
      if (numVal !== null) {
        workingSnapshot[fk] = numVal;
        if (fk === 'floors' && 'floorsCount' in workingSnapshot) {
          workingSnapshot.floorsCount = numVal;
        } else if (fk === 'floorsCount' && 'floors' in workingSnapshot) {
          workingSnapshot.floors = numVal;
        }
        snapshotTouched = true;
        appliedDetails.push(`${item.fieldLabel || fk}: ${numVal}`);
        continue;
      }
    }

    const isEcoApp =
      req.appId === 'ecology' ||
      targetCalcKey === 'ecology_1' ||
      'cityId' in workingSnapshot ||
      'fuelId' in workingSnapshot ||
      'furnaceId' in workingSnapshot ||
      'collectorId' in workingSnapshot;

    if (fk === 'city' || fk === 'cityId') {
      const cleanCity = extractCodePrefix(targetVal) || targetVal;
      if (isEcoApp) {
        workingSnapshot.cityId = cleanCity;
        if ('city' in workingSnapshot) workingSnapshot.city = cleanCity;
        if ('cityCode' in workingSnapshot) workingSnapshot.cityCode = cleanCity;
      } else {
        workingSnapshot.cityCode = cleanCity;
        if ('city' in workingSnapshot) workingSnapshot.city = cleanCity;
      }
      if (typeof workingSnapshot.rawCipher === 'string' && workingSnapshot.rawCipher.trim()) {
        delete workingSnapshot.rawCipher;
      }
      snapshotTouched = true;
      appliedDetails.push(`${item.fieldLabel || 'Город'}: ${cleanCity}`);
      continue;
    }

    if (fk === 'fuel' || fk === 'fuelId') {
      const cleanFuel = extractCodePrefix(targetVal) || targetVal;
      workingSnapshot.fuelId = cleanFuel;
      if ('fuel' in workingSnapshot) workingSnapshot.fuel = cleanFuel;
      if ('wallCode' in workingSnapshot && !isEcoApp) workingSnapshot.wallCode = cleanFuel;
      if (typeof workingSnapshot.rawCipher === 'string' && workingSnapshot.rawCipher.trim()) {
        delete workingSnapshot.rawCipher;
      }
      snapshotTouched = true;
      appliedDetails.push(`${item.fieldLabel || 'Топливо'}: ${cleanFuel}`);
      continue;
    }

    if (fk === 'furnace' || fk === 'furnaceId') {
      const cleanFurnace = extractCodePrefix(targetVal) || targetVal;
      workingSnapshot.furnaceId = cleanFurnace;
      if ('furnace' in workingSnapshot) workingSnapshot.furnace = cleanFurnace;
      if ('roofCode' in workingSnapshot && !isEcoApp) workingSnapshot.roofCode = cleanFurnace;
      if (typeof workingSnapshot.rawCipher === 'string' && workingSnapshot.rawCipher.trim()) {
        delete workingSnapshot.rawCipher;
      }
      snapshotTouched = true;
      appliedDetails.push(`${item.fieldLabel || 'Топка'}: ${cleanFurnace}`);
      continue;
    }

    if (fk === 'collector' || fk === 'collectorId') {
      const cleanCollector = extractCodePrefix(targetVal) || targetVal;
      workingSnapshot.collectorId = cleanCollector;
      if ('collector' in workingSnapshot) workingSnapshot.collector = cleanCollector;
      if ('basementCode' in workingSnapshot && !isEcoApp) workingSnapshot.basementCode = cleanCollector;
      if (typeof workingSnapshot.rawCipher === 'string' && workingSnapshot.rawCipher.trim()) {
        delete workingSnapshot.rawCipher;
      }
      snapshotTouched = true;
      appliedDetails.push(`${item.fieldLabel || 'Золоуловитель'}: ${cleanCollector}`);
      continue;
    }

    if (fk === 'buildingTypeId') {
      const cleanType = extractCodePrefix(targetVal);
      workingSnapshot.buildingType = cleanType || targetVal;
      if (typeof workingSnapshot.rawCipher === 'string' && workingSnapshot.rawCipher.trim()) {
        delete workingSnapshot.rawCipher;
      }
      snapshotTouched = true;
      appliedDetails.push(`${item.fieldLabel || 'Тип здания'}: ${workingSnapshot.buildingType}`);
      continue;
    }

    if (
      fk === 'cityCode' ||
      fk === 'buildingType' ||
      fk === 'wallCode' ||
      fk === 'roofCode' ||
      fk === 'basementCode' ||
      fk === 'basementType' ||
      fk === 'insulationCode' ||
      fk === 'vaporBarrierCode' ||
      fk === 'windowCode' ||
      fk === 'studentName' ||
      fk === 'groupName' ||
      fk === 'reviewerName' ||
      fk === 'variantTitle'
    ) {
      const cleanVal =
        fk === 'studentName' || fk === 'groupName' || fk === 'reviewerName' || fk === 'variantTitle'
          ? targetVal
          : extractCodePrefix(targetVal);
      workingSnapshot[fk] = cleanVal;
      if (
        typeof workingSnapshot.rawCipher === 'string' &&
        workingSnapshot.rawCipher.trim() &&
        fk !== 'studentName' &&
        fk !== 'groupName'
      ) {
        delete workingSnapshot.rawCipher;
      }
      snapshotTouched = true;
      appliedDetails.push(`${item.fieldLabel || fk}: ${cleanVal}`);
      continue;
    }

    if (fk && fk !== 'custom') {
      const numVal = parseNumericValue(targetVal);
      workingSnapshot[fk] =
        numVal !== null && /^[-+\d.,\s]+$/.test(targetVal) ? numVal : targetVal;
      snapshotTouched = true;
    } else if (targetVal) {
      workingSnapshot.customRequestNote = targetVal;
      snapshotTouched = true;
    }
    appliedDetails.push(`${item.fieldLabel || 'Изменение'}: ${targetVal}`);
  }

  if (changes.length === 0 && requestedCalcs.length > 0) {
    const validSet = new Set<string>(STANDARD_CALCULATION_KEYS);
    for (const c of requestedCalcs) {
      if (validSet.has(c)) {
        nextEnabledCalcs[c as CalculationKey] = true;
      }
    }
    appliedDetails.push(`Доступ к расчётам: ${requestedCalcs.join(', ')}`);
  }

  const shouldKeepSlotLocked = explicitUnlockRequested
    ? false
    : Boolean(prevSlot.locked || snapshotTouched || changes.length > 0);

  const finalSlotSnapshot =
    snapshotTouched || prevSlot.snapshot ? workingSnapshot : prevSlot.snapshot ?? null;

  if (snapshotTouched) {
    nextSlotPreview = buildUpdatedPreviewForSlot(
      targetCalcKey,
      finalSlotSnapshot,
      nextSlotPreview,
      req.appId
    );
  }
  if (!nextSlotPreview && appliedDetails.length > 0) {
    nextSlotPreview = appliedDetails.join('; ').slice(0, 200);
  }

  const nextStates: CalculationStatesMap = {
    ...baseStates,
    [targetCalcKey]: {
      locked: shouldKeepSlotLocked,
      lockedAt: shouldKeepSlotLocked ? prevSlot.lockedAt || now : null,
      rawCipherPreview: nextSlotPreview,
      snapshot: finalSlotSnapshot,
      updatedAt: now,
      revision: (prevSlot.revision ?? 0) + 1,
    },
  };

  if (explicitUnlockRequested && !hasExplicitSlotStates) {
    for (const k of Object.keys(nextStates)) {
      if (nextStates[k]) {
        nextStates[k] = {
          ...nextStates[k]!,
          locked: false,
          lockedAt: null,
        };
      }
    }
  }

  const anySlotLocked = Object.values(nextStates).some((s) => Boolean(s?.locked));

  const finalLegacyCipherSnapshot =
    !isSecondarySlot && snapshotTouched ? finalSlotSnapshot : license.cipherSnapshot ?? null;
  const finalLegacyBasement =
    isSecondarySlot && snapshotTouched ? finalSlotSnapshot : license.basementOverrides ?? null;
  const finalLegacyPreview =
    (!isSecondarySlot && nextSlotPreview) ||
    (license.rawCipherPreview || '').trim() ||
    nextSlotPreview;

  const summaryDetails =
    appliedDetails.length > 0
      ? appliedDetails.join('; ')
      : req.message
      ? `Комментарий: ${req.message.slice(0, 180)}`
      : 'Заявка одобрена (параметры расчёта зафиксированы)';

  const action = options?.isAutoApprove
    ? explicitUnlockRequested
      ? 'Авто-одобрение заявки (снятие фиксации)'
      : 'Авто-одобрение заявки (изменение применено)'
    : explicitUnlockRequested
    ? 'Одобрение заявки (снятие фиксации)'
    : 'Одобрение заявки (изменение применено)';

  return {
    targetCalcKey,
    slotLocked: shouldKeepSlotLocked,
    slotPreview: nextSlotPreview,
    slotSnapshot: finalSlotSnapshot,
    calculationStates: nextStates,
    locked: anySlotLocked,
    lockedAt: anySlotLocked ? license.lockedAt || now : null,
    activated: Boolean(license.activated || anySlotLocked || snapshotTouched),
    activatedAt: license.activatedAt || (anySlotLocked || snapshotTouched ? now : null),
    rawCipherPreview: finalLegacyPreview,
    cipherSnapshot: finalLegacyCipherSnapshot,
    basementOverrides: finalLegacyBasement,
    enabledCalculations: nextEnabledCalcs,
    adminRevision: (license.adminRevision ?? 0) + 1,
    appliedDetails,
    explicitUnlockRequested,
    auditEntry: {
      timestamp: now,
      action,
      details: `[${targetCalcKey}] Заявка ${req.id} (${req.requesterName}): ${summaryDetails}${
        shouldKeepSlotLocked ? ' [расчёт зафиксирован]' : ' [фиксация снята]'
      }`.slice(0, 400),
      author: options?.author || (options?.isAutoApprove ? 'auto_approve' : 'admin'),
    },
  };
}

