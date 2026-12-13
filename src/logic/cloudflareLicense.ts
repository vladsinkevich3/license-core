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
  EnabledCalculationsMap,
  LicenseScope,
  LicenseSubject,
} from '../types/licensing';
import {
  CURRENT_APP_SUBJECT,
  hasAnyAccessForApp,
  hasCalculationAccessForAppScope,
  isMasterForApp,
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
  activateLicenseLocal,
  cacheLicenseSnapshot,
  dispatchLicenseChangeEvent,
  getAllActiveSessionsForSubject,
  getCachedLicenseSnapshot,
  hashLicenseKey,
  saveActiveSession,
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
  rawCipherPreview?: string;
  cipherSnapshot?: Record<string, unknown> | null;
  basementOverrides?: Record<string, unknown> | null;
}

/**
 * Фиксирует расчёт за активным не-мастер ключом в Cloudflare D1 и локальной сессии.
 * Возвращает актуальное состояние (учитывая серверную защиту от перезаписи уже зафиксированного шифра).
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
  const sessions = getAllActiveSessionsForSubject(subject);
  const targetSession =
    (params.scope ? sessions.find((s) => s.scope === params.scope && s.active) : null) ||
    sessions.find((s) => s.active);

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

  const prevCached = getCachedLicenseSnapshot(targetSession.keyHash);
  const nextPreview =
    (params.rawCipherPreview || '').trim() ||
    targetSession.rawCipherPreview ||
    prevCached?.rawCipherPreview ||
    '';

  const bodyPayload: Record<string, unknown> = {
    activated: true,
    locked: true,
    lastAppId: appId,
    ...(nextPreview ? { rawCipherPreview: nextPreview } : {}),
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

  const finalLocked = serverLicense ? Boolean(serverLicense.locked) : true;
  const finalPreview = serverLicense?.rawCipherPreview ?? nextPreview;
  const finalCipher =
    serverLicense?.cipherSnapshot !== undefined
      ? serverLicense.cipherSnapshot
      : params.cipherSnapshot !== undefined
      ? params.cipherSnapshot
      : targetSession.cipherSnapshot ?? prevCached?.cipherSnapshot ?? null;
  const finalBasement =
    serverLicense?.basementOverrides !== undefined
      ? serverLicense.basementOverrides
      : params.basementOverrides !== undefined
      ? params.basementOverrides
      : targetSession.basementOverrides ?? prevCached?.basementOverrides ?? null;

  for (const s of sessions) {
    const updatedSession: ActiveLicenseSession = {
      ...s,
      locked: finalLocked,
      lockedAt: serverLicense?.lockedAt ?? s.lockedAt ?? new Date().toISOString(),
      rawCipherPreview: finalPreview,
      cipherSnapshot: finalCipher,
      basementOverrides: finalBasement,
      lastAppId: serverLicense?.lastAppId ?? appId,
    };
    saveActiveSession(updatedSession);
  }

  cacheLicenseSnapshot({
    keyHash: targetSession.keyHash,
    scope: serverLicense?.scope ?? targetSession.scope,
    subject: serverLicense?.subject ?? targetSession.subject,
    pairId: serverLicense?.pairId ?? prevCached?.pairId ?? targetSession.keyHash.slice(0, 12),
    active: true,
    activated: true,
    locked: finalLocked,
    lockedAt: serverLicense?.lockedAt ?? new Date().toISOString(),
    isMaster: false,
    masterApps: targetSession.masterApps ?? [],
    enabledCalculations: targetSession.enabledCalculations ?? {},
    adminRevision: serverLicense?.adminRevision ?? targetSession.adminRevision ?? 0,
    cipherSnapshot: finalCipher,
    basementOverrides: finalBasement,
    rawCipherPreview: finalPreview,
    lastAppId: serverLicense?.lastAppId ?? appId,
    isCloud: true,
    cachedAt: new Date().toISOString(),
  });

  dispatchLicenseChangeEvent();

  return {
    locked: finalLocked,
    rawCipherPreview: finalPreview,
    cipherSnapshot: finalCipher,
    basementOverrides: finalBasement,
  };
}

const CLIENT_POLL_INTERVAL_MS = 15000;

/**
 * Фоновая синхронизация активных сессий текущего приложения с Cloudflare Workers + D1.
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
  let disposed = false;
  let inFlight = false;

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
        const nextLocked = nextIsMaster ? false : Boolean(state.locked);

        cacheLicenseSnapshot({
          keyHash: session.keyHash,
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
          rawCipherPreview: state.rawCipherPreview ?? '',
          lastAppId: state.lastAppId ?? appId,
          isCloud: true,
          cachedAt: new Date().toISOString(),
        });

        for (const s of sessions.filter((x) => x.keyHash === session.keyHash)) {
          const prevFingerprint = JSON.stringify({
            active: s.active,
            locked: Boolean(s.locked),
            rawCipherPreview: s.rawCipherPreview ?? '',
            cipherSnapshot: s.cipherSnapshot ?? null,
            basementOverrides: s.basementOverrides ?? null,
            masterApps: s.masterApps ?? [],
            isMaster: Boolean(s.isMaster),
            enabledCalculations: s.enabledCalculations ?? {},
            adminRevision: s.adminRevision ?? 0,
          });
          const nextFingerprint = JSON.stringify({
            active: nextActive,
            locked: nextLocked,
            rawCipherPreview: state.rawCipherPreview ?? '',
            cipherSnapshot: state.cipherSnapshot ?? null,
            basementOverrides: state.basementOverrides ?? null,
            masterApps: nextMasterApps,
            isMaster: nextIsMaster,
            enabledCalculations: nextEnabled,
            adminRevision: nextRevision,
          });

          if (prevFingerprint !== nextFingerprint) {
            const updatedSession: ActiveLicenseSession = {
              ...s,
              active: nextActive,
              locked: nextLocked,
              lockedAt: state.lockedAt ?? null,
              rawCipherPreview: state.rawCipherPreview ?? '',
              cipherSnapshot: state.cipherSnapshot ?? null,
              basementOverrides: state.basementOverrides ?? null,
              lastAppId: state.lastAppId ?? appId,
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
