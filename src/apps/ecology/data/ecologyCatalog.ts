/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Нормативно-справочная база по дисциплине «Инженерная экология»
 * (Учебное пособие Б. М. Хрусталева «Теплоснабжение и вентиляция», Глава VI, ОНД-86)
 */

export type FuelCategory =
  | 'hard_coal'
  | 'brown_coal'
  | 'anthracite'
  | 'wood'
  | 'mazut'
  | 'gas';

export interface FuelSpec {
  id: string;
  code: string;
  name: string;
  basin: string;
  mark: string;
  category: FuelCategory;
  Wp: number; // Рабочая влажность Wp, %
  Ap: number; // Зольность рабочей массы Ap, %
  Sp: number; // Содержание серы Sp, %
  Qnp: number; // Низшая теплота сгорания Qнр, МДж/кг (для газа — МДж/м³)
  Lg0: number; // Теоретический объем дымовых газов Lг⁰, м³/кг (для газа — м³/м³)
  kNo2Curve: 1 | 2 | 3 | 4; // Номер кривой по рис. 6.2 Хрусталева
  isGas?: boolean;
  isLiquid?: boolean;
  density?: number; // Плотность для газа, кг/м³ (при приведении)
}

export const FUELS_CATALOG: Record<string, FuelSpec> = {
  // === Горловский бассейн ===
  gorlovsky_dm: {
    id: 'gorlovsky_dm',
    code: 'ДМ',
    name: 'Уголь каменный марки ДМ (Горловский бассейн)',
    basin: 'Горловский бассейн',
    mark: 'ДМ',
    category: 'hard_coal',
    Wp: 10.0,
    Ap: 10.8,
    Sp: 0.30,
    Qnp: 24.44,
    Lg0: 6.86,
    kNo2Curve: 4,
  },
  gorlovsky_ar: {
    id: 'gorlovsky_ar',
    code: 'АР',
    name: 'Антрацит марки АР (Горловский бассейн)',
    basin: 'Горловский бассейн',
    mark: 'АР',
    category: 'anthracite',
    Wp: 10.0,
    Ap: 11.7,
    Sp: 0.40,
    Qnp: 26.12,
    Lg0: 7.04,
    kNo2Curve: 2,
  },
  gorlovsky_dko: {
    id: 'gorlovsky_dko',
    code: 'ДКО',
    name: 'Уголь каменный марки ДКО (Горловский бассейн)',
    basin: 'Горловский бассейн',
    mark: 'ДКО',
    category: 'hard_coal',
    Wp: 8.5,
    Ap: 7.3,
    Sp: 0.30,
    Qnp: 26.04,
    Lg0: 7.26,
    kNo2Curve: 4,
  },

  // === Донецкий бассейн ===
  donetsk_dr: {
    id: 'donetsk_dr',
    code: 'ДР',
    name: 'Уголь длиннопламенный ДР (Донецкий бассейн)',
    basin: 'Донецкий бассейн',
    mark: 'ДР',
    category: 'hard_coal',
    Wp: 13.0,
    Ap: 28.0,
    Sp: 3.50,
    Qnp: 18.50,
    Lg0: 6.01,
    kNo2Curve: 4,
  },
  donetsk_gr: {
    id: 'donetsk_gr',
    code: 'ГР',
    name: 'Уголь газовый ГР (Донецкий бассейн)',
    basin: 'Донецкий бассейн',
    mark: 'ГР',
    category: 'hard_coal',
    Wp: 10.0,
    Ap: 28.0,
    Sp: 3.50,
    Qnp: 20.47,
    Lg0: 6.74,
    kNo2Curve: 4,
  },
  donetsk_gconc: {
    id: 'donetsk_gconc',
    code: 'Гконц',
    name: 'Уголь газовый Гконцентрат (Донецкий бассейн)',
    basin: 'Донецкий бассейн',
    mark: 'Гконцентрат',
    category: 'hard_coal',
    Wp: 10.0,
    Ap: 11.0,
    Sp: 3.00,
    Qnp: 25.95,
    Lg0: 7.09,
    kNo2Curve: 4,
  },
  donetsk_zhr: {
    id: 'donetsk_zhr',
    code: 'ЖР',
    name: 'Уголь жирный ЖР (Донецкий бассейн)',
    basin: 'Донецкий бассейн',
    mark: 'ЖР',
    category: 'hard_coal',
    Wp: 6.0,
    Ap: 25.0,
    Sp: 3.00,
    Qnp: 23.36,
    Lg0: 7.07,
    kNo2Curve: 4,
  },
  donetsk_tr: {
    id: 'donetsk_tr',
    code: 'ТР',
    name: 'Уголь тощий ТР (Донецкий бассейн)',
    basin: 'Донецкий бассейн',
    mark: 'ТР',
    category: 'anthracite',
    Wp: 6.0,
    Ap: 25.0,
    Sp: 2.70,
    Qnp: 24.03,
    Lg0: 7.48,
    kNo2Curve: 2,
  },
  donetsk_ash: {
    id: 'donetsk_ash',
    code: 'АШ',
    name: 'Антрацитовый штыб АСШ, АШ (Донецкий бассейн)',
    basin: 'Донецкий бассейн',
    mark: 'АСШ, АШ',
    category: 'anthracite',
    Wp: 8.5,
    Ap: 30.0,
    Sp: 1.90,
    Qnp: 16.39,
    Lg0: 6.72,
    kNo2Curve: 2,
  },
  donetsk_parsh: {
    id: 'donetsk_parsh',
    code: 'ПАРШ',
    name: 'Уголь полуантрацит марки ПАРШ (Донецкий бассейн)',
    basin: 'Донецкий бассейн',
    mark: 'ПАРШ',
    category: 'anthracite',
    Wp: 5.0,
    Ap: 26.0,
    Sp: 2.20,
    Qnp: 24.03,
    Lg0: 7.49,
    kNo2Curve: 2,
  },

  // === Кузнецкий бассейн ===
  kuznetsk_dr: {
    id: 'kuznetsk_dr',
    code: 'КЗ-ДР',
    name: 'Уголь каменный ДР, ДСШ (Кузнецкий бассейн)',
    basin: 'Кузнецкий бассейн',
    mark: 'ДР, ДСШ',
    category: 'hard_coal',
    Wp: 12.0,
    Ap: 13.2,
    Sp: 0.40,
    Qnp: 22.93,
    Lg0: 6.42,
    kNo2Curve: 4,
  },
  kuznetsk_gr: {
    id: 'kuznetsk_gr',
    code: 'КЗ-ГР',
    name: 'Уголь каменный ГР, ГМ, ГСШ (Кузнецкий бассейн)',
    basin: 'Кузнецкий бассейн',
    mark: 'ГР, ГМ, ГСШ',
    category: 'hard_coal',
    Wp: 8.0,
    Ap: 14.3,
    Sp: 0.50,
    Qnp: 25.32,
    Lg0: 7.00,
    kNo2Curve: 4,
  },
  kuznetsk_toms: {
    id: 'kuznetsk_toms',
    code: 'ТОМСШ',
    name: 'Уголь тощий ТОМСШ (Кузнецкий бассейн)',
    basin: 'Кузнецкий бассейн',
    mark: 'ТОМСШ',
    category: 'anthracite',
    Wp: 7.0,
    Ap: 18.6,
    Sp: 0.60,
    Qnp: 25.20,
    Lg0: 6.94,
    kNo2Curve: 2,
  },
  kuznetsk_ss1ssm: {
    id: 'kuznetsk_ss1ssm',
    code: 'СС1ССМ',
    name: 'Уголь слабоспекающийся СС1ССМ (Кузнецкий бассейн)',
    basin: 'Кузнецкий бассейн',
    mark: 'СС1ССМ',
    category: 'hard_coal',
    Wp: 9.0,
    Ap: 18.2,
    Sp: 0.30,
    Qnp: 23.64,
    Lg0: 6.58,
    kNo2Curve: 4,
  },
  kuznetsk_osshlam: {
    id: 'kuznetsk_osshlam',
    code: 'ОСшлам',
    name: 'Уголь отощённо-спекающийся ОСшлам (Кузнецкий бассейн)',
    basin: 'Кузнецкий бассейн',
    mark: 'Осшлам',
    category: 'hard_coal',
    Wp: 21.0,
    Ap: 16.6,
    Sp: 0.40,
    Qnp: 21.04,
    Lg0: 5.97,
    kNo2Curve: 4,
  },

  // === Карагандинский бассейн ===
  karaganda_kr: {
    id: 'karaganda_kr',
    code: 'КР',
    name: 'Уголь каменный КР (Карагандинский бассейн)',
    basin: 'Карагандинский бассейн',
    mark: 'КР',
    category: 'hard_coal',
    Wp: 8.0,
    Ap: 27.6,
    Sp: 0.80,
    Qnp: 21.12,
    Lg0: 5.83,
    kNo2Curve: 4,
  },
  karaganda_kssh: {
    id: 'karaganda_kssh',
    code: 'КСШ',
    name: 'Уголь каменный КСШ, К2СШ (Карагандинский бассейн)',
    basin: 'Карагандинский бассейн',
    mark: 'КСШ, К2СШ',
    category: 'hard_coal',
    Wp: 8.0,
    Ap: 29.4,
    Sp: 0.80,
    Qnp: 20.24,
    Lg0: 5.63,
    kNo2Curve: 4,
  },
  karaganda_k: {
    id: 'karaganda_k',
    code: 'К2',
    name: 'Уголь коксовый К, К2 (Карагандинский бассейн)',
    basin: 'Карагандинский бассейн',
    mark: 'К, К2',
    category: 'hard_coal',
    Wp: 10.0,
    Ap: 20.7,
    Sp: 0.80,
    Qnp: 22.97,
    Lg0: 6.44,
    kNo2Curve: 4,
  },

  // === Экибастузский бассейн ===
  ekibastuz_bessh: {
    id: 'ekibastuz_bessh',
    code: 'БЭСШ',
    name: 'Уголь БЭСШ (Экибастузский бассейн)',
    basin: 'Экибастузский бассейн',
    mark: 'БЭСШ',
    category: 'brown_coal',
    Wp: 29.0,
    Ap: 14.2,
    Sp: 1.80,
    Qnp: 15.33,
    Lg0: 4.49,
    kNo2Curve: 3,
  },

  // === Челябинский бассейн ===
  chelyabinsk_bz: {
    id: 'chelyabinsk_bz',
    code: 'Б3',
    name: 'Бурый уголь БЗ (Челябинский бассейн)',
    basin: 'Челябинский бассейн',
    mark: 'БЗ',
    category: 'brown_coal',
    Wp: 17.0,
    Ap: 29.9,
    Sp: 1.00,
    Qnp: 14.19,
    Lg0: 4.07,
    kNo2Curve: 3,
  },
  chelyabinsk_g6r: {
    id: 'chelyabinsk_g6r',
    code: 'Г6Р',
    name: 'Уголь каменный Г6Р (Челябинский бассейн)',
    basin: 'Челябинский бассейн',
    mark: 'Г6Р',
    category: 'hard_coal',
    Wp: 9.0,
    Ap: 22.8,
    Sp: 0.80,
    Qnp: 20.87,
    Lg0: 5.83,
    kNo2Curve: 4,
  },
  chelyabinsk_tr: {
    id: 'chelyabinsk_tr',
    code: 'ЧЛБ-ТР',
    name: 'Уголь тощий ТР (Челябинский бассейн)',
    basin: 'Челябинский бассейн',
    mark: 'ТР (Челяб.)',
    category: 'anthracite',
    Wp: 8.0,
    Ap: 28.1,
    Sp: 1.90,
    Qnp: 20.62,
    Lg0: 5.83,
    kNo2Curve: 2,
  },
  chelyabinsk_gr: {
    id: 'chelyabinsk_gr',
    code: 'ЧЛБ-ГР',
    name: 'Уголь газовый ГР (Челябинский бассейн)',
    basin: 'Челябинский бассейн',
    mark: 'ГР (Челяб.)',
    category: 'hard_coal',
    Wp: 8.5,
    Ap: 18.3,
    Sp: 1.70,
    Qnp: 22.55,
    Lg0: 6.31,
    kNo2Curve: 4,
  },
  peat_brick: {
    id: 'peat_brick',
    code: 'ТБ',
    name: 'Торфобрикет (БТ, Республика Беларусь)',
    basin: 'Местное топливо РБ',
    mark: 'БТ',
    category: 'brown_coal',
    Wp: 16.0,
    Ap: 11.0,
    Sp: 0.25,
    Qnp: 15.90,
    Lg0: 4.55,
    kNo2Curve: 3,
  },
  wood_dry: {
    id: 'wood_dry',
    code: 'ДРВ',
    name: 'Древесное топливо (щепа / дрова Wᵖ=25%)',
    basin: 'Биомасса',
    mark: 'Дрова',
    category: 'wood',
    Wp: 25.0,
    Ap: 1.0,
    Sp: 0.02,
    Qnp: 13.52,
    Lg0: 3.92,
    kNo2Curve: 3,
  },
  mazut_low: {
    id: 'mazut_low',
    code: 'М100-М',
    name: 'Мазут топочный малосернистый М100',
    basin: 'Нефтепереработка',
    mark: 'М100 (S=0.5%)',
    category: 'mazut',
    Wp: 2.0,
    Ap: 0.10,
    Sp: 0.50,
    Qnp: 40.53,
    Lg0: 10.65,
    kNo2Curve: 1,
    isLiquid: true,
  },
  mazut_high: {
    id: 'mazut_high',
    code: 'М100-В',
    name: 'Мазут топочный сернистый М100',
    basin: 'Нефтепереработка',
    mark: 'М100 (S=2.5%)',
    category: 'mazut',
    Wp: 2.0,
    Ap: 0.15,
    Sp: 2.50,
    Qnp: 39.82,
    Lg0: 10.45,
    kNo2Curve: 1,
    isLiquid: true,
  },
  natural_gas: {
    id: 'natural_gas',
    code: 'ГАЗ',
    name: 'Природный газ (магистральный)',
    basin: 'Газоснабжение',
    mark: 'Природный газ',
    category: 'gas',
    Wp: 0.0,
    Ap: 0.0,
    Sp: 0.005,
    Qnp: 35.80,
    Lg0: 9.52,
    kNo2Curve: 1,
    isGas: true,
    density: 0.73,
  },
};

export interface FurnaceSpec {
  id: string;
  code: string;
  name: string;
  shortName: string;
  f: number; // Коэффициент, учитывающий долю золы, уносимой с дымовыми газами (ф. 6.14)
  alpha: number; // Коэффициент избытка воздуха α
  q3: number; // Потери теплоты от химической неполноты сгорания q₃, %
  q4: number; // Потери теплоты от механической неполноты сгорания q₄, %
  R: number; // Доля окиси углерода R (1.0 для твердого, 0.5 для газа/мазута)
  etaSO2_furnace: number; // Доля SO₂, связываемого летучей золой в топке η'SO2
  beta: number; // Коэффициент снижения выбросов NOx за счет режимных мероприятий β
  suitableCategories: FuelCategory[];
}

export const FURNACES_CATALOG: Record<string, FurnaceSpec> = {
  pneumo_grate: {
    id: 'pneumo_grate',
    code: 'ТПР',
    name: 'Топка с пневмомеханическими забрасывателями и неподвижной решёткой',
    shortName: 'Пневмомеханическая + неподв. решётка',
    f: 0.0026,
    alpha: 1.45,
    q3: 0.75,
    q4: 5.5,
    R: 1.0,
    etaSO2_furnace: 0.10,
    beta: 0.0,
    suitableCategories: ['hard_coal', 'brown_coal', 'anthracite', 'wood'],
  },
  layer_stationary: {
    id: 'layer_stationary',
    code: 'СТР',
    name: 'Слоевая топка с ручным обслуживанием и неподвижной решёткой',
    shortName: 'Слоевая ручная решётка',
    f: 0.0020,
    alpha: 1.40,
    q3: 1.20,
    q4: 7.0,
    R: 1.0,
    etaSO2_furnace: 0.10,
    beta: 0.0,
    suitableCategories: ['hard_coal', 'brown_coal', 'anthracite', 'wood'],
  },
  chain_grate: {
    id: 'chain_grate',
    code: 'ТЦР',
    name: 'Слоевая топка с цепной решёткой прямого / обратного хода',
    shortName: 'Топка с цепной решёткой',
    f: 0.0030,
    alpha: 1.45,
    q3: 0.50,
    q4: 4.5,
    R: 1.0,
    etaSO2_furnace: 0.10,
    beta: 0.0,
    suitableCategories: ['hard_coal', 'brown_coal', 'anthracite'],
  },
  chamber_dry: {
    id: 'chamber_dry',
    code: 'КТС',
    name: 'Камерная пылеугольная топка (сухое шлакоудаление)',
    shortName: 'Камерная (сухое шлакоудаление)',
    f: 0.0095,
    alpha: 1.25,
    q3: 0.20,
    q4: 1.5,
    R: 1.0,
    etaSO2_furnace: 0.10,
    beta: 0.0,
    suitableCategories: ['hard_coal', 'brown_coal', 'anthracite'],
  },
  chamber_liquid: {
    id: 'chamber_liquid',
    code: 'КТЖ',
    name: 'Камерная пылеугольная топка (жидкое шлакоудаление)',
    shortName: 'Камерная (жидкое шлакоудаление)',
    f: 0.0065,
    alpha: 1.25,
    q3: 0.15,
    q4: 1.0,
    R: 1.0,
    etaSO2_furnace: 0.10,
    beta: 0.0,
    suitableCategories: ['hard_coal', 'brown_coal', 'anthracite'],
  },
  gas_mazut_burner: {
    id: 'gas_mazut_burner',
    code: 'ГМГ',
    name: 'Газомазутная горелочная топка (котлы ДКВР / ДЕ / КВ-ГМ)',
    shortName: 'Газомазутная горелка',
    f: 0.0,
    alpha: 1.15,
    q3: 0.15,
    q4: 0.0,
    R: 0.5,
    etaSO2_furnace: 0.0,
    beta: 0.0,
    suitableCategories: ['mazut', 'gas'],
  },
};

export interface AshCollectorSpec {
  id: string;
  code: string;
  name: string;
  shortName: string;
  etaAsh: number; // КПД золоулавливания ηз (доли единицы)
  etaSO2_collector: number; // КПД связывания SO2 в золоуловителе η''SO2 (доли единицы)
  deltaP: number; // Гидравлическое сопротивление золоуловителя ΔP, Па
  capitalCost: number; // Капитальные затраты Зкап, у.е.
  description: string;
}

export const COLLECTORS_CATALOG: Record<string, AshCollectorSpec> = {
  none: {
    id: 'none',
    code: 'БО',
    name: 'Без газоочистки (прямой выброс)',
    shortName: 'Без очистки',
    etaAsh: 0.0,
    etaSO2_collector: 0.0,
    deltaP: 0,
    capitalCost: 0,
    description: 'Дымовые газы поступают в дымовую трубу без улавливания золы.',
  },
  cyclone_cn15: {
    id: 'cyclone_cn15',
    code: 'ЦН15',
    name: 'Сухой циклон ЦН-15 / БЦУ',
    shortName: 'Сухой циклон ЦН-15',
    etaAsh: 0.78,
    etaSO2_collector: 0.0,
    deltaP: 250,
    capitalCost: 1700,
    description: 'Инерционный сухой циклон средней эффективности (табл. 6.10, ηз = 78%).',
  },
  battery_cyclone: {
    id: 'battery_cyclone',
    code: 'БЦ',
    name: 'Батарейный циклон (БЦ-2 / БЦ-512)',
    shortName: 'Батарейный циклон',
    etaAsh: 0.85,
    etaSO2_collector: 0.0,
    deltaP: 650,
    capitalCost: 2600,
    description: 'Многоэлементный батарейный циклон повышенной эффективности (ηз = 85%).',
  },
  group_cyclone: {
    id: 'group_cyclone',
    code: 'ГЦН',
    name: 'Групповой циклон повышенной эффективности ЦН-11',
    shortName: 'Групповой циклон ЦН-11',
    etaAsh: 0.90,
    etaSO2_collector: 0.0,
    deltaP: 850,
    capitalCost: 3400,
    description: 'Сдвоенный/групповой циклон с повышенной степенью очистки (ηз = 90%).',
  },
  scrubber_wet: {
    id: 'scrubber_wet',
    code: 'СКР',
    name: 'Мокрый золоуловитель / Скруббер (МВ-УО)',
    shortName: 'Скруббер (мокрый)',
    etaAsh: 0.91,
    etaSO2_collector: 0.15,
    deltaP: 1100,
    capitalCost: 4800,
    description: 'Мокрый скруббер: улавливает золу (ηз = 91%) и частично SO₂ (η"SO₂ = 15%).',
  },
  electrofilter: {
    id: 'electrofilter',
    code: 'ЭФ',
    name: 'Электрофильтр (ЭГА / УГ)',
    shortName: 'Электрофильтр',
    etaAsh: 0.98,
    etaSO2_collector: 0.0,
    deltaP: 320,
    capitalCost: 9500,
    description: 'Высокоэффективный электрофильтр тонкой очистки (ηз = 98%).',
  },
};

export interface PollutantStandard {
  id: 'ash' | 'so2' | 'co' | 'no2' | 'v2o5';
  name: string;
  formula: string;
  pdkMr: number; // ПДКмр, мг/м³
  pdkSs: number; // ПДКсс, мг/м³
  hazardClass: 1 | 2 | 3 | 4;
  alphaKop: number; // Показатель степени αi для КОП (табл. 6.15)
  Ai: number; // Показатель относительной агрессивности Ai, усл.т/т (табл. 6.18)
  taxRate: number; // Базовая ставка экологического налога ni, у.е./т
}

export const POLLUTANTS_STANDARDS: Record<PollutantStandard['id'], PollutantStandard> = {
  ash: {
    id: 'ash',
    name: 'Твёрдые частицы (зола угля)',
    formula: 'Зола',
    pdkMr: 0.50,
    pdkSs: 0.15,
    hazardClass: 3,
    alphaKop: 1.0,
    Ai: 25.0,
    taxRate: 158.24,
  },
  so2: {
    id: 'so2',
    name: 'Диоксид серы',
    formula: 'SO₂',
    pdkMr: 0.50,
    pdkSs: 0.05,
    hazardClass: 3,
    alphaKop: 1.0,
    Ai: 16.5,
    taxRate: 158.24,
  },
  co: {
    id: 'co',
    name: 'Оксид углерода',
    formula: 'CO',
    pdkMr: 5.00,
    pdkSs: 3.00,
    hazardClass: 4,
    alphaKop: 0.9,
    Ai: 1.0,
    taxRate: 78.63,
  },
  no2: {
    id: 'no2',
    name: 'Диоксид азота',
    formula: 'NO₂',
    pdkMr: 0.085,
    pdkSs: 0.04,
    hazardClass: 2,
    alphaKop: 1.3,
    Ai: 41.4,
    taxRate: 478.70,
  },
  v2o5: {
    id: 'v2o5',
    name: 'Пятиокись ванадия',
    formula: 'V₂O₅',
    pdkMr: 0.002,
    pdkSs: 0.002,
    hazardClass: 1,
    alphaKop: 1.7,
    Ai: 212.0,
    taxRate: 1436.10,
  },
};

export interface TerritoryZonePreset {
  id: string;
  name: string;
  delta: number;
}

export const TERRITORY_ZONES: TerritoryZonePreset[] = [
  { id: 'rural', name: 'Пригородная / промышленная окраина (табл. 6.17)', delta: 0.4 },
  { id: 'industrial', name: 'Промышленная зона города', delta: 1.0 },
  { id: 'residential', name: 'Жилая застройка города', delta: 1.2 },
  { id: 'resort', name: 'Курортная / рекреационная зона', delta: 2.0 },
];

/**
 * Точки кривых зависимости удельного выделения оксидов азота K_NO2 (кг/ГДж)
 * от тепловой мощности котлоагрегата Q_p (МВт) по рисунку 6.2 учебника Хрусталева.
 * 1 — природный газ, мазут;
 * 2 — антрацит, полуантрацит, тощий уголь;
 * 3 — бурый уголь, торф, дрова;
 * 4 — каменный уголь.
 */
export const K_NO2_CURVES: Record<1 | 2 | 3 | 4, Array<{ qpMw: number; k: number }>> = {
  1: [
    { qpMw: 0.5, k: 0.055 },
    { qpMw: 2, k: 0.075 },
    { qpMw: 5, k: 0.095 },
    { qpMw: 10, k: 0.115 },
    { qpMw: 20, k: 0.135 },
    { qpMw: 40, k: 0.160 },
    { qpMw: 70, k: 0.185 },
    { qpMw: 120, k: 0.210 },
  ],
  2: [
    { qpMw: 0.5, k: 0.120 },
    { qpMw: 2, k: 0.150 },
    { qpMw: 5, k: 0.175 },
    { qpMw: 10, k: 0.195 },
    { qpMw: 20, k: 0.215 },
    { qpMw: 40, k: 0.240 },
    { qpMw: 70, k: 0.265 },
    { qpMw: 120, k: 0.290 },
  ],
  3: [
    { qpMw: 0.5, k: 0.135 },
    { qpMw: 2, k: 0.165 },
    { qpMw: 5, k: 0.195 },
    { qpMw: 10, k: 0.220 },
    { qpMw: 20, k: 0.245 },
    { qpMw: 40, k: 0.275 },
    { qpMw: 70, k: 0.305 },
    { qpMw: 120, k: 0.335 },
  ],
  4: [
    { qpMw: 0.5, k: 0.175 },
    { qpMw: 2, k: 0.205 },
    { qpMw: 6.53, k: 0.240 },
    { qpMw: 12, k: 0.265 },
    { qpMw: 25, k: 0.300 },
    { qpMw: 50, k: 0.340 },
    { qpMw: 80, k: 0.375 },
    { qpMw: 120, k: 0.405 },
  ],
};

export const K_NO2_CURVE_LABELS: Record<1 | 2 | 3 | 4, string> = {
  1: 'Кривая 1 — газ, мазут',
  2: 'Кривая 2 — антрацит, полуантрацит (АШ, ПАРШ, ТР)',
  3: 'Кривая 3 — бурый уголь, торф, дрова',
  4: 'Кривая 4 — каменный уголь (ДМ, ДР, ГР, КР)',
};

export function interpolateKNo2(curve: 1 | 2 | 3 | 4, qpMw: number): number {
  const pts = K_NO2_CURVES[curve];
  if (qpMw <= pts[0].qpMw) return pts[0].k;
  if (qpMw >= pts[pts.length - 1].qpMw) return pts[pts.length - 1].k;
  for (let i = 0; i < pts.length - 1; i++) {
    const p1 = pts[i];
    const p2 = pts[i + 1];
    if (qpMw >= p1.qpMw && qpMw <= p2.qpMw) {
      const logX = Math.log10(qpMw);
      const logX1 = Math.log10(p1.qpMw);
      const logX2 = Math.log10(p2.qpMw);
      const t = (logX - logX1) / (logX2 - logX1);
      return +(p1.k + t * (p2.k - p1.k)).toFixed(4);
    }
  }
  return pts[pts.length - 1].k;
}

export const DEFAULT_FUEL_ID = 'gorlovsky_dm';
export const DEFAULT_FURNACE_ID = 'pneumo_grate';
export const DEFAULT_COLLECTOR_ID = 'cyclone_cn15';
