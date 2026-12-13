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
  BuiltInLicenseSubject,
  CalculationKey,
  CreateUnifiedLicenseParams,
  EnabledCalculationsMap,
  LicenseScope,
  LicenseStatus,
  LicenseSubject,
  ManagedLicenseRecord,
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
  hasAnyAccessForApp,
  hasCalculationAccessForAppScope,
  inferEnabledCalculationsFromLegacy,
  isMasterForApp,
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

    merged.set(rec.keyHash, {
      ...rec,
      telegram: rec.telegram ?? '',
      phone: rec.phone ?? '',
      archived: Boolean(rec.archived),
      masterApps,
      isMaster: masterApps.length > 0,
      enabledCalculations,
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
 * Локальное обновление параметров расчёта, превью шифра и статуса фиксации
 */
export function updateLocalLicenseCalculationParams(
  keyHash: string,
  params: {
    rawCipherPreview?: string;
    cipherSnapshot?: Record<string, unknown> | null;
    basementOverrides?: Record<string, unknown> | null;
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
    locked: Boolean(params.locked),
    lockedAt: params.locked ? existing.lockedAt || now : null,
    rawCipherPreview: safePreview,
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

export interface CachedLicenseSnapshot {
  keyHash: string;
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
  rawCipherPreview?: string;
  lastAppId?: string | null;
  isCloud?: boolean;
  cachedAt: string;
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

  return {
    cipher: cipherValid || unifiedAllowsCipher,
    basement: basementValid || unifiedAllowsBasement,
    anyActive: cipherValid || basementValid || unifiedAllowsCipher || unifiedAllowsBasement,
    isMaster,
    masterApps,
    enabledCalculations,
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
        active: localMatch.active,
        locked: localMatch.locked,
        lockedAt: localMatch.lockedAt ?? null,
        rawCipherPreview: localMatch.rawCipherPreview ?? '',
        cipherSnapshot: localMatch.cipherSnapshot ?? null,
        basementOverrides: localMatch.basementOverrides ?? null,
        lastAppId: localMatch.lastAppId ?? null,
        isMaster: Boolean(localMatch.isMaster),
        masterApps: localMatch.masterApps,
        enabledCalculations: localMatch.enabledCalculations,
        adminRevision: localMatch.adminRevision,
        subject: localMatch.subject,
        pairId: localMatch.pairId,
        isCloud: localMatch.source === 'cloud',
      }
    : cachedSnap
    ? {
        keyHash: cachedSnap.keyHash,
        active: cachedSnap.active,
        locked: cachedSnap.locked,
        lockedAt: cachedSnap.lockedAt ?? null,
        rawCipherPreview: cachedSnap.rawCipherPreview ?? '',
        cipherSnapshot: cachedSnap.cipherSnapshot ?? null,
        basementOverrides: cachedSnap.basementOverrides ?? null,
        lastAppId: cachedSnap.lastAppId ?? null,
        isMaster: cachedSnap.isMaster,
        masterApps: cachedSnap.masterApps,
        enabledCalculations: cachedSnap.enabledCalculations,
        adminRevision: cachedSnap.adminRevision,
        subject: cachedSnap.subject,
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

  const session: ActiveLicenseSession = {
    active: true,
    keyHash: source.keyHash,
    scope,
    subject,
    appId,
    activatedAt: new Date().toISOString(),
    isCloud: source.isCloud,
    locked: Boolean(source.locked),
    lockedAt: source.lockedAt ?? null,
    rawCipherPreview: source.rawCipherPreview ?? '',
    cipherSnapshot: source.cipherSnapshot ?? null,
    basementOverrides: source.basementOverrides ?? null,
    lastAppId: source.lastAppId ?? appId,
    adminRevision: source.adminRevision,
    isMaster: masterForThisApp,
    masterApps: source.masterApps,
    enabledCalculations: source.enabledCalculations,
  };

  saveActiveSession(session);
  cacheLicenseSnapshot({
    keyHash: source.keyHash,
    scope,
    subject,
    pairId: source.pairId,
    active: true,
    activated: true,
    locked: Boolean(source.locked),
    lockedAt: source.lockedAt ?? null,
    rawCipherPreview: source.rawCipherPreview ?? '',
    cipherSnapshot: source.cipherSnapshot ?? null,
    basementOverrides: source.basementOverrides ?? null,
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
    locked: Boolean(source.locked),
    rawCipherPreview: source.rawCipherPreview ?? '',
    cipherSnapshot: source.cipherSnapshot ?? null,
    basementOverrides: source.basementOverrides ?? null,
    lastAppId: source.lastAppId ?? appId,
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
  lastAppId: string | null;
  keyHash: string | null;
} {
  const appId = subjectToAppId(subject);
  const sessions = getAllActiveSessionsForSubject(subject);
  const activeSessions = sessions.filter((s) => s.active);
  const master = isMasterLicenseActive(subject);
  const primary = activeSessions[0] || null;
  if (!primary) {
    return {
      locked: false,
      cipherLocked: false,
      basementLocked: false,
      isMaster: false,
      rawCipherPreview: '',
      cipherSnapshot: null,
      basementOverrides: null,
      lastAppId: null,
      keyHash: null,
    };
  }
  const cached = getCachedLicenseSnapshot(primary.keyHash);
  const locked = master
    ? false
    : Boolean(activeSessions.some((s) => s.locked) || cached?.locked);
  const cipherSnapshot =
    activeSessions
      .map((s) => s.cipherSnapshot)
      .find((v) => Boolean(v && typeof v === 'object' && Object.keys(v).length > 0)) ??
    activeSessions.map((s) => s.cipherSnapshot).find((v) => v !== undefined && v !== null) ??
    cached?.cipherSnapshot ??
    null;
  const basementOverrides =
    activeSessions
      .map((s) => s.basementOverrides)
      .find((v) => Boolean(v && typeof v === 'object' && Object.keys(v).length > 0)) ??
    activeSessions.map((s) => s.basementOverrides).find((v) => v !== undefined && v !== null) ??
    cached?.basementOverrides ??
    null;
  const rawCipherPreview =
    activeSessions.map((s) => s.rawCipherPreview).find((v) => Boolean(v && v.trim())) ||
    cached?.rawCipherPreview ||
    '';
  const lastAppId = activeSessions.map((s) => s.lastAppId).find(Boolean) || cached?.lastAppId || appId;

  const hasCipherData = Boolean(
    cipherSnapshot && typeof cipherSnapshot === 'object' && Object.keys(cipherSnapshot).length > 0
  );
  const hasBasementData = Boolean(
    basementOverrides && typeof basementOverrides === 'object' && Object.keys(basementOverrides).length > 0
  );

  const hasExplicitCipherSession = activeSessions.some((s) => s.scope === 'cipher');
  const hasExplicitBasementSession = activeSessions.some((s) => s.scope === 'basement');

  const cipherLocked =
    !master &&
    locked &&
    (hasCipherData || (!hasBasementData && (appId === 'tgu' || hasExplicitCipherSession)));
  const basementLocked =
    !master &&
    locked &&
    (hasBasementData || (!hasCipherData && hasExplicitBasementSession));

  return {
    locked,
    cipherLocked,
    basementLocked,
    isMaster: master,
    rawCipherPreview,
    cipherSnapshot,
    basementOverrides,
    lastAppId,
    keyHash: primary.keyHash,
  };
}

