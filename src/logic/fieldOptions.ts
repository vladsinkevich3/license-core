/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Справочник выпадающих вариантов для полей расчётов (ТГУ, Теплофизика, Экология)
 * в интерфейсе администратора Центра управления лицензиями.
 */

export interface FieldOptionChoice {
  value: string;
  label: string;
}

export interface KnownFieldCatalogItem {
  key: string;
  label: string;
  defaultType: 'string' | 'number' | 'boolean';
  options?: FieldOptionChoice[];
}

export const TGU_FUEL_OPTIONS: FieldOptionChoice[] = [
  { value: '31', label: '31 — Природный газ (Саратов — Москва / Стандарт)' },
  { value: '32', label: '32 — Природный газ (Дашава — Киев)' },
  { value: '33', label: '33 — Природный газ (Бухара — Урал)' },
  { value: '34', label: '34 — Природный газ (Тюмень — Центр)' },
  { value: '35', label: '35 — Мазут М-40 (малосернистый)' },
  { value: '36', label: '36 — Мазут М-100 (высокосернистый)' },
  { value: '01', label: '01 — Каменный уголь Донецкий АШ' },
  { value: '02', label: '02 — Каменный уголь Донецкий Т' },
  { value: '04', label: '04 — Каменный уголь Кузнецкий Г' },
  { value: '12', label: '12 — Бурый уголь Подмосковный Б2' },
  { value: '15', label: '15 — Торф фрезерный' },
];

export const TGU_BOILER_OPTIONS: FieldOptionChoice[] = [
  { value: 'ДЕ-25-14 ГМ', label: 'ДЕ-25-14 ГМ (25 т/ч)' },
  { value: 'ДЕ-16-14 ГМ', label: 'ДЕ-16-14 ГМ (16 т/ч)' },
  { value: 'ДЕ-10-14 ГМ', label: 'ДЕ-10-14 ГМ (10 т/ч)' },
  { value: 'ДЕ-6,5-14 ГМ', label: 'ДЕ-6,5-14 ГМ (6,5 т/ч)' },
  { value: 'ДКВР-20-13', label: 'ДКВР-20-13 (20 т/ч)' },
  { value: 'ДКВР-10-13', label: 'ДКВР-10-13 (10 т/ч)' },
  { value: 'КВ-ГМ-10-150', label: 'КВ-ГМ-10-150 (11,63 МВт)' },
  { value: 'КВ-ГМ-20-150', label: 'КВ-ГМ-20-150 (23,26 МВт)' },
  { value: 'КВ-ГМ-30-150', label: 'КВ-ГМ-30-150 (34,89 МВт)' },
];

export const CITY_OPTIONS: FieldOptionChoice[] = [
  { value: 'Минск', label: 'Минск' },
  { value: 'Брест', label: 'Брест' },
  { value: 'Витебск', label: 'Витебск' },
  { value: 'Гомель', label: 'Гомель' },
  { value: 'Гродно', label: 'Гродно' },
  { value: 'Могилёв', label: 'Могилёв' },
  { value: 'Москва', label: 'Москва' },
  { value: 'Смоленск', label: 'Смоленск' },
];

export const BUILDING_TYPE_OPTIONS: FieldOptionChoice[] = [
  { value: 'Жилое', label: 'Жилое здание' },
  { value: 'Общественное', label: 'Общественное здание' },
  { value: 'Административное', label: 'Административное здание' },
  { value: 'Детский сад', label: 'Детский сад' },
  { value: 'Школа', label: 'Школа / учебный корпус' },
  { value: 'Производственное', label: 'Производственное здание' },
];

export const FIELD_VALUE_OPTIONS: Record<string, FieldOptionChoice[]> = {
  fuelCode: TGU_FUEL_OPTIONS,
  boilerId: TGU_BOILER_OPTIONS,
  loadRatio: [
    { value: '1', label: '1.0 (100% нагрузка)' },
    { value: '0.9', label: '0.9 (90% нагрузка)' },
    { value: '0.8', label: '0.8 (80% нагрузка)' },
    { value: '0.7', label: '0.7 (70% нагрузка)' },
    { value: '0.5', label: '0.5 (50% нагрузка)' },
  ],
  exitGasTempC: [
    { value: '120', label: '120 °C' },
    { value: '130', label: '130 °C' },
    { value: '140', label: '140 °C' },
    { value: '150', label: '150 °C' },
    { value: '160', label: '160 °C' },
    { value: '180', label: '180 °C' },
  ],
  economizerPipeLengthMm: [
    { value: '1500', label: '1500 мм' },
    { value: '2000', label: '2000 мм' },
    { value: '2500', label: '2500 мм' },
    { value: '3000', label: '3000 мм' },
  ],
  economizerPipesPerRow: [
    { value: '6', label: '6 труб' },
    { value: '8', label: '8 труб' },
    { value: '10', label: '10 труб' },
    { value: '12', label: '12 труб' },
    { value: '14', label: '14 труб' },
  ],
  cityCode: CITY_OPTIONS,
  buildingType: BUILDING_TYPE_OPTIONS,
  basementType: [
    { value: 'cold_basement', label: 'Холодный подвал' },
    { value: 'warm_basement', label: 'Тёплый подвал' },
    { value: 'technical_underground', label: 'Техподполье' },
  ],
  unlock: [
    { value: 'Снять фиксацию (разблокировать)', label: 'Снять фиксацию (разблокировать)' },
  ],
  unlockEconomics: [
    { value: 'Снять фиксацию раздела 6–7', label: 'Снять фиксацию раздела 6–7' },
  ],
};

export const KNOWN_SNAPSHOT_FIELDS: KnownFieldCatalogItem[] = [
  { key: 'rawCipher', label: 'Шифр задания целиком', defaultType: 'string' },
  { key: 'fuelCode', label: 'Шифр топлива (ТГУ)', defaultType: 'string', options: TGU_FUEL_OPTIONS },
  { key: 'boilerId', label: 'Марка котла (ТГУ)', defaultType: 'string', options: TGU_BOILER_OPTIONS },
  { key: 'loadRatio', label: 'Нагрузка котла β (ТГУ)', defaultType: 'number', options: FIELD_VALUE_OPTIONS.loadRatio },
  { key: 'exitGasTempC', label: 't уходящих газов θух °C (ТГУ)', defaultType: 'number', options: FIELD_VALUE_OPTIONS.exitGasTempC },
  { key: 'hotAirTempC', label: 't гор. воздуха °C (ТГУ)', defaultType: 'number' },
  { key: 'feedWaterTempC', label: 't питательной воды °C (ТГУ)', defaultType: 'number' },
  { key: 'blowdownPercent', label: 'Продувка % (ТГУ)', defaultType: 'number' },
  { key: 'economizerPipeLengthMm', label: 'Длина труб экономайзера мм (ТГУ)', defaultType: 'number', options: FIELD_VALUE_OPTIONS.economizerPipeLengthMm },
  { key: 'economizerPipesPerRow', label: 'Труб в ряду экономайзера (ТГУ)', defaultType: 'number', options: FIELD_VALUE_OPTIONS.economizerPipesPerRow },
  { key: 'cityCode', label: 'Город / климат', defaultType: 'string', options: CITY_OPTIONS },
  { key: 'buildingType', label: 'Тип здания', defaultType: 'string', options: BUILDING_TYPE_OPTIONS },
  { key: 'floors', label: 'Число этажей', defaultType: 'number' },
  { key: 'wallCode', label: 'Стена / топливо (wallCode)', defaultType: 'string' },
  { key: 'roofCode', label: 'Покрытие / котёл (roofCode)', defaultType: 'string' },
  { key: 'basementCode', label: 'Подвал / золоуловитель', defaultType: 'string' },
  { key: 'insulationCode', label: 'Утеплитель', defaultType: 'string' },
  { key: 'windowCode', label: 'Окна', defaultType: 'string' },
  { key: 'studentName', label: 'ФИО студента', defaultType: 'string' },
  { key: 'groupName', label: 'Группа', defaultType: 'string' },
];

export const KNOWN_BASEMENT_FIELDS: KnownFieldCatalogItem[] = [
  { key: 'floorAreaM2', label: 'Площадь пола Fпол (м²)', defaultType: 'number' },
  { key: 'perimeterM', label: 'Периметр наружных стен L (м)', defaultType: 'number' },
  { key: 'basementHeightM', label: 'Высота подвала (м)', defaultType: 'number' },
  { key: 'roomTempC', label: 'Расчётная температура внутри (°C)', defaultType: 'number' },
  { key: 'basementType', label: 'Тип подвала', defaultType: 'string', options: FIELD_VALUE_OPTIONS.basementType },
  { key: 'customFactor', label: 'Поправочный коэффициент', defaultType: 'number' },
  { key: 'discountRate', label: 'Ставка дисконтирования', defaultType: 'number' },
  { key: 'requestedNote', label: 'Примечание по подвалу / экономике', defaultType: 'string' },
];

export function getKnownFieldsForApp(
  appId: 'thermophysics' | 'ecology' | 'tgu' | string
): KnownFieldCatalogItem[] {
  if (appId === 'tgu') {
    return KNOWN_SNAPSHOT_FIELDS.filter(
      (f) =>
        f.key === 'rawCipher' ||
        f.key === 'fuelCode' ||
        f.key === 'boilerId' ||
        f.key === 'loadRatio' ||
        f.key === 'exitGasTempC' ||
        f.key === 'hotAirTempC' ||
        f.key === 'feedWaterTempC' ||
        f.key === 'blowdownPercent' ||
        f.key === 'economizerPipeLengthMm' ||
        f.key === 'economizerPipesPerRow' ||
        f.key === 'studentName' ||
        f.key === 'groupName'
    );
  }
  if (appId === 'ecology') {
    return KNOWN_SNAPSHOT_FIELDS.filter(
      (f) =>
        f.key === 'rawCipher' ||
        f.key === 'cityCode' ||
        f.key === 'wallCode' ||
        f.key === 'roofCode' ||
        f.key === 'basementCode' ||
        f.key === 'studentName' ||
        f.key === 'groupName'
    );
  }
  return KNOWN_SNAPSHOT_FIELDS.filter(
    (f) =>
      f.key === 'rawCipher' ||
      f.key === 'cityCode' ||
      f.key === 'buildingType' ||
      f.key === 'floors' ||
      f.key === 'wallCode' ||
      f.key === 'roofCode' ||
      f.key === 'basementCode' ||
      f.key === 'insulationCode' ||
      f.key === 'windowCode' ||
      f.key === 'studentName' ||
      f.key === 'groupName'
  );
}

export function getFieldPresetsForApp(
  appId: 'thermophysics' | 'ecology' | 'tgu' | string
): FieldOptionChoice[] {
  if (appId === 'tgu') {
    return [...TGU_FUEL_OPTIONS, ...TGU_BOILER_OPTIONS];
  }
  if (appId === 'ecology') {
    return [...CITY_OPTIONS];
  }
  return [...CITY_OPTIONS, ...BUILDING_TYPE_OPTIONS];
}

