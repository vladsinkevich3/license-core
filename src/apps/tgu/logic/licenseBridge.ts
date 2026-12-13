/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Мост лицензирования для модуля «ТГУ-Калькулятор» (БНТУ)
 * поверх единого облачного сервиса Cloudflare Workers + D1 (строго изолированный слот tgu_1).
 */

import {
  ActivationResult,
  LicenseScope,
  LicenseStatus,
  ManagedLicenseRecord,
} from '../../../types/licensing';
import {
  clearLicense,
  getActiveSession,
  getAllActiveSessionsForSubject,
  getCachedLicenseSnapshot,
  getCalculationSlotState,
  getLicenseStatus as coreGetLicenseStatus,
  hasCalculationAccess,
  isMasterLicenseActive as coreIsMasterLicenseActive,
  saveCalculationSlotLocally,
  subscribeLicenseChanges as coreSubscribeLicenseChanges,
} from '../../../logic/licenseCore';
import {
  subscribeActiveLicenseCloud,
  syncCalculationLockToCloud,
} from '../../../logic/cloudflareLicense';

export type { ActivationResult, LicenseScope, LicenseStatus, ManagedLicenseRecord };

const SUBJECT = 'tgu' as const;
const APP_ID = 'tgu' as const;
const CALC_KEY = 'tgu_1' as const;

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

export function isCalculationLocked(_scope: LicenseScope = 'cipher'): boolean {
  if (isMasterLicenseActive()) return false;
  const slot = getCalculationSlotState(CALC_KEY, SUBJECT);
  return Boolean(slot?.locked);
}

export function getLockedSnapshot<T = unknown>(_scope: LicenseScope = 'cipher'): T | null {
  const slot = getCalculationSlotState(CALC_KEY, SUBJECT);
  return (slot?.snapshot as T | null) ?? null;
}

export function clearCalculationLock(_scope: LicenseScope = 'cipher'): void {
  saveCalculationSlotLocally(SUBJECT, CALC_KEY, {
    locked: false,
    lockedAt: null,
    rawCipherPreview: '',
    snapshot: null,
  });
}

export function lockCalculation(
  _scope: LicenseScope,
  snapshot: unknown,
  rawPreview?: string
): void {
  if (isMasterLicenseActive()) return;
  const prevSlot = getCalculationSlotState(CALC_KEY, SUBJECT);
  const obj = snapshot && typeof snapshot === 'object' ? (snapshot as Record<string, unknown>) : null;
  saveCalculationSlotLocally(SUBJECT, CALC_KEY, {
    locked: true,
    lockedAt: prevSlot?.lockedAt || new Date().toISOString(),
    rawCipherPreview:
      rawPreview && rawPreview.trim()
        ? rawPreview.trim().slice(0, 200)
        : prevSlot?.rawCipherPreview || '',
    snapshot: obj,
    updatedAt: new Date().toISOString(),
    revision: prevSlot?.revision ?? 0,
  });
}

export async function syncLockToCloud(
  _scope: LicenseScope,
  snapshot: unknown,
  rawPreview?: string,
  _isInitialLock = false
): Promise<void> {
  const obj = snapshot && typeof snapshot === 'object' ? (snapshot as Record<string, unknown>) : null;
  await syncCalculationLockToCloud({
    subject: SUBJECT,
    appId: APP_ID,
    scope: 'cipher',
    calcKey: CALC_KEY,
    rawCipherPreview: rawPreview,
    cipherSnapshot: obj,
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
      const slot =
        session.calculationStates?.[CALC_KEY] ??
        getCalculationSlotState(CALC_KEY, SUBJECT, keyHash);
      const hasTguAccess =
        master ||
        Boolean(session.enabledCalculations?.tgu_1) ||
        isModuleAllowed('calc_5');

      handlers.onRemoteUpdate?.(
        {
          isMaster: master,
          locked: master ? false : Boolean(slot?.locked),
          hasTguAccess,
          rawCipherPreview: slot?.rawCipherPreview || '',
          cipherSnapshot: (slot?.snapshot ?? null) as Record<string, unknown> | null,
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
