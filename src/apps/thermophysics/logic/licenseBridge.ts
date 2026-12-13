/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Мост лицензирования для модуля «Теплофизика-Калькулятор»
 * поверх единого облачного сервиса Cloudflare Workers + D1 (строго изолированные слоты).
 */

import {
  ActivationResult,
  LicenseScope,
  LicenseStatus,
  ManagedLicenseRecord,
  StandardCalculationKey,
} from '../../../types/licensing';
import {
  clearLicense,
  getActiveSession,
  getAllActiveSessionsForSubject,
  getCachedLicenseSnapshot,
  getCalculationSlotState,
  getLicenseStatus as coreGetLicenseStatus,
  isMasterLicenseActive as coreIsMasterLicenseActive,
  saveCalculationSlotLocally,
  subscribeLicenseChanges as coreSubscribeLicenseChanges,
} from '../../../logic/licenseCore';
import {
  subscribeActiveLicenseCloud,
  syncCalculationLockToCloud,
} from '../../../logic/cloudflareLicense';

export type { ActivationResult, LicenseScope, LicenseStatus, ManagedLicenseRecord };

const SUBJECT = 'teplofiz' as const;
const APP_ID = 'thermophysics' as const;

function scopeToCalcKey(scope: LicenseScope): StandardCalculationKey {
  return scope === 'basement' ? 'thermophysics_2' : 'thermophysics_1';
}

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
  if (isMasterLicenseActive()) return false;
  const slot = getCalculationSlotState(scopeToCalcKey(scope), SUBJECT);
  return Boolean(slot?.locked);
}

export function getLockedSnapshot<T = unknown>(scope: LicenseScope): T | null {
  const slot = getCalculationSlotState(scopeToCalcKey(scope), SUBJECT);
  return (slot?.snapshot as T | null) ?? null;
}

export function clearCalculationLock(scope: LicenseScope): void {
  const calcKey = scopeToCalcKey(scope);
  saveCalculationSlotLocally(SUBJECT, calcKey, {
    locked: false,
    lockedAt: null,
    rawCipherPreview: '',
    snapshot: null,
  });
}

export function lockCalculation(
  scope: LicenseScope,
  snapshot: unknown,
  rawPreview?: string
): void {
  if (isMasterLicenseActive()) return;
  const calcKey = scopeToCalcKey(scope);
  const prevSlot = getCalculationSlotState(calcKey, SUBJECT);
  const obj = snapshot && typeof snapshot === 'object' ? (snapshot as Record<string, unknown>) : null;
  saveCalculationSlotLocally(SUBJECT, calcKey, {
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

export function formatBasementPreview(ov: Record<string, unknown> | undefined | null): string {
  if (!ov || typeof ov !== 'object') return 'Подвал';
  const plan = (ov.basementPlan as Record<string, unknown> | undefined) || ov;
  const l = plan.longSide ?? ov.basementLengthM;
  const b = plan.shortSide ?? ov.basementWidthM;
  const f = plan.floorArea ?? ov.basementFloorArea;
  const parts: string[] = [];
  if (l && b) parts.push(`${l}×${b} м`);
  if (f) parts.push(`F=${f} м²`);
  if (plan.basementHeight ?? ov.basementHeightM) parts.push(`H=${plan.basementHeight ?? ov.basementHeightM} м`);
  return parts.length > 0 ? parts.join(', ') : `Подвал (${Object.keys(ov).length} парам.)`;
}

export async function syncLockToCloud(
  scope: LicenseScope,
  snapshot: unknown,
  rawPreview?: string,
  _isInitialLock = false
): Promise<void> {
  const obj = snapshot && typeof snapshot === 'object' ? (snapshot as Record<string, unknown>) : null;
  const calcKey = scopeToCalcKey(scope);
  await syncCalculationLockToCloud({
    subject: SUBJECT,
    appId: APP_ID,
    scope,
    calcKey,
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
  const calcKey = scopeToCalcKey(scope);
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
        session.calculationStates?.[calcKey] ??
        getCalculationSlotState(calcKey, SUBJECT, keyHash);
      const scopeLocked = master ? false : Boolean(slot?.locked);
      const snap = (slot?.snapshot ?? null) as Record<string, unknown> | null;

      handlers.onRemoteUpdate?.(
        {
          isMaster: master,
          locked: scopeLocked,
          rawCipherPreview: slot?.rawCipherPreview || '',
          cipherSnapshot: scope === 'cipher' ? snap : null,
          basementOverrides: scope === 'basement' ? snap : null,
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
