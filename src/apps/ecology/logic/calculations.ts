/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Математическое ядро курсовой работы по дисциплине «Инженерная экология» (БНТУ)
 * Методика Б. М. Хрусталева («Теплоснабжение и вентиляция», Глава VI) и ОНД-86.
 */

import {
  CITIES_DATA,
  DEFAULT_CITY_ID,
  EcologyCityData,
  OPPOSITE_DIRECTION,
  WIND_DIRECTION_LABELS,
  WIND_DIRECTION_ORDER,
  WindDirection,
  WindRose,
  getAllCitiesMap,
} from '../data/climate';
import {
  AshCollectorSpec,
  COLLECTORS_CATALOG,
  DEFAULT_COLLECTOR_ID,
  DEFAULT_FUEL_ID,
  DEFAULT_FURNACE_ID,
  FUELS_CATALOG,
  FURNACES_CATALOG,
  FuelSpec,
  FurnaceSpec,
  POLLUTANTS_STANDARDS,
  PollutantStandard,
  TERRITORY_ZONES,
  interpolateKNo2,
} from '../data/ecologyCatalog';
import { DecodedCipher } from './decodeCipher';

export interface PollutantEmissionResult {
  id: PollutantStandard['id'];
  name: string;
  formula: string;
  hazardClass: 1 | 2 | 3 | 4;
  pdkMr: number; // ПДКмр, мг/м³
  pdkSs: number; // ПДКсс, мг/м³
  cBackground: number; // Фоновая концентрация Cф, мг/м³
  F: number; // Безразмерный коэффициент оседания F (ОНД-86)
  M_gs: number; // Массовый выброс M, г/с
  M_tpy: number; // Валовый выброс M', т/год
  M_gs_noCleanup: number; // Выброс без золоуловителя (ηз=0, η''SO2=0), г/с
  M_tpy_noCleanup: number; // Валовый выброс без золоуловителя, т/год
  C_gm3: number; // Концентрация в устье трубы C = M / Lд, г/м³
  C_mgm3: number; // Концентрация в устье трубы C, мг/м³
  L_pi: number; // Условно необходимый расход воздуха Lп = M / (ПДКмр·10⁻³), м³/с
  R_i: number; // Критерий кратности разбавления Ri = (D/(H+D))·(C / ПДКмр)
  Pi_i: number; // Комплексный показатель влияния на загрязнение Пi = Lп·R, м³/с
  ndv_gs: number; // Предельно/нормативно допустимый выброс НДВ, г/с
  ndv_tpy: number; // Годовой норматив НДВ', т/год
  C_ndv_gm3: number; // Концентрация в устье трубы при выбросе на уровне НДВ, г/м³
  excess_tpy: number; // Превышение выброса max(0, M' - НДВ'), т/год
  isNdvCompliant: boolean; // M' <= НДВ'
  kopTerm: number; // Слагаемое КОП для данного вещества
}

export interface PointDispersionItem {
  id: string;
  name: string;
  formula: string;
  F: number;
  M_gs: number;
  pdkMr: number;
  cBackground: number;
  X_m: number;
  C_m: number;
  C_m_withBg: number;
  xRatio: number;
  S1: number;
  C_x: number;
  C_y: number;
  C_actual: number;
  pdkRatioPercent: number;
  isCmCompliant: boolean;
  isPointCompliant: boolean;
  isDominant: boolean;
}

export interface SummationGroup7Result {
  name: string;
  C_p_gm3: number; // Приведенная концентрация Cп, г/м³
  C_p_mgm3: number; // Приведенная концентрация Cп, мг/м³
  M_p_gs: number; // Приведенный выброс Mп, г/с
  M_p_tpy: number; // Приведенный годовой выброс M'п, т/год
  pdkMr: number; // ПДКмр диоксида азота (0.085 мг/м³)
  cBackground: number; // Фон по группе суммации, мг/м³
  L_p: number; // м³/с
  R_p: number;
  Pi_p: number; // м³/с
  ndv_gs: number; // НДВ группы суммации, г/с
  ndv_tpy: number; // НДВ' группы суммации, т/год
  C_ndv_gm3: number; // Концентрация при НДВ, г/м³
  isNdvCompliant: boolean;
}

export interface SzzRhombItem {
  direction: WindDirection; // Направление откладываемой границы СЗЗ (куда дует ветер / снос факела)
  label: string;
  windSourceDirection: WindDirection; // Противоположный румб (откуда дует ветер по розе ветров)
  windSourceLabel: string;
  P_percent: number; // Повторяемость ветра противоположного румба, %
  P0_percent: number;
  l0: number;
  l_p: number;
  l_adopted: number;
}

export interface DispersionCurvePoint {
  x: number;
  xRatio: number;
  S1: number;
  Cx: number;
  CxWithBg: number;
}

export interface TransverseCurvePoint {
  y: number;
  ty: number;
  S2: number;
  Cy: number;
  Ctotal: number;
}

export interface EconomicPollutantRow {
  id: PollutantStandard['id'];
  name: string;
  formula: string;
  hazardClass: 1 | 2 | 3 | 4;
  M_tpy_noCleanup: number;
  M_tpy_actual: number;
  ndv_tpy: number;
  excess_tpy: number;
  Ai: number;
  f_dispersal: number;
  taxRate: number;
  M_reduced_noCleanup: number; // Mприв без очистки, усл.т/год
  M_reduced_actual: number; // Mприв с очисткой, усл.т/год
  damage_noCleanup: number; // Ув, у.е./год
  damage_actual: number; // Уф, у.е./год
  tax_noCleanup: number; // Ун без очистки, у.е./год
  tax_actual: number; // Ун фактический, у.е./год
  fine_noCleanup: number; // Уш без очистки, у.е./год
  fine_actual: number; // Уш фактический, у.е./год
  totalDamage_noCleanup: number; // Ув.полн, у.е./год
  totalDamage_actual: number; // Уф.полн, у.е./год
}

export interface NormativeCheckItem {
  id: string;
  tabId: string;
  title: string;
  constructionCode: string;
  normReference: string;
  isFullyCompliant: boolean;
  isRCompliant: boolean;
  R_actual: number;
  R_required: number;
  deficit: number;
  warningMessage?: string;
  recommendation?: string;
}

export interface FullCourseworkCalculation {
  cipher: DecodedCipher;
  city: EcologyCityData;
  windRose: WindRose;
  windRoseSum: number;
  fuel: FuelSpec;
  furnace: FurnaceSpec;
  collector: AshCollectorSpec;
  currencyUnit: 'u.e.' | 'BYN';
  inputs: {
    fuelAnnual: number; // Bт, т/год (или тыс.м³/год для газа)
    operatingHours: number; // τ, ч/год
    stackHeight: number; // H, м
    gasVelocity: number; // w0, м/с
    flueGasTemp: number; // tд, °C
    controlPointX: number; // X, м
    controlPointY: number; // Y, м
    controlPointDirection: WindDirection;
    windSpeedMode: 'u_m' | 'u_avg';
    backgroundFraction: number;
  };
  section3: {
    B_sec: number; // Секундный расход топлива Bc, г/с (или дм³/с — усл. кг/с·10³)
    B_hour: number; // Часовой расход топлива Bч, кг/ч (или м³/ч)
    Q_p_kW: number; // Тепловая мощность котлоагрегата Qp, кВт
    Q_p_MW: number; // Тепловая мощность котлоагрегата Qp, МВт
    C_CO_kgPerT: number; // Удельный выход CO (Cco), кг/т
    K_NO2: number; // Удельный выброс NO2 по рис. 6.2, кг/ГДж
    q_V2O5_gPerT: number; // Удельный выброс V2O5 для мазута, г/т
    pollutants: PollutantEmissionResult[];
    totalM_gs: number;
    totalM_tpy: number;
    totalM_noCleanup_gs: number;
    totalM_noCleanup_tpy: number;
  };
  section4: {
    L_d: number; // Объёмный расход дымовых газов Lд, м³/с
    L_d_annual: number; // Годовой объём выбросов дымовых газов Lд.год, м³/год
    D_stack: number; // Диаметр устья трубы D, м
    deltaT: number; // Разность температур Δt = tд - tв, °C
    f_param: number; // Параметр f
    v_m: number; // Параметр vм, м/с
    m_coef: number; // Коэффициент m
    n_coef: number; // Коэффициент n
    K_p_gas: number; // Комплексный множитель рассеивания Kр (для F=1.0)
    group7: SummationGroup7Result;
    dominant: {
      id: string;
      name: string;
      formula: string;
      Pi: number;
      M_gs: number;
      pdkMr: number;
      cBackground: number;
      F: number;
    };
  };
  section5: {
    KOP: number; // Категория опасности предприятия КОП
    hazardCategory: 'I' | 'II' | 'III' | 'IV';
    hazardCategoryNum: 1 | 2 | 3 | 4;
    l0: number; // Базовая СЗЗ l₀, м
    szzRose: SzzRhombItem[];
    szzMax: number; // Максимальная принятая СЗЗ, м
    u_m: number; // Опасная скорость ветра uм, м/с
    d_coef: number; // Безразмерный коэффициент d
    X_m: number; // Расстояние максимальной концентрации Xм, м
    C_m: number; // Максимальная приземная концентрация Cм, мг/м³
    C_m_withBg: number; // Cм + Cф, мг/м³
    isCmCompliant: boolean; // Cм + Cф <= ПДКмр
    xRatio: number; // X / Xм
    S1: number; // Коэффициент S1
    C_x: number; // Осевая концентрация Cx, мг/м³
    u_used_for_Cy: number; // Скорость ветра, принятая при расчете ty
    t_y: number; // Аргумент ty
    S2: number; // Коэффициент S2
    C_y: number; // Концентрация в контрольной точке Cy, мг/м³
    C_actual: number; // Действительная концентрация Cдейств = Cy + Cф, мг/м³
    isPointCompliant: boolean; // Cдейств <= ПДКмр
    pdkRatioPercent: number; // % от ПДКмр
    recommendedH: number; // Оценочная минимальная высота трубы при нарушении ПДК, м
    pointConcentrations: PointDispersionItem[]; // Расчёт рассеивания по всем веществам и группе суммации (табл. 5.3)
    axialCurve: DispersionCurvePoint[];
    transverseCurve: TransverseCurvePoint[];
  };
  section6: {
    gamma: number;
    delta: number;
    zoneName: string;
    phi: number; // Температурная поправка φ = 1 + Δt / 75
    fDamage: number; // Поправка на рассеивание примесей f = 100 / (100 + φ · H)
    fSolid: number;
    fGas: number;
    penaltyMultiplier: number;
    rows: EconomicPollutantRow[];
    sumDamage_noCleanup: number;
    sumDamage_actual: number;
    sumTaxes_noCleanup: number;
    sumTaxes_actual: number;
    sumFines_noCleanup: number;
    sumFines_actual: number;
    sumTotalDamage_noCleanup: number; // ∑ Ув.полн
    sumTotalDamage_actual: number; // ∑ Уф.полн
    preventedDamage: number; // Упред = ∑ Ув.полн - ∑ Уф.полн
    totalReducedMass_noCleanup: number;
    totalReducedMass_actual: number;
  };
  section7: {
    N_u_kW: number; // Мощность тягодутьевого оборудования Nу, кВт
    N_g_kWh: number; // Годовой расход электроэнергии Nг, кВт·ч/год
    electricityPrice: number; // Сэ, у.е./(кВт·ч)
    kFanReserve: number; // k
    amortizationRate: number; // αа
    repairRate: number; // αр
    normEfficiency: number; // kн
    Z_cap: number; // Капитальные затраты Зкап, у.е.
    Z_e: number; // Затраты на электроэнергию Зэ, у.е./год
    Z_a: number; // Амортизационные отчисления За, у.е./год
    Z_r: number; // Затраты на текущий ремонт Зр, у.е./год
    Z_tek: number; // Общие эксплуатационные затраты Зтек, у.е./год
    E_o: number; // Общий эколого-экономический эффект Эо, у.е./год
    E_h: number; // Хозрасчётный экономический эффект Эх, у.е./год
    paybackYears: number | null; // Срок окупаемости Ток = Зкап / Эо
    isEconomicallyEffective: boolean;
  };
  normativeWarnings: NormativeCheckItem[];
  summary: {
    totalCompliance: boolean;
    dominantLabel: string;
    C_actual: number;
    C_pdk: number;
    KOP: number;
    hazardCategory: 'I' | 'II' | 'III' | 'IV';
    E_h: number;
  };
  // Совместимость со старыми ссылками в Header/ReportPreview/Tests
  internalConditions: {
    t_v: number;
    exploitationConditions: string;
    buildingTypeId: string;
  };
}

function roundTo(n: number, decimals = 4): number {
  const f = 10 ** decimals;
  return Math.round((n + Number.EPSILON) * f) / f;
}

function computeFParamM(f: number, v_m: number, flueGasTemp: number, t_v: number): number {
  const deltaT = Math.max(1, flueGasTemp - t_v);
  if (f < 100) {
    return 1 / (0.67 + 0.1 * Math.sqrt(Math.max(0, f)) + 0.34 * Math.cbrt(Math.max(0, f)));
  }
  // Для холодных выбросов (f >= 100), ф. 6.44
  const fe = 800 * (v_m ** 3) / Math.max(1, deltaT);
  void fe;
  return 1.47 / Math.cbrt(Math.max(1, f));
}

function computeNCoef(v_m: number, f: number): number {
  if (f >= 100) {
    // Предельный случай по ОНД-86
    if (v_m >= 2) return 1.0;
    if (v_m >= 0.5) return 0.532 * v_m * v_m - 2.13 * v_m + 3.13;
    return 4.4 * v_m;
  }
  if (v_m >= 2.0) return 1.0;
  if (v_m >= 0.5) return 0.532 * v_m * v_m - 2.13 * v_m + 3.13;
  return 4.4 * v_m;
}

function computeS1(xRatio: number, F?: number): number {
  if (xRatio <= 1) {
    return 3 * xRatio ** 4 - 8 * xRatio ** 3 + 6 * xRatio ** 2;
  }
  if (xRatio <= 8) {
    return 1.13 / (0.13 * xRatio ** 2 + 1);
  }
  if ((F ?? 1) <= 1.5) {
    return xRatio / (3.58 * xRatio ** 2 - 35.2 * xRatio + 120);
  }
  return 1 / (0.1 * xRatio ** 2 + 2.47 * xRatio - 17.8);
}

function computeS2(ty: number): number {
  return 1 / (1 + 5 * ty + 12.8 * ty ** 2 + 17 * ty ** 3 + 45.1 * ty ** 4) ** 2;
}

function computeUm(v_m: number, f: number): number {
  if (v_m <= 0.5) return 0.5;
  if (v_m <= 2.0) return v_m;
  return v_m * (1 + 0.12 * Math.sqrt(Math.max(0, f)));
}

function computeDCoef(v_m: number, f: number): number {
  if (v_m <= 0.5) {
    return 2.48 * (1 + 0.28 * Math.cbrt(Math.max(0, f)));
  }
  if (v_m <= 2.0) {
    return 4.95 * (1 + 0.28 * Math.cbrt(Math.max(0, f)));
  }
  return 7 * Math.sqrt(v_m) * (1 + 0.28 * Math.cbrt(Math.max(0, f)));
}

export function calculateCoursework(cipher: DecodedCipher): FullCourseworkCalculation {
  const ov = cipher.overrides || {};
  const econOv = ov.economicsOverrides || {};

  // 1. Город и климат
  const allCities = getAllCitiesMap();
  const baseCity =
    allCities[cipher.cityCode] ?? ov.customCityData ?? CITIES_DATA[DEFAULT_CITY_ID];
  const windRose: WindRose = { ...baseCity.windRose, ...(ov.windRoseOverride || {}) };
  const windRoseSum = WIND_DIRECTION_ORDER.reduce((acc, dir) => acc + (windRose[dir] || 0), 0);

  const city: EcologyCityData = {
    ...baseCity,
    A: ov.cityA ?? baseCity.A,
    t_v: ov.cityTv ?? baseCity.t_v,
    u_avg: ov.cityUavg ?? baseCity.u_avg,
    eta_p: ov.cityEtaP ?? baseCity.eta_p,
    windRose,
  };

  // 2. Топливо, топка, золоуловитель
  const baseFuel = FUELS_CATALOG[cipher.wallCode] ?? FUELS_CATALOG[DEFAULT_FUEL_ID];
  const fuel: FuelSpec = {
    ...baseFuel,
    Wp: ov.fuelWp ?? baseFuel.Wp,
    Ap: ov.fuelAp ?? baseFuel.Ap,
    Sp: ov.fuelSp ?? baseFuel.Sp,
    Qnp: ov.fuelQnp ?? baseFuel.Qnp,
    Lg0: ov.fuelLg0 ?? baseFuel.Lg0,
  };

  const baseFurnace = FURNACES_CATALOG[cipher.roofCode] ?? FURNACES_CATALOG[DEFAULT_FURNACE_ID];
  const furnace: FurnaceSpec = {
    ...baseFurnace,
    f: ov.furnaceF ?? baseFurnace.f,
    alpha: ov.furnaceAlpha ?? baseFurnace.alpha,
    q3: ov.furnaceQ3 ?? baseFurnace.q3,
    q4: ov.furnaceQ4 ?? baseFurnace.q4,
    R: ov.furnaceR ?? baseFurnace.R,
    etaSO2_furnace: ov.furnaceEtaSO2 ?? baseFurnace.etaSO2_furnace,
    beta: ov.furnaceBeta ?? baseFurnace.beta,
  };

  const baseCollector =
    COLLECTORS_CATALOG[cipher.basementCode] ?? COLLECTORS_CATALOG[DEFAULT_COLLECTOR_ID];
  const collector: AshCollectorSpec = {
    ...baseCollector,
    etaAsh: ov.collectorEtaAsh ?? econOv.collectorEtaAsh ?? baseCollector.etaAsh,
    etaSO2_collector:
      ov.collectorEtaSO2 ?? econOv.collectorEtaSO2 ?? baseCollector.etaSO2_collector,
    deltaP: econOv.collectorDeltaP ?? ov.collectorDeltaP ?? baseCollector.deltaP,
    capitalCost:
      econOv.collectorCapitalCost ?? ov.collectorCapitalCost ?? baseCollector.capitalCost,
  };

  // 3. Объектные параметры
  const fuelAnnual = Math.max(1, ov.fuelAnnual ?? 1540);
  const operatingHours = Math.max(10, ov.operatingHours ?? 1600);
  const stackHeight = Math.max(5, ov.stackHeight ?? (cipher.floorsCount || 27));
  const gasVelocity = Math.max(0.5, ov.gasVelocity ?? 5.7);
  const flueGasTemp = Math.max(city.t_v + 5, ov.flueGasTemp ?? 480);
  const controlPointX = Math.max(10, ov.controlPointX ?? 1210);
  const controlPointY = Math.max(0, ov.controlPointY ?? 297);
  const controlPointDirection: WindDirection = ov.controlPointDirection ?? 'NE';
  const windSpeedMode: 'u_m' | 'u_avg' = ov.windSpeedMode ?? 'u_m';
  const backgroundFraction = Math.max(0, Math.min(0.95, ov.backgroundFraction ?? 0.1));

  // ==================== РАЗДЕЛ 3: ВЫБРОСЫ ЗВ ====================
  // Для газа топливо Bт задается в тыс. м³/год → Bс в дм³/с (эквивалентно л/с, 10³ дм³ = 1 м³)
  const B_sec = (fuelAnnual * 1e6) / (operatingHours * 3600); // г/с (или дм³/с для газа)
  const B_hour = (fuelAnnual * 1e3) / operatingHours; // кг/ч (или м³/ч для газа)
  const factorAnnual = (operatingHours * 3600) / 1e6; // перевод г/с -> т/год

  const Q_p_kW = fuel.Qnp * B_sec; // кВт
  const Q_p_MW = Q_p_kW / 1000;

  // Зола (твёрдые частицы): Mтв = Bс · Ap · f · (1 - ηз)
  const fAshEffective = fuel.isGas ? 0 : furnace.f;
  const M_ash_noCleanup = fuel.isGas ? 0 : B_sec * fuel.Ap * fAshEffective;
  const M_ash_gs = M_ash_noCleanup * (1 - collector.etaAsh);

  // Диоксид серы SO2: M_SO2 = 0.02 · Bс · Sp · (1 - η'SO2) · (1 - η''SO2)
  const gasDensityFactor = fuel.isGas ? fuel.density ?? 0.73 : 1.0;
  const B_sec_mass = B_sec * gasDensityFactor;
  const M_so2_noCleanup =
    0.02 * B_sec_mass * fuel.Sp * (1 - furnace.etaSO2_furnace);
  const M_so2_gs = M_so2_noCleanup * (1 - collector.etaSO2_collector);

  // Оксид углерода CO: Cco = q3 · R · Qнр (кг/т); M_CO = 0.001 · Bс · Cco · (1 - q4/100)
  const C_CO_kgPerT = furnace.q3 * furnace.R * fuel.Qnp;
  const M_co_gs = 0.001 * B_sec * C_CO_kgPerT * (1 - furnace.q4 / 100);

  // Диоксид азота NO2: K_NO2 по рис. 6.2
  const K_NO2 = ov.kNo2Override ?? interpolateKNo2(fuel.kNo2Curve, Q_p_MW);
  const M_no2_gs = 0.001 * B_sec * fuel.Qnp * K_NO2 * (1 - furnace.beta);

  // Пятиокись ванадия V2O5 (только для мазута с S >= 0.4%)
  const includeV2O5 = Boolean(fuel.isLiquid && fuel.Sp >= 0.4);
  const q_V2O5_gPerT = includeV2O5 ? Math.max(0, 95.4 * fuel.Sp - 31.6) : 0;
  const M_v2o5_noCleanup = includeV2O5 ? (B_sec * q_V2O5_gPerT) / 1e6 : 0;
  const M_v2o5_gs = M_v2o5_noCleanup * (1 - collector.etaAsh * 0.5);

  // ==================== РАЗДЕЛ 4: ДЫМОВЫЕ ГАЗЫ И ОНД-86 ====================
  const L_d =
    furnace.alpha *
    fuel.Lg0 *
    ((273 + flueGasTemp) / 293) *
    B_sec *
    1e-3; // м³/с
  const L_d_annual = L_d * 3600 * operatingHours; // м³/год

  const D_stack = Math.sqrt((4 * L_d) / (Math.PI * gasVelocity));
  const deltaT = Math.max(1, flueGasTemp - city.t_v);
  const f_param = (1000 * gasVelocity * gasVelocity * D_stack) / (stackHeight * stackHeight * deltaT);
  const v_m = 0.65 * Math.cbrt((L_d * deltaT) / stackHeight);
  const m_coef = computeFParamM(f_param, v_m, flueGasTemp, city.t_v);
  const n_coef = computeNCoef(v_m, f_param);

  // Формируем показатели по каждому веществу
  const etaAshPercent = collector.etaAsh * 100;
  const defaultAshF = etaAshPercent >= 90 ? 2.0 : etaAshPercent >= 75 ? 2.5 : 3.0;

  const rawPollutantInputs: Array<{
    id: PollutantStandard['id'];
    M_gs: number;
    M_gs_noCleanup: number;
    defaultF: number;
  }> = [
    {
      id: 'ash',
      M_gs: M_ash_gs,
      M_gs_noCleanup: M_ash_noCleanup,
      defaultF: defaultAshF,
    },
    {
      id: 'so2',
      M_gs: M_so2_gs,
      M_gs_noCleanup: M_so2_noCleanup,
      defaultF: 1.0,
    },
    {
      id: 'co',
      M_gs: M_co_gs,
      M_gs_noCleanup: M_co_gs,
      defaultF: 1.0,
    },
    {
      id: 'no2',
      M_gs: M_no2_gs,
      M_gs_noCleanup: M_no2_gs,
      defaultF: 1.0,
    },
  ];

  if (includeV2O5 && M_v2o5_gs > 0) {
    rawPollutantInputs.push({
      id: 'v2o5',
      M_gs: M_v2o5_gs,
      M_gs_noCleanup: M_v2o5_noCleanup,
      defaultF: 2.0,
    });
  }

  const denominatorBase = city.A * m_coef * n_coef * city.eta_p;
  const numeratorBase = stackHeight * stackHeight * Math.cbrt(L_d * deltaT);
  const K_p_gas = denominatorBase > 0 ? numeratorBase / denominatorBase : 0;

  const pollutants: PollutantEmissionResult[] = rawPollutantInputs.map((item) => {
    const std = POLLUTANTS_STANDARDS[item.id];
    const pdkMr = ov.pdkMrOverrides?.[item.id] ?? std.pdkMr;
    const pdkSs = ov.pdkSsOverrides?.[item.id] ?? std.pdkSs;
    const cBackground = ov.cBackgroundOverrides?.[item.id] ?? pdkMr * backgroundFraction;
    const F = ov.fFactorOverrides?.[item.id] ?? item.defaultF;

    const M_tpy = item.M_gs * factorAnnual;
    const M_tpy_noCleanup = item.M_gs_noCleanup * factorAnnual;
    const C_gm3 = L_d > 0 ? item.M_gs / L_d : 0;
    const C_mgm3 = C_gm3 * 1000;

    const L_pi = pdkMr > 0 ? (1000 * item.M_gs) / pdkMr : 0;
    const R_i = pdkMr > 0 ? (D_stack / (stackHeight + D_stack)) * (C_mgm3 / pdkMr) : 0;
    const Pi_i = L_pi * R_i;

    const ndv_gs =
      denominatorBase * F > 0
        ? (Math.max(0, pdkMr - cBackground) * numeratorBase) / (denominatorBase * F)
        : 0;
    const ndv_tpy = ndv_gs * factorAnnual;
    const C_ndv_gm3 = L_d > 0 ? ndv_gs / L_d : 0;
    const excess_tpy = Math.max(0, M_tpy - ndv_tpy);
    const isNdvCompliant = M_tpy <= ndv_tpy + 1e-6;

    const ratioKop = pdkSs > 0 ? M_tpy / pdkSs : 0;
    const kopTerm = ratioKop > 1 ? Math.pow(ratioKop, std.alphaKop) : 0;

    return {
      id: item.id,
      name: std.name,
      formula: std.formula,
      hazardClass: std.hazardClass,
      pdkMr,
      pdkSs,
      cBackground,
      F,
      M_gs: item.M_gs,
      M_tpy,
      M_gs_noCleanup: item.M_gs_noCleanup,
      M_tpy_noCleanup,
      C_gm3,
      C_mgm3,
      L_pi,
      R_i,
      Pi_i,
      ndv_gs,
      ndv_tpy,
      C_ndv_gm3,
      excess_tpy,
      isNdvCompliant,
      kopTerm,
    };
  });

  // Группа суммации №7 (NO2 + SO2, приведение к NO2)
  const no2Row = pollutants.find((p) => p.id === 'no2')!;
  const so2Row = pollutants.find((p) => p.id === 'so2')!;
  const group7Ratio = no2Row.pdkMr / so2Row.pdkMr; // 0.085 / 0.500 = 0.17
  const C_p_gm3 = no2Row.C_gm3 + so2Row.C_gm3 * group7Ratio;
  const C_p_mgm3 = C_p_gm3 * 1000;
  const M_p_gs = no2Row.M_gs + so2Row.M_gs * group7Ratio;
  const M_p_tpy = M_p_gs * factorAnnual;
  const L_p_g7 = (1000 * M_p_gs) / no2Row.pdkMr;
  const R_p_g7 = (D_stack / (stackHeight + D_stack)) * (C_p_mgm3 / no2Row.pdkMr);
  const Pi_p_g7 = L_p_g7 * R_p_g7;
  const ndv_g7_gs = no2Row.ndv_gs;
  const ndv_g7_tpy = no2Row.ndv_tpy;
  const C_ndv_g7_gm3 = L_d > 0 ? ndv_g7_gs / L_d : 0;

  const group7: SummationGroup7Result = {
    name: 'Группа суммации №7 (NO₂ + SO₂ → приведено к NO₂)',
    C_p_gm3,
    C_p_mgm3,
    M_p_gs,
    M_p_tpy,
    pdkMr: no2Row.pdkMr,
    cBackground: no2Row.cBackground,
    L_p: L_p_g7,
    R_p: R_p_g7,
    Pi_p: Pi_p_g7,
    ndv_gs: ndv_g7_gs,
    ndv_tpy: ndv_g7_tpy,
    C_ndv_gm3: C_ndv_g7_gm3,
    isNdvCompliant: M_p_gs <= ndv_g7_gs + 1e-6,
  };

  // Определение ведущего фактора загрязнения (сравниваем Гр.7 и одиночные ЗВ кроме отдельных NO2/SO2)
  const dominantCandidates = [
    {
      id: 'group7',
      name: group7.name,
      formula: 'NO₂ + SO₂ (Гр. №7)',
      Pi: group7.Pi_p,
      M_gs: group7.M_p_gs,
      pdkMr: group7.pdkMr,
      cBackground: group7.cBackground,
      F: 1.0,
    },
    ...pollutants
      .filter((p) => p.id !== 'no2' && p.id !== 'so2')
      .map((p) => ({
        id: p.id,
        name: p.name,
        formula: p.formula,
        Pi: p.Pi_i,
        M_gs: p.M_gs,
        pdkMr: p.pdkMr,
        cBackground: p.cBackground,
        F: p.F,
      })),
  ];

  const dominant = dominantCandidates.reduce((best, cur) => (cur.Pi > best.Pi ? cur : best));

  // ==================== РАЗДЕЛ 5: КОП, СЗЗ И ОНД-86 ====================
  const KOP = pollutants.reduce((sum, p) => sum + p.kopTerm, 0);
  const hazardCategoryNum: 1 | 2 | 3 | 4 =
    KOP > 1e6 ? 1 : KOP > 1e4 ? 2 : KOP > 1e3 ? 3 : 4;
  const hazardCategory: 'I' | 'II' | 'III' | 'IV' =
    hazardCategoryNum === 1 ? 'I' : hazardCategoryNum === 2 ? 'II' : hazardCategoryNum === 3 ? 'III' : 'IV';
  const l0 =
    hazardCategoryNum === 1
      ? 1000
      : hazardCategoryNum === 2
      ? 500
      : hazardCategoryNum === 3
      ? 300
      : 100;

  const P0_percent = 12.5;
  const szzRose: SzzRhombItem[] = WIND_DIRECTION_ORDER.map((dir) => {
    // Повторяемость розы ветров показывает, ОТКУДА дует ветер,
    // поэтому санитарно-защитную зону откладываем на ПРОТИВОПОЛОЖНЫЙ румб (куда сносится факел).
    const windSourceDirection = OPPOSITE_DIRECTION[dir];
    const windSourceLabel = WIND_DIRECTION_LABELS[windSourceDirection];
    const P_percent = windRose[windSourceDirection] ?? P0_percent;
    const l_p = l0 * (P_percent / P0_percent);
    const l_adopted = Math.max(l0, l_p);
    return {
      direction: dir,
      label: WIND_DIRECTION_LABELS[dir],
      windSourceDirection,
      windSourceLabel,
      P_percent,
      P0_percent,
      l0,
      l_p,
      l_adopted,
    };
  });
  const szzMax = Math.max(...szzRose.map((s) => s.l_adopted));

  const u_m = computeUm(v_m, f_param);
  const d_coef = computeDCoef(v_m, f_param);
  const X_m = ((5 - dominant.F) / 4) * d_coef * stackHeight;
  const C_m =
    numeratorBase > 0
      ? (city.A * dominant.M_gs * dominant.F * m_coef * n_coef * city.eta_p) / numeratorBase
      : 0;
  const C_m_withBg = C_m + dominant.cBackground;
  const isCmCompliant = C_m_withBg <= dominant.pdkMr + 1e-6;

  const xRatio = X_m > 0 ? controlPointX / X_m : 0;
  const S1 = computeS1(xRatio, dominant.F);
  const C_x = S1 * C_m;

  const u_used_for_Cy =
    windSpeedMode === 'u_m' ? Math.min(5, u_m) : Math.min(5, city.u_avg);
  const t_y = controlPointX > 0 ? (u_used_for_Cy * controlPointY * controlPointY) / (controlPointX * controlPointX) : 0;
  const S2 = computeS2(t_y);
  const C_y = S2 * C_x;
  const C_actual = C_y + dominant.cBackground;
  const isPointCompliant = C_actual <= dominant.pdkMr + 1e-6;
  const pdkRatioPercent = dominant.pdkMr > 0 ? (C_actual / dominant.pdkMr) * 100 : 0;

  // Полный расчёт приземных концентраций в точке (X; Y) для всех ЗВ и группы суммации №7 (табл. 5.3)
  const computePointDispersionFor = (params: {
    id: string;
    name: string;
    formula: string;
    F: number;
    M_gs: number;
    pdkMr: number;
    cBackground: number;
  }): PointDispersionItem => {
    const xm = ((5 - params.F) / 4) * d_coef * stackHeight;
    const cm =
      numeratorBase > 0
        ? (city.A * params.M_gs * params.F * m_coef * n_coef * city.eta_p) / numeratorBase
        : 0;
    const cmWithBg = cm + params.cBackground;
    const xr = xm > 0 ? controlPointX / xm : 0;
    const s1 = computeS1(xr, params.F);
    const cx = s1 * cm;
    const cy = S2 * cx;
    const cActual = cy + params.cBackground;
    const pdkPct = params.pdkMr > 0 ? (cActual / params.pdkMr) * 100 : 0;
    return {
      id: params.id,
      name: params.name,
      formula: params.formula,
      F: params.F,
      M_gs: params.M_gs,
      pdkMr: params.pdkMr,
      cBackground: params.cBackground,
      X_m: xm,
      C_m: cm,
      C_m_withBg: cmWithBg,
      xRatio: xr,
      S1: s1,
      C_x: cx,
      C_y: cy,
      C_actual: cActual,
      pdkRatioPercent: pdkPct,
      isCmCompliant: cmWithBg <= params.pdkMr + 1e-6,
      isPointCompliant: cActual <= params.pdkMr + 1e-6,
      isDominant: params.id === dominant.id,
    };
  };

  const pointConcentrations: PointDispersionItem[] = [
    ...pollutants.map((p) =>
      computePointDispersionFor({
        id: p.id,
        name: p.name,
        formula: p.formula,
        F: p.F,
        M_gs: p.M_gs,
        pdkMr: p.pdkMr,
        cBackground: p.cBackground,
      })
    ),
    computePointDispersionFor({
      id: 'group7',
      name: 'Группа суммации (NO₂ + SO₂)',
      formula: 'NO₂ + SO₂ (Гр. №7)',
      F: 1.0,
      M_gs: group7.M_p_gs,
      pdkMr: group7.pdkMr,
      cBackground: group7.cBackground,
    }),
  ];

  // Оценка минимальной достаточной высоты трубы, если Cm + Cф > ПДКмр
  let recommendedH = stackHeight;
  if (!isCmCompliant && dominant.pdkMr > dominant.cBackground) {
    const allowedCm = dominant.pdkMr - dominant.cBackground;
    const ratio = C_m / allowedCm;
    recommendedH = Math.ceil(stackHeight * Math.pow(ratio, 3 / 7));
  }

  // Профили для графиков
  const maxPlotX = Math.max(2500, Math.ceil((controlPointX * 1.35) / 500) * 500);
  const axialCurve: DispersionCurvePoint[] = [];
  const stepsX = 60;
  for (let i = 0; i <= stepsX; i++) {
    const x = Math.round((maxPlotX * i) / stepsX);
    const xr = X_m > 0 ? x / X_m : 0;
    const s1 = computeS1(xr, dominant.F);
    const cx = s1 * C_m;
    axialCurve.push({
      x,
      xRatio: xr,
      S1: s1,
      Cx: cx,
      CxWithBg: cx + dominant.cBackground,
    });
  }

  const maxPlotY = Math.max(500, Math.ceil((controlPointY * 1.6) / 100) * 100);
  const transverseCurve: TransverseCurvePoint[] = [];
  const stepsY = 48;
  for (let i = -stepsY / 2; i <= stepsY / 2; i++) {
    const y = Math.round((maxPlotY * i) / (stepsY / 2));
    const ty = controlPointX > 0 ? (u_used_for_Cy * y * y) / (controlPointX * controlPointX) : 0;
    const s2 = computeS2(ty);
    const cy = s2 * C_x;
    transverseCurve.push({
      y,
      ty,
      S2: s2,
      Cy: cy,
      Ctotal: cy + dominant.cBackground,
    });
  }

  // ==================== РАЗДЕЛ 6: ЭКОНОМИЧЕСКИЙ УЩЕРБ ====================
  const gamma = econOv.gamma ?? 2.4;
  const delta = econOv.delta ?? 0.4;
  const zonePreset =
    TERRITORY_ZONES.find((z) => z.id === econOv.zoneId) ??
    TERRITORY_ZONES.find((z) => Math.abs(z.delta - delta) < 0.05) ??
    TERRITORY_ZONES[0];
  const phi = 1 + deltaT / 75;
  const computedFDamage = 100 / (100 + phi * stackHeight);
  const fDamage = econOv.fDamageOverride ?? computedFDamage;
  const fSolid = econOv.fSolid ?? fDamage;
  const fGas = econOv.fGas ?? fDamage;
  const penaltyMultiplier = econOv.penaltyMultiplier ?? 15;

  const econRows: EconomicPollutantRow[] = pollutants.map((p) => {
    const std = POLLUTANTS_STANDARDS[p.id];
    const Ai = econOv.aggressivenessAi?.[p.id] ?? std.Ai;
    const taxRate = econOv.taxRates?.[p.id] ?? std.taxRate;
    const isSolid = p.id === 'ash' || p.id === 'v2o5';
    const f_dispersal = isSolid ? fSolid : fGas;

    const M_reduced_noCleanup = p.M_tpy_noCleanup * Ai;
    const M_reduced_actual = p.M_tpy * Ai;

    const damage_noCleanup = gamma * delta * f_dispersal * M_reduced_noCleanup;
    const damage_actual = gamma * delta * f_dispersal * M_reduced_actual;

    const tax_noCleanup = p.M_tpy_noCleanup * taxRate;
    const tax_actual = p.M_tpy * taxRate;

    const excessNoCleanup = Math.max(0, p.M_tpy_noCleanup - p.ndv_tpy);
    const fine_noCleanup = penaltyMultiplier * excessNoCleanup * taxRate;
    const fine_actual = penaltyMultiplier * p.excess_tpy * taxRate;

    return {
      id: p.id,
      name: p.name,
      formula: p.formula,
      hazardClass: p.hazardClass,
      M_tpy_noCleanup: p.M_tpy_noCleanup,
      M_tpy_actual: p.M_tpy,
      ndv_tpy: p.ndv_tpy,
      excess_tpy: p.excess_tpy,
      Ai,
      f_dispersal,
      taxRate,
      M_reduced_noCleanup,
      M_reduced_actual,
      damage_noCleanup,
      damage_actual,
      tax_noCleanup,
      tax_actual,
      fine_noCleanup,
      fine_actual,
      totalDamage_noCleanup: damage_noCleanup + tax_noCleanup + fine_noCleanup,
      totalDamage_actual: damage_actual + tax_actual + fine_actual,
    };
  });

  const sumDamage_noCleanup = econRows.reduce((s, r) => s + r.damage_noCleanup, 0);
  const sumDamage_actual = econRows.reduce((s, r) => s + r.damage_actual, 0);
  const sumTaxes_noCleanup = econRows.reduce((s, r) => s + r.tax_noCleanup, 0);
  const sumTaxes_actual = econRows.reduce((s, r) => s + r.tax_actual, 0);
  const sumFines_noCleanup = econRows.reduce((s, r) => s + r.fine_noCleanup, 0);
  const sumFines_actual = econRows.reduce((s, r) => s + r.fine_actual, 0);
  const sumTotalDamage_noCleanup = econRows.reduce((s, r) => s + r.totalDamage_noCleanup, 0);
  const sumTotalDamage_actual = econRows.reduce((s, r) => s + r.totalDamage_actual, 0);
  const preventedDamage = Math.max(0, sumTotalDamage_noCleanup - sumTotalDamage_actual);
  const totalReducedMass_noCleanup = econRows.reduce((s, r) => s + r.M_reduced_noCleanup, 0);
  const totalReducedMass_actual = econRows.reduce((s, r) => s + r.M_reduced_actual, 0);

  // ==================== РАЗДЕЛ 7: ЭКОНОМИЧЕСКАЯ ЭФФЕКТИВНОСТЬ ====================
  const electricityPrice = econOv.electricityPrice ?? 0.08;
  const kFanReserve = econOv.kFanReserve ?? 1.2;
  const amortizationRate = econOv.amortizationRate ?? 0.027;
  const repairRate = econOv.repairRate ?? 0.0333;
  const normEfficiency = econOv.normEfficiency ?? 0.12;

  const N_u_kW = (L_d * collector.deltaP * kFanReserve) / 1000;
  const N_g_kWh = N_u_kW * operatingHours;
  const Z_cap = collector.capitalCost;
  const Z_e = N_g_kWh * electricityPrice;
  const Z_a = amortizationRate * Z_cap;
  const Z_r = repairRate * Z_cap;
  const Z_tek = Z_e + Z_a + Z_r;
  const E_o = preventedDamage - Z_tek;
  const E_h = E_o - Z_cap * normEfficiency;
  const paybackYears = Z_cap > 0 && E_o > 0 ? Z_cap / E_o : null;

  // ==================== ПРОВЕРКА НОРМАТИВНЫХ ТРЕБОВАНИЙ ====================
  const normativeWarnings: NormativeCheckItem[] = [];

  for (const p of pollutants) {
    if (!p.isNdvCompliant) {
      normativeWarnings.push({
        id: `ndv-${p.id}`,
        tabId: 'analysis',
        title: `Превышение НДВ по веществу ${p.formula}`,
        constructionCode: p.formula,
        normReference: 'ОНД-86 / Табл. 4.1',
        isFullyCompliant: false,
        isRCompliant: false,
        R_actual: p.M_tpy,
        R_required: p.ndv_tpy,
        deficit: p.M_tpy - p.ndv_tpy,
        warningMessage: `Фактический годовой выброс ${p.M_tpy.toFixed(2)} т/год превышает норматив НДВ' = ${p.ndv_tpy.toFixed(2)} т/год (начисляется 15-кратный штраф).`,
        recommendation:
          p.id === 'ash'
            ? 'Увеличьте КПД золоуловителя (например, выберите батарейный циклон или электрофильтр) либо увеличьте высоту трубы H.'
            : 'Увеличьте высоту дымовой трубы H или рассмотрите топливо с меньшим содержанием серы/золы.',
      });
    }
  }

  if (!group7.isNdvCompliant) {
    normativeWarnings.push({
      id: 'ndv-group7',
      tabId: 'analysis',
      title: 'Превышение НДВ по группе суммации №7 (NO₂ + SO₂)',
      constructionCode: 'Гр. №7',
      normReference: 'ОНД-86 (эффект суммации)',
      isFullyCompliant: false,
      isRCompliant: false,
      R_actual: group7.M_p_gs,
      R_required: group7.ndv_gs,
      deficit: group7.M_p_gs - group7.ndv_gs,
      warningMessage: `Приведённый выброс Mп = ${group7.M_p_gs.toFixed(3)} г/с > НДВ = ${group7.ndv_gs.toFixed(3)} г/с.`,
      recommendation: `Увеличьте высоту дымовой трубы до ~${recommendedH} м или скорость выхода газов w₀.`,
    });
  }

  if (!isCmCompliant) {
    normativeWarnings.push({
      id: 'ond86-cm',
      tabId: 'dispersion',
      title: `Превышение максимальной приземной концентрации (${dominant.formula})`,
      constructionCode: 'Cм + Cф',
      normReference: 'ОНД-86 п. 2.1',
      isFullyCompliant: false,
      isRCompliant: false,
      R_actual: C_m_withBg,
      R_required: dominant.pdkMr,
      deficit: C_m_withBg - dominant.pdkMr,
      warningMessage: `Cм + Cф = ${C_m_withBg.toFixed(4)} мг/м³ > ПДКмр = ${dominant.pdkMr.toFixed(3)} мг/м³ на расстоянии Xм = ${X_m.toFixed(1)} м.`,
      recommendation: `Увеличьте высоту трубы H не менее чем до ${recommendedH} м.`,
    });
  }

  if (!isPointCompliant) {
    normativeWarnings.push({
      id: 'ond86-point',
      tabId: 'dispersion',
      title: `Превышение ПДКмр в контрольной точке (${controlPointX}; ${controlPointY})`,
      constructionCode: 'Cдейств',
      normReference: 'ОНД-86 п. 2.8',
      isFullyCompliant: false,
      isRCompliant: false,
      R_actual: C_actual,
      R_required: dominant.pdkMr,
      deficit: C_actual - dominant.pdkMr,
      warningMessage: `Концентрация в контрольной точке Cдейств = ${C_actual.toFixed(4)} мг/м³ > ПДКмр = ${dominant.pdkMr.toFixed(3)} мг/м³.`,
      recommendation: 'Увеличьте высоту трубы H или вынесите контрольную точку за пределы СЗЗ.',
    });
  }

  if (Math.abs(windRoseSum - 100) > 0.5) {
    normativeWarnings.push({
      id: 'windrose-sum',
      tabId: 'dispersion',
      title: 'Сумма повторяемостей розы ветров не равна 100%',
      constructionCode: 'Роза ветров',
      normReference: 'СНиП 23-01-99*',
      isFullyCompliant: false,
      isRCompliant: false,
      R_actual: windRoseSum,
      R_required: 100,
      deficit: Math.abs(100 - windRoseSum),
      warningMessage: `Сумма по 8 румбам составляет ${windRoseSum.toFixed(1)}% вместо 100,0%.`,
      recommendation: 'Скорректируйте повторяемости ветра по румбам в настройках города.',
    });
  }

  const totalCompliance = normativeWarnings.length === 0;

  return {
    cipher,
    city,
    windRose,
    windRoseSum: roundTo(windRoseSum, 2),
    fuel,
    furnace,
    collector,
    currencyUnit: econOv.currencyUnit ?? 'u.e.',
    inputs: {
      fuelAnnual,
      operatingHours,
      stackHeight,
      gasVelocity,
      flueGasTemp,
      controlPointX,
      controlPointY,
      controlPointDirection,
      windSpeedMode,
      backgroundFraction,
    },
    section3: {
      B_sec,
      B_hour,
      Q_p_kW,
      Q_p_MW,
      C_CO_kgPerT,
      K_NO2,
      q_V2O5_gPerT,
      pollutants,
      totalM_gs: pollutants.reduce((s, p) => s + p.M_gs, 0),
      totalM_tpy: pollutants.reduce((s, p) => s + p.M_tpy, 0),
      totalM_noCleanup_gs: pollutants.reduce((s, p) => s + p.M_gs_noCleanup, 0),
      totalM_noCleanup_tpy: pollutants.reduce((s, p) => s + p.M_tpy_noCleanup, 0),
    },
    section4: {
      L_d,
      L_d_annual,
      D_stack,
      deltaT,
      f_param,
      v_m,
      m_coef,
      n_coef,
      K_p_gas,
      group7,
      dominant,
    },
    section5: {
      KOP,
      hazardCategory,
      hazardCategoryNum,
      l0,
      szzRose,
      szzMax,
      u_m,
      d_coef,
      X_m,
      C_m,
      C_m_withBg,
      isCmCompliant,
      xRatio,
      S1,
      C_x,
      u_used_for_Cy,
      t_y,
      S2,
      C_y,
      C_actual,
      isPointCompliant,
      pdkRatioPercent,
      recommendedH,
      pointConcentrations,
      axialCurve,
      transverseCurve,
    },
    section6: {
      gamma,
      delta,
      zoneName: zonePreset.name,
      phi,
      fDamage,
      fSolid,
      fGas,
      penaltyMultiplier,
      rows: econRows,
      sumDamage_noCleanup,
      sumDamage_actual,
      sumTaxes_noCleanup,
      sumTaxes_actual,
      sumFines_noCleanup,
      sumFines_actual,
      sumTotalDamage_noCleanup,
      sumTotalDamage_actual,
      preventedDamage,
      totalReducedMass_noCleanup,
      totalReducedMass_actual,
    },
    section7: {
      N_u_kW,
      N_g_kWh,
      electricityPrice,
      kFanReserve,
      amortizationRate,
      repairRate,
      normEfficiency,
      Z_cap,
      Z_e,
      Z_a,
      Z_r,
      Z_tek,
      E_o,
      E_h,
      paybackYears,
      isEconomicallyEffective: E_h > 0,
    },
    normativeWarnings,
    summary: {
      totalCompliance,
      dominantLabel: dominant.formula,
      C_actual,
      C_pdk: dominant.pdkMr,
      KOP,
      hazardCategory,
      E_h,
    },
    internalConditions: {
      t_v: city.t_v,
      exploitationConditions: `A=${city.A}`,
      buildingTypeId: cipher.buildingType || 'Котельная',
    },
  };
}
