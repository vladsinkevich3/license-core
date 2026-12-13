/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Мост лицензирования для модуля «Теплофизика-Калькулятор»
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
  isMasterLicenseActive as coreIsMasterLicenseActive,
  saveActiveSession,
  subscribeLicenseChanges as coreSubscribeLicenseChanges,
} from '../../../logic/licenseCore';
import {
  subscribeActiveLicenseCloud,
  syncCalculationLockToCloud,
} from '../../../logic/cloudflareLicense';

export type { ActivationResult, LicenseScope, LicenseStatus, ManagedLicenseRecord };

const SUBJECT = 'teplofiz' as const;
const APP_ID = 'thermophysics' as const;

export function getLicenseStatus(): LicenseStatus {
  return coreGetLicenseStatus(SUBJECT);
}

export function isMasterLicenseActive(): boolean {
  return coreIsMasterLicenseActive(SUBJECT);
}

export function isWordExportLicensed(status?: LicenseStatus): boolean {
  const s = status || getLicenseStatus();
  return Boolean(s.isMaster || (s.cipher && s.basement));
}

export function getActiveKeyHash(scope: LicenseScope): string | null {
  const exact = getActiveSession(scope, SUBJECT);
  if (exact && exact.active) return exact.keyHash;
  const sessions = getAllActiveSessionsForSubject(SUBJECT);
  const firstActive = sessions.find((s) => s.active);
  return firstActive?.keyHash ?? null;
}

export function subscribeLicenseChanges(callback: () => void): () => void {
  return coreSubscribeLicenseChanges(callback);
}

export function isCalculationLocked(scope: LicenseScope): boolean {
  const state = getLockedStateForSubject(SUBJECT);
  if (state.isMaster) return false;
  return scope === 'basement' ? state.basementLocked : state.cipherLocked;
}

export function getLockedSnapshot<T = unknown>(scope: LicenseScope): T | null {
  const state = getLockedStateForSubject(SUBJECT);
  const raw = scope === 'basement' ? state.basementOverrides : state.cipherSnapshot;
  return (raw as T | null) ?? null;
}

export function clearCalculationLock(scope: LicenseScope): void {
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

export function formatBasementPreview(ov: Record<string, unknown> | undefined | null): string {
  if (!ov || typeof ov !== 'object') return 'Подвал';
  const l = ov.basementLengthM;
  const b = ov.basementWidthM;
  const f = ov.basementFloorArea;
  const parts: string[] = [];
  if (l && b) parts.push(`${l}×${b} м`);
  if (f) parts.push(`F=${f} м²`);
  if (ov.basementHeightM) parts.push(`H=${ov.basementHeightM} м`);
  return parts.length > 0 ? parts.join(', ') : `Подвал (${Object.keys(ov).length} парам.)`;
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
  rawCipherPreview?: string;
  cipherSnapshot?: Record<string, unknown> | null;
  basementOverrides?: Record<string, unknown> | null;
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
      const scopeLocked = master
        ? false
        : scope === 'basement'
        ? state.basementLocked
        : state.cipherLocked;

      handlers.onRemoteUpdate?.(
        {
          isMaster: master,
          locked: scopeLocked,
          rawCipherPreview: session.rawCipherPreview || state.rawCipherPreview,
          cipherSnapshot: (session.cipherSnapshot ?? state.cipherSnapshot) as Record<string, unknown> | null,
          basementOverrides: (session.basementOverrides ?? state.basementOverrides) as Record<string, unknown> | null,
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
