/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Мост лицензирования для модуля «ТГУ-Калькулятор» (БНТУ)
 * поверх единого облачного сервиса Cloudflare Workers + D1.
 */

import {
  ActivationResult,
  ActiveLicenseSession,
  LicenseScope,
  LicenseStatus,
  ManagedLicenseRecord,
} from '../../../types/licensing';
import {
  clearLicense,
  getActiveSession,
  getAllActiveSessionsForSubject,
  getCachedLicenseSnapshot,
  getLicenseStatus as coreGetLicenseStatus,
  getLockedStateForSubject,
  hasCalculationAccess,
  isMasterLicenseActive as coreIsMasterLicenseActive,
  saveActiveSession,
  subscribeLicenseChanges as coreSubscribeLicenseChanges,
} from '../../../logic/licenseCore';
import {
  subscribeActiveLicenseCloud,
  syncCalculationLockToCloud,
} from '../../../logic/cloudflareLicense';

export type { ActivationResult, LicenseScope, LicenseStatus, ManagedLicenseRecord };

const SUBJECT = 'tgu' as const;
const APP_ID = 'tgu' as const;

export function getLicenseStatus(): LicenseStatus {
  return coreGetLicenseStatus(SUBJECT);
}

export function isMasterLicenseActive(): boolean {
  return coreIsMasterLicenseActive(SUBJECT);
}

export function isModuleAllowed(mod: 'calc_1' | 'calc_2' | 'calc_3' | 'calc_4' | 'calc_5'): boolean {
  if (mod === 'calc_1') return hasCalculationAccess('thermophysics_1', 'teplofiz');
  if (mod === 'calc_2') return hasCalculationAccess('thermophysics_2', 'teplofiz');
  if (mod === 'calc_3') return hasCalculationAccess('ecology_1', 'ecology');
  if (mod === 'calc_4') return hasCalculationAccess('ecology_2', 'ecology');
  return hasCalculationAccess('tgu_1', SUBJECT);
}

export function isTguAccessGranted(status?: LicenseStatus): boolean {
  if (isMasterLicenseActive()) return true;
  const s = status || getLicenseStatus();
  return Boolean(s.cipher || s.basement || isModuleAllowed('calc_5'));
}

export function getActiveKeyHash(scope: LicenseScope = 'cipher'): string | null {
  const exact = getActiveSession(scope, SUBJECT);
  if (exact && exact.active) return exact.keyHash;
  const sessions = getAllActiveSessionsForSubject(SUBJECT);
  const firstActive = sessions.find((s) => s.active);
  return firstActive?.keyHash ?? null;
}

export function subscribeLicenseChanges(callback: () => void): () => void {
  return coreSubscribeLicenseChanges(callback);
}

export function isCalculationLocked(scope: LicenseScope = 'cipher'): boolean {
  const state = getLockedStateForSubject(SUBJECT);
  if (state.isMaster) return false;
  return scope === 'basement' ? state.basementLocked : state.cipherLocked;
}

export function getLockedSnapshot<T = unknown>(scope: LicenseScope = 'cipher'): T | null {
  const state = getLockedStateForSubject(SUBJECT);
  const raw = scope === 'basement' ? state.basementOverrides : state.cipherSnapshot;
  return (raw as T | null) ?? null;
}

export function clearCalculationLock(scope: LicenseScope = 'cipher'): void {
  const sessions = getAllActiveSessionsForSubject(SUBJECT);
  for (const s of sessions) {
    const next: ActiveLicenseSession = {
      ...s,
      ...(scope === 'basement' ? { basementOverrides: null } : { cipherSnapshot: null }),
    };
    const stillHasOther = Boolean(
      (next.cipherSnapshot && Object.keys(next.cipherSnapshot).length > 0) ||
        (next.basementOverrides && Object.keys(next.basementOverrides).length > 0)
    );
    next.locked = stillHasOther;
    saveActiveSession(next);
  }
}

export function lockCalculation(
  scope: LicenseScope,
  snapshot: unknown,
  rawPreview?: string
): void {
  if (isMasterLicenseActive()) return;
  const sessions = getAllActiveSessionsForSubject(SUBJECT);
  const obj = snapshot && typeof snapshot === 'object' ? (snapshot as Record<string, unknown>) : null;
  for (const s of sessions) {
    if (!s.active) continue;
    const updated: ActiveLicenseSession = {
      ...s,
      locked: true,
      lockedAt: s.lockedAt || new Date().toISOString(),
      rawCipherPreview:
        rawPreview && rawPreview.trim()
          ? rawPreview.trim().slice(0, 200)
          : s.rawCipherPreview || '',
      ...(scope === 'basement' ? { basementOverrides: obj } : { cipherSnapshot: obj }),
    };
    saveActiveSession(updated);
  }
}

export async function syncLockToCloud(
  scope: LicenseScope,
  snapshot: unknown,
  rawPreview?: string,
  _isInitialLock = false
): Promise<void> {
  const obj = snapshot && typeof snapshot === 'object' ? (snapshot as Record<string, unknown>) : null;
  await syncCalculationLockToCloud({
    subject: SUBJECT,
    appId: APP_ID,
    scope,
    rawCipherPreview: rawPreview,
    ...(scope === 'basement' ? { basementOverrides: obj } : { cipherSnapshot: obj }),
  });
}

export interface CloudSyncPayload {
  isMaster: boolean;
  locked: boolean;
  hasTguAccess: boolean;
  rawCipherPreview?: string;
  cipherSnapshot?: Record<string, unknown> | null;
}

export function subscribeToActiveLicenseCloud(
  scope: LicenseScope,
  keyHash: string,
  handlers: {
    onRevoked?: () => void;
    onRemoteUpdate?: (payload: CloudSyncPayload, isAdminPush: boolean) => void;
  }
): () => void {
  const cached = getCachedLicenseSnapshot(keyHash);
  let lastRev = cached?.adminRevision ?? 0;

  return subscribeActiveLicenseCloud(
    SUBJECT,
    (session) => {
      if (session.keyHash !== keyHash) return;
      const isPush = (session.adminRevision ?? 0) > lastRev;
      lastRev = session.adminRevision ?? lastRev;
      if (!session.active) {
        clearLicense(scope, SUBJECT);
        handlers.onRevoked?.();
        return;
      }
      const master = Boolean(session.isMaster || isMasterLicenseActive());
      const state = getLockedStateForSubject(SUBJECT);
      const hasTguAccess =
        master ||
        Boolean(session.enabledCalculations?.tgu_1) ||
        isModuleAllowed('calc_5');

      handlers.onRemoteUpdate?.(
        {
          isMaster: master,
          locked: master ? false : state.cipherLocked,
          hasTguAccess,
          rawCipherPreview: session.rawCipherPreview || state.rawCipherPreview,
          cipherSnapshot: (session.cipherSnapshot ?? state.cipherSnapshot) as Record<string, unknown> | null,
        },
        isPush
      );
    },
    () => {
      clearLicense(scope, SUBJECT);
      handlers.onRevoked?.();
    }
  );
}
