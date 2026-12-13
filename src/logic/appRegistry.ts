/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Реестр приложений и расчётов:
 * - 3 встроенных приложения (Теплофизика, Экология, ТГУ)
 * - 5 стандартных расчётов: thermophysics_1, thermophysics_2, ecology_1, ecology_2, tgu_1
 * - Подключение и регистрация новых приложений с GitHub
 * - Пресеты прав и неограниченное назначение мастер-лицензий на каждое приложение
 */

import {
  AppId,
  CalculationDefinition,
  CalculationKey,
  CalculationSlotState,
  CalculationStatesMap,
  EnabledCalculationsMap,
  LicensePresetId,
  LicenseSubject,
  RegisteredApp,
  StandardCalculationKey,
} from '../types/licensing';

export const MAX_MASTER_KEYS_PER_APP = Number.POSITIVE_INFINITY;

export const STANDARD_CALCULATION_KEYS: readonly StandardCalculationKey[] = [
  'thermophysics_1',
  'thermophysics_2',
  'ecology_1',
  'ecology_2',
  'tgu_1',
] as const;

export const ALL_CALCULATION_KEYS = STANDARD_CALCULATION_KEYS;

export const CALCULATION_DEFINITIONS: Record<StandardCalculationKey, CalculationDefinition> = {
  thermophysics_1: {
    key: 'thermophysics_1',
    appId: 'thermophysics',
    label: 'Теплофизика — Расчёт 1 (Ограждающие конструкции и теплопотери)',
    shortLabel: 'ТФ: Ограждения',
    description: 'Теплотехнический расчёт наружных стен, покрытий, окон, дверей и теплового баланса здания.',
    legacyScope: 'cipher',
    isStandard: true,
  },
  thermophysics_2: {
    key: 'thermophysics_2',
    appId: 'thermophysics',
    label: 'Теплофизика — Расчёт 2 (Подвал, полы по грунту, перекрытия)',
    shortLabel: 'ТФ: Подвал/Полы',
    description: 'Расчёт теплопотерь через заглублённые конструкции подвала, неутеплённые и утеплённые полы по зонам.',
    legacyScope: 'basement',
    isStandard: true,
  },
  ecology_1: {
    key: 'ecology_1',
    appId: 'ecology',
    label: 'Экология — Расчёт 1 (Выбросы загрязняющих веществ в атмосферу)',
    shortLabel: 'ЭКО: Выбросы',
    description: 'Инвентаризация и расчёт валовых и максимально-разовых выбросов котельных и промышленных установок.',
    legacyScope: 'cipher',
    isStandard: true,
  },
  ecology_2: {
    key: 'ecology_2',
    appId: 'ecology',
    label: 'Экология — Расчёт 2 (Эколого-экономическое обоснование, разд. 6–7)',
    shortLabel: 'ЭКО: Экономика (6–7)',
    description: 'Расчёт предотвращённого ущерба, текущих затрат, экономического эффекта и нормативов СЗЗ (разд. 6–7).',
    legacyScope: 'basement',
    isStandard: true,
  },
  tgu_1: {
    key: 'tgu_1',
    appId: 'tgu',
    label: 'ТГУ — Расчёт (Котлоагрегат, топлива 00–46, ВТИ, ВПУ и отчёт)',
    shortLabel: 'ТГУ: Котлоагрегат',
    description: 'Полный поверочный тепловой расчёт паровых и водогрейных котлов (ДКВР, Е, КЕ, ДЕ, КВ), экономайзера и тягодутья.',
    legacyScope: 'cipher',
    isStandard: true,
  },
};

export const BUILT_IN_APPS: Record<string, RegisteredApp> = {
  thermophysics: {
    id: 'thermophysics',
    title: 'Теплофизика-Калькулятор',
    shortTitle: 'Теплофизика',
    githubRepo: 'vladsinkevich3/teplofiz-lock',
    githubUrl: 'https://vladsinkevich3.github.io/teplofiz-lock/',
    description: 'Комплексный расчёт ограждений, теплопотерь и подвала с формированием проектной документации.',
    calculationKeys: ['thermophysics_1', 'thermophysics_2'],
    isBuiltIn: true,
  },
  ecology: {
    id: 'ecology',
    title: 'Экология — Расчёт Выбросов и Рассеивания',
    shortTitle: 'Экология',
    githubRepo: 'vladsinkevich3/E-c-o-l-o-g-y-lock',
    githubUrl: 'https://vladsinkevich3.github.io/E-c-o-l-o-g-y-lock/',
    description: 'Расчёт выбросов загрязняющих веществ в атмосферу от теплогенерирующих установок и источников тепла.',
    calculationKeys: ['ecology_1', 'ecology_2'],
    isBuiltIn: true,
  },
  tgu: {
    id: 'tgu',
    title: 'ТГУ (Теплогенерирующие установки)',
    shortTitle: 'ТГУ',
    githubRepo: 'vladsinkevich3/TGU-lock',
    githubUrl: 'https://vladsinkevich3.github.io/TGU-lock/',
    description: 'Тепловой расчёт котлов, подбор поверхностей нагрева, экономайзера ВТИ и водно-химического режима.',
    calculationKeys: ['tgu_1'],
    isBuiltIn: true,
  },
};

export const APP_DEFINITIONS: Record<string, RegisteredApp> = BUILT_IN_APPS;
export const APP_LIST: string[] = ['thermophysics', 'ecology', 'tgu'];
export const CURRENT_APP_ID = 'thermophysics';
export const CURRENT_APP_SUBJECT: LicenseSubject = 'teplofiz';
export const SUBJECT_LIST: LicenseSubject[] = ['teplofiz', 'ecology', 'tgu'];

export const SUBJECTS_INFO: Record<
  string,
  { id: LicenseSubject; appId: AppId; label: string; shortLabel: string }
> = {
  teplofiz: {
    id: 'teplofiz',
    appId: 'thermophysics',
    label: 'Теплофизика',
    shortLabel: 'ТФ',
  },
  thermophysics: {
    id: 'teplofiz',
    appId: 'thermophysics',
    label: 'Теплофизика',
    shortLabel: 'ТФ',
  },
  ecology: {
    id: 'ecology',
    appId: 'ecology',
    label: 'Экология',
    shortLabel: 'ЭКО',
  },
  tgu: {
    id: 'tgu',
    appId: 'tgu',
    label: 'ТГУ',
    shortLabel: 'ТГУ',
  },
};

export const SCOPES_INFO: Record<
  'cipher' | 'basement',
  { title: string; description: string; features: string[] }
> = {
  cipher: {
    title: '1. Основной расчёт (Шифр)',
    description: 'Открывает доступ к основному расчётному модулю приложения по выданному ключу.',
    features: [
      'Все расчётные таблицы и формулы основного модуля',
      'Экспорт отчётных материалов и чертежей',
      'Автоматическая синхронизация прав с Cloudflare D1',
    ],
  },
  basement: {
    title: '2. Дополнительный расчёт (Подвал / Экономика)',
    description: 'Открывает доступ ко второму расчётному модулю приложения.',
    features: [
      'Дополнительные конструктивные и экологические расчёты',
      'Полный расчёт по зонам и нормативам',
      'Мгновенная синхронизация статуса и прав из облака',
    ],
  },
};

const GITHUB_APPS_STORAGE_KEY = 'unified_license_github_apps_v1';
const GITHUB_APPS_EVENT = 'unified_github_apps_changed';

/**
 * Получение всех зарегистрированных приложений (встроенные + подключённые с GitHub)
 */
export function getAllRegisteredApps(): RegisteredApp[] {
  const result: Record<string, RegisteredApp> = { ...BUILT_IN_APPS };
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(GITHUB_APPS_STORAGE_KEY);
      if (raw) {
        const customApps = JSON.parse(raw) as RegisteredApp[];
        if (Array.isArray(customApps)) {
          for (const app of customApps) {
            if (app && app.id && !BUILT_IN_APPS[app.id]) {
              result[app.id] = {
                ...app,
                isBuiltIn: false,
                calculationKeys: app.calculationKeys || [],
              };
            }
          }
        }
      }
    } catch (e) {
      console.warn('Ошибка чтения подключённых GitHub-приложений:', e);
    }
  }
  return Object.values(result);
}

/**
 * Получение списка ID всех приложений
 */
export function getAllAppIds(): string[] {
  return getAllRegisteredApps().map((a) => a.id);
}

/**
 * Поиск приложения по ID с безопасным запасным вариантом
 */
export function getAppById(appId: string): RegisteredApp {
  const all = getAllRegisteredApps();
  const match = all.find((a) => a.id.toLowerCase() === appId.toLowerCase());
  if (match) return match;
  return {
    id: appId,
    title: `Приложение ${appId}`,
    shortTitle: appId,
    githubRepo: `github/${appId}`,
    githubUrl: `https://github.com/${appId}`,
    calculationKeys: [],
    isBuiltIn: false,
  };
}

/**
 * Сохранение / добавление нового подключённого GitHub-приложения
 */
export function saveConnectedGitHubApp(app: Omit<RegisteredApp, 'isBuiltIn'>): RegisteredApp {
  const cleanId = app.id.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  if (!cleanId) {
    throw new Error('Укажите корректный идентификатор приложения (ID).');
  }
  if (BUILT_IN_APPS[cleanId]) {
    throw new Error(`Идентификатор «${cleanId}» зарезервирован для встроенного приложения.`);
  }

  const registered: RegisteredApp = {
    id: cleanId,
    title: app.title.trim().slice(0, 100) || `Приложение ${cleanId}`,
    shortTitle: app.shortTitle.trim().slice(0, 40) || cleanId,
    githubRepo: app.githubRepo.trim().slice(0, 120),
    githubUrl: app.githubUrl.trim().slice(0, 240) || (app.githubRepo ? `https://github.com/${app.githubRepo.trim()}` : ''),
    description: (app.description || '').trim().slice(0, 300),
    calculationKeys: Array.isArray(app.calculationKeys) ? Array.from(new Set(app.calculationKeys)) : [],
    isBuiltIn: false,
    updatedAt: new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    const existing = getAllRegisteredApps().filter((a) => !a.isBuiltIn && a.id !== cleanId);
    window.localStorage.setItem(
      GITHUB_APPS_STORAGE_KEY,
      JSON.stringify([...existing, registered])
    );
    window.dispatchEvent(new CustomEvent(GITHUB_APPS_EVENT));
  }

  return registered;
}

/**
 * Удаление подключённого GitHub-приложения
 */
export function removeConnectedGitHubApp(appId: string): boolean {
  if (BUILT_IN_APPS[appId]) return false;
  if (typeof window !== 'undefined') {
    const existing = getAllRegisteredApps().filter((a) => !a.isBuiltIn && a.id !== appId);
    window.localStorage.setItem(GITHUB_APPS_STORAGE_KEY, JSON.stringify(existing));
    window.dispatchEvent(new CustomEvent(GITHUB_APPS_EVENT));
    return true;
  }
  return false;
}

export function replaceConnectedGitHubAppsFromCloud(apps: RegisteredApp[]): void {
  if (typeof window === 'undefined') return;
  const customOnly = apps
    .filter((a) => a && a.id && !BUILT_IN_APPS[a.id])
    .map((a) => ({
      ...a,
      isBuiltIn: false,
      calculationKeys: Array.isArray(a.calculationKeys) ? Array.from(new Set(a.calculationKeys)) : [],
    }));
  window.localStorage.setItem(GITHUB_APPS_STORAGE_KEY, JSON.stringify(customOnly));
  window.dispatchEvent(new CustomEvent(GITHUB_APPS_EVENT));
}

/**
 * Подписка на изменения подключённых приложений
 */
export function subscribeConnectedApps(callback: (apps: RegisteredApp[]) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => callback(getAllRegisteredApps());
  window.addEventListener(GITHUB_APPS_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(GITHUB_APPS_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

/**
 * Создание пустой мапы расчётов
 */
export function emptyEnabledCalculations(): EnabledCalculationsMap {
  return {
    thermophysics_1: false,
    thermophysics_2: false,
    ecology_1: false,
    ecology_2: false,
    tgu_1: false,
  };
}

/**
 * Создание мапы со всеми включёнными стандартными расчётами
 */
export function fullEnabledCalculations(): EnabledCalculationsMap {
  return {
    thermophysics_1: true,
    thermophysics_2: true,
    ecology_1: true,
    ecology_2: true,
    tgu_1: true,
  };
}

/**
 * Получение пресета прав
 */
export function getPresetCalculations(presetId: LicensePresetId): EnabledCalculationsMap {
  const base = emptyEnabledCalculations();
  if (presetId === 'all') {
    return fullEnabledCalculations();
  }
  if (presetId === 'thermophysics') {
    base.thermophysics_1 = true;
    base.thermophysics_2 = true;
    return base;
  }
  if (presetId === 'ecology') {
    base.ecology_1 = true;
    base.ecology_2 = true;
    return base;
  }
  if (presetId === 'tgu') {
    base.tgu_1 = true;
    return base;
  }
  // Для кастомного приложения из реестра
  const app = getAllRegisteredApps().find((a) => a.id === presetId);
  if (app) {
    for (const key of app.calculationKeys) {
      base[key] = true;
    }
    return base;
  }
  return base;
}

/**
 * Определение подходящего пресета из текущей мапы расчётов
 */
export function detectPresetFromCalculations(calcs?: EnabledCalculationsMap | null): LicensePresetId {
  if (!calcs) return 'custom';
  const c = normalizeEnabledCalculations(calcs);
  if (c.thermophysics_1 && c.thermophysics_2 && c.ecology_1 && c.ecology_2 && c.tgu_1) {
    return 'all';
  }
  if (c.thermophysics_1 && c.thermophysics_2 && !c.ecology_1 && !c.ecology_2 && !c.tgu_1) {
    return 'thermophysics';
  }
  if (!c.thermophysics_1 && !c.thermophysics_2 && c.ecology_1 && c.ecology_2 && !c.tgu_1) {
    return 'ecology';
  }
  if (!c.thermophysics_1 && !c.thermophysics_2 && !c.ecology_1 && !c.ecology_2 && c.tgu_1) {
    return 'tgu';
  }
  return 'custom';
}

/**
 * Нормализация мапы расчётов с учётом обратной совместимости со старыми записями
 */
export function normalizeEnabledCalculations(
  input?: Partial<EnabledCalculationsMap> | null,
  legacyContext?: {
    subject?: LicenseSubject | null;
    scope?: string | null;
    keyCode?: string | null;
    pairId?: string | null;
  }
): EnabledCalculationsMap {
  const res = emptyEnabledCalculations();
  if (input && typeof input === 'object') {
    for (const [k, v] of Object.entries(input)) {
      if (typeof v === 'boolean') {
        res[k] = v;
      }
    }
  }

  // Если мапа пуста — пробуем восстановить из старых данных ключа (C-/B-/E/TGU-)
  const hasAnyTrue = Object.values(res).some(Boolean);
  if (!hasAnyTrue && legacyContext) {
    const inferred = inferEnabledCalculationsFromLegacy(legacyContext);
    return inferred;
  }

  return res;
}

/**
 * Восстановление прав из старых записей
 */
export function inferEnabledCalculationsFromLegacy(legacy: {
  subject?: LicenseSubject | null;
  scope?: string | null;
  keyCode?: string | null;
  pairId?: string | null;
}): EnabledCalculationsMap {
  const res = emptyEnabledCalculations();
  const rawKey = (legacy.keyCode || '').trim().toUpperCase();
  const rawPair = (legacy.pairId || '').trim().toLowerCase();
  const subj = legacy.subject || '';

  if (rawKey.startsWith('UNI-') || rawPair.startsWith('uni_')) {
    // По умолчанию для единых ключей открыты все расчёты
    return fullEnabledCalculations();
  }

  if (subj === 'tgu' || rawKey.startsWith('TGU-') || rawPair.startsWith('tgu')) {
    res.tgu_1 = true;
    return res;
  }

  if (subj === 'ecology' || rawKey.startsWith('ECO-') || rawKey.startsWith('E') || rawPair.startsWith('eco')) {
    if (legacy.scope === 'cipher' || rawKey.includes('-C-')) {
      res.ecology_1 = true;
    } else if (legacy.scope === 'basement' || rawKey.includes('-B-')) {
      res.ecology_2 = true;
    } else {
      res.ecology_1 = true;
      res.ecology_2 = true;
    }
    return res;
  }

  // Теплофизика (по умолчанию)
  if (legacy.scope === 'cipher' || rawKey.startsWith('C') || rawKey.startsWith('TF-') || rawPair.startsWith('tf')) {
    res.thermophysics_1 = true;
  } else if (legacy.scope === 'basement' || rawKey.startsWith('B')) {
    res.thermophysics_2 = true;
  } else {
    res.thermophysics_1 = true;
    res.thermophysics_2 = true;
  }

  return res;
}

/**
 * Нормализация списка мастер-приложений (количество мастер-лицензий не ограничено)
 */
export function normalizeMasterApps(
  masterApps?: readonly string[] | null,
  legacyIsMaster?: boolean,
  legacySubject?: LicenseSubject | null
): string[] {
  if (Array.isArray(masterApps) && masterApps.length > 0) {
    return Array.from(new Set(masterApps.filter((a): a is string => typeof a === 'string' && a.length > 0)));
  }
  if (legacyIsMaster) {
    if (legacySubject === 'tgu') return ['tgu'];
    if (legacySubject === 'ecology') return ['ecology'];
    return ['thermophysics'];
  }
  return [];
}

/**
 * Проверка, является ли ключ мастером для конкретного приложения
 */
export function isMasterForApp(
  masterApps?: readonly string[] | null,
  appId?: string | null,
  legacyIsMaster?: boolean,
  legacySubject?: LicenseSubject | null
): boolean {
  if (!appId) return false;
  const list = normalizeMasterApps(masterApps, legacyIsMaster, legacySubject);
  return list.includes(appId);
}

/**
 * Определяет ключ расчёта (из 5 стандартных или кастомных) по приложению и scope ('cipher' | 'basement').
 */
export function resolveCalculationKeyForAppScope(
  appId: string,
  scope: 'cipher' | 'basement'
): CalculationKey | null {
  if (appId === 'thermophysics') {
    return scope === 'basement' ? 'thermophysics_2' : 'thermophysics_1';
  }
  if (appId === 'ecology') {
    return scope === 'basement' ? 'ecology_2' : 'ecology_1';
  }
  if (appId === 'tgu') {
    return 'tgu_1';
  }
  const app = getAppById(appId);
  if (app.calculationKeys.length === 0) return null;
  if (scope === 'basement' && app.calculationKeys.length > 1) {
    return app.calculationKeys[1];
  }
  return app.calculationKeys[0];
}

/**
 * Проверка, есть ли у ключа доступ к приложению
 */
export function hasAnyAccessForApp(
  calcs: EnabledCalculationsMap | null | undefined,
  masterApps: readonly string[] | null | undefined,
  appId: string,
  legacyIsMaster?: boolean,
  legacySubject?: LicenseSubject | null
): boolean {
  if (isMasterForApp(masterApps, appId, legacyIsMaster, legacySubject)) {
    return true;
  }
  const normalized = normalizeEnabledCalculations(calcs);
  const app = getAppById(appId);
  if (app.calculationKeys.length > 0) {
    return app.calculationKeys.some((k) => normalized[k]);
  }
  // Запасной fallback по префиксу ID
  return Object.keys(normalized).some((k) => k.startsWith(appId) && normalized[k]);
}

/**
 * Проверка доступа ключа к конкретному расчёту / разделу (scope) приложения
 */
export function hasCalculationAccessForAppScope(
  calcs: EnabledCalculationsMap | null | undefined,
  masterApps: readonly string[] | null | undefined,
  appId: string,
  scope: 'cipher' | 'basement',
  legacyIsMaster?: boolean,
  legacySubject?: LicenseSubject | null
): boolean {
  if (isMasterForApp(masterApps, appId, legacyIsMaster, legacySubject)) {
    return true;
  }
  const normalized = normalizeEnabledCalculations(calcs);
  const targetCalcKey = resolveCalculationKeyForAppScope(appId, scope);
  if (targetCalcKey) {
    return Boolean(normalized[targetCalcKey]);
  }
  return hasAnyAccessForApp(calcs, masterApps, appId, legacyIsMaster, legacySubject);
}

/**
 * Список названий приложений, доступных по данной лицензии
 */
export function getAppsCoveredByLicense(
  calcs: EnabledCalculationsMap | null | undefined,
  masterApps: readonly string[] | null | undefined
): string[] {
  const allApps = getAllRegisteredApps();
  const covered: string[] = [];
  for (const app of allApps) {
    if (hasAnyAccessForApp(calcs, masterApps, app.id)) {
      covered.push(app.shortTitle);
    }
  }
  return covered;
}

/**
 * Форматированное текстовое резюме доступных расчётов
 */
export function formatCalculationsSummary(calcs?: EnabledCalculationsMap | null): string {
  const c = normalizeEnabledCalculations(calcs);
  const activeKeys = Object.keys(c).filter((k) => c[k]);
  if (activeKeys.length === 0) return 'Нет открытых расчётов';
  if (activeKeys.length === STANDARD_CALCULATION_KEYS.length && STANDARD_CALCULATION_KEYS.every((k) => c[k])) {
    return 'Все 5 расчётов (Полный доступ)';
  }

  const labels = activeKeys.map((k) => {
    const def = CALCULATION_DEFINITIONS[k as StandardCalculationKey];
    return def ? def.shortLabel : k;
  });

  return labels.join(', ');
}

/**
 * Преобразование subject в appId
 */
export function subjectToAppId(subject?: LicenseSubject | null): AppId {
  if (!subject) return 'thermophysics';
  if (subject === 'teplofiz') return 'thermophysics';
  if (subject === 'tgu') return 'tgu';
  if (subject === 'ecology') return 'ecology';
  return subject;
}

/**
 * Преобразование appId в subject
 */
export function appIdToLegacySubject(appId?: AppId | null): LicenseSubject {
  if (!appId) return 'teplofiz';
  if (appId === 'thermophysics') return 'teplofiz';
  if (appId === 'tgu') return 'tgu';
  if (appId === 'ecology') return 'ecology';
  return appId;
}

/**
 * Возвращает список стандартных ключей расчётов для указанного приложения.
 */
export function getCalculationKeysForApp(appId: string): StandardCalculationKey[] {
  if (appId === 'thermophysics') return ['thermophysics_1', 'thermophysics_2'];
  if (appId === 'ecology') return ['ecology_1', 'ecology_2'];
  if (appId === 'tgu') return ['tgu_1'];
  return [];
}

/**
 * Возвращает список стандартных ключей расчётов для subject.
 */
export function getCalculationKeysForSubject(subject: LicenseSubject): StandardCalculationKey[] {
  return getCalculationKeysForApp(subjectToAppId(subject));
}

export function createEmptyCalculationStates(): CalculationStatesMap {
  return {};
}

/**
 * Определяет к какому из 5 расчётов относится legacy cipherSnapshot по составу его полей.
 */
export function inferCalculationSlotFromSnapshot(
  snap?: Record<string, unknown> | null,
  legacySubject?: LicenseSubject | null,
  lastAppId?: string | null
): StandardCalculationKey {
  if (snap && typeof snap === 'object') {
    if (
      'boilerId' in snap ||
      'fuelCode' in snap ||
      'exitGasTempC' in snap ||
      'loadRatio' in snap ||
      'coldAirTempC' in snap ||
      'hotAirTempC' in snap ||
      'feedWaterTempC' in snap
    ) {
      return 'tgu_1';
    }
    if (
      'fuelId' in snap ||
      'furnaceId' in snap ||
      'collectorId' in snap ||
      'cityId' in snap
    ) {
      return 'ecology_1';
    }
    if (
      'wallCode' in snap ||
      'roofCode' in snap ||
      'cityCode' in snap ||
      'buildingType' in snap ||
      'floorsCount' in snap ||
      'basementCode' in snap ||
      'insulationCode' in snap ||
      'windowCode' in snap
    ) {
      return 'thermophysics_1';
    }
  }
  if (lastAppId === 'tgu' || legacySubject === 'tgu') return 'tgu_1';
  if (lastAppId === 'ecology' || legacySubject === 'ecology') return 'ecology_1';
  return 'thermophysics_1';
}

/**
 * Определяет к какому из 5 расчётов относится legacy basementOverrides (подвал ТФ vs экономика ЭКО).
 */
export function inferCalculationSlotFromBasementOverrides(
  ov?: Record<string, unknown> | null,
  legacySubject?: LicenseSubject | null,
  lastAppId?: string | null
): StandardCalculationKey {
  if (ov && typeof ov === 'object') {
    if (
      'economicsOverrides' in ov ||
      'zoneId' in ov ||
      'currencyUnit' in ov ||
      'tariffElectric' in ov ||
      'discountRate' in ov
    ) {
      return 'ecology_2';
    }
    if (
      'basementPlan' in ov ||
      'floorArea' in ov ||
      'basementLengthM' in ov ||
      'basementWidthM' in ov ||
      'floorAreaM2' in ov ||
      'basementType' in ov ||
      'networks' in ov ||
      'R_plinth' in ov
    ) {
      return 'thermophysics_2';
    }
  }
  if (lastAppId === 'ecology' || legacySubject === 'ecology') return 'ecology_2';
  return 'thermophysics_2';
}

function cloneSlotSnapshot(val: unknown): Record<string, unknown> | null {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return null;
  return { ...(val as Record<string, unknown>) };
}

/**
 * Безопасная нормализация calculationStates с аккуратным backfill legacy-полей
 * СТРОГО в свой профильный слот (без смешивания ТФ, Экологии и ТГУ).
 */
export function normalizeCalculationStates(
  raw?: Partial<CalculationStatesMap> | Record<string, unknown> | null,
  legacy?: {
    locked?: boolean;
    lockedAt?: string | null;
    rawCipherPreview?: string;
    cipherSnapshot?: Record<string, unknown> | null;
    basementOverrides?: Record<string, unknown> | null;
    subject?: LicenseSubject | null;
    lastAppId?: string | null;
    scope?: string | null;
  }
): CalculationStatesMap {
  const result: CalculationStatesMap = {};

  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw)) {
      if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
      const slot = v as CalculationSlotState;
      const snap = cloneSlotSnapshot(slot.snapshot);
      result[k] = {
        locked: Boolean(slot.locked),
        lockedAt: typeof slot.lockedAt === 'string' ? slot.lockedAt : null,
        rawCipherPreview:
          typeof slot.rawCipherPreview === 'string' ? slot.rawCipherPreview.slice(0, 200) : '',
        snapshot: snap,
        updatedAt: typeof slot.updatedAt === 'string' ? slot.updatedAt : null,
        revision: typeof slot.revision === 'number' ? slot.revision : 0,
      };
    }
  }

  if (legacy) {
    const hasCipherSnap = Boolean(
      legacy.cipherSnapshot &&
        typeof legacy.cipherSnapshot === 'object' &&
        Object.keys(legacy.cipherSnapshot).length > 0
    );
    const hasBasementOv = Boolean(
      legacy.basementOverrides &&
        typeof legacy.basementOverrides === 'object' &&
        Object.keys(legacy.basementOverrides).length > 0
    );

    if (hasCipherSnap) {
      const targetSlot = inferCalculationSlotFromSnapshot(
        legacy.cipherSnapshot,
        legacy.subject,
        legacy.lastAppId
      );
      if (!result[targetSlot] || (!result[targetSlot]!.locked && !result[targetSlot]!.snapshot)) {
        result[targetSlot] = {
          locked: Boolean(legacy.locked),
          lockedAt: legacy.lockedAt ?? null,
          rawCipherPreview: (legacy.rawCipherPreview || '').trim().slice(0, 200),
          snapshot: cloneSlotSnapshot(legacy.cipherSnapshot),
          updatedAt: legacy.lockedAt ?? null,
          revision: 0,
        };
      }
    } else if (legacy.locked && legacy.scope === 'cipher' && !hasBasementOv) {
      const fallbackSlot = inferCalculationSlotFromSnapshot(
        null,
        legacy.subject,
        legacy.lastAppId
      );
      if (!result[fallbackSlot]) {
        result[fallbackSlot] = {
          locked: true,
          lockedAt: legacy.lockedAt ?? null,
          rawCipherPreview: (legacy.rawCipherPreview || '').trim().slice(0, 200),
          snapshot: null,
          updatedAt: legacy.lockedAt ?? null,
          revision: 0,
        };
      }
    }

    if (hasBasementOv) {
      const targetSlot = inferCalculationSlotFromBasementOverrides(
        legacy.basementOverrides,
        legacy.subject,
        legacy.lastAppId
      );
      if (!result[targetSlot] || (!result[targetSlot]!.locked && !result[targetSlot]!.snapshot)) {
        result[targetSlot] = {
          locked: Boolean(legacy.locked),
          lockedAt: legacy.lockedAt ?? null,
          rawCipherPreview:
            targetSlot === 'thermophysics_2' ? 'Подвал зафиксирован' : 'Экономика (разд. 6–7)',
          snapshot: cloneSlotSnapshot(legacy.basementOverrides),
          updatedAt: legacy.lockedAt ?? null,
          revision: 0,
        };
      }
    } else if (legacy.locked && legacy.scope === 'basement' && !hasCipherSnap) {
      const fallbackSlot = inferCalculationSlotFromBasementOverrides(
        null,
        legacy.subject,
        legacy.lastAppId
      );
      if (!result[fallbackSlot]) {
        result[fallbackSlot] = {
          locked: true,
          lockedAt: legacy.lockedAt ?? null,
          rawCipherPreview:
            fallbackSlot === 'thermophysics_2' ? 'Подвал зафиксирован' : 'Экономика (разд. 6–7)',
          snapshot: null,
          updatedAt: legacy.lockedAt ?? null,
          revision: 0,
        };
      }
    }
  }

  return result;
}

export function getSubjectCalculationSummary(
  states: CalculationStatesMap | undefined | null,
  subject: LicenseSubject,
  isMaster = false
): {
  primarySlot: CalculationSlotState | null;
  secondarySlot: CalculationSlotState | null;
  cipherLocked: boolean;
  basementLocked: boolean;
  locked: boolean;
  rawCipherPreview: string;
} {
  const keys = getCalculationKeysForSubject(subject);
  const primaryKey = keys[0];
  const secondaryKey = keys[1];
  const primarySlot = (primaryKey && states?.[primaryKey]) || null;
  const secondarySlot = (secondaryKey && states?.[secondaryKey]) || null;
  const cipherLocked = !isMaster && Boolean(primarySlot?.locked);
  const basementLocked = !isMaster && Boolean(secondarySlot?.locked);
  const locked = !isMaster && (cipherLocked || basementLocked);
  const rawCipherPreview =
    primarySlot?.rawCipherPreview?.trim() || secondarySlot?.rawCipherPreview?.trim() || '';
  return {
    primarySlot,
    secondarySlot,
    cipherLocked,
    basementLocked,
    locked,
    rawCipherPreview,
  };
}


