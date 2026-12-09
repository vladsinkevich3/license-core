/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Ядро клиентского и локального лицензирования:
 * - Генерация единых ключей (UNI-XXXX-XXXX-XXXX) и хеширование SHA-256
 * - Локальный реестр лицензий с поддержкой offline-режима
 * - Контроль мастер-лицензий (до 3 на каждое приложение)
 * - Синхронизация сессий и событий
 */

import {
  AppId,
  BuiltInLicenseSubject,
  CreateUnifiedLicenseParams,
  EnabledCalculationsMap,
  LicenseScope,
  LicenseSubject,
  ManagedLicenseRecord,
} from '../types/licensing';
import {
  ALL_CALCULATION_KEYS,
  APP_LIST,
  MAX_MASTER_KEYS_PER_APP,
  formatCalculationsSummary,
  getAllAppIds,
  getAllRegisteredApps,
  getAppsCoveredByLicense,
  hasAnyAccessForApp,
  inferEnabledCalculationsFromLegacy,
  isMasterForApp,
  normalizeEnabledCalculations,
  normalizeMasterApps,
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
            ).slice(0, MAX_MASTER_KEYS_PER_APP);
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
    normalized[appId] = Array.from(new Set(hashes)).slice(0, MAX_MASTER_KEYS_PER_APP);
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
      if (!masterMap[appId].includes(keyHash) && masterMap[appId].length < MAX_MASTER_KEYS_PER_APP) {
        masterMap[appId].push(keyHash);
      }
    }
    writeLocalMasterKeyMapByApp(masterMap);
  }

  return rec;
}

/**
 * Назначение мастер-ключей для конкретного приложения в локальном реестре (до 3)
 */
export function setLocalMasterKeysForApp(appId: string, targetKeyHashes: string[]): string[] {
  const map = readLocalAdminLicenses();
  const all = getAllLocalManagedLicenses();
  const allHashSet = new Set(all.map((r) => r.keyHash));
  const nextHashes = Array.from(
    new Set(targetKeyHashes.filter((h) => allHashSet.has(h)))
  ).slice(0, MAX_MASTER_KEYS_PER_APP);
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
    if (currentForApp.length >= MAX_MASTER_KEYS_PER_APP) {
      return {
        ok: false,
        message: `Для приложения «${appId}» уже выбрано максимум ${MAX_MASTER_KEYS_PER_APP} мастер-лицензии. Сначала снимите одну из них.`,
      };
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
    ...(params.enabledCalculations
      ? {
          enabledCalculations: normalizeEnabledCalculations(params.enabledCalculations),
          adminRevision: (existing.adminRevision ?? 0) + 1,
        }
      : {}),
    updatedAt: new Date().toISOString(),
  };
  writeLocalAdminLicenses(map);
}
