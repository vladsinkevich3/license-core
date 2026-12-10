/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Инициализация Firebase SDK (Firestore + Auth) и структурированная обработка ошибок
 */

import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  Auth,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  Firestore,
} from 'firebase/firestore';

export interface FirebaseAppletConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

export const ADMIN_EMAIL = 'vladsinkevich3@gmail.com';
export const ADMIN_EMAILS = [
  'vladsinkevich3@gmail.com',
  'vladautodesk2024@gmail.com',
  'vladantigravity05122026@gmail.com',
] as const;

let appInstance: FirebaseApp | null = null;
let dbInstance: Firestore | null = null;
let authInstance: Auth | null = null;
let activeProjectId = '';
let activeDatabaseId = '';
let activeApiKey = '';
let connectionTested = false;
let configRevision = 0;

export let isFirebaseConfigured = false;
export let FIREBASE_PROJECT_ID = '';
export let FIREBASE_AUTH_SETTINGS_URL = 'https://console.firebase.google.com/';
export let firebaseApp: FirebaseApp | null = null;
export let db: Firestore | null = null;
export let auth: Auth | null = null;

let activeConfig: FirebaseAppletConfig | null = null;
let lastConnectionStatus: FirebaseConnectionStatus = 'unconfigured';
let lastConnectionError = '';

export type FirebaseConnectionStatus =
  | 'unconfigured'
  | 'checking'
  | 'connected'
  | 'offline'
  | 'permission-denied'
  | 'error';

export interface FirebaseConnectionDiagnostic {
  configured: boolean;
  status: FirebaseConnectionStatus;
  projectId: string;
  databaseId: string;
  hostname: string;
  authSettingsUrl: string;
  message: string;
}

export function getFirebaseDb(): Firestore | null {
  return dbInstance;
}

export function getFirebaseAuth(): Auth | null {
  return authInstance;
}

export function getCurrentFirebaseConfig(): FirebaseAppletConfig | null {
  return activeConfig;
}

export function getFirebaseConfigRevision(): number {
  return configRevision;
}

export function getBundledFirebaseConfig(): FirebaseAppletConfig | null {
  try {
    const configModules = import.meta.glob<{ default?: FirebaseAppletConfig } & FirebaseAppletConfig>(
      ['../firebase-applet-config.json', '/firebase-applet-config.json'],
      { eager: true }
    );
    const mod = Object.values(configModules)[0];
    const fileConfig = (mod && 'default' in mod && mod.default ? mod.default : mod) as
      | FirebaseAppletConfig
      | undefined;
    if (fileConfig?.projectId && fileConfig?.apiKey && fileConfig.projectId !== 'remixed-project-id') {
      return { ...fileConfig };
    }
  } catch {
    // ignore in non-Vite runtimes
  }
  return null;
}

export function initLicenseFirebase(config: FirebaseAppletConfig): void {
  if (!config?.projectId || config.projectId === 'remixed-project-id' || !config.apiKey) {
    return;
  }

  const nextDbId = config.firestoreDatabaseId || '';
  const configChanged =
    activeProjectId !== config.projectId ||
    activeApiKey !== config.apiKey ||
    activeDatabaseId !== nextDbId;

  activeConfig = { ...config };
  activeProjectId = config.projectId;
  activeDatabaseId = nextDbId;
  activeApiKey = config.apiKey;
  FIREBASE_PROJECT_ID = activeProjectId;
  FIREBASE_AUTH_SETTINGS_URL = `https://console.firebase.google.com/project/${activeProjectId}/authentication/settings`;
  isFirebaseConfigured = true;

  if (typeof window !== 'undefined') {
    if (!appInstance || configChanged) {
      const appName = `license-core-${config.projectId}-${nextDbId || 'default'}`;
      const existingNamed = getApps().find((item) => item.name === appName);
      if (existingNamed) {
        appInstance = existingNamed;
      } else if (getApps().length === 0) {
        appInstance = initializeApp(config);
      } else {
        const defaultApp = getApps().find((item) => item.name === '[DEFAULT]');
        const defaultOpts = defaultApp?.options;
        if (
          defaultApp &&
          defaultOpts?.projectId === config.projectId &&
          defaultOpts?.apiKey === config.apiKey
        ) {
          appInstance = defaultApp;
        } else {
          appInstance = initializeApp(config, appName);
        }
      }
      dbInstance = config.firestoreDatabaseId
        ? getFirestore(appInstance, config.firestoreDatabaseId)
        : getFirestore(appInstance);
      authInstance = getAuth(appInstance);
      connectionTested = false;
      configRevision += 1;
    }

    firebaseApp = appInstance;
    db = dbInstance;
    auth = authInstance;

    if (dbInstance && !connectionTested) {
      void testConnection();
    }
  }
}

const CUSTOM_CONFIG_STORAGE_KEY = 'unified_license_firebase_config_v1';

export function hasCustomFirebaseOverride(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.localStorage.getItem(CUSTOM_CONFIG_STORAGE_KEY));
  } catch {
    return false;
  }
}

export function tryAutoInitFirebase(): boolean {
  if (typeof window !== 'undefined') {
    try {
      // Полностью очищаем устаревший локальный обход авторизации
      window.localStorage.removeItem('unified_local_admin_mode');
    } catch {
      // ignore
    }
  }

  if (isFirebaseConfigured) return true;
  if (typeof window === 'undefined') return false;

  // 1. Пользовательская конфигурация Firebase (например, подключённый новый проект)
  try {
    const raw = window.localStorage.getItem(CUSTOM_CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.projectId && parsed?.apiKey && parsed.projectId !== 'remixed-project-id') {
        initLicenseFirebase(parsed);
        return true;
      }
    }
  } catch {
    // ignore
  }

  // 2. Встроенный firebase-applet-config.json в корне проекта
  const fileConfig = getBundledFirebaseConfig();
  if (fileConfig) {
    initLicenseFirebase(fileConfig);
    return true;
  }

  // 3. Переменные окружения Vite (VITE_FIREBASE_*)
  try {
    const env = import.meta.env as Record<string, string | undefined> | undefined;
    const envProject = env?.VITE_FIREBASE_PROJECT_ID;
    const envApiKey = env?.VITE_FIREBASE_API_KEY;
    if (envProject && envApiKey && envProject !== 'remixed-project-id') {
      initLicenseFirebase({
        projectId: envProject,
        apiKey: envApiKey,
        appId: env?.VITE_FIREBASE_APP_ID || `${envProject}-app`,
        authDomain: env?.VITE_FIREBASE_AUTH_DOMAIN || `${envProject}.firebaseapp.com`,
        firestoreDatabaseId: env?.VITE_FIREBASE_DATABASE_ID,
        storageBucket: env?.VITE_FIREBASE_STORAGE_BUCKET,
      });
      return true;
    }
  } catch {
    // ignore
  }

  return false;
}

export function saveCustomFirebaseConfig(config: FirebaseAppletConfig): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(CUSTOM_CONFIG_STORAGE_KEY, JSON.stringify(config));
  connectionTested = false;
  initLicenseFirebase(config);
}

export function resetToDefaultFirebaseConfig(): boolean {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(CUSTOM_CONFIG_STORAGE_KEY);
  }
  isFirebaseConfigured = false;
  activeConfig = null;
  activeProjectId = '';
  activeDatabaseId = '';
  activeApiKey = '';
  appInstance = null;
  dbInstance = null;
  authInstance = null;
  firebaseApp = null;
  db = null;
  auth = null;
  FIREBASE_PROJECT_ID = '';
  lastConnectionStatus = 'unconfigured';
  lastConnectionError = '';
  configRevision += 1;
  return tryAutoInitFirebase();
}

export type GoogleAuthErrorKind =
  | 'permission-denied-on-the-service'
  | 'unauthorized-domain'
  | 'popup-blocked'
  | 'popup-closed'
  | 'network'
  | 'other';

export interface GoogleAuthErrorDetails {
  kind: GoogleAuthErrorKind;
  code: string;
  message: string;
  hostname: string;
  projectId: string;
}

export function getGoogleAuthErrorDetails(error: unknown): GoogleAuthErrorDetails {
  const hostname =
    typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : '';
  const projectId = activeProjectId || FIREBASE_PROJECT_ID || '';
  const code =
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error ?? '');
  const haystack = `${code} ${rawMessage}`.toLowerCase();

  if (haystack.includes('auth/permission-denied-on-the-service')) {
    return {
      kind: 'permission-denied-on-the-service',
      code: code || 'auth/permission-denied-on-the-service',
      hostname,
      projectId,
      message: `Сервис Google Auth отключён или заблокирован для проекта ${projectId || 'Firebase'} (auth/permission-denied-on-the-service): отключён OAuth Brand / Identity Toolkit API или ограничен API-ключ. Подключите новый чистый проект Firebase в настройках и перенесите лицензии.`,
    };
  }
  if (haystack.includes('auth/unauthorized-domain')) {
    return {
      kind: 'unauthorized-domain',
      code: code || 'auth/unauthorized-domain',
      hostname,
      projectId,
      message: `Домен ${hostname || 'этого сайта'} не разрешён в Firebase Authentication проекта ${projectId || 'Firebase'} (auth/unauthorized-domain).`,
    };
  }
  if (haystack.includes('auth/popup-blocked')) {
    return {
      kind: 'popup-blocked',
      code: code || 'auth/popup-blocked',
      hostname,
      projectId,
      message:
        'Браузер заблокировал всплывающее окно входа Google. Разрешите всплывающие окна для этого сайта и повторите попытку.',
    };
  }
  if (
    haystack.includes('auth/popup-closed-by-user') ||
    haystack.includes('auth/cancelled-popup-request')
  ) {
    return {
      kind: 'popup-closed',
      code: code || 'auth/popup-closed-by-user',
      hostname,
      projectId,
      message: 'Окно входа Google было закрыто до завершения авторизации.',
    };
  }
  if (haystack.includes('auth/network-request-failed')) {
    return {
      kind: 'network',
      code: code || 'auth/network-request-failed',
      hostname,
      projectId,
      message: 'Ошибка сети при обращении к Google/Firebase. Проверьте подключение к интернету.',
    };
  }
  return {
    kind: 'other',
    code,
    hostname,
    projectId,
    message: rawMessage
      ? `Не удалось войти через Google: ${rawMessage}`
      : 'Не удалось войти через Google.',
  };
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function isSignedInAdmin(user: User | null | undefined): boolean {
  const email = user?.email?.toLowerCase();
  return Boolean(
    user &&
      user.emailVerified &&
      email &&
      ADMIN_EMAILS.some((allowed) => allowed.toLowerCase() === email)
  );
}

export async function signInAdminWithGoogle(): Promise<User> {
  if (!getFirebaseAuth()) {
    tryAutoInitFirebase();
  }
  const currentAuth = getFirebaseAuth();
  if (!currentAuth) {
    throw new Error('Firebase Auth не инициализирован. Откройте настройки Firebase и подключите проект.');
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(currentAuth, provider);
  return result.user;
}

export async function signOutAdmin(): Promise<void> {
  const currentAuth = getFirebaseAuth();
  if (!currentAuth) return;
  await signOut(currentAuth);
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = getFirebaseAuth()?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isPermissionOrOfflineError(error: unknown): {
  isPermissionDenied: boolean;
  isOffline: boolean;
} {
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return {
    isPermissionDenied: msg.includes('permission') || msg.includes('insufficient'),
    isOffline: msg.includes('client is offline') || msg.includes('unavailable') || msg.includes('network'),
  };
}

export async function verifyFirestoreConnection(): Promise<FirebaseConnectionDiagnostic> {
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const databaseId = activeConfig?.firestoreDatabaseId || '(default)';

  if (!isFirebaseConfigured || !dbInstance) {
    lastConnectionStatus = 'unconfigured';
    lastConnectionError = 'Firebase не настроен — подключите проект Firebase в настройках.';
    return {
      configured: false,
      status: 'unconfigured',
      projectId: '',
      databaseId,
      hostname,
      authSettingsUrl: FIREBASE_AUTH_SETTINGS_URL,
      message: lastConnectionError,
    };
  }

  lastConnectionStatus = 'checking';
  try {
    await getDocFromServer(doc(dbInstance, 'test', 'connection'));
    lastConnectionStatus = 'connected';
    lastConnectionError = 'Синхронизация с Firestore активна и работает без ошибок прав доступа.';
  } catch (error) {
    const { isPermissionDenied, isOffline } = isPermissionOrOfflineError(error);
    if (isPermissionDenied) {
      lastConnectionStatus = 'permission-denied';
      lastConnectionError =
        'Ошибка прав доступа к Firestore (permission-denied). Проверьте публикацию firestore.rules.';
    } else if (isOffline) {
      lastConnectionStatus = 'offline';
      lastConnectionError =
        'Firestore недоступен (client is offline). Проверьте сеть и конфигурацию проекта.';
    } else {
      lastConnectionStatus = 'error';
      lastConnectionError =
        error instanceof Error ? error.message : 'Не удалось проверить подключение к Firestore.';
    }
  }

  return {
    configured: true,
    status: lastConnectionStatus,
    projectId: activeProjectId,
    databaseId,
    hostname,
    authSettingsUrl: FIREBASE_AUTH_SETTINGS_URL,
    message: lastConnectionError,
  };
}

export function getLastConnectionDiagnostic(): FirebaseConnectionDiagnostic {
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  return {
    configured: isFirebaseConfigured,
    status: isFirebaseConfigured ? lastConnectionStatus : 'unconfigured',
    projectId: activeProjectId,
    databaseId: activeConfig?.firestoreDatabaseId || '(default)',
    hostname,
    authSettingsUrl: FIREBASE_AUTH_SETTINGS_URL,
    message:
      lastConnectionError ||
      (isFirebaseConfigured
        ? 'Ожидание проверки Firestore...'
        : 'Firebase не настроен — требуется подключение проекта.'),
  };
}

export async function testConnection(): Promise<void> {
  const currentDb = getFirebaseDb();
  if (!currentDb || connectionTested || typeof window === 'undefined') return;
  connectionTested = true;
  const diag = await verifyFirestoreConnection();
  if (diag.status === 'offline') {
    console.error('Please check your Firebase configuration (Firestore client is offline).');
  }
}
