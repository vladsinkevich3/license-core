/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Валидация и нормализация контактов пользователей (Telegram, телефон)
 */

const TELEGRAM_HANDLE_REGEX = /^(?=.*[A-Za-z0-9])[A-Za-z0-9_]{3,64}$/;

export function normalizeLicenseTelegram(raw?: string | null): string | null {
  if (!raw) return null;
  let cleaned = String(raw).trim();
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

export function getSafeLicenseTelegramUrl(telegram?: string | null): string | null {
  const normalized = normalizeLicenseTelegram(telegram);
  if (!normalized) return null;
  const username = normalized.slice(1);
  return `https://t.me/${encodeURIComponent(username)}`;
}

export function normalizeLicensePhone(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  // Убираем пробелы, тире и скобки для проверки цифр
  const digitsOnly = trimmed.replace(/[\s\-()]/g, '');
  if (!/^\+?[0-9]{7,16}$/.test(digitsOnly)) {
    return null;
  }
  return trimmed;
}

export function getSafeTelHref(phone?: string | null): string | null {
  if (!phone) return null;
  const cleaned = phone.replace(/[\s\-()]/g, '');
  if (!cleaned) return null;
  return `tel:${cleaned}`;
}

export function validateLicenseContacts(input: {
  telegram?: string;
  phone?: string;
}): { ok: boolean; telegram?: string; phone?: string; error?: string } {
  let cleanTg: string | undefined;
  if (input.telegram && input.telegram.trim()) {
    const norm = normalizeLicenseTelegram(input.telegram);
    if (!norm) {
      return {
        ok: false,
        error:
          'Некорректный Telegram (укажите @username или t.me/username, от 3 до 64 символов).',
      };
    }
    cleanTg = norm;
  }

  let cleanPhone: string | undefined;
  if (input.phone && input.phone.trim()) {
    const normPhone = normalizeLicensePhone(input.phone);
    if (!normPhone) {
      return {
        ok: false,
        error: 'Некорректный номер телефона (укажите от 7 до 16 цифр, например +375 29 123-45-67).',
      };
    }
    cleanPhone = normPhone;
  }

  return {
    ok: true,
    telegram: cleanTg || '',
    phone: cleanPhone || '',
  };
}
