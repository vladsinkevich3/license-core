/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Единый облачный клиентский модуль лицензирования на базе Cloudflare Workers + D1.
 * Полностью без Firebase:
 * - Проверка ключей через GET /api/licenses/:keyHash
 * - Фиксация расчёта (Шифр / Подвал / Экономика / ТГУ) через POST /api/licenses/:keyHash/client-update
 * - Фоновая синхронизация изменений и авто-отзыва из ЕЦУЛ
 */

import {
  ActivationResult,
  ActiveLicenseSession,
  AppId,
  CalculationKey,
  CalculationSlotState,
  CalculationStatesMap,
  EnabledCalculationsMap,
  LicenseScope,
  LicenseSubject,
} from '../types/licensing';
import {
  CURRENT_APP_SUBJECT,
  getCalculationKeysForSubject,
  hasAnyAccessForApp,
  hasCalculationAccessForAppScope,
  isMasterForApp,
  normalizeCalculationStates,
  normalizeEnabledCalculations,
  normalizeMasterApps,
  resolveCalculationKeyForAppScope,
  subjectToAppId,
} from './appRegistry';
import {
  cfPublicFetch,
  getConfiguredWorkerUrl,
  subscribeCloudflareDataRefresh,
} from './cloudflareApi';
import {
  UnifiedActiveLicenseOverview,
  activateLicenseLocal,
  activateUnifiedLicenseLocal,
  cacheLicenseSnapshot,
  clearAllUnifiedLicenses,
  dispatchLicenseChangeEvent,
  getAllActiveSessionsForSubject,
  getCachedLicenseSnapshot,
  getCalculationSlotState,
  getUnifiedActiveKeyHash,
  getUnifiedActiveLicenseOverview,
  hashLicenseKey,
  saveActiveSession,
  saveCalculationSlotLocally,
  setUnifiedActiveKeyHash,
  subscribeLicenseChanges,
} from './licenseCore';

let strictCentralOnlyMode = true;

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

export interface CloudflarePublicLicenseState {
  keyHash: string;
  scope: LicenseScope;
  subject?: LicenseSubject;
  pairId: string;
  active: boolean;
  activated: boolean;
  activatedAt?: string | null;
  locked: boolean;
  lockedAt?: string | null;
  rawCipherPreview?: string;
  cipherSnapshot?: Record<string, unknown> | null;
  basementOverrides?: Record<string, unknown> | null;
  calculationStates?: CalculationStatesMap;
  lastAppId?: string | null;
  isMaster?: boolean;
  masterApps?: string[];
  enabledCalculations?: Partial<EnabledCalculationsMap>;
  allowedModules?: Record<string, boolean>;
  adminRevision?: number;
  autoApproveChangeRequests?: boolean;
}

function isNetworkFailure(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err || '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('load failed') ||
    msg.includes('timeout') ||
    msg.includes('временно недоступен')
  );
}

const BUILTIN_SUBJECTS: LicenseSubject[] = ['teplofiz', 'ecology', 'tgu'];
const clientWrittenSlotSignatures = new Map<string, string>();

function applyCloudStateToAllBuiltinSessions(
  keyHash: string,
  trimmedKeyCode: string | undefined,
  state: CloudflarePublicLicenseState
): {
  activatedApps: string[];
  enabledCalculations: EnabledCalculationsMap;
  masterApps: string[];
  calculationStates: CalculationStatesMap;
} {
  const enabledCalculations = normalizeEnabledCalculations(state.enabledCalculations, {
    subject: state.subject,
    scope: state.scope,
    keyCode: trimmedKeyCode,
    pairId: state.pairId,
  });
  const masterApps = normalizeMasterApps(state.masterApps, state.isMaster, state.subject);
  const calculationStates = normalizeCalculationStates(state.calculationStates, {
    locked: state.locked,
    lockedAt: state.lockedAt,
    rawCipherPreview: state.rawCipherPreview,
    cipherSnapshot: state.cipherSnapshot,
    basementOverrides: state.basementOverrides,
    subject: state.subject,
    lastAppId: state.lastAppId,
    scope: state.scope,
  });

  const now = new Date().toISOString();
  const prevCached = getCachedLicenseSnapshot(keyHash);
  const activatedApps: string[] = [];

  clearAllUnifiedLicenses();
  setUnifiedActiveKeyHash(keyHash);

  for (const subj of BUILTIN_SUBJECTS) {
    const appId = subjectToAppId(subj);
    const hasAccess = hasAnyAccessForApp(
      enabledCalculations,
      masterApps,
      appId,
      state.isMaster,
      state.subject
    );
    if (!hasAccess) continue;
    activatedApps.push(appId);

    const masterForThisApp = isMasterForApp(masterApps, appId, state.isMaster, state.subject);
    const keys = getCalculationKeysForSubject(subj);
    const primarySlot = calculationStates[keys[0]];
    const secondarySlot = keys[1] ? calculationStates[keys[1]] : undefined;
    const subjLocked =
      !masterForThisApp && Boolean(primarySlot?.locked || secondarySlot?.locked);

    const scopesToSave: LicenseScope[] = [];
    if (
      hasCalculationAccessForAppScope(
        enabledCalculations,
        masterApps,
        appId,
        'cipher',
        state.isMaster,
        state.subject
      )
    ) {
      scopesToSave.push('cipher');
    }
    if (
      subj !== 'tgu' &&
      hasCalculationAccessForAppScope(
        enabledCalculations,
        masterApps,
        appId,
        'basement',
        state.isMaster,
        state.subject
      )
    ) {
      scopesToSave.push('basement');
    }

    for (const sc of scopesToSave) {
      saveActiveSession({
        active: state.active !== false,
        keyHash,
        scope: sc,
        subject: subj,
        appId,
        activatedAt: state.activatedAt || now,
        isCloud: true,
        locked: subjLocked,
        lockedAt: subjLocked ? primarySlot?.lockedAt || secondarySlot?.lockedAt || state.lockedAt || null : null,
        rawCipherPreview: primarySlot?.rawCipherPreview || secondarySlot?.rawCipherPreview || '',
        cipherSnapshot: primarySlot?.snapshot ?? null,
        basementOverrides: secondarySlot?.snapshot ?? null,
        calculationStates,
        lastAppId: appId,
        adminRevision: state.adminRevision ?? 0,
        isMaster: masterForThisApp,
        masterApps,
        enabledCalculations,
      });
    }
  }

  cacheLicenseSnapshot({
    keyHash,
    keyCode: trimmedKeyCode || prevCached?.keyCode,
    ownerName: prevCached?.ownerName,
    scope: state.scope || 'cipher',
    subject: state.subject || 'teplofiz',
    pairId: state.pairId ?? keyHash.slice(0, 12),
    active: state.active !== false,
    activated: true,
    locked: Object.values(calculationStates).some((s) => Boolean(s?.locked)),
    lockedAt: state.lockedAt ?? null,
    isMaster: masterApps.length > 0 || Boolean(state.isMaster),
    masterApps,
    enabledCalculations,
    adminRevision: state.adminRevision ?? 0,
    cipherSnapshot: state.cipherSnapshot ?? null,
    basementOverrides: state.basementOverrides ?? null,
    calculationStates,
    rawCipherPreview: state.rawCipherPreview ?? '',
    lastAppId: state.lastAppId ?? activatedApps[0] ?? 'thermophysics',
    isCloud: true,
    cachedAt: now,
  });
  dispatchLicenseChangeEvent();

  return { activatedApps, enabledCalculations, masterApps, calculationStates };
}

/**
 * Единая активация ключа с главного экрана:
 * один запрос в Cloudflare D1 открывает сразу все разрешённые приложения и загружает все 5 слотов.
 */
export async function activateUnifiedLicenseWithCloud(
  rawKey: string,
  options?: { allowBuiltInFallback?: boolean }
): Promise<ActivationResult & { activatedApps: string[] }> {
  const trimmed = rawKey.trim().toUpperCase();
  if (!trimmed) {
    return { success: false, activatedApps: [], message: 'Пожалуйста, введите ключ активации.' };
  }

  const allowBuiltInFallback =
    options?.allowBuiltInFallback !== undefined
      ? options.allowBuiltInFallback
      : !strictCentralOnlyMode;

  const keyHash = await hashLicenseKey(trimmed);
  const workerUrl = getConfiguredWorkerUrl();

  if (!workerUrl) {
    return activateUnifiedLicenseLocal(trimmed, { allowBuiltInFallback });
  }

  try {
    let lookupRes: { exists: boolean; license?: CloudflarePublicLicenseState };
    try {
      lookupRes = await cfPublicFetch<{ exists: boolean; license?: CloudflarePublicLicenseState }>(
        `/api/licenses/${encodeURIComponent(keyHash)}`,
        { method: 'GET' }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || '');
      if (msg.includes('404')) {
        lookupRes = { exists: false };
      } else {
        throw err;
      }
    }

    if (!lookupRes.exists || !lookupRes.license) {
      if (allowBuiltInFallback) {
        const localRes = await activateUnifiedLicenseLocal(trimmed, {
          allowBuiltInFallback: true,
        });
        if (localRes.success) return localRes;
      }
      return {
        success: false,
        activatedApps: [],
        message: 'Ключ не найден в Едином Центре Лицензий (Cloudflare D1). Проверьте правильность ввода.',
      };
    }

    const state = lookupRes.license;
    if (state.active === false) {
      return {
        success: false,
        disabled: true,
        keyHash,
        activatedApps: [],
        message: 'Эта лицензия была отключена (отозвана) администратором.',
      };
    }

    const masterApps = normalizeMasterApps(state.masterApps, state.isMaster, state.subject);
    const isMasterAny = masterApps.length > 0 || Boolean(state.isMaster);
    if (!state.activated && !isMasterAny) {
      try {
        await cfPublicFetch(`/api/licenses/${encodeURIComponent(keyHash)}/client-update`, {
          method: 'POST',
          body: JSON.stringify({
            activated: true,
          }),
        });
      } catch {
        // non-blocking
      }
    }

    const { activatedApps, enabledCalculations, calculationStates } =
      applyCloudStateToAllBuiltinSessions(keyHash, trimmed, state);

    const openCount = Object.keys(enabledCalculations).filter((k) => enabledCalculations[k]).length;
    return {
      success: true,
      activatedApps,
      keyHash,
      isCloud: true,
      isMaster: isMasterAny,
      masterApps,
      enabledCalculations,
      calculationStates,
      adminRevision: state.adminRevision ?? 0,
      message: isMasterAny
        ? 'Мастер-лицензия активирована. Доступ к выбранным модулям открыт без ограничений.'
        : openCount > 0
        ? `Лицензия активирована. Доступно расчётов: ${openCount}.`
        : 'Ключ найден, но в его правах не включён ни один расчёт.',
    };
  } catch (err) {
    if (isNetworkFailure(err)) {
      const offlineRes = await activateUnifiedLicenseLocal(trimmed, {
        allowBuiltInFallback,
      });
      if (offlineRes.success) {
        return {
          ...offlineRes,
          message: `${offlineRes.message} (автономный кеш — сервер временно недоступен)`,
        };
      }
    }
    return {
      success: false,
      activatedApps: [],
      message:
        err instanceof Error
          ? err.message
          : 'Ошибка проверки лицензии на сервере.',
    };
  }
}

export async function refreshUnifiedLicenseFromCloud(): Promise<UnifiedActiveLicenseOverview | null> {
  const keyHash = getUnifiedActiveKeyHash();
  if (!keyHash || !getConfiguredWorkerUrl()) {
    return getUnifiedActiveLicenseOverview();
  }
  try {
    const res = await cfPublicFetch<{ exists: boolean; license?: CloudflarePublicLicenseState }>(
      `/api/licenses/${encodeURIComponent(keyHash)}`,
      { method: 'GET' }
    );
    if (!res.exists || !res.license) {
      clearAllUnifiedLicenses();
      return null;
    }
    for (const subj of BUILTIN_SUBJECTS) {
      clientWrittenSlotSignatures.delete(`${subj}:${keyHash}`);
    }
    applyCloudStateToAllBuiltinSessions(keyHash, undefined, res.license);
    return getUnifiedActiveLicenseOverview();
  } catch {
    return getUnifiedActiveLicenseOverview();
  }
}

/**
 * Клиентская активация ключа через Cloudflare Workers + D1 (GET /api/licenses/:keyHash).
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
  const workerUrl = getConfiguredWorkerUrl();

  if (!workerUrl) {
    return activateLicenseLocal(scope, trimmed, subject, appId, { allowBuiltInFallback });
  }

  try {
    let lookupRes: { exists: boolean; license?: CloudflarePublicLicenseState };
    try {
      lookupRes = await cfPublicFetch<{ exists: boolean; license?: CloudflarePublicLicenseState }>(
        `/api/licenses/${encodeURIComponent(keyHash)}`,
        { method: 'GET' }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || '');
      if (msg.includes('404')) {
        lookupRes = { exists: false };
      } else {
        throw err;
      }
    }

    if (!lookupRes.exists || !lookupRes.license) {
      if (allowBuiltInFallback) {
        const localRes = await activateLicenseLocal(scope, trimmed, subject, appId, {
          allowBuiltInFallback: true,
        });
        if (localRes.success) return localRes;
      }
      return {
        success: false,
        message: 'Ключ не найден в Едином Центре Лицензий (Cloudflare D1). Проверьте правильность ввода.',
      };
    }

    const state = lookupRes.license;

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

    if (state.active === false) {
      cacheLicenseSnapshot({
        keyHash,
        scope: state.scope ?? scope,
        subject: state.subject ?? subject,
        pairId: state.pairId ?? keyHash.slice(0, 12),
        active: false,
        activated: Boolean(state.activated),
        locked: Boolean(state.locked),
        lockedAt: state.lockedAt ?? null,
        isMaster: masterForThisApp,
        masterApps,
        enabledCalculations,
        adminRevision: state.adminRevision ?? 0,
        cipherSnapshot: state.cipherSnapshot ?? null,
        basementOverrides: state.basementOverrides ?? null,
        rawCipherPreview: state.rawCipherPreview ?? '',
        lastAppId: state.lastAppId ?? appId,
        isCloud: true,
        cachedAt: new Date().toISOString(),
      });
      return {
        success: false,
        disabled: true,
        keyHash,
        message: 'Эта лицензия была отключена (отозвана) администратором.',
      };
    }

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

    const isMasterAny = masterApps.length > 0 || Boolean(state.isMaster);
    if (!state.activated && !isMasterAny) {
      try {
        await cfPublicFetch(`/api/licenses/${encodeURIComponent(keyHash)}/client-update`, {
          method: 'POST',
          body: JSON.stringify({
            activated: true,
            lastAppId: appId,
          }),
        });
      } catch {
        // Не блокируем вход при кратковременной ошибке записи отметки активации
      }
    }

    const session: ActiveLicenseSession = {
      active: true,
      keyHash,
      scope,
      subject,
      appId,
      activatedAt: state.activatedAt || new Date().toISOString(),
      isCloud: true,
      locked: masterForThisApp ? false : Boolean(state.locked),
      lockedAt: state.lockedAt ?? null,
      rawCipherPreview: state.rawCipherPreview ?? '',
      cipherSnapshot: state.cipherSnapshot ?? null,
      basementOverrides: state.basementOverrides ?? null,
      lastAppId: state.lastAppId ?? appId,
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
      lockedAt: state.lockedAt ?? null,
      isMaster: masterForThisApp,
      masterApps,
      enabledCalculations,
      adminRevision: state.adminRevision ?? 0,
      cipherSnapshot: state.cipherSnapshot ?? null,
      basementOverrides: state.basementOverrides ?? null,
      rawCipherPreview: state.rawCipherPreview ?? '',
      lastAppId: state.lastAppId ?? appId,
      isCloud: true,
      cachedAt: new Date().toISOString(),
    });

    const isRestoredLocked = !masterForThisApp && Boolean(state.locked);
    return {
      success: true,
      restored: isRestoredLocked,
      message: masterForThisApp
        ? `Мастер-лицензия для «${appId}» активирована (без ограничений).`
        : isRestoredLocked
        ? 'Лицензия активирована. Ранее зафиксированный расчёт восстановлен.'
        : 'Единая лицензия активирована и синхронизирована.',
      keyHash,
      activatedScope: scope,
      subject,
      appId,
      isCloud: true,
      locked: Boolean(state.locked),
      rawCipherPreview: state.rawCipherPreview ?? '',
      cipherSnapshot: state.cipherSnapshot ?? null,
      basementOverrides: state.basementOverrides ?? null,
      lastAppId: state.lastAppId ?? appId,
      isMaster: masterForThisApp,
      masterApps,
      enabledCalculations,
      adminRevision: state.adminRevision ?? 0,
    };
  } catch (err) {
    if (isNetworkFailure(err)) {
      const offlineRes = await activateLicenseLocal(scope, trimmed, subject, appId, {
        allowBuiltInFallback,
      });
      if (offlineRes.success) {
        return {
          ...offlineRes,
          message: `${offlineRes.message} (автономный кеш — сервер временно недоступен)`,
        };
      }
    }
    return {
      success: false,
      message:
        err instanceof Error
          ? err.message
          : 'Ошибка проверки лицензии на сервере.',
    };
  }
}

export interface SyncCalculationLockParams {
  subject: LicenseSubject;
  appId: AppId;
  scope?: LicenseScope;
  calcKey?: CalculationKey;
  rawCipherPreview?: string;
  cipherSnapshot?: Record<string, unknown> | null;
  basementOverrides?: Record<string, unknown> | null;
}

/**
 * Фиксирует конкретный расчёт (из 5 изолированных слотов) за активным не-мастер ключом
 * в Cloudflare D1 и локальной сессии, не затрагивая остальные приложения.
 */
export async function syncCalculationLockToCloud(
  params: SyncCalculationLockParams
): Promise<{
  locked: boolean;
  rawCipherPreview: string;
  cipherSnapshot: Record<string, unknown> | null;
  basementOverrides: Record<string, unknown> | null;
}> {
  const { subject, appId } = params;
  const scope: LicenseScope =
    params.scope || (params.basementOverrides !== undefined ? 'basement' : 'cipher');
  const targetCalcKey =
    params.calcKey ||
    resolveCalculationKeyForAppScope(appId, scope) ||
    (subject === 'tgu' ? 'tgu_1' : subject === 'ecology' ? 'ecology_1' : 'thermophysics_1');
  const isSecondarySlot =
    targetCalcKey === 'thermophysics_2' || targetCalcKey === 'ecology_2';

  const sessions = getAllActiveSessionsForSubject(subject);
  const targetSession =
    sessions.find((s) => s.scope === scope && s.active) || sessions.find((s) => s.active);

  if (!targetSession) {
    return {
      locked: false,
      rawCipherPreview: params.rawCipherPreview || '',
      cipherSnapshot: params.cipherSnapshot ?? null,
      basementOverrides: params.basementOverrides ?? null,
    };
  }

  const master = isMasterForApp(
    targetSession.masterApps,
    appId,
    targetSession.isMaster,
    targetSession.subject
  );
  if (master) {
    return {
      locked: false,
      rawCipherPreview: params.rawCipherPreview || '',
      cipherSnapshot: params.cipherSnapshot ?? null,
      basementOverrides: params.basementOverrides ?? null,
    };
  }

  const prevSlot = getCalculationSlotState(targetCalcKey, subject, targetSession.keyHash);
  const incomingSnapshot = isSecondarySlot
    ? params.basementOverrides
    : params.cipherSnapshot;
  const nextPreview =
    (params.rawCipherPreview || '').trim() || prevSlot?.rawCipherPreview || '';

  const bodyPayload: Record<string, unknown> = {
    activated: true,
    locked: true,
    calcKey: targetCalcKey,
    scope,
    lastAppId: appId,
    ...(nextPreview ? { rawCipherPreview: nextPreview } : {}),
    ...(incomingSnapshot !== undefined ? { snapshot: incomingSnapshot } : {}),
    ...(params.cipherSnapshot !== undefined ? { cipherSnapshot: params.cipherSnapshot } : {}),
    ...(params.basementOverrides !== undefined
      ? { basementOverrides: params.basementOverrides }
      : {}),
  };

  let serverLicense: CloudflarePublicLicenseState | null = null;
  const workerUrl = getConfiguredWorkerUrl();
  if (workerUrl) {
    try {
      const res = await cfPublicFetch<{ ok: boolean; license?: CloudflarePublicLicenseState }>(
        `/api/licenses/${encodeURIComponent(targetSession.keyHash)}/client-update`,
        {
          method: 'POST',
          body: JSON.stringify(bodyPayload),
        }
      );
      if (res.license) {
        serverLicense = res.license;
      }
    } catch (err) {
      console.warn('[CloudflareLicense] Не удалось зафиксировать расчёт в D1, сохраняем локально:', err);
    }
  }

  const serverStates = serverLicense
    ? normalizeCalculationStates(serverLicense.calculationStates, {
        locked: serverLicense.locked,
        lockedAt: serverLicense.lockedAt,
        rawCipherPreview: serverLicense.rawCipherPreview,
        cipherSnapshot: serverLicense.cipherSnapshot,
        basementOverrides: serverLicense.basementOverrides,
        subject: serverLicense.subject,
        lastAppId: serverLicense.lastAppId,
        scope: serverLicense.scope,
      })
    : null;
  const serverSlot = serverStates?.[targetCalcKey] || null;

  const finalSlot: CalculationSlotState = {
    locked: serverSlot ? Boolean(serverSlot.locked) : true,
    lockedAt: serverSlot?.lockedAt || prevSlot?.lockedAt || new Date().toISOString(),
    rawCipherPreview: serverSlot?.rawCipherPreview || nextPreview,
    snapshot:
      serverSlot?.snapshot !== undefined
        ? serverSlot.snapshot
        : incomingSnapshot !== undefined
        ? incomingSnapshot
        : prevSlot?.snapshot ?? null,
    updatedAt: serverSlot?.updatedAt || new Date().toISOString(),
    revision: serverSlot?.revision ?? prevSlot?.revision ?? 0,
  };

  const mergedPostLockStates: CalculationStatesMap = {
    ...(serverStates ?? {}),
    [targetCalcKey]: finalSlot,
  };
  const subjectKeysForSelfLock = getCalculationKeysForSubject(subject);
  const selfLockSlots: Record<string, CalculationSlotState | null> = {};
  for (const k of subjectKeysForSelfLock) {
    selfLockSlots[k] = mergedPostLockStates[k] ?? getCalculationSlotState(k, subject, targetSession.keyHash) ?? null;
  }
  clientWrittenSlotSignatures.set(
    `${subject}:${targetSession.keyHash}`,
    JSON.stringify(selfLockSlots)
  );

  saveCalculationSlotLocally(subject, targetCalcKey, finalSlot, {
    keyHash: targetSession.keyHash,
    lastAppId: appId,
  });

  if (serverStates && serverLicense) {
    const prevCached = getCachedLicenseSnapshot(targetSession.keyHash);
    cacheLicenseSnapshot({
      keyHash: targetSession.keyHash,
      keyCode: prevCached?.keyCode,
      ownerName: prevCached?.ownerName,
      scope: serverLicense.scope ?? targetSession.scope,
      subject: serverLicense.subject ?? targetSession.subject,
      pairId: serverLicense.pairId ?? prevCached?.pairId ?? targetSession.keyHash.slice(0, 12),
      active: serverLicense.active !== false,
      activated: true,
      locked: Boolean(serverLicense.locked),
      lockedAt: serverLicense.lockedAt ?? null,
      isMaster: false,
      masterApps: targetSession.masterApps ?? [],
      enabledCalculations: targetSession.enabledCalculations ?? {},
      adminRevision: serverLicense.adminRevision ?? targetSession.adminRevision ?? 0,
      cipherSnapshot: serverLicense.cipherSnapshot ?? prevCached?.cipherSnapshot ?? null,
      basementOverrides: serverLicense.basementOverrides ?? prevCached?.basementOverrides ?? null,
      calculationStates: mergedPostLockStates,
      rawCipherPreview: serverLicense.rawCipherPreview ?? prevCached?.rawCipherPreview ?? '',
      lastAppId: serverLicense.lastAppId ?? appId,
      isCloud: true,
      cachedAt: new Date().toISOString(),
    });
  }

  dispatchLicenseChangeEvent();

  return {
    locked: finalSlot.locked,
    rawCipherPreview: finalSlot.rawCipherPreview || '',
    cipherSnapshot: !isSecondarySlot ? finalSlot.snapshot ?? null : null,
    basementOverrides: isSecondarySlot ? finalSlot.snapshot ?? null : null,
  };
}

const CLIENT_POLL_INTERVAL_MS = 15000;

/**
 * Фоновая синхронизация активных сессий текущего приложения с Cloudflare Workers + D1.
 * Сравнивает только расчёты текущего subject, чтобы изменения в других приложениях не влияли друг на друга.
 */
export function subscribeActiveLicenseCloud(
  subject: LicenseSubject = CURRENT_APP_SUBJECT,
  onSync?: (session: ActiveLicenseSession) => void,
  onRevoked?: (reason: string) => void
): () => void {
  if (typeof window === 'undefined' || !getConfiguredWorkerUrl()) {
    return () => {};
  }

  const appId = subjectToAppId(subject);
  const subjectKeys = getCalculationKeysForSubject(subject);
  const lastSyncedFingerprints = new Map<string, string>();
  let disposed = false;
  let inFlight = false;

  const pickSubjectSlots = (states: CalculationStatesMap) => {
    const picked: Record<string, CalculationSlotState | null> = {};
    for (const k of subjectKeys) {
      picked[k] = states[k] ?? null;
    }
    return picked;
  };

  const syncOnce = async () => {
    if (disposed || inFlight) return;
    const sessions = getAllActiveSessionsForSubject(subject);
    if (sessions.length === 0) return;

    inFlight = true;
    try {
      const checkedHashes = new Set<string>();
      for (const session of sessions) {
        if (disposed || checkedHashes.has(session.keyHash)) continue;
        checkedHashes.add(session.keyHash);

        let res: { exists: boolean; license?: CloudflarePublicLicenseState } | null = null;
        try {
          res = await cfPublicFetch<{ exists: boolean; license?: CloudflarePublicLicenseState }>(
            `/api/licenses/${encodeURIComponent(session.keyHash)}`,
            { method: 'GET' }
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err || '');
          if (msg.includes('404')) {
            res = { exists: false };
          } else {
            continue;
          }
        }

        if (!res || !res.exists || !res.license) {
          for (const s of sessions.filter((x) => x.keyHash === session.keyHash)) {
            saveActiveSession({ ...s, active: false });
          }
          onRevoked?.('Лицензия была удалена администратором.');
          continue;
        }

        const state = res.license;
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
        const nextStates = normalizeCalculationStates(state.calculationStates, {
          locked: state.locked,
          lockedAt: state.lockedAt,
          rawCipherPreview: state.rawCipherPreview,
          cipherSnapshot: state.cipherSnapshot,
          basementOverrides: state.basementOverrides,
          subject: state.subject,
          lastAppId: state.lastAppId,
          scope: state.scope,
        });

        const primaryKey = subjectKeys[0];
        const secondaryKey = subjectKeys[1];
        const nextPrimarySlot = primaryKey ? nextStates[primaryKey] : undefined;
        const nextSecondarySlot = secondaryKey ? nextStates[secondaryKey] : undefined;
        const nextSubjectLocked = nextIsMaster
          ? false
          : Boolean(nextPrimarySlot?.locked || nextSecondarySlot?.locked);

        const prevCached = getCachedLicenseSnapshot(session.keyHash);
        cacheLicenseSnapshot({
          keyHash: session.keyHash,
          keyCode: prevCached?.keyCode,
          ownerName: prevCached?.ownerName,
          scope: state.scope ?? session.scope,
          subject: state.subject ?? session.subject,
          pairId: state.pairId ?? session.keyHash.slice(0, 12),
          active: nextActive,
          activated: Boolean(state.activated),
          locked: Boolean(state.locked),
          lockedAt: state.lockedAt ?? null,
          isMaster: nextIsMaster,
          masterApps: nextMasterApps,
          enabledCalculations: nextEnabled,
          adminRevision: nextRevision,
          cipherSnapshot: state.cipherSnapshot ?? null,
          basementOverrides: state.basementOverrides ?? null,
          calculationStates: nextStates,
          rawCipherPreview: state.rawCipherPreview ?? '',
          lastAppId: state.lastAppId ?? appId,
          isCloud: true,
          cachedAt: new Date().toISOString(),
        });

        const nextSlotsObj = pickSubjectSlots(nextStates);
        const nextSlotsSig = JSON.stringify(nextSlotsObj);
        const selfSigKey = `${subject}:${session.keyHash}`;
        const selfLockSig = clientWrittenSlotSignatures.get(selfSigKey);

        for (const s of sessions.filter((x) => x.keyHash === session.keyHash)) {
          const prevStates = normalizeCalculationStates(s.calculationStates, {
            locked: s.locked,
            lockedAt: s.lockedAt,
            rawCipherPreview: s.rawCipherPreview,
            cipherSnapshot: s.cipherSnapshot,
            basementOverrides: s.basementOverrides,
            subject: s.subject,
            lastAppId: s.lastAppId || appId,
            scope: s.scope,
          });
          const prevFingerprint = JSON.stringify({
            active: s.active,
            slots: pickSubjectSlots(prevStates),
            masterApps: s.masterApps ?? [],
            isMaster: Boolean(s.isMaster),
            enabledCalculations: s.enabledCalculations ?? {},
            adminRevision: s.adminRevision ?? 0,
          });
          const nextFingerprint = JSON.stringify({
            active: nextActive,
            slots: nextSlotsObj,
            masterApps: nextMasterApps,
            isMaster: nextIsMaster,
            enabledCalculations: nextEnabled,
            adminRevision: nextRevision,
          });

          const entryKey = `${s.keyHash}:${s.scope}`;
          if (!lastSyncedFingerprints.has(entryKey)) {
            lastSyncedFingerprints.set(entryKey, prevFingerprint);
          }
          const knownFingerprint = lastSyncedFingerprints.get(entryKey);

          if (prevFingerprint !== nextFingerprint || knownFingerprint !== nextFingerprint) {
            const isOwnLockEcho =
              Boolean(selfLockSig && selfLockSig === nextSlotsSig) &&
              prevFingerprint === nextFingerprint;
            lastSyncedFingerprints.set(entryKey, nextFingerprint);
            if (isOwnLockEcho) {
              continue;
            }
            const mergedStates: CalculationStatesMap = {
              ...prevStates,
              ...nextStates,
            };
            const updatedSession: ActiveLicenseSession = {
              ...s,
              active: nextActive,
              locked: nextSubjectLocked,
              lockedAt: nextSubjectLocked
                ? nextPrimarySlot?.lockedAt || nextSecondarySlot?.lockedAt || state.lockedAt || null
                : null,
              rawCipherPreview:
                nextPrimarySlot?.rawCipherPreview || nextSecondarySlot?.rawCipherPreview || '',
              cipherSnapshot: nextPrimarySlot?.snapshot ?? null,
              basementOverrides: nextSecondarySlot?.snapshot ?? null,
              calculationStates: mergedStates,
              lastAppId: appId,
              isMaster: nextIsMaster,
              masterApps: nextMasterApps,
              enabledCalculations: nextEnabled,
              adminRevision: nextRevision,
            };
            saveActiveSession(updatedSession);
            onSync?.(updatedSession);

            if (!nextActive) {
              onRevoked?.('Лицензия была отключена администратором.');
            }
          }
        }
        if (selfLockSig && selfLockSig === nextSlotsSig) {
          clientWrittenSlotSignatures.delete(selfSigKey);
        }
      }
    } finally {
      inFlight = false;
    }
  };

  void syncOnce();

  const timer = window.setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    void syncOnce();
  }, CLIENT_POLL_INTERVAL_MS);

  const onFocus = () => {
    void syncOnce();
  };
  window.addEventListener('focus', onFocus);
  const unsubLocal = subscribeLicenseChanges(() => {
    void syncOnce();
  });
  const unsubCfRefresh = subscribeCloudflareDataRefresh(() => {
    void syncOnce();
  });

  return () => {
    disposed = true;
    window.clearInterval(timer);
    window.removeEventListener('focus', onFocus);
    unsubLocal();
    unsubCfRefresh();
  };
}
