/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * База климатических данных и роз ветров городов (СНиП 23-01-99* / ОНД-86 / Б. М. Хрусталев)
 * + поддержка пользовательских городов в localStorage
 */

export type WindDirection = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export const WIND_DIRECTION_ORDER: WindDirection[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export const WIND_DIRECTION_LABELS: Record<WindDirection, string> = {
  N: 'С',
  NE: 'СВ',
  E: 'В',
  SE: 'ЮВ',
  S: 'Ю',
  SW: 'ЮЗ',
  W: 'З',
  NW: 'СЗ',
};

export const OPPOSITE_DIRECTION: Record<WindDirection, WindDirection> = {
  N: 'S',
  NE: 'SW',
  E: 'W',
  SE: 'NW',
  S: 'N',
  SW: 'NE',
  W: 'E',
  NW: 'SE',
};

export const WIND_DIRECTION_FULL_LABELS: Record<WindDirection, string> = {
  N: 'Северный (С)',
  NE: 'Северо-Восточный (СВ)',
  E: 'Восточный (В)',
  SE: 'Юго-Восточный (ЮВ)',
  S: 'Южный (Ю)',
  SW: 'Юго-Западный (ЮЗ)',
  W: 'Западный (З)',
  NW: 'Северо-Западный (СЗ)',
};

export type WindRose = Record<WindDirection, number>;

export interface EcologyCityData {
  id: string;
  name: string;
  region: string;
  A: number; // Коэффициент температурной стратификации атмосферы A, с^(2/3)·мг·°С^(1/3)/г
  t_v: number; // Температура самого жаркого месяца (средний максимум tв), °C
  u_avg: number; // Среднегодовая скорость ветра uср, м/с
  eta_p: number; // Коэффициент учета рельефа местности ηр
  windRose: WindRose; // Повторяемость направлений ветра по 8 румбам, % (сумма = 100%)
  isCustom?: boolean; // Признак пользовательского города
}

export const CITIES_DATA: Record<string, EcologyCityData> = {
  // === Эталонные города и ДВ ===
  ХАБ: {
    id: 'ХАБ',
    name: 'Хабаровск',
    region: 'Хабаровский край (Дальний Восток)',
    A: 200,
    t_v: 26.8,
    u_avg: 3.2,
    eta_p: 1.0,
    windRose: { N: 3.0, NE: 25.0, E: 17.0, SE: 5.0, S: 4.0, SW: 35.0, W: 7.0, NW: 4.0 },
  },
  КЛГ: {
    id: 'КЛГ',
    name: 'Калининград',
    region: 'Калининградская область',
    A: 160,
    t_v: 22.3,
    u_avg: 4.2,
    eta_p: 1.0,
    windRose: { N: 11.0, NE: 8.0, E: 8.0, SE: 9.0, S: 9.0, SW: 19.0, W: 22.0, NW: 14.0 },
  },

  // === Республика Беларусь (областные и крупные промышленные центры) ===
  МНСК: {
    id: 'МНСК',
    name: 'Минск',
    region: 'Республика Беларусь (Минская обл.)',
    A: 160,
    t_v: 22.7,
    u_avg: 3.8,
    eta_p: 1.0,
    windRose: { N: 11.0, NE: 10.0, E: 6.0, SE: 7.0, S: 11.0, SW: 13.0, W: 21.0, NW: 21.0 },
  },
  ГМЛ: {
    id: 'ГМЛ',
    name: 'Гомель',
    region: 'Республика Беларусь (Гомельская обл.)',
    A: 160,
    t_v: 24.3,
    u_avg: 3.7,
    eta_p: 1.0,
    windRose: { N: 10.0, NE: 9.0, E: 12.0, SE: 14.0, S: 13.0, SW: 15.0, W: 16.0, NW: 11.0 },
  },
  БРСТ: {
    id: 'БРСТ',
    name: 'Брест',
    region: 'Республика Беларусь (Брестская обл.)',
    A: 160,
    t_v: 23.8,
    u_avg: 3.9,
    eta_p: 1.0,
    windRose: { N: 11.0, NE: 7.0, E: 8.0, SE: 7.0, S: 9.0, SW: 16.0, W: 24.0, NW: 18.0 },
  },
  ВТБ: {
    id: 'ВТБ',
    name: 'Витебск',
    region: 'Республика Беларусь (Витебская обл.)',
    A: 160,
    t_v: 22.4,
    u_avg: 4.0,
    eta_p: 1.0,
    windRose: { N: 10.0, NE: 11.0, E: 8.0, SE: 9.0, S: 13.0, SW: 14.0, W: 18.0, NW: 17.0 },
  },
  ГРД: {
    id: 'ГРД',
    name: 'Гродно',
    region: 'Республика Беларусь (Гродненская обл.)',
    A: 160,
    t_v: 23.1,
    u_avg: 4.1,
    eta_p: 1.0,
    windRose: { N: 14.0, NE: 8.0, E: 7.0, SE: 7.0, S: 7.0, SW: 17.0, W: 21.0, NW: 19.0 },
  },
  ПЛЦ: {
    id: 'ПЛЦ',
    name: 'Полоцк',
    region: 'Республика Беларусь (Витебская обл.)',
    A: 160,
    t_v: 22.4,
    u_avg: 3.8,
    eta_p: 1.0,
    windRose: { N: 8.0, NE: 9.0, E: 9.0, SE: 8.0, S: 12.0, SW: 14.0, W: 23.0, NW: 17.0 },
  },
  МГЛ: {
    id: 'МГЛ',
    name: 'Могилёв',
    region: 'Республика Беларусь (Могилёвская обл.)',
    A: 160,
    t_v: 23.0,
    u_avg: 3.8,
    eta_p: 1.0,
    windRose: { N: 9.0, NE: 9.0, E: 11.0, SE: 13.0, S: 14.0, SW: 16.0, W: 17.0, NW: 11.0 },
  },
  БРН: {
    id: 'БРН',
    name: 'Барановичи',
    region: 'Республика Беларусь (Брестская обл.)',
    A: 160,
    t_v: 23.3,
    u_avg: 4.0,
    eta_p: 1.0,
    windRose: { N: 8.5, NE: 8.5, E: 11.0, SE: 13.0, S: 12.0, SW: 16.0, W: 20.0, NW: 11.0 },
  },
  ББР: {
    id: 'ББР',
    name: 'Бобруйск',
    region: 'Республика Беларусь (Могилёвская обл.)',
    A: 160,
    t_v: 23.6,
    u_avg: 3.6,
    eta_p: 1.0,
    windRose: { N: 9.0, NE: 9.0, E: 11.5, SE: 13.5, S: 13.0, SW: 16.0, W: 17.0, NW: 11.0 },
  },
  БРС: {
    id: 'БРС',
    name: 'Борисов',
    region: 'Республика Беларусь (Минская обл.)',
    A: 160,
    t_v: 22.9,
    u_avg: 3.7,
    eta_p: 1.0,
    windRose: { N: 9.0, NE: 8.5, E: 11.0, SE: 12.5, S: 13.0, SW: 16.0, W: 18.0, NW: 12.0 },
  },
  ПНСК: {
    id: 'ПНСК',
    name: 'Пинск',
    region: 'Республика Беларусь (Брестская обл.)',
    A: 160,
    t_v: 24.0,
    u_avg: 3.7,
    eta_p: 1.0,
    windRose: { N: 8.0, NE: 8.0, E: 12.5, SE: 14.5, S: 11.5, SW: 15.5, W: 19.0, NW: 11.0 },
  },
  ОРШ: {
    id: 'ОРШ',
    name: 'Орша',
    region: 'Республика Беларусь (Витебская обл.)',
    A: 160,
    t_v: 22.7,
    u_avg: 4.0,
    eta_p: 1.0,
    windRose: { N: 9.0, NE: 9.0, E: 10.5, SE: 13.0, S: 14.5, SW: 16.5, W: 16.5, NW: 11.0 },
  },
  МЗР: {
    id: 'МЗР',
    name: 'Мозырь',
    region: 'Республика Беларусь (Гомельская обл.)',
    A: 160,
    t_v: 24.4,
    u_avg: 3.6,
    eta_p: 1.05,
    windRose: { N: 9.5, NE: 8.5, E: 12.0, SE: 14.0, S: 13.0, SW: 15.5, W: 16.5, NW: 11.0 },
  },
  СЛГ: {
    id: 'СЛГ',
    name: 'Солигорск',
    region: 'Республика Беларусь (Минская обл.)',
    A: 160,
    t_v: 23.5,
    u_avg: 3.8,
    eta_p: 1.0,
    windRose: { N: 8.5, NE: 8.5, E: 11.5, SE: 13.5, S: 12.5, SW: 16.5, W: 18.0, NW: 11.0 },
  },
  НВП: {
    id: 'НВП',
    name: 'Новополоцк',
    region: 'Республика Беларусь (Витебская обл.)',
    A: 160,
    t_v: 22.3,
    u_avg: 3.9,
    eta_p: 1.0,
    windRose: { N: 8.5, NE: 9.5, E: 10.0, SE: 13.0, S: 14.5, SW: 16.5, W: 17.0, NW: 11.0 },
  },
  ЛИД: {
    id: 'ЛИД',
    name: 'Лида',
    region: 'Республика Беларусь (Гродненская обл.)',
    A: 160,
    t_v: 22.9,
    u_avg: 4.0,
    eta_p: 1.0,
    windRose: { N: 8.0, NE: 8.0, E: 11.0, SE: 13.0, S: 12.0, SW: 17.0, W: 19.5, NW: 11.5 },
  },
  МЛД: {
    id: 'МЛД',
    name: 'Молодечно',
    region: 'Республика Беларусь (Минская обл.)',
    A: 160,
    t_v: 22.6,
    u_avg: 3.9,
    eta_p: 1.0,
    windRose: { N: 8.5, NE: 8.0, E: 11.0, SE: 13.0, S: 12.5, SW: 16.0, W: 19.0, NW: 12.0 },
  },
  ЖЛБ: {
    id: 'ЖЛБ',
    name: 'Жлобин',
    region: 'Республика Беларусь (Гомельская обл.)',
    A: 160,
    t_v: 24.1,
    u_avg: 3.7,
    eta_p: 1.0,
    windRose: { N: 9.5, NE: 9.0, E: 12.0, SE: 13.5, S: 13.0, SW: 15.5, W: 16.5, NW: 11.0 },
  },
  СВТ: {
    id: 'СВТ',
    name: 'Светлогорск',
    region: 'Республика Беларусь (Гомельская обл.)',
    A: 160,
    t_v: 24.2,
    u_avg: 3.6,
    eta_p: 1.0,
    windRose: { N: 9.5, NE: 8.5, E: 12.0, SE: 14.0, S: 13.0, SW: 15.5, W: 16.5, NW: 11.0 },
  },
  ЖДН: {
    id: 'ЖДН',
    name: 'Жодино',
    region: 'Республика Беларусь (Минская обл.)',
    A: 160,
    t_v: 22.8,
    u_avg: 3.7,
    eta_p: 1.0,
    windRose: { N: 9.0, NE: 8.0, E: 11.0, SE: 13.0, S: 13.0, SW: 16.0, W: 18.0, NW: 12.0 },
  },
  РЧЦ: {
    id: 'РЧЦ',
    name: 'Речица',
    region: 'Республика Беларусь (Гомельская обл.)',
    A: 160,
    t_v: 24.3,
    u_avg: 3.6,
    eta_p: 1.0,
    windRose: { N: 10.0, NE: 9.0, E: 12.0, SE: 14.0, S: 13.0, SW: 15.0, W: 16.0, NW: 11.0 },
  },
  КБР: {
    id: 'КБР',
    name: 'Кобрин',
    region: 'Республика Беларусь (Брестская обл.)',
    A: 160,
    t_v: 23.7,
    u_avg: 3.9,
    eta_p: 1.0,
    windRose: { N: 10.0, NE: 8.0, E: 9.0, SE: 8.0, S: 10.0, SW: 16.0, W: 23.0, NW: 16.0 },
  },
  ВЛК: {
    id: 'ВЛК',
    name: 'Волковыск',
    region: 'Республика Беларусь (Гродненская обл.)',
    A: 160,
    t_v: 23.1,
    u_avg: 4.0,
    eta_p: 1.0,
    windRose: { N: 12.0, NE: 8.0, E: 8.0, SE: 8.0, S: 8.0, SW: 17.0, W: 21.0, NW: 18.0 },
  },
  БРЗ: {
    id: 'БРЗ',
    name: 'Берёза',
    region: 'Республика Беларусь (Брестская обл.)',
    A: 160,
    t_v: 23.5,
    u_avg: 3.9,
    eta_p: 1.0,
    windRose: { N: 10.0, NE: 8.0, E: 9.0, SE: 9.0, S: 10.0, SW: 16.0, W: 22.0, NW: 16.0 },
  },
  ГОР: {
    id: 'ГОР',
    name: 'Горки',
    region: 'Республика Беларусь (Могилёвская обл.)',
    A: 160,
    t_v: 22.8,
    u_avg: 3.9,
    eta_p: 1.0,
    windRose: { N: 9.0, NE: 9.0, E: 11.0, SE: 13.0, S: 14.0, SW: 16.0, W: 17.0, NW: 11.0 },
  },
  КЛК: {
    id: 'КЛК',
    name: 'Калинковичи',
    region: 'Республика Беларусь (Гомельская обл.)',
    A: 160,
    t_v: 24.3,
    u_avg: 3.6,
    eta_p: 1.0,
    windRose: { N: 9.0, NE: 9.0, E: 12.0, SE: 14.0, S: 13.0, SW: 16.0, W: 16.0, NW: 11.0 },
  },
  РГЧ: {
    id: 'РГЧ',
    name: 'Рогачёв',
    region: 'Республика Беларусь (Гомельская обл.)',
    A: 160,
    t_v: 23.7,
    u_avg: 3.7,
    eta_p: 1.0,
    windRose: { N: 9.0, NE: 9.0, E: 11.0, SE: 13.0, S: 13.0, SW: 16.0, W: 18.0, NW: 11.0 },
  },
  СМРГ: {
    id: 'СМРГ',
    name: 'Сморгонь',
    region: 'Республика Беларусь (Гродненская обл.)',
    A: 160,
    t_v: 22.6,
    u_avg: 3.9,
    eta_p: 1.0,
    windRose: { N: 11.0, NE: 9.0, E: 8.0, SE: 8.0, S: 9.0, SW: 16.0, W: 21.0, NW: 18.0 },
  },
  НВГР: {
    id: 'НВГР',
    name: 'Новогрудок',
    region: 'Республика Беларусь (Гродненская обл.)',
    A: 160,
    t_v: 22.3,
    u_avg: 4.3,
    eta_p: 1.05,
    windRose: { N: 10.0, NE: 8.0, E: 9.0, SE: 10.0, S: 11.0, SW: 16.0, W: 21.0, NW: 15.0 },
  },
  ЛНЦ: {
    id: 'ЛНЦ',
    name: 'Лунинец',
    region: 'Республика Беларусь (Брестская обл.)',
    A: 160,
    t_v: 23.8,
    u_avg: 3.7,
    eta_p: 1.0,
    windRose: { N: 9.0, NE: 8.0, E: 11.0, SE: 13.0, S: 12.0, SW: 16.0, W: 20.0, NW: 11.0 },
  },
  СЛН: {
    id: 'СЛН',
    name: 'Слоним',
    region: 'Республика Беларусь (Гродненская обл.)',
    A: 160,
    t_v: 23.2,
    u_avg: 4.0,
    eta_p: 1.0,
    windRose: { N: 10.0, NE: 8.0, E: 9.0, SE: 10.0, S: 11.0, SW: 16.0, W: 21.0, NW: 15.0 },
  },

  // === Российская Федерация (Европейская часть, Урал, Сибирь, ДВ) ===
  МСК: {
    id: 'МСК',
    name: 'Москва',
    region: 'Российская Федерация (Центральный ФО)',
    A: 140,
    t_v: 23.6,
    u_avg: 3.5,
    eta_p: 1.0,
    windRose: { N: 17.0, NE: 10.0, E: 10.0, SE: 8.0, S: 6.0, SW: 11.0, W: 16.0, NW: 22.0 },
  },
  СПБ: {
    id: 'СПБ',
    name: 'Санкт-Петербург',
    region: 'Российская Федерация (Северо-Западный ФО)',
    A: 160,
    t_v: 21.9,
    u_avg: 4.1,
    eta_p: 1.0,
    windRose: { N: 9.0, NE: 10.0, E: 11.0, SE: 13.0, S: 14.0, SW: 15.0, W: 18.0, NW: 10.0 },
  },
  СМЛ: {
    id: 'СМЛ',
    name: 'Смоленск',
    region: 'Российская Федерация (Центральный ФО, Смоленская обл.)',
    A: 160,
    t_v: 22.6,
    u_avg: 4.0,
    eta_p: 1.0,
    windRose: { N: 12.0, NE: 12.0, E: 12.0, SE: 6.0, S: 9.0, SW: 11.0, W: 19.0, NW: 19.0 },
  },
  БРНСК: {
    id: 'БРНСК',
    name: 'Брянск',
    region: 'Российская Федерация (Центральный ФО, Брянская обл.)',
    A: 160,
    t_v: 23.8,
    u_avg: 3.7,
    eta_p: 1.0,
    windRose: { N: 10.0, NE: 9.0, E: 11.0, SE: 13.0, S: 13.0, SW: 15.5, W: 17.5, NW: 11.0 },
  },
  ПСК: {
    id: 'ПСК',
    name: 'Псков',
    region: 'Российская Федерация (Северо-Западный ФО, Псковская обл.)',
    A: 160,
    t_v: 22.4,
    u_avg: 3.9,
    eta_p: 1.0,
    windRose: { N: 8.5, NE: 9.0, E: 10.5, SE: 13.0, S: 14.5, SW: 17.0, W: 17.5, NW: 10.0 },
  },
  ВРН: {
    id: 'ВРН',
    name: 'Воронеж',
    region: 'Российская Федерация (Центральный ФО, Воронежская обл.)',
    A: 180,
    t_v: 25.8,
    u_avg: 3.9,
    eta_p: 1.0,
    windRose: { N: 10.0, NE: 10.0, E: 13.0, SE: 13.0, S: 12.0, SW: 14.0, W: 16.0, NW: 12.0 },
  },
  НЖН: {
    id: 'НЖН',
    name: 'Нижний Новгород',
    region: 'Российская Федерация (Приволжский ФО, Нижегородская обл.)',
    A: 160,
    t_v: 23.9,
    u_avg: 3.8,
    eta_p: 1.0,
    windRose: { N: 10.0, NE: 8.5, E: 9.5, SE: 12.0, S: 15.0, SW: 18.0, W: 16.0, NW: 11.0 },
  },
  КЗН: {
    id: 'КЗН',
    name: 'Казань',
    region: 'Российская Федерация (Приволжский ФО, Респ. Татарстан)',
    A: 160,
    t_v: 24.6,
    u_avg: 4.0,
    eta_p: 1.0,
    windRose: { N: 16.0, NE: 13.0, E: 11.0, SE: 10.0, S: 10.0, SW: 8.0, W: 14.0, NW: 18.0 },
  },
  СМР: {
    id: 'СМР',
    name: 'Самара',
    region: 'Российская Федерация (Приволжский ФО, Самарская обл.)',
    A: 180,
    t_v: 26.6,
    u_avg: 4.1,
    eta_p: 1.0,
    windRose: { N: 11.0, NE: 11.0, E: 12.0, SE: 12.0, S: 14.0, SW: 16.0, W: 14.0, NW: 10.0 },
  },
  СРТ: {
    id: 'СРТ',
    name: 'Саратов',
    region: 'Российская Федерация (Приволжский ФО, Саратовская обл.)',
    A: 180,
    t_v: 27.3,
    u_avg: 4.4,
    eta_p: 1.0,
    windRose: { N: 12.0, NE: 11.0, E: 9.0, SE: 8.0, S: 8.0, SW: 6.0, W: 18.0, NW: 28.0 },
  },
  УФА: {
    id: 'УФА',
    name: 'Уфа',
    region: 'Российская Федерация (Приволжский ФО, Респ. Башкортостан)',
    A: 180,
    t_v: 25.4,
    u_avg: 3.8,
    eta_p: 1.0,
    windRose: { N: 22.0, NE: 14.0, E: 7.0, SE: 6.0, S: 13.0, SW: 12.0, W: 8.0, NW: 18.0 },
  },
  ПРМ: {
    id: 'ПРМ',
    name: 'Пермь',
    region: 'Российская Федерация (Приволжский ФО, Пермский край)',
    A: 180,
    t_v: 23.7,
    u_avg: 3.7,
    eta_p: 1.0,
    windRose: { N: 10.0, NE: 8.0, E: 8.0, SE: 11.0, S: 16.0, SW: 21.0, W: 15.0, NW: 11.0 },
  },
  РНД: {
    id: 'РНД',
    name: 'Ростов-на-Дону',
    region: 'Российская Федерация (Южный ФО, Ростовская обл.)',
    A: 200,
    t_v: 29.2,
    u_avg: 4.6,
    eta_p: 1.0,
    windRose: { N: 13.0, NE: 13.0, E: 20.0, SE: 5.0, S: 3.0, SW: 12.0, W: 23.0, NW: 11.0 },
  },
  ВЛГ: {
    id: 'ВЛГ',
    name: 'Волгоград',
    region: 'Российская Федерация (Южный ФО, Волгоградская обл.)',
    A: 200,
    t_v: 29.6,
    u_avg: 4.7,
    eta_p: 1.0,
    windRose: { N: 10.0, NE: 13.0, E: 16.0, SE: 12.0, S: 9.0, SW: 13.0, W: 16.0, NW: 11.0 },
  },
  КРД: {
    id: 'КРД',
    name: 'Краснодар',
    region: 'Российская Федерация (Южный ФО, Краснодарский край)',
    A: 200,
    t_v: 29.8,
    u_avg: 3.6,
    eta_p: 1.0,
    windRose: { N: 8.0, NE: 18.0, E: 18.0, SE: 9.0, S: 8.0, SW: 15.0, W: 16.0, NW: 8.0 },
  },
  СТП: {
    id: 'СТП',
    name: 'Ставрополь',
    region: 'Российская Федерация (Северо-Кавказский ФО)',
    A: 200,
    t_v: 28.0,
    u_avg: 4.8,
    eta_p: 1.05,
    windRose: { N: 7.0, NE: 11.0, E: 22.0, SE: 11.0, S: 6.0, SW: 10.0, W: 22.0, NW: 11.0 },
  },
  АСТ: {
    id: 'АСТ',
    name: 'Астрахань',
    region: 'Российская Федерация (Южный ФО, Астраханская обл.)',
    A: 200,
    t_v: 31.0,
    u_avg: 4.2,
    eta_p: 1.0,
    windRose: { N: 10.0, NE: 12.0, E: 18.0, SE: 15.0, S: 8.0, SW: 11.0, W: 14.0, NW: 12.0 },
  },
  АРХ: {
    id: 'АРХ',
    name: 'Архангельск',
    region: 'Российская Федерация (Северо-Западный ФО, Архангельская обл.)',
    A: 160,
    t_v: 20.4,
    u_avg: 4.1,
    eta_p: 1.0,
    windRose: { N: 19.0, NE: 16.0, E: 15.0, SE: 11.0, S: 8.0, SW: 9.0, W: 7.0, NW: 15.0 },
  },
  МРМ: {
    id: 'МРМ',
    name: 'Мурманск',
    region: 'Российская Федерация (Северо-Западный ФО, Мурманская обл.)',
    A: 160,
    t_v: 17.4,
    u_avg: 5.0,
    eta_p: 1.1,
    windRose: { N: 36.0, NE: 18.0, E: 4.0, SE: 3.0, S: 20.0, SW: 9.0, W: 3.0, NW: 7.0 },
  },
  ЕКБ: {
    id: 'ЕКБ',
    name: 'Екатеринбург',
    region: 'Российская Федерация (Уральский ФО, Свердловская обл.)',
    A: 180,
    t_v: 23.2,
    u_avg: 3.9,
    eta_p: 1.0,
    windRose: { N: 9.0, NE: 7.0, E: 8.0, SE: 12.0, S: 14.0, SW: 18.0, W: 19.0, NW: 13.0 },
  },
  ЧЛБ: {
    id: 'ЧЛБ',
    name: 'Челябинск',
    region: 'Российская Федерация (Уральский ФО, Челябинская обл.)',
    A: 200,
    t_v: 24.8,
    u_avg: 4.0,
    eta_p: 1.0,
    windRose: { N: 10.0, NE: 7.0, E: 8.0, SE: 11.0, S: 16.0, SW: 19.0, W: 17.0, NW: 12.0 },
  },
  ОМС: {
    id: 'ОМС',
    name: 'Омск',
    region: 'Российская Федерация (Сибирский ФО, Омская обл.)',
    A: 200,
    t_v: 25.3,
    u_avg: 4.3,
    eta_p: 1.0,
    windRose: { N: 17.0, NE: 13.0, E: 10.0, SE: 6.0, S: 9.0, SW: 11.0, W: 13.0, NW: 21.0 },
  },
  НВС: {
    id: 'НВС',
    name: 'Новосибирск',
    region: 'Российская Федерация (Сибирский ФО, Новосибирская обл.)',
    A: 200,
    t_v: 24.8,
    u_avg: 4.2,
    eta_p: 1.0,
    windRose: { N: 8.0, NE: 9.0, E: 7.0, SE: 10.0, S: 16.0, SW: 24.0, W: 16.0, NW: 10.0 },
  },
  КРС: {
    id: 'КРС',
    name: 'Красноярск',
    region: 'Российская Федерация (Сибирский ФО, Красноярский край)',
    A: 200,
    t_v: 24.9,
    u_avg: 3.9,
    eta_p: 1.05,
    windRose: { N: 4.0, NE: 9.0, E: 10.0, SE: 3.0, S: 11.0, SW: 41.0, W: 16.0, NW: 6.0 },
  },
  ИРК: {
    id: 'ИРК',
    name: 'Иркутск',
    region: 'Российская Федерация (Сибирский ФО, Иркутская обл.)',
    A: 250,
    t_v: 24.3,
    u_avg: 3.1,
    eta_p: 1.05,
    windRose: { N: 4.0, NE: 2.0, E: 5.0, SE: 32.0, S: 9.0, SW: 6.0, W: 18.0, NW: 24.0 },
  },
  ЯКТ: {
    id: 'ЯКТ',
    name: 'Якутск',
    region: 'Российская Федерация (Дальневосточный ФО, Респ. Саха)',
    A: 250,
    t_v: 25.5,
    u_avg: 2.8,
    eta_p: 1.0,
    windRose: { N: 17.0, NE: 11.0, E: 11.0, SE: 13.0, S: 12.0, SW: 9.0, W: 11.0, NW: 16.0 },
  },
  ВЛД: {
    id: 'ВЛД',
    name: 'Владивосток',
    region: 'Российская Федерация (Приморский край, Дальний Восток)',
    A: 200,
    t_v: 23.8,
    u_avg: 5.8,
    eta_p: 1.1,
    windRose: { N: 8.0, NE: 1.0, E: 3.0, SE: 63.0, S: 15.0, SW: 5.0, W: 2.0, NW: 3.0 },
  },
  ЮСХ: {
    id: 'ЮСХ',
    name: 'Южно-Сахалинск',
    region: 'Российская Федерация (Сахалинская обл., Дальний Восток)',
    A: 200,
    t_v: 20.9,
    u_avg: 4.3,
    eta_p: 1.05,
    windRose: { N: 18.0, NE: 8.0, E: 6.0, SE: 14.0, S: 24.0, SW: 11.0, W: 8.0, NW: 11.0 },
  },
  КРСК: {
    id: 'КРСК',
    name: 'Курск',
    region: 'Российская Федерация (Центральный ФО, Курская обл.)',
    A: 180,
    t_v: 24.8,
    u_avg: 4.1,
    eta_p: 1.0,
    windRose: { N: 14.0, NE: 16.0, E: 10.0, SE: 9.0, S: 5.0, SW: 10.0, W: 17.0, NW: 19.0 },
  },
  НВГ: {
    id: 'НВГ',
    name: 'Великий Новгород',
    region: 'Российская Федерация (Северо-Западный ФО, Новгородская обл.)',
    A: 160,
    t_v: 22.3,
    u_avg: 3.7,
    eta_p: 1.0,
    windRose: { N: 13.0, NE: 14.0, E: 9.0, SE: 11.0, S: 11.0, SW: 15.0, W: 16.0, NW: 11.0 },
  },
  ЧИТ: {
    id: 'ЧИТ',
    name: 'Чита',
    region: 'Российская Федерация (Дальневосточный ФО, Забайкальский край)',
    A: 250,
    t_v: 25.4,
    u_avg: 2.9,
    eta_p: 1.05,
    windRose: { N: 15.0, NE: 4.0, E: 3.0, SE: 13.0, S: 14.0, SW: 16.0, W: 23.0, NW: 12.0 },
  },
  ТМС: {
    id: 'ТМС',
    name: 'Томск',
    region: 'Российская Федерация (Сибирский ФО, Томская обл.)',
    A: 200,
    t_v: 24.3,
    u_avg: 3.6,
    eta_p: 1.0,
    windRose: { N: 15.0, NE: 17.0, E: 10.0, SE: 8.0, S: 28.0, SW: 9.0, W: 6.0, NW: 7.0 },
  },
  СОЧ: {
    id: 'СОЧ',
    name: 'Сочи',
    region: 'Российская Федерация (Южный ФО, Краснодарский край)',
    A: 200,
    t_v: 26.5,
    u_avg: 2.8,
    eta_p: 1.05,
    windRose: { N: 11.0, NE: 29.0, E: 9.0, SE: 11.0, S: 5.0, SW: 6.0, W: 11.0, NW: 18.0 },
  },
  РЯЗ: {
    id: 'РЯЗ',
    name: 'Рязань',
    region: 'Российская Федерация (Центральный ФО, Рязанская обл.)',
    A: 160,
    t_v: 24.4,
    u_avg: 3.8,
    eta_p: 1.0,
    windRose: { N: 13.0, NE: 9.0, E: 10.0, SE: 9.0, S: 8.0, SW: 12.0, W: 20.0, NW: 19.0 },
  },
  ВЛГД: {
    id: 'ВЛГД',
    name: 'Вологда',
    region: 'Российская Федерация (Северо-Западный ФО, Вологодская обл.)',
    A: 160,
    t_v: 22.2,
    u_avg: 3.9,
    eta_p: 1.0,
    windRose: { N: 14.0, NE: 18.0, E: 6.0, SE: 8.0, S: 8.0, SW: 14.0, W: 15.0, NW: 17.0 },
  },
  ТУЛ: {
    id: 'ТУЛ',
    name: 'Тула',
    region: 'Российская Федерация (Центральный ФО, Тульская обл.)',
    A: 160,
    t_v: 24.2,
    u_avg: 3.9,
    eta_p: 1.0,
    windRose: { N: 12.0, NE: 10.0, E: 12.0, SE: 8.0, S: 5.0, SW: 12.0, W: 22.0, NW: 19.0 },
  },
  КАЛ: {
    id: 'КАЛ',
    name: 'Калуга',
    region: 'Российская Федерация (Центральный ФО, Калужская обл.)',
    A: 160,
    t_v: 23.6,
    u_avg: 3.7,
    eta_p: 1.0,
    windRose: { N: 14.0, NE: 14.0, E: 13.0, SE: 8.0, S: 7.0, SW: 14.0, W: 17.0, NW: 13.0 },
  },
  ТВР: {
    id: 'ТВР',
    name: 'Тверь',
    region: 'Российская Федерация (Центральный ФО, Тверская обл.)',
    A: 160,
    t_v: 22.8,
    u_avg: 3.7,
    eta_p: 1.0,
    windRose: { N: 14.0, NE: 11.0, E: 9.0, SE: 9.0, S: 9.0, SW: 12.0, W: 18.0, NW: 18.0 },
  },
  ЯРС: {
    id: 'ЯРС',
    name: 'Ярославль',
    region: 'Российская Федерация (Центральный ФО, Ярославская обл.)',
    A: 160,
    t_v: 23.0,
    u_avg: 3.8,
    eta_p: 1.0,
    windRose: { N: 15.0, NE: 12.0, E: 9.0, SE: 9.0, S: 9.0, SW: 12.0, W: 17.0, NW: 17.0 },
  },
  КСТ: {
    id: 'КСТ',
    name: 'Кострома',
    region: 'Российская Федерация (Центральный ФО, Костромская обл.)',
    A: 160,
    t_v: 22.9,
    u_avg: 3.7,
    eta_p: 1.0,
    windRose: { N: 15.0, NE: 13.0, E: 9.0, SE: 9.0, S: 9.0, SW: 12.0, W: 16.0, NW: 17.0 },
  },
  ВЛДМ: {
    id: 'ВЛДМ',
    name: 'Владимир',
    region: 'Российская Федерация (Центральный ФО, Владимирская обл.)',
    A: 160,
    t_v: 23.8,
    u_avg: 3.6,
    eta_p: 1.0,
    windRose: { N: 14.0, NE: 11.0, E: 10.0, SE: 9.0, S: 8.0, SW: 12.0, W: 18.0, NW: 18.0 },
  },
  ИВН: {
    id: 'ИВН',
    name: 'Иваново',
    region: 'Российская Федерация (Центральный ФО, Ивановская обл.)',
    A: 160,
    t_v: 23.4,
    u_avg: 3.7,
    eta_p: 1.0,
    windRose: { N: 14.0, NE: 12.0, E: 10.0, SE: 9.0, S: 9.0, SW: 12.0, W: 17.0, NW: 17.0 },
  },
  ЛПЦ: {
    id: 'ЛПЦ',
    name: 'Липецк',
    region: 'Российская Федерация (Центральный ФО, Липецкая обл.)',
    A: 180,
    t_v: 25.4,
    u_avg: 3.8,
    eta_p: 1.0,
    windRose: { N: 12.0, NE: 12.0, E: 11.0, SE: 10.0, S: 10.0, SW: 12.0, W: 17.0, NW: 16.0 },
  },
  ТМБ: {
    id: 'ТМБ',
    name: 'Тамбов',
    region: 'Российская Федерация (Центральный ФО, Тамбовская обл.)',
    A: 180,
    t_v: 25.8,
    u_avg: 3.9,
    eta_p: 1.0,
    windRose: { N: 12.0, NE: 12.0, E: 12.0, SE: 10.0, S: 10.0, SW: 12.0, W: 16.0, NW: 16.0 },
  },
  БЛГ: {
    id: 'БЛГ',
    name: 'Белгород',
    region: 'Российская Федерация (Центральный ФО, Белгородская обл.)',
    A: 180,
    t_v: 25.6,
    u_avg: 4.0,
    eta_p: 1.0,
    windRose: { N: 13.0, NE: 13.0, E: 11.0, SE: 10.0, S: 8.0, SW: 11.0, W: 17.0, NW: 17.0 },
  },
  ОРЛ: {
    id: 'ОРЛ',
    name: 'Орёл',
    region: 'Российская Федерация (Центральный ФО, Орловская обл.)',
    A: 180,
    t_v: 24.4,
    u_avg: 3.9,
    eta_p: 1.0,
    windRose: { N: 13.0, NE: 12.0, E: 11.0, SE: 9.0, S: 8.0, SW: 11.0, W: 18.0, NW: 18.0 },
  },
  ПТР: {
    id: 'ПТР',
    name: 'Петрозаводск',
    region: 'Российская Федерация (Северо-Западный ФО, Респ. Карелия)',
    A: 160,
    t_v: 20.8,
    u_avg: 3.8,
    eta_p: 1.0,
    windRose: { N: 15.0, NE: 13.0, E: 10.0, SE: 10.0, S: 11.0, SW: 12.0, W: 14.0, NW: 15.0 },
  },
  СЫК: {
    id: 'СЫК',
    name: 'Сыктывкар',
    region: 'Российская Федерация (Северо-Западный ФО, Респ. Коми)',
    A: 160,
    t_v: 21.8,
    u_avg: 3.6,
    eta_p: 1.0,
    windRose: { N: 16.0, NE: 14.0, E: 10.0, SE: 10.0, S: 11.0, SW: 12.0, W: 13.0, NW: 14.0 },
  },
  КИР: {
    id: 'КИР',
    name: 'Киров',
    region: 'Российская Федерация (Приволжский ФО, Кировская обл.)',
    A: 160,
    t_v: 23.0,
    u_avg: 3.7,
    eta_p: 1.0,
    windRose: { N: 15.0, NE: 12.0, E: 9.0, SE: 10.0, S: 12.0, SW: 13.0, W: 15.0, NW: 14.0 },
  },
  ПНЗ: {
    id: 'ПНЗ',
    name: 'Пенза',
    region: 'Российская Федерация (Приволжский ФО, Пензенская обл.)',
    A: 180,
    t_v: 25.4,
    u_avg: 4.0,
    eta_p: 1.0,
    windRose: { N: 13.0, NE: 11.0, E: 10.0, SE: 10.0, S: 10.0, SW: 11.0, W: 16.0, NW: 19.0 },
  },
  УЛН: {
    id: 'УЛН',
    name: 'Ульяновск',
    region: 'Российская Федерация (Приволжский ФО, Ульяновская обл.)',
    A: 180,
    t_v: 25.5,
    u_avg: 4.1,
    eta_p: 1.0,
    windRose: { N: 14.0, NE: 12.0, E: 10.0, SE: 10.0, S: 10.0, SW: 11.0, W: 16.0, NW: 17.0 },
  },
  ИЖВ: {
    id: 'ИЖВ',
    name: 'Ижевск',
    region: 'Российская Федерация (Приволжский ФО, Удмуртская Респ.)',
    A: 180,
    t_v: 23.9,
    u_avg: 3.7,
    eta_p: 1.0,
    windRose: { N: 14.0, NE: 11.0, E: 9.0, SE: 10.0, S: 13.0, SW: 14.0, W: 15.0, NW: 14.0 },
  },
  ЧБК: {
    id: 'ЧБК',
    name: 'Чебоксары',
    region: 'Российская Федерация (Приволжский ФО, Чувашская Респ.)',
    A: 160,
    t_v: 24.2,
    u_avg: 3.9,
    eta_p: 1.0,
    windRose: { N: 15.0, NE: 12.0, E: 10.0, SE: 9.0, S: 10.0, SW: 11.0, W: 16.0, NW: 17.0 },
  },
  ОРН: {
    id: 'ОРН',
    name: 'Оренбург',
    region: 'Российская Федерация (Приволжский ФО, Оренбургская обл.)',
    A: 200,
    t_v: 28.4,
    u_avg: 4.3,
    eta_p: 1.0,
    windRose: { N: 14.0, NE: 12.0, E: 11.0, SE: 10.0, S: 11.0, SW: 12.0, W: 15.0, NW: 15.0 },
  },
  ТЛТ: {
    id: 'ТЛТ',
    name: 'Тольятти',
    region: 'Российская Федерация (Приволжский ФО, Самарская обл.)',
    A: 180,
    t_v: 26.4,
    u_avg: 4.2,
    eta_p: 1.0,
    windRose: { N: 12.0, NE: 11.0, E: 11.0, SE: 11.0, S: 13.0, SW: 15.0, W: 15.0, NW: 12.0 },
  },
  ТМН: {
    id: 'ТМН',
    name: 'Тюмень',
    region: 'Российская Федерация (Уральский ФО, Тюменская обл.)',
    A: 200,
    t_v: 23.9,
    u_avg: 3.6,
    eta_p: 1.0,
    windRose: { N: 13.0, NE: 11.0, E: 9.0, SE: 9.0, S: 12.0, SW: 15.0, W: 16.0, NW: 15.0 },
  },
  КМР: {
    id: 'КМР',
    name: 'Кемерово',
    region: 'Российская Федерация (Сибирский ФО, Кемеровская обл.)',
    A: 200,
    t_v: 24.4,
    u_avg: 3.5,
    eta_p: 1.0,
    windRose: { N: 10.0, NE: 12.0, E: 10.0, SE: 9.0, S: 16.0, SW: 19.0, W: 14.0, NW: 10.0 },
  },
  БРНЛ: {
    id: 'БРНЛ',
    name: 'Барнаул',
    region: 'Российская Федерация (Сибирский ФО, Алтайский край)',
    A: 200,
    t_v: 25.6,
    u_avg: 3.7,
    eta_p: 1.0,
    windRose: { N: 12.0, NE: 14.0, E: 11.0, SE: 9.0, S: 14.0, SW: 17.0, W: 13.0, NW: 10.0 },
  },
  НВКЗ: {
    id: 'НВКЗ',
    name: 'Новокузнецк',
    region: 'Российская Федерация (Сибирский ФО, Кемеровская обл.)',
    A: 200,
    t_v: 24.5,
    u_avg: 3.2,
    eta_p: 1.05,
    windRose: { N: 10.0, NE: 12.0, E: 10.0, SE: 10.0, S: 17.0, SW: 19.0, W: 13.0, NW: 9.0 },
  },
  БЛГВ: {
    id: 'БЛГВ',
    name: 'Благовещенск',
    region: 'Российская Федерация (Дальневосточный ФО, Амурская обл.)',
    A: 200,
    t_v: 26.8,
    u_avg: 3.1,
    eta_p: 1.0,
    windRose: { N: 14.0, NE: 12.0, E: 10.0, SE: 13.0, S: 15.0, SW: 12.0, W: 10.0, NW: 14.0 },
  },
  ПТГ: {
    id: 'ПТГ',
    name: 'Пятигорск',
    region: 'Российская Федерация (Северо-Кавказский ФО, Ставропольский край)',
    A: 200,
    t_v: 27.6,
    u_avg: 3.2,
    eta_p: 1.1,
    windRose: { N: 8.0, NE: 14.0, E: 20.0, SE: 12.0, S: 7.0, SW: 10.0, W: 18.0, NW: 11.0 },
  },
  МХЧ: {
    id: 'МХЧ',
    name: 'Махачкала',
    region: 'Российская Федерация (Северо-Кавказский ФО, Респ. Дагестан)',
    A: 200,
    t_v: 29.4,
    u_avg: 4.9,
    eta_p: 1.05,
    windRose: { N: 11.0, NE: 12.0, E: 14.0, SE: 22.0, S: 10.0, SW: 7.0, W: 9.0, NW: 15.0 },
  },

  // === Республика Молдова ===
  КИШ: {
    id: 'КИШ',
    name: 'Кишинёв',
    region: 'Республика Молдова',
    A: 180,
    t_v: 28.4,
    u_avg: 3.4,
    eta_p: 1.0,
    windRose: { N: 18.0, NE: 10.0, E: 7.0, SE: 10.0, S: 12.0, SW: 10.0, W: 11.0, NW: 22.0 },
  },
  БЛЦ: {
    id: 'БЛЦ',
    name: 'Бельцы',
    region: 'Республика Молдова',
    A: 180,
    t_v: 27.6,
    u_avg: 3.6,
    eta_p: 1.0,
    windRose: { N: 16.0, NE: 9.0, E: 8.0, SE: 11.0, S: 13.0, SW: 11.0, W: 12.0, NW: 20.0 },
  },
  ТРС: {
    id: 'ТРС',
    name: 'Тирасполь',
    region: 'Республика Молдова',
    A: 180,
    t_v: 28.6,
    u_avg: 3.5,
    eta_p: 1.0,
    windRose: { N: 19.0, NE: 10.0, E: 6.0, SE: 10.0, S: 13.0, SW: 11.0, W: 11.0, NW: 20.0 },
  },

  // === Украина ===
  КИЕВ: {
    id: 'КИЕВ',
    name: 'Киев',
    region: 'Украина',
    A: 180,
    t_v: 25.6,
    u_avg: 3.4,
    eta_p: 1.0,
    windRose: { N: 18.0, NE: 12.0, E: 8.0, SE: 7.0, S: 5.0, SW: 8.0, W: 18.0, NW: 24.0 },
  },
  ОДС: {
    id: 'ОДС',
    name: 'Одесса',
    region: 'Украина',
    A: 200,
    t_v: 26.9,
    u_avg: 4.8,
    eta_p: 1.0,
    windRose: { N: 22.0, NE: 8.0, E: 3.0, SE: 6.0, S: 15.0, SW: 12.0, W: 12.0, NW: 22.0 },
  },
  ХРК: {
    id: 'ХРК',
    name: 'Харьков',
    region: 'Украина',
    A: 180,
    t_v: 26.2,
    u_avg: 3.9,
    eta_p: 1.0,
    windRose: { N: 13.0, NE: 14.0, E: 14.0, SE: 11.0, S: 8.0, SW: 11.0, W: 15.0, NW: 14.0 },
  },
  ДНП: {
    id: 'ДНП',
    name: 'Днепр',
    region: 'Украина',
    A: 180,
    t_v: 27.6,
    u_avg: 4.0,
    eta_p: 1.0,
    windRose: { N: 15.0, NE: 14.0, E: 13.0, SE: 10.0, S: 9.0, SW: 10.0, W: 14.0, NW: 15.0 },
  },
  ДНЦ: {
    id: 'ДНЦ',
    name: 'Донецк',
    region: 'Украина',
    A: 200,
    t_v: 27.2,
    u_avg: 4.5,
    eta_p: 1.0,
    windRose: { N: 12.0, NE: 15.0, E: 18.0, SE: 11.0, S: 8.0, SW: 10.0, W: 14.0, NW: 12.0 },
  },
  ЛЬВ: {
    id: 'ЛЬВ',
    name: 'Львов',
    region: 'Украина',
    A: 160,
    t_v: 23.1,
    u_avg: 3.8,
    eta_p: 1.0,
    windRose: { N: 8.0, NE: 7.0, E: 9.0, SE: 13.0, S: 13.0, SW: 16.0, W: 21.0, NW: 13.0 },
  },
  ЗПР: {
    id: 'ЗПР',
    name: 'Запорожье',
    region: 'Украина',
    A: 200,
    t_v: 28.1,
    u_avg: 4.1,
    eta_p: 1.0,
    windRose: { N: 14.0, NE: 15.0, E: 14.0, SE: 10.0, S: 10.0, SW: 11.0, W: 13.0, NW: 13.0 },
  },
  КРГ: {
    id: 'КРГ',
    name: 'Кривой Рог',
    region: 'Украина',
    A: 180,
    t_v: 27.5,
    u_avg: 4.2,
    eta_p: 1.0,
    windRose: { N: 15.0, NE: 13.0, E: 12.0, SE: 10.0, S: 10.0, SW: 11.0, W: 14.0, NW: 15.0 },
  },
  НКЛ: {
    id: 'НКЛ',
    name: 'Николаев',
    region: 'Украина',
    A: 200,
    t_v: 28.4,
    u_avg: 4.1,
    eta_p: 1.0,
    windRose: { N: 20.0, NE: 11.0, E: 6.0, SE: 8.0, S: 13.0, SW: 11.0, W: 12.0, NW: 19.0 },
  },
  ВНЦ: {
    id: 'ВНЦ',
    name: 'Винница',
    region: 'Украина',
    A: 180,
    t_v: 24.8,
    u_avg: 3.7,
    eta_p: 1.0,
    windRose: { N: 13.0, NE: 10.0, E: 9.0, SE: 11.0, S: 9.0, SW: 10.0, W: 19.0, NW: 19.0 },
  },
  ПЛТ: {
    id: 'ПЛТ',
    name: 'Полтава',
    region: 'Украина',
    A: 180,
    t_v: 26.2,
    u_avg: 3.8,
    eta_p: 1.0,
    windRose: { N: 14.0, NE: 12.0, E: 12.0, SE: 10.0, S: 9.0, SW: 11.0, W: 16.0, NW: 16.0 },
  },
  ЧРН: {
    id: 'ЧРН',
    name: 'Чернигов',
    region: 'Украина',
    A: 160,
    t_v: 24.7,
    u_avg: 3.6,
    eta_p: 1.0,
    windRose: { N: 16.0, NE: 11.0, E: 9.0, SE: 9.0, S: 8.0, SW: 10.0, W: 19.0, NW: 18.0 },
  },
  СУМ: {
    id: 'СУМ',
    name: 'Сумы',
    region: 'Украина',
    A: 180,
    t_v: 25.4,
    u_avg: 3.7,
    eta_p: 1.0,
    windRose: { N: 14.0, NE: 13.0, E: 11.0, SE: 10.0, S: 8.0, SW: 11.0, W: 17.0, NW: 16.0 },
  },
  ХРС: {
    id: 'ХРС',
    name: 'Херсон',
    region: 'Украина',
    A: 200,
    t_v: 28.6,
    u_avg: 4.1,
    eta_p: 1.0,
    windRose: { N: 19.0, NE: 12.0, E: 8.0, SE: 9.0, S: 12.0, SW: 11.0, W: 12.0, NW: 17.0 },
  },
  ЧРК: {
    id: 'ЧРК',
    name: 'Черкассы',
    region: 'Украина',
    A: 180,
    t_v: 25.9,
    u_avg: 3.7,
    eta_p: 1.0,
    windRose: { N: 16.0, NE: 11.0, E: 9.0, SE: 9.0, S: 8.0, SW: 10.0, W: 17.0, NW: 20.0 },
  },
  ХМЛ: {
    id: 'ХМЛ',
    name: 'Хмельницкий',
    region: 'Украина',
    A: 160,
    t_v: 24.2,
    u_avg: 3.9,
    eta_p: 1.0,
    windRose: { N: 11.0, NE: 9.0, E: 9.0, SE: 12.0, S: 10.0, SW: 12.0, W: 20.0, NW: 17.0 },
  },
  ЖТМ: {
    id: 'ЖТМ',
    name: 'Житомир',
    region: 'Украина',
    A: 160,
    t_v: 24.5,
    u_avg: 3.5,
    eta_p: 1.0,
    windRose: { N: 14.0, NE: 10.0, E: 8.0, SE: 9.0, S: 8.0, SW: 11.0, W: 20.0, NW: 20.0 },
  },
  РВН: {
    id: 'РВН',
    name: 'Ровно',
    region: 'Украина',
    A: 160,
    t_v: 23.9,
    u_avg: 3.8,
    eta_p: 1.0,
    windRose: { N: 11.0, NE: 9.0, E: 8.0, SE: 10.0, S: 10.0, SW: 13.0, W: 21.0, NW: 18.0 },
  },
  ИВФ: {
    id: 'ИВФ',
    name: 'Ивано-Франковск',
    region: 'Украина',
    A: 160,
    t_v: 24.0,
    u_avg: 3.2,
    eta_p: 1.05,
    windRose: { N: 9.0, NE: 8.0, E: 9.0, SE: 14.0, S: 12.0, SW: 14.0, W: 19.0, NW: 15.0 },
  },
  ТРН: {
    id: 'ТРН',
    name: 'Тернополь',
    region: 'Украина',
    A: 160,
    t_v: 23.7,
    u_avg: 3.9,
    eta_p: 1.0,
    windRose: { N: 10.0, NE: 8.0, E: 9.0, SE: 13.0, S: 11.0, SW: 13.0, W: 20.0, NW: 16.0 },
  },
  ЛЦК: {
    id: 'ЛЦК',
    name: 'Луцк',
    region: 'Украина',
    A: 160,
    t_v: 23.8,
    u_avg: 3.9,
    eta_p: 1.0,
    windRose: { N: 11.0, NE: 8.0, E: 8.0, SE: 10.0, S: 10.0, SW: 14.0, W: 21.0, NW: 18.0 },
  },
  УЖГ: {
    id: 'УЖГ',
    name: 'Ужгород',
    region: 'Украина',
    A: 160,
    t_v: 25.8,
    u_avg: 2.8,
    eta_p: 1.05,
    windRose: { N: 18.0, NE: 12.0, E: 7.0, SE: 9.0, S: 16.0, SW: 12.0, W: 11.0, NW: 15.0 },
  },
  МРП: {
    id: 'МРП',
    name: 'Мариуполь',
    region: 'Украина',
    A: 200,
    t_v: 27.6,
    u_avg: 4.9,
    eta_p: 1.0,
    windRose: { N: 12.0, NE: 16.0, E: 18.0, SE: 11.0, S: 10.0, SW: 12.0, W: 11.0, NW: 10.0 },
  },
  СМФ: {
    id: 'СМФ',
    name: 'Симферополь',
    region: 'Крым',
    A: 200,
    t_v: 27.8,
    u_avg: 4.2,
    eta_p: 1.05,
    windRose: { N: 12.0, NE: 18.0, E: 14.0, SE: 9.0, S: 8.0, SW: 12.0, W: 15.0, NW: 12.0 },
  },
  СЕВ: {
    id: 'СЕВ',
    name: 'Севастополь',
    region: 'Крым',
    A: 200,
    t_v: 26.8,
    u_avg: 4.5,
    eta_p: 1.05,
    windRose: { N: 11.0, NE: 16.0, E: 13.0, SE: 10.0, S: 11.0, SW: 13.0, W: 15.0, NW: 11.0 },
  },

  // === СНГ и ближнее зарубежье ===
  ЕРВ: {
    id: 'ЕРВ',
    name: 'Ереван',
    region: 'Республика Армения',
    A: 250,
    t_v: 32.8,
    u_avg: 2.7,
    eta_p: 1.1,
    windRose: { N: 12.0, NE: 30.0, E: 5.0, SE: 12.0, S: 16.0, SW: 14.0, W: 7.0, NW: 4.0 },
  },
  РИГ: {
    id: 'РИГ',
    name: 'Рига',
    region: 'Латвия',
    A: 160,
    t_v: 21.7,
    u_avg: 4.1,
    eta_p: 1.0,
    windRose: { N: 19.0, NE: 8.0, E: 6.0, SE: 8.0, S: 14.0, SW: 17.0, W: 12.0, NW: 16.0 },
  },
  ВЛН: {
    id: 'ВЛН',
    name: 'Вильнюс',
    region: 'Литва',
    A: 160,
    t_v: 22.3,
    u_avg: 3.9,
    eta_p: 1.0,
    windRose: { N: 13.0, NE: 9.0, E: 3.0, SE: 9.0, S: 18.0, SW: 15.0, W: 16.0, NW: 17.0 },
  },
  АЛМ: {
    id: 'АЛМ',
    name: 'Алматы',
    region: 'Республика Казахстан',
    A: 250,
    t_v: 29.9,
    u_avg: 2.3,
    eta_p: 1.1,
    windRose: { N: 12.0, NE: 10.0, E: 9.0, SE: 18.0, S: 20.0, SW: 12.0, W: 10.0, NW: 9.0 },
  },
  АСТН: {
    id: 'АСТН',
    name: 'Астана',
    region: 'Республика Казахстан',
    A: 200,
    t_v: 26.8,
    u_avg: 5.2,
    eta_p: 1.0,
    windRose: { N: 8.0, NE: 11.0, E: 12.0, SE: 10.0, S: 15.0, SW: 22.0, W: 14.0, NW: 8.0 },
  },
};

export const DEFAULT_CITY_ID = 'ХАБ';

// ============================================================================
// ХРАНИЛИЩЕ ПОЛЬЗОВАТЕЛЬСКИХ ГОРОДОВ (localStorage + события синхронизации)
// ============================================================================
const CUSTOM_CITIES_STORAGE_KEY = 'ecology_custom_cities_v1';
const CUSTOM_CITIES_EVENT = 'ecology_custom_cities_changed';

export function normalizeWindRose(input: Partial<WindRose>): WindRose {
  const raw: WindRose = {
    N: Math.max(0, Number(input.N) || 0),
    NE: Math.max(0, Number(input.NE) || 0),
    E: Math.max(0, Number(input.E) || 0),
    SE: Math.max(0, Number(input.SE) || 0),
    S: Math.max(0, Number(input.S) || 0),
    SW: Math.max(0, Number(input.SW) || 0),
    W: Math.max(0, Number(input.W) || 0),
    NW: Math.max(0, Number(input.NW) || 0),
  };
  const sum = WIND_DIRECTION_ORDER.reduce((acc, d) => acc + raw[d], 0);
  if (sum <= 0.0001) {
    return { N: 12.5, NE: 12.5, E: 12.5, SE: 12.5, S: 12.5, SW: 12.5, W: 12.5, NW: 12.5 };
  }
  const scaled: WindRose = { ...raw };
  let maxDir: WindDirection = 'N';
  let roundedSum = 0;
  for (const dir of WIND_DIRECTION_ORDER) {
    scaled[dir] = Math.round(((raw[dir] / sum) * 100) * 10) / 10;
    roundedSum += scaled[dir];
    if (scaled[dir] > scaled[maxDir]) maxDir = dir;
  }
  const diff = Math.round((100 - roundedSum) * 10) / 10;
  if (Math.abs(diff) > 0) {
    scaled[maxDir] = Math.round(Math.max(0, scaled[maxDir] + diff) * 10) / 10;
  }
  return scaled;
}

export function generateCityCodeFromName(name: string, takenIds?: Set<string>): string {
  const cleaned = name
    .trim()
    .toUpperCase()
    .replace(/[^А-ЯЁA-Z0-9]/g, '')
    .replace(/Ё/g, 'Е');
  const base = (cleaned.slice(0, 4) || 'ГОР').padEnd(2, 'Г');
  if (!takenIds || !takenIds.has(base)) return base;
  for (let i = 2; i <= 99; i++) {
    const candidate = `${base.slice(0, 5)}${i}`;
    if (!takenIds.has(candidate)) return candidate;
  }
  return `USR${Date.now().toString().slice(-4)}`;
}

export function sanitizeCityCode(rawCode: string): string {
  return rawCode
    .trim()
    .toUpperCase()
    .replace(/Ё/g, 'Е')
    .replace(/[^А-ЯA-Z0-9_]/g, '')
    .slice(0, 10);
}

export function getCustomCities(): Record<string, EcologyCityData> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(CUSTOM_CITIES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const result: Record<string, EcologyCityData> = {};
    for (const [k, val] of Object.entries(parsed)) {
      if (!val || typeof val !== 'object') continue;
      const item = val as Partial<EcologyCityData>;
      if (!item.name || typeof item.A !== 'number') continue;
      const code = sanitizeCityCode(item.id || k);
      if (!code || CITIES_DATA[code]) continue; // встроенные города защищены от перезаписи
      result[code] = {
        id: code,
        name: String(item.name).trim(),
        region: String(item.region || 'Пользовательский город').trim(),
        A: Number(item.A) || 160,
        t_v: Number(item.t_v) || 23,
        u_avg: Math.max(0.5, Number(item.u_avg) || 3.5),
        eta_p: Math.max(1.0, Number(item.eta_p) || 1.0),
        windRose: normalizeWindRose(item.windRose || {}),
        isCustom: true,
      };
    }
    return result;
  } catch {
    return {};
  }
}

export function getAllCitiesMap(): Record<string, EcologyCityData> {
  return {
    ...CITIES_DATA,
    ...getCustomCities(),
  };
}

export function getCityById(code: string, fallbackSnapshot?: EcologyCityData): EcologyCityData {
  const all = getAllCitiesMap();
  return all[code] ?? fallbackSnapshot ?? CITIES_DATA[DEFAULT_CITY_ID];
}

function emitCustomCitiesChanged(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(CUSTOM_CITIES_EVENT));
  }
}

export function saveCustomCity(city: EcologyCityData): EcologyCityData {
  if (typeof localStorage === 'undefined') {
    throw new Error('Хранилище localStorage недоступно.');
  }
  const cleanName = city.name.trim();
  if (!cleanName) {
    throw new Error('Укажите название города.');
  }
  const allExisting = getAllCitiesMap();
  let code = sanitizeCityCode(city.id);
  if (!code) {
    code = generateCityCodeFromName(cleanName, new Set(Object.keys(allExisting)));
  }
  if (CITIES_DATA[code]) {
    throw new Error(`Код города «${code}» уже занят встроенным справочником. Укажите другой шифр.`);
  }

  const normalized: EcologyCityData = {
    id: code,
    name: cleanName,
    region: city.region.trim() || 'Пользовательский город',
    A: Math.max(100, Math.min(350, Number(city.A) || 160)),
    t_v: Math.max(-20, Math.min(50, Number(city.t_v) || 23)),
    u_avg: Math.max(0.5, Math.min(20, Number(city.u_avg) || 3.5)),
    eta_p: Math.max(1.0, Math.min(4.0, Number(city.eta_p) || 1.0)),
    windRose: normalizeWindRose(city.windRose),
    isCustom: true,
  };

  const current = getCustomCities();
  current[code] = normalized;
  localStorage.setItem(CUSTOM_CITIES_STORAGE_KEY, JSON.stringify(current));
  emitCustomCitiesChanged();
  return normalized;
}

export function deleteCustomCity(code: string): void {
  if (typeof localStorage === 'undefined') return;
  const current = getCustomCities();
  if (!current[code]) return;
  delete current[code];
  localStorage.setItem(CUSTOM_CITIES_STORAGE_KEY, JSON.stringify(current));
  emitCustomCitiesChanged();
}

export function subscribeCustomCities(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === CUSTOM_CITIES_STORAGE_KEY) listener();
  };
  window.addEventListener(CUSTOM_CITIES_EVENT, listener);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CUSTOM_CITIES_EVENT, listener);
    window.removeEventListener('storage', onStorage);
  };
}
