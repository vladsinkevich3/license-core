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
  location: { hostname: 'localhost', href: 'http://localhost:3000/' },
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
  hasCalculationAccessForAppScope,
  isMasterForApp,
  normalizeEnabledCalculations,
  normalizeMasterApps,
} from '../src/logic/appRegistry';
import {
  activateLicenseLocal,
  activateUnifiedLicenseLocal,
  cacheLicenseSnapshot,
  clearAllLicenses,
  createUnifiedLicenseLocal,
  generateUnifiedLicenseKey,
  getAllLocalManagedLicenses,
  getCachedLicenseSnapshot,
  getCalculationSlotState,
  getLicenseStatus,
  getLockedStateForSubject,
  getUnifiedActiveLicenseOverview,
  hashLicenseKey,
  hasCalculationAccess,
  saveActiveSession,
  saveCalculationSlotLocally,
  toggleLocalMasterKeyForApp,
} from '../src/logic/licenseCore';
import { applyChangeRequestToLicense } from '../src/logic/applyChangeRequest';
import {
  getFieldPresetsForApp,
  getKnownFieldsForApp,
  FIELD_VALUE_OPTIONS,
} from '../src/logic/fieldOptions';
import { normalizeWorkerUrl } from '../src/logic/cloudflareApi';
import {
  CLOUDFLARE_D1_SCHEMA_SQL,
  buildCloudflareWorkerScript,
  buildWranglerToml,
} from '../src/logic/cloudflareTemplate';
import {
  FIREBASE_FILES_TO_DELETE,
  buildEcologyChangeRequestsLogicTs,
  patchClientAdminLicensesTabTsx,
  patchClientAppTsxAutoKey,
  patchClientCreatorSettingsTs,
  patchFirebaseLicenseTsStrictCentral,
  patchLocalLicenseTsStrictCentral,
  patchTeplofizChangeRequestModalTsx,
  patchTguChangeRequestModalTsx,
  patchTguChangeRequestsTs,
  stripFirebaseFromPackageJson,
  stripFirebaseImportsFromSource,
} from '../src/logic/githubRepoSync';
import { ChangeRequestRecord, ManagedLicenseRecord } from '../src/types/licensing';

// Smoke-test imports for all 3 integrated calculators
import { DEFAULT_CIPHER as THERMO_DEFAULT_CIPHER } from '../src/apps/thermophysics/logic/decodeCipher';
import { calculateCoursework as calculateThermophysicsCoursework } from '../src/apps/thermophysics/logic/calculations';
import { DEFAULT_CIPHER as ECO_DEFAULT_CIPHER } from '../src/apps/ecology/logic/decodeCipher';
import { calculateCoursework as calculateEcologyCoursework } from '../src/apps/ecology/logic/calculations';
import { BUILDING_TYPES } from '../src/apps/thermophysics/data/buildingTypes';
import { preserveLockedBasementOverrides } from '../src/apps/thermophysics/components/BasementCalculator';
import {
  DEFAULT_TGU_SARATOV_MOSCOW_INPUT,
  calculateTguCoursework,
} from '../src/apps/tgu/logic/tguCalculations';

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

test('unified key enforces per-calculation permissions across all 3 apps', async () => {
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

  const okThermo = await activateLicenseLocal('cipher', created.keyCode, 'teplofiz', 'thermophysics');
  assert.equal(okThermo.success, true);
  assert.equal(hasCalculationAccess('thermophysics_1', 'teplofiz'), true);
  assert.equal(hasCalculationAccess('thermophysics_2', 'teplofiz'), false);

  const deniedBasement = await activateLicenseLocal('basement', created.keyCode, 'teplofiz', 'thermophysics');
  assert.equal(deniedBasement.success, false);
  assert.equal(deniedBasement.missingCalculationAccess, true);

  const deniedTgu = await activateLicenseLocal('cipher', created.keyCode, 'tgu', 'tgu');
  assert.equal(deniedTgu.success, false);
  assert.equal(deniedTgu.wrongSubject, true);

  const okEco = await activateLicenseLocal('cipher', created.keyCode, 'ecology', 'ecology');
  assert.equal(okEco.success, true);
  assert.equal(getLicenseStatus('ecology').cipher, true);
  assert.equal(getLicenseStatus('ecology').basement, false);

  clearAllLicenses('teplofiz');
  clearAllLicenses('ecology');
});

test('supports unlimited master licenses per app', async () => {
  assert.equal(MAX_MASTER_KEYS_PER_APP, Number.POSITIVE_INFINITY);

  const createdKeys = [];
  for (let i = 0; i < 6; i++) {
    const rec = await createUnifiedLicenseLocal({
      ownerName: `Мастер ${i + 1}`,
      enabledCalculations: {
        thermophysics_1: true,
        thermophysics_2: true,
        ecology_1: true,
        ecology_2: true,
        tgu_1: true,
      },
    });
    createdKeys.push(rec);
    await toggleLocalMasterKeyForApp(rec.keyHash, 'thermophysics', true);
    await toggleLocalMasterKeyForApp(rec.keyHash, 'ecology', true);
    await toggleLocalMasterKeyForApp(rec.keyHash, 'tgu', true);
  }

  const all = getAllLocalManagedLicenses();
  const thermoMasters = all.filter((l) => isMasterForApp(l.masterApps, 'thermophysics', l.isMaster, l.subject));
  assert.ok(thermoMasters.length >= 6);
  assert.equal(normalizeMasterApps(['thermophysics', 'ecology']).length, 2);
});

test('getLockedStateForSubject isolates cipher vs basement lock states properly', async () => {
  const keyHash = await hashLicenseKey('UNI-LOCK-TEST-0001');

  // Case 1: Only cipherSnapshot locked (basementOverrides null) -> cipherLocked=true, basementLocked=false
  saveActiveSession({
    active: true,
    keyHash,
    scope: 'cipher',
    subject: 'teplofiz',
    appId: 'thermophysics',
    activatedAt: new Date().toISOString(),
    locked: true,
    rawCipherPreview: 'БНТУ-ТФ Минск',
    cipherSnapshot: { city: 'Минск', wallCode: 'С1' },
    basementOverrides: null,
    isMaster: false,
    masterApps: [],
  });
  cacheLicenseSnapshot({
    keyHash,
    scope: 'cipher',
    subject: 'teplofiz',
    pairId: 'pair-lock-1',
    active: true,
    activated: true,
    locked: true,
    rawCipherPreview: 'БНТУ-ТФ Минск',
    cipherSnapshot: { city: 'Минск', wallCode: 'С1' },
    basementOverrides: null,
    isMaster: false,
    masterApps: [],
    cachedAt: new Date().toISOString(),
  });

  const state1 = getLockedStateForSubject('teplofiz');
  assert.equal(state1.locked, true);
  assert.equal(state1.cipherLocked, true);
  assert.equal(state1.basementLocked, false);

  // Case 2: Both cipherSnapshot and basementOverrides present -> both locked
  saveActiveSession({
    active: true,
    keyHash,
    scope: 'basement',
    subject: 'teplofiz',
    appId: 'thermophysics',
    activatedAt: new Date().toISOString(),
    locked: true,
    rawCipherPreview: 'БНТУ-ТФ Минск',
    cipherSnapshot: { city: 'Минск', wallCode: 'С1' },
    basementOverrides: { basementType: 'Отапливаемый подвал' },
    isMaster: false,
    masterApps: [],
  });
  const state2 = getLockedStateForSubject('teplofiz');
  assert.equal(state2.cipherLocked, true);
  assert.equal(state2.basementLocked, true);

  // Case 3: Master license overrides locks cleanly
  saveActiveSession({
    active: true,
    keyHash,
    scope: 'cipher',
    subject: 'teplofiz',
    appId: 'thermophysics',
    activatedAt: new Date().toISOString(),
    locked: true,
    isMaster: true,
    masterApps: ['thermophysics'],
  });
  const stateMaster = getLockedStateForSubject('teplofiz');
  assert.equal(stateMaster.locked, false);
  assert.equal(stateMaster.cipherLocked, false);
  assert.equal(stateMaster.basementLocked, false);

  const cachedCheck = getCachedLicenseSnapshot(keyHash);
  assert.ok(cachedCheck);
});

test('applyChangeRequestToLicense applies parameter edits to locked users without unlocking', () => {
  const lockedLicense: ManagedLicenseRecord = {
    keyHash: 'hash_user_1',
    keyCode: 'UNI-USER-1111-2222',
    ownerName: 'Петров П. П.',
    scope: 'cipher',
    subject: 'teplofiz',
    pairId: 'pair-1',
    active: true,
    activated: true,
    locked: true,
    lockedAt: '2026-01-01T10:00:00.000Z',
    rawCipherPreview: 'Минск · С1',
    cipherSnapshot: { city: 'Минск', wallCode: 'С1', studentName: 'Петров П. П.' },
    basementOverrides: { floorAreaM2: 120 },
    notes: '',
    isBuiltIn: false,
    isMaster: false,
    masterApps: [],
    enabledCalculations: {
      thermophysics_1: true,
      thermophysics_2: true,
      ecology_1: false,
      ecology_2: false,
      tgu_1: false,
    },
    adminRevision: 2,
    source: 'cloud',
  };

  const paramRequest: ChangeRequestRecord = {
    id: 'req-1',
    appId: 'thermophysics',
    scope: 'cipher',
    keyHash: lockedLicense.keyHash,
    requesterName: 'Петров П. П.',
    telegram: '@petrov',
    message: 'Сменить город и стену',
    requestedChanges: [
      {
        fieldKey: 'cityCode',
        fieldLabel: 'Город',
        currentValue: 'Минск',
        targetValue: 'Брест',
      },
      {
        fieldKey: 'wallCode',
        fieldLabel: 'Код стены',
        currentValue: 'С1',
        targetValue: 'С5',
      },
    ],
    status: 'pending',
    createdAt: '2026-01-02T10:00:00.000Z',
    updatedAt: '2026-01-02T10:00:00.000Z',
    source: 'cloud',
  };

  const patched = applyChangeRequestToLicense(lockedLicense, paramRequest, { author: 'admin' });
  assert.equal(patched.locked, true, 'Calculation lock must remain active after parameter update');
  assert.equal((patched.cipherSnapshot as Record<string, unknown>).cityCode, 'Брест');
  assert.equal((patched.cipherSnapshot as Record<string, unknown>).wallCode, 'С5');
  assert.equal(patched.adminRevision, 3);

  const unlockRequest: ChangeRequestRecord = {
    ...paramRequest,
    id: 'req-2',
    requestedChanges: [
      {
        fieldKey: 'unlock',
        fieldLabel: 'Разблокировка расчёта',
        currentValue: 'Зафиксирован',
        targetValue: 'Снять фиксацию (разблокировать)',
      },
    ],
  };

  const unlocked = applyChangeRequestToLicense(lockedLicense, unlockRequest, { author: 'admin' });
  assert.equal(unlocked.locked, false, 'Explicit unlock request must unlock calculation');
  assert.equal(unlocked.explicitUnlockRequested, true);
});

test('fieldOptions exposes dropdown presets for all 3 apps', () => {
  assert.ok(FIELD_VALUE_OPTIONS.cityCode.length > 0);
  assert.ok(FIELD_VALUE_OPTIONS.fuelCode.length > 0);
  assert.ok(FIELD_VALUE_OPTIONS.boilerId.length > 0);
  assert.ok(getFieldPresetsForApp('thermophysics').length > 0);
  assert.ok(getFieldPresetsForApp('ecology').length > 0);
  assert.ok(getFieldPresetsForApp('tgu').length > 0);
  assert.ok(getKnownFieldsForApp('tgu').some((f) => f.key === 'fuelCode'));
});

test('Cloudflare D1 schema & worker generator are valid and self-contained', () => {
  assert.equal(
    normalizeWorkerUrl('https://license-core-api.vladsinkevich4.workers.dev/'),
    'https://license-core-api.vladsinkevich4.workers.dev'
  );
  assert.ok(CLOUDFLARE_D1_SCHEMA_SQL.includes('CREATE TABLE IF NOT EXISTS licenses'));
  const worker = buildCloudflareWorkerScript();
  assert.ok(worker.includes('/api/admin/licenses'));
  assert.ok(worker.includes('client-update'));
  assert.ok(worker.includes('/api/change-requests'));
  assert.ok(worker.includes('/api/settings/public'));
  assert.ok(buildWranglerToml('license-core-db', 'abc-123').includes('license-core-db'));
});

test('githubRepoSync removes Firebase completely from external repos and produces clean Cloudflare code', () => {
  assert.ok(FIREBASE_FILES_TO_DELETE.includes('src/firebase.ts'));
  assert.ok(FIREBASE_FILES_TO_DELETE.includes('firebase-applet-config.json'));
  assert.ok(FIREBASE_FILES_TO_DELETE.includes('firestore.rules'));

  const pkgWithFb = JSON.stringify(
    {
      name: 'teplofiz-lock',
      dependencies: { react: '^19.0.0', firebase: '^11.0.0', lucide_react: '^1.0.0' },
      devDependencies: { vite: '^6.0.0', 'firebase-tools': '^13.0.0' },
    },
    null,
    2
  );
  const cleanedPkg = stripFirebaseFromPackageJson(pkgWithFb);
  assert.ok(!cleanedPkg.includes('firebase'));
  assert.ok(cleanedPkg.includes('"react"'));

  const srcWithFb = [
    "import { doc, getDoc } from 'firebase/firestore';",
    "import { db, auth } from '../firebase';",
    "import { FirebaseConfigModal } from './components/FirebaseConfigModal';",
    'export const x = 1;',
  ].join('\n');
  const strippedSrc = stripFirebaseImportsFromSource(srcWithFb);
  assert.ok(!strippedSrc.includes("from 'firebase/firestore'"));
  assert.ok(!strippedSrc.includes("from '../firebase'"));
  assert.ok(!strippedSrc.includes('FirebaseConfigModal'));
  assert.ok(strippedSrc.includes('export const x = 1;'));

  const sampleLegacyLicense = `import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
const LICENSES_COL = 'licenses';
export async function activateLicenseWithCloud(scope: LicenseScope, rawKey: string) {
  const keyHash = await hashLicenseKey(rawKey);
  if (!db) return activateLicenseLocal(scope, rawKey);
  return activateLicenseLocal(scope, rawKey);
}
export async function syncLockToCloud(scope: LicenseScope) { return; }
`;
  const patchedLicense = patchFirebaseLicenseTsStrictCentral(sampleLegacyLicense, 'ecology', {
    workerUrl: 'https://license-core-api.vladsinkevich4.workers.dev',
    hybridLegacySupport: true,
  });
  assert.ok(!patchedLicense.includes("from 'firebase/firestore'"));
  assert.ok(!patchedLicense.includes("from '../firebase'"));
  assert.ok(patchedLicense.includes('fetchCloudflareLicenseDoc'));

  const ecoCrLogic = buildEcologyChangeRequestsLogicTs({
    workerUrl: 'https://license-core-api.vladsinkevich4.workers.dev',
  });
  assert.ok(!ecoCrLogic.includes("from 'firebase/firestore'"));
  assert.ok(!ecoCrLogic.includes("from '../firebase'"));
  assert.ok(ecoCrLogic.includes('/api/change-requests'));

  const tguCr = patchTguChangeRequestsTs(
    "import { setDoc } from 'firebase/firestore';\nimport { db } from '../firebase';\nconst payload: Record<string, unknown> = { status: 'new' };",
    { workerUrl: 'https://license-core-api.vladsinkevich4.workers.dev' }
  );
  assert.ok(!tguCr.includes("from 'firebase/firestore'"));
  assert.ok(!tguCr.includes("from '../firebase'"));

  const creatorPatched = patchClientCreatorSettingsTs(
    "import { doc, getDoc } from 'firebase/firestore';\nimport { db } from '../firebase';\nexport async function fetchCreatorContactFromCloud() { return loadCreatorContact(); }"
  );
  assert.ok(!creatorPatched.includes("from 'firebase/firestore'"));
  assert.ok(creatorPatched.includes('/api/settings/public'));

  const localLicenseSample = `export const BUILT_IN_KEYS = [{ code: 'OLD-1' }];\nif (localRec.appDomain === 'teplofizika') { return { success: false }; }`;
  const patchedLocal1 = patchLocalLicenseTsStrictCentral(localLicenseSample, 'ecology', {
    hybridLegacySupport: false,
  });
  const patchedLocal2 = patchLocalLicenseTsStrictCentral(patchedLocal1, 'ecology', {
    hybridLegacySupport: false,
  });
  assert.equal(patchedLocal1, patchedLocal2);

  const adminTabSample = `import { isSignedInAdmin } from '../firebase';
export function AdminLicensesTab({ fbUser }: any) {
  const isCloudAdmin = isSignedInAdmin(fbUser);
  return null;
}`;
  const adminTabPatched = patchClientAdminLicensesTabTsx(adminTabSample, 'thermophysics');
  assert.ok(!adminTabPatched.includes("from '../firebase'"));
  assert.ok(adminTabPatched.includes('cfAdminSignedIn'));

  const appSample = `import React from 'react';
import { auth, isSignedInAdmin } from './firebase';
export function App() {
  const handleCipherChange = () => {};
  return null;
}`;
  const appPatched = patchClientAppTsxAutoKey(appSample, 'thermophysics');
  assert.ok(!appPatched.includes("from './firebase'"));

  const teploModal = patchTeplofizChangeRequestModalTsx(
    `interface ChangeRequestModalProps {}\nconst [rows, setRows] = useState([]);\n<input type="text" data-testid={\`change-request-value-input-\${idx}\`} />`
  );
  assert.ok(teploModal.includes('THERMOPHYSICS_FIELD_VARIANTS'));
  assert.ok(teploModal.includes('Предложить своё изменение...'));

  const tguModal = patchTguChangeRequestModalTsx(
    `interface ChangeRequestModalProps {}\nconst [draftTargetValue, setDraftTargetValue] = useState('');\nconst initDraftForField = () => {};\n{(() => { return <select data-testid="change-request-target-value"></select>; })()}`
  );
  assert.ok(tguModal.includes('TGU_STATIC_FIELD_VARIANTS'));

  assert.equal(hasCalculationAccessForAppScope(undefined, ['tgu'], 'tgu', 'cipher'), true);
});

test('Thermophysics, Ecology, and TGU calculation engines produce valid finite results', () => {
  const thermoResult = calculateThermophysicsCoursework(THERMO_DEFAULT_CIPHER);
  assert.ok(thermoResult.wall.layers.length > 0);
  assert.ok(Number.isFinite(thermoResult.wall.R_total) && thermoResult.wall.R_total > 0);
  assert.ok(Number.isFinite(thermoResult.roof.R_total) && thermoResult.roof.R_total > 0);

  const ecoResult = calculateEcologyCoursework(ECO_DEFAULT_CIPHER);
  assert.ok(ecoResult.section3.pollutants.length > 0);
  assert.ok(Number.isFinite(ecoResult.inputs.stackHeight) && ecoResult.inputs.stackHeight > 0);
  assert.ok(Number.isFinite(ecoResult.section5.C_actual) && ecoResult.section5.C_actual > 0);

  const tguResult = calculateTguCoursework(DEFAULT_TGU_SARATOV_MOSCOW_INPUT);
  assert.ok(Number.isFinite(tguResult.heatBalance.B_unitPerSec) && tguResult.heatBalance.B_unitPerSec > 0);
  assert.ok(Number.isFinite(tguResult.heatBalance.etaGross) && tguResult.heatBalance.etaGross > 50);
});

test('unified activation + 5-slot isolation keeps ciphers and locks independent per calculation', async () => {
  const created = await createUnifiedLicenseLocal({
    ownerName: 'Сидоров С. С.',
    enabledCalculations: {
      thermophysics_1: true,
      thermophysics_2: true,
      ecology_1: true,
      ecology_2: false,
      tgu_1: true,
    },
  });

  const unifiedRes = await activateUnifiedLicenseLocal(created.keyCode);
  assert.equal(unifiedRes.success, true);
  assert.deepEqual(unifiedRes.activatedApps.sort(), ['ecology', 'tgu', 'thermophysics']);

  const overview = getUnifiedActiveLicenseOverview();
  assert.ok(overview);
  assert.equal(overview.enabledCalculations.thermophysics_1, true);
  assert.equal(overview.enabledCalculations.ecology_2, false);

  saveCalculationSlotLocally('teplofiz', 'thermophysics_1', {
    locked: true,
    lockedAt: '2026-03-01T10:00:00.000Z',
    rawCipherPreview: 'Жилое-Минск-С1',
    snapshot: { rawCipher: 'Жилое-Минск-С1' },
    updatedAt: '2026-03-01T10:00:00.000Z',
    revision: 1,
  });

  // Locking thermophysics_1 must NOT leak into thermophysics_2, ecology_1, or tgu_1
  assert.equal(Boolean(getCalculationSlotState('thermophysics_1', 'teplofiz')?.locked), true);
  assert.equal(Boolean(getCalculationSlotState('thermophysics_2', 'teplofiz')?.locked), false);
  assert.equal(Boolean(getCalculationSlotState('ecology_1', 'ecology')?.locked), false);
  assert.equal(Boolean(getCalculationSlotState('tgu_1', 'tgu')?.locked), false);

  saveCalculationSlotLocally('ecology', 'ecology_1', {
    locked: true,
    lockedAt: '2026-03-01T10:05:00.000Z',
    rawCipherPreview: 'Брест-Мазут-Т1',
    snapshot: { cityId: 'Брест', fuelId: 'Мазут' },
    updatedAt: '2026-03-01T10:05:00.000Z',
    revision: 1,
  });

  assert.equal(getCalculationSlotState('thermophysics_1', 'teplofiz')?.rawCipherPreview, 'Жилое-Минск-С1');
  assert.equal(getCalculationSlotState('ecology_1', 'ecology')?.rawCipherPreview, 'Брест-Мазут-Т1');
  assert.equal(Boolean(getCalculationSlotState('ecology_2', 'ecology')?.locked), false);
  assert.equal(Boolean(getCalculationSlotState('tgu_1', 'tgu')?.locked), false);

  clearAllLicenses('teplofiz');
  clearAllLicenses('ecology');
  clearAllLicenses('tgu');
});

test('applyChangeRequestToLicense mutates only target slot across ecology/tgu/basement and stays locked', () => {
  const baseLicense: ManagedLicenseRecord = {
    keyHash: 'hash_multi_slot',
    keyCode: 'UNI-SLOT-9999-8888',
    ownerName: 'Тестов Т. Т.',
    scope: 'cipher',
    subject: 'teplofiz',
    pairId: 'pair-multi',
    active: true,
    activated: true,
    locked: true,
    lockedAt: '2026-01-01T10:00:00.000Z',
    rawCipherPreview: 'ТФ Шифр 1',
    calculationStates: {
      thermophysics_1: {
        locked: true,
        lockedAt: '2026-01-01T10:00:00.000Z',
        rawCipherPreview: 'ТФ Шифр 1',
        snapshot: { cityCode: 'Минск', wallCode: 'С1' },
      },
      thermophysics_2: {
        locked: true,
        lockedAt: '2026-01-01T10:00:00.000Z',
        rawCipherPreview: 'Подвал 20x10',
        snapshot: { basementPlan: { longSide: 20, shortSide: 10, floorArea: 200 } },
      },
      ecology_1: {
        locked: true,
        lockedAt: '2026-01-01T10:00:00.000Z',
        rawCipherPreview: 'Эко Шифр 1',
        snapshot: { cityId: 'Гродно', fuelId: 'Уголь' },
      },
      ecology_2: {
        locked: true,
        lockedAt: '2026-01-01T10:00:00.000Z',
        rawCipherPreview: 'Зона 1',
        snapshot: { economicsOverrides: { zoneId: 'zone1' } },
      },
      tgu_1: {
        locked: true,
        lockedAt: '2026-01-01T10:00:00.000Z',
        rawCipherPreview: 'ТГУ Вариант 1',
        snapshot: { fuelCode: 'Г1', boilerId: 'ДЕ-10' },
      },
    },
    notes: '',
    isBuiltIn: false,
    isMaster: false,
    masterApps: [],
    enabledCalculations: {
      thermophysics_1: true,
      thermophysics_2: true,
      ecology_1: true,
      ecology_2: true,
      tgu_1: true,
    },
    adminRevision: 1,
    source: 'cloud',
  };

  const ecoPatch = applyChangeRequestToLicense(baseLicense, {
    id: 'req-eco',
    appId: 'ecology',
    scope: 'cipher',
    requesterName: 'Тестов Т. Т.',
    requestedChanges: [
      { fieldKey: 'rawCipher', fieldLabel: 'Шифр экологии', currentValue: 'Эко Шифр 1', targetValue: 'Витебск-Газ-Т2' },
    ],
  });
  assert.equal(ecoPatch.targetCalcKey, 'ecology_1');
  assert.equal(ecoPatch.slotLocked, true);
  assert.equal(ecoPatch.calculationStates.ecology_1?.rawCipherPreview, 'Витебск-Газ-Т2');
  assert.equal(ecoPatch.calculationStates.thermophysics_1?.rawCipherPreview, 'ТФ Шифр 1');
  assert.equal(ecoPatch.calculationStates.tgu_1?.rawCipherPreview, 'ТГУ Вариант 1');

  const tguPatch = applyChangeRequestToLicense(baseLicense, {
    id: 'req-tgu',
    appId: 'tgu',
    scope: 'cipher',
    requesterName: 'Тестов Т. Т.',
    requestedChanges: [
      { fieldKey: 'boilerId', fieldLabel: 'Котёл', currentValue: 'ДЕ-10', targetValue: 'ДКВр-20 — паровой' },
    ],
  });
  assert.equal(tguPatch.targetCalcKey, 'tgu_1');
  assert.equal(tguPatch.slotLocked, true);
  assert.equal((tguPatch.calculationStates.tgu_1?.snapshot as Record<string, unknown>)?.boilerId, 'ДКВр-20');
  assert.equal(tguPatch.calculationStates.ecology_1?.rawCipherPreview, 'Эко Шифр 1');
});

test('Thermophysics floor norm delta_t_norm_floor is 2.0 C for industrial/wet/warehouse and 0.8 C for others', () => {
  assert.equal(BUILDING_TYPES.industrial.delta_t_norm_floor, 2.0);
  assert.equal(BUILDING_TYPES.wet_industrial.delta_t_norm_floor, 2.0);
  assert.equal(BUILDING_TYPES.warehouse.delta_t_norm_floor, 2.0);

  for (const id of ['residential', 'administrative', 'public', 'school', 'kindergarten', 'hospital'] as const) {
    assert.equal(BUILDING_TYPES[id].delta_t_norm_floor, 0.8, `Expected 0.8 for ${id}`);
  }

  const resCoursework = calculateThermophysicsCoursework({
    ...THERMO_DEFAULT_CIPHER,
    buildingType: 'Жилое',
    buildingTypeId: 'residential',
  });
  assert.equal(resCoursework.basement.delta_t_floor_norm, 0.8);

  const indCoursework = calculateThermophysicsCoursework({
    ...THERMO_DEFAULT_CIPHER,
    buildingType: 'Производственное',
    buildingTypeId: 'industrial',
  });
  assert.equal(indCoursework.basement.delta_t_floor_norm, 2.0);

  const warehouseCoursework = calculateThermophysicsCoursework({
    ...THERMO_DEFAULT_CIPHER,
    buildingType: 'Складское / С-х',
    buildingTypeId: 'warehouse',
  });
  assert.equal(warehouseCoursework.basement.delta_t_floor_norm, 2.0);

  const publicCoursework = calculateThermophysicsCoursework({
    ...THERMO_DEFAULT_CIPHER,
    buildingType: 'Общественное',
    buildingTypeId: 'public',
  });
  assert.equal(publicCoursework.basement.delta_t_floor_norm, 0.8);
});

test('preserveLockedBasementOverrides locks plan, alpha_n_basement, and pipe scheme, keeping R_plinth, airExchangeRate, and totalLength editable', () => {
  const lockedPrev = {
    alpha_n_basement: 6,
    basementPlan: {
      dimensionInputMode: 'area_length' as const,
      floorArea: 300,
      longSide: 25,
      shortSide: 12,
      basementHeight: 2.1,
      cornerHeights: { topLeft: 0.9, topRight: 0.9, bottomRight: 0.9, bottomLeft: 0.9 },
      activeWalls: { top: true, right: true, bottom: true, left: true },
      zone1WallHeightMode: 'h_zab_plus_1m' as const,
      zone1WallHeightCustom: 1.5,
      R_plinth: 1.5,
      airExchangeRate: 0.5,
      networks: [
        {
          id: 'heating' as const,
          enabled: true,
          contourMode: 'supply_return' as const,
          totalLength: 40,
          d_in: 0.05,
          delta_ins: 0.03,
          lambda_ins: 0.04,
          t_supply: 95,
          t_return: 70,
        },
      ],
    },
  };

  const tamperedNext = {
    alpha_n_basement: 12,
    basementPlan: {
      dimensionInputMode: 'sides' as const,
      floorArea: 999,
      longSide: 50,
      shortSide: 20,
      basementHeight: 4.5,
      cornerHeights: { topLeft: 2.0, topRight: 2.0, bottomRight: 2.0, bottomLeft: 2.0 },
      activeWalls: { top: false, right: true, bottom: true, left: true },
      zone1WallHeightMode: 'custom' as const,
      zone1WallHeightCustom: 3.3,
      R_plinth: 2.5,
      airExchangeRate: 1.2,
      networks: [
        {
          id: 'heating' as const,
          enabled: false,
          contourMode: 'single' as const,
          totalLength: 88,
          d_in: 0.15,
          delta_ins: 0.08,
          lambda_ins: 0.08,
          t_supply: 130,
          t_return: 50,
        },
      ],
    },
  };

  const result = preserveLockedBasementOverrides(lockedPrev, tamperedNext);
  assert.ok(result);
  assert.equal(result.alpha_n_basement, 6);
  assert.equal(result.basementPlan?.floorArea, 300);
  assert.equal(result.basementPlan?.longSide, 25);
  assert.equal(result.basementPlan?.shortSide, 12);
  assert.equal(result.basementPlan?.basementHeight, 2.1);
  assert.equal(result.basementPlan?.cornerHeights?.topLeft, 0.9);
  assert.equal(result.basementPlan?.activeWalls?.top, true);
  assert.equal(result.basementPlan?.zone1WallHeightMode, 'h_zab_plus_1m');
  assert.equal(result.basementPlan?.zone1WallHeightCustom, 1.5);
  // Editable after lock
  assert.equal(result.basementPlan?.R_plinth, 2.5);
  assert.equal(result.basementPlan?.airExchangeRate, 1.2);
  // Network: contourMode and thermal/diameter specs stay locked, ONLY totalLength updates
  const net = result.basementPlan?.networks?.[0];
  assert.ok(net);
  assert.equal(net.enabled, true);
  assert.equal(net.contourMode, 'supply_return');
  assert.equal(net.d_in, 0.05);
  assert.equal(net.t_return, 70);
  assert.equal(net.totalLength, 88);
});


