/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Генератор автономной расчётной книги Microsoft Excel (.xlsx)
 * для курсовой работы по дисциплине «Инженерная экология» (БНТУ, ФЭС).
 * 9 листов с живыми формулами, выпадающими списками, проверкой ОНД-86 и нативными диаграммами.
 */

import ExcelJS from 'exceljs';
import { FullCourseworkCalculation } from '../logic/calculations';
import {
  WIND_DIRECTION_LABELS,
  WIND_DIRECTION_ORDER,
  getAllCitiesMap,
} from '../data/climate';
import {
  COLLECTORS_CATALOG,
  FUELS_CATALOG,
  FURNACES_CATALOG,
  K_NO2_CURVES,
  POLLUTANTS_STANDARDS,
  TERRITORY_ZONES,
} from '../data/ecologyCatalog';
import { ExcelChartSpec, injectChartsIntoXlsx } from './excelCharts';

const COLORS = {
  navyHeader: 'FF1E3A5F',
  slateSubHeader: 'FF334155',
  sectionBg: 'FFE2E8F0',
  inputFill: 'FFFFF9C4',
  inputFont: 'FF0D47A1',
  formulaFill: 'FFF8FAFC',
  accentFill: 'FFDBEAFE',
  okFill: 'FFDCFCE7',
  okFont: 'FF166534',
  warnFill: 'FFFEE2E2',
  warnFont: 'FF991B1B',
  border: 'FFCBD5E1',
  darkBorder: 'FF475569',
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: COLORS.border } },
  left: { style: 'thin', color: { argb: COLORS.border } },
  bottom: { style: 'thin', color: { argb: COLORS.border } },
  right: { style: 'thin', color: { argb: COLORS.border } },
};

const HEADER_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: COLORS.darkBorder } },
  left: { style: 'thin', color: { argb: COLORS.darkBorder } },
  bottom: { style: 'medium', color: { argb: COLORS.darkBorder } },
  right: { style: 'thin', color: { argb: COLORS.darkBorder } },
};

function colLetter(colIdx: number): string {
  let letter = '';
  let n = colIdx;
  while (n > 0) {
    const rem = (n - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter;
}

function styleTitleBanner(
  ws: ExcelJS.Worksheet,
  colsCount: number,
  text: string,
  subtitle?: string
) {
  const range = `A1:${colLetter(colsCount)}2`;
  ws.mergeCells(range);
  const cell = ws.getCell('A1');
  cell.value = subtitle ? `${text}\n${subtitle}` : text;
  cell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.navyHeader } };
  cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true, indent: 1 };
  ws.getRow(1).height = subtitle ? 22 : 26;
  ws.getRow(2).height = subtitle ? 22 : 16;
}

function styleSectionRow(ws: ExcelJS.Worksheet, rowNum: number, colCount: number, title: string) {
  const endCol = colLetter(colCount);
  ws.mergeCells(`A${rowNum}:${endCol}${rowNum}`);
  const cell = ws.getCell(`A${rowNum}`);
  cell.value = title;
  cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.sectionBg } };
  cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(rowNum).height = 22;
  for (let c = 1; c <= colCount; c++) {
    ws.getCell(rowNum, c).border = HEADER_BORDER;
  }
}

function styleTableHeader(ws: ExcelJS.Worksheet, rowNum: number, headers: string[]) {
  ws.getRow(rowNum).height = 24;
  headers.forEach((h, i) => {
    const cell = ws.getCell(rowNum, i + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.slateSubHeader } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = HEADER_BORDER;
  });
}

function styleInputCell(cell: ExcelJS.Cell, numFmt = '0.00') {
  cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: COLORS.inputFont } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.inputFill } };
  cell.alignment = { vertical: 'middle', horizontal: 'center' };
  cell.border = THIN_BORDER;
  cell.numFmt = numFmt;
}

function styleFormulaCell(cell: ExcelJS.Cell, numFmt = '0.00', bold = false, accent = false) {
  cell.font = { name: 'Calibri', size: 10.5, bold, color: { argb: 'FF0F172A' } };
  cell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: accent ? COLORS.accentFill : COLORS.formulaFill },
  };
  cell.alignment = { vertical: 'middle', horizontal: 'center' };
  cell.border = THIN_BORDER;
  cell.numFmt = numFmt;
}

function styleLabelCell(cell: ExcelJS.Cell, bold = false) {
  cell.font = { name: 'Calibri', size: 10.5, bold, color: { argb: 'FF1E293B' } };
  cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  cell.border = THIN_BORDER;
}

export async function buildCourseworkWorkbook(
  calc: FullCourseworkCalculation
): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'БНТУ Инженерная экология';
  wb.created = new Date();
  wb.properties.date1904 = false;

  const ov = calc.cipher.overrides || {};
  const econOv = ov.economicsOverrides || {};

  // =========================================================================
  // 1. СПРАВОЧНЫЕ ЛИСТЫ
  // =========================================================================
  const wsCities = wb.addWorksheet('Справ_Города');
  const allCitiesMap = getAllCitiesMap();
  const cityList = Object.values(allCitiesMap);
  if (!allCitiesMap[calc.city.id]) {
    cityList.push(calc.city);
  }
  styleTableHeader(wsCities, 1, [
    'Код',
    'Город',
    'Регион',
    'A',
    'tв, °C',
    'uср, м/с',
    'ηр',
    'С, %',
    'СВ, %',
    'В, %',
    'ЮВ, %',
    'Ю, %',
    'ЮЗ, %',
    'З, %',
    'СЗ, %',
  ]);
  cityList.forEach((c, idx) => {
    const r = idx + 2;
    const row = wsCities.getRow(r);
    row.values = [
      c.id,
      c.name,
      c.region,
      c.A,
      c.t_v,
      c.u_avg,
      c.eta_p,
      c.windRose.N,
      c.windRose.NE,
      c.windRose.E,
      c.windRose.SE,
      c.windRose.S,
      c.windRose.SW,
      c.windRose.W,
      c.windRose.NW,
    ];
    for (let col = 1; col <= 15; col++) {
      wsCities.getCell(r, col).border = THIN_BORDER;
      wsCities.getCell(r, col).alignment = {
        vertical: 'middle',
        horizontal: col <= 3 ? 'left' : 'center',
      };
    }
  });
  wsCities.columns = [
    { width: 8 },
    { width: 18 },
    { width: 32 },
    { width: 8 },
    { width: 9 },
    { width: 10 },
    { width: 8 },
    ...Array(8).fill({ width: 8 }),
  ];
  const citiesEndRow = cityList.length + 1;

  const wsFuels = wb.addWorksheet('Справ_Топливо');
  const fuelList = Object.values(FUELS_CATALOG);
  styleTableHeader(wsFuels, 1, [
    'Код',
    'Наименование топлива',
    'Марка',
    'Wᵖ, %',
    'Aᵖ, %',
    'Sᵖ, %',
    'Qнᵖ, МДж/кг',
    'Lг⁰, м³/кг',
    'Кривая NO₂',
    'Газ (1/0)',
    'Мазут (1/0)',
    'Плотность, кг/м³',
  ]);
  fuelList.forEach((f, idx) => {
    const r = idx + 2;
    wsFuels.getRow(r).values = [
      f.id,
      f.name,
      f.mark,
      f.Wp,
      f.Ap,
      f.Sp,
      f.Qnp,
      f.Lg0,
      f.kNo2Curve,
      f.isGas ? 1 : 0,
      f.isLiquid ? 1 : 0,
      f.density ?? 1.0,
    ];
    for (let col = 1; col <= 12; col++) {
      wsFuels.getCell(r, col).border = THIN_BORDER;
      wsFuels.getCell(r, col).alignment = {
        vertical: 'middle',
        horizontal: col <= 3 ? 'left' : 'center',
      };
    }
  });
  wsFuels.columns = [
    { width: 16 },
    { width: 44 },
    { width: 14 },
    { width: 9 },
    { width: 9 },
    { width: 9 },
    { width: 13 },
    { width: 12 },
    { width: 11 },
    { width: 10 },
    { width: 11 },
    { width: 14 },
  ];
  const fuelsEndRow = fuelList.length + 1;

  const wsEquip = wb.addWorksheet('Справ_Оборудование');
  const furnaceList = Object.values(FURNACES_CATALOG);
  const collectorList = Object.values(COLLECTORS_CATALOG);
  styleTableHeader(wsEquip, 1, [
    'ID топки',
    'Наименование топочного устройства',
    'f',
    'α',
    'q₃, %',
    'q₄, %',
    'R',
    "η'SO₂",
    'β',
  ]);
  furnaceList.forEach((fn, idx) => {
    const r = idx + 2;
    wsEquip.getRow(r).values = [
      fn.id,
      fn.name,
      fn.f,
      fn.alpha,
      fn.q3,
      fn.q4,
      fn.R,
      fn.etaSO2_furnace,
      fn.beta,
    ];
    for (let col = 1; col <= 9; col++) wsEquip.getCell(r, col).border = THIN_BORDER;
  });
  const furnStart = 2;
  const furnEnd = furnaceList.length + 1;

  const colHeaderRow = furnEnd + 2;
  styleTableHeader(wsEquip, colHeaderRow, [
    'ID золоуловителя',
    'Наименование газоочистного аппарата',
    'Кратко',
    'ηз',
    'η"SO₂',
    'ΔP, Па',
    'Зкап, у.е.',
    '—',
    '—',
  ]);
  const colStart = colHeaderRow + 1;
  collectorList.forEach((colItem, idx) => {
    const r = colStart + idx;
    wsEquip.getRow(r).values = [
      colItem.id,
      colItem.name,
      colItem.shortName,
      colItem.etaAsh,
      colItem.etaSO2_collector,
      colItem.deltaP,
      colItem.capitalCost,
      '',
      '',
    ];
    for (let col = 1; col <= 9; col++) wsEquip.getCell(r, col).border = THIN_BORDER;
  });
  const colEnd = colStart + collectorList.length - 1;
  wsEquip.columns = [
    { width: 18 },
    { width: 52 },
    { width: 24 },
    { width: 10 },
    { width: 10 },
    { width: 10 },
    { width: 12 },
    { width: 10 },
    { width: 10 },
  ];

  const wsPdk = wb.addWorksheet('Справ_ПДК');
  styleTableHeader(wsPdk, 1, [
    'ID',
    'Загрязняющее вещество',
    'Формула',
    'Класс',
    'ПДКмр, мг/м³',
    'ПДКсс, мг/м³',
    'α (КОП)',
    'Ai, усл.т/т',
    'Ставка налога, у.е./т',
  ]);
  const stdList = Object.values(POLLUTANTS_STANDARDS);
  stdList.forEach((s, idx) => {
    const r = idx + 2;
    wsPdk.getRow(r).values = [
      s.id,
      s.name,
      s.formula,
      s.hazardClass,
      s.pdkMr,
      s.pdkSs,
      s.alphaKop,
      s.Ai,
      s.taxRate,
    ];
    for (let col = 1; col <= 9; col++) wsPdk.getCell(r, col).border = THIN_BORDER;
  });
  // Зоны территории (строки 9..13)
  styleTableHeader(wsPdk, 9, ['ID зоны', 'Зона территории', 'δ', '', '', '', '', '', '']);
  TERRITORY_ZONES.forEach((z, idx) => {
    const r = 10 + idx;
    wsPdk.getRow(r).values = [z.id, z.name, z.delta];
    for (let col = 1; col <= 3; col++) wsPdk.getCell(r, col).border = THIN_BORDER;
  });
  // Кривые K_NO2 (строки 16..24)
  styleTableHeader(wsPdk, 16, [
    'Qp, МВт',
    'Кривая 1 (газ/мазут)',
    'Кривая 2 (антрацит)',
    'Кривая 3 (бурый уголь)',
    'Кривая 4 (каменный уголь)',
    '',
    '',
    '',
    '',
  ]);
  const c1 = K_NO2_CURVES[1];
  const c2 = K_NO2_CURVES[2];
  const c3 = K_NO2_CURVES[3];
  const c4 = K_NO2_CURVES[4];
  for (let i = 0; i < c1.length; i++) {
    const r = 17 + i;
    wsPdk.getRow(r).values = [c1[i].qpMw, c1[i].k, c2[i].k, c3[i].k, c4[i].k];
    for (let col = 1; col <= 5; col++) wsPdk.getCell(r, col).border = THIN_BORDER;
  }
  wsPdk.columns = [
    { width: 14 },
    { width: 32 },
    { width: 20 },
    { width: 20 },
    { width: 22 },
    { width: 14 },
    { width: 12 },
    { width: 14 },
    { width: 18 },
  ];

  // =========================================================================
  // 2. ЛИСТ «Исходные_и_Климат»
  // =========================================================================
  const wsInput = wb.addWorksheet('Исходные_и_Климат');
  styleTitleBanner(
    wsInput,
    7,
    'ИНЖЕНЕРНАЯ ЭКОЛОГИЯ — ИСХОДНЫЕ ДАННЫЕ, КЛИМАТ И ПАРАМЕТРЫ КОТЕЛЬНОЙ',
    `БНТУ · г. ${calc.city.name} · ${calc.fuel.name} · ${calc.collector.shortName} · Жёлтые ячейки редактируются`
  );

  wsInput.mergeCells('A4:C4');
  wsInput.getCell('A4').value = '1. ПАРАМЕТРЫ ОБЪЕКТА И ВЫБОР ОБОРУДОВАНИЯ';
  wsInput.getCell('A4').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
  wsInput.getCell('A4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.sectionBg } };
  ['A4', 'B4', 'C4'].forEach((ref) => { wsInput.getCell(ref).border = HEADER_BORDER; });

  wsInput.mergeCells('E4:G4');
  wsInput.getCell('E4').value = '2. КЛИМАТ ГОРОДА И СВОЙСТВА ТОПЛИВА';
  wsInput.getCell('E4').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
  wsInput.getCell('E4').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.sectionBg } };
  ['E4', 'F4', 'G4'].forEach((ref) => { wsInput.getCell(ref).border = HEADER_BORDER; });

  const inputRows: Array<{
    row: number;
    label: string;
    sym: string;
    val: string | number;
    fmt: string;
    listFormula?: string;
  }> = [
    { row: 5, label: 'Город строительства', sym: 'Город', val: calc.city.name, fmt: '@', listFormula: `'Справ_Города'!$B$2:$B$${citiesEndRow}` },
    { row: 6, label: 'Вид топлива', sym: 'Топливо', val: calc.fuel.name, fmt: '@', listFormula: `'Справ_Топливо'!$B$2:$B$${fuelsEndRow}` },
    { row: 7, label: 'Топочное устройство', sym: 'Топка', val: calc.furnace.name, fmt: '@', listFormula: `'Справ_Оборудование'!$B$${furnStart}:$B$${furnEnd}` },
    { row: 8, label: 'Газоочистное устройство', sym: 'Золоул.', val: calc.collector.name, fmt: '@', listFormula: `'Справ_Оборудование'!$B$${colStart}:$B$${colEnd}` },
    { row: 9, label: 'Годовой расход топлива', sym: 'Bт', val: calc.inputs.fuelAnnual, fmt: '0.00' },
    { row: 10, label: 'Часы работы в году', sym: 'τ, ч/г', val: calc.inputs.operatingHours, fmt: '0' },
    { row: 11, label: 'Высота дымовой трубы', sym: 'H, м', val: calc.inputs.stackHeight, fmt: '0.0' },
    { row: 12, label: 'Скорость газов на выходе', sym: 'w₀, м/с', val: calc.inputs.gasVelocity, fmt: '0.00' },
    { row: 13, label: 'Температура дымовых газов', sym: 'tд, °C', val: calc.inputs.flueGasTemp, fmt: '0.0' },
    { row: 14, label: 'Контрольная точка X', sym: 'X, м', val: calc.inputs.controlPointX, fmt: '0' },
    { row: 15, label: 'Контрольная точка Y', sym: 'Y, м', val: calc.inputs.controlPointY, fmt: '0' },
    { row: 16, label: 'Доля фоновой концентрации', sym: 'k_ф', val: calc.inputs.backgroundFraction, fmt: '0.00' },
    { row: 17, label: 'Режим ветра для t_y', sym: 'u_m/u_avg', val: calc.inputs.windSpeedMode, fmt: '@', listFormula: '"u_m,u_avg"' },
  ];

  inputRows.forEach((item) => {
    wsInput.getRow(item.row).height = 20;
    wsInput.getCell(`A${item.row}`).value = item.label;
    styleLabelCell(wsInput.getCell(`A${item.row}`));
    wsInput.getCell(`B${item.row}`).value = item.sym;
    styleLabelCell(wsInput.getCell(`B${item.row}`));
    wsInput.getCell(`B${item.row}`).alignment = { vertical: 'middle', horizontal: 'center' };
    const c = wsInput.getCell(`C${item.row}`);
    c.value = item.val;
    styleInputCell(c, item.fmt);
    if (item.listFormula) {
      c.dataValidation = {
        type: 'list',
        allowBlank: false,
        formulae: [item.listFormula],
      };
    }
  });

  const cityLookup = (col: string) =>
    `INDEX('Справ_Города'!$${col}$2:$${col}$${citiesEndRow},MATCH($C$5,'Справ_Города'!$B$2:$B$${citiesEndRow},0))`;
  const fuelLookup = (col: string) =>
    `INDEX('Справ_Топливо'!$${col}$2:$${col}$${fuelsEndRow},MATCH($C$6,'Справ_Топливо'!$B$2:$B$${fuelsEndRow},0))`;
  const furnLookup = (col: string) =>
    `INDEX('Справ_Оборудование'!$${col}$${furnStart}:$${col}$${furnEnd},MATCH($C$7,'Справ_Оборудование'!$B$${furnStart}:$B$${furnEnd},0))`;
  const colLookup = (col: string) =>
    `INDEX('Справ_Оборудование'!$${col}$${colStart}:$${col}$${colEnd},MATCH($C$8,'Справ_Оборудование'!$B$${colStart}:$B$${colEnd},0))`;

  const rightClimateFuelRows: Array<[number, string, string | number, boolean, string, string]> = [
    [5, 'Код города', cityLookup('A'), false, '@', 'СНиП'],
    [6, 'Коэфф. стратификации A', ov.cityA ?? cityLookup('D'), ov.cityA !== undefined, '0', 'ОНД-86'],
    [7, 'Температура жаркого месяца tв', ov.cityTv ?? cityLookup('E'), ov.cityTv !== undefined, '0.0', '°C'],
    [8, 'Среднегодовая скорость ветра uср', ov.cityUavg ?? cityLookup('F'), ov.cityUavg !== undefined, '0.00', 'м/с'],
    [9, 'Коэффициент рельефа ηр', ov.cityEtaP ?? cityLookup('G'), ov.cityEtaP !== undefined, '0.00', '—'],
    [10, 'Влажность топлива Wᵖ', ov.fuelWp ?? fuelLookup('D'), ov.fuelWp !== undefined, '0.0', '%'],
    [11, 'Зольность топлива Aᵖ', ov.fuelAp ?? fuelLookup('E'), ov.fuelAp !== undefined, '0.0', '%'],
    [12, 'Сернистость топлива Sᵖ', ov.fuelSp ?? fuelLookup('F'), ov.fuelSp !== undefined, '0.00', '%'],
    [13, 'Теплота сгорания Qнᵖ', ov.fuelQnp ?? fuelLookup('G'), ov.fuelQnp !== undefined, '0.00', 'МДж/кг(м³)'],
    [14, 'Теоретический объём газов Lг⁰', ov.fuelLg0 ?? fuelLookup('H'), ov.fuelLg0 !== undefined, '0.00', 'м³/кг(м³)'],
    [15, 'Номер кривой NO₂ (рис. 6.2)', fuelLookup('I'), false, '0', '1..4'],
    [16, 'Газообразное топливо (1/0)', fuelLookup('J'), false, '0', 'флаг'],
    [17, 'Плотность газа (привед.)', fuelLookup('L'), false, '0.00', 'кг/м³'],
    [18, 'Жидкое топливо мазут (1/0)', fuelLookup('K'), false, '0', 'флаг'],
  ];

  rightClimateFuelRows.forEach(([r, lbl, expr, isOv, fmt, unit]) => {
    wsInput.getCell(`E${r}`).value = lbl;
    styleLabelCell(wsInput.getCell(`E${r}`));
    const cell = wsInput.getCell(`F${r}`);
    if (isOv && typeof expr === 'number') {
      cell.value = expr;
      styleInputCell(cell, fmt);
    } else {
      cell.value = { formula: String(expr) };
      styleFormulaCell(cell, fmt);
    }
    wsInput.getCell(`G${r}`).value = unit;
    styleLabelCell(wsInput.getCell(`G${r}`));
  });

  // Строка 19: Секции 3 и 4
  wsInput.mergeCells('A19:C19');
  wsInput.getCell('A19').value = '3. ПАРАМЕТРЫ ТОПКИ И ЗОЛОУЛОВИТЕЛЯ';
  wsInput.getCell('A19').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
  wsInput.getCell('A19').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.sectionBg } };
  ['A19', 'B19', 'C19'].forEach((ref) => { wsInput.getCell(ref).border = HEADER_BORDER; });

  wsInput.mergeCells('E19:G19');
  wsInput.getCell('E19').value = '4. РОЗА ВЕТРОВ ПО 8 РУМБАМ (%)';
  wsInput.getCell('E19').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
  wsInput.getCell('E19').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.sectionBg } };
  ['E19', 'F19', 'G19'].forEach((ref) => { wsInput.getCell(ref).border = HEADER_BORDER; });

  const equipParamRows: Array<[number, string, string, string | number, boolean, string]> = [
    [20, 'Доля уноса золы f', 'f', ov.furnaceF ?? furnLookup('C'), ov.furnaceF !== undefined, '0.0000'],
    [21, 'Коэфф. избытка воздуха α', 'α', ov.furnaceAlpha ?? furnLookup('D'), ov.furnaceAlpha !== undefined, '0.00'],
    [22, 'Хим. неполнота сгорания q₃', 'q₃, %', ov.furnaceQ3 ?? furnLookup('E'), ov.furnaceQ3 !== undefined, '0.00'],
    [23, 'Мех. неполнота сгорания q₄', 'q₄, %', ov.furnaceQ4 ?? furnLookup('F'), ov.furnaceQ4 !== undefined, '0.0'],
    [24, 'Доля CO в продуктах R', 'R', ov.furnaceR ?? furnLookup('G'), ov.furnaceR !== undefined, '0.0'],
    [25, "Связывание SO₂ в топке η'SO₂", "η'SO₂", ov.furnaceEtaSO2 ?? furnLookup('H'), ov.furnaceEtaSO2 !== undefined, '0.00'],
    [26, 'Снижение NOx в топке β', 'β', ov.furnaceBeta ?? furnLookup('I'), ov.furnaceBeta !== undefined, '0.00'],
    [27, 'КПД золоуловителя ηз', 'ηз', econOv.collectorEtaAsh ?? ov.collectorEtaAsh ?? colLookup('D'), (econOv.collectorEtaAsh ?? ov.collectorEtaAsh) !== undefined, '0.00'],
    [28, 'КПД по SO₂ в аппарате η"SO₂', 'η"SO₂', econOv.collectorEtaSO2 ?? ov.collectorEtaSO2 ?? colLookup('E'), (econOv.collectorEtaSO2 ?? ov.collectorEtaSO2) !== undefined, '0.00'],
    [29, 'Сопротивление аппарата ΔP', 'ΔP, Па', econOv.collectorDeltaP ?? ov.collectorDeltaP ?? colLookup('F'), (econOv.collectorDeltaP ?? ov.collectorDeltaP) !== undefined, '0'],
    [30, 'Капитальные затраты Зкап', 'Зкап, у.е.', econOv.collectorCapitalCost ?? ov.collectorCapitalCost ?? colLookup('G'), (econOv.collectorCapitalCost ?? ov.collectorCapitalCost) !== undefined, '0'],
  ];

  equipParamRows.forEach(([r, lbl, sym, expr, isOv, fmt]) => {
    wsInput.getRow(r).height = 20;
    wsInput.getCell(`A${r}`).value = lbl;
    styleLabelCell(wsInput.getCell(`A${r}`));
    wsInput.getCell(`B${r}`).value = sym;
    styleLabelCell(wsInput.getCell(`B${r}`));
    wsInput.getCell(`B${r}`).alignment = { vertical: 'middle', horizontal: 'center' };
    const c = wsInput.getCell(`C${r}`);
    if (isOv && typeof expr === 'number') {
      c.value = expr;
      styleInputCell(c, fmt);
    } else {
      c.value = { formula: String(expr) };
      styleFormulaCell(c, fmt);
    }
  });

  const windColLetters = ['H', 'I', 'J', 'K', 'L', 'M', 'N', 'O'];
  WIND_DIRECTION_ORDER.forEach((dir, idx) => {
    const r = 20 + idx;
    wsInput.getCell(`E${r}`).value = `${WIND_DIRECTION_LABELS[dir]} (${dir})`;
    styleLabelCell(wsInput.getCell(`E${r}`));
    const hasOv = ov.windRoseOverride && ov.windRoseOverride[dir] !== undefined;
    const cell = wsInput.getCell(`F${r}`);
    if (hasOv) {
      cell.value = calc.windRose[dir];
      styleInputCell(cell, '0.0');
    } else {
      cell.value = { formula: cityLookup(windColLetters[idx]) };
      styleFormulaCell(cell, '0.0');
    }
    wsInput.getCell(`G${r}`).value = '%';
    styleLabelCell(wsInput.getCell(`G${r}`));
  });
  wsInput.getCell('E28').value = 'Сумма розы ветров';
  styleLabelCell(wsInput.getCell('E28'), true);
  wsInput.getCell('F28').value = { formula: 'SUM(F20:F27)' };
  styleFormulaCell(wsInput.getCell('F28'), '0.0', true, true);
  wsInput.getCell('G28').value = '%';
  styleLabelCell(wsInput.getCell('G28'), true);

  wsInput.columns = [
    { width: 34 },
    { width: 14 },
    { width: 26 },
    { width: 3 },
    { width: 32 },
    { width: 16 },
    { width: 14 },
  ];

  // =========================================================================
  // 3. ЛИСТ «Выбросы_ЗВ» (Раздел 3)
  // =========================================================================
  const wsEm = wb.addWorksheet('Выбросы_ЗВ');
  styleTitleBanner(
    wsEm,
    10,
    'РАЗДЕЛ 3. РАСЧЁТ МАССОВЫХ И ВАЛОВЫХ ВЫБРОСОВ ЗАГРЯЗНЯЮЩИХ ВЕЩЕСТВ',
    'Все значения рассчитываются автоматически по формулам методики Б. М. Хрусталёва (Глава VI)'
  );
  styleSectionRow(wsEm, 4, 10, '3.1 РАСХОДЫ ТОПЛИВА, ТЕПЛОВАЯ МОЩНОСТЬ И УДЕЛЬНЫЕ ПОКАЗАТЕЛИ');

  const sec3Meta: Array<[number, string, string, string | number, string, string]> = [
    [5, 'Секундный расход топлива Bс', 'Bс', "('Исходные_и_Климат'!C9*1000000)/('Исходные_и_Климат'!C10*3600)", '0.00', 'г/с (дм³/с для газа)'],
    [6, 'Часовой расход топлива Bч', 'Bч', "('Исходные_и_Климат'!C9*1000)/'Исходные_и_Климат'!C10", '0.0', 'кг/ч (м³/ч для газа)'],
    [7, 'Тепловая мощность котлоагрегата Qp', 'Qp', "'Исходные_и_Климат'!F13*C5", '0.0', 'кВт'],
    [8, 'Тепловая мощность Qp, МВт', 'Qp', 'C7/1000', '0.000', 'МВт'],
    [9, 'Удельный выход оксида углерода C_CO', 'C_CO', "'Исходные_и_Климат'!C22*'Исходные_и_Климат'!C24*'Исходные_и_Климат'!F13", '0.000', 'кг/т'],
    [10, 'Удельный выброс K_NO₂ (рис. 6.2)', 'K_NO₂', ov.kNo2Override !== undefined ? ov.kNo2Override : `INDEX('Справ_ПДК'!$B$17:$E$24,MATCH(MAX(0.5,MIN(120,C8)),'Справ_ПДК'!$A$17:$A$24,1),'Исходные_и_Климат'!F15)`, '0.000', 'кг/ГДж'],
    [11, 'Коэффициент перевода г/с → т/год', 'k_год', "('Исходные_и_Климат'!C10*3600)/1000000", '0.0000', 'т·с/(г·год)'],
    [12, 'Удельный выход V₂O₅ (для мазута S≥0.4%)', 'q_V2O5', "IF(AND('Исходные_и_Климат'!F18=1,'Исходные_и_Климат'!F12>=0.4),MAX(0,95.4*'Исходные_и_Климат'!F12-31.6),0)", '0.0', 'г/т'],
  ];

  sec3Meta.forEach(([r, lbl, sym, expr, fmt, unit]) => {
    wsEm.getRow(r).height = 20;
    wsEm.getCell(`A${r}`).value = lbl;
    styleLabelCell(wsEm.getCell(`A${r}`));
    wsEm.getCell(`B${r}`).value = sym;
    styleLabelCell(wsEm.getCell(`B${r}`));
    wsEm.getCell(`B${r}`).alignment = { vertical: 'middle', horizontal: 'center' };
    const c = wsEm.getCell(`C${r}`);
    if (typeof expr === 'number') {
      c.value = expr;
      styleInputCell(c, fmt);
    } else {
      c.value = { formula: expr };
      styleFormulaCell(c, fmt, r === 8 || r === 10, r === 8);
    }
    wsEm.getCell(`D${r}`).value = unit;
    styleLabelCell(wsEm.getCell(`D${r}`));
  });

  styleSectionRow(wsEm, 14, 10, '3.2 СВОДНАЯ ВЕДОМОСТЬ ВЫБРОСОВ ЗВ (ТАБЛИЦА 3.1)');
  styleTableHeader(wsEm, 15, [
    'Загрязняющее вещество',
    'Формула',
    'Класс',
    'ПДКмр, мг/м³',
    'ПДКсс, мг/м³',
    'M без оч., г/с',
    "M' без оч., т/год",
    'M факт, г/с',
    "M' факт, т/год",
    'Доля, %',
  ]);

  const emFormulas: Array<[number, string, string, string]> = [
    [
      2,
      "IF('Исходные_и_Климат'!$F$16=1,0,$C$5*'Исходные_и_Климат'!$F$11*'Исходные_и_Климат'!$C$20)",
      "F16*(1-'Исходные_и_Климат'!$C$27)",
      'ash',
    ],
    [
      3,
      "0.02*$C$5*IF('Исходные_и_Климат'!$F$16=1,'Исходные_и_Климат'!$F$17,1)*'Исходные_и_Климат'!$F$12*(1-'Исходные_и_Климат'!$C$25)",
      "F17*(1-'Исходные_и_Климат'!$C$28)",
      'so2',
    ],
    [
      4,
      "0.001*$C$5*$C$9*(1-'Исходные_и_Климат'!$C$23/100)",
      'F18',
      'co',
    ],
    [
      5,
      "0.001*$C$5*'Исходные_и_Климат'!$F$13*$C$10*(1-'Исходные_и_Климат'!$C$26)",
      'F19',
      'no2',
    ],
    [
      6,
      "IF(AND('Исходные_и_Климат'!$F$18=1,'Исходные_и_Климат'!$F$12>=0.4),($C$5*$C$12)/1000000,0)",
      "F20*(1-'Исходные_и_Климат'!$C$27*0.5)",
      'v2o5',
    ],
  ];

  emFormulas.forEach(([pdkRow, fNoClean, fActual], idx) => {
    const r = 16 + idx;
    wsEm.getRow(r).height = 20;
    wsEm.getCell(`A${r}`).value = { formula: `'Справ_ПДК'!B${pdkRow}` };
    styleLabelCell(wsEm.getCell(`A${r}`));
    wsEm.getCell(`B${r}`).value = { formula: `'Справ_ПДК'!C${pdkRow}` };
    styleFormulaCell(wsEm.getCell(`B${r}`), '@', true);
    wsEm.getCell(`C${r}`).value = { formula: `'Справ_ПДК'!D${pdkRow}` };
    styleFormulaCell(wsEm.getCell(`C${r}`), '0');
    wsEm.getCell(`D${r}`).value = { formula: `'Справ_ПДК'!E${pdkRow}` };
    styleFormulaCell(wsEm.getCell(`D${r}`), '0.000');
    wsEm.getCell(`E${r}`).value = { formula: `'Справ_ПДК'!F${pdkRow}` };
    styleFormulaCell(wsEm.getCell(`E${r}`), '0.000');
    wsEm.getCell(`F${r}`).value = { formula: fNoClean };
    styleFormulaCell(wsEm.getCell(`F${r}`), '0.000');
    wsEm.getCell(`G${r}`).value = { formula: `F${r}*$C$11` };
    styleFormulaCell(wsEm.getCell(`G${r}`), '0.00');
    wsEm.getCell(`H${r}`).value = { formula: fActual };
    styleFormulaCell(wsEm.getCell(`H${r}`), '0.000', true);
    wsEm.getCell(`I${r}`).value = { formula: `H${r}*$C$11` };
    styleFormulaCell(wsEm.getCell(`I${r}`), '0.00', true, true);
    wsEm.getCell(`J${r}`).value = { formula: `IF($I$21>0,(I${r}/$I$21)*100,0)` };
    styleFormulaCell(wsEm.getCell(`J${r}`), '0.0');
  });

  // Итого строка 21
  wsEm.getRow(21).height = 22;
  wsEm.mergeCells('A21:E21');
  wsEm.getCell('A21').value = 'ИТОГО ПО КОТЕЛЬНОЙ';
  styleLabelCell(wsEm.getCell('A21'), true);
  for (let c = 1; c <= 5; c++) wsEm.getCell(21, c).border = HEADER_BORDER;
  wsEm.getCell('F21').value = { formula: 'SUM(F16:F20)' };
  styleFormulaCell(wsEm.getCell('F21'), '0.000', true);
  wsEm.getCell('G21').value = { formula: 'SUM(G16:G20)' };
  styleFormulaCell(wsEm.getCell('G21'), '0.00', true);
  wsEm.getCell('H21').value = { formula: 'SUM(H16:H20)' };
  styleFormulaCell(wsEm.getCell('H21'), '0.000', true, true);
  wsEm.getCell('I21').value = { formula: 'SUM(I16:I20)' };
  styleFormulaCell(wsEm.getCell('I21'), '0.00', true, true);
  wsEm.getCell('J21').value = { formula: 'SUM(J16:J20)' };
  styleFormulaCell(wsEm.getCell('J21'), '0.0', true);

  wsEm.columns = [
    { width: 34 },
    { width: 12 },
    { width: 8 },
    { width: 13 },
    { width: 13 },
    { width: 15 },
    { width: 17 },
    { width: 14 },
    { width: 16 },
    { width: 11 },
  ];

  // =========================================================================
  // 4. ЛИСТ «Анализ_и_НДВ» (Раздел 4)
  // =========================================================================
  const wsNdv = wb.addWorksheet('Анализ_и_НДВ');
  styleTitleBanner(
    wsNdv,
    12,
    'РАЗДЕЛ 4. АНАЛИЗ ЗАГРЯЗНЕНИЯ АТМОСФЕРЫ И РАСЧЁТ НОРМАТИВОВ ДОПУСТИМЫХ ВЫБРОСОВ (НДВ)',
    'Дымовые газы Lд, диаметр устья D, параметры f, vм, m, n, группа суммации №7 и ведущий фактор Пi'
  );
  styleSectionRow(wsNdv, 4, 12, '4.1 ПАРАМЕТРЫ ИСТОЧНИКА ВЫБРОСОВ И КОЭФФИЦИЕНТЫ ОНД-86');

  const sec4Params: Array<[number, string, string, string, string, string]> = [
    [5, 'Объёмный расход дымовых газов Lд', 'Lд', "'Исходные_и_Климат'!C21*'Исходные_и_Климат'!F14*((273+'Исходные_и_Климат'!C13)/293)*'Выбросы_ЗВ'!C5*0.001", '0.000', 'м³/с'],
    [6, 'Диаметр устья дымовой трубы D', 'D', "SQRT((4*C5)/(PI()*'Исходные_и_Климат'!C12))", '0.000', 'м'],
    [7, 'Разность температур Δt = tд − tв', 'Δt', "MAX(1,'Исходные_и_Климат'!C13-'Исходные_и_Климат'!F7)", '0.0', '°C'],
    [8, 'Параметр f (ОНД-86)', 'f', "(1000*'Исходные_и_Климат'!C12^2*C6)/('Исходные_и_Климат'!C11^2*C7)", '0.000', '—'],
    [9, 'Параметр vм', 'vм', "0.65*POWER((C5*C7)/'Исходные_и_Климат'!C11,1/3)", '0.000', 'м/с'],
    [10, 'Коэффициент m', 'm', 'IF(C8<100,1/(0.67+0.1*SQRT(MAX(0,C8))+0.34*POWER(MAX(0,C8),1/3)),1.47/POWER(MAX(1,C8),1/3))', '0.000', '—'],
    [11, 'Коэффициент n', 'n', 'IF(C9>=2,1,IF(C9>=0.5,0.532*C9^2-2.13*C9+3.13,4.4*C9))', '0.000', '—'],
  ];

  sec4Params.forEach(([r, lbl, sym, formula, fmt, unit]) => {
    wsNdv.getRow(r).height = 20;
    wsNdv.getCell(`A${r}`).value = lbl;
    styleLabelCell(wsNdv.getCell(`A${r}`));
    wsNdv.getCell(`B${r}`).value = sym;
    styleLabelCell(wsNdv.getCell(`B${r}`));
    wsNdv.getCell(`B${r}`).alignment = { vertical: 'middle', horizontal: 'center' };
    wsNdv.getCell(`C${r}`).value = { formula };
    styleFormulaCell(wsNdv.getCell(`C${r}`), fmt, r <= 6, r === 5);
    wsNdv.getCell(`D${r}`).value = unit;
    styleLabelCell(wsNdv.getCell(`D${r}`));
  });

  styleSectionRow(wsNdv, 13, 12, '4.2 АНАЛИЗ ВЫБРОСОВ, ГРУППА СУММАЦИИ №7 И НДВ (ТАБЛИЦА 4.1)');
  styleTableHeader(wsNdv, 14, [
    'Вещество / Группа',
    'ПДКмр, мг/м³',
    'Фон Cф, мг/м³',
    'Коэфф. F',
    'C в устье, мг/м³',
    'Lп, м³/с',
    'Кратность R',
    'Показ. П, м³/с',
    'НДВ, г/с',
    "НДВ', т/год",
    'Превыш., т/год',
    'Статус НДВ',
  ]);

  const fExprs = [
    "IF('Исходные_и_Климат'!$C$27>=0.9,2,IF('Исходные_и_Климат'!$C$27>=0.75,2.5,3))",
    '1',
    '1',
    '1',
    '2',
  ];

  for (let i = 0; i < 5; i++) {
    const r = 15 + i;
    const emRow = 16 + i;
    wsNdv.getRow(r).height = 20;
    wsNdv.getCell(`A${r}`).value = { formula: `'Выбросы_ЗВ'!B${emRow}` };
    styleLabelCell(wsNdv.getCell(`A${r}`), true);
    wsNdv.getCell(`B${r}`).value = { formula: `'Выбросы_ЗВ'!D${emRow}` };
    styleFormulaCell(wsNdv.getCell(`B${r}`), '0.000');
    wsNdv.getCell(`C${r}`).value = { formula: `B${r}*'Исходные_и_Климат'!$C$16` };
    styleFormulaCell(wsNdv.getCell(`C${r}`), '0.0000');
    wsNdv.getCell(`D${r}`).value = { formula: fExprs[i] };
    styleFormulaCell(wsNdv.getCell(`D${r}`), '0.0');
    wsNdv.getCell(`E${r}`).value = { formula: `IF($C$5>0,('Выбросы_ЗВ'!H${emRow}/$C$5)*1000,0)` };
    styleFormulaCell(wsNdv.getCell(`E${r}`), '0.0');
    wsNdv.getCell(`F${r}`).value = { formula: `IF(B${r}>0,(1000*'Выбросы_ЗВ'!H${emRow})/B${r},0)` };
    styleFormulaCell(wsNdv.getCell(`F${r}`), '0');
    wsNdv.getCell(`G${r}`).value = { formula: `IF(B${r}>0,($C$6/('Исходные_и_Климат'!$C$11+$C$6))*(E${r}/B${r}),0)` };
    styleFormulaCell(wsNdv.getCell(`G${r}`), '0.0');
    wsNdv.getCell(`H${r}`).value = { formula: `F${r}*G${r}` };
    styleFormulaCell(wsNdv.getCell(`H${r}`), '0', true);
    wsNdv.getCell(`I${r}`).value = {
      formula: `(MAX(0,B${r}-C${r})*('Исходные_и_Климат'!$C$11^2)*POWER($C$5*$C$7,1/3))/('Исходные_и_Климат'!$F$6*$C$10*$C$11*'Исходные_и_Климат'!$F$9*D${r})`,
    };
    styleFormulaCell(wsNdv.getCell(`I${r}`), '0.000');
    wsNdv.getCell(`J${r}`).value = { formula: `I${r}*'Выбросы_ЗВ'!$C$11` };
    styleFormulaCell(wsNdv.getCell(`J${r}`), '0.00');
    wsNdv.getCell(`K${r}`).value = { formula: `MAX(0,'Выбросы_ЗВ'!I${emRow}-J${r})` };
    styleFormulaCell(wsNdv.getCell(`K${r}`), '0.00');
    wsNdv.getCell(`L${r}`).value = {
      formula: `IF('Выбросы_ЗВ'!I${emRow}<=J${r}+0.000001,"Соблюдено","Превышение НДВ")`,
    };
    styleFormulaCell(wsNdv.getCell(`L${r}`), '@', true);
  }

  // Строка 20: Группа суммации №7 (NO2 + SO2 -> NO2)
  wsNdv.getRow(20).height = 22;
  wsNdv.getCell('A20').value = 'Гр. №7 (NO₂ + SO₂)';
  styleLabelCell(wsNdv.getCell('A20'), true);
  wsNdv.getCell('B20').value = { formula: 'B18' };
  styleFormulaCell(wsNdv.getCell('B20'), '0.000');
  wsNdv.getCell('C20').value = { formula: 'C18' };
  styleFormulaCell(wsNdv.getCell('C20'), '0.0000');
  wsNdv.getCell('D20').value = 1;
  styleFormulaCell(wsNdv.getCell('D20'), '0.0');
  wsNdv.getCell('E20').value = { formula: 'E18+E16*(B18/B16)' };
  styleFormulaCell(wsNdv.getCell('E20'), '0.0', true);
  wsNdv.getCell('F20').value = {
    formula: "(1000*('Выбросы_ЗВ'!H19+'Выбросы_ЗВ'!H17*(B18/B16)))/B20",
  };
  styleFormulaCell(wsNdv.getCell('F20'), '0', true);
  wsNdv.getCell('G20').value = {
    formula: "($C$6/('Исходные_и_Климат'!$C$11+$C$6))*(E20/B20)",
  };
  styleFormulaCell(wsNdv.getCell('G20'), '0.0', true);
  wsNdv.getCell('H20').value = { formula: 'F20*G20' };
  styleFormulaCell(wsNdv.getCell('H20'), '0', true, true);
  wsNdv.getCell('I20').value = { formula: 'I18' };
  styleFormulaCell(wsNdv.getCell('I20'), '0.000');
  wsNdv.getCell('J20').value = { formula: 'J18' };
  styleFormulaCell(wsNdv.getCell('J20'), '0.00');
  wsNdv.getCell('K20').value = {
    formula: "MAX(0,('Выбросы_ЗВ'!H19+'Выбросы_ЗВ'!H17*(B18/B16))*'Выбросы_ЗВ'!$C$11-J20)",
  };
  styleFormulaCell(wsNdv.getCell('K20'), '0.00');
  wsNdv.getCell('L20').value = {
    formula: "IF(('Выбросы_ЗВ'!H19+'Выбросы_ЗВ'!H17*(B18/B16))<=I20+0.000001,\"Соблюдено\",\"Превышение НДВ\")",
  };
  styleFormulaCell(wsNdv.getCell('L20'), '@', true);

  // Ведущий фактор загрязнения (строки 22..27)
  styleSectionRow(wsNdv, 22, 12, '4.3 ВЕДУЩИЙ ФАКТОР ЗАГРЯЗНЕНИЯ АТМОСФЕРЫ ДЛЯ ОНД-86');
  wsNdv.getCell('A23').value = 'Максимальный показатель Π, м³/с';
  styleLabelCell(wsNdv.getCell('A23'), true);
  wsNdv.getCell('B23').value = { formula: 'MAX(H15,H17,H19,H20)' };
  styleFormulaCell(wsNdv.getCell('B23'), '0', true, true);

  wsNdv.getCell('A24').value = 'Ведущее вещество / группа';
  styleLabelCell(wsNdv.getCell('A24'), true);
  wsNdv.getCell('B24').value = {
    formula: 'IF(B23=H20,A20,IF(B23=H15,A15,IF(B23=H17,A17,A19)))',
  };
  styleFormulaCell(wsNdv.getCell('B24'), '@', true, true);

  wsNdv.getCell('A25').value = 'Приведённый выброс ведущего фактора M, г/с';
  styleLabelCell(wsNdv.getCell('A25'));
  wsNdv.getCell('B25').value = {
    formula:
      "IF(B23=H20,'Выбросы_ЗВ'!H19+'Выбросы_ЗВ'!H17*(B18/B16),IF(B23=H15,'Выбросы_ЗВ'!H16,IF(B23=H17,'Выбросы_ЗВ'!H18,'Выбросы_ЗВ'!H20)))",
  };
  styleFormulaCell(wsNdv.getCell('B25'), '0.000', true);

  wsNdv.getCell('A26').value = 'ПДКмр ведущего фактора, мг/м³';
  styleLabelCell(wsNdv.getCell('A26'));
  wsNdv.getCell('B26').value = { formula: 'IF(B23=H20,B20,IF(B23=H15,B15,IF(B23=H17,B17,B19)))' };
  styleFormulaCell(wsNdv.getCell('B26'), '0.000');

  wsNdv.getCell('A27').value = 'Фон Cф ведущего фактора, мг/м³';
  styleLabelCell(wsNdv.getCell('A27'));
  wsNdv.getCell('B27').value = { formula: 'IF(B23=H20,C20,IF(B23=H15,C15,IF(B23=H17,C17,C19)))' };
  styleFormulaCell(wsNdv.getCell('B27'), '0.0000');

  wsNdv.getCell('A28').value = 'Коэффициент F ведущего фактора';
  styleLabelCell(wsNdv.getCell('A28'));
  wsNdv.getCell('B28').value = { formula: 'IF(B23=H20,1,IF(B23=H15,D15,IF(B23=H17,D17,D19)))' };
  styleFormulaCell(wsNdv.getCell('B28'), '0.0');

  wsNdv.columns = [
    { width: 22 },
    { width: 13 },
    { width: 13 },
    { width: 10 },
    { width: 15 },
    { width: 12 },
    { width: 12 },
    { width: 14 },
    { width: 12 },
    { width: 13 },
    { width: 14 },
    { width: 18 },
  ];

  // =========================================================================
  // 5. ЛИСТ «КОП_СЗЗ_ОНД86» (Раздел 5 + Графики)
  // =========================================================================
  const wsDisp = wb.addWorksheet('КОП_СЗЗ_ОНД86');
  styleTitleBanner(
    wsDisp,
    9,
    'РАЗДЕЛ 5. КОП, РАСЧЁТ САНИТАРНО-ЗАЩИТНОЙ ЗОНЫ (СЗЗ) И РАССЕИВАНИЯ ПО ОНД-86',
    'Категория опасности предприятия, 8-румбовая СЗЗ, опасная скорость uм, Xм, Cм, Cx и Cy'
  );
  styleSectionRow(wsDisp, 4, 9, '5.1 КАТЕГОРИЯ ОПАСНОСТИ ПРЕДПРИЯТИЯ (КОП) И БАЗОВАЯ СЗЗ');

  wsDisp.getCell('A5').value = 'Категория опасности предприятия КОП';
  styleLabelCell(wsDisp.getCell('A5'), true);
  wsDisp.getCell('B5').value = {
    formula:
      "IF('Выбросы_ЗВ'!I16/'Выбросы_ЗВ'!E16>1,POWER('Выбросы_ЗВ'!I16/'Выбросы_ЗВ'!E16,'Справ_ПДК'!G2),0)" +
      "+IF('Выбросы_ЗВ'!I17/'Выбросы_ЗВ'!E17>1,POWER('Выбросы_ЗВ'!I17/'Выбросы_ЗВ'!E17,'Справ_ПДК'!G3),0)" +
      "+IF('Выбросы_ЗВ'!I18/'Выбросы_ЗВ'!E18>1,POWER('Выбросы_ЗВ'!I18/'Выбросы_ЗВ'!E18,'Справ_ПДК'!G4),0)" +
      "+IF('Выбросы_ЗВ'!I19/'Выбросы_ЗВ'!E19>1,POWER('Выбросы_ЗВ'!I19/'Выбросы_ЗВ'!E19,'Справ_ПДК'!G5),0)" +
      "+IF('Выбросы_ЗВ'!I20/'Выбросы_ЗВ'!E20>1,POWER('Выбросы_ЗВ'!I20/'Выбросы_ЗВ'!E20,'Справ_ПДК'!G6),0)",
  };
  styleFormulaCell(wsDisp.getCell('B5'), '0.0', true, true);

  wsDisp.getCell('A6').value = 'Категория опасности (I–IV)';
  styleLabelCell(wsDisp.getCell('A6'));
  wsDisp.getCell('B6').value = { formula: 'IF(B5>1000000,"I",IF(B5>10000,"II",IF(B5>1000,"III","IV")))' };
  styleFormulaCell(wsDisp.getCell('B6'), '@', true, true);

  wsDisp.getCell('A7').value = 'Базовая СЗЗ l₀, м';
  styleLabelCell(wsDisp.getCell('A7'));
  wsDisp.getCell('B7').value = { formula: 'IF(B5>1000000,1000,IF(B5>10000,500,IF(B5>1000,300,100)))' };
  styleFormulaCell(wsDisp.getCell('B7'), '0', true);

  styleSectionRow(wsDisp, 9, 9, '5.2 РАСЧЁТ ГРАНИЦЫ СЗЗ ПО РОЗЕ ВЕТРОВ (ТАБЛИЦА 5.1, ПРОТИВОПОЛОЖНЫЙ ПЕРЕНОС)');
  styleTableHeader(wsDisp, 10, ['Граница СЗЗ', 'P, %', 'P₀, %', 'l₀, м', 'Расчётная lр, м', 'Принятая lприн, м', 'Ветер ОТКУДА', '', '']);
  WIND_DIRECTION_ORDER.forEach((dir, idx) => {
    const r = 11 + idx;
    const oppIdx = (idx + 4) % 8;
    const oppDir = WIND_DIRECTION_ORDER[oppIdx];
    const oppWindRow = 20 + oppIdx;
    wsDisp.getCell(`A${r}`).value = `${WIND_DIRECTION_LABELS[dir]} (${dir})`;
    styleLabelCell(wsDisp.getCell(`A${r}`), true);
    wsDisp.getCell(`B${r}`).value = { formula: `'Исходные_и_Климат'!F${oppWindRow}` };
    styleFormulaCell(wsDisp.getCell(`B${r}`), '0.0');
    wsDisp.getCell(`C${r}`).value = 12.5;
    styleFormulaCell(wsDisp.getCell(`C${r}`), '0.0');
    wsDisp.getCell(`D${r}`).value = { formula: '$B$7' };
    styleFormulaCell(wsDisp.getCell(`D${r}`), '0');
    wsDisp.getCell(`E${r}`).value = { formula: `D${r}*(B${r}/C${r})` };
    styleFormulaCell(wsDisp.getCell(`E${r}`), '0.0');
    wsDisp.getCell(`F${r}`).value = { formula: `MAX(D${r},E${r})` };
    styleFormulaCell(wsDisp.getCell(`F${r}`), '0.0', true, true);
    wsDisp.getCell(`G${r}`).value = `${WIND_DIRECTION_LABELS[oppDir]} (${oppDir})`;
    styleLabelCell(wsDisp.getCell(`G${r}`));
  });

  styleSectionRow(wsDisp, 20, 9, '5.3 РАСЧЁТ РАССЕИВАНИЯ В АТМОСФЕРЕ ПО ОНД-86');
  const ondRows: Array<[number, string, string, string, string]> = [
    [21, 'Опасная скорость ветра uм', "IF('Анализ_и_НДВ'!C9<=0.5,0.5,IF('Анализ_и_НДВ'!C9<=2,'Анализ_и_НДВ'!C9,'Анализ_и_НДВ'!C9*(1+0.12*SQRT(MAX(0,'Анализ_и_НДВ'!C8)))))", '0.00', 'м/с'],
    [22, 'Коэффициент d', "IF('Анализ_и_НДВ'!C9<=0.5,2.48*(1+0.28*POWER(MAX(0,'Анализ_и_НДВ'!C8),1/3)),IF('Анализ_и_НДВ'!C9<=2,4.95*(1+0.28*POWER(MAX(0,'Анализ_и_НДВ'!C8),1/3)),7*SQRT('Анализ_и_НДВ'!C9)*(1+0.28*POWER(MAX(0,'Анализ_и_НДВ'!C8),1/3))))", '0.00', '—'],
    [23, 'Расстояние макс. концентрации Xм', "((5-'Анализ_и_НДВ'!B28)/4)*B22*'Исходные_и_Климат'!C11", '0.0', 'м'],
    [24, 'Макс. приземная концентрация Cм', "('Исходные_и_Климат'!F6*'Анализ_и_НДВ'!B25*'Анализ_и_НДВ'!B28*'Анализ_и_НДВ'!C10*'Анализ_и_НДВ'!C11*'Исходные_и_Климат'!F9)/(('Исходные_и_Климат'!C11^2)*POWER('Анализ_и_НДВ'!C5*'Анализ_и_НДВ'!C7,1/3))", '0.0000', 'мг/м³'],
    [25, 'Суммарная концентрация Cм + Cф', "B24+'Анализ_и_НДВ'!B27", '0.0000', 'мг/м³'],
    [26, 'Относительное расстояние X / Xм', "IF(B23>0,'Исходные_и_Климат'!C14/B23,0)", '0.000', '—'],
    [27, 'Коэффициент S₁', "IF(B26<=1,3*B26^4-8*B26^3+6*B26^2,IF(B26<=8,1.13/(0.13*B26^2+1),IF('Анализ_и_НДВ'!B28<=1.5,B26/(3.58*B26^2-35.2*B26+120),1/(0.1*B26^2+2.47*B26-17.8))))", '0.000', '—'],
    [28, 'Осевая концентрация Cx = S₁·Cм', 'B27*B24', '0.0000', 'мг/м³'],
    [29, 'Скорость ветра для расчёта ty', "IF('Исходные_и_Климат'!C17=\"u_m\",MIN(5,B21),MIN(5,'Исходные_и_Климат'!F8))", '0.00', 'м/с'],
    [30, 'Аргумент ty', "IF('Исходные_и_Климат'!C14>0,(B29*('Исходные_и_Климат'!C15^2))/('Исходные_и_Климат'!C14^2),0)", '0.000', '—'],
    [31, 'Коэффициент S₂', '1/POWER(1+5*B30+12.8*B30^2+17*B30^3+45.1*B30^4,2)', '0.000', '—'],
    [32, 'Концентрация в точке Cy = S₂·Cx', 'B31*B28', '0.0000', 'мг/м³'],
    [33, 'Действительная концентрация Cдейств', "B32+'Анализ_и_НДВ'!B27", '0.0000', 'мг/м³'],
    [34, 'Проверка условия Cдейств ≤ ПДКмр', "IF(B33<='Анализ_и_НДВ'!B26+0.000001,\"Соблюдено\",\"Превышение ПДК\")", '@', '% / статус'],
  ];

  ondRows.forEach(([r, lbl, formula, fmt, unit]) => {
    wsDisp.getRow(r).height = 20;
    wsDisp.getCell(`A${r}`).value = lbl;
    styleLabelCell(wsDisp.getCell(`A${r}`), r === 25 || r === 33 || r === 34);
    wsDisp.getCell(`B${r}`).value = { formula };
    styleFormulaCell(wsDisp.getCell(`B${r}`), fmt, r === 25 || r === 33 || r === 34, r === 25 || r === 33);
    wsDisp.getCell(`C${r}`).value = unit;
    styleLabelCell(wsDisp.getCell(`C${r}`));
  });

  // Таблица точек для графиков Cx(x) и Cy(y) на строках 37..67
  styleSectionRow(wsDisp, 36, 9, '5.4 ТАБЛИЦА ПРОФИЛЕЙ РАССЕИВАНИЯ Cx(x) И Cy(y) ДЛЯ ДИАГРАММ');
  styleTableHeader(wsDisp, 37, ['X, м', 'X/Xм', 'S₁', 'Cx+Cф, мг/м³', 'ПДКмр', 'Y, м', 'ty', 'S₂', 'Cy+Cф, мг/м³']);

  const axialPts = calc.section5.axialCurve.slice(0, 25);
  const transPts = calc.section5.transverseCurve.slice(0, 25);
  const chartRowsCount = Math.max(axialPts.length, transPts.length);
  for (let i = 0; i < chartRowsCount; i++) {
    const r = 38 + i;
    const ax = axialPts[i];
    const tr = transPts[i];
    if (ax) {
      wsDisp.getCell(`A${r}`).value = ax.x;
      styleInputCell(wsDisp.getCell(`A${r}`), '0');
      wsDisp.getCell(`B${r}`).value = { formula: `IF($B$23>0,A${r}/$B$23,0)` };
      styleFormulaCell(wsDisp.getCell(`B${r}`), '0.00');
      wsDisp.getCell(`C${r}`).value = {
        formula: `IF(B${r}<=1,3*B${r}^4-8*B${r}^3+6*B${r}^2,IF(B${r}<=8,1.13/(0.13*B${r}^2+1),IF('Анализ_и_НДВ'!$B$28<=1.5,B${r}/(3.58*B${r}^2-35.2*B${r}+120),1/(0.1*B${r}^2+2.47*B${r}-17.8))))`,
      };
      styleFormulaCell(wsDisp.getCell(`C${r}`), '0.000');
      wsDisp.getCell(`D${r}`).value = { formula: `C${r}*$B$24+'Анализ_и_НДВ'!$B$27` };
      styleFormulaCell(wsDisp.getCell(`D${r}`), '0.0000');
      wsDisp.getCell(`E${r}`).value = { formula: "'Анализ_и_НДВ'!$B$26" };
      styleFormulaCell(wsDisp.getCell(`E${r}`), '0.000');
    }
    if (tr) {
      wsDisp.getCell(`F${r}`).value = tr.y;
      styleInputCell(wsDisp.getCell(`F${r}`), '0');
      wsDisp.getCell(`G${r}`).value = {
        formula: `IF('Исходные_и_Климат'!$C$14>0,($B$29*(F${r}^2))/('Исходные_и_Климат'!$C$14^2),0)`,
      };
      styleFormulaCell(wsDisp.getCell(`G${r}`), '0.000');
      wsDisp.getCell(`H${r}`).value = {
        formula: `1/POWER(1+5*G${r}+12.8*G${r}^2+17*G${r}^3+45.1*G${r}^4,2)`,
      };
      styleFormulaCell(wsDisp.getCell(`H${r}`), '0.000');
      wsDisp.getCell(`I${r}`).value = { formula: `H${r}*$B$28+'Анализ_и_НДВ'!$B$27` };
      styleFormulaCell(wsDisp.getCell(`I${r}`), '0.0000');
    }
  }

  wsDisp.columns = [
    { width: 32 },
    { width: 14 },
    { width: 12 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 12 },
    { width: 12 },
    { width: 16 },
  ];

  // =========================================================================
  // 6. ЛИСТ «Экономика_Разд6_7» (Разделы 6 и 7)
  // =========================================================================
  const wsEcon = wb.addWorksheet('Экономика_Разд6_7');
  styleTitleBanner(
    wsEcon,
    11,
    'РАЗДЕЛЫ 6–7. ПРЕДОТВРАЩЁННЫЙ УЩЕРБ, НАЛОГ, ШТРАФЫ И ЭФФЕКТИВНОСТЬ ГАЗООЧИСТКИ',
    'Эколого-экономический ущерб (Ув, Уф, Ун, Уш, Упред), энергозатраты, Зтек, Эо, Эх и срок окупаемости'
  );
  styleSectionRow(wsEcon, 4, 11, '6.1 НОРМАТИВНЫЕ КОЭФФИЦИЕНТЫ РАЗДЕЛА 6 И РАЗДЕЛА 7');

  const fDamageFormula = "100/(100+(1+'Анализ_и_НДВ'!C7/75)*'Исходные_и_Климат'!C11)";
  const hasFSolidOv = econOv.fSolid !== undefined || econOv.fDamageOverride !== undefined;
  const hasFGasOv = econOv.fGas !== undefined || econOv.fDamageOverride !== undefined;

  const econInputs: Array<[number, string, number | { formula: string }, boolean, string, string]> = [
    [5, 'Удельный ущерб γ, у.е./усл.т', calc.section6.gamma, true, '0.00', 'Раздел 6'],
    [6, 'Коэффициент значимости зоны δ', calc.section6.delta, true, '0.00', calc.section6.zoneName],
    [7, 'Коэфф. рассеивания твёрдых частиц fтв', hasFSolidOv ? calc.section6.fSolid : { formula: fDamageFormula }, hasFSolidOv, '0.000', 'f_ущ = 100/(100+φ·H)'],
    [8, 'Коэфф. рассеивания газов fгаз', hasFGasOv ? calc.section6.fGas : { formula: fDamageFormula }, hasFGasOv, '0.000', 'f_ущ = 100/(100+φ·H)'],
    [9, 'Кратность штрафа за сверхлимит kш', calc.section6.penaltyMultiplier, true, '0', 'крат'],
    [10, 'Стоимость электроэнергии Сэ, у.е./(кВт·ч)', calc.section7.electricityPrice, true, '0.000', 'Раздел 7'],
    [11, 'Коэффициент запаса вентилятора k', calc.section7.kFanReserve, true, '0.00', '—'],
    [12, 'Норма амортизации αа', calc.section7.amortizationRate, true, '0.0000', 'доля/год'],
    [13, 'Коэффициент текущего ремонта αр', calc.section7.repairRate, true, '0.0000', 'доля/год'],
    [14, 'Нормативный коэфф. эффективности kн', calc.section7.normEfficiency, true, '0.00', 'доля/год'],
  ];

  econInputs.forEach(([r, lbl, val, isInput, fmt, note]) => {
    wsEcon.getRow(r).height = 20;
    wsEcon.getCell(`A${r}`).value = lbl;
    styleLabelCell(wsEcon.getCell(`A${r}`));
    wsEcon.getCell(`B${r}`).value = val;
    if (isInput) styleInputCell(wsEcon.getCell(`B${r}`), fmt);
    else styleFormulaCell(wsEcon.getCell(`B${r}`), fmt, true);
    wsEcon.getCell(`C${r}`).value = note;
    styleLabelCell(wsEcon.getCell(`C${r}`));
  });

  styleSectionRow(wsEcon, 16, 11, '6.2 РАСЧЁТ ЭКОНОМИЧЕСКОГО УЩЕРБА, НАЛОГА И ШТРАФА ПО ВЕЩЕСТВАМ (ТАБЛИЦА 6.1)');
  styleTableHeader(wsEcon, 17, [
    'Вещество',
    'Ai',
    'Ставка ni',
    "M' без оч.",
    "M' факт",
    'Ув, у.е./г',
    'Уф, у.е./г',
    'Налог Ун',
    'Штраф Уш',
    'Полн. Ув.полн',
    'Полн. Уф.полн',
  ]);

  const stdRowsPdk = [2, 3, 4, 5, 6];
  const pollIds: Array<'ash' | 'so2' | 'co' | 'no2' | 'v2o5'> = ['ash', 'so2', 'co', 'no2', 'v2o5'];
  stdRowsPdk.forEach((pdkR, idx) => {
    const r = 18 + idx;
    const emR = 16 + idx;
    const ndvR = 15 + idx;
    const fRef = idx === 0 || idx === 4 ? '$B$7' : '$B$8';
    const pid = pollIds[idx];
    const aiOv = econOv.aggressivenessAi?.[pid];
    const taxOv = econOv.taxRates?.[pid];

    wsEcon.getRow(r).height = 20;
    wsEcon.getCell(`A${r}`).value = { formula: `'Выбросы_ЗВ'!B${emR}` };
    styleLabelCell(wsEcon.getCell(`A${r}`), true);

    wsEcon.getCell(`B${r}`).value = aiOv !== undefined ? aiOv : { formula: `'Справ_ПДК'!H${pdkR}` };
    if (aiOv !== undefined) styleInputCell(wsEcon.getCell(`B${r}`), '0.0');
    else styleFormulaCell(wsEcon.getCell(`B${r}`), '0.0');

    wsEcon.getCell(`C${r}`).value = taxOv !== undefined ? taxOv : { formula: `'Справ_ПДК'!I${pdkR}` };
    if (taxOv !== undefined) styleInputCell(wsEcon.getCell(`C${r}`), '0.00');
    else styleFormulaCell(wsEcon.getCell(`C${r}`), '0.00');

    wsEcon.getCell(`D${r}`).value = { formula: `'Выбросы_ЗВ'!G${emR}` };
    styleFormulaCell(wsEcon.getCell(`D${r}`), '0.00');
    wsEcon.getCell(`E${r}`).value = { formula: `'Выбросы_ЗВ'!I${emR}` };
    styleFormulaCell(wsEcon.getCell(`E${r}`), '0.00');
    wsEcon.getCell(`F${r}`).value = { formula: `$B$5*$B$6*${fRef}*D${r}*B${r}` };
    styleFormulaCell(wsEcon.getCell(`F${r}`), '0.0');
    wsEcon.getCell(`G${r}`).value = { formula: `$B$5*$B$6*${fRef}*E${r}*B${r}` };
    styleFormulaCell(wsEcon.getCell(`G${r}`), '0.0');
    wsEcon.getCell(`H${r}`).value = { formula: `E${r}*C${r}` };
    styleFormulaCell(wsEcon.getCell(`H${r}`), '0.0');
    wsEcon.getCell(`I${r}`).value = { formula: `$B$9*'Анализ_и_НДВ'!K${ndvR}*C${r}` };
    styleFormulaCell(wsEcon.getCell(`I${r}`), '0.0');
    wsEcon.getCell(`J${r}`).value = {
      formula: `F${r}+D${r}*C${r}+$B$9*MAX(0,D${r}-'Анализ_и_НДВ'!J${ndvR})*C${r}`,
    };
    styleFormulaCell(wsEcon.getCell(`J${r}`), '0.0');
    wsEcon.getCell(`K${r}`).value = { formula: `G${r}+H${r}+I${r}` };
    styleFormulaCell(wsEcon.getCell(`K${r}`), '0.0', true, true);
  });

  // Итого строка 23
  wsEcon.getRow(23).height = 22;
  wsEcon.mergeCells('A23:E23');
  wsEcon.getCell('A23').value = 'ИТОГО ПО КОТЕЛЬНОЙ (у.е./год)';
  styleLabelCell(wsEcon.getCell('A23'), true);
  for (let c = 1; c <= 5; c++) wsEcon.getCell(23, c).border = HEADER_BORDER;
  ['F', 'G', 'H', 'I', 'J', 'K'].forEach((col, i) => {
    wsEcon.getCell(`${col}23`).value = { formula: `SUM(${col}18:${col}22)` };
    styleFormulaCell(wsEcon.getCell(`${col}23`), '0.0', true, i >= 4);
  });

  styleSectionRow(wsEcon, 25, 11, '7.1 ИТОГОВЫЕ ЭКОНОМИЧЕСКИЕ ПОКАЗАТЕЛИ ПРОЕКТА');
  const sec7Rows: Array<[number, string, string, string, string]> = [
    [26, 'Предотвращённый ущерб Упред', 'J23-K23', '0.0', 'у.е./год'],
    [27, 'Мощность тягодутьевого оборудования Nу', "('Анализ_и_НДВ'!C5*'Исходные_и_Климат'!C29*B11)/1000", '0.00', 'кВт'],
    [28, 'Годовой расход электроэнергии Nг', "B27*'Исходные_и_Климат'!C10", '0', 'кВт·ч/год'],
    [29, 'Затраты на электроэнергию Зэ', 'B28*B10', '0.0', 'у.е./год'],
    [30, 'Амортизационные отчисления За', "'Исходные_и_Климат'!C30*B12", '0.0', 'у.е./год'],
    [31, 'Затраты на текущий ремонт Зр', "'Исходные_и_Климат'!C30*B13", '0.0', 'у.е./год'],
    [32, 'Суммарные эксплуатационные затраты Зтек', 'B29+B30+B31', '0.0', 'у.е./год'],
    [33, 'Общий эколого-экономический эффект Эо', 'B26-B32', '0.0', 'у.е./год'],
    [34, 'Хозрасчётный экономический эффект Эх', "B33-'Исходные_и_Климат'!C30*B14", '0.0', 'у.е./год'],
    [35, 'Срок окупаемости капвложений Ток', "IF(AND('Исходные_и_Климат'!C30>0,B33>0),'Исходные_и_Климат'!C30/B33,0)", '0.00', 'лет'],
    [36, 'Температурная поправка φ = 1 + Δt/75', "1+'Анализ_и_НДВ'!C7/75", '0.000', '—'],
    [37, 'Расчётный коэфф. f_ущ = 100/(100+φ·H)', "100/(100+B36*'Исходные_и_Климат'!C11)", '0.000', '—'],
  ];

  sec7Rows.forEach(([r, lbl, formula, fmt, unit]) => {
    wsEcon.getRow(r).height = 20;
    wsEcon.getCell(`A${r}`).value = lbl;
    styleLabelCell(wsEcon.getCell(`A${r}`), r === 26 || (r >= 32 && r <= 35));
    wsEcon.getCell(`B${r}`).value = { formula };
    styleFormulaCell(wsEcon.getCell(`B${r}`), fmt, r === 26 || (r >= 32 && r <= 35), r === 26 || r === 34);
    wsEcon.getCell(`C${r}`).value = unit;
    styleLabelCell(wsEcon.getCell(`C${r}`));
  });

  wsEcon.columns = [
    { width: 38 },
    { width: 14 },
    { width: 22 },
    { width: 12 },
    { width: 12 },
    { width: 13 },
    { width: 13 },
    { width: 12 },
    { width: 12 },
    { width: 14 },
    { width: 14 },
  ];

  return wb;
}

function buildEcologyChartSpecs(calc: FullCourseworkCalculation): ExcelChartSpec[] {
  const axialPts = calc.section5.axialCurve.slice(0, 25);
  const transPts = calc.section5.transverseCurve.slice(0, 25);
  const endRowAx = 37 + axialPts.length;
  const endRowTr = 37 + transPts.length;

  return [
    {
      title: `Осевой профиль рассеивания Cx(x)+Cф (${calc.section4.dominant.formula})`,
      xAxisTitle: 'Расстояние от трубы X, м',
      yAxisTitle: 'Концентрация, мг/м³',
      primarySeries: [
        {
          name: 'Cx(x) + Cф, мг/м³',
          xFormula: `'КОП_СЗЗ_ОНД86'!$A$38:$A$${endRowAx}`,
          yFormula: `'КОП_СЗЗ_ОНД86'!$D$38:$D$${endRowAx}`,
          xValues: axialPts.map((p) => p.x),
          yValues: axialPts.map((p) => p.CxWithBg),
          colorHex: '2563EB',
          dash: 'solid',
          smooth: true,
          markerSymbol: 'circle',
        },
        {
          name: 'ПДКмр, мг/м³',
          xFormula: `'КОП_СЗЗ_ОНД86'!$A$38:$A$${endRowAx}`,
          yFormula: `'КОП_СЗЗ_ОНД86'!$E$38:$E$${endRowAx}`,
          xValues: axialPts.map((p) => p.x),
          yValues: axialPts.map(() => calc.section4.dominant.pdkMr),
          colorHex: 'DC2626',
          dash: 'dash',
          smooth: false,
          markerSymbol: 'square',
        },
      ],
      fromCol: 10,
      fromRow: 3,
      toCol: 18,
      toRow: 22,
    },
    {
      title: `Поперечный профиль Cy(y)+Cф в сечении X=${calc.inputs.controlPointX} м`,
      xAxisTitle: 'Поперечное смещение Y, м',
      yAxisTitle: 'Концентрация, мг/м³',
      primarySeries: [
        {
          name: 'Cy(y) + Cф, мг/м³',
          xFormula: `'КОП_СЗЗ_ОНД86'!$F$38:$F$${endRowTr}`,
          yFormula: `'КОП_СЗЗ_ОНД86'!$I$38:$I$${endRowTr}`,
          xValues: transPts.map((p) => p.y),
          yValues: transPts.map((p) => p.Ctotal),
          colorHex: '059669',
          dash: 'solid',
          smooth: true,
          markerSymbol: 'diamond',
        },
      ],
      fromCol: 10,
      fromRow: 24,
      toCol: 18,
      toRow: 43,
    },
  ];
}

export async function buildCourseworkXlsxBuffer(
  calc: FullCourseworkCalculation
): Promise<Uint8Array> {
  const wb = await buildCourseworkWorkbook(calc);
  const rawBuffer = await wb.xlsx.writeBuffer();
  const chartSpecs = buildEcologyChartSpecs(calc);
  return injectChartsIntoXlsx(rawBuffer as ArrayBuffer, 'КОП_СЗЗ_ОНД86', chartSpecs);
}

export async function exportCourseworkToExcel(calc: FullCourseworkCalculation): Promise<void> {
  const finalBytes = await buildCourseworkXlsxBuffer(calc);
  const blob = new Blob([finalBytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeCity = calc.city.name.replace(/[^\wа-яА-ЯёЁ-]+/g, '_');
  link.href = url;
  link.download = `Экология_БНТУ_${safeCity}_${calc.cipher.wallCode}_${calc.cipher.roofCode}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
