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
  patchClientAdminLicensesTabTsx,
  patchClientAppTsxAutoKey,
  patchClientCreatorSettingsTs,
  patchClientFirebaseTs,
  patchEcologyAppTsxForChangeRequests,
  patchEcologyEconomicsCalculatorTsx,
  patchEcologyTaskCipherInputTsx,
  patchFirebaseLicenseTsStrictCentral,
  patchLocalLicenseTsStrictCentral,
  patchTeplofizChangeRequestModalTsx,
  patchTguAppConfigTs,
  patchTguChangeRequestModalTsx,
  patchTguChangeRequestsTs,
} from '../src/logic/githubRepoSync';
import {
  getGoogleAuthErrorDetails,
  isSignedInAdmin,
  tryAutoInitFirebase,
} from '../src/firebase';
import { normalizeWorkerUrl } from '../src/logic/cloudflareApi';
import {
  CLOUDFLARE_D1_SCHEMA_SQL,
  buildCloudflareWorkerScript,
  buildWranglerToml,
} from '../src/logic/cloudflareTemplate';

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

test('master licenses allow unlimited assignments per app independently', async () => {
  const keys = [];
  for (let i = 0; i < 5; i++) {
    keys.push(
      await createUnifiedLicenseLocal({
        ownerName: `Master ${i + 1}`,
        enabledCalculations: { thermophysics_1: true },
      })
    );
  }

  // All 5 master keys can be toggled without limit
  for (let i = 0; i < 5; i++) {
    const res = toggleLocalMasterKeyForApp(keys[i].keyHash, 'tgu', true);
    assert.equal(res.ok, true);
  }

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
  const healedLocal1 = patchLocalLicenseTsStrictCentral(brokenLocal, 'ecology', {
    hybridLegacySupport: false,
  });
  const healedLocal2 = patchLocalLicenseTsStrictCentral(healedLocal1, 'ecology', {
    hybridLegacySupport: false,
  });
  assert.equal(healedLocal1, healedLocal2);
  assert.ok(!healedLocal1.includes("DEMO-1"));
  assert.ok(!healedLocal1.includes('Экологии */;\n    }'));

  // Hybrid mode restores previously cleared BUILT_IN_KEYS cleanly and stays idempotent
  const restoredEco1 = patchLocalLicenseTsStrictCentral(healedLocal1, 'ecology', {
    hybridLegacySupport: true,
  });
  const restoredEco2 = patchLocalLicenseTsStrictCentral(restoredEco1, 'ecology', {
    hybridLegacySupport: true,
  });
  assert.equal(restoredEco1, restoredEco2);
  assert.ok(restoredEco1.includes('ECO-EMISSION-PRO-1'));

  const wipedTf = `export interface BuiltInKeyDef { scope: 'cipher' | 'basement'; code: string; hash: string; pairId: string; ownerName: string; }\nexport const BUILT_IN_KEYS: BuiltInKeyDef[] = [] /* очищено: строгая проверка через Единый Центр (thermophysics) */;`;
  const restoredTf = patchLocalLicenseTsStrictCentral(wipedTf, 'thermophysics', {
    hybridLegacySupport: true,
  });
  assert.ok(restoredTf.includes('CIPHER-DEMO-2026-X1'));
  assert.ok(restoredTf.includes('BNTU-BASEMENT-PASS-8Z'));
  assert.ok(!restoredTf.includes('subject:'));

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

test('local admin bypass is removed and auth/permission-denied-on-the-service is diagnosed clearly', () => {
  storage.setItem('unified_local_admin_mode', '1');
  assert.equal(isSignedInAdmin(null), false);
  assert.equal(
    isSignedInAdmin({ email: 'vladsinkevich3@gmail.com', emailVerified: false } as never),
    false
  );
  assert.equal(
    isSignedInAdmin({ email: 'random@example.com', emailVerified: true } as never),
    false
  );
  assert.equal(
    isSignedInAdmin({ email: 'vladsinkevich3@gmail.com', emailVerified: true } as never),
    true
  );

  tryAutoInitFirebase();
  assert.equal(storage.getItem('unified_local_admin_mode'), null);

  const diag = getGoogleAuthErrorDetails({
    code: 'auth/permission-denied-on-the-service',
    message: 'Firebase: Error (auth/permission-denied-on-the-service.).',
  });
  assert.equal(diag.kind, 'permission-denied-on-the-service');
  assert.equal(diag.code, 'auth/permission-denied-on-the-service');
  assert.ok(diag.message.includes('auth/permission-denied-on-the-service'));
});

test('Cloudflare Worker template, D1 schema, and normalizeWorkerUrl are valid', () => {
  assert.equal(
    normalizeWorkerUrl('https://license-hub.test.workers.dev/'),
    'https://license-hub.test.workers.dev'
  );
  assert.equal(normalizeWorkerUrl('http://localhost:8787/'), 'http://localhost:8787');
  assert.throws(() => normalizeWorkerUrl('http://example.com'));
  assert.throws(() => normalizeWorkerUrl('not-a-url'));

  const workerJs = buildCloudflareWorkerScript();
  assert.ok(workerJs.includes('/api/auth/setup'));
  assert.ok(workerJs.includes('/api/auth/login'));
  assert.ok(workerJs.includes('/api/licenses') || workerJs.includes('\\/api\\/licenses\\/'));
  assert.ok(workerJs.includes('/api/change-requests'));
  // Validate JS syntax by stripping ES module export default
  const runnableBody = workerJs.replace('export default {', 'const _worker = {');
  assert.doesNotThrow(() => new Function(runnableBody));

  assert.ok(CLOUDFLARE_D1_SCHEMA_SQL.includes('CREATE TABLE IF NOT EXISTS licenses'));
  assert.ok(CLOUDFLARE_D1_SCHEMA_SQL.includes('CREATE TABLE IF NOT EXISTS change_requests'));
  assert.ok(buildWranglerToml('my-db').includes('database_name = "my-db"'));
});

test('GitHub sync injects Cloudflare D1 client + hybrid legacy fallback into firebaseLicense and changeRequests', () => {
  const legacyFbSample = `
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
const LICENSES_COL = 'licenses';
interface CloudLicenseStateDoc {
  scope: string;
  active: boolean;
  isMaster?: boolean;
}
export async function activateLicenseWithCloud(scope: any, rawKey: string) {
  const trimmed = rawKey.trim().toUpperCase();
  const keyHash = await hashLicenseKey(trimmed);
  if (!db) {
    return activateLicenseLocal(scope, trimmed);
  }
  const snap = await getDoc(doc(db, LICENSES_COL, keyHash));
  if (snap.exists()) {
    const data = snap.data() as CloudLicenseStateDoc;
    const isKeyMaster = Boolean(data.isMaster);
    if (data.scope !== scope && !isKeyMaster) return { success: false };
    return { success: true };
  }
  return activateLicenseLocal(scope, trimmed);
}
export async function syncLockToCloud(keyHash: string, locked: boolean) {
  if (!db) return;
}
export function subscribeToActiveLicenseCloud(scope: any, keyHash: string, callbacks: any) {
  if (!db || !keyHash) return () => {};
  return () => {};
}
`;
  const patched1 = patchFirebaseLicenseTsStrictCentral(legacyFbSample, 'ecology', {
    workerUrl: 'https://hub.example.workers.dev',
    hybridLegacySupport: true,
  });
  const patched2 = patchFirebaseLicenseTsStrictCentral(patched1, 'ecology', {
    workerUrl: 'https://hub.example.workers.dev',
    hybridLegacySupport: true,
  });
  assert.equal(patched1, patched2);
  assert.ok(patched1.includes('CENTRAL_CLOUDFLARE_CLIENT_V1'));
  assert.ok(patched1.includes('CENTRAL_CF_ACTIVATE_PROBE_V1'));
  assert.ok(patched1.includes('CENTRAL_CF_SUB_POLL_V1'));
  assert.ok(patched1.includes('CENTRAL_CF_CLIENT_UPDATE_V1'));
  assert.ok(patched1.includes('KNOWN_LEGACY_KEY_HASHES'));
  assert.ok(patched1.includes('https://hub.example.workers.dev'));

  const ecoCr = buildEcologyChangeRequestsLogicTs({
    workerUrl: 'https://hub.example.workers.dev',
  });
  assert.ok(ecoCr.includes('/api/change-requests'));
  assert.ok(ecoCr.includes('https://hub.example.workers.dev'));

  const tguCr = patchTguChangeRequestsTs(
    `import { setDoc } from 'firebase/firestore';\nconst payload: Record<string, unknown> = { status: 'new' };\ntry {\n  await setDoc(doc(db, CHANGE_REQUESTS_COL, id), payload);\n} catch {}`,
    { workerUrl: 'https://hub.example.workers.dev' }
  );
  assert.ok(tguCr.includes('CENTRAL_CF_TGU_CR_V1'));
  assert.ok(tguCr.includes('/api/change-requests'));
});

test('applyChangeRequestToLicense applies parameters while keeping calculation locked', async () => {
  const { applyChangeRequestToLicense } = await import('../src/logic/applyChangeRequest');
  const dummyLicense: any = {
    keyHash: 'dummy_hash_1',
    keyCode: 'UNI-AAAA-BBBB-CCCC',
    ownerName: 'Иванов И.И.',
    scope: 'cipher',
    subject: 'thermophysics',
    pairId: 'dummy_pair',
    active: true,
    activated: true,
    locked: true,
    rawCipherPreview: 'Минск - Жилое - 5',
    cipherSnapshot: {
      cityCode: 'Г1',
      buildingType: 'Жилое',
      floorsCount: 5,
    },
    basementOverrides: null,
    enabledCalculations: { thermophysics_1: true },
    adminRevision: 1,
    masterApps: [],
  };

  const patch = applyChangeRequestToLicense(dummyLicense, {
    id: 'cr_123',
    appId: 'thermophysics',
    requesterName: 'Иванов И.И.',
    requestedChanges: [
      { fieldKey: 'cityCode', fieldLabel: 'Город', currentValue: 'Г1', targetValue: 'Г2 (Брест)' },
      { fieldKey: 'floorsCount', fieldLabel: 'Этажи', currentValue: '5', targetValue: '9' },
    ],
  });

  assert.equal(patch.locked, true);
  assert.equal(patch.adminRevision, 2);
  assert.equal(patch.cipherSnapshot?.cityCode, 'Г2');
  assert.equal(patch.cipherSnapshot?.floorsCount, 9);
  assert.ok(patch.auditEntry.details.includes('Город: Г2'));
  assert.ok(patch.auditEntry.details.includes('[расчёт зафиксирован]'));

  // Явная разблокировка
  const unlockPatch = applyChangeRequestToLicense(dummyLicense, {
    id: 'cr_unlock',
    appId: 'thermophysics',
    requesterName: 'Иванов И.И.',
    requestedChanges: [
      { fieldKey: 'unlock', fieldLabel: 'Фиксация', targetValue: 'Снять фиксацию' },
    ],
  });
  assert.equal(unlockPatch.locked, false);
  assert.ok(unlockPatch.auditEntry.details.includes('[фиксация снята]'));
});

test('Worker template enforces custom proposal manual review, locked preservation, and last_app_id tracking', () => {
  const workerJs = buildCloudflareWorkerScript();
  assert.ok(workerJs.includes('hasCustomProposal'));
  assert.ok(workerJs.includes('isCustomProposal'));
  assert.ok(workerJs.includes('shouldKeepLocked'));
  assert.ok(workerJs.includes('explicitUnlock'));
  assert.ok(workerJs.includes('last_app_id'));
  assert.ok(!workerJs.includes('MAX_MASTER_KEYS_PER_APP = 3'));
});

test('applyChangeRequestToLicense supports Ecology and TGU dropdown targets while preserving locked=true', async () => {
  const { applyChangeRequestToLicense } = await import('../src/logic/applyChangeRequest');

  const ecoLicense: any = {
    keyHash: 'eco_hash_1',
    keyCode: 'UNI-ECOL-1111-2222',
    ownerName: 'Петров П.П.',
    scope: 'cipher',
    subject: 'ecology',
    pairId: 'eco_pair',
    active: true,
    activated: true,
    locked: true,
    rawCipherPreview: 'Минск - Газ - ПТГ-60',
    cipherSnapshot: { city: 'Минск', fuel: 'Газ', furnace: 'ПТГ-60' },
    basementOverrides: null,
    enabledCalculations: { ecology_1: true, ecology_2: true },
    adminRevision: 3,
    masterApps: [],
  };

  const ecoPatch = applyChangeRequestToLicense(ecoLicense, {
    id: 'cr_eco_1',
    appId: 'ecology',
    requesterName: 'Петров П.П.',
    requestedChanges: [
      { fieldKey: 'city', fieldLabel: 'Город', targetValue: 'Брест' },
      { fieldKey: 'fuel', fieldLabel: 'Топливо', targetValue: 'Мазут' },
      { fieldKey: 'furnace', fieldLabel: 'Печь', targetValue: 'ПТГ-80' },
      { fieldKey: 'collector', fieldLabel: 'Пылеуловитель', targetValue: 'Циклон ЦН-15' },
    ],
  });
  assert.equal(ecoPatch.locked, true);
  assert.equal(ecoPatch.adminRevision, 4);
  assert.equal(ecoPatch.cipherSnapshot?.cityId, 'Брест');
  assert.equal(ecoPatch.cipherSnapshot?.city, 'Брест');
  assert.equal(ecoPatch.cipherSnapshot?.fuelId, 'Мазут');
  assert.equal(ecoPatch.cipherSnapshot?.fuel, 'Мазут');
  assert.equal(ecoPatch.cipherSnapshot?.furnaceId, 'ПТГ-80');
  assert.equal(ecoPatch.cipherSnapshot?.furnace, 'ПТГ-80');
  assert.equal(ecoPatch.cipherSnapshot?.collectorId, 'Циклон ЦН-15');

  const tguLicense: any = {
    keyHash: 'tgu_hash_1',
    keyCode: 'UNI-TGUU-1111-2222',
    ownerName: 'Сидоров С.С.',
    scope: 'cipher',
    subject: 'tgu',
    pairId: 'tgu_pair',
    active: true,
    activated: true,
    locked: true,
    rawCipherPreview: 'Котёл ДКВр-10',
    cipherSnapshot: { boilerId: 'dkvr-10', fuelCode: 'gas', loadRatio: 0.8 },
    basementOverrides: null,
    enabledCalculations: { tgu_1: true },
    adminRevision: 2,
    masterApps: [],
  };

  const tguPatch = applyChangeRequestToLicense(tguLicense, {
    id: 'cr_tgu_1',
    appId: 'tgu',
    requesterName: 'Сидоров С.С.',
    requestedChanges: [
      { fieldKey: 'boilerId', fieldLabel: 'Котёл', targetValue: 'ДЕ-25' },
      { fieldKey: 'fuelCode', fieldLabel: 'Топливо', targetValue: 'Природный газ' },
      { fieldKey: 'loadRatio', fieldLabel: 'Нагрузка', targetValue: '1.0' },
    ],
  });
  assert.equal(tguPatch.locked, true);
  assert.equal(tguPatch.cipherSnapshot?.boilerId, 'ДЕ-25');
  assert.equal(tguPatch.cipherSnapshot?.fuelCode, 'Природный газ');
  assert.equal(tguPatch.cipherSnapshot?.loadRatio, 1);
});

test('All client GitHub patchers (AdminTab, CreatorSettings, AppConfig, CR modals, App.tsx) are idempotent and meet requirements', () => {
  // 1. patchTguAppConfigTs removes 3-master cap
  const tguCfg = `export const MAX_MASTER_KEYS_PER_APP = 3;\nexport const APP_ID = 'tgu';`;
  const patchedTguCfg = patchTguAppConfigTs(tguCfg);
  assert.ok(patchedTguCfg.includes('Number.POSITIVE_INFINITY'));
  assert.equal(patchTguAppConfigTs(patchedTguCfg), patchedTguCfg);

  // 2. patchClientCreatorSettingsTs adds auto-refresh from ЕЦУЛ & is idempotent
  const sampleCreator = `export const DEFAULT_CREATOR = { name: 'Автор' };
export function saveCreatorContactSettings(s: unknown) { return s; }`;
  const cs1 = patchClientCreatorSettingsTs(sampleCreator);
  const cs2 = patchClientCreatorSettingsTs(cs1);
  assert.equal(cs1, cs2);
  assert.ok(cs1.includes('subscribeCreatorContactAutoRefresh'));
  assert.ok(cs1.includes('cf_hub_admin_data_refresh'));

  // 3. patchClientAdminLicensesTabTsx connects ECUL, removes 3-master limit, is idempotent
  const sampleAdminTab = `import React, { useState, useEffect } from 'react';
import { isSignedInAdmin } from '../firebase';
const MAX_MASTER_KEYS_PER_APP = 3;
export const AdminLicensesTab: React.FC = () => {
  const [fbUser] = useState<any>(null);
  const [cloudError] = useState<string | null>(null);
  const [selectedMasters] = useState<string[]>([]);
  const isCloudAdmin = isSignedInAdmin(fbUser);
  const limitReached = selectedMasters.length >= MAX_MASTER_KEYS_PER_APP;
  const handleUnlockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyAdminPanelPassword(passwordInput)) {
      setUnlocked(true);
    }
  };
  useEffect(() => {
    if (!isSignedInAdmin(fbUser)) return;
  }, [isCloudAdmin, fbUser]);
  return (
    <div>
      {cloudError && <div>{cloudError}</div>}
      {!isCloudAdmin && <div>Требуется вход</div>}
      <span>{selectedMasters.length}/{MAX_MASTER_KEYS_PER_APP} (до 3 мастер-ключей)</span>
    </div>
  );
};`;
  const adm1 = patchClientAdminLicensesTabTsx(sampleAdminTab, 'thermophysics');
  const adm2 = patchClientAdminLicensesTabTsx(adm1, 'thermophysics');
  assert.equal(adm1, adm2);
  assert.ok(adm1.includes('Number.POSITIVE_INFINITY'));
  assert.ok(adm1.includes('cfAdminSignedIn'));
  assert.ok(adm1.includes('renderCentralCfAdminBar'));
  assert.ok(adm1.includes('loginCentralCloudflareAdmin'));
  assert.ok(adm1.includes('!cfAdminSignedIn && !isSignedInAdmin(fbUser)'));
  assert.ok(!adm1.includes('(!cfAdminSignedIn && (!cfAdminSignedIn'));

  // 4. patchTeplofizChangeRequestModalTsx adds dropdowns + custom proposal cleanly & idempotently
  const sampleTeploCrm = `import React, { useState } from 'react';
interface ChangeRequestModalProps {
  isOpen: boolean;
}
export const ChangeRequestModal: React.FC<ChangeRequestModalProps> = () => {
  const [rows, setRows] = useState<any[]>([]);
  const handleSubmit = () => {
    const clean = rows.map((r, idx) => ({
      fieldKey: r.fieldKey,
      requestedValue: r.requestedValue.trim(),
    }));
    return clean;
  };
  return (
    <div>
      {rows.map((row, idx) => (
        <input type="text" data-testid={\`change-request-value-input-\${idx}\`} value={row.requestedValue} onChange={() => {}} />
      ))}
    </div>
  );
};`;
  const teploCrm1 = patchTeplofizChangeRequestModalTsx(sampleTeploCrm);
  const teploCrm2 = patchTeplofizChangeRequestModalTsx(teploCrm1);
  assert.equal(teploCrm1, teploCrm2);
  assert.ok(teploCrm1.includes('THERMOPHYSICS_FIELD_VARIANTS'));
  assert.ok(teploCrm1.includes('customRowUids'));
  assert.ok(teploCrm1.includes('Предложить своё изменение...'));
  assert.equal((teploCrm1.match(/isCustomProposal:/g) || []).length, 3);

  // 5. patchTguChangeRequestModalTsx adds dropdowns + custom proposal cleanly & idempotently
  const sampleTguCrm = `import React, { useState } from 'react';
interface ChangeRequestModalProps {
  isOpen: boolean;
}
export const ChangeRequestModal: React.FC<ChangeRequestModalProps> = () => {
  const [draftFieldKey] = useState('boilerId');
  const [draftTargetValue, setDraftTargetValue] = useState('');
  const addItem = () => ({
    fieldKey: draftFieldKey,
    targetValue: draftTargetValue.trim(),
  });
  return (
    <div>
      {(() => {
        return <input data-testid="change-request-target-value" value={draftTargetValue} onChange={() => {}} />;
      })()}
    </div>
  );
};`;
  const tguCrm1 = patchTguChangeRequestModalTsx(sampleTguCrm);
  const tguCrm2 = patchTguChangeRequestModalTsx(tguCrm1);
  assert.equal(tguCrm1, tguCrm2);
  assert.ok(tguCrm1.includes('TGU_STATIC_FIELD_VARIANTS'));
  assert.ok(tguCrm1.includes('isCustomTargetMode'));
  assert.ok(tguCrm1.includes('Предложить своё изменение...'));
  assert.equal((tguCrm1.match(/isCustomProposal:/g) || []).length, 1);

  // 6. Ecology change request modal & logic include full dropdown keys & custom proposals without Firebase text
  const ecoModal = buildEcologyChangeRequestModalTsx();
  assert.ok(ecoModal.includes('city: ECO_CITY_VARIANTS'));
  assert.ok(ecoModal.includes('cityId: ECO_CITY_VARIANTS'));
  assert.ok(ecoModal.includes('fuel: ECO_FUEL_VARIANTS'));
  assert.ok(ecoModal.includes('furnace: ECO_FURNACE_VARIANTS'));
  assert.ok(ecoModal.includes('collector: ECO_COLLECTOR_VARIANTS'));
  assert.ok(ecoModal.includes('isCustomTargetMode'));
  assert.ok(ecoModal.includes('Предложить своё изменение...'));
  assert.ok(!ecoModal.includes('(Firebase)'));

  const ecoLogic = buildEcologyChangeRequestsLogicTs({ workerUrl: 'https://hub.example.workers.dev' });
  assert.ok(ecoLogic.includes('hasCustomProposal'));
  assert.ok(ecoLogic.includes('cf_hub_license_updated'));

  // 7. patchClientAppTsxAutoKey for thermophysics & ecology: inline Worker prompt modal, no signInAdminWithGoogle on Worker
  const sampleClientApp = `import React, { useState, useEffect } from 'react';
import { subscribeCreatorContactSettings } from './logic/creatorSettings';
export default function App() {
  const [cipher, setCipher] = useState<any>({});
  return <div>App</div>;
}`;
  const appTeplo1 = patchClientAppTsxAutoKey(sampleClientApp, 'thermophysics');
  const appTeplo2 = patchClientAppTsxAutoKey(appTeplo1, 'thermophysics');
  assert.equal(appTeplo1, appTeplo2);
  assert.ok(appTeplo1.includes('subscribeCreatorContactAutoRefresh'));
  assert.ok(appTeplo1.includes('showCfAdminPrompt'));
  assert.ok(!appTeplo1.includes('window.alert('));
  assert.ok(!appTeplo1.includes('window.prompt('));

  const appEco1 = patchClientAppTsxAutoKey(sampleClientApp, 'ecology');
  const appEco2 = patchClientAppTsxAutoKey(appEco1, 'ecology');
  assert.equal(appEco1, appEco2);
  assert.ok(appEco1.includes('subscribeCreatorContactAutoRefresh'));
  assert.ok(appEco1.includes('showCfAdminPrompt'));
});

test('Self-heals duplicate React imports (default+named) and corrupted Promise<{...}> hooks', () => {
  const brokenEcoApp = `import React, { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { LicenseModal } from './components/LicenseModal';
import { useEffect, useRef, useState } from "react";
export default function App() {
  const [cipher, setCipher] = useState<any>({});
  return <div>App</div>;
}`;
  const fixedApp1 = patchClientAppTsxAutoKey(brokenEcoApp, 'ecology');
  const fixedApp2 = patchClientAppTsxAutoKey(fixedApp1, 'ecology');
  assert.equal(fixedApp1, fixedApp2);
  assert.equal((fixedApp1.match(/from\s+['"]react['"]/g) || []).length, 1);
  assert.ok(fixedApp1.includes('import React, { useState, useMemo, useEffect, useRef, useCallback }'));

  const brokenAdminTab = `import React, { useEffect, useMemo, useState } from 'react';
import { isSignedInAdmin } from '../firebase';
import { useEffect, useState } from 'react';
export const AdminLicensesTab: React.FC = () => {
  const [fbUser] = useState<any>(null);
  const isCloudAdmin = isSignedInAdmin(fbUser);
  return <div>{String(isCloudAdmin)}</div>;
};`;
  const fixedAdm1 = patchClientAdminLicensesTabTsx(brokenAdminTab, 'ecology');
  const fixedAdm2 = patchClientAdminLicensesTabTsx(fixedAdm1, 'ecology');
  assert.equal(fixedAdm1, fixedAdm2);
  assert.equal((fixedAdm1.match(/from\s+['"]react['"]/g) || []).length, 1);

  const corruptedFbLicense = `
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
const LICENSES_COL = 'licenses';
export async function activateLicenseWithCloud(scope: any, rawKey: string) {
  const trimmed = rawKey.trim().toUpperCase();
  const keyHash = await hashLicenseKey(trimmed);
  if (!db) return activateLicenseLocal(scope, trimmed);
  const snap = await getDoc(doc(db, LICENSES_COL, keyHash));
  if (snap.exists()) {
    await updateDoc(doc(db, LICENSES_COL, keyHash), { activated: true });
    return { success: true };
  }
  return activateLicenseLocal(scope, trimmed);
}
export async function syncLockToCloud(keyHash: string, locked: boolean) {
  if (!db) return;
}
export function subscribeToActiveLicenseCloud(scope: any, keyHash: string, callbacks: any) {
  if (!db || !keyHash) return () => {};
  return () => {};
}
export async function createLicensePairCloud(
  ownerName: string,
  notes = ''
): Promise<{
  // CENTRAL_CF_ADMIN_CREATE_V2
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    return { cipherCode: 'A', basementCode: 'B', pairId: 'C' };
  }
  // END_CENTRAL_CF_ADMIN_CREATE_V2
  cipherCode: string; basementCode: string; pairId: string }> {
  return { cipherCode: '', basementCode: '', pairId: '' };
}
`;
  const fixedFl1 = patchFirebaseLicenseTsStrictCentral(corruptedFbLicense, 'ecology', {
    workerUrl: 'https://hub.example.workers.dev',
    hybridLegacySupport: true,
  });
  const fixedFl2 = patchFirebaseLicenseTsStrictCentral(fixedFl1, 'ecology', {
    workerUrl: 'https://hub.example.workers.dev',
    hybridLegacySupport: true,
  });
  assert.equal(fixedFl1, fixedFl2);
  assert.ok(/:\s*Promise<\{\s*cipherCode: string; basementCode: string; pairId: string \}> \{/.test(fixedFl1));
  assert.ok(fixedFl1.includes('}>\s*{'.replace('\\s*', ' ')) || fixedFl1.includes('}> {\n  // CENTRAL_CF_ADMIN_CREATE_V2'));
});



