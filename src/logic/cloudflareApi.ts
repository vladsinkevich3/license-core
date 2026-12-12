/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Клиентский слой подключения к Cloudflare Workers + D1 и управления сессией администратора.
 * Безопасность: сессионный Bearer-токен удерживается исключительно в оперативной памяти вкладки.
 */

export interface CentralHubConfig {
  provider?: 'cloudflare-d1' | string;
  workerUrl?: string;
  hybridLegacySupport?: boolean;
}

export interface CloudflareHealthStatus {
  configured: boolean;
  ok: boolean;
  status: 'unconfigured' | 'checking' | 'connected' | 'needs_setup' | 'offline' | 'error';
  workerUrl: string;
  needsSetup: boolean;
  schemaReady: boolean;
  version?: string;
  message: string;
}

export interface CloudflareAdminSession {
  token: string;
  expiresAt: string;
}

const WORKER_URL_STORAGE_KEY = 'unified_license_cf_worker_url_v1';
const CF_CONFIG_EVENT = 'unified_license_cf_config_changed_v1';
const CF_AUTH_EVENT = 'unified_license_cf_auth_changed_v1';
const CF_DATA_REFRESH_EVENT = 'unified_license_cf_data_refresh_v1';

// Сессионный токен администратора хранится ТОЛЬКО в оперативной памяти (RAM)
let memorySession: CloudflareAdminSession | null = null;
let configRevision = 0;
let lastHealth: CloudflareHealthStatus = {
  configured: false,
  ok: false,
  status: 'unconfigured',
  workerUrl: '',
  needsSetup: false,
  schemaReady: false,
  message: 'Укажите URL вашего Cloudflare Worker в настройках.',
};

function dispatchCfEvent(name: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(name));
  } catch {
    // ignore
  }
}

export function normalizeWorkerUrl(raw: string): string {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Укажите корректный URL Cloudflare Worker (например, https://license-core-api.name.workers.dev).');
  }
  const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !(isLocal && parsed.protocol === 'http:')) {
    throw new Error('URL Worker должен начинаться с https:// (http:// допускается только для localhost).');
  }
  return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
}

export function getBundledCentralHubConfig(): CentralHubConfig | null {
  try {
    const modules = import.meta.glob<{ default?: CentralHubConfig } & CentralHubConfig>(
      ['../central-hub-config.json', '/central-hub-config.json', '../../central-hub-config.json'],
      { eager: true }
    );
    const mod = Object.values(modules)[0];
    const cfg = (mod && 'default' in mod && mod.default ? mod.default : mod) as
      | CentralHubConfig
      | undefined;
    if (cfg && typeof cfg === 'object') {
      return { ...cfg };
    }
  } catch {
    // ignore in non-Vite runtimes
  }
  return null;
}

export function getConfiguredWorkerUrl(): string {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const saved = window.localStorage.getItem(WORKER_URL_STORAGE_KEY);
      if (saved && saved.trim()) {
        return normalizeWorkerUrl(saved);
      }
    } catch {
      // ignore invalid saved value
    }
  }

  const bundled = getBundledCentralHubConfig();
  if (bundled?.workerUrl && bundled.workerUrl.trim()) {
    try {
      return normalizeWorkerUrl(bundled.workerUrl);
    } catch {
      // ignore
    }
  }

  try {
    const env = import.meta.env as Record<string, string | undefined> | undefined;
    const envUrl = env?.VITE_CLOUDFLARE_WORKER_URL;
    if (envUrl && envUrl.trim()) {
      return normalizeWorkerUrl(envUrl);
    }
  } catch {
    // ignore
  }

  return '';
}

export function hasCustomWorkerUrlOverride(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    return Boolean(window.localStorage.getItem(WORKER_URL_STORAGE_KEY));
  } catch {
    return false;
  }
}

export function saveWorkerUrl(rawUrl: string): string {
  const normalized = normalizeWorkerUrl(rawUrl);
  if (!normalized) {
    throw new Error('Введите URL Cloudflare Worker.');
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(WORKER_URL_STORAGE_KEY, normalized);
  }
  memorySession = null;
  configRevision += 1;
  lastHealth = {
    configured: true,
    ok: false,
    status: 'checking',
    workerUrl: normalized,
    needsSetup: false,
    schemaReady: false,
    message: 'Проверка подключения к Cloudflare Worker...',
  };
  dispatchCfEvent(CF_CONFIG_EVENT);
  dispatchCfEvent(CF_AUTH_EVENT);
  return normalized;
}

export function resetWorkerUrlOverride(): string {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(WORKER_URL_STORAGE_KEY);
  }
  memorySession = null;
  configRevision += 1;
  const fallback = getConfiguredWorkerUrl();
  lastHealth = {
    configured: Boolean(fallback),
    ok: false,
    status: fallback ? 'checking' : 'unconfigured',
    workerUrl: fallback,
    needsSetup: false,
    schemaReady: false,
    message: fallback
      ? 'Восстановлен URL из проектной конфигурации.'
      : 'URL Cloudflare Worker сброшен.',
  };
  dispatchCfEvent(CF_CONFIG_EVENT);
  dispatchCfEvent(CF_AUTH_EVENT);
  return fallback;
}

export function getCloudflareConfigRevision(): number {
  return configRevision;
}

export function getCloudflareAdminSession(): CloudflareAdminSession | null {
  if (!memorySession) return null;
  if (Date.parse(memorySession.expiresAt) <= Date.now()) {
    memorySession = null;
    dispatchCfEvent(CF_AUTH_EVENT);
    return null;
  }
  return memorySession;
}

export function getCloudflareAdminToken(): string | null {
  return getCloudflareAdminSession()?.token ?? null;
}

export function isCloudflareAdminAuthenticated(): boolean {
  return Boolean(getCloudflareAdminSession()?.token && getConfiguredWorkerUrl());
}

export function logoutCloudflareAdmin(): void {
  memorySession = null;
  dispatchCfEvent(CF_AUTH_EVENT);
}

export function subscribeCloudflareConfigChanges(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === WORKER_URL_STORAGE_KEY || e.key === null) cb();
  };
  window.addEventListener(CF_CONFIG_EVENT, cb);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CF_CONFIG_EVENT, cb);
    window.removeEventListener('storage', onStorage);
  };
}

export function subscribeCloudflareAuthChanges(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(CF_AUTH_EVENT, cb);
  return () => window.removeEventListener(CF_AUTH_EVENT, cb);
}

export function triggerCloudflareDataRefresh(): void {
  dispatchCfEvent(CF_DATA_REFRESH_EVENT);
}

export function subscribeCloudflareDataRefresh(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(CF_DATA_REFRESH_EVENT, cb);
  return () => window.removeEventListener(CF_DATA_REFRESH_EVENT, cb);
}

export function getLastCloudflareHealth(): CloudflareHealthStatus {
  const url = getConfiguredWorkerUrl();
  if (!url) {
    return {
      configured: false,
      ok: false,
      status: 'unconfigured',
      workerUrl: '',
      needsSetup: false,
      schemaReady: false,
      message: 'Cloudflare Worker не настроен. Откройте мастер настройки и укажите URL Worker.',
    };
  }
  return { ...lastHealth, workerUrl: url, configured: true };
}

export async function cfPublicFetch<T>(
  path: string,
  init?: RequestInit,
  explicitWorkerUrl?: string
): Promise<T> {
  const baseUrl = explicitWorkerUrl ? normalizeWorkerUrl(explicitWorkerUrl) : getConfiguredWorkerUrl();
  if (!baseUrl) {
    throw new Error('URL Cloudflare Worker не настроен.');
  }
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  let res: Response;
  try {
    res = await fetch(`${baseUrl}${cleanPath}`, {
      ...init,
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers as Record<string, string> | undefined),
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err || '');
    throw new Error(
      `Сервер ЕЦУЛ (${baseUrl}) временно недоступен или заблокирован (CORS/сеть): ${msg || 'ошибка соединения'}`
    );
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Ошибка Cloudflare Worker (HTTP ${res.status})`);
  }
  return data;
}

export async function cfAdminFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const baseUrl = getConfiguredWorkerUrl();
  if (!baseUrl) {
    throw new Error('URL Cloudflare Worker не настроен.');
  }
  const session = getCloudflareAdminSession();
  if (!session?.token) {
    throw new Error('Требуется вход администратора по паролю.');
  }
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  let res: Response;
  try {
    res = await fetch(`${baseUrl}${cleanPath}`, {
      ...init,
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${session.token}`,
        ...(init?.headers as Record<string, string> | undefined),
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err || '');
    throw new Error(
      `Сервер ЕЦУЛ (${baseUrl}) временно недоступен или заблокирован (CORS/сеть): ${msg || 'ошибка соединения'}`
    );
  }
  if (res.status === 401) {
    memorySession = null;
    dispatchCfEvent(CF_AUTH_EVENT);
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Ошибка Cloudflare Worker API (HTTP ${res.status})`);
  }
  return data;
}

export async function checkCloudflareHealth(explicitUrl?: string): Promise<CloudflareHealthStatus> {
  let url = '';
  try {
    url = explicitUrl ? normalizeWorkerUrl(explicitUrl) : getConfiguredWorkerUrl();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Некорректный URL Worker.';
    lastHealth = {
      configured: false,
      ok: false,
      status: 'error',
      workerUrl: explicitUrl || '',
      needsSetup: false,
      schemaReady: false,
      message: msg,
    };
    return lastHealth;
  }

  if (!url) {
    lastHealth = {
      configured: false,
      ok: false,
      status: 'unconfigured',
      workerUrl: '',
      needsSetup: false,
      schemaReady: false,
      message: 'Cloudflare Worker не подключён. Укажите URL Worker в настройках.',
    };
    return lastHealth;
  }

  try {
    const res = await cfPublicFetch<{
      ok: boolean;
      provider?: string;
      schemaReady?: boolean;
      needsSetup?: boolean;
      version?: string;
    }>('/api/health', { method: 'GET' }, url);

    lastHealth = {
      configured: true,
      ok: Boolean(res.ok),
      status: res.needsSetup ? 'needs_setup' : 'connected',
      workerUrl: url,
      needsSetup: Boolean(res.needsSetup),
      schemaReady: Boolean(res.schemaReady),
      version: res.version,
      message: res.needsSetup
        ? 'Worker и база D1 готовы. Задайте первичный пароль администратора на экране входа.'
        : 'Подключение к Cloudflare Worker и базе D1 активно.',
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'Нет соединения с Worker.';
    const offline =
      raw.toLowerCase().includes('failed to fetch') ||
      raw.toLowerCase().includes('network') ||
      raw.toLowerCase().includes('load failed');
    lastHealth = {
      configured: true,
      ok: false,
      status: offline ? 'offline' : 'error',
      workerUrl: url,
      needsSetup: false,
      schemaReady: false,
      message: offline
        ? `Не удалось связаться с Cloudflare Worker (${url}). Проверьте адрес и деплой Worker.`
        : raw,
    };
  }

  return lastHealth;
}

export async function setupCloudflareAdminPassword(password: string): Promise<CloudflareAdminSession> {
  const res = await cfPublicFetch<{ ok: boolean; token: string; expiresAt: string }>(
    '/api/auth/setup',
    {
      method: 'POST',
      body: JSON.stringify({ password }),
    }
  );
  memorySession = { token: res.token, expiresAt: res.expiresAt };
  lastHealth = {
    ...lastHealth,
    status: 'connected',
    needsSetup: false,
    ok: true,
    message: 'Подключение к Cloudflare Worker и базе D1 активно.',
  };
  dispatchCfEvent(CF_AUTH_EVENT);
  return memorySession;
}

export async function loginCloudflareAdmin(password: string): Promise<CloudflareAdminSession> {
  const res = await cfPublicFetch<{ ok: boolean; token: string; expiresAt: string }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({ password }),
    }
  );
  memorySession = { token: res.token, expiresAt: res.expiresAt };
  dispatchCfEvent(CF_AUTH_EVENT);
  return memorySession;
}

export async function changeCloudflareAdminPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  await cfAdminFetch<{ ok: boolean }>('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}
