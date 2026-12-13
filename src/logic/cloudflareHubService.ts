/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Облачный сервис Центра управления лицензиями, заявками и настройками поверх Cloudflare Workers + D1.
 */

import {
  CalculationKey,
  CalculationStatesMap,
  ChangeRequestItem,
  ChangeRequestRecord,
  ChangeRequestStatus,
  CreateUnifiedLicenseParams,
  EnabledCalculationsMap,
  ManagedLicenseRecord,
  RegisteredApp,
} from '../types/licensing';
import {
  inferEnabledCalculationsFromLegacy,
  isMasterForApp,
  normalizeCalculationStates,
  normalizeEnabledCalculations,
  normalizeMasterApps,
  replaceConnectedGitHubAppsFromCloud,
} from './appRegistry';
import { validateLicenseContacts } from './contacts';
import {
  BUILT_IN_KEYS,
  generateUnifiedLicenseKey,
  generateUnifiedPairId,
  hashLicenseKey,
} from './licenseCore';
import {
  getAllowedModulesMap,
  inferLegacyScopeFromCalculations,
} from './cloudflareLicense';
import {
  cfAdminFetch,
  cfPublicFetch,
  isCloudflareAdminAuthenticated,
  subscribeCloudflareDataRefresh,
  triggerCloudflareDataRefresh,
} from './cloudflareApi';
import { normalizeIncomingChangeRequestDoc } from './changeRequestsService';
import { CreatorContactInfo, saveLocalCreatorContact } from './creatorSettings';

const HUB_POLL_INTERVAL_MS = 20000;

export async function fetchAdminLicensesCloudflare(): Promise<ManagedLicenseRecord[]> {
  const res = await cfAdminFetch<{ licenses: ManagedLicenseRecord[] }>('/api/admin/licenses', {
    method: 'GET',
  });
  const list = Array.isArray(res.licenses) ? res.licenses : [];
  return list.map((rec) => {
    const enabledCalculations = normalizeEnabledCalculations(rec.enabledCalculations, {
      subject: rec.subject,
      scope: rec.scope,
      keyCode: rec.keyCode,
      pairId: rec.pairId,
    });
    const masterApps = normalizeMasterApps(rec.masterApps, rec.isMaster, rec.subject);
    const calculationStates = normalizeCalculationStates(rec.calculationStates, {
      locked: rec.locked,
      lockedAt: rec.lockedAt,
      rawCipherPreview: rec.rawCipherPreview,
      cipherSnapshot: rec.cipherSnapshot,
      basementOverrides: rec.basementOverrides,
      subject: rec.subject,
      lastAppId: rec.lastAppId,
      scope: rec.scope,
    });
    return {
      ...rec,
      enabledCalculations,
      calculationStates,
      masterApps,
      isMaster: masterApps.length > 0,
      archived: Boolean(rec.archived),
      autoApproveChangeRequests: Boolean(rec.autoApproveChangeRequests),
      lastAppId: typeof rec.lastAppId === 'string' && rec.lastAppId.trim() ? rec.lastAppId.trim() : null,
      auditLog: Array.isArray(rec.auditLog) ? rec.auditLog : [],
      source: 'cloud',
    };
  });
}

export function subscribeAdminCloudflareLicenses(
  onData: (records: ManagedLicenseRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  if (!isCloudflareAdminAuthenticated()) {
    onError(new Error('Выполните вход администратора Cloudflare D1.'));
    return () => {};
  }

  let disposed = false;
  let inFlight = false;

  const loadOnce = async () => {
    if (disposed || inFlight || !isCloudflareAdminAuthenticated()) return;
    inFlight = true;
    try {
      const records = await fetchAdminLicensesCloudflare();
      if (!disposed) onData(records);
    } catch (err) {
      if (!disposed) {
        onError(err instanceof Error ? err : new Error('Ошибка чтения реестра из Cloudflare D1.'));
      }
    } finally {
      inFlight = false;
    }
  };

  void loadOnce();

  const timer =
    typeof window !== 'undefined'
      ? window.setInterval(() => {
          if (typeof document !== 'undefined' && document.hidden) return;
          void loadOnce();
        }, HUB_POLL_INTERVAL_MS)
      : undefined;

  const unsubRefresh = subscribeCloudflareDataRefresh(() => {
    void loadOnce();
  });

  return () => {
    disposed = true;
    if (timer !== undefined && typeof window !== 'undefined') {
      window.clearInterval(timer);
    }
    unsubRefresh();
  };
}

export async function fetchAdminChangeRequestsCloudflare(): Promise<ChangeRequestRecord[]> {
  const res = await cfAdminFetch<{ requests: Record<string, unknown>[] }>(
    '/api/admin/change-requests',
    { method: 'GET' }
  );
  const rawList = Array.isArray(res.requests) ? res.requests : [];
  return rawList.map((r, idx) =>
    normalizeIncomingChangeRequestDoc(
      typeof r.id === 'string' && r.id ? r.id : `req_${idx}`,
      r
    )
  );
}

export function subscribeAdminCloudflareChangeRequests(
  onData: (records: ChangeRequestRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  if (!isCloudflareAdminAuthenticated()) {
    onError(new Error('Выполните вход администратора Cloudflare D1.'));
    return () => {};
  }

  let disposed = false;
  let inFlight = false;

  const loadOnce = async () => {
    if (disposed || inFlight || !isCloudflareAdminAuthenticated()) return;
    inFlight = true;
    try {
      const records = await fetchAdminChangeRequestsCloudflare();
      if (!disposed) onData(records);
    } catch (err) {
      if (!disposed) {
        onError(err instanceof Error ? err : new Error('Ошибка чтения заявок из Cloudflare D1.'));
      }
    } finally {
      inFlight = false;
    }
  };

  void loadOnce();

  const timer =
    typeof window !== 'undefined'
      ? window.setInterval(() => {
          if (typeof document !== 'undefined' && document.hidden) return;
          void loadOnce();
        }, HUB_POLL_INTERVAL_MS)
      : undefined;

  const unsubRefresh = subscribeCloudflareDataRefresh(() => {
    void loadOnce();
  });

  return () => {
    disposed = true;
    if (timer !== undefined && typeof window !== 'undefined') {
      window.clearInterval(timer);
    }
    unsubRefresh();
  };
}

export async function createUnifiedLicenseCloudflare(
  params: CreateUnifiedLicenseParams
): Promise<{
  keyCode: string;
  keyHash: string;
  pairId: string;
  enabledCalculations: EnabledCalculationsMap;
  masterApps: string[];
}> {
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

  const keyCode = generateUnifiedLicenseKey();
  const keyHash = await hashLicenseKey(keyCode);

  await cfAdminFetch('/api/admin/licenses', {
    method: 'POST',
    body: JSON.stringify({
      keyHash,
      keyCode,
      ownerName: cleanName,
      telegram: contactsCheck.telegram || '',
      phone: contactsCheck.phone || '',
      notes: cleanNotes,
      scope: inferredScope,
      subject: 'teplofiz',
      pairId,
      active: true,
      isBuiltIn: false,
      archived: false,
      masterApps,
      enabledCalculations,
      allowedModules,
      autoApproveChangeRequests: Boolean(params.autoApproveChangeRequests),
    }),
  });

  triggerCloudflareDataRefresh();
  return {
    keyCode,
    keyHash,
    pairId,
    enabledCalculations,
    masterApps,
  };
}

export async function seedBuiltInLicensesCloudflare(
  existingLicenses: ManagedLicenseRecord[]
): Promise<number> {
  const existingSet = new Set(existingLicenses.map((r) => r.keyHash));
  const missing = BUILT_IN_KEYS.filter((b) => !existingSet.has(b.hash));
  if (missing.length === 0) return 0;

  const payload = missing.map((b) => {
    const enabledCalculations = inferEnabledCalculationsFromLegacy({
      subject: b.subject,
      scope: b.scope,
      keyCode: b.code,
      pairId: b.pairId,
    });
    return {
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
      locked: false,
      isBuiltIn: true,
      archived: false,
      masterApps: [],
      enabledCalculations,
      allowedModules: getAllowedModulesMap(enabledCalculations),
      autoApproveChangeRequests: false,
      adminRevision: 0,
    };
  });

  const res = await cfAdminFetch<{ importedLicenses: number }>('/api/admin/licenses/import', {
    method: 'POST',
    body: JSON.stringify({ licenses: payload, changeRequests: [] }),
  });

  triggerCloudflareDataRefresh();
  return res.importedLicenses || payload.length;
}

export async function importRecordsIntoCloudflare(params: {
  licenses: ManagedLicenseRecord[];
  changeRequests?: ChangeRequestRecord[];
}): Promise<{ importedLicenses: number; importedRequests: number }> {
  const preparedLicenses = (params.licenses || []).map((r) => {
    const enabledCalculations = normalizeEnabledCalculations(r.enabledCalculations, {
      subject: r.subject,
      scope: r.scope,
      keyCode: r.keyCode,
      pairId: r.pairId,
    });
    const masterApps = normalizeMasterApps(r.masterApps, r.isMaster, r.subject);
    return {
      ...r,
      enabledCalculations,
      allowedModules: getAllowedModulesMap(enabledCalculations),
      masterApps,
      isMaster: masterApps.length > 0,
    };
  });

  const res = await cfAdminFetch<{ importedLicenses: number; importedRequests: number }>(
    '/api/admin/licenses/import',
    {
      method: 'POST',
      body: JSON.stringify({
        licenses: preparedLicenses,
        changeRequests: params.changeRequests || [],
      }),
    }
  );
  triggerCloudflareDataRefresh();
  return {
    importedLicenses: res.importedLicenses ?? 0,
    importedRequests: res.importedRequests ?? 0,
  };
}

export async function setLicensesActiveCloudflare(
  keyHashes: string[],
  active: boolean
): Promise<void> {
  if (keyHashes.length === 0) return;
  await cfAdminFetch('/api/admin/licenses/bulk-active', {
    method: 'POST',
    body: JSON.stringify({ keyHashes, active }),
  });
  triggerCloudflareDataRefresh();
}

export async function setLicensesArchivedCloudflare(
  keyHashes: string[],
  archived: boolean
): Promise<void> {
  if (keyHashes.length === 0) return;
  await cfAdminFetch('/api/admin/licenses/bulk-archive', {
    method: 'POST',
    body: JSON.stringify({ keyHashes, archived }),
  });
  triggerCloudflareDataRefresh();
}

export async function deleteLicensesCloudflare(keyHashes: string[]): Promise<void> {
  if (keyHashes.length === 0) return;
  await cfAdminFetch('/api/admin/licenses/bulk-delete', {
    method: 'POST',
    body: JSON.stringify({ keyHashes }),
  });
  triggerCloudflareDataRefresh();
}

export async function updateLicenseCalculationsCloudflare(
  keyHash: string,
  enabledCalculations: EnabledCalculationsMap
): Promise<void> {
  const normalized = normalizeEnabledCalculations(enabledCalculations);
  await cfAdminFetch(`/api/admin/licenses/${encodeURIComponent(keyHash)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      enabledCalculations: normalized,
      allowedModules: getAllowedModulesMap(normalized),
    }),
  });
  triggerCloudflareDataRefresh();
}

export async function setLicenseAutoApproveCloudflare(
  keyHash: string,
  enabled: boolean,
  existingAuditLog?: Array<{
    timestamp: string;
    action: string;
    details: string;
    author?: string;
  }>
): Promise<void> {
  const prevLog = Array.isArray(existingAuditLog) ? existingAuditLog : [];
  const nextLogEntry = {
    timestamp: new Date().toISOString(),
    action: enabled ? 'Включено авто-одобрение заявок' : 'Отключено авто-одобрение заявок',
    details: enabled
      ? 'Запросы на изменение от этого пользователя будут одобряться автоматически.'
      : 'Запросы на изменение переведены в режим ручной проверки администратором.',
    author: 'admin',
  };
  await cfAdminFetch(`/api/admin/licenses/${encodeURIComponent(keyHash)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      autoApproveChangeRequests: Boolean(enabled),
      auditLog: [nextLogEntry, ...prevLog].slice(0, 50),
    }),
  });
  triggerCloudflareDataRefresh();
}

export async function updateLicensePermissionsAndContactsCloudflare(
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
  const cleanName = params.ownerName.trim().slice(0, 120);
  if (!cleanName) throw new Error('Имя владельца не может быть пустым.');
  const contactsCheck = validateLicenseContacts({
    telegram: params.telegram,
    phone: params.phone,
  });
  if (!contactsCheck.ok) {
    throw new Error(contactsCheck.error || 'Некорректный формат контактов.');
  }
  const enabledCalculations = normalizeEnabledCalculations(params.enabledCalculations);
  await cfAdminFetch(`/api/admin/licenses/${encodeURIComponent(keyHash)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      ownerName: cleanName,
      telegram: contactsCheck.telegram || '',
      phone: contactsCheck.phone || '',
      notes: (params.notes ?? '').trim().slice(0, 300),
      enabledCalculations,
      allowedModules: getAllowedModulesMap(enabledCalculations),
      ...(typeof params.autoApproveChangeRequests === 'boolean'
        ? { autoApproveChangeRequests: params.autoApproveChangeRequests }
        : {}),
    }),
  });
  triggerCloudflareDataRefresh();
}

export async function updateLicenseCalculationParamsCloudflare(
  keyHash: string,
  params: {
    calcKey?: CalculationKey;
    rawCipherPreview?: string;
    cipherSnapshot?: Record<string, unknown> | null;
    basementOverrides?: Record<string, unknown> | null;
    calculationStates?: CalculationStatesMap;
    slotSnapshot?: Record<string, unknown> | null;
    lastAppId?: string | null;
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
  const safePreview = (params.rawCipherPreview ?? '').trim().slice(0, 200);
  const prevLog = Array.isArray(params.existingAuditLog) ? params.existingAuditLog : [];
  const nextLogEntry = {
    timestamp: new Date().toISOString(),
    action:
      params.actionLabel ||
      (params.locked ? 'Правка параметров расчёта' : 'Снятие фиксации / правка параметров'),
    details:
      params.details ||
      `Превью: ${safePreview || 'не указано'}; фиксация: ${params.locked ? 'вкл' : 'снята'}`,
    author: 'admin',
  };

  await cfAdminFetch(`/api/admin/licenses/${encodeURIComponent(keyHash)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      locked: Boolean(params.locked),
      rawCipherPreview: safePreview,
      ...(params.calcKey ? { calcKey: params.calcKey } : {}),
      ...(params.slotSnapshot !== undefined ? { slotSnapshot: params.slotSnapshot } : {}),
      ...(params.calculationStates !== undefined
        ? { calculationStates: params.calculationStates }
        : {}),
      ...(params.cipherSnapshot !== undefined ? { cipherSnapshot: params.cipherSnapshot } : {}),
      ...(params.basementOverrides !== undefined
        ? { basementOverrides: params.basementOverrides }
        : {}),
      ...(params.lastAppId !== undefined ? { lastAppId: params.lastAppId } : {}),
      auditLog: [nextLogEntry, ...prevLog].slice(0, 50),
    }),
  });
  triggerCloudflareDataRefresh();
}

export async function toggleMasterKeyForAppCloudflare(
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

  let nextHashesForApp: string[];
  if (makeMaster) {
    if (currentForApp.includes(targetKeyHash)) return;
    nextHashesForApp = [...currentForApp, targetKeyHash];
  } else {
    nextHashesForApp = currentForApp.filter((h) => h !== targetKeyHash);
  }

  const nextSet = new Set(nextHashesForApp);
  const updates: Array<{ keyHash: string; masterApps: string[] }> = [];

  for (const r of allRecords) {
    const currentMasterApps = normalizeMasterApps(r.masterApps, r.isMaster, r.subject);
    const hasAppNow = currentMasterApps.includes(appId);
    const wantsApp = nextSet.has(r.keyHash);
    if (hasAppNow !== wantsApp) {
      const nextMasterApps = wantsApp
        ? Array.from(new Set([...currentMasterApps, appId]))
        : currentMasterApps.filter((a) => a !== appId);
      updates.push({ keyHash: r.keyHash, masterApps: nextMasterApps });
    }
  }

  if (updates.length === 0) return;

  await cfAdminFetch('/api/admin/masters', {
    method: 'POST',
    body: JSON.stringify({ updates }),
  });
  triggerCloudflareDataRefresh();
}

export async function updateChangeRequestStatusCloudflare(
  requestId: string,
  status: ChangeRequestStatus,
  adminNote = '',
  options?: {
    reviewedBy?: string;
    autoApproved?: boolean;
    applyChanges?: boolean;
    requestedChanges?: ChangeRequestItem[];
  }
): Promise<void> {
  await cfAdminFetch(`/api/admin/change-requests/${encodeURIComponent(requestId)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      status,
      adminNote: adminNote.trim().slice(0, 500),
      reviewedBy: options?.reviewedBy || 'admin',
      autoApproved: Boolean(options?.autoApproved),
      applyChanges: options?.applyChanges !== false,
      ...(Array.isArray(options?.requestedChanges)
        ? { requestedChanges: options.requestedChanges }
        : {}),
    }),
  });
  triggerCloudflareDataRefresh();
}

export async function deleteChangeRequestCloudflare(requestId: string): Promise<void> {
  await cfAdminFetch(`/api/admin/change-requests/${encodeURIComponent(requestId)}`, {
    method: 'DELETE',
  });
  triggerCloudflareDataRefresh();
}

export async function fetchPublicSettingsCloudflare(): Promise<{
  creatorContact: Partial<CreatorContactInfo> | null;
  apps: RegisteredApp[] | null;
}> {
  const res = await cfPublicFetch<{
    creatorContact?: Partial<CreatorContactInfo> | null;
    apps?: RegisteredApp[] | null;
  }>('/api/settings/public', { method: 'GET' });
  if (res.creatorContact) {
    saveLocalCreatorContact(res.creatorContact);
  }
  if (Array.isArray(res.apps)) {
    replaceConnectedGitHubAppsFromCloud(res.apps);
  }
  return {
    creatorContact: res.creatorContact ?? null,
    apps: res.apps ?? null,
  };
}

export async function saveConnectedAppsCloudflare(apps: RegisteredApp[]): Promise<boolean> {
  if (!isCloudflareAdminAuthenticated()) return false;
  const customApps = apps.filter((a) => !a.isBuiltIn);
  try {
    await cfAdminFetch('/api/admin/settings/github_apps', {
      method: 'PUT',
      body: JSON.stringify(customApps),
    });
    return true;
  } catch (err) {
    console.warn('[AppRegistryCloudflare] Не удалось сохранить список GitHub-приложений в D1:', err);
    return false;
  }
}

export async function saveCreatorContactCloudflare(contact: CreatorContactInfo): Promise<boolean> {
  if (!isCloudflareAdminAuthenticated()) return false;
  try {
    await cfAdminFetch('/api/admin/settings/creator_contact', {
      method: 'PUT',
      body: JSON.stringify(contact),
    });
    return true;
  } catch (err) {
    console.warn('[CreatorSettingsCloudflare] Ошибка сохранения контактов в D1:', err);
    return false;
  }
}
