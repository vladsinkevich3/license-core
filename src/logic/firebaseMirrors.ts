/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Межпроектная синхронизация (Вариант 2):
 * Позволяет Единому Центру автоматически дублировать создаваемые и изменяемые лицензии
 * в существующие базы Firestore 3 приложений на GitHub (subtle-grove-94cnq и gen-lang-client-0330413855).
 */

import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  Auth,
  GoogleAuthProvider,
  User,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Firestore,
  collection,
  deleteDoc,
  doc,
  documentId,
  getDocs,
  getFirestore,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  FirebaseAppletConfig,
  getBundledFirebaseConfig,
  getCurrentFirebaseConfig,
  isSignedInAdmin,
} from '../firebase';
import {
  ChangeRequestRecord,
  EnabledCalculationsMap,
  LicenseScope,
  LicenseSubject,
  ManagedLicenseRecord,
} from '../types/licensing';
import { normalizeEnabledCalculations, normalizeMasterApps } from './appRegistry';
import { normalizeIncomingChangeRequestDoc } from './changeRequestsService';

export interface FirebaseMirrorTarget {
  id: string;
  label: string;
  appsLabel: string;
  config: FirebaseAppletConfig;
  enabled: boolean;
  isBuiltIn?: boolean;
}

export interface MirrorRuntimeStatus {
  id: string;
  label: string;
  appsLabel: string;
  projectId: string;
  databaseId: string;
  authSettingsUrl: string;
  enabled: boolean;
  userEmail: string | null;
  isAdminSignedIn: boolean;
  lastSyncAt: string | null;
  lastError: string | null;
}

export const BUILT_IN_MIRROR_TARGETS: FirebaseMirrorTarget[] = [
  {
    id: 'subtle_grove_legacy',
    label: 'Исходная база (Теплофизика + Экология)',
    appsLabel: 'teplofiz-lock и E-c-o-l-o-g-y-lock',
    enabled: true,
    isBuiltIn: true,
    config: {
      projectId: 'subtle-grove-94cnq',
      appId: '1:140236593375:web:c3e2f2573c46e8a350f16a',
      apiKey: 'AIzaSyB-ZE5e3FqxIXP-TLrBpAgCo6jWbfsihLY',
      authDomain: 'subtle-grove-94cnq.firebaseapp.com',
      firestoreDatabaseId: 'ai-studio-remix-e5a19803-1fe0-4694-9c37-9251437f9b03',
      storageBucket: 'subtle-grove-94cnq.firebasestorage.app',
      messagingSenderId: '140236593375',
    },
  },
  {
    id: 'tgu_lock_db',
    label: 'База ТГУ-Калькулятора (TGU-lock)',
    appsLabel: 'TGU-lock',
    enabled: true,
    isBuiltIn: true,
    config: {
      projectId: 'gen-lang-client-0330413855',
      appId: '1:907292060272:web:21247eebcbb1a9c63ce2b5',
      apiKey: 'AIzaSyAtH6YQJ9Q9qQG8OiiWYlAQEK7CjbctxF8',
      authDomain: 'gen-lang-client-0330413855.firebaseapp.com',
      firestoreDatabaseId: 'ai-studio-tgulock-5d269554-8fd9-4c3d-be8d-0ad59566a46d',
      storageBucket: 'gen-lang-client-0330413855.firebasestorage.app',
      messagingSenderId: '907292060272',
    },
  },
];

const MIRRORS_STORAGE_KEY = 'unified_license_firebase_mirrors_v1';
const MIRRORS_CHANGE_EVENT = 'unified_license_mirrors_changed_v1';

interface MirrorInstance {
  app: FirebaseApp;
  db: Firestore;
  auth: Auth;
  unsubAuth?: () => void;
}

const instances = new Map<string, MirrorInstance>();
const lastErrors = new Map<string, string | null>();
const lastSyncTimes = new Map<string, string | null>();

function dispatchMirrorsChanged(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(MIRRORS_CHANGE_EVENT));
  } catch {
    // ignore
  }
}

export function getMirrorTargets(): FirebaseMirrorTarget[] {
  const map = new Map<string, FirebaseMirrorTarget>();
  const bundled = getBundledFirebaseConfig();
  if (bundled?.projectId && bundled.projectId !== 'subtle-grove-94cnq' && bundled.projectId !== 'gen-lang-client-0330413855') {
    map.set('legacy_license_core', {
      id: 'legacy_license_core',
      label: `Предыдущая база Центра (${bundled.projectId})`,
      appsLabel: 'License Core (исходная)',
      enabled: false,
      isBuiltIn: true,
      config: { ...bundled },
    });
  }
  for (const b of BUILT_IN_MIRROR_TARGETS) {
    map.set(b.id, { ...b, config: { ...b.config } });
  }
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(MIRRORS_STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as FirebaseMirrorTarget[];
        if (Array.isArray(saved)) {
          for (const item of saved) {
            if (!item || !item.id || !item.config?.projectId || !item.config?.apiKey) continue;
            map.set(item.id, item);
          }
        }
      }
    } catch {
      // ignore
    }
  }
  return Array.from(map.values());
}

function saveMirrorTargets(targets: FirebaseMirrorTarget[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(MIRRORS_STORAGE_KEY, JSON.stringify(targets));
  dispatchMirrorsChanged();
}

export function setMirrorTargetEnabled(mirrorId: string, enabled: boolean): void {
  const list = getMirrorTargets().map((t) => (t.id === mirrorId ? { ...t, enabled } : t));
  saveMirrorTargets(list);
}

export function subscribeMirrorStatusChanges(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(MIRRORS_CHANGE_EVENT, cb);
  return () => window.removeEventListener(MIRRORS_CHANGE_EVENT, cb);
}

function getOrCreateMirrorInstance(target: FirebaseMirrorTarget): MirrorInstance | null {
  if (typeof window === 'undefined') return null;
  const primary = getCurrentFirebaseConfig();
  if (
    primary &&
    primary.projectId === target.config.projectId &&
    (primary.firestoreDatabaseId || '') === (target.config.firestoreDatabaseId || '')
  ) {
    // Не дублируем запись в ту же самую основную базу
    return null;
  }

  const existing = instances.get(target.id);
  if (existing) return existing;

  const appName = `mirror-${target.id}-${target.config.projectId}`;
  const foundApp = getApps().find((a) => a.name === appName);
  const app = foundApp || initializeApp(target.config, appName);
  const db = target.config.firestoreDatabaseId
    ? getFirestore(app, target.config.firestoreDatabaseId)
    : getFirestore(app);
  const auth = getAuth(app);

  const inst: MirrorInstance = { app, db, auth };
  inst.unsubAuth = onAuthStateChanged(auth, () => {
    dispatchMirrorsChanged();
  });
  instances.set(target.id, inst);
  return inst;
}

export function initEnabledMirrorClients(): void {
  if (typeof window === 'undefined') return;
  for (const target of getMirrorTargets()) {
    if (target.enabled) {
      getOrCreateMirrorInstance(target);
    }
  }
}

export function getMirrorStatuses(): MirrorRuntimeStatus[] {
  const primary = getCurrentFirebaseConfig();
  return getMirrorTargets()
    .filter(
      (t) =>
        !(
          primary &&
          primary.projectId === t.config.projectId &&
          (primary.firestoreDatabaseId || '') === (t.config.firestoreDatabaseId || '')
        )
    )
    .map((t) => {
      const inst = instances.get(t.id) || (t.enabled ? getOrCreateMirrorInstance(t) : null);
      const user = inst?.auth.currentUser ?? null;
      return {
        id: t.id,
        label: t.label,
        appsLabel: t.appsLabel,
        projectId: t.config.projectId,
        databaseId: t.config.firestoreDatabaseId || '(default)',
        authSettingsUrl: `https://console.firebase.google.com/project/${t.config.projectId}/authentication/settings`,
        enabled: t.enabled,
        userEmail: user?.email ?? null,
        isAdminSignedIn: isSignedInAdmin(user),
        lastSyncAt: lastSyncTimes.get(t.id) ?? null,
        lastError: lastErrors.get(t.id) ?? null,
      };
    });
}

export async function signInMirrorWithGoogle(mirrorId: string): Promise<User> {
  const target = getMirrorTargets().find((t) => t.id === mirrorId);
  if (!target) throw new Error('Зеркало базы не найдено.');
  const inst = getOrCreateMirrorInstance(target);
  if (!inst) {
    throw new Error('Эта база уже выбрана в качестве основной.');
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const res = await signInWithPopup(inst.auth, provider);
  lastErrors.set(mirrorId, null);
  dispatchMirrorsChanged();
  return res.user;
}

export async function signOutMirror(mirrorId: string): Promise<void> {
  const inst = instances.get(mirrorId);
  if (!inst) return;
  await signOut(inst.auth);
  dispatchMirrorsChanged();
}

export interface MirrorSyncReport {
  syncedCount: number;
  skippedCount: number;
  errors: Array<{ mirrorId: string; label: string; error: string }>;
}

/**
 * Запускает операцию записи на всех включённых и авторизованных зеркальных базах.
 */
export async function runOnConnectedMirrors(
  task: (db: Firestore, adminUid: string, target: FirebaseMirrorTarget) => Promise<void>
): Promise<MirrorSyncReport> {
  const targets = getMirrorTargets().filter((t) => t.enabled);
  const report: MirrorSyncReport = {
    syncedCount: 0,
    skippedCount: 0,
    errors: [],
  };

  await Promise.all(
    targets.map(async (target) => {
      const inst = getOrCreateMirrorInstance(target);
      if (!inst) {
        report.skippedCount++;
        return;
      }
      const user = inst.auth.currentUser;
      if (!user || !isSignedInAdmin(user)) {
        report.skippedCount++;
        return;
      }
      try {
        await task(inst.db, user.uid, target);
        lastErrors.set(target.id, null);
        lastSyncTimes.set(target.id, new Date().toISOString());
        report.syncedCount++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        lastErrors.set(target.id, msg);
        report.errors.push({ mirrorId: target.id, label: target.label, error: msg });
      }
    })
  );

  dispatchMirrorsChanged();
  return report;
}

/**
 * Полная выгрузка массива лицензий в конкретное зеркало (или во все авторизованные зеркала).
 */
export async function pushLicensesToMirror(
  mirrorId: string,
  records: ManagedLicenseRecord[]
): Promise<{ uploaded: number }> {
  const target = getMirrorTargets().find((t) => t.id === mirrorId);
  if (!target) throw new Error('Зеркало не найдено.');
  const inst = getOrCreateMirrorInstance(target);
  if (!inst) throw new Error('Эта база уже является основной.');
  const user = inst.auth.currentUser;
  if (!user || !isSignedInAdmin(user)) {
    throw new Error(`Сначала войдите через Google для зеркала «${target.label}».`);
  }

  let uploaded = 0;
  const chunkSize = 150;
  for (let i = 0; i < records.length; i += chunkSize) {
    const slice = records.slice(i, i + chunkSize);
    const batch = writeBatch(inst.db);
    const now = serverTimestamp();

    for (const r of slice) {
      const enabledCalculations = normalizeEnabledCalculations(r.enabledCalculations);
      const allowedModules = {
        calc_1: Boolean(enabledCalculations.thermophysics_1),
        calc_2: Boolean(enabledCalculations.thermophysics_2),
        calc_3: Boolean(enabledCalculations.ecology_1),
        calc_4: Boolean(enabledCalculations.ecology_2),
        calc_5: Boolean(enabledCalculations.tgu_1),
      };
      const masterApps = normalizeMasterApps(r.masterApps, r.isMaster, r.subject);
      const isMasterAny = masterApps.length > 0;

      const metaDoc: Record<string, unknown> = {
        keyHash: r.keyHash,
        keyCode: r.keyCode,
        ownerName: r.ownerName || 'Пользователь',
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
        createdBy: user.uid,
        updatedAt: now,
      };
      if (r.telegram) metaDoc.telegram = r.telegram;
      if (r.phone) metaDoc.phone = r.phone;
      if (r.notes) metaDoc.notes = r.notes;

      const stateDoc: Record<string, unknown> = {
        keyHash: r.keyHash,
        scope: r.scope || 'cipher',
        subject: r.subject || 'teplofiz',
        pairId: r.pairId,
        active: r.active !== false,
        activated: Boolean(r.activated),
        locked: Boolean(r.locked),
        rawCipherPreview: r.rawCipherPreview || '',
        isMaster: isMasterAny,
        masterApps,
        enabledCalculations,
        allowedModules,
        autoApproveChangeRequests: Boolean(r.autoApproveChangeRequests),
        adminRevision: r.adminRevision ?? 0,
        createdBy: user.uid,
        updatedAt: now,
      };

      batch.set(doc(inst.db, 'admin_licenses', r.keyHash), metaDoc, { merge: true });
      batch.set(doc(inst.db, 'licenses', r.keyHash), stateDoc, { merge: true });
      uploaded++;
    }

    await batch.commit();
  }

  lastErrors.set(mirrorId, null);
  lastSyncTimes.set(mirrorId, new Date().toISOString());
  dispatchMirrorsChanged();
  return { uploaded };
}

/**
 * Чтение всех лицензий из выбранного зеркала (для импорта в Единый Центр)
 */
export async function pullLicensesFromMirror(mirrorId: string): Promise<ManagedLicenseRecord[]> {
  const target = getMirrorTargets().find((t) => t.id === mirrorId);
  if (!target) throw new Error('Зеркало не найдено.');
  const inst = getOrCreateMirrorInstance(target);
  if (!inst) throw new Error('Эта база уже является основной.');
  const user = inst.auth.currentUser;
  if (!user || !isSignedInAdmin(user)) {
    throw new Error(`Сначала войдите через Google для зеркала «${target.label}».`);
  }

  async function readAll(colName: string): Promise<Map<string, Record<string, unknown>>> {
    const out = new Map<string, Record<string, unknown>>();
    let afterId: string | undefined;
    for (let page = 0; page < 25; page++) {
      const q = afterId
        ? query(collection(inst!.db, colName), orderBy(documentId()), startAfter(afterId), limit(200))
        : query(collection(inst!.db, colName), orderBy(documentId()), limit(200));
      const snap = await getDocs(q);
      snap.docs.forEach((d) => out.set(d.id, d.data()));
      if (snap.docs.length < 200) break;
      afterId = snap.docs[snap.docs.length - 1].id;
    }
    return out;
  }

  const [metaMap, stateMap] = await Promise.all([readAll('admin_licenses'), readAll('licenses')]);
  const hashes = new Set<string>([...metaMap.keys(), ...stateMap.keys()]);
  const list: ManagedLicenseRecord[] = [];

  for (const keyHash of hashes) {
    const meta = metaMap.get(keyHash);
    const state = stateMap.get(keyHash);
    const scope = ((meta?.scope ?? state?.scope ?? 'cipher') as LicenseScope);
    const subject = ((meta?.subject ?? state?.subject ?? 'teplofiz') as LicenseSubject);
    const keyCode = String(meta?.keyCode ?? `${keyHash.slice(0, 12).toUpperCase()}...`);
    const pairId = String(meta?.pairId ?? state?.pairId ?? keyHash.slice(0, 12));
    const enabledCalculations = normalizeEnabledCalculations(
      (state?.enabledCalculations ?? meta?.enabledCalculations) as Partial<EnabledCalculationsMap> | undefined,
      { subject, scope, keyCode, pairId }
    );
    const masterApps = normalizeMasterApps(
      (state?.masterApps ?? meta?.masterApps) as string[] | undefined,
      Boolean(state?.isMaster ?? meta?.isMaster),
      subject
    );

    list.push({
      keyHash,
      keyCode,
      ownerName: String(meta?.ownerName ?? 'Импортированный ключ'),
      telegram: typeof meta?.telegram === 'string' ? meta.telegram : '',
      phone: typeof meta?.phone === 'string' ? meta.phone : '',
      scope,
      subject,
      pairId,
      active: state ? state.active !== false : meta?.active !== false,
      activated: Boolean(state?.activated),
      activatedAt: null,
      locked: Boolean(state?.locked),
      lockedAt: null,
      rawCipherPreview: typeof state?.rawCipherPreview === 'string' ? state.rawCipherPreview : '',
      cipherSnapshot:
        state?.cipherSnapshot && typeof state.cipherSnapshot === 'object'
          ? (state.cipherSnapshot as Record<string, unknown>)
          : null,
      basementOverrides:
        state?.basementOverrides && typeof state.basementOverrides === 'object'
          ? (state.basementOverrides as Record<string, unknown>)
          : null,
      notes: typeof meta?.notes === 'string' ? meta.notes : '',
      isBuiltIn: Boolean(meta?.isBuiltIn),
      archived: Boolean(meta?.archived),
      isMaster: masterApps.length > 0,
      masterApps,
      enabledCalculations,
      adminRevision: typeof state?.adminRevision === 'number' ? state.adminRevision : 0,
      autoApproveChangeRequests: Boolean(
        state?.autoApproveChangeRequests ?? meta?.autoApproveChangeRequests
      ),
      auditLog: Array.isArray(meta?.auditLog)
        ? (meta.auditLog as ManagedLicenseRecord['auditLog'])
        : [],
      source: 'cloud',
    });
  }

  return list;
}

/**
 * Чтение всех заявок (change_requests) из зеркальной/предыдущей базы для переноса
 */
export async function pullChangeRequestsFromMirror(
  mirrorId: string
): Promise<ChangeRequestRecord[]> {
  const target = getMirrorTargets().find((t) => t.id === mirrorId);
  if (!target) throw new Error('Зеркало не найдено.');
  const inst = getOrCreateMirrorInstance(target);
  if (!inst) throw new Error('Эта база уже является основной.');
  const user = inst.auth.currentUser;
  if (!user || !isSignedInAdmin(user)) {
    throw new Error(`Сначала войдите через Google для базы «${target.label}».`);
  }

  const out: ChangeRequestRecord[] = [];
  let afterId: string | undefined;
  for (let page = 0; page < 25; page++) {
    const q = afterId
      ? query(
          collection(inst.db, 'change_requests'),
          orderBy(documentId()),
          startAfter(afterId),
          limit(200)
        )
      : query(collection(inst.db, 'change_requests'), orderBy(documentId()), limit(200));
    const snap = await getDocs(q);
    snap.docs.forEach((d) => {
      out.push(normalizeIncomingChangeRequestDoc(d.id, d.data() as Record<string, unknown>));
    });
    if (snap.docs.length < 200) break;
    afterId = snap.docs[snap.docs.length - 1].id;
  }

  return out;
}

export async function mirrorSingleDelete(db: Firestore, keyHashes: string[]): Promise<void> {
  const batch = writeBatch(db);
  for (const h of keyHashes) {
    batch.delete(doc(db, 'admin_licenses', h));
    batch.delete(doc(db, 'licenses', h));
  }
  await batch.commit();
}

export async function mirrorUpdateRevision(
  db: Firestore,
  keyHash: string,
  metaUpdates: Record<string, unknown>,
  stateUpdates: Record<string, unknown>
): Promise<void> {
  const batch = writeBatch(db);
  const now = serverTimestamp();
  batch.set(doc(db, 'admin_licenses', keyHash), { ...metaUpdates, updatedAt: now }, { merge: true });
  batch.set(
    doc(db, 'licenses', keyHash),
    { ...stateUpdates, adminRevision: increment(1), updatedAt: now },
    { merge: true }
  );
  await batch.commit();
}

export { deleteDoc, setDoc, updateDoc };
