/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Сервис заявок на изменение расчётов (change_requests):
 * - Real-time синхронизация с Firebase Firestore и локальный fallback
 * - Курсорная пагинация без среза на 200 записей
 * - Фильтрация по appId (приложение-источник), статусам (pending/approved/rejected)
 * - Одобрение/отклонение с комментарием администратора (adminNote)
 */

import {
  collection,
  doc,
  documentId,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  updateDoc,
  deleteDoc,
  setDoc,
  writeBatch,
  Timestamp,
} from 'firebase/firestore';
import { db, auth, isSignedInAdmin, OperationType, handleFirestoreError } from '../firebase';
import {
  ChangeableFieldPreset,
  ChangeRequestItem,
  ChangeRequestRecord,
  ChangeRequestStatus,
} from '../types/licensing';
import { validateLicenseContacts } from './contacts';

export const CHANGEABLE_FIELD_PRESETS: Record<string, ChangeableFieldPreset[]> = {
  thermophysics: [
    { key: 'cipher', label: 'Шифр задания (вся строка)', placeholder: 'Например: Ж1-Г1-5-С1-П1-ПТП1-У1-О1' },
    { key: 'buildingTypeId', label: 'Тип здания (Ж / Общ / Пр)', placeholder: 'Выберите тип здания' },
    { key: 'cityCode', label: 'Город (Г1–Г129)', placeholder: 'Выберите город' },
    { key: 'floorsCount', label: 'Этажность (1–24)', placeholder: 'Выберите этажность' },
    { key: 'wallCode', label: 'Наружная стена (С1–С30)', placeholder: 'Выберите вариант стены' },
    { key: 'roofCode', label: 'Покрытие / кровля (П1–П30)', placeholder: 'Выберите вариант покрытия' },
    { key: 'basementCode', label: 'Перекрытие над подвалом (ПТП1–ПТП20)', placeholder: 'Выберите перекрытие' },
    { key: 'insulationCode', label: 'Утеплитель (У1–У50)', placeholder: 'Выберите утеплитель' },
    { key: 'windowCode', label: 'Окна (О1–О44)', placeholder: 'Выберите оконный блок' },
    { key: 'permissions', label: 'Права на расчёты (ТФ-1 / ТФ-2)', placeholder: 'Открыть Подвал / Шифр' },
    { key: 'unlock', label: 'Сброс фиксации варианта', placeholder: 'Снять фиксацию (разблокировать)' },
    { key: 'custom', label: 'Предложить своё изменение...', placeholder: 'Укажите параметр и желаемое значение' },
  ],
  ecology: [
    { key: 'cityId', label: 'Город / населённый пункт', placeholder: 'Выберите город' },
    { key: 'fuelId', label: 'Вид топлива', placeholder: 'Выберите топливо' },
    { key: 'furnaceId', label: 'Тип топки / горелки', placeholder: 'Выберите топку' },
    { key: 'collectorId', label: 'Золоуловитель / очистка газов', placeholder: 'Выберите установку очистки' },
    { key: 'zoneId', label: 'Зона загрязнения (δ)', placeholder: 'Выберите зону' },
    { key: 'currencyUnit', label: 'Валюта экономического расчёта', placeholder: 'Выберите валюту' },
    { key: 'permissions', label: 'Права на расчёты (ЭКО-1 / ЭКО-2)', placeholder: 'Открыть Выбросы / Рассеивание' },
    { key: 'unlock', label: 'Сброс фиксации варианта', placeholder: 'Снять фиксацию (разблокировать)' },
    { key: 'custom', label: 'Предложить своё изменение...', placeholder: 'Укажите параметр и желаемое значение' },
  ],
  tgu: [
    { key: 'fuelCode', label: 'Шифр топлива (00–46)', placeholder: 'Например: 31 — Природный газ' },
    { key: 'boilerId', label: 'Котлоагрегат', placeholder: 'Например: ДКВР-10-13' },
    { key: 'loadRatio', label: 'Коэффициент нагрузки β', placeholder: 'Например: 0.95' },
    { key: 'exitGasTempC', label: 'Температура уходящих газов ϑух', placeholder: 'Например: 140 °C' },
    { key: 'economizerPipeLengthMm', label: 'Длина труб экономайзера', placeholder: 'Выберите длину труб' },
    { key: 'economizerPipesPerRow', label: 'Число труб в ряду экономайзера', placeholder: 'Выберите количество труб' },
    { key: 'permissions', label: 'Права на расчёты (ТГУ)', placeholder: 'Открыть доступ к ТГУ' },
    { key: 'unlock', label: 'Сброс фиксации варианта', placeholder: 'Снять фиксацию (разблокировать)' },
    { key: 'custom', label: 'Предложить своё изменение...', placeholder: 'Укажите параметр и желаемое значение' },
  ],
};

export function formatChangeRequestSummaryText(req: ChangeRequestRecord): string {
  const lines: string[] = [
    `Заявка на изменение (${req.appId})`,
    `ID: ${req.id}`,
    `От: ${req.requesterName}`,
  ];
  if (req.keyPreview) lines.push(`Ключ: ${req.keyPreview}`);
  if (req.telegram) lines.push(`Telegram: ${req.telegram}`);
  if (req.phone) lines.push(`Телефон: ${req.phone}`);
  if (req.requestedChanges && req.requestedChanges.length > 0) {
    lines.push('Изменения:');
    for (const item of req.requestedChanges) {
      lines.push(
        `- ${item.fieldLabel}: ${item.currentValue ? `${item.currentValue} -> ` : ''}${item.targetValue}`
      );
    }
  }
  if (req.message) lines.push(`Комментарий: ${req.message}`);
  return lines.join('\n');
}

const CHANGE_REQUESTS_COL = 'change_requests';
const LOCAL_REQUESTS_KEY = 'unified_local_change_requests_v2';
const REQUESTS_CHANGE_EVENT = 'unified_change_requests_changed_v2';
const FIRESTORE_PAGE_SIZE = 200;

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

function dispatchChangeRequestEvent(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(REQUESTS_CHANGE_EVENT));
  } catch {
    // ignore
  }
}

function tsToIso(val?: Timestamp | null): string {
  if (!val) return new Date().toISOString();
  if (typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  return String(val);
}

export function normalizeChangeRequestStatus(rawStatus: unknown): ChangeRequestStatus {
  if (rawStatus === 'approved' || rawStatus === 'resolved') return 'approved';
  if (rawStatus === 'rejected') return 'rejected';
  return 'pending';
}

export function normalizeIncomingChangeRequestDoc(
  id: string,
  raw: Record<string, unknown>
): ChangeRequestRecord {
  const rawContact = typeof raw.requesterContact === 'string' ? raw.requesterContact.trim() : '';
  const looksLikeTg = rawContact.startsWith('@') || rawContact.toLowerCase().includes('t.me/');
  const telegram =
    (typeof raw.telegram === 'string' && raw.telegram.trim()) ||
    (looksLikeTg ? rawContact : '');
  const phone =
    (typeof raw.phone === 'string' && raw.phone.trim()) ||
    (!looksLikeTg && rawContact ? rawContact : '');

  const requestedChanges: ChangeRequestItem[] = [];
  if (Array.isArray(raw.requestedChanges)) {
    for (const item of raw.requestedChanges) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      requestedChanges.push({
        fieldKey: typeof obj.fieldKey === 'string' ? obj.fieldKey : 'custom',
        fieldLabel: typeof obj.fieldLabel === 'string' ? obj.fieldLabel : 'Параметр',
        currentValue: typeof obj.currentValue === 'string' ? obj.currentValue : '',
        targetValue:
          typeof obj.targetValue === 'string'
            ? obj.targetValue
            : typeof obj.requestedValue === 'string'
            ? obj.requestedValue
            : '',
        ...(obj.isCustomProposal === true ? { isCustomProposal: true } : {}),
      });
    }
  } else if (Array.isArray(raw.changes)) {
    for (const item of raw.changes) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      requestedChanges.push({
        fieldKey: typeof obj.fieldKey === 'string' ? obj.fieldKey : 'custom',
        fieldLabel: typeof obj.fieldLabel === 'string' ? obj.fieldLabel : 'Параметр',
        currentValue: typeof obj.currentValue === 'string' ? obj.currentValue : '',
        targetValue:
          typeof obj.requestedValue === 'string'
            ? obj.requestedValue
            : typeof obj.targetValue === 'string'
            ? obj.targetValue
            : '',
        ...(obj.isCustomProposal === true ? { isCustomProposal: true } : {}),
      });
    }
  }

  const keyHash = typeof raw.keyHash === 'string' && raw.keyHash ? raw.keyHash : null;
  const keyPreview =
    (typeof raw.keyPreview === 'string' && raw.keyPreview.trim()) ||
    (keyHash ? `Ключ ${keyHash.slice(0, 8).toUpperCase()}…` : null);

  const rawAppId = typeof raw.appId === 'string' && raw.appId.trim() ? raw.appId.trim() : 'thermophysics';

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : id,
    appId: rawAppId,
    requesterName:
      (typeof raw.requesterName === 'string' && raw.requesterName.trim()) || 'Пользователь',
    telegram,
    phone,
    keyHash,
    keyPreview,
    message:
      (typeof raw.message === 'string' && raw.message) ||
      (typeof raw.comment === 'string' && raw.comment) ||
      '',
    requestedCalculations: Array.isArray(raw.requestedCalculations)
      ? raw.requestedCalculations.filter((x): x is string => typeof x === 'string')
      : [],
    requestedChanges,
    status: normalizeChangeRequestStatus(raw.status),
    adminNote:
      (typeof raw.adminNote === 'string' && raw.adminNote) ||
      (typeof raw.adminComment === 'string' && raw.adminComment) ||
      '',
    reviewedAt: raw.reviewedAt
      ? tsToIso(raw.reviewedAt as Timestamp | null)
      : raw.resolvedAt
      ? tsToIso(raw.resolvedAt as Timestamp | null)
      : null,
    reviewedBy:
      (typeof raw.reviewedBy === 'string' && raw.reviewedBy) ||
      (typeof raw.resolvedBy === 'string' && raw.resolvedBy) ||
      null,
    autoApproved: Boolean(raw.autoApproved) || raw.reviewedBy === 'auto_approve',
    createdAt: tsToIso(raw.createdAt as Timestamp | null),
    updatedAt: tsToIso(raw.updatedAt as Timestamp | null),
    source: 'cloud',
  };
}

/**
 * Чтение локальных заявок
 */
export function getLocalChangeRequests(): ChangeRequestRecord[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(LOCAL_REQUESTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ChangeRequestRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocalChangeRequests(list: ChangeRequestRecord[]): void {
  const storage = getSafeStorage();
  if (!storage) return;
  storage.setItem(LOCAL_REQUESTS_KEY, JSON.stringify(list));
  dispatchChangeRequestEvent();
}

export function subscribeLocalChangeRequests(
  callback: (list: ChangeRequestRecord[]) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => callback(getLocalChangeRequests());
  window.addEventListener(REQUESTS_CHANGE_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(REQUESTS_CHANGE_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

/**
 * Отправка новой заявки (клиентская операция)
 */
export async function submitChangeRequest(params: {
  appId: string;
  requesterName: string;
  telegram?: string;
  phone?: string;
  keyHash?: string | null;
  keyPreview?: string | null;
  message?: string;
  requestedCalculations?: string[];
  requestedChanges?: ChangeRequestItem[];
}): Promise<ChangeRequestRecord> {
  const cleanName = params.requesterName.trim().slice(0, 120);
  if (!cleanName) throw new Error('Укажите ваше имя или ФИО.');

  const contactsCheck = validateLicenseContacts({
    telegram: params.telegram,
    phone: params.phone,
  });
  if (!contactsCheck.ok) {
    throw new Error(contactsCheck.error || 'Проверьте формат контактов.');
  }

  const id = `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();

  const record: ChangeRequestRecord = {
    id,
    appId: params.appId || 'thermophysics',
    requesterName: cleanName,
    telegram: contactsCheck.telegram || '',
    phone: contactsCheck.phone || '',
    keyHash: params.keyHash || null,
    keyPreview: params.keyPreview || null,
    message: (params.message || '').trim().slice(0, 1000),
    requestedCalculations: params.requestedCalculations || [],
    requestedChanges: params.requestedChanges || [],
    status: 'pending',
    createdAt: now,
    updatedAt: now,
    source: db ? 'cloud' : 'local',
  };

  // Локальное сохранение
  const localList = getLocalChangeRequests();
  writeLocalChangeRequests([record, ...localList]);

  // Облачное сохранение в Firestore (если есть соединение)
  if (db) {
    try {
      await setDoc(doc(db, CHANGE_REQUESTS_COL, id), {
        id,
        appId: record.appId,
        requesterName: record.requesterName,
        telegram: record.telegram,
        phone: record.phone,
        keyHash: record.keyHash,
        keyPreview: record.keyPreview,
        message: record.message,
        requestedCalculations: record.requestedCalculations,
        requestedChanges: record.requestedChanges,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      console.warn('Не удалось отправить заявку в Firestore, сохранена локально:', err);
    }
  }

  return record;
}

/**
 * Курсорная пагинация для полной загрузки заявок (> 200 записей)
 */
export function subscribeAdminChangeRequestsCloud(
  onData: (records: ChangeRequestRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  if (!db || !auth || !isSignedInAdmin(auth.currentUser)) {
    onError(new Error('Требуется вход администратора через Google для загрузки заявок из Firestore.'));
    return () => {};
  }

  const database = db;
  let disposed = false;

  interface PageBucket {
    cursorKey?: string;
    docs: Map<string, ChangeRequestRecord>;
    unsub?: () => void;
  }

  const pages: PageBucket[] = [];
  let loadedPage0 = false;

  const emitMerged = () => {
    if (disposed || !loadedPage0) return;
    const merged = new Map<string, ChangeRequestRecord>();
    for (const p of pages) {
      for (const [k, v] of p.docs.entries()) {
        merged.set(k, v);
      }
    }
    const list = Array.from(merged.values()).sort((a, b) => {
      const ta = Date.parse(a.createdAt || '');
      const tb = Date.parse(b.createdAt || '');
      return tb - ta;
    });
    onData(list);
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
      docs: new Map<string, ChangeRequestRecord>(),
    };
    pages[pageIndex] = bucket;

    const q = afterId
      ? query(
          collection(database, CHANGE_REQUESTS_COL),
          orderBy(documentId()),
          startAfter(afterId),
          limit(FIRESTORE_PAGE_SIZE)
        )
      : query(
          collection(database, CHANGE_REQUESTS_COL),
          orderBy(documentId()),
          limit(FIRESTORE_PAGE_SIZE)
        );

    bucket.unsub = onSnapshot(
      q,
      (snap) => {
        if (disposed) return;
        bucket.docs.clear();
        snap.docs.forEach((d) => {
          const rec = normalizeIncomingChangeRequestDoc(
            d.id,
            d.data() as Record<string, unknown>
          );
          bucket.docs.set(d.id, rec);
        });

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
          handleFirestoreError(error, OperationType.LIST, CHANGE_REQUESTS_COL);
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
 * Обновление статуса заявки (Одобрение / Отклонение) администратором
 */
export async function updateChangeRequestStatus(
  requestId: string,
  status: ChangeRequestStatus,
  adminNote = '',
  options?: { reviewedBy?: string; autoApproved?: boolean }
): Promise<void> {
  if (!db || !auth || !isSignedInAdmin(auth.currentUser)) {
    throw new Error('Для управления заявками выполните вход администратора через Google.');
  }

  const reviewer =
    options?.reviewedBy || auth.currentUser?.email || auth.currentUser?.uid || 'admin';
  const isAuto = Boolean(options?.autoApproved);
  const cleanAdminNote = adminNote.trim().slice(0, 500);

  try {
    await updateDoc(doc(db, CHANGE_REQUESTS_COL, requestId), {
      status,
      adminNote: cleanAdminNote,
      adminComment: cleanAdminNote,
      reviewedAt: serverTimestamp(),
      resolvedAt: serverTimestamp(),
      reviewedBy: reviewer,
      resolvedBy: reviewer,
      autoApproved: isAuto,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${CHANGE_REQUESTS_COL}/${requestId}`);
  }
}

/**
 * Удаление заявки администратором
 */
export async function deleteChangeRequest(requestId: string): Promise<void> {
  if (!db || !auth || !isSignedInAdmin(auth.currentUser)) {
    throw new Error('Для удаления заявок выполните вход администратора через Google.');
  }
  try {
    await deleteDoc(doc(db, CHANGE_REQUESTS_COL, requestId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${CHANGE_REQUESTS_COL}/${requestId}`);
  }
}

/**
 * Миграция массива заявок в активную облачную базу Firestore
 */
export async function importChangeRequestsIntoPrimaryCloud(
  records: ChangeRequestRecord[]
): Promise<{ imported: number }> {
  if (!db || !auth || !isSignedInAdmin(auth.currentUser)) {
    throw new Error('Для импорта заявок выполните вход администратора через Google.');
  }
  if (records.length === 0) return { imported: 0 };

  let imported = 0;
  const chunkSize = 150;
  for (let i = 0; i < records.length; i += chunkSize) {
    const slice = records.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    const now = serverTimestamp();

    for (const r of slice) {
      const safeId = (r.id || '').replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
      if (!safeId) continue;
      batch.set(
        doc(db, CHANGE_REQUESTS_COL, safeId),
        {
          id: safeId,
          appId: (r.appId || 'thermophysics').slice(0, 80),
          requesterName: (r.requesterName || 'Пользователь').slice(0, 120),
          telegram: (r.telegram || '').slice(0, 80),
          phone: (r.phone || '').slice(0, 40),
          keyHash: r.keyHash || null,
          keyPreview: r.keyPreview ? r.keyPreview.slice(0, 64) : null,
          message: (r.message || '').slice(0, 1000),
          requestedCalculations: Array.isArray(r.requestedCalculations) ? r.requestedCalculations : [],
          requestedChanges: Array.isArray(r.requestedChanges) ? r.requestedChanges : [],
          status: normalizeChangeRequestStatus(r.status),
          adminNote: (r.adminNote || '').slice(0, 500),
          reviewedBy: r.reviewedBy || null,
          autoApproved: Boolean(r.autoApproved),
          updatedAt: now,
        },
        { merge: true }
      );
      imported++;
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, CHANGE_REQUESTS_COL);
    }
  }

  return { imported };
}
