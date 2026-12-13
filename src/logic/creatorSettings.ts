/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Настройки контактов автора / администратора (ФИО, короткое имя, группа, Telegram, вуз)
 * с локальным сохранением, профилями быстрого переключения и синхронизацией через Cloudflare Workers + D1.
 */

import {
  cfAdminFetch,
  cfPublicFetch,
  getConfiguredWorkerUrl,
  isCloudflareAdminAuthenticated,
} from './cloudflareApi';

export interface CreatorContactInfo {
  fullName: string;
  shortName: string;
  groupName: string;
  telegram: string;
  university: string;
}

export interface CreatorContactPreset extends CreatorContactInfo {
  id: string;
  label: string;
  updatedAt: string;
}

export const DEFAULT_CREATOR_CONTACT: CreatorContactInfo = {
  fullName: 'Синькевич Владислав Андреевич',
  shortName: 'Синькевич В. А.',
  groupName: '11004224',
  telegram: '@w_e_r_t_y_1',
  university: 'Белорусский национальный технический университет',
};

const STORAGE_CONTACT_KEY = 'teplofiz_creator_contact_v1';
const STORAGE_PRESETS_KEY = 'teplofiz_creator_presets_v1';
const CONTACT_CHANGE_EVENT = 'teplofiz:creator-contact-changed';

const TELEGRAM_HANDLE_REGEX = /^(?=.*[A-Za-z0-9])[A-Za-z0-9_]{3,64}$/;

export function normalizeTelegramHandle(raw: string): string | null {
  let cleaned = String(raw || '').trim();
  if (!cleaned) return null;

  cleaned = cleaned
    .replace(/^https?:\/\/(www\.)?(t\.me|telegram\.me)\//i, '')
    .replace(/^(www\.)?(t\.me|telegram\.me)\//i, '')
    .replace(/^@+/, '')
    .split(/[/?#]/)[0]
    .trim();

  if (!TELEGRAM_HANDLE_REGEX.test(cleaned)) {
    return null;
  }
  return `@${cleaned}`;
}

export function getSafeTelegramUrl(telegram: string): string {
  const normalized = normalizeTelegramHandle(telegram) ?? DEFAULT_CREATOR_CONTACT.telegram;
  const username = normalized.slice(1);
  return `https://t.me/${encodeURIComponent(username)}`;
}

export function buildShortName(fullName: string): string {
  const parts = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return DEFAULT_CREATOR_CONTACT.shortName;
  if (parts.length === 1) return parts[0].slice(0, 80);
  const surname = parts[0];
  const initials = parts
    .slice(1, 3)
    .map((p) => `${p.charAt(0).toUpperCase()}.`)
    .join(' ');
  return `${surname} ${initials}`.trim().slice(0, 80);
}

export function sanitizeCreatorContact(
  input: Partial<CreatorContactInfo> | null | undefined
): CreatorContactInfo {
  const raw = input ?? {};
  const fullName =
    typeof raw.fullName === 'string' && raw.fullName.trim().length > 0
      ? raw.fullName.trim().slice(0, 140)
      : DEFAULT_CREATOR_CONTACT.fullName;

  const shortName =
    typeof raw.shortName === 'string' && raw.shortName.trim().length > 0
      ? raw.shortName.trim().slice(0, 80)
      : buildShortName(fullName);

  const groupName =
    typeof raw.groupName === 'string'
      ? raw.groupName.trim().slice(0, 40)
      : DEFAULT_CREATOR_CONTACT.groupName;

  const telegram =
    (typeof raw.telegram === 'string' ? normalizeTelegramHandle(raw.telegram) : null) ??
    DEFAULT_CREATOR_CONTACT.telegram;

  const university =
    typeof raw.university === 'string' && raw.university.trim().length > 0
      ? raw.university.trim().slice(0, 200)
      : DEFAULT_CREATOR_CONTACT.university;

  return {
    fullName,
    shortName,
    groupName,
    telegram,
    university,
  };
}

export function validateCreatorContactInput(input: Partial<CreatorContactInfo>): string | null {
  const fullName = String(input.fullName ?? '').trim();
  if (!fullName) return 'Укажите ФИО администратора / автора.';
  if (fullName.length > 140) return 'ФИО не должно превышать 140 символов.';

  const shortName = String(input.shortName ?? '').trim();
  if (shortName.length > 80) return 'Сокращённое имя не должно превышать 80 символов.';

  const groupName = String(input.groupName ?? '').trim();
  if (groupName.length > 40) return 'Номер группы не должен превышать 40 символов.';

  const tg = normalizeTelegramHandle(String(input.telegram ?? ''));
  if (!tg) {
    return 'Укажите корректный Telegram-ник (например, @w_e_r_t_y_1 — от 3 до 64 латинских букв, цифр или _).';
  }

  const university = String(input.university ?? '').trim();
  if (!university) return 'Укажите название учебного заведения.';
  if (university.length > 200) return 'Название вуза не должно превышать 200 символов.';

  return null;
}

function dispatchCreatorContactEvent(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(CONTACT_CHANGE_EVENT));
  } catch {
    // ignore
  }
}

export function getLocalCreatorContact(): CreatorContactInfo {
  if (typeof window === 'undefined') return { ...DEFAULT_CREATOR_CONTACT };
  try {
    const raw = window.localStorage.getItem(STORAGE_CONTACT_KEY);
    if (!raw) return { ...DEFAULT_CREATOR_CONTACT };
    const parsed = JSON.parse(raw) as Partial<CreatorContactInfo>;
    return sanitizeCreatorContact(parsed);
  } catch {
    return { ...DEFAULT_CREATOR_CONTACT };
  }
}

export function saveLocalCreatorContact(info: Partial<CreatorContactInfo>): CreatorContactInfo {
  const sanitized = sanitizeCreatorContact(info);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_CONTACT_KEY, JSON.stringify(sanitized));
    } catch {
      // ignore storage quota errors
    }
  }
  dispatchCreatorContactEvent();
  return sanitized;
}

export function getCreatorContactPresets(): CreatorContactPreset[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item === 'object' && typeof item.id === 'string')
      .map((item) => {
        const clean = sanitizeCreatorContact(item);
        return {
          ...clean,
          id: String(item.id).slice(0, 64),
          label:
            typeof item.label === 'string' && item.label.trim()
              ? item.label.trim().slice(0, 60)
              : `${clean.shortName} (${clean.telegram})`,
          updatedAt:
            typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString(),
        };
      });
  } catch {
    return [];
  }
}

function writePresets(presets: CreatorContactPreset[]): CreatorContactPreset[] {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_PRESETS_KEY, JSON.stringify(presets));
    } catch {
      // ignore
    }
  }
  return presets;
}

export function saveCreatorContactPreset(
  info: Partial<CreatorContactInfo>,
  label?: string
): CreatorContactPreset[] {
  const clean = sanitizeCreatorContact(info);
  const existing = getCreatorContactPresets();
  const cleanLabel =
    label && label.trim()
      ? label.trim().slice(0, 60)
      : `${clean.shortName} (${clean.telegram})`;

  const matchIdx = existing.findIndex(
    (p) => p.telegram.toLowerCase() === clean.telegram.toLowerCase() && p.fullName === clean.fullName
  );
  const nowIso = new Date().toISOString();
  if (matchIdx >= 0) {
    const updated = [...existing];
    updated[matchIdx] = {
      ...updated[matchIdx],
      ...clean,
      label: cleanLabel,
      updatedAt: nowIso,
    };
    return writePresets(updated);
  }

  const id = `preset_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return writePresets([
    {
      ...clean,
      id,
      label: cleanLabel,
      updatedAt: nowIso,
    },
    ...existing.slice(0, 11),
  ]);
}

export function deleteCreatorContactPreset(id: string): CreatorContactPreset[] {
  const existing = getCreatorContactPresets();
  return writePresets(existing.filter((p) => p.id !== id));
}

export function subscribeCreatorContactChanges(cb: (info: CreatorContactInfo) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleCustom = () => cb(getLocalCreatorContact());
  const handleStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_CONTACT_KEY || e.key === null) {
      cb(getLocalCreatorContact());
    }
  };
  window.addEventListener(CONTACT_CHANGE_EVENT, handleCustom);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(CONTACT_CHANGE_EVENT, handleCustom);
    window.removeEventListener('storage', handleStorage);
  };
}

/**
 * Загрузка актуальных контактов автора из Cloudflare Worker (/api/settings/public).
 */
export async function fetchCreatorContactFromCloud(): Promise<CreatorContactInfo | null> {
  const workerUrl = getConfiguredWorkerUrl();
  if (!workerUrl) return null;
  try {
    const res = await cfPublicFetch<{
      creatorContact?: Partial<CreatorContactInfo> | null;
      creator_contact?: Partial<CreatorContactInfo> | null;
    }>('/api/settings/public', { method: 'GET' });
    const rawContact = res.creatorContact || res.creator_contact;
    if (rawContact) {
      return saveLocalCreatorContact(rawContact);
    }
  } catch {
    // ignore transient network failure; keep cached local contact
  }
  return null;
}

/**
 * Автоматическая фоновая синхронизация контактов автора с Cloudflare D1:
 * загружает при монтировании, при фокусе окна, при событии обновления ЕЦУЛ и по интервалу.
 */
export function subscribeCreatorContactAutoRefresh(
  onUpdate?: (info: CreatorContactInfo) => void
): () => void {
  const unsubLocal = onUpdate ? subscribeCreatorContactChanges(onUpdate) : () => {};
  if (typeof window === 'undefined') {
    return unsubLocal;
  }

  let disposed = false;
  const syncNow = () => {
    if (disposed) return;
    void fetchCreatorContactFromCloud();
  };

  syncNow();
  const handleFocus = () => syncNow();
  const handleHubRefresh = () => syncNow();

  window.addEventListener('focus', handleFocus);
  window.addEventListener('cf_hub_admin_data_refresh', handleHubRefresh);
  const timerId = window.setInterval(syncNow, 30000);

  return () => {
    disposed = true;
    window.removeEventListener('focus', handleFocus);
    window.removeEventListener('cf_hub_admin_data_refresh', handleHubRefresh);
    window.clearInterval(timerId);
    unsubLocal();
  };
}

export interface SaveCreatorContactResult {
  contact: CreatorContactInfo;
  cloudSynced: boolean;
  cloudError?: string;
}

/**
 * Сохраняет контакты автора локально и синхронизирует с Cloudflare D1.
 */
export async function saveCreatorContactWithSync(
  input: Partial<CreatorContactInfo>
): Promise<SaveCreatorContactResult> {
  const contact = saveLocalCreatorContact(input);

  if (getConfiguredWorkerUrl() && isCloudflareAdminAuthenticated()) {
    try {
      await cfAdminFetch('/api/admin/settings/creator_contact', {
        method: 'PUT',
        body: JSON.stringify(contact),
      });
      return { contact, cloudSynced: true };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Сохранено локально, но не удалось синхронизировать с Cloudflare D1.';
      return { contact, cloudSynced: false, cloudError: msg };
    }
  }

  return {
    contact,
    cloudSynced: false,
    cloudError: 'Выполните вход администратора Cloudflare D1 для облачной синхронизации.',
  };
}
