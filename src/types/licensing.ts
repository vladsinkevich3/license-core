/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Единые типы для системы лицензирования и подключаемых GitHub-приложений
 */

export type BuiltInAppId = 'thermophysics' | 'ecology' | 'tgu';
export type AppId = BuiltInAppId | (string & {});

export type BuiltInLicenseSubject = 'teplofiz' | 'ecology' | 'tgu';
export type LicenseSubject = BuiltInLicenseSubject | (string & {});

export type StandardCalculationKey =
  | 'thermophysics_1'
  | 'thermophysics_2'
  | 'ecology_1'
  | 'ecology_2'
  | 'tgu_1';

export type CalculationKey = StandardCalculationKey | (string & {});

export type EnabledCalculationsMap = Record<string, boolean>;

export type LicensePresetId =
  | 'all'
  | 'thermophysics'
  | 'ecology'
  | 'tgu'
  | 'custom'
  | (string & {});

export type LicenseScope = 'cipher' | 'basement';

export interface CalculationDefinition {
  key: CalculationKey;
  appId: AppId;
  label: string;
  shortLabel: string;
  description: string;
  legacyScope: LicenseScope;
  isStandard?: boolean;
}

export interface RegisteredApp {
  id: string;
  title: string;
  shortTitle: string;
  githubRepo: string;
  githubUrl: string;
  description?: string;
  calculationKeys: CalculationKey[];
  isBuiltIn: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CalculationSlotState {
  locked: boolean;
  lockedAt?: string | null;
  rawCipherPreview?: string;
  snapshot?: Record<string, unknown> | null;
  updatedAt?: string | null;
  revision?: number;
}

export type CalculationStatesMap = Partial<Record<StandardCalculationKey, CalculationSlotState>> &
  Record<string, CalculationSlotState | undefined>;

export interface ManagedLicenseRecord {
  keyHash: string;
  keyCode: string;
  ownerName: string;
  telegram?: string;
  phone?: string;
  scope: LicenseScope;
  subject: LicenseSubject;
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
  notes?: string;
  isBuiltIn?: boolean;
  archived?: boolean;
  isMaster?: boolean;
  masterApps: string[];
  enabledCalculations: EnabledCalculationsMap;
  adminRevision: number;
  autoApproveChangeRequests?: boolean;
  createdBy?: string;
  createdAt?: string | null;
  updatedAt?: string | null;
  source?: 'cloud' | 'local';
  auditLog?: Array<{
    timestamp: string;
    action: string;
    details: string;
    author?: string;
  }>;
}

export type ChangeRequestStatus = 'pending' | 'approved' | 'rejected';

export interface ChangeRequestItem {
  fieldKey: string;
  fieldLabel: string;
  currentValue?: string;
  targetValue: string;
  isCustomProposal?: boolean;
}

export interface ChangeRequestRecord {
  id: string;
  appId: string;
  scope?: LicenseScope | string;
  requesterName: string;
  telegram?: string;
  phone?: string;
  keyHash?: string | null;
  keyPreview?: string | null;
  message: string;
  requestedCalculations?: string[];
  requestedChanges?: ChangeRequestItem[];
  status: ChangeRequestStatus;
  adminNote?: string;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
  autoApproved?: boolean;
  createdAt: string;
  updatedAt: string;
  source?: 'cloud' | 'local';
}

export interface ActiveLicenseSession {
  active: boolean;
  keyHash: string;
  scope: LicenseScope;
  subject: LicenseSubject;
  appId: AppId;
  activatedAt: string;
  isCloud?: boolean;
  locked?: boolean;
  lockedAt?: string | null;
  rawCipherPreview?: string;
  cipherSnapshot?: Record<string, unknown> | null;
  basementOverrides?: Record<string, unknown> | null;
  calculationStates?: CalculationStatesMap;
  lastAppId?: string | null;
  adminRevision?: number;
  isMaster?: boolean;
  masterApps?: string[];
  enabledCalculations?: EnabledCalculationsMap;
}

export interface ActivationResult {
  success: boolean;
  message: string;
  keyHash?: string;
  activatedScope?: LicenseScope;
  subject?: LicenseSubject;
  appId?: AppId;
  isCloud?: boolean;
  restored?: boolean;
  locked?: boolean;
  rawCipherPreview?: string;
  cipherSnapshot?: Record<string, unknown> | null;
  basementOverrides?: Record<string, unknown> | null;
  calculationStates?: CalculationStatesMap;
  lastAppId?: string | null;
  isMaster?: boolean;
  masterApps?: string[];
  enabledCalculations?: EnabledCalculationsMap;
  adminRevision?: number;
  wrongSubject?: boolean;
  disabled?: boolean;
  missingCalculationAccess?: boolean;
}

export interface CreateUnifiedLicenseParams {
  ownerName: string;
  telegram?: string;
  phone?: string;
  notes?: string;
  enabledCalculations: EnabledCalculationsMap;
  masterApps?: string[];
  autoApproveChangeRequests?: boolean;
}

export interface PaginatedLoadState {
  hasMore: boolean;
  totalLoaded: number;
  isLoadingMore: boolean;
}

export interface LicenseStatus {
  cipher: boolean;
  basement: boolean;
  anyActive: boolean;
  isMaster: boolean;
  masterApps: string[];
  enabledCalculations: EnabledCalculationsMap;
  calculationLocks?: Record<
    string,
    {
      locked: boolean;
      rawCipherPreview?: string;
      updatedAt?: string | null;
    }
  >;
  adminRevision: number;
  keyHash?: string;
}

export interface ChangeableFieldPreset {
  key: string;
  label: string;
  placeholder?: string;
}

