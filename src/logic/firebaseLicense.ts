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
  setDoc,
  updateDoc,
  deleteDoc,
  Timestamp,
  type DocumentData,
  type UpdateData,
} from 'firebase/firestore';
import {
  FirebaseAppletConfig,
  db,
  auth,
  initLicenseFirebase,
  isSignedInAdmin,
  OperationType,
  handleFirestoreError,
  isPermissionOrOfflineError,
} from '../firebase';
import {
  mirrorSingleDelete,
  mirrorUpdateRevision,
  runOnConnectedMirrors,
} from './firebaseMirrors';
import {
  ActivationResult,
  ActiveLicenseSession,
  AppId,
  CreateUnifiedLicenseParams,
  EnabledCalculationsMap,
  LicenseScope,
  LicenseSubject,
  ManagedLicenseRecord,
  RegisteredApp,
  StandardCalculationKey,
} from '../types/licensing';
import {
  ALL_CALCULATION_KEYS,
  APP_LIST,
  CURRENT_APP_SUBJECT,
  MAX_MASTER_KEYS_PER_APP,
  formatCalculationsSummary,
  getAllAppIds,
  getAllRegisteredApps,
  hasAnyAccessForApp,
  hasCalculationAccessForAppScope,
  inferEnabledCalculationsFromLegacy,
  isMasterForApp,
  normalizeEnabledCalculations,
  normalizeMasterApps,
  replaceConnectedGitHubAppsFromCloud,
  resolveCalculationKeyForAppScope,
  subjectToAppId,
} from './appRegistry';
import { validateLicenseContacts } from './contacts';
import {
  BUILT_IN_KEYS,
  activateLicenseLocal,
  cacheLicenseSnapshot,
  dispatchLicenseChangeEvent,
  generateUnifiedLicenseKey,
  generateUnifiedPairId,
  getAllActiveSessionsForSubject,
  getAllLocalManagedLicenses,
  hashLicenseKey,
  saveActiveSession,
  subscribeLicenseChanges,
} from './licenseCore';

export const LICENSES_COL = 'licenses';
export const ADMIN_LICENSES_COL = 'admin_licenses';
export const FIRESTORE_PAGE_SIZE = 200;

let strictCentralOnlyMode = false;

export interface CentralLicenseHubOptions {
  strictCentralOnly?: boolean;
}

export function setCentralHubOptions(options: CentralLicenseHubOptions): void {
  if (typeof options.strictCentralOnly === 'boolean') {
    strictCentralOnlyMode = options.strictCentralOnly;
  }
}

export function isStrictCentralOnlyMode(): boolean {
  return strictCentralOnlyMode;
}

/**
 * Единая точка подключения клиентских приложений (Теплофизика, Экология, ТГУ)
 * к центральному реестру лицензий без локального fallback на встроенные ключи.
 */
export function initCentralLicenseHub(
  config: FirebaseAppletConfig,
  options: CentralLicenseHubOptions = { strictCentralOnly: true }
): void {
  initLicenseFirebase(config);
  setCentralHubOptions({ strictCentralOnly: options.strictCentralOnly ?? true });
}

export function getAllowedModulesList(calcs: EnabledCalculationsMap): string[] {
  return Object.keys(calcs).filter((k) => Boolean(calcs[k]));
}

export function getAllowedModulesMap(calcs: EnabledCalculationsMap): Record<string, boolean> {
  return {
    calc_1: Boolean(calcs.thermophysics_1),
    calc_2: Boolean(calcs.thermophysics_2),
    calc_3: Boolean(calcs.ecology_1),
    calc_4: Boolean(calcs.ecology_2),
    calc_5: Boolean(calcs.tgu_1),
  };
}

export function inferLegacyScopeFromCalculations(calcs: EnabledCalculationsMap): LicenseScope {
  const hasPrimary = Boolean(calcs.thermophysics_1 || calcs.ecology_1 || calcs.tgu_1);
  const hasBasement = Boolean(calcs.thermophysics_2 || calcs.ecology_2);
  if (hasBasement && !hasPrimary) {
    return 'basement';
  }
  return 'cipher';
}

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
  autoApproveChangeRequests?: boolean;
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
  autoApproveChangeRequests?: boolean;
  auditLog?: Array<{
    timestamp: string;
    action: string;
    details: string;
    author?: string;
  }>;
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
      autoApproveChangeRequests: Boolean(
        state?.autoApproveChangeRequests ?? meta?.autoApproveChangeRequests
      ),
      auditLog: Array.isArray(meta?.auditLog) ? meta.auditLog : [],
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
    onError(new Error('Требуется вход администратора через Google для загрузки облачного реестра лицензий.'));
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
  const allowedModules = getAllowedModulesMap(enabledCalculations);
  const inferredScope = inferLegacyScopeFromCalculations(enabledCalculations);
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
    scope: inferredScope,
    subject: 'teplofiz',
    pairId,
    active: true,
    isBuiltIn: false,
    isMaster: masterApps.length > 0,
    masterApps,
    enabledCalculations,
    allowedModules,
    autoApproveChangeRequests: Boolean(params.autoApproveChangeRequests),
    createdBy: uid,
    createdAt: now,
    updatedAt: now,
  };
  if (contactsCheck.telegram) metaPayload.telegram = contactsCheck.telegram;
  if (contactsCheck.phone) metaPayload.phone = contactsCheck.phone;
  if (cleanNotes) metaPayload.notes = cleanNotes;

  const statePayload: Record<string, unknown> = {
    keyHash,
    scope: inferredScope,
    subject: 'teplofiz',
    pairId,
    active: true,
    activated: false,
    locked: false,
    rawCipherPreview: '',
    isMaster: masterApps.length > 0,
    masterApps,
    enabledCalculations,
    allowedModules,
    autoApproveChangeRequests: Boolean(params.autoApproveChangeRequests),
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

  // Вариант 2: автоматическая репликация в подключённые зеркальные базы (subtle-grove-94cnq и др.)
  void runOnConnectedMirrors(async (mirrorDb, mirrorUid) => {
    const mBatch = writeBatch(mirrorDb);
    const mNow = serverTimestamp();
    mBatch.set(doc(mirrorDb, ADMIN_LICENSES_COL, keyHash), {
      ...metaPayload,
      createdBy: mirrorUid,
      createdAt: mNow,
      updatedAt: mNow,
    });
    mBatch.set(doc(mirrorDb, LICENSES_COL, keyHash), {
      ...statePayload,
      createdBy: mirrorUid,
      createdAt: mNow,
      updatedAt: mNow,
    });
    await mBatch.commit();
  });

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
      allowedModules: getAllowedModulesMap(enabledCalculations),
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
      allowedModules: getAllowedModulesMap(enabledCalculations),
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

  void runOnConnectedMirrors(async (mirrorDb) => {
    for (const h of keyHashes) {
      await mirrorUpdateRevision(mirrorDb, h, { active }, { active });
    }
  });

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
  const allowedModules = getAllowedModulesMap(normalized);
  const now = serverTimestamp();
  const batch = writeBatch(db);
  batch.update(doc(db, ADMIN_LICENSES_COL, keyHash), {
    enabledCalculations: normalized,
    allowedModules,
    updatedAt: now,
  });
  batch.update(doc(db, LICENSES_COL, keyHash), {
    enabledCalculations: normalized,
    allowedModules,
    adminRevision: increment(1),
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${LICENSES_COL}/${keyHash}`);
  }

  void runOnConnectedMirrors(async (mirrorDb) => {
    await mirrorUpdateRevision(
      mirrorDb,
      keyHash,
      { enabledCalculations: normalized, allowedModules },
      { enabledCalculations: normalized, allowedModules }
    );
  });

  dispatchLicenseChangeEvent();
}

export async function setLicenseAutoApproveCloud(
  keyHash: string,
  enabled: boolean,
  existingAuditLog?: Array<{
    timestamp: string;
    action: string;
    details: string;
    author?: string;
  }>
): Promise<void> {
  requireCloudAdminUid();
  if (!db) return;

  const now = serverTimestamp();
  const authorEmail = auth?.currentUser?.email || auth?.currentUser?.uid || 'admin';
  const prevLog = Array.isArray(existingAuditLog) ? existingAuditLog : [];
  const nextLogEntry = {
    timestamp: new Date().toISOString(),
    action: enabled ? 'Включено авто-одобрение заявок' : 'Отключено авто-одобрение заявок',
    details: enabled
      ? 'Запросы на изменение от этого пользователя будут одобряться автоматически.'
      : 'Запросы на изменение переведены в режим ручной проверки администратором.',
    author: authorEmail,
  };
  const nextAuditLog = [nextLogEntry, ...prevLog].slice(0, 50);

  const batch = writeBatch(db);
  batch.set(
    doc(db, ADMIN_LICENSES_COL, keyHash),
    {
      autoApproveChangeRequests: Boolean(enabled),
      auditLog: nextAuditLog,
      updatedAt: now,
    },
    { merge: true }
  );
  batch.set(
    doc(db, LICENSES_COL, keyHash),
    {
      autoApproveChangeRequests: Boolean(enabled),
      adminRevision: increment(1),
      updatedAt: now,
    },
    { merge: true }
  );

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${LICENSES_COL}/${keyHash}`);
  }

  void runOnConnectedMirrors(async (mirrorDb) => {
    await mirrorUpdateRevision(
      mirrorDb,
      keyHash,
      { autoApproveChangeRequests: Boolean(enabled), auditLog: nextAuditLog },
      { autoApproveChangeRequests: Boolean(enabled) }
    );
  });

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
    autoApproveChangeRequests?: boolean;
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
  const allowedModules = getAllowedModulesMap(enabledCalculations);
  const now = serverTimestamp();

  const metaUpdate: UpdateData<DocumentData> = {
    ownerName: cleanName,
    telegram: contactsCheck.telegram,
    phone: contactsCheck.phone,
    notes: cleanNotes,
    enabledCalculations,
    allowedModules,
    updatedAt: now,
  };
  const stateUpdate: UpdateData<DocumentData> = {
    enabledCalculations,
    allowedModules,
    adminRevision: increment(1),
    updatedAt: now,
  };
  const mirrorStateUpdate: Record<string, unknown> = {
    enabledCalculations,
    allowedModules,
  };
  const mirrorMetaUpdate: Record<string, unknown> = {
    ownerName: cleanName,
    telegram: contactsCheck.telegram,
    phone: contactsCheck.phone,
    notes: cleanNotes,
    enabledCalculations,
    allowedModules,
  };

  if (typeof params.autoApproveChangeRequests === 'boolean') {
    metaUpdate.autoApproveChangeRequests = params.autoApproveChangeRequests;
    stateUpdate.autoApproveChangeRequests = params.autoApproveChangeRequests;
    mirrorMetaUpdate.autoApproveChangeRequests = params.autoApproveChangeRequests;
    mirrorStateUpdate.autoApproveChangeRequests = params.autoApproveChangeRequests;
  }

  const batch = writeBatch(db);
  batch.update(doc(db, ADMIN_LICENSES_COL, keyHash), metaUpdate);
  batch.update(doc(db, LICENSES_COL, keyHash), stateUpdate);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${LICENSES_COL}/${keyHash}`);
  }

  void runOnConnectedMirrors(async (mirrorDb) => {
    await mirrorUpdateRevision(
      mirrorDb,
      keyHash,
      mirrorMetaUpdate,
      mirrorStateUpdate
    );
  });

  dispatchLicenseChangeEvent();
}

function stripUndefinedDeep(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map(stripUndefinedDeep).filter((v) => v !== undefined);
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const cleaned = stripUndefinedDeep(v);
    if (cleaned !== undefined) {
      out[k] = cleaned;
    }
  }
  return out;
}

/**
 * Обновление параметров расчёта пользователя (rawCipherPreview, cipherSnapshot, basementOverrides, locked)
 * с инкрементом adminRevision и записью в auditLog.
 */
export async function updateLicenseCalculationParamsCloud(
  keyHash: string,
  params: {
    rawCipherPreview?: string;
    cipherSnapshot?: Record<string, unknown> | null;
    basementOverrides?: Record<string, unknown> | null;
    locked: boolean;
    actionLabel?: string;
    details?: string;
    existingAuditLog?: Array<{
      timestamp: string;
      action: string;
      details: string;
      author?: string;
    }>;
  }
): Promise<void> {
  requireCloudAdminUid();
  if (!db) return;

  const now = serverTimestamp();
  const safePreview = (params.rawCipherPreview ?? '').trim().slice(0, 200);
  const cleanSnapshot =
    params.cipherSnapshot !== undefined && params.cipherSnapshot !== null
      ? (stripUndefinedDeep(params.cipherSnapshot) as Record<string, unknown>)
      : null;
  const cleanBasement =
    params.basementOverrides !== undefined && params.basementOverrides !== null
      ? (stripUndefinedDeep(params.basementOverrides) as Record<string, unknown>)
      : null;

  const statePatch: UpdateData<DocumentData> = {
    locked: Boolean(params.locked),
    lockedAt: params.locked ? now : null,
    rawCipherPreview: safePreview,
    adminRevision: increment(1),
    updatedAt: now,
  };
  if (params.cipherSnapshot !== undefined) {
    statePatch.cipherSnapshot = cleanSnapshot;
  }
  if (params.basementOverrides !== undefined) {
    statePatch.basementOverrides = cleanBasement;
  }

  const authorEmail = auth?.currentUser?.email || auth?.currentUser?.uid || 'admin';
  const prevLog = Array.isArray(params.existingAuditLog) ? params.existingAuditLog : [];
  const nextLogEntry = {
    timestamp: new Date().toISOString(),
    action: params.actionLabel || (params.locked ? 'Правка параметров расчёта' : 'Снятие фиксации / правка параметров'),
    details:
      params.details ||
      `Превью: ${safePreview || 'не указано'}; фиксация: ${params.locked ? 'вкл' : 'снята'}`,
    author: authorEmail,
  };
  const nextAuditLog = [nextLogEntry, ...prevLog].slice(0, 50);

  const batch = writeBatch(db);
  batch.update(doc(db, LICENSES_COL, keyHash), statePatch);
  batch.set(
    doc(db, ADMIN_LICENSES_COL, keyHash),
    {
      auditLog: nextAuditLog,
      updatedAt: now,
    },
    { merge: true }
  );

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${LICENSES_COL}/${keyHash}`);
  }

  const mirrorStatePatch: Record<string, unknown> = {
    locked: Boolean(params.locked),
    rawCipherPreview: safePreview,
  };
  if (params.cipherSnapshot !== undefined) {
    mirrorStatePatch.cipherSnapshot = cleanSnapshot;
  }
  if (params.basementOverrides !== undefined) {
    mirrorStatePatch.basementOverrides = cleanBasement;
  }

  void runOnConnectedMirrors(async (mirrorDb) => {
    await mirrorUpdateRevision(
      mirrorDb,
      keyHash,
      { auditLog: nextAuditLog },
      mirrorStatePatch
    );
  });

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

  void runOnConnectedMirrors(async (mirrorDb) => {
    for (const { record, nextMasterApps } of updates) {
      const isMasterAny = nextMasterApps.length > 0;
      await mirrorUpdateRevision(
        mirrorDb,
        record.keyHash,
        { masterApps: nextMasterApps, isMaster: isMasterAny },
        { masterApps: nextMasterApps, isMaster: isMasterAny }
      );
    }
  });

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

  void runOnConnectedMirrors(async (mirrorDb) => {
    await mirrorSingleDelete(mirrorDb, keyHashes);
  });

  dispatchLicenseChangeEvent();
}

/**
 * Импорт лицензий (например, из зеркальной базы subtle-grove-94cnq) в основную базу Единого Центра
 */
export async function importLicensesIntoPrimaryCloud(
  records: ManagedLicenseRecord[]
): Promise<{ imported: number }> {
  const uid = requireCloudAdminUid();
  if (!db) throw new Error('Firestore не инициализирован.');
  if (records.length === 0) return { imported: 0 };

  let imported = 0;
  const chunkSize = 150;
  for (let i = 0; i < records.length; i += chunkSize) {
    const slice = records.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    const now = serverTimestamp();
    for (const r of slice) {
      const enabledCalculations = normalizeEnabledCalculations(r.enabledCalculations);
      const allowedModules = getAllowedModulesMap(enabledCalculations);
      const masterApps = normalizeMasterApps(r.masterApps, r.isMaster, r.subject);
      const isMasterAny = masterApps.length > 0;

      const metaDoc: Record<string, unknown> = {
        keyHash: r.keyHash,
        keyCode: r.keyCode,
        ownerName: r.ownerName || 'Импортированный ключ',
        scope: r.scope || 'cipher',
        subject: r.subject || 'teplofiz',
        pairId: r.pairId,
        active: r.active !== false,
        isBuiltIn: Boolean(r.isBuiltIn),
        archived: Boolean(r.archived),
        isMaster: isMasterAny,
        masterApps,
        enabledCalculations,
        allowedModules,
        autoApproveChangeRequests: Boolean(r.autoApproveChangeRequests),
        createdBy: uid,
        createdAt: now,
        updatedAt: now,
      };
      if (r.telegram) metaDoc.telegram = r.telegram;
      if (r.phone) metaDoc.phone = r.phone;
      if (r.notes) metaDoc.notes = r.notes;
      if (Array.isArray(r.auditLog) && r.auditLog.length > 0) {
        metaDoc.auditLog = r.auditLog.slice(0, 50);
      }

      const stateDoc: Record<string, unknown> = {
        keyHash: r.keyHash,
        scope: r.scope || 'cipher',
        subject: r.subject || 'teplofiz',
        pairId: r.pairId,
        active: r.active !== false,
        activated: Boolean(r.activated),
        locked: Boolean(r.locked),
        rawCipherPreview: (r.rawCipherPreview || '').slice(0, 200),
        isMaster: isMasterAny,
        masterApps,
        enabledCalculations,
        allowedModules,
        autoApproveChangeRequests: Boolean(r.autoApproveChangeRequests),
        adminRevision: r.adminRevision ?? 0,
        createdBy: uid,
        createdAt: now,
        updatedAt: now,
      };
      if (r.cipherSnapshot !== undefined && r.cipherSnapshot !== null) {
        stateDoc.cipherSnapshot = stripUndefinedDeep(r.cipherSnapshot);
      }
      if (r.basementOverrides !== undefined && r.basementOverrides !== null) {
        stateDoc.basementOverrides = stripUndefinedDeep(r.basementOverrides);
      }

      batch.set(doc(db, ADMIN_LICENSES_COL, r.keyHash), metaDoc, { merge: true });
      batch.set(doc(db, LICENSES_COL, r.keyHash), stateDoc, { merge: true });
      imported++;
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, ADMIN_LICENSES_COL);
    }
  }

  dispatchLicenseChangeEvent();
  return { imported };
}

/**
 * Клиентская активация ключа через Firestore (/licenses/{keyHash}) с поддержкой
 * offline-кэширования и проверкой:
 * - active !== false
 * - наличия доступа к конкретному расчёту / приложению
 * - назначенных мастер-лицензий для текущего приложения (masterApps)
 */
export async function activateLicenseWithCloud(
  scope: LicenseScope,
  rawKey: string,
  subject: LicenseSubject = CURRENT_APP_SUBJECT,
  targetAppId?: AppId,
  options?: { allowBuiltInFallback?: boolean }
): Promise<ActivationResult> {
  const trimmed = rawKey.trim().toUpperCase();
  if (!trimmed) {
    return { success: false, message: 'Пожалуйста, введите ключ активации.' };
  }

  const allowBuiltInFallback =
    options?.allowBuiltInFallback !== undefined
      ? options.allowBuiltInFallback
      : !strictCentralOnlyMode;

  const appId = targetAppId || subjectToAppId(subject);
  const keyHash = await hashLicenseKey(trimmed);

  // Если Firebase не инициализирован, работаем по локальному кешу (или реестру, если разрешён fallback)
  if (!db) {
    return activateLicenseLocal(scope, trimmed, subject, appId, { allowBuiltInFallback });
  }

  try {
    const docRef = doc(db, LICENSES_COL, keyHash);
    const snap = await getDoc(docRef);

    if (!snap.exists()) {
      if (allowBuiltInFallback) {
        const localRes = await activateLicenseLocal(scope, trimmed, subject, appId, {
          allowBuiltInFallback: true,
        });
        if (localRes.success) return localRes;
      }
      return {
        success: false,
        message: 'Ключ не найден в Едином Центре Лицензий. Проверьте правильность ввода.',
      };
    }

    const state = snap.data() as CloudLicenseStateDoc;

    if (state.active === false) {
      cacheLicenseSnapshot({
        keyHash,
        scope: state.scope ?? scope,
        subject: state.subject ?? subject,
        pairId: state.pairId ?? keyHash.slice(0, 12),
        active: false,
        activated: Boolean(state.activated),
        locked: Boolean(state.locked),
        isMaster: Boolean(state.isMaster),
        masterApps: normalizeMasterApps(state.masterApps, state.isMaster, state.subject),
        enabledCalculations: normalizeEnabledCalculations(state.enabledCalculations, {
          subject: state.subject,
          scope: state.scope,
          keyCode: trimmed,
          pairId: state.pairId,
        }),
        adminRevision: state.adminRevision ?? 0,
        cachedAt: new Date().toISOString(),
      });
      return {
        success: false,
        disabled: true,
        keyHash,
        message: 'Эта лицензия была отключена (отозвана) администратором.',
      };
    }

    const enabledCalculations = normalizeEnabledCalculations(state.enabledCalculations, {
      subject: state.subject ?? subject,
      scope: state.scope ?? scope,
      keyCode: trimmed,
      pairId: state.pairId,
    });
    const masterApps = normalizeMasterApps(
      state.masterApps,
      state.isMaster,
      state.subject ?? subject
    );
    const masterForThisApp = isMasterForApp(
      masterApps,
      appId,
      state.isMaster,
      state.subject
    );

    const scopeAllowed = hasCalculationAccessForAppScope(
      enabledCalculations,
      masterApps,
      appId,
      scope,
      state.isMaster,
      state.subject
    );

    if (!scopeAllowed) {
      const anyAppAccess = hasAnyAccessForApp(
        enabledCalculations,
        masterApps,
        appId,
        state.isMaster,
        state.subject
      );
      const calcKey = resolveCalculationKeyForAppScope(appId, scope);
      return {
        success: false,
        missingCalculationAccess: true,
        wrongSubject: !anyAppAccess,
        keyHash,
        enabledCalculations,
        masterApps,
        message: anyAppAccess
          ? `Ключ активен, но для расчёта «${calcKey || scope}» доступ отключён администратором.`
          : `У этого ключа нет доступа к приложению «${appId}».`,
      };
    }

    // Фиксируем первую активацию на сервере (разрешено правилами для обычных ключей)
    const isMasterAny = masterApps.length > 0 || Boolean(state.isMaster);
    if (!state.activated && !isMasterAny) {
      try {
        await updateDoc(docRef, {
          activated: true,
          activatedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Не блокируем вход, если нет сети или прав на обновление
      }
    }

    const session: ActiveLicenseSession = {
      active: true,
      keyHash,
      scope,
      subject,
      appId,
      activatedAt: new Date().toISOString(),
      isCloud: true,
      adminRevision: state.adminRevision ?? 0,
      isMaster: masterForThisApp,
      masterApps,
      enabledCalculations,
    };

    saveActiveSession(session);
    cacheLicenseSnapshot({
      keyHash,
      scope: state.scope ?? scope,
      subject: state.subject ?? subject,
      pairId: state.pairId ?? keyHash.slice(0, 12),
      active: true,
      activated: true,
      locked: Boolean(state.locked),
      isMaster: masterForThisApp,
      masterApps,
      enabledCalculations,
      adminRevision: state.adminRevision ?? 0,
      cipherSnapshot: state.cipherSnapshot ?? null,
      basementOverrides: state.basementOverrides ?? null,
      rawCipherPreview: state.rawCipherPreview ?? '',
      cachedAt: new Date().toISOString(),
    });

    return {
      success: true,
      message: masterForThisApp
        ? `Мастер-лицензия для «${appId}» успешно активирована.`
        : 'Единая лицензия успешно активирована и синхронизирована с Firebase!',
      keyHash,
      activatedScope: scope,
      subject,
      appId,
      isCloud: true,
      locked: Boolean(state.locked),
      isMaster: masterForThisApp,
      masterApps,
      enabledCalculations,
      adminRevision: state.adminRevision ?? 0,
    };
  } catch (err) {
    const { isOffline } = isPermissionOrOfflineError(err);
    if (isOffline) {
      const offlineRes = await activateLicenseLocal(scope, trimmed, subject, appId, {
        allowBuiltInFallback,
      });
      if (offlineRes.success) {
        return {
          ...offlineRes,
          message: `${offlineRes.message} (автономный режим — данные из локального кеша)`,
        };
      }
    }
    console.warn('[LicenseCloud] Ошибка проверки ключа в Firestore, пробуем локальный кеш:', err);
    return activateLicenseLocal(scope, trimmed, subject, appId, { allowBuiltInFallback });
  }
}

/**
 * Живая подписка onSnapshot на активные лицензии текущего приложения (/licenses/{keyHash}).
 * Мгновенно применяет отзыв ключа (active: false), смену расчётов, мастер-статуса или рост adminRevision.
 */
export function subscribeActiveLicenseCloud(
  subject: LicenseSubject = CURRENT_APP_SUBJECT,
  onSync?: (session: ActiveLicenseSession) => void,
  onRevoked?: (reason: string) => void
): () => void {
  if (typeof window === 'undefined' || !db) {
    return () => {};
  }

  const database = db;
  const appId = subjectToAppId(subject);
  const activeUnsubs = new Map<string, () => void>();

  const attachListeners = () => {
    const sessions = getAllActiveSessionsForSubject(subject);
    const wantedKeys = new Set<string>(
      sessions.map((s) => `${s.scope}:${s.keyHash}`)
    );

    // Снимаем неактуальные подписки
    for (const [k, unsub] of activeUnsubs.entries()) {
      if (!wantedKeys.has(k)) {
        unsub();
        activeUnsubs.delete(k);
      }
    }

    // Подключаем новые подписки onSnapshot на /licenses/{keyHash}
    for (const session of sessions) {
      const listenerKey = `${session.scope}:${session.keyHash}`;
      if (activeUnsubs.has(listenerKey)) continue;

      const docRef = doc(database, LICENSES_COL, session.keyHash);
      const unsub = onSnapshot(
        docRef,
        (snap) => {
          if (!snap.exists()) {
            const revokedSession: ActiveLicenseSession = {
              ...session,
              active: false,
            };
            saveActiveSession(revokedSession);
            onRevoked?.('Лицензия была удалена администратором.');
            return;
          }

          const state = snap.data() as CloudLicenseStateDoc;
          const nextEnabled = normalizeEnabledCalculations(state.enabledCalculations, {
            subject: state.subject ?? session.subject,
            scope: state.scope ?? session.scope,
            pairId: state.pairId,
          });
          const nextMasterApps = normalizeMasterApps(
            state.masterApps,
            state.isMaster,
            state.subject ?? session.subject
          );
          const nextIsMaster = isMasterForApp(
            nextMasterApps,
            appId,
            state.isMaster,
            state.subject
          );
          const nextRevision = state.adminRevision ?? 0;
          const nextActive = state.active !== false;

          cacheLicenseSnapshot({
            keyHash: session.keyHash,
            scope: state.scope ?? session.scope,
            subject: state.subject ?? session.subject,
            pairId: state.pairId ?? session.keyHash.slice(0, 12),
            active: nextActive,
            activated: Boolean(state.activated),
            locked: Boolean(state.locked),
            isMaster: nextIsMaster,
            masterApps: nextMasterApps,
            enabledCalculations: nextEnabled,
            adminRevision: nextRevision,
            cipherSnapshot: state.cipherSnapshot ?? null,
            basementOverrides: state.basementOverrides ?? null,
            rawCipherPreview: state.rawCipherPreview ?? '',
            cachedAt: new Date().toISOString(),
          });

          const prevJson = JSON.stringify({
            active: session.active,
            masterApps: session.masterApps ?? [],
            isMaster: Boolean(session.isMaster),
            enabledCalculations: session.enabledCalculations ?? {},
            adminRevision: session.adminRevision ?? 0,
          });
          const nextJson = JSON.stringify({
            active: nextActive,
            masterApps: nextMasterApps,
            isMaster: nextIsMaster,
            enabledCalculations: nextEnabled,
            adminRevision: nextRevision,
          });

          if (prevJson !== nextJson) {
            const updatedSession: ActiveLicenseSession = {
              ...session,
              active: nextActive,
              isMaster: nextIsMaster,
              masterApps: nextMasterApps,
              enabledCalculations: nextEnabled,
              adminRevision: nextRevision,
            };
            session.active = updatedSession.active;
            session.isMaster = updatedSession.isMaster;
            session.masterApps = updatedSession.masterApps;
            session.enabledCalculations = updatedSession.enabledCalculations;
            session.adminRevision = updatedSession.adminRevision;
            saveActiveSession(updatedSession);
            onSync?.(updatedSession);

            if (!nextActive) {
              onRevoked?.('Лицензия была отключена администратором.');
            }
          }
        },
        (error) => {
          const { isOffline } = isPermissionOrOfflineError(error);
          if (!isOffline) {
            console.warn('[LicenseCloud] Ошибка живой подписки onSnapshot:', error);
          }
        }
      );

      activeUnsubs.set(listenerKey, unsub);
    }
  };

  attachListeners();
  const unsubLocalEvents = subscribeLicenseChanges(attachListeners);

  return () => {
    unsubLocalEvents();
    for (const unsub of activeUnsubs.values()) {
      unsub();
    }
    activeUnsubs.clear();
  };
}

const APP_SETTINGS_COL = 'app_settings';
const GITHUB_APPS_DOC_ID = 'github_apps';

export async function saveConnectedAppsCloud(apps: RegisteredApp[]): Promise<boolean> {
  if (!db || !auth || !isSignedInAdmin(auth.currentUser)) {
    return false;
  }
  const customApps = apps.filter((a) => !a.isBuiltIn);
  try {
    await setDoc(doc(db, APP_SETTINGS_COL, GITHUB_APPS_DOC_ID), {
      apps: customApps,
      updatedBy: auth.currentUser?.uid || 'admin',
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    console.warn('[AppRegistryCloud] Не удалось сохранить список GitHub-приложений в Firestore:', err);
    return false;
  }
}

export function subscribeConnectedAppsCloud(
  onError?: (err: Error) => void
): () => void {
  if (!db) return () => {};
  const docRef = doc(db, APP_SETTINGS_COL, GITHUB_APPS_DOC_ID);
  return onSnapshot(
    docRef,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as { apps?: RegisteredApp[] };
      if (Array.isArray(data.apps)) {
        replaceConnectedGitHubAppsFromCloud(data.apps);
      }
    },
    (error) => {
      const { isOffline } = isPermissionOrOfflineError(error);
      if (!isOffline) {
        onError?.(error);
      }
    }
  );
}


