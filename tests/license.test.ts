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
  cacheLicenseSnapshot,
  clearAllLicenses,
  createUnifiedLicenseLocal,
  generateUnifiedLicenseKey,
  getCachedLicenseSnapshot,
  getLicenseStatus,
  hasCalculationAccess,
  hashLicenseKey,
  setLocalLicensesActive,
  toggleLocalMasterKeyForApp,
} from '../src/logic/licenseCore';
import {
  formatChangeRequestSummaryText,
  getLocalChangeRequests,
  submitChangeRequest,
} from '../src/logic/changeRequestsService';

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
