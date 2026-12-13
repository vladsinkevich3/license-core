/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модель исходных данных и парсер шифра курсовой работы по дисциплине «Инженерная экология» (БНТУ)
 */

import {
  EcologyCityData,
  WindDirection,
  WindRose,
  getAllCitiesMap,
} from '../data/climate';
import {
  FUELS_CATALOG,
  FURNACES_CATALOG,
  COLLECTORS_CATALOG,
  DEFAULT_FUEL_ID,
  DEFAULT_FURNACE_ID,
  DEFAULT_COLLECTOR_ID,
  PollutantStandard,
} from '../data/ecologyCatalog';

export interface EcologyEconomicsOverrides {
  currencyUnit?: 'u.e.' | 'BYN'; // Единицы измерения экономики: 'BYN' или 'у.е.'
  gamma?: number; // Удельный экономический ущерб γ, у.е./усл.т (по умолч. 2.4)
  delta?: number; // Коэффициент относительной опасности территории δ (табл. 6.17, по умолч. 0.4)
  zoneId?: string;
  fSolid?: number; // Коэффициент характера рассеяния для твёрдых частиц fтв (при ручной переопр.)
  fGas?: number; // Коэффициент характера рассеяния для газов fгаз (при ручной переопр.)
  fDamageOverride?: number; // Ручное переопределение поправки f_ущ = 100 / (100 + φ·H)
  electricityPrice?: number; // Тариф на электроэнергию Сэ, у.е./(кВт·ч) (по умолч. 0.08)
  kFanReserve?: number; // Коэффициент запаса по мощности вентилятора k (по умолч. 1.2)
  amortizationRate?: number; // Норма амортизации αа (по умолч. 0.027)
  repairRate?: number; // Норма на текущий ремонт αр (по умолч. 0.0333)
  normEfficiency?: number; // Нормативный коэффициент экономической эффективности kн (по умолч. 0.12)
  penaltyMultiplier?: number; // Коэффициент кратности штрафа за сверхлимитный выброс (по умолч. 15)
  collectorEtaAsh?: number; // Переопределение ηз
  collectorEtaSO2?: number; // Переопределение η''SO2
  collectorDeltaP?: number; // Переопределение ΔP, Па
  collectorCapitalCost?: number; // Переопределение Зкап, у.е.
  taxRates?: Partial<Record<PollutantStandard['id'], number>>;
  aggressivenessAi?: Partial<Record<PollutantStandard['id'], number>>;
}

export interface CalculationOverrides {
  // Основные параметры котельной и источника выбросов
  fuelAnnual?: number; // Годовой расход топлива Bт, т/год (или тыс.м³/год для газа)
  operatingHours?: number; // Продолжительность работы котельной τ, ч/год
  stackHeight?: number; // Высота дымовой трубы H, м
  gasVelocity?: number; // Скорость выхода дымовых газов w₀, м/с
  flueGasTemp?: number; // Температура уходящих газов tд, °C
  controlPointX?: number; // Расстояние до контрольной точки X, м
  controlPointY?: number; // Поперечная координата контрольной точки Y, м
  controlPointDirection?: WindDirection; // Направление (румб) на контрольную точку
  windSpeedMode?: 'u_m' | 'u_avg'; // Скорость ветра для поперечного профиля Cy: опасная uм (ОНД-86) или среднегодовая uср

  // Климатические переопределения
  cityA?: number;
  cityTv?: number;
  cityUavg?: number;
  cityEtaP?: number;
  windRoseOverride?: Partial<WindRose>;
  customCityData?: EcologyCityData; // Снимок параметров пользовательского города (для переносимости между устройствами)
  backgroundFraction?: number; // Доля фоновой концентрации Cф / ПДКмр (по умолч. 0.10)
  cBackgroundOverrides?: Partial<Record<PollutantStandard['id'], number>>;

  // Переопределения характеристик топлива
  fuelWp?: number;
  fuelAp?: number;
  fuelSp?: number;
  fuelQnp?: number;
  fuelLg0?: number;

  // Переопределения топки и удельного выброса NO2
  furnaceF?: number;
  furnaceAlpha?: number;
  furnaceQ3?: number;
  furnaceQ4?: number;
  furnaceR?: number;
  furnaceEtaSO2?: number;
  furnaceBeta?: number;
  kNo2Override?: number;

  // Переопределения золоуловителя на уровне задания (или из раздела 6-7)
  collectorEtaAsh?: number;
  collectorEtaSO2?: number;
  collectorDeltaP?: number;
  collectorCapitalCost?: number;

  // Переопределения ПДКсс для КОП (табл. 6.15)
  pdkMrOverrides?: Partial<Record<PollutantStandard['id'], number>>;
  pdkSsOverrides?: Partial<Record<PollutantStandard['id'], number>>;
  fFactorOverrides?: Partial<Record<PollutantStandard['id'], number>>;

  // Параметры эколого-экономического обоснования (разделы 6–7, привязаны ко 2-му ключу)
  economicsOverrides?: EcologyEconomicsOverrides;
}

export interface DecodedCipher {
  rawCipher: string;
  buildingType: string; // Тип объекта ('Котельная', 'Промкотельная', 'ТЭЦ')
  cityCode: string; // Код города ('ХАБ', 'КЛГ', 'МНСК' и др.)
  floorsCount: number; // Округлённая высота дымовой трубы H (для совместимости ключевых полей)
  wallCode: string; // ID топлива из FUELS_CATALOG (напр. 'gorlovsky_dm')
  roofCode: string; // ID топки из FURNACES_CATALOG (напр. 'pneumo_grate')
  basementCode: string; // ID золоуловителя из COLLECTORS_CATALOG (напр. 'cyclone_cn15')
  insulationCode: string; // Код расхода топлива (напр. 'B1540')
  windowCode: string; // Код режима и трубы (напр. 'T1600-H27')
  gradebookLastDigit: number;
  studentName?: string;
  groupName?: string;
  reviewerName?: string;
  academicYear?: string;
  taskCipherCode?: string;
  overrides?: CalculationOverrides;
}

export const KHABAROVSK_DM_CIPHER: DecodedCipher = {
  rawCipher: 'Котельная – ХАБ – ДМ – ТПР – ЦН15 – η0.78 – B1540 – T1600-H27',
  buildingType: 'Котельная',
  cityCode: 'ХАБ',
  floorsCount: 27,
  wallCode: DEFAULT_FUEL_ID,
  roofCode: DEFAULT_FURNACE_ID,
  basementCode: DEFAULT_COLLECTOR_ID,
  insulationCode: 'B1540',
  windowCode: 'T1600-H27',
  gradebookLastDigit: 4,
  studentName: 'Синькевич Владислав Андреевич',
  groupName: '11004224',
  reviewerName: 'Золотарева Ирина Михайловна',
  academicYear: '2026',
  taskCipherCode: 'БНТУ.ФЭС.ИЭ.2026.01',
  overrides: {
    fuelAnnual: 1540,
    operatingHours: 1600,
    stackHeight: 27.0,
    gasVelocity: 5.7,
    flueGasTemp: 480,
    controlPointX: 1210,
    controlPointY: 297,
    controlPointDirection: 'NE',
    windSpeedMode: 'u_m',
    backgroundFraction: 0.10,
    economicsOverrides: {
      gamma: 2.4,
      delta: 0.4,
      zoneId: 'rural',
      electricityPrice: 0.08,
      kFanReserve: 1.2,
      amortizationRate: 0.027,
      repairRate: 0.0333,
      normEfficiency: 0.12,
      penaltyMultiplier: 15,
    },
  },
};

export const DEFAULT_CIPHER: DecodedCipher = KHABAROVSK_DM_CIPHER;
export const PDF_REFERENCE_CIPHER: DecodedCipher = KHABAROVSK_DM_CIPHER;

function buildCityLookupMaps(): {
  idByToken: Record<string, string>;
  sortedNameEntries: Array<[string, string]>;
} {
  const aliases: Array<[string, string]> = [
    ['ростов', 'РНД'],
    ['новгород', 'НВГ'],
    ['великийновгород', 'НВГ'],
    ['днепропетровск', 'ДНП'],
    ['кишинев', 'КИШ'],
    ['кишинёв', 'КИШ'],
    ['chisinau', 'КИШ'],
    ['орел', 'ОРЛ'],
    ['могилев', 'МГЛ'],
    ['береза', 'БРЗ'],
    ['рогачев', 'РГЧ'],
  ];
  const idByToken: Record<string, string> = {};
  const nameEntries: Array<[string, string]> = [];
  for (const [key, id] of aliases) {
    idByToken[key] = id;
    nameEntries.push([key, id]);
  }
  for (const [id, data] of Object.entries(getAllCitiesMap())) {
    const idLow = id.toLowerCase();
    idByToken[idLow] = id;
    const normName = data.name.toLowerCase().replace(/[\s\-]/g, '');
    const normNameNoYo = normName.replace(/ё/g, 'е');
    idByToken[normName] = id;
    idByToken[normNameNoYo] = id;
    nameEntries.push([normName, id]);
    if (normNameNoYo !== normName) {
      nameEntries.push([normNameNoYo, id]);
    }
    nameEntries.push([idLow, id]);
  }
  nameEntries.sort((a, b) => b[0].length - a[0].length);
  return { idByToken, sortedNameEntries: nameEntries };
}

const FUEL_CODE_TO_ID: Record<string, string> = {};
for (const f of Object.values(FUELS_CATALOG)) {
  FUEL_CODE_TO_ID[f.id.toLowerCase()] = f.id;
  FUEL_CODE_TO_ID[f.code.toLowerCase()] = f.id;
  FUEL_CODE_TO_ID[f.mark.toLowerCase()] = f.id;
  for (const part of f.mark.split(/[,/]+/)) {
    const cleaned = part.trim().toLowerCase();
    if (cleaned && !FUEL_CODE_TO_ID[cleaned]) {
      FUEL_CODE_TO_ID[cleaned] = f.id;
    }
  }
}
Object.assign(FUEL_CODE_TO_ID, {
  аш: 'donetsk_ash',
  асш: 'donetsk_ash',
  гконц: 'donetsk_gconc',
  гконцентрат: 'donetsk_gconc',
  б3: 'chelyabinsk_bz',
  бз: 'chelyabinsk_bz',
  дсш: 'kuznetsk_dr',
  гм: 'kuznetsk_gr',
  гсш: 'kuznetsk_gr',
  к2сш: 'karaganda_kssh',
  ксш: 'karaganda_kssh',
  к2: 'karaganda_k',
  осшлам: 'kuznetsk_osshlam',
  сс1ссм: 'kuznetsk_ss1ssm',
  др: 'donetsk_dr',
  гр: 'donetsk_gr',
  тр: 'donetsk_tr',
  кр: 'karaganda_kr',
  жр: 'donetsk_zhr',
  г6р: 'chelyabinsk_g6r',
});

const FURNACE_CODE_TO_ID: Record<string, string> = {};
for (const fn of Object.values(FURNACES_CATALOG)) {
  FURNACE_CODE_TO_ID[fn.id.toLowerCase()] = fn.id;
  FURNACE_CODE_TO_ID[fn.code.toLowerCase()] = fn.id;
}

const COLLECTOR_CODE_TO_ID: Record<string, string> = {};
for (const c of Object.values(COLLECTORS_CATALOG)) {
  COLLECTOR_CODE_TO_ID[c.id.toLowerCase()] = c.id;
  COLLECTOR_CODE_TO_ID[c.code.toLowerCase()] = c.id;
}

export function formatCipherString(c: DecodedCipher): string {
  const fuel = FUELS_CATALOG[c.wallCode]?.code ?? c.wallCode;
  const furnace = FURNACES_CATALOG[c.roofCode]?.code ?? c.roofCode;
  const baseCollector = COLLECTORS_CATALOG[c.basementCode];
  const collector = baseCollector?.code ?? c.basementCode;
  const etaAsh = Math.max(
    0,
    Math.min(0.999, c.overrides?.collectorEtaAsh ?? baseCollector?.etaAsh ?? 0)
  );
  const etaStr = Number(etaAsh.toFixed(3));
  const fuelAnnual = Math.round(c.overrides?.fuelAnnual ?? 1540);
  const hours = Math.round(c.overrides?.operatingHours ?? 1600);
  const height = Math.round(c.overrides?.stackHeight ?? c.floorsCount ?? 27);
  return `${c.buildingType || 'Котельная'} – ${c.cityCode} – ${fuel} – ${furnace} – ${collector} – η${etaStr} – B${fuelAnnual} – T${hours}-H${height}`;
}

export function parseTaskCipher(text: string): Partial<DecodedCipher> {
  const clean = text.replace(/[\n\r]/g, ' ').trim();
  const result: Partial<DecodedCipher> = {
    rawCipher: clean,
    overrides: {},
  };

  const upper = clean.toUpperCase();
  if (upper.includes('ТЭЦ')) {
    result.buildingType = 'ТЭЦ';
  } else if (upper.includes('ПРОМ')) {
    result.buildingType = 'Промкотельная';
  } else {
    result.buildingType = 'Котельная';
  }

  const { idByToken, sortedNameEntries } = buildCityLookupMaps();
  const tokens = clean.split(/[-–—,;\s()]+/).filter(Boolean);

  for (const tok of tokens) {
    const low = tok.toLowerCase();
    if (!result.cityCode && idByToken[low]) {
      result.cityCode = idByToken[low];
    }
    if (FUEL_CODE_TO_ID[low]) {
      result.wallCode = FUEL_CODE_TO_ID[low];
    }
    if (FURNACE_CODE_TO_ID[low]) {
      result.roofCode = FURNACE_CODE_TO_ID[low];
    }
    if (COLLECTOR_CODE_TO_ID[low]) {
      result.basementCode = COLLECTOR_CODE_TO_ID[low];
    }

    const etaMatch = tok.match(/^(?:ηз?|η_з|eta|кпд)=?(\d+(?:[.,]\d+)?)(%)?$/i);
    if (etaMatch) {
      const rawVal = parseFloat(etaMatch[1].replace(',', '.'));
      if (Number.isFinite(rawVal) && rawVal >= 0) {
        const hasPercent = Boolean(etaMatch[2]);
        const normalized = hasPercent || rawVal > 1 ? rawVal / 100 : rawVal;
        result.overrides!.collectorEtaAsh = Math.max(0, Math.min(0.999, normalized));
      }
    }

    const bMatch = tok.match(/^[BВ](\d+(?:[.,]\d+)?)$/i);
    if (bMatch) {
      const val = parseFloat(bMatch[1].replace(',', '.'));
      if (val > 0) {
        result.overrides!.fuelAnnual = val;
        result.insulationCode = `B${Math.round(val)}`;
      }
    }

    const tMatch = tok.match(/^[TТ](\d+)$/i);
    if (tMatch) {
      const val = parseInt(tMatch[1], 10);
      if (val >= 100 && val <= 8760) {
        result.overrides!.operatingHours = val;
      }
    }

    const hMatch = tok.match(/^[HН](\d+(?:[.,]\d+)?)$/i);
    if (hMatch) {
      const val = parseFloat(hMatch[1].replace(',', '.'));
      if (val >= 5 && val <= 250) {
        result.overrides!.stackHeight = val;
        result.floorsCount = Math.round(val);
      }
    }
  }

  if (!result.cityCode) {
    const normalizedText = clean.toLowerCase().replace(/[\s\-]/g, '');
    for (const [nameKey, id] of sortedNameEntries) {
      if (normalizedText.includes(nameKey)) {
        result.cityCode = id;
        break;
      }
    }
  }

  if (result.overrides && Object.keys(result.overrides).length === 0) {
    delete result.overrides;
  }

  return result;
}
