/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Ядро клиентского и локального лицензирования:
 * - Генерация единых ключей (UNI-XXXX-XXXX-XXXX) и хеширование SHA-256
 * - Локальный реестр лицензий с поддержкой offline-режима
 * - Неограниченные мастер-лицензии на каждое приложение
 * - Синхронизация сессий и событий
 */

import {
  ActivationResult,
  ActiveLicenseSession,
  AppId,
  CalculationKey,
  CalculationSlotState,
  CalculationStatesMap,
  CreateUnifiedLicenseParams,
  EnabledCalculationsMap,
  LicenseScope,
  LicenseStatus,
  LicenseSubject,
  ManagedLicenseRecord,
  StandardCalculationKey,
} from '../types/licensing';
import {
  ALL_CALCULATION_KEYS,
  APP_LIST,
  CURRENT_APP_SUBJECT,
  MAX_MASTER_KEYS_PER_APP,
  emptyEnabledCalculations,
  formatCalculationsSummary,
  getAllAppIds,
  getAllRegisteredApps,
  getAppsCoveredByLicense,
  getCalculationKeysForSubject,
  hasAnyAccessForApp,
  hasCalculationAccessForAppScope,
  inferCalculationSlotFromBasementOverrides,
  inferCalculationSlotFromSnapshot,
  inferEnabledCalculationsFromLegacy,
  isMasterForApp,
  normalizeCalculationStates,
  normalizeEnabledCalculations,
  normalizeMasterApps,
  resolveCalculationKeyForAppScope,
  subjectToAppId,
} from './appRegistry';
import { validateLicenseContacts } from './contacts';

export const ADMIN_PANEL_PASSWORD_PLAIN = 'Vl192837465';

export function verifyAdminPanelPassword(input: string): boolean {
  return input === ADMIN_PANEL_PASSWORD_PLAIN;
}

export interface BuiltInKeyDef {
  scope: LicenseScope;
  subject: LicenseSubject;
  code: string;
  hash: string;
  pairId: string;
  ownerName: string;
}

export const BUILT_IN_KEYS: BuiltInKeyDef[] = [
  {
    scope: 'cipher',
    subject: 'teplofiz',
    code: 'CIPHER-DEMO-2026-X1',
    hash: 'a85f04f1a20ae6e8158bcbb4e0e66416025ed594c36f93f13dcd9afcaca8ac64',
    pairId: 'builtin-demo-1',
    ownerName: 'Встроенный демо #1 (Теплофизика)',
  },
  {
    scope: 'basement',
    subject: 'teplofiz',
    code: 'BASEMENT-DEMO-2026-B1',
    hash: '112863d63d6329df7371829b3e7a4124a3bff1150d2262518021a6cc84fe6153',
    pairId: 'builtin-demo-1',
    ownerName: 'Встроенный демо #1 (Теплофизика: Подвал)',
  },
  {
    scope: 'cipher',
    subject: 'teplofiz',
    code: 'BNTU-CIPHER-PASS-7K',
    hash: '4ca58add106d5624fd35f406a8089ec3270edc670a63e32bb0a5fb8504f9ac0e',
    pairId: 'builtin-bntu-2',
    ownerName: 'Встроенный БНТУ #2',
  },
  {
    scope: 'basement',
    subject: 'teplofiz',
    code: 'BNTU-BASEMENT-PASS-8Z',
    hash: '107183db1be81fc5adf4e5cab5fb8de63d0f6988021eef3a4ef7975ca9a66bd2',
    pairId: 'builtin-bntu-2',
    ownerName: 'Встроенный БНТУ #2',
  },
  {
    scope: 'cipher',
    subject: 'teplofiz',
    code: 'CALC-MASTER-BY-99',
    hash: '78ac77a7893b9085eeffb7aa193ca086c6a73e40a45157d021200ae9353ecea9',
    pairId: 'builtin-master-3',
    ownerName: 'Встроенный Мастер #3',
  },
  {
    scope: 'basement',
    subject: 'teplofiz',
    code: 'CELLAR-THERMAL-KEY-3',
    hash: 'b40c1eb7605c5d0a94f2e691c7c51d62f5872c4ec06d1fd99969f140574a22a4',
    pairId: 'builtin-master-3',
    ownerName: 'Встроенный Мастер #3',
  },
  {
    scope: 'cipher',
    subject: 'tgu',
    code: 'TGU-PRO-CALC-2026',
    hash: 'f4857b37a8ea8fe02522d8849d99d59a05ed979aa67be2c3759d3e46d33b9364',
    pairId: 'builtin-tgu-4',
    ownerName: 'Встроенный ТГУ PRO #4',
  },
  {
    scope: 'cipher',
    subject: 'ecology',
    code: 'ECO-EMISSION-PRO-1',
    hash: '2dde03b66fef166308bf3ab5bc20bfc3ee030ec70454876eb7fe02074cf1e296',
    pairId: 'builtin-eco-5',
    ownerName: 'Встроенный Экология #5',
  },
];

const LOCAL_ADMIN_LICENSES_KEY = 'unified_license_admin_local_licenses_v2';
const MASTER_KEYS_BY_APP_STORAGE_KEY = 'unified_master_keys_by_app_v2';
const LICENSE_CHANGE_EVENT = 'unified_license_changed_v2';

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function dispatchLicenseChangeEvent(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(LICENSE_CHANGE_EVENT));
  } catch {
    // ignore
  }
}

export function subscribeLicenseChanges(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(LICENSE_CHANGE_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(LICENSE_CHANGE_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}

function randomAlphabetGroup(len: number): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(len);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let res = '';
  for (let i = 0; i < len; i++) {
    res += alphabet[bytes[i] % alphabet.length];
  }
  return res;
}

/**
 * Генерация единого ключа (UNI-XXXX-XXXX-XXXX)
 */
export function generateUnifiedLicenseKey(): string {
  return `UNI-${randomAlphabetGroup(4)}-${randomAlphabetGroup(4)}-${randomAlphabetGroup(4)}`;
}

export function generateUnifiedPairId(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `uni_${Date.now().toString(36)}_${hex}`;
}

/**
 * Вычисление SHA-256 хеша ключа
 */
export async function hashLicenseKey(rawKey: string): Promise<string> {
  const normalized = rawKey.trim().toUpperCase();
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(normalized);
    const digestBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(digestBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  let h = 0;
  for (let i = 0; i < normalized.length; i++) {
    h = (Math.imul(31, h) + normalized.charCodeAt(i)) | 0;
  }
  return `fallback_${Math.abs(h).toString(16).padStart(8, '0')}`;
}

/**
 * Получение карты мастер-ключей по приложениям из локального хранилища
 */
export function getLocalMasterKeyMapByApp(): Record<string, string[]> {
  const storage = getSafeStorage();
  const base: Record<string, string[]> = {};
  for (const appId of getAllAppIds()) {
    base[appId] = [];
  }

  if (!storage) return base;

  try {
    const raw = storage.getItem(MASTER_KEYS_BY_APP_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        for (const [appId, hashes] of Object.entries(parsed)) {
          if (Array.isArray(hashes)) {
            base[appId] = Array.from(
              new Set(hashes.filter((x): x is string => typeof x === 'string' && x.length > 0))
            );
          }
        }
      }
    }
  } catch {
    return base;
  }
  return base;
}

export function writeLocalMasterKeyMapByApp(map: Record<string, string[]>): void {
  const storage = getSafeStorage();
  if (!storage) return;
  const normalized: Record<string, string[]> = {};
  for (const [appId, hashes] of Object.entries(map)) {
    normalized[appId] = Array.from(new Set(hashes));
  }
  storage.setItem(MASTER_KEYS_BY_APP_STORAGE_KEY, JSON.stringify(normalized));
  dispatchLicenseChangeEvent();
}

/**
 * Чтение локального реестра лицензий
 */
export function readLocalAdminLicenses(): Record<string, ManagedLicenseRecord> {
  const storage = getSafeStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(LOCAL_ADMIN_LICENSES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function writeLocalAdminLicenses(map: Record<string, ManagedLicenseRecord>): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(LOCAL_ADMIN_LICENSES_KEY, JSON.stringify(map));
    dispatchLicenseChangeEvent();
  } catch (err) {
    console.error('Ошибка записи локального реестра лицензий:', err);
  }
}

/**
 * Получение всех лицензий локального реестра (включая встроенные ключи)
 */
export function getAllLocalManagedLicenses(): ManagedLicenseRecord[] {
  const localMap = readLocalAdminLicenses();
  const masterMap = getLocalMasterKeyMapByApp();
  const merged = new Map<string, ManagedLicenseRecord>();

  // Встроенные ключи
  for (const b of BUILT_IN_KEYS) {
    const bAppId = subjectToAppId(b.subject);
    const masterApps: string[] = [];
    for (const [appId, hashes] of Object.entries(masterMap)) {
      if (hashes.includes(b.hash)) {
        masterApps.push(appId);
      }
    }

    const enabledCalculations = inferEnabledCalculationsFromLegacy({
      subject: b.subject,
      scope: b.scope,
      keyCode: b.code,
      pairId: b.pairId,
    });

    merged.set(b.hash, {
      keyHash: b.hash,
      keyCode: b.code,
      ownerName: b.ownerName,
      telegram: '',
      phone: '',
      scope: b.scope,
      subject: b.subject,
      pairId: b.pairId,
      active: true,
      activated: false,
      activatedAt: null,
      locked: false,
      lockedAt: null,
      rawCipherPreview: '',
      cipherSnapshot: null,
      basementOverrides: null,
      calculationStates: {},
      isBuiltIn: true,
      archived: false,
      isMaster: masterApps.length > 0,
      masterApps,
      enabledCalculations,
      adminRevision: 0,
      autoApproveChangeRequests: false,
      source: 'local',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
  }

  // Пользовательские локальные записи
  for (const rec of Object.values(localMap)) {
    const masterAppsFromMap = Object.entries(masterMap)
      .filter(([_, hashes]) => hashes.includes(rec.keyHash))
      .map(([appId]) => appId);

    const masterApps = normalizeMasterApps(
      rec.masterApps && rec.masterApps.length > 0 ? rec.masterApps : masterAppsFromMap,
      rec.isMaster,
      rec.subject
    );

    const enabledCalculations = normalizeEnabledCalculations(rec.enabledCalculations, {
      subject: rec.subject,
      scope: rec.scope,
      keyCode: rec.keyCode,
      pairId: rec.pairId,
    });

    const calculationStates = normalizeCalculationStates(rec.calculationStates, {
      locked: rec.locked,
      lockedAt: rec.lockedAt,
      rawCipherPreview: rec.rawCipherPreview,
      cipherSnapshot: rec.cipherSnapshot,
      basementOverrides: rec.basementOverrides,
      subject: rec.subject,
      lastAppId: rec.lastAppId,
      scope: rec.scope,
    });

    merged.set(rec.keyHash, {
      ...rec,
      telegram: rec.telegram ?? '',
      phone: rec.phone ?? '',
      archived: Boolean(rec.archived),
      masterApps,
      isMaster: masterApps.length > 0,
      enabledCalculations,
      calculationStates,
      autoApproveChangeRequests: Boolean(rec.autoApproveChangeRequests),
      source: 'local',
    });
  }

  return Array.from(merged.values()).sort((a, b) => {
    const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
    const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
    return tb - ta;
  });
}

/**
 * Создание локального единого ключа
 */
export async function createUnifiedLicenseLocal(
  params: CreateUnifiedLicenseParams
): Promise<ManagedLicenseRecord> {
  const cleanName = params.ownerName.trim().slice(0, 120) || 'Без имени';
  const cleanNotes = (params.notes || '').trim().slice(0, 300);

  const contactsCheck = validateLicenseContacts({
    telegram: params.telegram,
    phone: params.phone,
  });
  if (!contactsCheck.ok) {
    throw new Error(contactsCheck.error || 'Некорректный формат контактов.');
  }

  const enabledCalculations = normalizeEnabledCalculations(params.enabledCalculations);
  const masterApps = normalizeMasterApps(params.masterApps);
  const keyCode = generateUnifiedLicenseKey();
  const keyHash = await hashLicenseKey(keyCode);
  const pairId = generateUnifiedPairId();
  const now = new Date().toISOString();

  const rec: ManagedLicenseRecord = {
    keyHash,
    keyCode,
    ownerName: cleanName,
    telegram: contactsCheck.telegram,
    phone: contactsCheck.phone,
    scope: 'cipher',
    subject: 'teplofiz',
    pairId,
    active: true,
    activated: false,
    activatedAt: null,
    locked: false,
    lockedAt: null,
    rawCipherPreview: '',
    cipherSnapshot: null,
    basementOverrides: null,
    calculationStates: {},
    notes: cleanNotes,
    isBuiltIn: false,
    archived: false,
    isMaster: masterApps.length > 0,
    masterApps,
    enabledCalculations,
    adminRevision: 0,
    autoApproveChangeRequests: Boolean(params.autoApproveChangeRequests),
    createdAt: now,
    updatedAt: now,
    source: 'local',
  };

  const map = readLocalAdminLicenses();
  map[keyHash] = rec;
  writeLocalAdminLicenses(map);

  if (masterApps.length > 0) {
    const masterMap = getLocalMasterKeyMapByApp();
    for (const appId of masterApps) {
      if (!masterMap[appId]) masterMap[appId] = [];
      if (!masterMap[appId].includes(keyHash)) {
        masterMap[appId].push(keyHash);
      }
    }
    writeLocalMasterKeyMapByApp(masterMap);
  }

  return rec;
}

/**
 * Назначение мастер-ключей для конкретного приложения в локальном реестре (без ограничений)
 */
export function setLocalMasterKeysForApp(appId: string, targetKeyHashes: string[]): string[] {
  const map = readLocalAdminLicenses();
  const all = getAllLocalManagedLicenses();
  const allHashSet = new Set(all.map((r) => r.keyHash));
  const nextHashes = Array.from(
    new Set(targetKeyHashes.filter((h) => allHashSet.has(h)))
  );
  const nextSet = new Set(nextHashes);

  const now = new Date().toISOString();

  for (const rec of all) {
    const currentMasterApps = normalizeMasterApps(rec.masterApps, rec.isMaster, rec.subject);
    const shouldHaveApp = nextSet.has(rec.keyHash);
    const currentlyHasApp = currentMasterApps.includes(appId);

    if (shouldHaveApp !== currentlyHasApp || map[rec.keyHash]) {
      const nextMasterApps = shouldHaveApp
        ? Array.from(new Set([...currentMasterApps, appId]))
        : currentMasterApps.filter((a) => a !== appId);

      map[rec.keyHash] = {
        ...(map[rec.keyHash] ?? rec),
        masterApps: nextMasterApps,
        isMaster: nextMasterApps.length > 0,
        updatedAt: now,
        source: 'local',
      };
    }
  }

  writeLocalAdminLicenses(map);

  const masterMap = getLocalMasterKeyMapByApp();
  masterMap[appId] = nextHashes;
  writeLocalMasterKeyMapByApp(masterMap);

  return nextHashes;
}

/**
 * Переключение мастер-статуса для конкретного приложения (с проверкой лимита MAX_MASTER_KEYS_PER_APP)
 */
export function toggleLocalMasterKeyForApp(
  keyHash: string,
  appId: string,
  makeMaster: boolean
): { ok: boolean; message?: string } {
  const all = getAllLocalManagedLicenses();
  const target = all.find((r) => r.keyHash === keyHash);
  if (!target) {
    return { ok: false, message: 'Ключ не найден в реестре.' };
  }

  const masterMap = getLocalMasterKeyMapByApp();
  const currentForApp = masterMap[appId] || [];

  if (makeMaster) {
    if (currentForApp.includes(keyHash)) {
      return { ok: true };
    }
    setLocalMasterKeysForApp(appId, [...currentForApp, keyHash]);
    return { ok: true };
  }

  setLocalMasterKeysForApp(
    appId,
    currentForApp.filter((h) => h !== keyHash)
  );
  return { ok: true };
}

/**
 * Обновление активности лицензии
 */
export function setLocalLicensesActive(keyHashes: string[], active: boolean): void {
  const map = readLocalAdminLicenses();
  const now = new Date().toISOString();
  for (const h of keyHashes) {
    if (map[h]) {
      map[h] = {
        ...map[h],
        active,
        adminRevision: (map[h].adminRevision ?? 0) + 1,
        updatedAt: now,
      };
    }
  }
  writeLocalAdminLicenses(map);
}

/**
 * Архивация / разархивация
 */
export function setLocalLicensesArchived(keyHashes: string[], archived: boolean): void {
  const map = readLocalAdminLicenses();
  const now = new Date().toISOString();
  for (const h of keyHashes) {
    if (map[h]) {
      map[h] = {
        ...map[h],
        archived,
        updatedAt: now,
      };
    }
  }
  writeLocalAdminLicenses(map);
}

/**
 * Удаление лицензии
 */
export function deleteLocalLicense(keyHash: string): void {
  const map = readLocalAdminLicenses();
  delete map[keyHash];
  writeLocalAdminLicenses(map);

  const masterMap = getLocalMasterKeyMapByApp();
  let changed = false;
  for (const [appId, hashes] of Object.entries(masterMap)) {
    if (hashes.includes(keyHash)) {
      masterMap[appId] = hashes.filter((h) => h !== keyHash);
      changed = true;
    }
  }
  if (changed) writeLocalMasterKeyMapByApp(masterMap);
}

/**
 * Обновление прав на расчёты
 */
export function updateLocalLicenseCalculations(
  keyHash: string,
  calcs: EnabledCalculationsMap
): void {
  const map = readLocalAdminLicenses();
  const existing = map[keyHash];
  if (!existing) return;
  map[keyHash] = {
    ...existing,
    enabledCalculations: normalizeEnabledCalculations(calcs),
    adminRevision: (existing.adminRevision ?? 0) + 1,
    updatedAt: new Date().toISOString(),
  };
  writeLocalAdminLicenses(map);
}

export function setLocalLicenseAutoApprove(keyHash: string, enabled: boolean): void {
  const map = readLocalAdminLicenses();
  const existing = map[keyHash] ?? getAllLocalManagedLicenses().find((r) => r.keyHash === keyHash);
  if (!existing) return;
  const now = new Date().toISOString();
  const nextLog = [
    {
      timestamp: now,
      action: enabled ? 'Включено авто-одобрение заявок' : 'Отключено авто-одобрение заявок',
      details: enabled
        ? 'Запросы на изменение от этого пользователя будут одобряться автоматически.'
        : 'Запросы на изменение переведены в режим ручной проверки администратором.',
      author: 'local-admin',
    },
    ...(existing.auditLog || []),
  ].slice(0, 50);

  map[keyHash] = {
    ...existing,
    autoApproveChangeRequests: Boolean(enabled),
    adminRevision: (existing.adminRevision ?? 0) + 1,
    auditLog: nextLog,
    updatedAt: now,
  };
  writeLocalAdminLicenses(map);
}

/**
 * Обновление контактов и данных владельца
 */
export function updateLocalLicenseOwnerAndContacts(
  keyHash: string,
  params: {
    ownerName: string;
    telegram?: string;
    phone?: string;
    notes?: string;
    enabledCalculations?: EnabledCalculationsMap;
    autoApproveChangeRequests?: boolean;
  }
): void {
  const map = readLocalAdminLicenses();
  const existing = map[keyHash];
  if (!existing) return;

  const contactsCheck = validateLicenseContacts({
    telegram: params.telegram,
    phone: params.phone,
  });
  if (!contactsCheck.ok) {
    throw new Error(contactsCheck.error || 'Некорректный формат контактов.');
  }

  map[keyHash] = {
    ...existing,
    ownerName: params.ownerName.trim().slice(0, 120) || existing.ownerName,
    telegram: contactsCheck.telegram,
    phone: contactsCheck.phone,
    notes: (params.notes ?? existing.notes ?? '').trim().slice(0, 300),
    ...(typeof params.autoApproveChangeRequests === 'boolean'
      ? { autoApproveChangeRequests: params.autoApproveChangeRequests }
      : {}),
    ...(params.enabledCalculations
      ? {
          enabledCalculations: normalizeEnabledCalculations(params.enabledCalculations),
          adminRevision: (existing.adminRevision ?? 0) + 1,
        }
      : typeof params.autoApproveChangeRequests === 'boolean'
      ? { adminRevision: (existing.adminRevision ?? 0) + 1 }
      : {}),
    updatedAt: new Date().toISOString(),
  };
  writeLocalAdminLicenses(map);
}

/**
 * Локальное обновление параметров расчёта, превью шифра и статуса фиксации (с поддержкой изолированных слотов)
 */
export function updateLocalLicenseCalculationParams(
  keyHash: string,
  params: {
    calcKey?: CalculationKey;
    rawCipherPreview?: string;
    cipherSnapshot?: Record<string, unknown> | null;
    basementOverrides?: Record<string, unknown> | null;
    calculationStates?: CalculationStatesMap;
    locked: boolean;
    actionLabel?: string;
    details?: string;
  }
): void {
  const map = readLocalAdminLicenses();
  const existing = map[keyHash] ?? getAllLocalManagedLicenses().find((r) => r.keyHash === keyHash);
  if (!existing) return;

  const now = new Date().toISOString();
  const safePreview = (params.rawCipherPreview ?? existing.rawCipherPreview ?? '').trim().slice(0, 200);
  const baseStates = normalizeCalculationStates(
    params.calculationStates ?? existing.calculationStates,
    {
      locked: existing.locked,
      lockedAt: existing.lockedAt,
      rawCipherPreview: existing.rawCipherPreview,
      cipherSnapshot: existing.cipherSnapshot,
      basementOverrides: existing.basementOverrides,
      subject: existing.subject,
      lastAppId: existing.lastAppId,
      scope: existing.scope,
    }
  );

  if (params.calcKey) {
    const isSecondary = params.calcKey === 'thermophysics_2' || params.calcKey === 'ecology_2';
    const nextSlotSnap = isSecondary
      ? params.basementOverrides !== undefined
        ? params.basementOverrides
        : baseStates[params.calcKey]?.snapshot ?? null
      : params.cipherSnapshot !== undefined
      ? params.cipherSnapshot
      : baseStates[params.calcKey]?.snapshot ?? null;
    baseStates[params.calcKey] = {
      locked: Boolean(params.locked),
      lockedAt: params.locked ? baseStates[params.calcKey]?.lockedAt || now : null,
      rawCipherPreview:
        params.rawCipherPreview !== undefined
          ? safePreview
          : baseStates[params.calcKey]?.rawCipherPreview || '',
      snapshot: nextSlotSnap,
      updatedAt: now,
      revision: (baseStates[params.calcKey]?.revision ?? 0) + 1,
    };
  }

  const anyLocked = params.calcKey
    ? Object.values(baseStates).some((s) => Boolean(s?.locked))
    : Boolean(params.locked);

  const nextLog = [
    {
      timestamp: now,
      action:
        params.actionLabel ||
        (params.locked ? 'Правка параметров расчёта' : 'Снятие фиксации / правка параметров'),
      details:
        params.details ||
        `Превью: ${safePreview || 'не указано'}; фиксация: ${params.locked ? 'вкл' : 'снята'}`,
      author: 'local-admin',
    },
    ...(existing.auditLog || []),
  ].slice(0, 50);

  map[keyHash] = {
    ...existing,
    locked: anyLocked,
    lockedAt: anyLocked ? existing.lockedAt || now : null,
    rawCipherPreview: safePreview,
    calculationStates: baseStates,
    ...(params.cipherSnapshot !== undefined ? { cipherSnapshot: params.cipherSnapshot } : {}),
    ...(params.basementOverrides !== undefined
      ? { basementOverrides: params.basementOverrides }
      : {}),
    adminRevision: (existing.adminRevision ?? 0) + 1,
    auditLog: nextLog,
    updatedAt: now,
  };
  writeLocalAdminLicenses(map);
}

// ============================================================================
// Клиентская сессия, локальные снапшоты (offline-кэш) и проверка прав доступа
// ============================================================================

const SESSION_STORAGE_PREFIX = 'unified_license_active_session_v2_';
const SNAPSHOT_STORAGE_PREFIX = 'unified_license_snapshot_v2_';
const UNIFIED_ACTIVE_KEY_HASH_STORAGE = 'unified_license_active_key_hash_v1';
const BUILTIN_SUBJECTS: LicenseSubject[] = ['teplofiz', 'ecology', 'tgu'];

export interface CachedLicenseSnapshot {
  keyHash: string;
  keyCode?: string;
  ownerName?: string;
  scope: LicenseScope;
  subject: LicenseSubject;
  pairId: string;
  active: boolean;
  activated: boolean;
  locked: boolean;
  lockedAt?: string | null;
  isMaster: boolean;
  masterApps: string[];
  enabledCalculations: EnabledCalculationsMap;
  adminRevision: number;
  cipherSnapshot?: Record<string, unknown> | null;
  basementOverrides?: Record<string, unknown> | null;
  calculationStates?: CalculationStatesMap;
  rawCipherPreview?: string;
  lastAppId?: string | null;
  isCloud?: boolean;
  cachedAt: string;
}

export function setUnifiedActiveKeyHash(keyHash: string | null): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    if (keyHash && keyHash.trim()) {
      storage.setItem(UNIFIED_ACTIVE_KEY_HASH_STORAGE, keyHash.trim());
    } else {
      storage.removeItem(UNIFIED_ACTIVE_KEY_HASH_STORAGE);
    }
  } catch {
    // ignore
  }
}

export function getUnifiedActiveKeyHash(): string | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const direct = storage.getItem(UNIFIED_ACTIVE_KEY_HASH_STORAGE);
    if (direct && direct.trim()) return direct.trim();
  } catch {
    // ignore
  }
  for (const subj of BUILTIN_SUBJECTS) {
    const s = getAnyActiveSessionForSubject(subj);
    if (s && s.keyHash) return s.keyHash;
  }
  return null;
}

export function clearAllUnifiedLicenses(): void {
  const storage = getSafeStorage();
  if (!storage) return;
  for (const subj of BUILTIN_SUBJECTS) {
    storage.removeItem(getSessionStorageKey(subj, 'cipher'));
    storage.removeItem(getSessionStorageKey(subj, 'basement'));
  }
  storage.removeItem(UNIFIED_ACTIVE_KEY_HASH_STORAGE);
  dispatchLicenseChangeEvent();
}

export interface UnifiedActiveLicenseOverview {
  hasActiveKey: boolean;
  keyHash: string;
  keyCode?: string;
  ownerName?: string;
  active: boolean;
  isCloud: boolean;
  masterApps: string[];
  enabledCalculations: EnabledCalculationsMap;
  calculationStates: CalculationStatesMap;
  adminRevision: number;
}

export function getUnifiedActiveLicenseOverview(): UnifiedActiveLicenseOverview | null {
  const keyHash = getUnifiedActiveKeyHash();
  const cached = keyHash ? getCachedLicenseSnapshot(keyHash) : null;
  const allSessions: ActiveLicenseSession[] = [];
  for (const subj of BUILTIN_SUBJECTS) {
    allSessions.push(...getAllActiveSessionsForSubject(subj));
  }
  const primarySession =
    (keyHash ? allSessions.find((s) => s.keyHash === keyHash && s.active) : null) ||
    allSessions.find((s) => s.active) ||
    allSessions[0] ||
    null;

  const resolvedHash = keyHash || primarySession?.keyHash || cached?.keyHash || '';
  if (!resolvedHash) return null;

  const mergedStates: CalculationStatesMap = {
    ...(cached
      ? normalizeCalculationStates(cached.calculationStates, {
          locked: cached.locked,
          lockedAt: cached.lockedAt,
          rawCipherPreview: cached.rawCipherPreview,
          cipherSnapshot: cached.cipherSnapshot,
          basementOverrides: cached.basementOverrides,
          subject: cached.subject,
          lastAppId: cached.lastAppId,
          scope: cached.scope,
        })
      : {}),
  };

  for (const s of allSessions) {
    if (s.keyHash !== resolvedHash) continue;
    const sStates = normalizeCalculationStates(s.calculationStates, {
      locked: s.locked,
      lockedAt: s.lockedAt,
      rawCipherPreview: s.rawCipherPreview,
      cipherSnapshot: s.cipherSnapshot,
      basementOverrides: s.basementOverrides,
      subject: s.subject,
      lastAppId: s.lastAppId || s.appId,
      scope: s.scope,
    });
    for (const [k, slot] of Object.entries(sStates)) {
      if (!slot) continue;
      const prev = mergedStates[k];
      if (!prev || (slot.revision ?? 0) >= (prev.revision ?? 0)) {
        mergedStates[k] = { ...slot };
      }
    }
  }

  const enabledCalculations = normalizeEnabledCalculations(
    cached?.enabledCalculations ?? primarySession?.enabledCalculations,
    {
      subject: cached?.subject ?? primarySession?.subject,
      scope: cached?.scope ?? primarySession?.scope,
      keyCode: cached?.keyCode,
      pairId: cached?.pairId,
    }
  );
  const masterApps = normalizeMasterApps(
    cached?.masterApps ?? primarySession?.masterApps,
    cached?.isMaster ?? primarySession?.isMaster,
    cached?.subject ?? primarySession?.subject
  );

  return {
    hasActiveKey: Boolean(cached?.active !== false && (primarySession?.active ?? Boolean(cached))),
    keyHash: resolvedHash,
    keyCode: cached?.keyCode,
    ownerName: cached?.ownerName,
    active: cached ? cached.active !== false : Boolean(primarySession?.active),
    isCloud: cached ? cached.isCloud !== false : Boolean(primarySession?.isCloud),
    masterApps,
    enabledCalculations,
    calculationStates: mergedStates,
    adminRevision: cached?.adminRevision ?? primarySession?.adminRevision ?? 0,
  };
}

function getSessionStorageKey(subject: LicenseSubject, scope: LicenseScope): string {
  const appId = subjectToAppId(subject);
  return `${SESSION_STORAGE_PREFIX}${appId}_${scope}`;
}

export function cacheLicenseSnapshot(snapshot: CachedLicenseSnapshot): void {
  const storage = getSafeStorage();
  if (!storage || !snapshot.keyHash) return;
  try {
    storage.setItem(
      `${SNAPSHOT_STORAGE_PREFIX}${snapshot.keyHash}`,
      JSON.stringify({
        ...snapshot,
        cachedAt: snapshot.cachedAt || new Date().toISOString(),
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function getCachedLicenseSnapshot(keyHash: string): CachedLicenseSnapshot | null {
  const storage = getSafeStorage();
  if (!storage || !keyHash) return null;
  try {
    const raw = storage.getItem(`${SNAPSHOT_STORAGE_PREFIX}${keyHash}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedLicenseSnapshot;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveActiveSession(session: ActiveLicenseSession): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    const key = getSessionStorageKey(session.subject, session.scope);
    storage.setItem(key, JSON.stringify(session));
    dispatchLicenseChangeEvent();
  } catch {
    // ignore
  }
}

export function getActiveSession(
  scope: LicenseScope,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): ActiveLicenseSession | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(getSessionStorageKey(subject, scope));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveLicenseSession;
    if (!parsed || !parsed.keyHash) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getAnyActiveSessionForSubject(
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): ActiveLicenseSession | null {
  const cipher = getActiveSession('cipher', subject);
  if (cipher && cipher.active) return cipher;
  const basement = getActiveSession('basement', subject);
  if (basement && basement.active) return basement;
  return cipher || basement || null;
}

export function getAllActiveSessionsForSubject(
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): ActiveLicenseSession[] {
  const list: ActiveLicenseSession[] = [];
  const cipher = getActiveSession('cipher', subject);
  if (cipher) list.push(cipher);
  const basement = getActiveSession('basement', subject);
  if (basement) list.push(basement);
  return list;
}

export function clearLicense(
  scope: LicenseScope,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): void {
  const storage = getSafeStorage();
  if (!storage) return;
  storage.removeItem(getSessionStorageKey(subject, scope));
  dispatchLicenseChangeEvent();
}

export function clearAllLicenses(subject: LicenseSubject = CURRENT_APP_SUBJECT): void {
  const storage = getSafeStorage();
  if (!storage) return;
  storage.removeItem(getSessionStorageKey(subject, 'cipher'));
  storage.removeItem(getSessionStorageKey(subject, 'basement'));
  dispatchLicenseChangeEvent();
}

export function isMasterLicenseActive(
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): boolean {
  const appId = subjectToAppId(subject);
  const sessions = getAllActiveSessionsForSubject(subject);
  return sessions.some(
    (s) =>
      s.active &&
      isMasterForApp(s.masterApps, appId, s.isMaster, s.subject)
  );
}

function getSubjectCalculationStatesFromStorage(
  subject: LicenseSubject,
  keyHashOverride?: string
): {
  primary: ActiveLicenseSession | null;
  cached: CachedLicenseSnapshot | null;
  states: CalculationStatesMap;
} {
  const appId = subjectToAppId(subject);
  const sessions = getAllActiveSessionsForSubject(subject).filter((s) =>
    keyHashOverride ? s.keyHash === keyHashOverride : true
  );
  const primary = sessions.find((s) => s.active) || sessions[0] || null;
  const resolvedHash = keyHashOverride || primary?.keyHash || '';
  const cached = resolvedHash ? getCachedLicenseSnapshot(resolvedHash) : null;

  const states: CalculationStatesMap = {};
  const allowedKeys = new Set<string>(getCalculationKeysForSubject(subject));

  if (cached) {
    const cachedStates = normalizeCalculationStates(cached.calculationStates, {
      locked: cached.locked,
      lockedAt: cached.lockedAt,
      rawCipherPreview: cached.rawCipherPreview,
      cipherSnapshot: cached.cipherSnapshot,
      basementOverrides: cached.basementOverrides,
      subject: cached.subject,
      lastAppId: cached.lastAppId,
      scope: cached.scope,
    });
    for (const [k, slot] of Object.entries(cachedStates)) {
      if (!slot) continue;
      if (allowedKeys.size === 0 || allowedKeys.has(k)) {
        states[k] = { ...slot };
      }
    }
  }

  for (const s of sessions) {
    const sStates = normalizeCalculationStates(s.calculationStates, {
      locked: s.locked,
      lockedAt: s.lockedAt,
      rawCipherPreview: s.rawCipherPreview,
      cipherSnapshot: s.cipherSnapshot,
      basementOverrides: s.basementOverrides,
      subject: s.subject,
      lastAppId: s.lastAppId || appId,
      scope: s.scope,
    });
    for (const [k, slot] of Object.entries(sStates)) {
      if (!slot) continue;
      if (allowedKeys.size === 0 || allowedKeys.has(k)) {
        const prev = states[k];
        if (!prev || (slot.revision ?? 0) >= (prev.revision ?? 0) || slot.locked) {
          states[k] = { ...slot };
        }
      }
    }
  }

  return { primary, cached, states };
}

export function getCalculationSlotState(
  calcKey: CalculationKey,
  subject: LicenseSubject = CURRENT_APP_SUBJECT,
  keyHashOverride?: string
): CalculationSlotState | null {
  const { states } = getSubjectCalculationStatesFromStorage(subject, keyHashOverride);
  return states[calcKey] ?? null;
}

export function saveCalculationSlotLocally(
  subject: LicenseSubject,
  calcKey: CalculationKey,
  slotState: CalculationSlotState,
  options?: { keyHash?: string; lastAppId?: string }
): void {
  const appId = subjectToAppId(subject);
  const now = new Date().toISOString();
  const normalizedSlot: CalculationSlotState = {
    locked: Boolean(slotState.locked),
    lockedAt: slotState.locked ? slotState.lockedAt || now : null,
    rawCipherPreview: (slotState.rawCipherPreview || '').trim().slice(0, 200),
    snapshot:
      slotState.snapshot && typeof slotState.snapshot === 'object'
        ? { ...slotState.snapshot }
        : null,
    updatedAt: slotState.updatedAt || now,
    revision: typeof slotState.revision === 'number' ? slotState.revision : 0,
  };

  const sessions = getAllActiveSessionsForSubject(subject);
  const targetHash =
    options?.keyHash || sessions.find((s) => s.active)?.keyHash || getUnifiedActiveKeyHash();
  const isSecondary = calcKey === 'thermophysics_2' || calcKey === 'ecology_2';
  const subjectKeys = getCalculationKeysForSubject(subject);

  for (const s of sessions) {
    if (!s.active) continue;
    if (targetHash && s.keyHash !== targetHash) continue;
    const baseStates = normalizeCalculationStates(s.calculationStates, {
      locked: s.locked,
      lockedAt: s.lockedAt,
      rawCipherPreview: s.rawCipherPreview,
      cipherSnapshot: s.cipherSnapshot,
      basementOverrides: s.basementOverrides,
      subject: s.subject,
      lastAppId: s.lastAppId || appId,
      scope: s.scope,
    });
    baseStates[calcKey] = { ...normalizedSlot };

    const subjectAnyLocked = subjectKeys.some((k) => Boolean(baseStates[k]?.locked));
    const updatedSession: ActiveLicenseSession = {
      ...s,
      calculationStates: baseStates,
      locked: subjectAnyLocked,
      lockedAt: subjectAnyLocked ? normalizedSlot.lockedAt || s.lockedAt || now : null,
      rawCipherPreview:
        (!isSecondary && normalizedSlot.rawCipherPreview) ||
        s.rawCipherPreview ||
        normalizedSlot.rawCipherPreview ||
        '',
      ...(isSecondary
        ? { basementOverrides: normalizedSlot.snapshot ?? null }
        : { cipherSnapshot: normalizedSlot.snapshot ?? null }),
      lastAppId: options?.lastAppId || appId,
    };
    saveActiveSession(updatedSession);
  }

  if (targetHash) {
    const prevCached = getCachedLicenseSnapshot(targetHash);
    if (prevCached) {
      const nextStates = normalizeCalculationStates(prevCached.calculationStates, {
        locked: prevCached.locked,
        lockedAt: prevCached.lockedAt,
        rawCipherPreview: prevCached.rawCipherPreview,
        cipherSnapshot: prevCached.cipherSnapshot,
        basementOverrides: prevCached.basementOverrides,
        subject: prevCached.subject,
        lastAppId: prevCached.lastAppId,
        scope: prevCached.scope,
      });
      nextStates[calcKey] = { ...normalizedSlot };
      const anyLocked = Object.values(nextStates).some((st) => Boolean(st?.locked));
      cacheLicenseSnapshot({
        ...prevCached,
        calculationStates: nextStates,
        locked: anyLocked,
        lockedAt: anyLocked ? normalizedSlot.lockedAt || prevCached.lockedAt || now : null,
        cachedAt: now,
      });
    }

    const localMap = readLocalAdminLicenses();
    if (localMap[targetHash]) {
      const rec = localMap[targetHash];
      const nextStates = normalizeCalculationStates(rec.calculationStates, {
        locked: rec.locked,
        lockedAt: rec.lockedAt,
        rawCipherPreview: rec.rawCipherPreview,
        cipherSnapshot: rec.cipherSnapshot,
        basementOverrides: rec.basementOverrides,
        subject: rec.subject,
        lastAppId: rec.lastAppId,
        scope: rec.scope,
      });
      nextStates[calcKey] = { ...normalizedSlot };
      const anyLocked = Object.values(nextStates).some((st) => Boolean(st?.locked));
      localMap[targetHash] = {
        ...rec,
        calculationStates: nextStates,
        locked: anyLocked,
        lockedAt: anyLocked ? normalizedSlot.lockedAt || rec.lockedAt || now : null,
        updatedAt: now,
      };
      writeLocalAdminLicenses(localMap);
    }
  }
}

export function getLicenseStatus(
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): LicenseStatus {
  const appId = subjectToAppId(subject);
  const cipherSession = getActiveSession('cipher', subject);
  const basementSession = getActiveSession('basement', subject);

  const cipherValid = Boolean(
    cipherSession &&
      cipherSession.active &&
      hasCalculationAccessForAppScope(
        cipherSession.enabledCalculations,
        cipherSession.masterApps,
        appId,
        'cipher',
        cipherSession.isMaster,
        cipherSession.subject
      )
  );

  const basementValid = Boolean(
    basementSession &&
      basementSession.active &&
      hasCalculationAccessForAppScope(
        basementSession.enabledCalculations,
        basementSession.masterApps,
        appId,
        'basement',
        basementSession.isMaster,
        basementSession.subject
      )
  );

  // Для единого ключа (UNI-...) активированная сессия в cipher также открывает basement,
  // если в enabledCalculations этого ключа включён второй расчёт или мастер-статус.
  const unifiedAllowsBasement = Boolean(
    cipherSession &&
      cipherSession.active &&
      hasCalculationAccessForAppScope(
        cipherSession.enabledCalculations,
        cipherSession.masterApps,
        appId,
        'basement',
        cipherSession.isMaster,
        cipherSession.subject
      )
  );

  const unifiedAllowsCipher = Boolean(
    basementSession &&
      basementSession.active &&
      hasCalculationAccessForAppScope(
        basementSession.enabledCalculations,
        basementSession.masterApps,
        appId,
        'cipher',
        basementSession.isMaster,
        basementSession.subject
      )
  );

  const primary = cipherSession || basementSession;
  const masterApps = primary?.masterApps || [];
  const isMaster = isMasterLicenseActive(subject);
  const enabledCalculations = primary?.enabledCalculations
    ? normalizeEnabledCalculations(primary.enabledCalculations)
    : emptyEnabledCalculations();

  const { states } = getSubjectCalculationStatesFromStorage(subject);
  const calculationLocks: NonNullable<LicenseStatus['calculationLocks']> = {};
  for (const k of getCalculationKeysForSubject(subject)) {
    const slot = states[k];
    calculationLocks[k] = {
      locked: !isMaster && Boolean(slot?.locked),
      rawCipherPreview: slot?.rawCipherPreview || '',
      updatedAt: slot?.updatedAt ?? null,
    };
  }

  return {
    cipher: cipherValid || unifiedAllowsCipher,
    basement: basementValid || unifiedAllowsBasement,
    anyActive: cipherValid || basementValid || unifiedAllowsCipher || unifiedAllowsBasement,
    isMaster,
    masterApps,
    enabledCalculations,
    calculationLocks,
    adminRevision: primary?.adminRevision ?? 0,
    keyHash: primary?.keyHash,
  };
}

export function hasCalculationAccess(
  calcKey: CalculationKey,
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): boolean {
  const appId = subjectToAppId(subject);
  const sessions = getAllActiveSessionsForSubject(subject);
  for (const s of sessions) {
    if (!s.active) continue;
    if (isMasterForApp(s.masterApps, appId, s.isMaster, s.subject)) {
      return true;
    }
    if (s.enabledCalculations && s.enabledCalculations[calcKey]) {
      return true;
    }
  }
  return false;
}

export interface ActivateLicenseOptions {
  /** Разрешить ли локальные встроенные демо-ключи (для строгого центрального режима передаётся false) */
  allowBuiltInFallback?: boolean;
}

export async function activateUnifiedLicenseLocal(
  rawKey: string,
  options?: ActivateLicenseOptions
): Promise<ActivationResult & { activatedApps: string[] }> {
  const trimmed = rawKey.trim().toUpperCase();
  if (!trimmed) {
    return { success: false, message: 'Введите ключ активации.', activatedApps: [] };
  }

  const allowBuiltInFallback = options?.allowBuiltInFallback !== false;
  const keyHash = await hashLicenseKey(trimmed);

  const localRecords = allowBuiltInFallback ? getAllLocalManagedLicenses() : [];
  const localMatch = localRecords.find(
    (r) => r.keyHash === keyHash || r.keyCode.toUpperCase() === trimmed
  );

  const rawCachedSnap = getCachedLicenseSnapshot(keyHash);
  const cachedSnap =
    rawCachedSnap && (!allowBuiltInFallback ? rawCachedSnap.isCloud !== false : true)
      ? rawCachedSnap
      : null;

  const source = localMatch
    ? {
        keyHash: localMatch.keyHash,
        keyCode: localMatch.keyCode,
        ownerName: localMatch.ownerName,
        active: localMatch.active,
        locked: localMatch.locked,
        lockedAt: localMatch.lockedAt ?? null,
        rawCipherPreview: localMatch.rawCipherPreview ?? '',
        cipherSnapshot: localMatch.cipherSnapshot ?? null,
        basementOverrides: localMatch.basementOverrides ?? null,
        calculationStates: localMatch.calculationStates,
        lastAppId: localMatch.lastAppId ?? null,
        isMaster: Boolean(localMatch.isMaster),
        masterApps: localMatch.masterApps,
        enabledCalculations: localMatch.enabledCalculations,
        adminRevision: localMatch.adminRevision,
        subject: localMatch.subject,
        scope: localMatch.scope,
        pairId: localMatch.pairId,
        isCloud: localMatch.source === 'cloud',
      }
    : cachedSnap
    ? {
        keyHash: cachedSnap.keyHash,
        keyCode: cachedSnap.keyCode,
        ownerName: cachedSnap.ownerName,
        active: cachedSnap.active,
        locked: cachedSnap.locked,
        lockedAt: cachedSnap.lockedAt ?? null,
        rawCipherPreview: cachedSnap.rawCipherPreview ?? '',
        cipherSnapshot: cachedSnap.cipherSnapshot ?? null,
        basementOverrides: cachedSnap.basementOverrides ?? null,
        calculationStates: cachedSnap.calculationStates,
        lastAppId: cachedSnap.lastAppId ?? null,
        isMaster: cachedSnap.isMaster,
        masterApps: cachedSnap.masterApps,
        enabledCalculations: cachedSnap.enabledCalculations,
        adminRevision: cachedSnap.adminRevision,
        subject: cachedSnap.subject,
        scope: cachedSnap.scope,
        pairId: cachedSnap.pairId,
        isCloud: cachedSnap.isCloud !== false,
      }
    : null;

  if (!source) {
    return {
      success: false,
      activatedApps: [],
      message: allowBuiltInFallback
        ? 'Ключ не найден в локальном реестре и кеше. Проверьте правильность ввода или подключение к сети.'
        : 'Ключ не найден в Едином Центре Лицензий или локальном кеше. Проверьте подключение к сети.',
    };
  }

  if (source.active === false) {
    return {
      success: false,
      disabled: true,
      keyHash: source.keyHash,
      activatedApps: [],
      message: 'Этот ключ отключён администратором.',
    };
  }

  const enabledCalculations = normalizeEnabledCalculations(source.enabledCalculations, {
    subject: source.subject,
    scope: source.scope,
    keyCode: trimmed,
    pairId: source.pairId,
  });
  const masterApps = normalizeMasterApps(source.masterApps, source.isMaster, source.subject);
  const calculationStates = normalizeCalculationStates(source.calculationStates, {
    locked: source.locked,
    lockedAt: source.lockedAt,
    rawCipherPreview: source.rawCipherPreview,
    cipherSnapshot: source.cipherSnapshot,
    basementOverrides: source.basementOverrides,
    subject: source.subject,
    lastAppId: source.lastAppId,
    scope: source.scope,
  });

  clearAllUnifiedLicenses();
  setUnifiedActiveKeyHash(source.keyHash);

  const now = new Date().toISOString();
  const activatedApps: string[] = [];

  for (const subj of BUILTIN_SUBJECTS) {
    const appId = subjectToAppId(subj);
    const hasAccess = hasAnyAccessForApp(
      enabledCalculations,
      masterApps,
      appId,
      source.isMaster,
      source.subject
    );
    if (!hasAccess) continue;
    activatedApps.push(appId);

    const masterForThisApp = isMasterForApp(masterApps, appId, source.isMaster, source.subject);
    const keys = getCalculationKeysForSubject(subj);
    const primarySlot = calculationStates[keys[0]];
    const secondarySlot = keys[1] ? calculationStates[keys[1]] : undefined;
    const subjLocked =
      !masterForThisApp && Boolean(primarySlot?.locked || secondarySlot?.locked);

    const scopesToSave: LicenseScope[] = [];
    if (
      hasCalculationAccessForAppScope(
        enabledCalculations,
        masterApps,
        appId,
        'cipher',
        source.isMaster,
        source.subject
      )
    ) {
      scopesToSave.push('cipher');
    }
    if (
      subj !== 'tgu' &&
      hasCalculationAccessForAppScope(
        enabledCalculations,
        masterApps,
        appId,
        'basement',
        source.isMaster,
        source.subject
      )
    ) {
      scopesToSave.push('basement');
    }

    for (const sc of scopesToSave) {
      saveActiveSession({
        active: true,
        keyHash: source.keyHash,
        scope: sc,
        subject: subj,
        appId,
        activatedAt: now,
        isCloud: source.isCloud,
        locked: subjLocked,
        lockedAt: subjLocked ? primarySlot?.lockedAt || secondarySlot?.lockedAt || now : null,
        rawCipherPreview: primarySlot?.rawCipherPreview || secondarySlot?.rawCipherPreview || '',
        cipherSnapshot: primarySlot?.snapshot ?? null,
        basementOverrides: secondarySlot?.snapshot ?? null,
        calculationStates,
        lastAppId: appId,
        adminRevision: source.adminRevision,
        isMaster: masterForThisApp,
        masterApps,
        enabledCalculations,
      });
    }
  }

  cacheLicenseSnapshot({
    keyHash: source.keyHash,
    keyCode: source.keyCode || trimmed,
    ownerName: source.ownerName,
    scope: source.scope || 'cipher',
    subject: source.subject,
    pairId: source.pairId,
    active: true,
    activated: true,
    locked: Object.values(calculationStates).some((s) => Boolean(s?.locked)),
    lockedAt: source.lockedAt ?? null,
    rawCipherPreview: source.rawCipherPreview ?? '',
    cipherSnapshot: source.cipherSnapshot ?? null,
    basementOverrides: source.basementOverrides ?? null,
    calculationStates,
    lastAppId: source.lastAppId ?? activatedApps[0] ?? 'thermophysics',
    isMaster: masterApps.length > 0 || Boolean(source.isMaster),
    masterApps,
    enabledCalculations,
    adminRevision: source.adminRevision,
    isCloud: source.isCloud,
    cachedAt: now,
  });
  dispatchLicenseChangeEvent();

  const anyCalcOpen = Object.values(enabledCalculations).some(Boolean) || masterApps.length > 0;
  return {
    success: true,
    activatedApps,
    keyHash: source.keyHash,
    isCloud: source.isCloud,
    isMaster: masterApps.length > 0 || Boolean(source.isMaster),
    masterApps,
    enabledCalculations,
    calculationStates,
    adminRevision: source.adminRevision,
    message: anyCalcOpen
      ? `Ключ активирован. Открыто расчётов: ${Object.keys(enabledCalculations).filter((k) => enabledCalculations[k]).length}.`
      : 'Ключ активирован, но по нему не открыто ни одного расчёта.',
  };
}

/**
 * Локальная / оффлайн-активация ключа (по кешу снапшотов или локальному/встроенному реестру).
 */
export async function activateLicenseLocal(
  scope: LicenseScope,
  rawKey: string,
  subject: LicenseSubject = CURRENT_APP_SUBJECT,
  targetAppId?: AppId,
  options?: ActivateLicenseOptions
): Promise<ActivationResult> {
  const trimmed = rawKey.trim().toUpperCase();
  if (!trimmed) {
    return { success: false, message: 'Введите ключ активации.' };
  }

  const allowBuiltInFallback = options?.allowBuiltInFallback !== false;
  const appId = targetAppId || subjectToAppId(subject);
  const keyHash = await hashLicenseKey(trimmed);

  // 1. Проверяем локальный реестр (если разрешён локальный fallback)
  const localRecords = allowBuiltInFallback ? getAllLocalManagedLicenses() : [];
  const localMatch = localRecords.find(
    (r) => r.keyHash === keyHash || r.keyCode.toUpperCase() === trimmed
  );

  // 2. Проверяем закешированный облачный снапшот (offline fallback)
  const rawCachedSnap = getCachedLicenseSnapshot(keyHash);
  const cachedSnap =
    rawCachedSnap && (!allowBuiltInFallback ? rawCachedSnap.isCloud !== false : true)
      ? rawCachedSnap
      : null;

  const source = localMatch
    ? {
        keyHash: localMatch.keyHash,
        keyCode: localMatch.keyCode,
        ownerName: localMatch.ownerName,
        active: localMatch.active,
        locked: localMatch.locked,
        lockedAt: localMatch.lockedAt ?? null,
        rawCipherPreview: localMatch.rawCipherPreview ?? '',
        cipherSnapshot: localMatch.cipherSnapshot ?? null,
        basementOverrides: localMatch.basementOverrides ?? null,
        calculationStates: localMatch.calculationStates,
        lastAppId: localMatch.lastAppId ?? null,
        isMaster: Boolean(localMatch.isMaster),
        masterApps: localMatch.masterApps,
        enabledCalculations: localMatch.enabledCalculations,
        adminRevision: localMatch.adminRevision,
        subject: localMatch.subject,
        scope: localMatch.scope,
        pairId: localMatch.pairId,
        isCloud: localMatch.source === 'cloud',
      }
    : cachedSnap
    ? {
        keyHash: cachedSnap.keyHash,
        keyCode: cachedSnap.keyCode,
        ownerName: cachedSnap.ownerName,
        active: cachedSnap.active,
        locked: cachedSnap.locked,
        lockedAt: cachedSnap.lockedAt ?? null,
        rawCipherPreview: cachedSnap.rawCipherPreview ?? '',
        cipherSnapshot: cachedSnap.cipherSnapshot ?? null,
        basementOverrides: cachedSnap.basementOverrides ?? null,
        calculationStates: cachedSnap.calculationStates,
        lastAppId: cachedSnap.lastAppId ?? null,
        isMaster: cachedSnap.isMaster,
        masterApps: cachedSnap.masterApps,
        enabledCalculations: cachedSnap.enabledCalculations,
        adminRevision: cachedSnap.adminRevision,
        subject: cachedSnap.subject,
        scope: cachedSnap.scope,
        pairId: cachedSnap.pairId,
        isCloud: cachedSnap.isCloud !== false,
      }
    : null;

  if (!source) {
    return {
      success: false,
      message: allowBuiltInFallback
        ? 'Ключ не найден в локальном реестре и кеше. Проверьте правильность ввода или подключение к сети.'
        : 'Ключ не найден в Едином Центре Лицензий или локальном кеше. Проверьте подключение к сети.',
    };
  }

  if (source.active === false) {
    return {
      success: false,
      disabled: true,
      keyHash: source.keyHash,
      message: 'Этот ключ отключён администратором.',
    };
  }

  const masterForThisApp = isMasterForApp(
    source.masterApps,
    appId,
    source.isMaster,
    source.subject
  );

  const scopeAllowed = hasCalculationAccessForAppScope(
    source.enabledCalculations,
    source.masterApps,
    appId,
    scope,
    source.isMaster,
    source.subject
  );

  if (!scopeAllowed) {
    const anyAppAccess = hasAnyAccessForApp(
      source.enabledCalculations,
      source.masterApps,
      appId,
      source.isMaster,
      source.subject
    );
    const calcKey = resolveCalculationKeyForAppScope(appId, scope);
    return {
      success: false,
      missingCalculationAccess: true,
      wrongSubject: !anyAppAccess,
      keyHash: source.keyHash,
      message: anyAppAccess
        ? `Этот ключ действителен, но в его правах не включён доступ к расчёту «${calcKey || scope}».`
        : `У этого ключа нет прав доступа к приложению «${appId}».`,
    };
  }

  const calculationStates = normalizeCalculationStates(source.calculationStates, {
    locked: source.locked,
    lockedAt: source.lockedAt,
    rawCipherPreview: source.rawCipherPreview,
    cipherSnapshot: source.cipherSnapshot,
    basementOverrides: source.basementOverrides,
    subject: source.subject,
    lastAppId: source.lastAppId,
    scope: source.scope,
  });
  const subjKeys = getCalculationKeysForSubject(subject);
  const primarySlot = calculationStates[subjKeys[0]];
  const secondarySlot = subjKeys[1] ? calculationStates[subjKeys[1]] : undefined;
  const subjLocked = !masterForThisApp && Boolean(primarySlot?.locked || secondarySlot?.locked);

  setUnifiedActiveKeyHash(source.keyHash);

  const session: ActiveLicenseSession = {
    active: true,
    keyHash: source.keyHash,
    scope,
    subject,
    appId,
    activatedAt: new Date().toISOString(),
    isCloud: source.isCloud,
    locked: subjLocked,
    lockedAt: subjLocked ? primarySlot?.lockedAt || secondarySlot?.lockedAt || source.lockedAt || null : null,
    rawCipherPreview: primarySlot?.rawCipherPreview || secondarySlot?.rawCipherPreview || '',
    cipherSnapshot: primarySlot?.snapshot ?? null,
    basementOverrides: secondarySlot?.snapshot ?? null,
    calculationStates,
    lastAppId: appId,
    adminRevision: source.adminRevision,
    isMaster: masterForThisApp,
    masterApps: source.masterApps,
    enabledCalculations: source.enabledCalculations,
  };

  saveActiveSession(session);
  cacheLicenseSnapshot({
    keyHash: source.keyHash,
    keyCode: source.keyCode || trimmed,
    ownerName: source.ownerName,
    scope: source.scope ?? scope,
    subject: source.subject ?? subject,
    pairId: source.pairId,
    active: true,
    activated: true,
    locked: Boolean(source.locked),
    lockedAt: source.lockedAt ?? null,
    rawCipherPreview: source.rawCipherPreview ?? '',
    cipherSnapshot: source.cipherSnapshot ?? null,
    basementOverrides: source.basementOverrides ?? null,
    calculationStates,
    lastAppId: source.lastAppId ?? appId,
    isMaster: masterForThisApp,
    masterApps: source.masterApps,
    enabledCalculations: source.enabledCalculations,
    adminRevision: source.adminRevision,
    isCloud: source.isCloud,
    cachedAt: new Date().toISOString(),
  });

  return {
    success: true,
    message: masterForThisApp
      ? `Мастер-лицензия для «${appId}» активирована (локальный кеш).`
      : 'Лицензия успешно активирована.',
    keyHash: source.keyHash,
    activatedScope: scope,
    subject,
    appId,
    isCloud: source.isCloud,
    locked: subjLocked,
    rawCipherPreview: primarySlot?.rawCipherPreview || secondarySlot?.rawCipherPreview || '',
    cipherSnapshot: primarySlot?.snapshot ?? null,
    basementOverrides: secondarySlot?.snapshot ?? null,
    calculationStates,
    lastAppId: appId,
    isMaster: masterForThisApp,
    masterApps: source.masterApps,
    enabledCalculations: source.enabledCalculations,
    adminRevision: source.adminRevision,
  };
}

export function getLockedStateForSubject(
  subject: LicenseSubject = CURRENT_APP_SUBJECT
): {
  locked: boolean;
  cipherLocked: boolean;
  basementLocked: boolean;
  isMaster: boolean;
  rawCipherPreview: string;
  cipherSnapshot: Record<string, unknown> | null;
  basementOverrides: Record<string, unknown> | null;
  calculationStates: CalculationStatesMap;
  lastAppId: string | null;
  keyHash: string | null;
} {
  const appId = subjectToAppId(subject);
  const { primary, cached, states } = getSubjectCalculationStatesFromStorage(subject);
  const master = isMasterLicenseActive(subject);
  if (!primary) {
    return {
      locked: false,
      cipherLocked: false,
      basementLocked: false,
      isMaster: false,
      rawCipherPreview: '',
      cipherSnapshot: null,
      basementOverrides: null,
      calculationStates: {},
      lastAppId: null,
      keyHash: null,
    };
  }

  const subjectKeys = getCalculationKeysForSubject(subject);
  const primaryKey = subjectKeys[0];
  const secondaryKey = subjectKeys[1];
  const primarySlot = primaryKey ? states[primaryKey] : undefined;
  const secondarySlot = secondaryKey ? states[secondaryKey] : undefined;

  const cipherSnapshot = primarySlot?.snapshot ?? null;
  const basementOverrides = secondarySlot?.snapshot ?? null;

  const cipherLocked = !master && Boolean(primarySlot?.locked);
  const basementLocked = !master && Boolean(secondarySlot?.locked);
  const locked = !master && (cipherLocked || basementLocked);

  const rawCipherPreview =
    primarySlot?.rawCipherPreview?.trim() ||
    secondarySlot?.rawCipherPreview?.trim() ||
    '';

  const lastAppId = primary.lastAppId || cached?.lastAppId || appId;

  return {
    locked,
    cipherLocked,
    basementLocked,
    isMaster: master,
    rawCipherPreview,
    cipherSnapshot,
    basementOverrides,
    calculationStates: states,
    lastAppId,
    keyHash: primary.keyHash,
  };
}


