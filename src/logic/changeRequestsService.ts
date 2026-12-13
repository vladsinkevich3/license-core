/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Сервис заявок на изменение расчётов (change_requests) на базе Cloudflare Workers + D1.
 */

import {
  ChangeableFieldPreset,
  ChangeRequestItem,
  ChangeRequestRecord,
  ChangeRequestStatus,
} from '../types/licensing';
import { validateLicenseContacts } from './contacts';
import {
  cfPublicFetch,
  getConfiguredWorkerUrl,
  triggerCloudflareDataRefresh,
} from './cloudflareApi';
import { applyChangeRequestToLicense } from './applyChangeRequest';
import { appIdToLegacySubject } from './appRegistry';
import {
  getAllLocalManagedLicenses,
  saveCalculationSlotLocally,
  updateLocalLicenseCalculationParams,
  updateLocalLicenseCalculations,
} from './licenseCore';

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
    { key: 'floorArea', label: 'Подвал: площадь пола Fпол (м²)', placeholder: 'Например: 336.4' },
    { key: 'basementHeight', label: 'Подвал: высота Hпод (м)', placeholder: 'Например: 1.8' },
    { key: 'R_plinth', label: 'Подвал: термическое сопротивление цоколя Rцок', placeholder: 'Например: 2.5' },
    { key: 'airExchangeRate', label: 'Подвал: кратность воздухообмена nа (ч⁻¹)', placeholder: 'Например: 0.5' },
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

const LOCAL_REQUESTS_KEY = 'unified_local_change_requests_v2';
const REQUESTS_CHANGE_EVENT = 'unified_change_requests_changed_v2';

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

function rawTimestampToIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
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
    scope: typeof raw.scope === 'string' ? raw.scope : undefined,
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
      ? rawTimestampToIso(raw.reviewedAt)
      : raw.resolvedAt
      ? rawTimestampToIso(raw.resolvedAt)
      : null,
    reviewedBy:
      (typeof raw.reviewedBy === 'string' && raw.reviewedBy) ||
      (typeof raw.resolvedBy === 'string' && raw.resolvedBy) ||
      null,
    autoApproved: Boolean(raw.autoApproved) || raw.reviewedBy === 'auto_approve',
    createdAt: rawTimestampToIso(raw.createdAt),
    updatedAt: rawTimestampToIso(raw.updatedAt),
    source: 'cloud',
  };
}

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
 * Отправка новой заявки в Cloudflare Workers + D1 и локальный кэш.
 */
export async function submitChangeRequest(params: {
  appId: string;
  scope?: string;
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
  const workerUrl = getConfiguredWorkerUrl();

  let record: ChangeRequestRecord = {
    id,
    appId: params.appId || 'thermophysics',
    scope: params.scope || 'cipher',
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
    source: workerUrl ? 'cloud' : 'local',
  };

  if (workerUrl) {
    try {
      const res = await cfPublicFetch<{
        ok?: boolean;
        status?: ChangeRequestStatus;
        autoApproved?: boolean;
        adminNote?: string;
        record?: Record<string, unknown>;
      }>('/api/change-requests', {
        method: 'POST',
        body: JSON.stringify({
          id,
          appId: record.appId,
          scope: record.scope,
          requesterName: record.requesterName,
          telegram: record.telegram,
          phone: record.phone,
          keyHash: record.keyHash,
          keyPreview: record.keyPreview,
          message: record.message,
          requestedCalculations: record.requestedCalculations,
          requestedChanges: record.requestedChanges,
        }),
      });
      if (res.record) {
        record = normalizeIncomingChangeRequestDoc(id, res.record);
      } else if (res.status) {
        record = {
          ...record,
          status: normalizeChangeRequestStatus(res.status),
          autoApproved: Boolean(res.autoApproved),
          adminNote: res.adminNote || '',
          source: 'cloud',
        };
      }
      triggerCloudflareDataRefresh();
    } catch (err) {
      console.warn('Ошибка отправки заявки в Cloudflare Worker:', err);
      throw err instanceof Error
        ? err
        : new Error('Не удалось отправить заявку на сервер ЕЦУЛ.');
    }
  } else if (record.keyHash) {
    const matched = getAllLocalManagedLicenses().find((l) => l.keyHash === record.keyHash);
    const changes = record.requestedChanges || [];
    const hasCustomProposal = changes.some(
      (c) =>
        c.isCustomProposal ||
        c.fieldKey === 'custom' ||
        (c.fieldLabel || '').toLowerCase().includes('своё предложение') ||
        (c.fieldLabel || '').toLowerCase().includes('свое предложение')
    );
    if (
      matched &&
      matched.active &&
      matched.autoApproveChangeRequests &&
      !hasCustomProposal &&
      (changes.length > 0 || (record.requestedCalculations?.length || 0) > 0)
    ) {
      const patch = applyChangeRequestToLicense(matched, record, {
        isAutoApprove: true,
        nowIso: now,
        author: 'auto_approve',
      });
      updateLocalLicenseCalculationParams(matched.keyHash, {
        calcKey: patch.targetCalcKey,
        calculationStates: patch.calculationStates,
        rawCipherPreview: patch.slotPreview,
        cipherSnapshot:
          patch.targetCalcKey !== 'thermophysics_2' && patch.targetCalcKey !== 'ecology_2'
            ? patch.slotSnapshot
            : undefined,
        basementOverrides:
          patch.targetCalcKey === 'thermophysics_2' || patch.targetCalcKey === 'ecology_2'
            ? patch.slotSnapshot
            : undefined,
        locked: patch.slotLocked,
        actionLabel: patch.auditEntry.action,
        details: patch.auditEntry.details,
      });
      if (patch.appliedDetails.some((d) => d.startsWith('Доступ к расчётам:'))) {
        updateLocalLicenseCalculations(matched.keyHash, patch.enabledCalculations);
      }
      const nextSlot = patch.calculationStates[patch.targetCalcKey];
      if (nextSlot) {
        saveCalculationSlotLocally(
          appIdToLegacySubject(record.appId),
          patch.targetCalcKey,
          nextSlot,
          { keyHash: matched.keyHash, lastAppId: record.appId }
        );
      }
      record = {
        ...record,
        status: 'approved',
        autoApproved: true,
        reviewedAt: now,
        reviewedBy: 'auto_approve',
        adminNote: 'Автоматический ответ: заявка одобрена автоматически и применена к расчёту.',
      };
    }
  }

  const localList = getLocalChangeRequests().filter((r) => r.id !== record.id);
  writeLocalChangeRequests([record, ...localList]);

  return record;
}

/**
 * Загрузка истории заявок конкретного пользователя по keyHash из Cloudflare D1.
 */
export async function fetchMyChangeRequestsCloud(
  keyHash: string
): Promise<ChangeRequestRecord[]> {
  if (!keyHash || !getConfiguredWorkerUrl()) {
    return getLocalChangeRequests().filter((r) => !keyHash || r.keyHash === keyHash);
  }
  try {
    const res = await cfPublicFetch<{ requests?: Record<string, unknown>[] }>(
      `/api/change-requests?keyHash=${encodeURIComponent(keyHash)}`,
      { method: 'GET' }
    );
    const list = Array.isArray(res.requests)
      ? res.requests.map((r, i) =>
          normalizeIncomingChangeRequestDoc(typeof r.id === 'string' && r.id ? r.id : `req_${i}`, r)
        )
      : [];
    return list;
  } catch {
    return getLocalChangeRequests().filter((r) => r.keyHash === keyHash);
  }
}
