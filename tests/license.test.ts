import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// Minimal browser environment shim for localStorage & window events
class MemoryStorage {
  private data = new Map<string, string>();
  getItem(key: string) {
    return this.data.has(key) ? this.data.get(key)! : null;
  }
  setItem(key: string, val: string) {
    this.data.set(key, String(val));
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  clear() {
    this.data.clear();
  }
}

const storage = new MemoryStorage();
const listeners = new Map<string, Set<EventListener>>();

(globalThis as Record<string, unknown>).window = {
  localStorage: storage,
  location: { hostname: 'localhost' },
  addEventListener(type: string, cb: EventListener) {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type)!.add(cb);
  },
  removeEventListener(type: string, cb: EventListener) {
    listeners.get(type)?.delete(cb);
  },
  dispatchEvent(ev: Event) {
    listeners.get(ev.type)?.forEach((cb) => cb(ev));
    return true;
  },
};

if (typeof (globalThis as Record<string, unknown>).CustomEvent === 'undefined') {
  (globalThis as Record<string, unknown>).CustomEvent = class CustomEvent extends Event {
    detail: unknown;
    constructor(type: string, init?: { detail?: unknown }) {
      super(type);
      this.detail = init?.detail;
    }
  };
}

import {
  MAX_MASTER_KEYS_PER_APP,
  STANDARD_CALCULATION_KEYS,
  getAllRegisteredApps,
  hasCalculationAccessForAppScope,
  isMasterForApp,
  normalizeEnabledCalculations,
  normalizeMasterApps,
  replaceConnectedGitHubAppsFromCloud,
  resolveCalculationKeyForAppScope,
  saveConnectedGitHubApp,
  removeConnectedGitHubApp,
} from '../src/logic/appRegistry';
import {
  activateLicenseLocal,
  BUILT_IN_KEYS,
  cacheLicenseSnapshot,
  clearAllLicenses,
  createUnifiedLicenseLocal,
  generateUnifiedLicenseKey,
  getCachedLicenseSnapshot,
  getLicenseStatus,
  hasCalculationAccess,
  getAllLocalManagedLicenses,
  hashLicenseKey,
  setLocalLicenseAutoApprove,
  setLocalLicensesActive,
  toggleLocalMasterKeyForApp,
  updateLocalLicenseCalculationParams,
} from '../src/logic/licenseCore';
import {
  getAllowedModulesList,
  inferLegacyScopeFromCalculations,
  isStrictCentralOnlyMode,
  setCentralHubOptions,
} from '../src/logic/firebaseLicense';
import {
  formatChangeRequestSummaryText,
  getLocalChangeRequests,
  normalizeIncomingChangeRequestDoc,
  submitChangeRequest,
} from '../src/logic/changeRequestsService';
import {
  buildEcologyChangeRequestModalTsx,
  buildEcologyChangeRequestsLogicTs,
  patchClientAppTsxAutoKey,
  patchClientFirebaseTs,
  patchEcologyAppTsxForChangeRequests,
  patchEcologyEconomicsCalculatorTsx,
  patchEcologyTaskCipherInputTsx,
  patchFirebaseLicenseTsStrictCentral,
  patchLocalLicenseTsStrictCentral,
  patchTguChangeRequestsTs,
} from '../src/logic/githubRepoSync';

beforeEach(() => {
  storage.clear();
});

test('hashLicenseKey is deterministic and case-insensitive', async () => {
  const h1 = await hashLicenseKey(' uni-abcd-1234-wxyz ');
  const h2 = await hashLicenseKey('UNI-ABCD-1234-WXYZ');
  assert.equal(h1, h2);
  assert.equal(h1.length, 64);
});

test('generateUnifiedLicenseKey matches UNI-XXXX-XXXX-XXXX pattern', () => {
  const key = generateUnifiedLicenseKey();
  assert.match(key, /^UNI-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
});

test('5 standard calculations and legacy inference work properly', () => {
  assert.equal(STANDARD_CALCULATION_KEYS.length, 5);
  const tfCipher = normalizeEnabledCalculations(undefined, {
    subject: 'teplofiz',
    scope: 'cipher',
    keyCode: 'CIPHER-DEMO-2026-X1',
  });
  assert.equal(tfCipher.thermophysics_1, true);
  assert.equal(tfCipher.thermophysics_2, false);

  const uniDefault = normalizeEnabledCalculations(undefined, {
    keyCode: 'UNI-1111-2222-3333',
  });
  for (const k of STANDARD_CALCULATION_KEYS) {
    assert.equal(uniDefault[k], true);
  }
});

test('unified key enforces per-calculation permissions across all 3 GitHub apps', async () => {
  const created = await createUnifiedLicenseLocal({
    ownerName: 'Иванов И. И.',
    telegram: '@ivanov_bntu',
    enabledCalculations: {
      thermophysics_1: true,
      thermophysics_2: false,
      ecology_1: true,
      ecology_2: false,
      tgu_1: false,
    },
  });

  // Thermophysics scope 'cipher' allowed, 'basement' denied
  const tfCipher = await activateLicenseLocal('cipher', created.keyCode, 'teplofiz', 'thermophysics');
  assert.equal(tfCipher.success, true);
  assert.equal(hasCalculationAccess('thermophysics_1', 'teplofiz'), true);
  assert.equal(hasCalculationAccess('thermophysics_2', 'teplofiz'), false);

  const tfBasement = await activateLicenseLocal('basement', created.keyCode, 'teplofiz', 'thermophysics');
  assert.equal(tfBasement.success, false);
  assert.equal(tfBasement.missingCalculationAccess, true);

  // Ecology scope 'cipher' allowed
  const ecoCipher = await activateLicenseLocal('cipher', created.keyCode, 'ecology', 'ecology');
  assert.equal(ecoCipher.success, true);

  // TGU denied
  const tguAttempt = await activateLicenseLocal('cipher', created.keyCode, 'tgu', 'tgu');
  assert.equal(tguAttempt.success, false);
  assert.equal(tguAttempt.wrongSubject, true);

  // Deactivating the license revokes local activation
  setLocalLicensesActive([created.keyHash], false);
  const disabledAttempt = await activateLicenseLocal('cipher', created.keyCode, 'teplofiz', 'thermophysics');
  assert.equal(disabledAttempt.success, false);
  assert.equal(disabledAttempt.disabled, true);
});

test('master licenses enforce limit of 3 per app independently', async () => {
  const keys = [];
  for (let i = 0; i < 4; i++) {
    keys.push(
      await createUnifiedLicenseLocal({
        ownerName: `Master ${i + 1}`,
        enabledCalculations: { thermophysics_1: true },
      })
    );
  }

  for (let i = 0; i < MAX_MASTER_KEYS_PER_APP; i++) {
    const res = toggleLocalMasterKeyForApp(keys[i].keyHash, 'tgu', true);
    assert.equal(res.ok, true);
  }

  // 4th master for same app fails
  const overflow = toggleLocalMasterKeyForApp(keys[3].keyHash, 'tgu', true);
  assert.equal(overflow.ok, false);

  // Same key can still be master for another app independently
  const otherApp = toggleLocalMasterKeyForApp(keys[3].keyHash, 'ecology', true);
  assert.equal(otherApp.ok, true);
  assert.equal(isMasterForApp(normalizeMasterApps(['ecology']), 'ecology'), true);
  assert.equal(isMasterForApp(normalizeMasterApps(['ecology']), 'tgu'), false);
});

test('offline snapshot caching preserves permissions when offline', async () => {
  const key = 'UNI-OFFL-LINE-CACH';
  const keyHash = await hashLicenseKey(key);

  cacheLicenseSnapshot({
    keyHash,
    scope: 'cipher',
    subject: 'teplofiz',
    pairId: 'uni_offline_test',
    active: true,
    activated: true,
    locked: false,
    isMaster: false,
    masterApps: ['ecology'],
    enabledCalculations: {
      thermophysics_1: true,
      thermophysics_2: true,
      ecology_1: false,
      ecology_2: false,
      tgu_1: false,
    },
    adminRevision: 3,
    cachedAt: new Date().toISOString(),
  });

  const cached = getCachedLicenseSnapshot(keyHash);
  assert.ok(cached);
  assert.equal(cached?.adminRevision, 3);

  const offlineTf = await activateLicenseLocal('basement', key, 'teplofiz', 'thermophysics');
  assert.equal(offlineTf.success, true);
  assert.equal(getLicenseStatus('teplofiz').basement, true);

  // Ecology succeeds due to masterApps: ['ecology'] even though ecology_1 flag is false
  const offlineEco = await activateLicenseLocal('cipher', key, 'ecology', 'ecology');
  assert.equal(offlineEco.success, true);
  assert.equal(offlineEco.isMaster, true);

  clearAllLicenses('teplofiz');
  assert.equal(getLicenseStatus('teplofiz').anyActive, false);
});

test('custom GitHub apps registration & cloud replacement work cleanly', () => {
  const added = saveConnectedGitHubApp({
    id: 'aerodynamics',
    title: 'Аэродинамика',
    shortTitle: 'Аэро',
    githubRepo: 'vladsinkevich3/aero-calc',
    githubUrl: 'https://github.com/vladsinkevich3/aero-calc',
    calculationKeys: ['thermophysics_1', 'tgu_1'],
  });

  assert.equal(added.id, 'aerodynamics');
  assert.equal(resolveCalculationKeyForAppScope('aerodynamics', 'cipher'), 'thermophysics_1');
  assert.equal(resolveCalculationKeyForAppScope('aerodynamics', 'basement'), 'tgu_1');
  assert.equal(
    hasCalculationAccessForAppScope({ thermophysics_1: true }, [], 'aerodynamics', 'cipher'),
    true
  );

  assert.ok(getAllRegisteredApps().some((a) => a.id === 'aerodynamics'));
  removeConnectedGitHubApp('aerodynamics');
  assert.ok(!getAllRegisteredApps().some((a) => a.id === 'aerodynamics'));

  replaceConnectedGitHubAppsFromCloud([
    {
      id: 'hydraulics',
      title: 'Гидравлика',
      shortTitle: 'Гидр',
      githubRepo: 'vladsinkevich3/hydraulics',
      githubUrl: 'https://github.com/vladsinkevich3/hydraulics',
      calculationKeys: ['ecology_2'],
      isBuiltIn: false,
    },
  ]);
  assert.ok(getAllRegisteredApps().some((a) => a.id === 'hydraulics'));
});

test('submitChangeRequest always tags source appId and formats summary', async () => {
  const req = await submitChangeRequest({
    appId: 'tgu',
    requesterName: 'Петров П. П.',
    telegram: '@petrov_tgu',
    requestedCalculations: ['tgu_1'],
    requestedChanges: [
      {
        fieldKey: 'fuelCode',
        fieldLabel: 'Шифр топлива',
        currentValue: '01',
        targetValue: '31 — Природный газ',
      },
    ],
    message: 'Прошу сменить вариант',
  });

  assert.equal(req.appId, 'tgu');
  assert.equal(req.status, 'pending');
  const stored = getLocalChangeRequests();
  assert.equal(stored.length, 1);
  assert.equal(stored[0].appId, 'tgu');

  const summary = formatChangeRequestSummaryText(req);
  assert.match(summary, /tgu/);
  assert.match(summary, /31 — Природный газ/);
});

test('strictCentralOnly disables built-in local key fallback while still honoring cached snapshots', async () => {
  const builtInSample = BUILT_IN_KEYS[0];

  // With fallback allowed (default), built-in key succeeds locally
  const localAllowed = await activateLicenseLocal(
    builtInSample.scope,
    builtInSample.code,
    builtInSample.subject
  );
  assert.equal(localAllowed.success, true);

  // With strict mode (allowBuiltInFallback: false), built-in local keys are rejected
  const strictRejected = await activateLicenseLocal(
    builtInSample.scope,
    builtInSample.code,
    builtInSample.subject,
    undefined,
    { allowBuiltInFallback: false }
  );
  assert.equal(strictRejected.success, false);

  // If a cloud snapshot was previously cached for a key, offline cache still works in strict mode
  const cachedKey = 'UNI-STRI-CTCA-CHED';
  const cachedHash = await hashLicenseKey(cachedKey);
  cacheLicenseSnapshot({
    keyHash: cachedHash,
    scope: 'cipher',
    subject: 'tgu',
    pairId: 'strict_cache_pair',
    active: true,
    activated: true,
    locked: false,
    isMaster: false,
    masterApps: [],
    enabledCalculations: {
      thermophysics_1: false,
      thermophysics_2: false,
      ecology_1: false,
      ecology_2: false,
      tgu_1: true,
    },
    adminRevision: 2,
    cachedAt: new Date().toISOString(),
  });
  const strictCached = await activateLicenseLocal('cipher', cachedKey, 'tgu', 'tgu', {
    allowBuiltInFallback: false,
  });
  assert.equal(strictCached.success, true);

  setCentralHubOptions({ strictCentralOnly: true });
  assert.equal(isStrictCentralOnlyMode(), true);
  setCentralHubOptions({ strictCentralOnly: false });
  assert.equal(isStrictCentralOnlyMode(), false);
});

test('getAllowedModulesList and inferLegacyScopeFromCalculations stay compatible with TGU-lock and legacy apps', () => {
  const modules = getAllowedModulesList({
    thermophysics_1: true,
    thermophysics_2: false,
    ecology_1: true,
    ecology_2: false,
    tgu_1: true,
  });
  assert.deepEqual(modules, ['thermophysics_1', 'ecology_1', 'tgu_1']);

  assert.equal(
    inferLegacyScopeFromCalculations({
      thermophysics_1: false,
      thermophysics_2: true,
      ecology_1: false,
      ecology_2: false,
      tgu_1: false,
    }),
    'basement'
  );
  assert.equal(
    inferLegacyScopeFromCalculations({
      thermophysics_1: true,
      thermophysics_2: true,
      ecology_1: false,
      ecology_2: false,
      tgu_1: false,
    }),
    'cipher'
  );
});

test('githubRepoSync self-heals broken regex artifacts and produces idempotent valid patches', () => {
  const brokenLocal = `
export const BUILT_IN_KEYS = [{ code: 'DEMO-1', hash: 'abc', scope: 'cipher' }];
export function validateLocal(localRec: any) {
  if (localRec.appDomain === 'other') {
    return false;
  } else /* Единый ключ Центра поддерживается во всех расчётах Экологии */;
    }
  return true;
}
`;
  const healedLocal1 = patchLocalLicenseTsStrictCentral(brokenLocal, 'ecology');
  const healedLocal2 = patchLocalLicenseTsStrictCentral(healedLocal1, 'ecology');
  assert.equal(healedLocal1, healedLocal2);
  assert.ok(!healedLocal1.includes("DEMO-1"));
  assert.ok(!healedLocal1.includes('Экологии */;\n    }'));

  const brokenFb = `
const LICENSES_COL = 'licenses';
interface CloudLicenseStateDoc {
  isMaster?: boolean;
  masterApps?: string[];
  enabledCalculations?: Record<string, boolean>;
  allowedModules?: Record<string, boolean>;
  masterApps?: string[];
  enabledCalculations?: Record<string, boolean>;
  allowedModules?: Record<string, boolean>;
}
export async function activateLicenseWithCloud(scope: any, key: string) {
  if (false) {
    return {
      success: false,
      message: 'Для этого ключа не открыт доступ к выбранному расчёту в Едином Центре Лицензий.',
    };
  }», а не «\${SCOPES_INFO[scope].title}».
    };
  }
  const extra = \`Keep \${SCOPES_INFO[scope].title} safe\`;
  return { success: true };
}
export async function syncLockToCloud() {}
`;
  const healedFb1 = patchFirebaseLicenseTsStrictCentral(brokenFb, 'ecology');
  const healedFb2 = patchFirebaseLicenseTsStrictCentral(healedFb1, 'ecology');
  assert.equal(healedFb1, healedFb2);
  assert.ok(!healedFb1.includes('}», а не «'));
  assert.ok(healedFb1.includes('Keep ${SCOPES_INFO[scope].title} safe'));
  assert.ok(healedFb1.includes('CENTRAL_ADMIN_DEEPLINK_HELPER_V1'));

  const updatedFirebaseTs = patchClientFirebaseTs(
    `export const ADMIN_EMAIL = 'vladsinkevich3@gmail.com';
export function isSignedInAdmin(user: any): boolean {
  return user?.email === ADMIN_EMAIL;
}`
  );
  assert.ok(updatedFirebaseTs.includes('vladautodesk2024@gmail.com'));
  assert.ok(updatedFirebaseTs.includes('vladantigravity05122026@gmail.com'));
  assert.ok(updatedFirebaseTs.includes('ADMIN_EMAILS.some'));
});

test('patchTguChangeRequestsTs & normalizeIncomingChangeRequestDoc unify all 3 apps', () => {
  const tguSource = `
const payload: Record<string, unknown> = {
  id,
  status: 'new',
};
return {
  status:
    data.status === 'in_progress' ||
    data.status === 'resolved' ||
    data.status === 'rejected'
      ? data.status
      : 'new',
  adminComment: typeof data.adminComment === 'string' ? data.adminComment : undefined,
  resolvedBy: typeof data.resolvedBy === 'string' ? data.resolvedBy : undefined,
  resolvedAt: tsToIso(data.resolvedAt as Timestamp | null | undefined),
};
`;
  const patchedTgu = patchTguChangeRequestsTs(tguSource);
  assert.ok(patchedTgu.includes("status: 'pending'"));
  assert.ok(patchedTgu.includes("data.status === 'approved'"));
  assert.ok(patchedTgu.includes('data.adminNote'));

  const tpDoc = normalizeIncomingChangeRequestDoc('req_tp_1', {
    appId: 'thermophysics',
    requesterName: 'Сидоров А.А.',
    requesterContact: '@sidorov_tf',
    comment: 'Нужен подвал',
    status: 'pending',
    changes: [
      {
        fieldKey: 'cityCode',
        fieldLabel: 'Город',
        currentValue: 'Минск',
        requestedValue: 'Брест',
      },
    ],
  });
  assert.equal(tpDoc.telegram, '@sidorov_tf');
  assert.equal(tpDoc.message, 'Нужен подвал');
  assert.equal(tpDoc.requestedChanges?.[0].targetValue, 'Брест');

  const tguDoc = normalizeIncomingChangeRequestDoc('req_tgu_1', {
    appId: 'tgu',
    requesterName: 'Козлов К.К.',
    status: 'resolved',
    adminComment: 'Обновлено',
  });
  assert.equal(tguDoc.status, 'approved');
  assert.equal(tguDoc.adminNote, 'Обновлено');
});

test('updateLocalLicenseCalculationParams edits arbitrary parameters, toggles lock, and logs audit trail', async () => {
  const created = await createUnifiedLicenseLocal({
    ownerName: 'Студент ТГУ',
    enabledCalculations: { tgu_1: true },
  });

  updateLocalLicenseCalculationParams(created.keyHash, {
    rawCipherPreview: 'Шифр 42, ДЕ-25-14 ГМ (β=1, θух=140°C)',
    cipherSnapshot: {
      boilerId: 'ДЕ-25-14 ГМ',
      fuelCode: '31',
      exitGasTempC: 140,
      loadRatio: 1,
    },
    basementOverrides: { customFactor: 1.15 },
    locked: true,
    actionLabel: 'Сохранение параметров',
    details: 'Задан котёл ДЕ-25-14 ГМ и θух=140°C',
  });

  let updated = getAllLocalManagedLicenses().find((r) => r.keyHash === created.keyHash);
  assert.ok(updated);
  assert.equal(updated.locked, true);
  assert.equal(updated.adminRevision, 1);
  assert.equal(updated.rawCipherPreview, 'Шифр 42, ДЕ-25-14 ГМ (β=1, θух=140°C)');
  assert.equal(updated.cipherSnapshot?.exitGasTempC, 140);
  assert.equal(updated.basementOverrides?.customFactor, 1.15);
  assert.equal(updated.auditLog?.length, 1);

  updateLocalLicenseCalculationParams(created.keyHash, {
    locked: false,
    cipherSnapshot: {
      boilerId: 'ДЕ-25-14 ГМ',
      fuelCode: '31',
      exitGasTempC: 155,
      loadRatio: 0.9,
    },
    actionLabel: 'Снятие фиксации',
    details: 'Снята фиксация и изменена температура уходящих газов',
  });

  updated = getAllLocalManagedLicenses().find((r) => r.keyHash === created.keyHash);
  assert.equal(updated?.locked, false);
  assert.equal(updated?.adminRevision, 2);
  assert.equal(updated?.cipherSnapshot?.exitGasTempC, 155);
  assert.equal(updated?.auditLog?.length, 2);
});

test('patchClientAppTsxAutoKey deduplicates repeated auth imports and ignores preceding import blocks', () => {
  const brokenTguApp = `import { Header } from './components/Header';
import { syncLockToCloud } from './logic/firebaseLicense';
import {
  auth,
  isSignedInAdmin,
  auth,
  signInAdminWithGoogle,
} from './firebase';

export default function App() {
  const [isVariantLocked, setIsVariantLocked] = useState<boolean>(() => false);
  const effectiveTguMaster = isTguMasterMode;
  const handleCalculate = useCallback(() => {}, []);
  return <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6"></main>;
}
`;
  const fixed1 = patchClientAppTsxAutoKey(brokenTguApp, 'tgu');
  const fixed2 = patchClientAppTsxAutoKey(fixed1, 'tgu');
  assert.equal(fixed1, fixed2);

  // Header import untouched
  assert.ok(fixed1.includes("import { Header } from './components/Header';"));
  // Firebase import deduplicated cleanly (only one `auth`)
  const firebaseImportMatch = fixed1.match(/import\s*\{([^}]*)\}\s*from\s*'\.\/firebase';/);
  assert.ok(firebaseImportMatch);
  const authOccurrences = (firebaseImportMatch![1].match(/\bauth\b/g) || []).length;
  assert.equal(authOccurrences, 1);
  assert.ok(firebaseImportMatch![1].includes('isSignedInAdmin'));
  assert.ok(firebaseImportMatch![1].includes('signInAdminWithGoogle'));
});

test('Ecology change request patchers wire Header, TaskCipherInput, EconomicsCalculator, and modal cleanly', () => {
  const logicTs = buildEcologyChangeRequestsLogicTs();
  const modalTsx = buildEcologyChangeRequestModalTsx();
  assert.ok(logicTs.includes("appId: 'ecology'"));
  assert.ok(logicTs.includes("status: isAutoApproved ? 'approved' : 'pending'"));
  assert.ok(modalTsx.includes('Мои заявки'));
  assert.ok(modalTsx.includes('buildEcologyMailtoNotifyUrl'));

  const sampleEcoApp = `
import { LicenseModal } from './components/LicenseModal';
export default function App() {
  const [licenseModalScope, setLicenseModalScope] = useState<LicenseScope>('cipher');
  return (
    <div>
      <Header
        activeTab={activeTab}
        onOpenLicenseModal={openLicenseModal}
      />
      <TaskCipherInput
        cipher={cipher}
        onOpenLicenseModal={() => openLicenseModal('cipher')}
      />
      <EconomicsCalculator
        cipher={cipher}
        onOpenLicenseModal={() => openLicenseModal('basement')}
      />
      <LicenseModal
        isOpen={isLicenseModalOpen}
        initialScope={licenseModalScope}
        onClose={() => setIsLicenseModalOpen(false)}
        onSuccess={handleLicenseActivated}
      />
    </div>
  );
}
`;
  const patched1 = patchEcologyAppTsxForChangeRequests(sampleEcoApp);
  const patched2 = patchEcologyAppTsxForChangeRequests(patched1);
  assert.equal(patched1, patched2);

  const hdrSlice = patched1.slice(patched1.indexOf('<Header'), patched1.indexOf('/>', patched1.indexOf('<Header')) + 2);
  const taskSlice = patched1.slice(patched1.indexOf('<TaskCipherInput'), patched1.indexOf('/>', patched1.indexOf('<TaskCipherInput')) + 2);
  const econSlice = patched1.slice(patched1.indexOf('<EconomicsCalculator'), patched1.indexOf('/>', patched1.indexOf('<EconomicsCalculator')) + 2);
  assert.ok(hdrSlice.includes('onOpenChangeRequest'));
  assert.ok(taskSlice.includes('onOpenChangeRequest'));
  assert.ok(econSlice.includes('onOpenChangeRequest'));

  const sampleTask = `
import { Calculator } from 'lucide-react';
interface TaskCipherInputProps {
  isCipherLocked: boolean;
  isCipherLicensed: boolean;
  onOpenLicenseModal: () => void;
}
export const TaskCipherInput: React.FC<TaskCipherInputProps> = ({
  isCipherLocked,
  isCipherLicensed,
  onOpenLicenseModal,
}) => (
  <button><span>{isCipherLocked ? 'Вариант рассчитан и зафиксирован' : 'Рассчитать и зафиксировать'}</span></button>
);
`;
  const patchedTask = patchEcologyTaskCipherInputTsx(sampleTask);
  assert.equal(patchEcologyTaskCipherInputTsx(patchedTask), patchedTask);
  assert.ok(patchedTask.includes('task-change-request-btn'));

  const sampleEcon = `
import { Calculator } from 'lucide-react';
interface EconomicsCalculatorProps {
  isEconomicsLocked: boolean;
  isEconomicsLicensed: boolean;
  onOpenLicenseModal: () => void;
}
export const EconomicsCalculator: React.FC<EconomicsCalculatorProps> = ({
  isEconomicsLocked,
  isEconomicsLicensed,
  onOpenLicenseModal,
}) => (
  <button><span>{isEconomicsLocked ? 'Экономика рассчитана' : 'Рассчитать и зафиксировать'}</span></button>
);
`;
  const patchedEcon = patchEcologyEconomicsCalculatorTsx(sampleEcon);
  assert.equal(patchEcologyEconomicsCalculatorTsx(patchedEcon), patchedEcon);
  assert.ok(patchedEcon.includes('economics-change-request-btn'));
});

test('per-user auto-approve and Ecology export fix behave properly', async () => {
  const created = await createUnifiedLicenseLocal({
    ownerName: 'Авто Пользователь',
    enabledCalculations: { ecology_1: true, ecology_2: true },
    autoApproveChangeRequests: true,
  });
  let found = getAllLocalManagedLicenses().find((r) => r.keyHash === created.keyHash);
  assert.equal(found?.autoApproveChangeRequests, true);

  setLocalLicenseAutoApprove(created.keyHash, false);
  found = getAllLocalManagedLicenses().find((r) => r.keyHash === created.keyHash);
  assert.equal(found?.autoApproveChangeRequests, false);
  assert.equal(found?.adminRevision, 1);

  const normalizedAuto = normalizeIncomingChangeRequestDoc('req_auto_1', {
    appId: 'ecology',
    requesterName: 'Тест Авто',
    status: 'approved',
    autoApproved: true,
    reviewedBy: 'auto_approve',
  });
  assert.equal(normalizedAuto.autoApproved, true);
  assert.equal(normalizedAuto.status, 'approved');

  const ecoLogic = buildEcologyChangeRequestsLogicTs();
  assert.ok(!ecoLogic.includes('getLocalPairIdForKeyHash'));
  assert.ok(ecoLogic.includes('getSavedKeySnapshot'));
  assert.ok(ecoLogic.includes('autoApproveChangeRequests'));
  assert.ok(ecoLogic.includes('clearCalculationLock'));

  const ecoModal = buildEcologyChangeRequestModalTsx();
  assert.ok(ecoModal.includes('Заявка одобрена автоматически!'));
});


