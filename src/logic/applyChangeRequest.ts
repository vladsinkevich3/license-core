/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Автоматическое и ручное применение одобренных заявок на изменение параметров
 * к карточке лицензии пользователя с сохранением фиксации расчёта (locked: true).
 */

import {
  CalculationKey,
  ChangeRequestItem,
  ChangeRequestRecord,
  EnabledCalculationsMap,
  ManagedLicenseRecord,
} from '../types/licensing';
import { STANDARD_CALCULATION_KEYS, normalizeEnabledCalculations } from './appRegistry';

export interface AppliedChangeRequestPatch {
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

const BASEMENT_OVERRIDE_KEYS = new Set([
  'floorAreaM2',
  'perimeterM',
  'basementHeightM',
  'basementAreaM2',
  'roomTempC',
  'groundTempC',
  'wallUFactor',
  'customFactor',
  'discountRate',
  'tariffElectric',
  'tariffHeat',
  'tariffFuel',
  'investmentCost',
]);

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
  if (fk === 'unlock') return true;
  if (fk === 'unlockEconomics' && licenseScope === 'basement') return true;
  const tv = String(item.targetValue || '').trim().toLowerCase();
  if (
    (fk === 'unlockEconomics' || fk === 'custom') &&
    (tv.includes('снять фиксац') || tv.includes('разблокир'))
  ) {
    return true;
  }
  return false;
}

function buildUpdatedPreview(
  snapshot: Record<string, unknown> | null,
  fallbackPreview: string,
  appId?: string
): string {
  if (!snapshot) return fallbackPreview;

  // ТГУ
  if (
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

  // Теплофизика / Экология — если rawCipher задан строкой
  if (typeof snapshot.rawCipher === 'string' && snapshot.rawCipher.trim()) {
    return snapshot.rawCipher.trim().slice(0, 200);
  }

  if (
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
 * Вычисляет обновление параметров лицензии по одобренной заявке.
 * ВАЖНО: По умолчанию расчёт остаётся зафиксированным (locked = true),
 * чтобы обновлённые параметры сразу применялись пользователю с нажатой кнопкой расчёта.
 * Фиксация снимается ТОЛЬКО при явном запросе разблокировки (fieldKey === 'unlock').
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

  const nextSnapshot = license.cipherSnapshot ? cloneObj(license.cipherSnapshot) : null;
  let workingSnapshot: Record<string, unknown> = nextSnapshot ? { ...nextSnapshot } : {};
  let snapshotTouched = false;

  let workingBasement: Record<string, unknown> = license.basementOverrides
    ? cloneObj(license.basementOverrides)
    : {};
  let basementTouched = false;

  const nextEnabledCalcs = normalizeEnabledCalculations(license.enabledCalculations, {
    subject: license.subject,
    scope: license.scope,
    keyCode: license.keyCode,
    pairId: license.pairId,
  });

  let nextPreview = (license.rawCipherPreview || '').trim();
  let explicitUnlockRequested = false;
  const appliedDetails: string[] = [];

  for (const item of changes) {
    if (!item) continue;
    const fk = String(item.fieldKey || '').trim();
    const targetVal = String(item.targetValue || '').trim();
    if (!targetVal && fk !== 'unlock' && fk !== 'unlockEconomics') continue;

    if (isExplicitUnlockChange(item, license.scope)) {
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
      nextPreview = targetVal.slice(0, 200);
      snapshotTouched = true;
      appliedDetails.push(`${item.fieldLabel || 'Шифр'}: ${targetVal}`);
      continue;
    }

    if (fk === 'basementPlan' || fk === 'basementOverrides' || fk === 'economics') {
      if (targetVal) {
        workingBasement.requestedNote = targetVal;
        basementTouched = true;
      }
      appliedDetails.push(`${item.fieldLabel || 'Подвал / экономика'}: ${targetVal}`);
      continue;
    }

    if (license.scope === 'basement' || BASEMENT_OVERRIDE_KEYS.has(fk)) {
      const numVal = parseNumericValue(targetVal);
      workingBasement[fk] = numVal !== null && /^[-+\d.,\s°Cм%]+$/.test(targetVal) ? numVal : targetVal;
      basementTouched = true;
      appliedDetails.push(`${item.fieldLabel || fk}: ${String(workingBasement[fk])}`);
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
      license.subject === 'ecology' ||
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
        // Сбрасываем кэш сырого шифра, если изменился один из компонентов шифра, чтобы превью пересобралось
        delete workingSnapshot.rawCipher;
      }
      snapshotTouched = true;
      appliedDetails.push(`${item.fieldLabel || fk}: ${cleanVal}`);
      continue;
    }

    // Пользовательское произвольное изменение (custom или неизвестный fieldKey)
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

  // Если список изменений пуст, но переданы запрашиваемые расчёты — активируем доступ к ним
  if (changes.length === 0 && requestedCalcs.length > 0) {
    const validSet = new Set<string>(STANDARD_CALCULATION_KEYS);
    for (const c of requestedCalcs) {
      if (validSet.has(c)) {
        nextEnabledCalcs[c as CalculationKey] = true;
      }
    }
    appliedDetails.push(`Доступ к расчётам: ${requestedCalcs.join(', ')}`);
  }

  // Сохраняем блокировку (зафиксированный расчёт с нажатой кнопкой),
  // если только пользователь явно не просил снять фиксацию (unlock)
  const shouldKeepLocked = explicitUnlockRequested
    ? false
    : Boolean(license.locked || snapshotTouched || basementTouched || changes.length > 0);

  const finalSnapshot =
    snapshotTouched || license.cipherSnapshot ? workingSnapshot : license.cipherSnapshot ?? null;
  const finalBasement =
    basementTouched || license.basementOverrides
      ? workingBasement
      : license.basementOverrides ?? null;

  if (snapshotTouched) {
    nextPreview = buildUpdatedPreview(finalSnapshot, nextPreview, req.appId);
  }
  if (!nextPreview && appliedDetails.length > 0) {
    nextPreview = appliedDetails.join('; ').slice(0, 200);
  }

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
    locked: shouldKeepLocked,
    lockedAt: shouldKeepLocked ? license.lockedAt || now : null,
    activated: Boolean(license.activated || shouldKeepLocked || snapshotTouched || basementTouched),
    activatedAt: license.activatedAt || (shouldKeepLocked || snapshotTouched ? now : null),
    rawCipherPreview: nextPreview,
    cipherSnapshot: finalSnapshot,
    basementOverrides: finalBasement,
    enabledCalculations: nextEnabledCalcs,
    adminRevision: (license.adminRevision ?? 0) + 1,
    appliedDetails,
    explicitUnlockRequested,
    auditEntry: {
      timestamp: now,
      action,
      details: `Заявка ${req.id} (${req.requesterName}): ${summaryDetails}${
        shouldKeepLocked ? ' [расчёт зафиксирован]' : ' [фиксация снята]'
      }`.slice(0, 400),
      author: options?.author || (options?.isAutoApprove ? 'auto_approve' : 'admin'),
    },
  };
}
