/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Облачный реестр лицензий на базе Firebase Firestore:
 * - Единые ключи с гранулярными правами на 5 расчётов (enabledCalculations)
 * - До 3 независимых мастер-лицензий на каждое приложение (masterApps)
 * - Изолированное хранение контактов (telegram, phone) в /admin_licenses
 * - Курсорная пагинация по documentId() без ограничения в 200 записей
 */

import {
  collection,
  doc,
  documentId,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  increment,
  writeBatch,
  updateDoc,
  deleteDoc,
  Timestamp,
} from 'firebase/firestore';
import {
  db,
  auth,
  isSignedInAdmin,
  OperationType,
  handleFirestoreError,
  isPermissionOrOfflineError,
} from '../firebase';
import {
  AppId,
  CreateUnifiedLicenseParams,
  EnabledCalculationsMap,
  LicenseScope,
  LicenseSubject,
  ManagedLicenseRecord,
  StandardCalculationKey,
} from '../types/licensing';
import {
  ALL_CALCULATION_KEYS,
  APP_LIST,
  MAX_MASTER_KEYS_PER_APP,
  formatCalculationsSummary,
  getAllAppIds,
  getAllRegisteredApps,
  inferEnabledCalculationsFromLegacy,
  isMasterForApp,
  normalizeEnabledCalculations,
  normalizeMasterApps,
  subjectToAppId,
} from './appRegistry';
import { validateLicenseContacts } from './contacts';
import {
  BUILT_IN_KEYS,
  dispatchLicenseChangeEvent,
  generateUnifiedLicenseKey,
  generateUnifiedPairId,
  getAllLocalManagedLicenses,
  hashLicenseKey,
} from './licenseCore';

export const LICENSES_COL = 'licenses';
export const ADMIN_LICENSES_COL = 'admin_licenses';
export const FIRESTORE_PAGE_SIZE = 200;

interface CloudLicenseStateDoc {
  keyHash: string;
  scope: LicenseScope;
  subject?: LicenseSubject;
  pairId: string;
  active: boolean;
  activated: boolean;
  activatedAt?: Timestamp | null;
  locked: boolean;
  lockedAt?: Timestamp | null;
  rawCipherPreview?: string;
  cipherSnapshot?: Record<string, unknown> | null;
  basementOverrides?: Record<string, unknown> | null;
  isMaster?: boolean;
  masterApps?: string[];
  enabledCalculations?: Partial<EnabledCalculationsMap>;
  adminRevision: number;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

interface CloudAdminLicenseMetaDoc {
  keyHash: string;
  keyCode: string;
  ownerName: string;
  telegram?: string;
  phone?: string;
  scope: LicenseScope;
  subject?: LicenseSubject;
  pairId: string;
  active: boolean;
  notes?: string;
  isBuiltIn?: boolean;
  archived?: boolean;
  isMaster?: boolean;
  masterApps?: string[];
  enabledCalculations?: Partial<EnabledCalculationsMap>;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

function tsToIso(val?: Timestamp | null): string | null {
  if (!val) return null;
  if (typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  return null;
}

function requireCloudAdminUid(): string {
  if (!db || !auth) {
    throw new Error('Firebase не инициализирован.');
  }
  const user = auth.currentUser;
  if (!isSignedInAdmin(user) || !user) {
    throw new Error('Для облачного управления лицензиями выполните вход администратора через Google.');
  }
  return user.uid;
}

function mergeAdminAndStateDocs(
  metaMap: Map<string, CloudAdminLicenseMetaDoc>,
  stateMap: Map<string, CloudLicenseStateDoc>
): ManagedLicenseRecord[] {
  const allHashes = new Set<string>([...metaMap.keys(), ...stateMap.keys()]);
  const list: ManagedLicenseRecord[] = [];

  for (const keyHash of allHashes) {
    const meta = metaMap.get(keyHash);
    const state = stateMap.get(keyHash);
    const builtIn = BUILT_IN_KEYS.find((b) => b.hash === keyHash);
    const scope: LicenseScope = meta?.scope ?? state?.scope ?? builtIn?.scope ?? 'cipher';
    const keyCode = meta?.keyCode ?? builtIn?.code ?? `${keyHash.slice(0, 12).toUpperCase()}...`;
    const pairId = meta?.pairId ?? state?.pairId ?? builtIn?.pairId ?? keyHash.slice(0, 12);
    const subject: LicenseSubject = meta?.subject ?? state?.subject ?? builtIn?.subject ?? 'teplofiz';

    const rawCalcs = state?.enabledCalculations ?? meta?.enabledCalculations;
    const enabledCalculations = normalizeEnabledCalculations(rawCalcs, {
      subject,
      scope,
      keyCode,
      pairId,
    });

    const rawMasterApps =
      state?.masterApps && Array.isArray(state.masterApps)
        ? state.masterApps
        : meta?.masterApps;
    const masterApps = normalizeMasterApps(
      rawMasterApps,
      Boolean(state?.isMaster ?? meta?.isMaster),
      subject
    );

    list.push({
      keyHash,
      keyCode,
      ownerName: meta?.ownerName ?? builtIn?.ownerName ?? 'Неизвестный пользователь',
      telegram: meta?.telegram ?? '',
      phone: meta?.phone ?? '',
      scope,
      subject,
      pairId,
      active: state ? state.active : meta?.active ?? true,
      activated: state?.activated ?? false,
      activatedAt: tsToIso(state?.activatedAt),
      locked: state?.locked ?? false,
      lockedAt: tsToIso(state?.lockedAt),
      rawCipherPreview: state?.rawCipherPreview ?? '',
      cipherSnapshot: state?.cipherSnapshot ?? null,
      basementOverrides: state?.basementOverrides ?? null,
      notes: meta?.notes ?? '',
      isBuiltIn: meta?.isBuiltIn ?? Boolean(builtIn),
      archived: Boolean(meta?.archived),
      isMaster: masterApps.length > 0,
      masterApps,
      enabledCalculations,
      adminRevision: state?.adminRevision ?? 0,
      createdAt: tsToIso(meta?.createdAt ?? state?.createdAt),
      updatedAt: tsToIso(state?.updatedAt ?? meta?.updatedAt),
      source: 'cloud',
    });
  }

  return list.sort((a, b) => {
    const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
    const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
    return tb - ta;
  });
}

/**
 * Курсорная real-time подписка на коллекцию (orderBy(documentId()) + limit(200) + startAfter),
 * гарантирующая полную загрузку и live-обновления даже при > 200 / > 1000 лицензиях.
 */
function subscribePaginatedCollection<T>(
  colName: string,
  onAllDocs: (docsMap: Map<string, T>) => void,
  onError: (err: Error) => void
): () => void {
  if (!db) return () => {};
  const database = db;
  let disposed = false;

  interface PageBucket {
    cursorKey?: string;
    docs: Map<string, T>;
    unsub?: () => void;
  }

  const pages: PageBucket[] = [];
  let loadedPage0 = false;

  const emitMerged = () => {
    if (disposed || !loadedPage0) return;
    const merged = new Map<string, T>();
    for (const p of pages) {
      for (const [k, v] of p.docs.entries()) {
        merged.set(k, v);
      }
    }
    onAllDocs(merged);
  };

  const tearDownFrom = (startIndex: number) => {
    while (pages.length > startIndex) {
      const popped = pages.pop();
      popped?.unsub?.();
    }
  };

  const attachPage = (pageIndex: number, afterId?: string) => {
    if (disposed) return;
    if (pages[pageIndex]) {
      if (pages[pageIndex].cursorKey === afterId) return;
      tearDownFrom(pageIndex);
    }

    const bucket: PageBucket = {
      cursorKey: afterId,
      docs: new Map<string, T>(),
    };
    pages[pageIndex] = bucket;

    const q = afterId
      ? query(
          collection(database, colName),
          orderBy(documentId()),
          startAfter(afterId),
          limit(FIRESTORE_PAGE_SIZE)
        )
      : query(
          collection(database, colName),
          orderBy(documentId()),
          limit(FIRESTORE_PAGE_SIZE)
        );

    bucket.unsub = onSnapshot(
      q,
      (snap) => {
        if (disposed) return;
        bucket.docs.clear();
        snap.docs.forEach((d) => bucket.docs.set(d.id, d.data() as T));
        if (pageIndex === 0) loadedPage0 = true;

        if (snap.docs.length === FIRESTORE_PAGE_SIZE && pageIndex < 25) {
          const lastId = snap.docs[snap.docs.length - 1].id;
          attachPage(pageIndex + 1, lastId);
        } else {
          tearDownFrom(pageIndex + 1);
        }

        emitMerged();
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, colName);
        } catch (wrapped) {
          onError(wrapped as Error);
        }
      }
    );
  };

  attachPage(0, undefined);

  return () => {
    disposed = true;
    tearDownFrom(0);
  };
}

/**
 * Подписка на облачный реестр лицензий
 */
export function subscribeAdminCloudLicenses(
  onData: (records: ManagedLicenseRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  if (!db || !auth || !isSignedInAdmin(auth.currentUser)) {
    // В локальном режиме отдаём локальные лицензии
    onData(getAllLocalManagedLicenses());
    return () => {};
  }

  let metaMap = new Map<string, CloudAdminLicenseMetaDoc>();
  let stateMap = new Map<string, CloudLicenseStateDoc>();
  let metaLoaded = false;
  let stateLoaded = false;

  const emit = () => {
    if (metaLoaded || stateLoaded) {
      onData(mergeAdminAndStateDocs(metaMap, stateMap));
    }
  };

  const unsubMeta = subscribePaginatedCollection<CloudAdminLicenseMetaDoc>(
    ADMIN_LICENSES_COL,
    (nextMap) => {
      metaMap = nextMap;
      metaLoaded = true;
      emit();
    },
    onError
  );

  const unsubState = subscribePaginatedCollection<CloudLicenseStateDoc>(
    LICENSES_COL,
    (nextMap) => {
      stateMap = nextMap;
      stateLoaded = true;
      emit();
    },
    onError
  );

  return () => {
    unsubMeta();
    unsubState();
  };
}

/**
 * Создание ОДНОГО единого облачного ключа (UNI-...) с правами на расчёты
 */
export async function createUnifiedLicenseCloud(
  params: CreateUnifiedLicenseParams
): Promise<{
  keyCode: string;
  keyHash: string;
  pairId: string;
  enabledCalculations: EnabledCalculationsMap;
  masterApps: string[];
}> {
  const uid = requireCloudAdminUid();
  if (!db) throw new Error('Firestore не инициализирован.');

  const cleanName = params.ownerName.trim().slice(0, 120);
  if (!cleanName) throw new Error('Укажите имя или название организации.');
  const cleanNotes = (params.notes || '').trim().slice(0, 300);

  const contactsCheck = validateLicenseContacts({
    telegram: params.telegram,
    phone: params.phone,
  });
  if (!contactsCheck.ok) {
    throw new Error(contactsCheck.error || 'Проверьте формат контактов.');
  }

  const enabledCalculations = normalizeEnabledCalculations(params.enabledCalculations);
  const masterApps = normalizeMasterApps(params.masterApps);
  const pairId = generateUnifiedPairId();

  // Генерация и точечная проверка уникальности keyHash
  let keyCode = generateUnifiedLicenseKey();
  let keyHash = await hashLicenseKey(keyCode);
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await getDoc(doc(db, LICENSES_COL, keyHash));
    if (!existing.exists()) break;
    keyCode = generateUnifiedLicenseKey();
    keyHash = await hashLicenseKey(keyCode);
  }

  const now = serverTimestamp();

  const metaPayload: Record<string, unknown> = {
    keyHash,
    keyCode,
    ownerName: cleanName,
    scope: 'cipher',
    subject: 'teplofiz',
    pairId,
    active: true,
    isBuiltIn: false,
    isMaster: masterApps.length > 0,
    masterApps,
    enabledCalculations,
    createdBy: uid,
    createdAt: now,
    updatedAt: now,
  };
  if (contactsCheck.telegram) metaPayload.telegram = contactsCheck.telegram;
  if (contactsCheck.phone) metaPayload.phone = contactsCheck.phone;
  if (cleanNotes) metaPayload.notes = cleanNotes;

  const statePayload: Record<string, unknown> = {
    keyHash,
    scope: 'cipher',
    subject: 'teplofiz',
    pairId,
    active: true,
    activated: false,
    locked: false,
    rawCipherPreview: '',
    isMaster: masterApps.length > 0,
    masterApps,
    enabledCalculations,
    adminRevision: 0,
    createdBy: uid,
    createdAt: now,
    updatedAt: now,
  };

  const batch = writeBatch(db);
  batch.set(doc(db, ADMIN_LICENSES_COL, keyHash), metaPayload);
  batch.set(doc(db, LICENSES_COL, keyHash), statePayload);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${ADMIN_LICENSES_COL}/${keyHash}`);
  }

  dispatchLicenseChangeEvent();

  return {
    keyCode,
    keyHash,
    pairId,
    enabledCalculations,
    masterApps,
  };
}

/**
 * Разовый импорт встроенных ключей в Firestore
 */
export async function seedBuiltInLicensesCloud(): Promise<number> {
  const uid = requireCloudAdminUid();
  if (!db) throw new Error('Firestore не инициализирован.');
  const database = db;

  const existingChecks = await Promise.all(
    BUILT_IN_KEYS.map(async (b) => ({
      def: b,
      exists: (await getDoc(doc(database, LICENSES_COL, b.hash))).exists(),
    }))
  );

  const batch = writeBatch(database);
  const now = serverTimestamp();
  let added = 0;

  for (const { def: b, exists } of existingChecks) {
    if (exists) continue;
    added++;
    const enabledCalculations = inferEnabledCalculationsFromLegacy({
      subject: b.subject,
      scope: b.scope,
      keyCode: b.code,
      pairId: b.pairId,
    });
    batch.set(doc(database, ADMIN_LICENSES_COL, b.hash), {
      keyHash: b.hash,
      keyCode: b.code,
      ownerName: b.ownerName,
      scope: b.scope,
      subject: b.subject,
      pairId: b.pairId,
      active: true,
      isBuiltIn: true,
      isMaster: false,
      masterApps: [],
      enabledCalculations,
      createdBy: uid,
      createdAt: now,
      updatedAt: now,
    });
    batch.set(doc(database, LICENSES_COL, b.hash), {
      keyHash: b.hash,
      scope: b.scope,
      subject: b.subject,
      pairId: b.pairId,
      active: true,
      activated: false,
      locked: false,
      rawCipherPreview: '',
      isMaster: false,
      masterApps: [],
      enabledCalculations,
      adminRevision: 0,
      createdBy: uid,
      createdAt: now,
      updatedAt: now,
    });
  }

  if (added > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, ADMIN_LICENSES_COL);
    }
  }
  return added;
}

/**
 * Переключение активности (активация / деактивация) с увеличением adminRevision
 */
export async function setLicensesActiveCloud(
  keyHashes: string[],
  active: boolean
): Promise<void> {
  requireCloudAdminUid();
  if (!db || keyHashes.length === 0) return;

  const batch = writeBatch(db);
  const now = serverTimestamp();
  for (const keyHash of keyHashes) {
    batch.update(doc(db, ADMIN_LICENSES_COL, keyHash), {
      active,
      updatedAt: now,
    });
    batch.update(doc(db, LICENSES_COL, keyHash), {
      active,
      adminRevision: increment(1),
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${LICENSES_COL}/${keyHashes[0]}`);
  }
  dispatchLicenseChangeEvent();
}

/**
 * Архивация / разархивация
 */
export async function setLicensesArchivedCloud(
  keyHashes: string[],
  archived: boolean
): Promise<void> {
  requireCloudAdminUid();
  if (!db || keyHashes.length === 0) return;

  const batch = writeBatch(db);
  const now = serverTimestamp();
  for (const keyHash of keyHashes) {
    batch.update(doc(db, ADMIN_LICENSES_COL, keyHash), {
      archived,
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ADMIN_LICENSES_COL}/${keyHashes[0]}`);
  }
  dispatchLicenseChangeEvent();
}

/**
 * Обновление только прав на расчёты с увеличением adminRevision
 */
export async function updateLicenseCalculationsCloud(
  keyHash: string,
  enabledCalculations: EnabledCalculationsMap
): Promise<void> {
  requireCloudAdminUid();
  if (!db) return;

  const normalized = normalizeEnabledCalculations(enabledCalculations);
  const now = serverTimestamp();
  const batch = writeBatch(db);
  batch.update(doc(db, ADMIN_LICENSES_COL, keyHash), {
    enabledCalculations: normalized,
    updatedAt: now,
  });
  batch.update(doc(db, LICENSES_COL, keyHash), {
    enabledCalculations: normalized,
    adminRevision: increment(1),
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${LICENSES_COL}/${keyHash}`);
  }
  dispatchLicenseChangeEvent();
}

/**
 * Обновление контактов и прав ключа
 */
export async function updateLicensePermissionsAndContactsCloud(
  keyHash: string,
  params: {
    ownerName: string;
    telegram?: string;
    phone?: string;
    notes?: string;
    enabledCalculations: EnabledCalculationsMap;
  }
): Promise<void> {
  requireCloudAdminUid();
  if (!db) return;

  const cleanName = params.ownerName.trim().slice(0, 120);
  if (!cleanName) throw new Error('Имя владельца не может быть пустым.');
  const contactsCheck = validateLicenseContacts({
    telegram: params.telegram,
    phone: params.phone,
  });
  if (!contactsCheck.ok) {
    throw new Error(contactsCheck.error || 'Некорректный формат контактов.');
  }
  const cleanNotes = (params.notes ?? '').trim().slice(0, 300);
  const enabledCalculations = normalizeEnabledCalculations(params.enabledCalculations);
  const now = serverTimestamp();

  const batch = writeBatch(db);
  batch.update(doc(db, ADMIN_LICENSES_COL, keyHash), {
    ownerName: cleanName,
    telegram: contactsCheck.telegram,
    phone: contactsCheck.phone,
    notes: cleanNotes,
    enabledCalculations,
    updatedAt: now,
  });
  batch.update(doc(db, LICENSES_COL, keyHash), {
    enabledCalculations,
    adminRevision: increment(1),
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${LICENSES_COL}/${keyHash}`);
  }
  dispatchLicenseChangeEvent();
}

/**
 * Назначение до 3 мастер-лицензий для конкретного приложения в облаке
 */
export async function setMasterKeysForAppCloud(
  allRecords: ManagedLicenseRecord[],
  appId: string,
  targetKeyHashes: string[]
): Promise<void> {
  requireCloudAdminUid();
  if (!db) return;

  const allHashSet = new Set(allRecords.map((r) => r.keyHash));
  const nextHashes = Array.from(
    new Set(targetKeyHashes.filter((h) => allHashSet.has(h)))
  ).slice(0, MAX_MASTER_KEYS_PER_APP);
  const nextSet = new Set(nextHashes);

  const updates: Array<{ record: ManagedLicenseRecord; nextMasterApps: string[] }> = [];

  for (const r of allRecords) {
    const currentMasterApps = normalizeMasterApps(r.masterApps, r.isMaster, r.subject);
    const hasAppNow = currentMasterApps.includes(appId);
    const wantsApp = nextSet.has(r.keyHash);
    if (hasAppNow !== wantsApp) {
      const nextMasterApps = wantsApp
        ? Array.from(new Set([...currentMasterApps, appId]))
        : currentMasterApps.filter((a) => a !== appId);
      updates.push({ record: r, nextMasterApps });
    }
  }

  if (updates.length === 0) return;

  const batch = writeBatch(db);
  const now = serverTimestamp();

  for (const { record, nextMasterApps } of updates) {
    const isMasterAny = nextMasterApps.length > 0;
    batch.update(doc(db, ADMIN_LICENSES_COL, record.keyHash), {
      masterApps: nextMasterApps,
      isMaster: isMasterAny,
      updatedAt: now,
    });
    batch.update(doc(db, LICENSES_COL, record.keyHash), {
      masterApps: nextMasterApps,
      isMaster: isMasterAny,
      adminRevision: increment(1),
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${LICENSES_COL}/${updates[0].record.keyHash}`);
  }

  dispatchLicenseChangeEvent();
}

/**
 * Переключение мастер-ключа для приложения в облаке
 */
export async function toggleMasterKeyForAppCloud(
  allRecords: ManagedLicenseRecord[],
  targetKeyHash: string,
  appId: string,
  makeMaster: boolean
): Promise<void> {
  const target = allRecords.find((r) => r.keyHash === targetKeyHash);
  if (!target) throw new Error('Ключ не найден.');

  const currentForApp = allRecords
    .filter((r) => isMasterForApp(r.masterApps, appId, r.isMaster, r.subject))
    .map((r) => r.keyHash);

  if (makeMaster) {
    if (currentForApp.includes(targetKeyHash)) return;
    if (currentForApp.length >= MAX_MASTER_KEYS_PER_APP) {
      throw new Error(
        `Для приложения «${appId}» уже выбрано максимум ${MAX_MASTER_KEYS_PER_APP} мастер-лицензии. Сначала снимите одну из них.`
      );
    }
    await setMasterKeysForAppCloud(allRecords, appId, [...currentForApp, targetKeyHash]);
    return;
  }

  await setMasterKeysForAppCloud(
    allRecords,
    appId,
    currentForApp.filter((h) => h !== targetKeyHash)
  );
}

/**
 * Удаление лицензий
 */
export async function deleteLicensesCloud(keyHashes: string[]): Promise<void> {
  requireCloudAdminUid();
  if (!db || keyHashes.length === 0) return;

  const batch = writeBatch(db);
  for (const keyHash of keyHashes) {
    batch.delete(doc(db, ADMIN_LICENSES_COL, keyHash));
    batch.delete(doc(db, LICENSES_COL, keyHash));
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${LICENSES_COL}/${keyHashes[0]}`);
  }
  dispatchLicenseChangeEvent();
}
