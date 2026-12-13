/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Генератор пояснительной записки в формате Microsoft Word (.docx)
 * по требованиям ГОСТ 2.105-95 / ЕСКД и структуре методического примера
 * для курсовой работы «Инженерная экология» (БНТУ).
 */

import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBorderDisplay,
  PageBorderOffsetFrom,
  PageBorderZOrder,
  PageBreak,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import { FullCourseworkCalculation } from '../logic/calculations';
import { WIND_DIRECTION_LABELS, WIND_DIRECTION_ORDER } from '../data/climate';
import { POLLUTANTS_STANDARDS } from '../data/ecologyCatalog';
import {
  generateA3CourseworkSheetSvg,
  generateBoilerProcessSvg,
  generateDispersionProfileSvg,
  generateEconomicsChartSvg,
  generateKNo2ChartSvg,
  generateTransversePlanSvg,
  generateWindRoseOnlySvg,
  generateWindRoseSzzSvg,
  svgStringToPngBytes,
} from '../components/EcologyDiagrams';
import { buildWordMathFromFormula } from './wordMath';

const FONT_FAMILY = 'Times New Roman';

const TABLE_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
  bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
  left: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
  right: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
  insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
  insideVertical: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
};

const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

function fmtNum(val: number | undefined | null, decimals = 2): string {
  if (val === undefined || val === null || Number.isNaN(val)) return '—';
  return val.toFixed(decimals).replace('.', ',');
}

function fmtTrim(val: number | undefined | null, maxDec = 4): string {
  if (val === undefined || val === null || Number.isNaN(val)) return '—';
  return Number(val.toFixed(maxDec)).toString().replace('.', ',');
}

function pText(
  text: string,
  opts?: {
    bold?: boolean;
    italic?: boolean;
    sizePt?: number;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    indentFirstLineTwips?: number;
    spaceBeforeTwips?: number;
    spaceAfterTwips?: number;
    lineTwips?: number;
    keepNext?: boolean;
    color?: string;
  }
): Paragraph {
  const sizeHalfPt = (opts?.sizePt ?? 13) * 2;
  return new Paragraph({
    alignment: opts?.align ?? AlignmentType.JUSTIFIED,
    keepNext: opts?.keepNext,
    indent:
      opts?.indentFirstLineTwips !== undefined
        ? { firstLine: opts.indentFirstLineTwips }
        : { firstLine: 709 },
    spacing: {
      before: opts?.spaceBeforeTwips ?? 40,
      after: opts?.spaceAfterTwips ?? 60,
      line: opts?.lineTwips ?? 360,
    },
    children: [
      new TextRun({
        text,
        font: FONT_FAMILY,
        size: sizeHalfPt,
        bold: opts?.bold,
        italics: opts?.italic,
        color: opts?.color ?? '000000',
      }),
    ],
  });
}

function pHeading(text: string, level: 1 | 2 | 3 = 1): Paragraph {
  return new Paragraph({
    heading:
      level === 1
        ? HeadingLevel.HEADING_1
        : level === 2
        ? HeadingLevel.HEADING_2
        : HeadingLevel.HEADING_3,
    alignment: level === 1 ? AlignmentType.CENTER : AlignmentType.LEFT,
    keepNext: true,
    indent: level === 1 ? { firstLine: 0 } : { firstLine: 709 },
    spacing: {
      before: level === 1 ? 260 : level === 2 ? 180 : 140,
      after: level === 1 ? 120 : level === 2 ? 90 : 70,
      line: 300,
    },
    children: [
      new TextRun({
        text,
        font: FONT_FAMILY,
        size: level === 1 ? 28 : level === 2 ? 26 : 24,
        bold: true,
        color: '000000',
      }),
    ],
  });
}

function pFormula(
  formulaText: string,
  formulaNumber: string,
  explanation?: string
): (Paragraph | Table)[] {
  const formulaTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: NO_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 8, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 40, bottom: 40, left: 0, right: 0 },
            children: [new Paragraph({ children: [] })],
          }),
          new TableCell({
            width: { size: 80, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 50, bottom: 50, left: 40, right: 40 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 20, after: 20, line: 260 },
                children: [buildWordMathFromFormula(formulaText)],
              }),
            ],
          }),
          new TableCell({
            width: { size: 12, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 40, bottom: 40, left: 40, right: 0 },
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                spacing: { before: 20, after: 20, line: 260 },
                children: [
                  new TextRun({
                    text: formulaNumber,
                    font: FONT_FAMILY,
                    size: 24,
                    color: '000000',
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const res: (Paragraph | Table)[] = [formulaTable];
  if (explanation) {
    res.push(
      pText(explanation, {
        sizePt: 12,
        indentFirstLineTwips: 0,
        spaceBeforeTwips: 20,
        spaceAfterTwips: 80,
        lineTwips: 320,
      })
    );
  }
  return res;
}

function pLegend(items: string[], heading = 'где:'): Paragraph[] {
  const out: Paragraph[] = [
    pText(heading, {
      sizePt: 12,
      indentFirstLineTwips: 0,
      spaceBeforeTwips: 20,
      spaceAfterTwips: 20,
      lineTwips: 280,
    }),
  ];
  for (const item of items) {
    out.push(
      new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        indent: { left: 360, hanging: 180 },
        spacing: { before: 10, after: 20, line: 280 },
        children: [
          new TextRun({
            text: `• ${item}`,
            font: FONT_FAMILY,
            size: 23, // 11.5 pt
            color: '000000',
          }),
        ],
      })
    );
  }
  return out;
}

function pTableCaption(caption: string): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.LEFT,
    keepNext: true,
    indent: { firstLine: 0 },
    spacing: { before: 150, after: 60, line: 280 },
    children: [
      new TextRun({
        text: caption,
        font: FONT_FAMILY,
        size: 24,
        bold: true,
        color: '000000',
      }),
    ],
  });
}

function makeCell(
  text: string,
  opts?: {
    bold?: boolean;
    header?: boolean;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    colSpan?: number;
    rowSpan?: number;
    sizePt?: number;
    widthPct?: number;
  }
): TableCell {
  return new TableCell({
    width:
      opts?.widthPct !== undefined
        ? { size: opts.widthPct, type: WidthType.PERCENTAGE }
        : undefined,
    columnSpan: opts?.colSpan,
    rowSpan: opts?.rowSpan,
    verticalAlign: VerticalAlign.CENTER,
    margins: { top: 45, bottom: 45, left: 55, right: 55 },
    children: [
      new Paragraph({
        alignment: opts?.align ?? AlignmentType.CENTER,
        spacing: { before: 15, after: 15, line: 240 },
        children: [
          new TextRun({
            text,
            font: FONT_FAMILY,
            size: (opts?.sizePt ?? 10) * 2,
            bold: opts?.bold || opts?.header,
            color: '000000',
          }),
        ],
      }),
    ],
  });
}

async function makeDrawingBlocks(
  svg: string,
  caption: string,
  widthPx = 680,
  heightPx = 340,
  targetWidthPt = 470
): Promise<Paragraph[]> {
  if (typeof document === 'undefined') {
    return [];
  }
  try {
    const pngBytes = await svgStringToPngBytes(svg, widthPx, heightPx);
    if (!pngBytes) return [];
    const targetHeightPt = Math.round((targetWidthPt * heightPx) / widthPx);
    const out: Paragraph[] = [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        keepNext: !!caption,
        spacing: { before: 100, after: 30 },
        children: [
          new ImageRun({
            type: 'png',
            data: pngBytes,
            transformation: {
              width: targetWidthPt,
              height: targetHeightPt,
            },
          }),
        ],
      }),
    ];
    if (caption) {
      out.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 20, after: 110, line: 260 },
          children: [
            new TextRun({
              text: caption,
              font: FONT_FAMILY,
              size: 24,
              color: '000000',
            }),
          ],
        })
      );
    }
    return out;
  } catch {
    return [];
  }
}

export async function buildCourseworkWordDocument(
  calc: FullCourseworkCalculation
): Promise<Document> {
  const { cipher, city, windRose, fuel, furnace, collector, inputs, section3, section4, section5, section6, section7 } =
    calc;

  const fuelUnitAnnual = fuel.isGas ? 'тыс. м³/год' : 'т/год';
  const fuelUnitHour = fuel.isGas ? 'м³/ч' : 'кг/ч';
  const fuelUnitSec = fuel.isGas ? 'дм³/с' : 'г/с';
  const fuelUnitHeat = fuel.isGas ? 'МДж/м³' : 'МДж/кг';
  const fuelUnitLg0 = fuel.isGas ? 'м³/м³' : 'м³/кг';

  const ashRow = section3.pollutants.find((p) => p.id === 'ash');
  const so2Row = section3.pollutants.find((p) => p.id === 'so2');
  const coRow = section3.pollutants.find((p) => p.id === 'co');
  const no2Row = section3.pollutants.find((p) => p.id === 'no2');
  const v2o5Row = section3.pollutants.find((p) => p.id === 'v2o5');

  const bestSzzRhomb = [...section5.szzRose].sort((a, b) => b.l_adopted - a.l_adopted)[0];
  const kopTerms = section3.pollutants
    .filter((p) => p.kopTerm > 0)
    .map((p) => `(${fmtNum(p.M_tpy, 2)} / ${fmtTrim(p.pdkSs, 3)})^${fmtTrim(POLLUTANTS_STANDARDS[p.id].alphaKop, 2)}`)
    .join(' + ');

  const windOnlyDrawing = await makeDrawingBlocks(
    generateWindRoseOnlySvg(calc, 'light'),
    `Рисунок 1.1 — Роза ветров по 8 румбам для г. ${city.name}`,
    680,
    440,
    460
  );
  const boilerDrawing = await makeDrawingBlocks(
    generateBoilerProcessSvg(calc, 'light'),
    'Рисунок 2.1 — Принципиальная технологическая схема котельной и газоочистки',
    720,
    320,
    470
  );
  const kNo2Drawing = await makeDrawingBlocks(
    generateKNo2ChartSvg(calc, 'light'),
    'Рисунок 3.1 — Определение удельного выброса K_NO2 по рис. 6.2 Хрусталёва',
    680,
    360,
    470
  );
  const roseSzzDrawing = await makeDrawingBlocks(
    generateWindRoseSzzSvg(calc, 'light'),
    'Рисунок 5.1 — Расчетная санитарно-защитная зона (СЗЗ) по направлениям переноса факела',
    720,
    460,
    470
  );
  const axialDrawing = await makeDrawingBlocks(
    generateDispersionProfileSvg(calc, 'light'),
    'Рисунок 5.2 — Осевой профиль приземной концентрации Cx(x) по ОНД-86',
    680,
    360,
    470
  );
  const transDrawing = await makeDrawingBlocks(
    generateTransversePlanSvg(calc, 'light'),
    'Рисунок 5.3 — Ситуационный план источника и поперечный профиль Cy(y)',
    700,
    340,
    470
  );
  const econDrawing = await makeDrawingBlocks(
    generateEconomicsChartSvg(calc, 'light'),
    'Рисунок 7.1 — Эколого-экономические показатели принятого проекта (ущерб, затраты и эффект Эх)',
    680,
    340,
    470
  );
  const a3SheetDrawing = await makeDrawingBlocks(
    generateA3CourseworkSheetSvg(calc, 'light'),
    '',
    1680,
    1188,
    1110
  );

  const tocItems: [string, boolean][] = [
    ['ВВЕДЕНИЕ', false],
    ['1 ИСХОДНЫЕ ДАННЫЕ ОБЪЕКТА ПРОЕКТИРОВАНИЯ', false],
    ['2 ОПИСАНИЕ ТЕХНОЛОГИЧЕСКОГО ПРОЦЕССА ОБЪЕКТА ПРОЕКТИРОВАНИЯ', false],
    ['3 РАСЧЕТ КОЛИЧЕСТВА ВЫБРОСОВ ЗАГРЯЗНЯЮЩИХ ВЕЩЕСТВ В АТМОСФЕРУ ПРИ СЖИГАНИИ ТОПЛИВА', false],
    ['3.1 Расчёт выбросов твёрдых частиц (зола)', true],
    ['3.2 Расчёт выбросов диоксида серы (SO2)', true],
    ['3.3 Расчёт выбросов оксида углерода (CO)', true],
    ['3.4 Расчёт выбросов диоксида азота (NO2)', true],
    ...(v2o5Row ? [['3.5 Расчёт выбросов пятиокиси ванадия (V2O5)', true] as [string, boolean]] : []),
    ['4 АНАЛИЗ ВЫБРОСОВ ЗАГРЯЗНЯЮЩИХ ВЕЩЕСТВ В АТМОСФЕРУ', false],
    [
      '4.1 Выявление веществ, обладающих эффектом суммации вредного воздействия, определение для них приведенных концентраций и валового выброса',
      true,
    ],
    ['4.2 Определение доминирующего загрязняющего вещества', true],
    ['4.3 Расчет нормативно допустимого выброса (НДВ)', true],
    ['5 АНАЛИЗ ВЛИЯНИЯ ПРОЕКТИРУЕМОГО ОБЪЕКТА НА СОСТОЯНИЕ ОКРУЖАЮЩЕЙ СРЕДЫ', false],
    ['5.1 Определение коэффициента опасности предприятия (КОП)', true],
    ['5.2 Выбор и расчет санитарно-защитной зоны (СЗЗ)', true],
    ['5.3 Расчет концентрации доминирующего вредного вещества в заданной точке местности', true],
    ['6 РАСЧЕТ ЭКОНОМИЧЕСКОГО УЩЕРБА ОТ ЗАГРЯЗНЕНИЯ АТМОСФЕРНОГО ВОЗДУХА ВЫБРОСАМИ ПРОЕКТИРУЕМОГО ОБЪЕКТА', false],
    ['6.1 Определение возможного ущерба народному хозяйству. Расчет возможного количества налогов и штрафов', true],
    ['6.2 Определение фактического ущерба народному хозяйству с учетом природоохранных мероприятий', true],
    ['7 РАСЧЕТ ЭКОНОМИЧЕСКОГО ЭФФЕКТА ОТ ПРИРОДООХРАННЫХ МЕРОПРИЯТИЙ', false],
    ['ЗАКЛЮЧЕНИЕ', false],
    ['СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ', false],
    ['ПРИЛОЖЕНИЕ А. Графическая часть курсовой работы (Лист А3)', false],
  ];

  const children: (Paragraph | Table)[] = [
    // ==================== ТИТУЛЬНЫЙ ЛИСТ ====================
    pText('МИНИСТЕРСТВО ОБРАЗОВАНИЯ РЕСПУБЛИКИ БЕЛАРУСЬ', {
      bold: true,
      sizePt: 12,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 40,
    }),
    pText('БЕЛОРУССКИЙ НАЦИОНАЛЬНЫЙ ТЕХНИЧЕСКИЙ УНИВЕРСИТЕТ', {
      bold: true,
      sizePt: 12,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 40,
    }),
    pText('Факультет энергетического строительства', {
      sizePt: 12,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 40,
    }),
    pText('Кафедра «Теплогазоснабжение и вентиляция»', {
      sizePt: 12,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 500,
    }),
    pText('КУРСОВАЯ РАБОТА', {
      bold: true,
      sizePt: 16,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 120,
    }),
    pText('по дисциплине «Инженерная экология»', {
      bold: true,
      sizePt: 14,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 100,
    }),
    pText(`Эколого-экономическое обоснование проектируемого промышленного объекта в г. ${city.name}`, {
      bold: true,
      sizePt: 14,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 240,
    }),
    pText(
      `Шифр задания: ${cipher.rawCipher} | Топливо: ${fuel.name} | Топка: ${furnace.name} | Газоочистка: ${collector.name}`,
      {
        sizePt: 11,
        align: AlignmentType.CENTER,
        indentFirstLineTwips: 0,
        spaceAfterTwips: 600,
      }
    ),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: NO_BORDERS,
      rows: [
        new TableRow({
          children: [
            makeCell(
              `Выполнил:\nстудент группы ${cipher.groupName || '11004224'}`,
              { align: AlignmentType.LEFT, sizePt: 12, widthPct: 50 }
            ),
            makeCell(
              `${cipher.studentName || 'Синькевич Владислав Андреевич'}\n_________________________\n(подпись)`,
              { align: AlignmentType.CENTER, sizePt: 12, widthPct: 50 }
            ),
          ],
        }),
        new TableRow({
          children: [
            makeCell(
              'Проверил:\nстарший преподаватель',
              { align: AlignmentType.LEFT, sizePt: 12, widthPct: 50 }
            ),
            makeCell(
              `${cipher.reviewerName || 'Золотарева Ирина Михайловна'}\n_________________________\n(подпись)`,
              { align: AlignmentType.CENTER, sizePt: 12, widthPct: 50 }
            ),
          ],
        }),
      ],
    }),
    pText(`Минск ${cipher.academicYear || '2026'}`, {
      bold: true,
      sizePt: 12,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceBeforeTwips: 650,
    }),
    new Paragraph({ children: [new PageBreak()] }),

    // ==================== ОГЛАВЛЕНИЕ ====================
    pHeading('ОГЛАВЛЕНИЕ', 1),
    ...tocItems.map(([title, isSub]) =>
      pText(title, {
        bold: !isSub,
        sizePt: isSub ? 11.5 : 12,
        align: AlignmentType.LEFT,
        indentFirstLineTwips: isSub ? 450 : 0,
        spaceBeforeTwips: isSub ? 15 : 40,
        spaceAfterTwips: isSub ? 15 : 40,
        lineTwips: 270,
      })
    ),
    new Paragraph({ children: [new PageBreak()] }),

    // ==================== ВВЕДЕНИЕ ====================
    pHeading('ВВЕДЕНИЕ', 1),
    pText(
      `Охрана атмосферного воздуха от загрязнения промышленными выбросами теплоэнергетических объектов является одной из ключевых задач инженерной экологии [1, с. 475]. Работающие на органическом топливе котельные установки выбрасывают в атмосферу твёрдые частицы (летучую золу и сажу), диоксид серы (SO₂), оксид углерода (CO), диоксид азота (NO₂)${v2o5Row ? ' и пятиокись ванадия (V₂O₅)' : ''}. Целью курсовой работы является комплексное эколого-экономическое обоснование проектируемой котельной в г. ${city.name} при сжигании топлива «${fuel.name}».`
    ),
    pText(
      `Расчёты выполнены согласно методике учебного пособия Б. М. Хрусталёва «Теплоснабжение и вентиляция. Курсовое и дипломное проектирование» (Глава VI) [1], требованиям ОНД-86 [2], СНиП II-33-75 / СНиП 23-01-99* [3] и гигиенических нормативов [4]. В работе определены массовые и валовые выбросы ЗВ, нормативы допустимого выброса (НДВ), категория опасности предприятия (КОП), санитарно-защитная зона (СЗЗ), поля приземных концентраций в контрольной точке и экономическая эффективность газоочистных мероприятий.`
    ),

    // ==================== РАЗДЕЛ 1 ====================
    pHeading('1 ИСХОДНЫЕ ДАННЫЕ ОБЪЕКТА ПРОЕКТИРОВАНИЯ', 1),
    pText(
      `Район размещения проектируемой котельной — г. ${city.name} (${city.region}). По СНиП II-33-75 и ОНД-86 [2; 3] приняты климатические характеристики: коэффициент температурной стратификации атмосферы A = ${fmtTrim(city.A, 0)}, расчётная температура наружного воздуха самого жаркого месяца tв = ${fmtNum(city.t_v, 1)} °C, среднегодовая скорость ветра uср = ${fmtNum(city.u_avg, 2)} м/с, коэффициент рельефа местности ηр = ${fmtNum(city.eta_p, 2)}.`
    ),
    pTableCaption('Таблица 1.1 — Исходные данные по объекту, топливу и оборудованию'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          cantSplit: true,
          children: [
            makeCell('Наименование параметра', { header: true, widthPct: 48 }),
            makeCell('Обозначение', { header: true, widthPct: 16 }),
            makeCell('Значение', { header: true, widthPct: 20 }),
            makeCell('Ед. изм.', { header: true, widthPct: 16 }),
          ],
        }),
        ...[
          ['Годовой расход топлива', 'Bт', fmtTrim(inputs.fuelAnnual, 2), fuelUnitAnnual],
          ['Число часов работы котельной в году', 'τ', fmtTrim(inputs.operatingHours, 0), 'ч/год'],
          ['Высота дымовой трубы', 'H', fmtTrim(inputs.stackHeight, 1), 'м'],
          ['Скорость выхода дымовых газов', 'w₀', fmtTrim(inputs.gasVelocity, 2), 'м/с'],
          ['Температура дымовых газов', 'tд', fmtTrim(inputs.flueGasTemp, 1), '°C'],
          ['Координаты контрольной точки / Фон', 'X; Y / kф', `${fmtTrim(inputs.controlPointX, 0)}; ${fmtTrim(inputs.controlPointY, 0)} / ${fmtNum(inputs.backgroundFraction, 2)}`, 'м / —'],
          ['Влажность / Зольность / Сернистость топлива', 'Wᵖ / Aᵖ / Sᵖ', `${fmtNum(fuel.Wp, 1)} / ${fmtNum(fuel.Ap, 1)} / ${fmtNum(fuel.Sp, 2)}`, '%'],
          ['Низшая теплота сгорания топлива', 'Qнᵖ', fmtNum(fuel.Qnp, 2), fuelUnitHeat],
          ['Теоретический объём дымовых газов', 'Lг⁰', fmtNum(fuel.Lg0, 2), fuelUnitLg0],
          ['Коэффициент избытка воздуха в топке', 'α', fmtNum(furnace.alpha, 2), '—'],
          ['Доля уноса золы / Потери q₃ / q₄', 'f / q₃ / q₄', `${fmtTrim(furnace.f, 4)} / ${fmtNum(furnace.q3, 2)} / ${fmtNum(furnace.q4, 1)}`, '— / % / %'],
          ['КПД золоуловителя по золе / по SO₂', 'ηз / η"SO₂', `${fmtNum(collector.etaAsh * 100, 1)} / ${fmtNum(collector.etaSO2_collector * 100, 1)}`, '%'],
          ['Сопротивление / Капзатраты', 'ΔP / Зкап', `${fmtTrim(collector.deltaP, 0)} / ${fmtTrim(collector.capitalCost, 0)}`, 'Па / у.е.'],
        ].map(
          ([name, sym, val, unit]) =>
            new TableRow({
              cantSplit: true,
              children: [
                makeCell(name, { align: AlignmentType.LEFT, widthPct: 48 }),
                makeCell(sym, { widthPct: 16 }),
                makeCell(val, { bold: true, widthPct: 20 }),
                makeCell(unit, { widthPct: 16 }),
              ],
            })
        ),
      ],
    }),
    pTableCaption(`Таблица 1.2 — Повторяемость направлений ветра в июле для г. ${city.name} (СНиП II-33-75, P₀ = 12,5%) [3]`),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('Румб', { header: true, widthPct: 18 }),
            ...WIND_DIRECTION_ORDER.map((d) => makeCell(WIND_DIRECTION_LABELS[d], { header: true, widthPct: 9 })),
            makeCell('Сумма', { header: true, widthPct: 10 }),
          ],
        }),
        new TableRow({
          children: [
            makeCell('P, %', { bold: true, widthPct: 18 }),
            ...WIND_DIRECTION_ORDER.map((d) => makeCell(fmtNum(windRose[d], 1), { widthPct: 9 })),
            makeCell(fmtNum(calc.windRoseSum, 1), { bold: true, widthPct: 10 }),
          ],
        }),
      ],
    }),
    ...windOnlyDrawing,

    // ==================== РАЗДЕЛ 2 ====================
    pHeading('2 ОПИСАНИЕ ТЕХНОЛОГИЧЕСКОГО ПРОЦЕССА ОБЪЕКТА ПРОЕКТИРОВАНИЯ', 1),
    pText(
      `Проектируемая котельная установка работает с годовым числом часов использования установленной мощности τ = ${fmtTrim(inputs.operatingHours, 0)} ч/год. В качестве основного топлива принято «${fuel.name}» с низшей теплотой сгорания Qнᵖ = ${fmtNum(fuel.Qnp, 2)} ${fuelUnitHeat} и теоретическим объёмом дымовых газов Lг⁰ = ${fmtNum(fuel.Lg0, 2)} ${fuelUnitLg0} [1, табл. 6.12]. Сжигание топлива осуществляется в топочном устройстве (${furnace.name.toLowerCase()}) при коэффициенте избытка воздуха α = ${fmtNum(furnace.alpha, 2)}.`
    ),
    pText(
      `Образующиеся дымовые газы в объёме Lд = ${fmtNum(section4.L_d, 3)} м³/с с температурой tд = ${fmtTrim(inputs.flueGasTemp, 1)} °C содержат загрязняющие вещества и направляются в газоочистное оборудование «${collector.name}» (степень улавливания твёрдых частиц ηз = ${fmtNum(collector.etaAsh * 100, 1)}%, попутное улавливание диоксида серы η"SO₂ = ${fmtNum(collector.etaSO2_collector * 100, 1)}%, гидравлическое сопротивление ΔP = ${fmtTrim(collector.deltaP, 0)} Па). Очищенные газы выбрасываются в атмосферу через дымовую трубу высотой H = ${fmtTrim(inputs.stackHeight, 1)} м, диаметром устья D = ${fmtNum(section4.D_stack, 3)} м со скоростью w₀ = ${fmtTrim(inputs.gasVelocity, 2)} м/с.`
    ),
    ...boilerDrawing,

    // ==================== РАЗДЕЛ 3 ====================
    pHeading('3 РАСЧЕТ КОЛИЧЕСТВА ВЫБРОСОВ ЗАГРЯЗНЯЮЩИХ ВЕЩЕСТВ В АТМОСФЕРУ ПРИ СЖИГАНИИ ТОПЛИВА', 1),
    pText(
      `Расчёт массовых (г/с) и валовых (т/год) выбросов загрязняющих веществ выполнен балансовым методом по методике [1, с. 476–480]. По годовому расходу топлива Bт = ${fmtTrim(inputs.fuelAnnual, 2)} ${fuelUnitAnnual} и годовому числу часов работы котельной τ = ${fmtTrim(inputs.operatingHours, 0)} ч/год определяются секундный Bс, часовой Bч расходы топлива и расчётная тепловая мощность Qp:`
    ),
    ...pFormula(
      `B_с = (B_т · 10^6) / (τ · 3600) = (${fmtTrim(inputs.fuelAnnual, 2)} · 10^6) / (${fmtTrim(inputs.operatingHours, 0)} · 3600) = ${fmtNum(section3.B_sec, 4)} ${fuelUnitSec}`,
      '(3.1)'
    ),
    ...pFormula(
      `B_ч = (B_т · 10^3) / τ = (${fmtTrim(inputs.fuelAnnual, 2)} · 10^3) / ${fmtTrim(inputs.operatingHours, 0)} = ${fmtNum(section3.B_hour, 2)} ${fuelUnitHour}`,
      '(3.2)'
    ),
    ...pFormula(
      `Q_p = Q_н^р · B_с = ${fmtNum(fuel.Qnp, 2)} · ${fmtNum(section3.B_sec, 4)} = ${fmtNum(section3.Q_p_kW, 2)} кВт = ${fmtNum(section3.Q_p_MW, 3)} МВт`,
      '(3.3)'
    ),
    ...pLegend([
      `Bт = ${fmtTrim(inputs.fuelAnnual, 2)} ${fuelUnitAnnual} — годовой расход топлива;`,
      `τ = ${fmtTrim(inputs.operatingHours, 0)} ч/год — число часов работы котельной в году;`,
      `Qнᵖ = ${fmtNum(fuel.Qnp, 2)} ${fuelUnitHeat} — низшая теплота сгорания рабочей массы топлива [1, табл. 6.12];`,
      `Bс = ${fmtNum(section3.B_sec, 4)} ${fuelUnitSec}, Bч = ${fmtNum(section3.B_hour, 2)} ${fuelUnitHour} — расчётные расходы топлива.`,
    ]),

    ...(ashRow
      ? [
          pHeading('3.1 Расчёт выбросов твёрдых частиц (зола)', 2),
          pText('Секундный массовый выброс твёрдых частиц (летучей золы) с учётом очистки в золоуловителе определяется по формуле [1, с. 477, ф-ла (6.11)]:'),
          ...pFormula(
            `M_тв = B_с · A^р · f · (1 − η_з) = ${fmtNum(section3.B_sec, 4)} · ${fmtNum(fuel.Ap, 1)} · ${fmtTrim(furnace.f, 4)} · (1 − ${fmtNum(collector.etaAsh, 2)}) = ${fmtNum(ashRow.M_gs, 4)} г/с`,
            '(3.4)'
          ),
          ...pLegend([
            `Aᵖ = ${fmtNum(fuel.Ap, 1)}% — зольность рабочей массы топлива;`,
            `f = ${fmtTrim(furnace.f, 4)} — доля твёрдых частиц (золы), уносимых газами из топки [1, табл. 6.13];`,
            `ηз = ${fmtNum(collector.etaAsh, 2)} (${fmtNum(collector.etaAsh * 100, 1)}%) — степень улавливания золы в аппарате «${collector.name}».`,
          ]),
          ...pFormula(
            `M'_тв = M_тв · τ · 3600 · 10^-6 = ${fmtNum(ashRow.M_gs, 4)} · ${fmtTrim(inputs.operatingHours, 0)} · 3,6 · 10^-3 = ${fmtNum(ashRow.M_tpy, 3)} т/год`,
            '(3.5)'
          ),
          pText(
            `Без газоочистки (ηз = 0) выброс золы составлял бы Mтв.б/о = ${fmtNum(ashRow.M_gs_noCleanup, 4)} г/с (валовый выброс ${fmtNum(ashRow.M_tpy_noCleanup, 2)} т/год).`
          ),
        ]
      : []),

    ...(so2Row
      ? [
          pHeading('3.2 Расчёт выбросов диоксида серы (SO2)', 2),
          pText('Количество выбросов диоксида серы SO₂ при сжигании топлива рассчитывается по содержанию серы в рабочей массе [1, с. 477, ф-ла (6.13)]:'),
          ...pFormula(
            `M_SO2 = 0,02 · B_с · S^р · (1 − η'_SO2) · (1 − η"_SO2) = 0,02 · ${fmtNum(section3.B_sec, 4)} · ${fmtNum(fuel.Sp, 2)} · (1 − ${fmtNum(furnace.etaSO2_furnace, 2)}) · (1 − ${fmtNum(collector.etaSO2_collector, 2)}) = ${fmtNum(so2Row.M_gs, 4)} г/с`,
            '(3.6)'
          ),
          ...pLegend([
            `Sᵖ = ${fmtNum(fuel.Sp, 2)}% — содержание серы в рабочей массе топлива;`,
            `η'SO₂ = ${fmtNum(furnace.etaSO2_furnace, 2)} — доля оксидов серы, связываемых летучей золой в топке [1, табл. 6.14];`,
            `η"SO₂ = ${fmtNum(collector.etaSO2_collector, 2)} — доля диоксида серы, улавливаемого в газоочистном аппарате.`,
          ]),
          ...pFormula(
            `M'_SO2 = M_SO2 · τ · 3600 · 10^-6 = ${fmtNum(so2Row.M_gs, 4)} · ${fmtTrim(inputs.operatingHours, 0)} · 3,6 · 10^-3 = ${fmtNum(so2Row.M_tpy, 3)} т/год`,
            '(3.7)'
          ),
        ]
      : []),

    ...(coRow
      ? [
          pHeading('3.3 Расчёт выбросов оксида углерода (CO)', 2),
          pText('Удельный выход оксида углерода C_CO и массовый выброс CO определяются по потерям теплоты [1, с. 479, ф-лы (6.19)–(6.20)]:'),
          ...pFormula(
            `C_CO = q_3 · R · Q_н^р = ${fmtNum(furnace.q3, 2)} · ${fmtNum(furnace.R, 1)} · ${fmtNum(fuel.Qnp, 2)} = ${fmtNum(section3.C_CO_kgPerT, 3)} кг/т`,
            '(3.8)'
          ),
          ...pFormula(
            `M_CO = 0,001 · B_с · C_CO · (1 − q_4 / 100) = 0,001 · ${fmtNum(section3.B_sec, 4)} · ${fmtNum(section3.C_CO_kgPerT, 3)} · (1 − ${fmtNum(furnace.q4, 1)} / 100) = ${fmtNum(coRow.M_gs, 4)} г/с`,
            '(3.9)'
          ),
          ...pLegend([
            `q₃ = ${fmtNum(furnace.q3, 2)}% — потери теплоты вследствие химической неполноты сгорания;`,
            `R = ${fmtNum(furnace.R, 1)} — коэффициент, учитывающий долю CO в потерях от химического недожога;`,
            `q₄ = ${fmtNum(furnace.q4, 1)}% — потери теплоты вследствие механической неполноты сгорания;`,
            `M'CO = M_CO · τ · 3,6 · 10^-3 = ${fmtNum(coRow.M_tpy, 3)} т/год.`,
          ]),
        ]
      : []),

    ...(no2Row
      ? [
          pHeading('3.4 Расчёт выбросов диоксида азота (NO2)', 2),
          pText('Выбросы оксидов азота в пересчёте на диоксид азота NO₂ рассчитываются с учётом удельного выделения K_NO₂ [1, с. 480, ф-ла (6.21)]:'),
          ...pFormula(
            `M_NO2 = 0,001 · B_с · Q_н^р · K_NO2 · (1 − β) = 0,001 · ${fmtNum(section3.B_sec, 4)} · ${fmtNum(fuel.Qnp, 2)} · ${fmtNum(section3.K_NO2, 3)} · (1 − ${fmtNum(furnace.beta, 2)}) = ${fmtNum(no2Row.M_gs, 4)} г/с`,
            '(3.10)'
          ),
          ...pLegend([
            `K_NO₂ = ${fmtNum(section3.K_NO2, 3)} кг/ГДж — удельный выброс NO₂ при мощности Qp = ${fmtNum(section3.Q_p_MW, 2)} МВт (рис. 6.2, кривая ${fuel.kNo2Curve});`,
            `β = ${fmtNum(furnace.beta, 2)} — коэффициент снижения выбросов NOx за счёт режимных мероприятий;`,
            `M'NO₂ = M_NO₂ · τ · 3,6 · 10^-3 = ${fmtNum(no2Row.M_tpy, 3)} т/год.`,
          ]),
        ]
      : []),

    ...(v2o5Row
      ? [
          pHeading('3.5 Расчёт выбросов пятиокиси ванадия (V2O5)', 2),
          pText('При сжигании жидкого топлива (мазута) рассчитывается выброс пятиокиси ванадия V₂O₅:'),
          ...pFormula(
            `M_V2O5 = B_с · q_{V2O5} · (1 − 0,5 · η_з) · 10^-6 = ${fmtNum(v2o5Row.M_gs, 5)} г/с;   M'_V2O5 = ${fmtNum(v2o5Row.M_tpy, 4)} т/год`,
            '(3.11)'
          ),
        ]
      : []),

    ...kNo2Drawing,
    pTableCaption('Таблица 3.1 — Сводная ведомость выбросов загрязняющих веществ'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('Вещество', { header: true, widthPct: 28 }),
            makeCell('Кл.', { header: true, widthPct: 7 }),
            makeCell('ПДКмр, мг/м³', { header: true, widthPct: 13 }),
            makeCell('ПДКсс, мг/м³', { header: true, widthPct: 13 }),
            makeCell('Без оч., т/г', { header: true, widthPct: 13 }),
            makeCell('M, г/с', { header: true, widthPct: 13 }),
            makeCell("M', т/год", { header: true, widthPct: 13 }),
          ],
        }),
        ...section3.pollutants.map(
          (p) =>
            new TableRow({
              cantSplit: true,
              children: [
                makeCell(`${p.name} (${p.formula})`, { align: AlignmentType.LEFT, sizePt: 9.5, widthPct: 28 }),
                makeCell(`${p.hazardClass}`, { sizePt: 9.5, widthPct: 7 }),
                makeCell(fmtTrim(p.pdkMr, 3), { sizePt: 9.5, widthPct: 13 }),
                makeCell(fmtTrim(p.pdkSs, 3), { sizePt: 9.5, widthPct: 13 }),
                makeCell(fmtNum(p.M_tpy_noCleanup, 2), { sizePt: 9.5, widthPct: 13 }),
                makeCell(fmtNum(p.M_gs, 4), { bold: true, sizePt: 9.5, widthPct: 13 }),
                makeCell(fmtNum(p.M_tpy, 2), { bold: true, sizePt: 9.5, widthPct: 13 }),
              ],
            })
        ),
        new TableRow({
          children: [
            makeCell('Итого по котельной', { bold: true, align: AlignmentType.LEFT, colSpan: 4, widthPct: 61 }),
            makeCell(fmtNum(section3.totalM_noCleanup_tpy, 2), { bold: true, widthPct: 13 }),
            makeCell(fmtNum(section3.totalM_gs, 4), { bold: true, widthPct: 13 }),
            makeCell(fmtNum(section3.totalM_tpy, 2), { bold: true, widthPct: 13 }),
          ],
        }),
      ],
    }),

    // ==================== РАЗДЕЛ 4 ====================
    pHeading('4 АНАЛИЗ ВЫБРОСОВ ЗАГРЯЗНЯЮЩИХ ВЕЩЕСТВ В АТМОСФЕРУ', 1),
    pHeading(
      '4.1 Выявление веществ, обладающих эффектом суммации вредного воздействия, определение для них приведенных концентраций и валового выброса',
      2
    ),
    pText(
      'Гигиенические нормативы загрязняющих веществ (ПДКмр, ПДКсс, класс опасности, фоновая концентрация Cф и коэффициент оседания F) сведены в таблицу 4.1 [1, с. 481; 4].'
    ),
    pTableCaption('Таблица 4.1 — Гигиенические нормативы и характеристики загрязняющих веществ'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('Загрязняющее вещество', { header: true, widthPct: 32 }),
            makeCell('Класс', { header: true, widthPct: 10 }),
            makeCell('ПДКмр, мг/м³', { header: true, widthPct: 15 }),
            makeCell('ПДКсс, мг/м³', { header: true, widthPct: 15 }),
            makeCell('Cф, мг/м³', { header: true, widthPct: 14 }),
            makeCell('Коэф. F', { header: true, widthPct: 14 }),
          ],
        }),
        ...section3.pollutants.map(
          (p) =>
            new TableRow({
              cantSplit: true,
              children: [
                makeCell(`${p.name} (${p.formula})`, { align: AlignmentType.LEFT, sizePt: 9.5, widthPct: 32 }),
                makeCell(`${p.hazardClass}`, { sizePt: 9.5, widthPct: 10 }),
                makeCell(fmtTrim(p.pdkMr, 3), { sizePt: 9.5, widthPct: 15 }),
                makeCell(fmtTrim(p.pdkSs, 3), { sizePt: 9.5, widthPct: 15 }),
                makeCell(fmtNum(p.cBackground, 4), { sizePt: 9.5, widthPct: 14 }),
                makeCell(fmtNum(p.F, 1), { sizePt: 9.5, widthPct: 14 }),
              ],
            })
        ),
        new TableRow({
          cantSplit: true,
          children: [
            makeCell('Гр. суммации №7 (NO₂ + SO₂)', { align: AlignmentType.LEFT, bold: true, sizePt: 9.5, widthPct: 32 }),
            makeCell('2+3', { bold: true, sizePt: 9.5, widthPct: 10 }),
            makeCell(fmtTrim(section4.group7.pdkMr, 3), { bold: true, sizePt: 9.5, widthPct: 15 }),
            makeCell('—', { sizePt: 9.5, widthPct: 15 }),
            makeCell(fmtNum(section4.group7.cBackground, 4), { sizePt: 9.5, widthPct: 14 }),
            makeCell('1,0', { sizePt: 9.5, widthPct: 14 }),
          ],
        }),
      ],
    }),
    pText('Секундный и годовой объёмный расход дымовых газов при температуре уходящих газов tд рассчитывается по формулам [1, с. 482]:'),
    ...pFormula(
      fuel.isGas
        ? `L_д = α · L_г^0 · ((273 + t_д) / 293) · (B_с / 0,72) · 10^-3 = ${fmtNum(section4.L_d, 3)} м³/с`
        : `L_д = α · L_г^0 · ((273 + t_д) / 293) · B_с · 10^-3 = ${fmtNum(furnace.alpha, 2)} · ${fmtNum(fuel.Lg0, 2)} · ((273 + ${fmtTrim(inputs.flueGasTemp, 1)}) / 293) · ${fmtNum(section3.B_sec, 4)} · 10^-3 = ${fmtNum(section4.L_d, 3)} м³/с`,
      '(4.1)'
    ),
    ...pFormula(
      `L_{д,год} = 3600 · τ · L_д = 3600 · ${fmtTrim(inputs.operatingHours, 0)} · ${fmtNum(section4.L_d, 3)} = ${fmtNum(section4.L_d_annual, 0)} м³/год`,
      '(4.2)'
    ),
    ...pLegend([
      `α = ${fmtNum(furnace.alpha, 2)} — коэффициент избытка воздуха в топке;`,
      `Lг⁰ = ${fmtNum(fuel.Lg0, 2)} ${fuelUnitLg0} — теоретический объём дымовых газов при α = 1;`,
      `tд = ${fmtTrim(inputs.flueGasTemp, 1)} °C — температура уходящих дымовых газов.`,
    ]),
    pText('Концентрация каждого загрязняющего вещества в устье дымовой трубы C_i (мг/м³ и г/м³) определяется как отношение массового выброса к объёму газов:'),
    ...pFormula(`C_i = (1000 · M_i) / L_д, мг/м³`, '(4.3)'),
    ...section3.pollutants.map((p) =>
      pText(
        `• ${p.name} (${p.formula}): C = (1000 · ${fmtNum(p.M_gs, 4)}) / ${fmtNum(section4.L_d, 3)} = ${fmtNum(p.C_mgm3, 2)} мг/м³ (${fmtNum(p.C_gm3, 4)} г/м³).`,
        { sizePt: 11.5, indentFirstLineTwips: 360, spaceBeforeTwips: 10, spaceAfterTwips: 15, lineTwips: 280 }
      )
    ),
    pText(
      `Среди продуктов сгорания эффектом суммации обладает группа №7 (NO₂ + SO₂) [1, с. 482; 2]. Приведённая концентрация Cп (мг/м³) и приведённый выброс Mп (г/с, т/год) относительно ПДКмр доминирующего диоксида азота:`
    ),
    ...pFormula(
      `C_п = C_NO2 + C_SO2 · (ПДК_{мр,NO2} / ПДК_{мр,SO2}) = ${fmtNum(no2Row?.C_mgm3 ?? 0, 2)} + ${fmtNum(so2Row?.C_mgm3 ?? 0, 2)} · (${fmtTrim(no2Row?.pdkMr ?? 0.2, 3)} / ${fmtTrim(so2Row?.pdkMr ?? 0.5, 3)}) = ${fmtNum(section4.group7.C_p_mgm3, 2)} мг/м³`,
      '(4.4)'
    ),
    ...pFormula(
      `M_п = (C_п · L_д) / 1000 = (${fmtNum(section4.group7.C_p_mgm3, 2)} · ${fmtNum(section4.L_d, 3)}) / 1000 = ${fmtNum(section4.group7.M_p_gs, 4)} г/с;   M'_п = ${fmtNum(section4.group7.M_p_tpy, 3)} т/год`,
      '(4.5)'
    ),

    pHeading('4.2 Определение доминирующего загрязняющего вещества', 2),
    pText('Диаметр устья дымовой трубы D, требуемый объём воздуха для разбавления Lпi, безразмерная опасность R_i и комплексный показатель Π_i определяются по формулам [1, с. 483]:'),
    ...pFormula(
      `D = √((4 · L_д) / (π · w_0)) = √((4 · ${fmtNum(section4.L_d, 3)}) / (3,1416 · ${fmtNum(inputs.gasVelocity, 2)})) = ${fmtNum(section4.D_stack, 3)} м`,
      '(4.6)'
    ),
    ...pFormula(
      `L_{п,i} = (1000 · M_i) / ПДК_{мр,i};   R_i = (D / (H + D)) · (C_i / ПДК_{мр,i});   Π_i = L_{п,i} · R_i`,
      '(4.7)'
    ),
    ...pLegend([
      `w₀ = ${fmtNum(inputs.gasVelocity, 2)} м/с — скорость выхода дымовых газов из устья трубы;`,
      `H = ${fmtTrim(inputs.stackHeight, 1)} м — высота дымовой трубы;`,
      `D / (H + D) = ${fmtNum(section4.D_stack / (inputs.stackHeight + section4.D_stack), 5)} — геометрический симплекс трубы.`,
    ]),
    ...section3.pollutants.map((p) =>
      pText(
        `• ${p.formula}: Lп = ${fmtNum(p.L_pi, 0)} м³/с, R = ${fmtNum(p.R_i, 3)}, Π = ${fmtNum(p.Pi_i, 0)} м³/с;`,
        { sizePt: 11.5, indentFirstLineTwips: 360, spaceBeforeTwips: 10, spaceAfterTwips: 15, lineTwips: 280 }
      )
    ),
    pText(
      `• Гр. суммации №7 (NO₂+SO₂): Lп = ${fmtNum(section4.group7.L_p, 0)} м³/с, R = ${fmtNum(section4.group7.R_p, 3)}, Π = ${fmtNum(section4.group7.Pi_p, 0)} м³/с.`,
      { sizePt: 11.5, indentFirstLineTwips: 360, spaceBeforeTwips: 10, spaceAfterTwips: 40, lineTwips: 280 }
    ),
    pText(
      `По максимальному значению показателя Πmax = ${fmtNum(section4.dominant.Pi, 0)} м³/с доминирующим фактором загрязнения атмосферного воздуха принята позиция: ${section4.dominant.name} (${section4.dominant.formula}).`
    ),

    pHeading('4.3 Расчет нормативно допустимого выброса (НДВ)', 2),
    pText('Параметры рассеивания ОНД-86 Δt, f, vм, безразмерные коэффициенты m и n определяются по зависимостям [2; 1, с. 484]:'),
    ...pFormula(
      `Δt = t_д − t_в = ${fmtTrim(inputs.flueGasTemp, 1)} − ${fmtNum(city.t_v, 1)} = ${fmtNum(section4.deltaT, 1)} °C`,
      '(4.8)'
    ),
    ...pFormula(
      `f = (1000 · w_0^2 · D) / (H^2 · Δt) = (1000 · ${fmtNum(inputs.gasVelocity, 2)}^2 · ${fmtNum(section4.D_stack, 3)}) / (${fmtTrim(inputs.stackHeight, 1)}^2 · ${fmtNum(section4.deltaT, 1)}) = ${fmtNum(section4.f_param, 4)}`,
      '(4.9)'
    ),
    ...pFormula(
      `v_м = 0,65 · cbrt((L_д · Δt) / H) = 0,65 · cbrt((${fmtNum(section4.L_d, 3)} · ${fmtNum(section4.deltaT, 1)}) / ${fmtTrim(inputs.stackHeight, 1)}) = ${fmtNum(section4.v_m, 3)} м/с`,
      '(4.10)'
    ),
    ...pFormula(
      section4.f_param < 100
        ? `m = 1 / (0,67 + 0,1 · √f + 0,34 · cbrt(f)) = 1 / (0,67 + 0,1 · ${fmtNum(Math.sqrt(section4.f_param), 4)} + 0,34 · ${fmtNum(Math.cbrt(section4.f_param), 4)}) = ${fmtNum(section4.m_coef, 3)};   n = ${fmtNum(section4.n_coef, 3)}`
        : `m = 1,47 / cbrt(f) = ${fmtNum(section4.m_coef, 3)};   n = ${fmtNum(section4.n_coef, 3)}`,
      '(4.11)'
    ),
    ...pLegend([
      `tв = ${fmtNum(city.t_v, 1)} °C — температура наружного воздуха самого жаркого месяца (г. ${city.name});`,
      `A = ${fmtTrim(city.A, 0)}, ηр = ${fmtNum(city.eta_p, 2)} — коэффициент стратификации атмосферы и поправка на рельеф местности;`,
      `n = ${fmtNum(section4.n_coef, 3)} (вычислено по значению vм = ${fmtNum(section4.v_m, 3)} м/с [2, п. 2.4]).`,
    ]),
    ...pFormula(
      `НДВ_i = ((ПДК_{мр,i} − C_{ф,i}) · H^2 · cbrt(L_д · Δt)) / (A · F_i · m · n · η_р);   C_{НДВ,i} = (1000 · НДВ_i) / L_д`,
      '(4.12)'
    ),
    ...section3.pollutants.map((p) =>
      pText(
        `• ${p.formula}: НДВ = ${fmtNum(p.ndv_gs, 4)} г/с (${fmtNum(p.ndv_tpy, 2)} т/год), C_НДВ = ${fmtNum(p.C_ndv_gm3, 3)} г/м³; факт M = ${fmtNum(p.M_gs, 4)} г/с (${p.isNdvCompliant ? '≤ НДВ, соблюдается' : '> НДВ, превышение'});`,
        { sizePt: 11.5, indentFirstLineTwips: 360, spaceBeforeTwips: 10, spaceAfterTwips: 15, lineTwips: 280 }
      )
    ),
    pText(
      `• Гр. суммации №7 (NO₂+SO₂): НДВ = ${fmtNum(section4.group7.ndv_gs, 4)} г/с (${fmtNum(section4.group7.ndv_tpy, 2)} т/год), факт Mп = ${fmtNum(section4.group7.M_p_gs, 4)} г/с (${section4.group7.isNdvCompliant ? 'соблюдается' : 'превышение'}).`,
      { sizePt: 11.5, indentFirstLineTwips: 360, spaceBeforeTwips: 10, spaceAfterTwips: 40, lineTwips: 280 }
    ),
    pTableCaption('Таблица 4.2 — Сравнительный анализ фактических выбросов и нормативов допустимого выброса (НДВ)'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('Вещество', { header: true, widthPct: 16 }),
            makeCell('M, г/с', { header: true, widthPct: 10 }),
            makeCell('C, г/м³', { header: true, widthPct: 10 }),
            makeCell('Lп, м³/с', { header: true, widthPct: 11 }),
            makeCell('Π, м³/с', { header: true, widthPct: 11 }),
            makeCell('НДВ, г/с', { header: true, widthPct: 11 }),
            makeCell("НДВ', т/г", { header: true, widthPct: 10 }),
            makeCell('Cндв, г/м³', { header: true, widthPct: 10 }),
            makeCell('Статус', { header: true, widthPct: 11 }),
          ],
        }),
        ...section3.pollutants.map(
          (p) =>
            new TableRow({
              cantSplit: true,
              children: [
                makeCell(p.formula, { align: AlignmentType.LEFT, sizePt: 8.5, widthPct: 16 }),
                makeCell(fmtNum(p.M_gs, 4), { sizePt: 8.5, widthPct: 10 }),
                makeCell(fmtNum(p.C_gm3, 4), { sizePt: 8.5, widthPct: 10 }),
                makeCell(fmtNum(p.L_pi, 0), { sizePt: 8.5, widthPct: 11 }),
                makeCell(fmtNum(p.Pi_i, 0), { sizePt: 8.5, widthPct: 11 }),
                makeCell(fmtNum(p.ndv_gs, 3), { sizePt: 8.5, widthPct: 11 }),
                makeCell(fmtNum(p.ndv_tpy, 2), { sizePt: 8.5, widthPct: 10 }),
                makeCell(fmtNum(p.C_ndv_gm3, 3), { sizePt: 8.5, widthPct: 10 }),
                makeCell(p.isNdvCompliant ? 'Собл.' : 'Превыш.', { bold: true, sizePt: 8.5, widthPct: 11 }),
              ],
            })
        ),
        new TableRow({
          children: [
            makeCell('Гр. №7 (NO₂+SO₂)', { align: AlignmentType.LEFT, bold: true, sizePt: 8.5, widthPct: 16 }),
            makeCell(fmtNum(section4.group7.M_p_gs, 4), { sizePt: 8.5, widthPct: 10 }),
            makeCell(fmtNum(section4.group7.C_p_gm3, 4), { sizePt: 8.5, widthPct: 10 }),
            makeCell(fmtNum(section4.group7.L_p, 0), { sizePt: 8.5, widthPct: 11 }),
            makeCell(fmtNum(section4.group7.Pi_p, 0), { sizePt: 8.5, widthPct: 11 }),
            makeCell(fmtNum(section4.group7.ndv_gs, 3), { sizePt: 8.5, widthPct: 11 }),
            makeCell(fmtNum(section4.group7.ndv_tpy, 2), { sizePt: 8.5, widthPct: 10 }),
            makeCell(fmtNum(section4.group7.C_ndv_gm3, 3), { sizePt: 8.5, widthPct: 10 }),
            makeCell(section4.group7.isNdvCompliant ? 'Собл.' : 'Превыш.', { bold: true, sizePt: 8.5, widthPct: 11 }),
          ],
        }),
      ],
    }),

    // ==================== РАЗДЕЛ 5 ====================
    pHeading('5 АНАЛИЗ ВЛИЯНИЯ ПРОЕКТИРУЕМОГО ОБЪЕКТА НА СОСТОЯНИЕ ОКРУЖАЮЩЕЙ СРЕДЫ', 1),
    pHeading('5.1 Определение коэффициента опасности предприятия (КОП)', 2),
    pText('Коэффициент опасности предприятия КОП (в долях ПДКсс) вычисляется по годовым валовым выбросам загрязняющих веществ [1, с. 483; 4]:'),
    ...pFormula(
      `КОП = ∑ (M'_i / ПДК_{сс,i})^α_i = ${kopTerms || '0'} = ${fmtNum(section5.KOP, 2)}`,
      '(5.1)'
    ),
    ...pLegend([
      ...section3.pollutants
        .filter((p) => p.kopTerm > 0)
        .map(
          (p) =>
            `${p.formula}: M' = ${fmtNum(p.M_tpy, 2)} т/год, ПДКсс = ${fmtTrim(p.pdkSs, 3)} мг/м³, α = ${fmtTrim(POLLUTANTS_STANDARDS[p.id].alphaKop, 2)} → вклад (${fmtNum(p.kopTerm, 2)});`
        ),
      `Итоговый КОП = ${fmtNum(section5.KOP, 2)} → ${section5.hazardCategory} категория опасности, базовая СЗЗ l₀ = ${section5.l0} м (таблица 5.1).`,
    ]),
    pTableCaption('Таблица 5.1 — Классификация категорий опасности предприятия и базовая СЗЗ [4]'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('Категория', { header: true, widthPct: 24 }),
            makeCell('Диапазон КОП', { header: true, widthPct: 26 }),
            makeCell('Базовая СЗЗ l₀, м', { header: true, widthPct: 24 }),
            makeCell('Принято по объекту', { header: true, widthPct: 26 }),
          ],
        }),
        ...[
          ['I категория', 'КОП > 10⁶', '1000', section5.hazardCategory === 'I'],
          ['II категория', '10⁴ < КОП ≤ 10⁶', '500', section5.hazardCategory === 'II'],
          ['III категория', '10³ < КОП ≤ 10⁴', '300', section5.hazardCategory === 'III'],
          ['IV категория', 'КОП ≤ 10³', '100', section5.hazardCategory === 'IV'],
        ].map(
          ([cat, rng, l0val, isCur]) =>
            new TableRow({
              cantSplit: true,
              children: [
                makeCell(String(cat), { bold: Boolean(isCur), sizePt: 9.5, widthPct: 24 }),
                makeCell(String(rng), { bold: Boolean(isCur), sizePt: 9.5, widthPct: 26 }),
                makeCell(String(l0val), { bold: Boolean(isCur), sizePt: 9.5, widthPct: 24 }),
                makeCell(isCur ? `Да (${fmtNum(section5.KOP, 2)})` : '—', { bold: Boolean(isCur), sizePt: 9.5, widthPct: 26 }),
              ],
            })
        ),
      ],
    }),

    pHeading('5.2 Выбор и расчет санитарно-защитной зоны (СЗЗ)', 2),
    pText(
      `Поскольку метеорологическая роза ветров показывает направление, ОТКУДА дует ветер, перенос факела и граница СЗЗ по каждому румбу r рассчитываются по повторяемости противоположного румба [1, с. 484]:`
    ),
    ...pFormula(
      `l_р(r) = l_0 · (P(противоп. r) / P_0);   l_{прин}(r) = max(l_0; l_р(r))`,
      '(5.2)'
    ),
    ...pLegend([
      `l₀ = ${section5.l0} м — базовая санитарно-защитная зона для ${section5.hazardCategory} категории опасности;`,
      `P₀ = 12,5% — повторяемость румбов при круговой розе ветров (100% / 8).`,
    ]),
    ...section5.szzRose.map((r) =>
      pText(
        `• Направление СЗЗ «${r.label}» (ветер с «${r.windSourceLabel}», P = ${fmtNum(r.P_percent, 1)}%): lр = ${section5.l0} · (${fmtNum(r.P_percent, 1)} / 12,5) = ${fmtNum(r.l_p, 1)} м → принято lприн = ${fmtNum(r.l_adopted, 1)} м;`,
        { sizePt: 11.5, indentFirstLineTwips: 360, spaceBeforeTwips: 10, spaceAfterTwips: 15, lineTwips: 280 }
      )
    ),
    pTableCaption('Таблица 5.2 — Расчёт размеров санитарно-защитной зоны (СЗЗ) по 8 румбам (противоположное направление переноса)'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('Граница СЗЗ', { header: true, widthPct: 16 }),
            makeCell('Ветер ОТКУДА', { header: true, widthPct: 16 }),
            makeCell('P, %', { header: true, widthPct: 12 }),
            makeCell('P₀, %', { header: true, widthPct: 12 }),
            makeCell('l₀, м', { header: true, widthPct: 14 }),
            makeCell('lр, м', { header: true, widthPct: 15 }),
            makeCell('lприн, м', { header: true, widthPct: 15 }),
          ],
        }),
        ...section5.szzRose.map(
          (row) =>
            new TableRow({
              cantSplit: true,
              children: [
                makeCell(row.label, { bold: true, widthPct: 16 }),
                makeCell(row.windSourceLabel, { widthPct: 16 }),
                makeCell(fmtNum(row.P_percent, 1), { widthPct: 12 }),
                makeCell(fmtNum(row.P0_percent, 1), { widthPct: 12 }),
                makeCell(fmtTrim(row.l0, 0), { widthPct: 14 }),
                makeCell(fmtNum(row.l_p, 1), { widthPct: 15 }),
                makeCell(fmtNum(row.l_adopted, 1), { bold: true, widthPct: 15 }),
              ],
            })
        ),
      ],
    }),
    ...roseSzzDrawing,

    pHeading('5.3 Расчет концентрации доминирующего вредного вещества в заданной точке местности', 2),
    pText(
      `Расчёт приземных концентраций в контрольной точке с координатами X = ${fmtTrim(inputs.controlPointX, 0)} м, Y = ${fmtTrim(inputs.controlPointY, 0)} м выполнен по методике ОНД-86 [2; 1, с. 494–499].`
    ),
    ...pFormula(
      `C_{м,i} = (A · M_i · F_i · m · n · η_р) / (H^2 · cbrt(L_д · Δt)) = (${fmtTrim(city.A, 0)} · ${fmtNum(section4.dominant.M_gs, 4)} · ${fmtNum(section4.dominant.F, 1)} · ${fmtNum(section4.m_coef, 3)} · ${fmtNum(section4.n_coef, 3)} · ${fmtNum(city.eta_p, 2)}) / (${fmtTrim(inputs.stackHeight, 1)}^2 · cbrt(${fmtNum(section4.L_d, 3)} · ${fmtNum(section4.deltaT, 1)})) = ${fmtNum(section5.C_m, 4)} мг/м³`,
      '(5.3)'
    ),
    ...section5.pointConcentrations.map((row) =>
      pText(
        `• для ${row.formula}: Cм = ${fmtNum(row.C_m, 4)} мг/м³ (с фоном Cм + Cф = ${fmtNum(row.C_m + row.cBackground, 4)} мг/м³);`,
        { sizePt: 11.5, indentFirstLineTwips: 360, spaceBeforeTwips: 10, spaceAfterTwips: 15, lineTwips: 280 }
      )
    ),
    ...pFormula(
      section4.v_m <= 0.5
        ? `u_м = 0,500 м/с;   d = 2,48 · (1 + 0,28 · cbrt(f)) = ${fmtNum(section5.d_coef, 3)}`
        : section4.v_m <= 2.0
        ? `u_м = v_м = ${fmtNum(section5.u_m, 3)} м/с;   d = 4,95 · (1 + 0,28 · cbrt(f)) = ${fmtNum(section5.d_coef, 3)}`
        : `u_м = v_м · (1 + 0,12 · √f) = ${fmtNum(section5.u_m, 3)} м/с;   d = 7 · √v_м · (1 + 0,28 · cbrt(f)) = ${fmtNum(section5.d_coef, 3)}`,
      '(5.4)'
    ),
    ...pFormula(
      `X_м = ((5 − F) / 4) · d · H = ((5 − ${fmtNum(section4.dominant.F, 1)}) / 4) · ${fmtNum(section5.d_coef, 3)} · ${fmtTrim(inputs.stackHeight, 1)} = ${fmtNum(section5.X_m, 2)} м`,
      '(5.5)'
    ),
    ...pFormula(
      `X̄ = X / X_м = ${fmtTrim(inputs.controlPointX, 0)} / ${fmtNum(section5.X_m, 2)} = ${fmtNum(section5.xRatio, 4)} ⇒ S_1 = ${fmtNum(section5.S1, 4)};   C_x = S_1 · C_м = ${fmtNum(section5.S1, 4)} · ${fmtNum(section5.C_m, 4)} = ${fmtNum(section5.C_x, 4)} мг/м³`,
      '(5.6)'
    ),
    ...pFormula(
      `t_y = (u · Y^2) / X^2 = (${fmtNum(section5.u_used_for_Cy, 3)} · ${fmtTrim(inputs.controlPointY, 0)}^2) / ${fmtTrim(inputs.controlPointX, 0)}^2 = ${fmtNum(section5.t_y, 4)}`,
      '(5.7)'
    ),
    ...pFormula(
      `S_2 = 1 / ((1 + 5 · t_y + 12,8 · t_y^2 + 17 · t_y^3 + 45,1 · t_y^4)^2) = 1 / ((1 + ${fmtNum(5 * section5.t_y, 4)} + ${fmtNum(12.8 * section5.t_y ** 2, 4)} + ${fmtNum(17 * section5.t_y ** 3, 4)} + ${fmtNum(45.1 * section5.t_y ** 4, 4)})^2) = ${fmtNum(section5.S2, 4)}`,
      '(5.8)'
    ),
    ...pFormula(
      `C_y = S_2 · C_x = ${fmtNum(section5.S2, 4)} · ${fmtNum(section5.C_x, 4)} = ${fmtNum(section5.C_y, 4)} мг/м³;   C_действ = C_y + C_ф = ${fmtNum(section5.C_y, 4)} + ${fmtNum(section4.dominant.cBackground, 4)} = ${fmtNum(section5.C_actual, 4)} мг/м³`,
      '(5.9)'
    ),
    ...pLegend([
      `u = ${fmtNum(section5.u_used_for_Cy, 3)} м/с — расчётная скорость ветра в контрольной точке;`,
      `S₁ = ${fmtNum(section5.S1, 4)} — безразмерный коэффициент продольного рассеивания при X/Xм = ${fmtNum(section5.xRatio, 4)} [2, п. 2.12];`,
      `S₂ = ${fmtNum(section5.S2, 4)} — безразмерный коэффициент поперечного рассеивания [2, п. 2.13];`,
      `Cдейств = ${fmtNum(section5.C_actual, 4)} мг/м³ (${fmtNum(section5.pdkRatioPercent, 1)}% от ПДКмр = ${fmtTrim(section4.dominant.pdkMr, 3)} мг/м³) — ${section5.isPointCompliant ? 'условие выполняется' : 'превышение ПДК'}.`,
    ]),
    pTableCaption(
      `Таблица 5.3 — Приземные концентрации в точке местности (${fmtTrim(inputs.controlPointX, 0)}; ${fmtTrim(inputs.controlPointY, 0)}) м по всем веществам`
    ),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('Вещество', { header: true, widthPct: 16 }),
            makeCell('Cм, мг/м³', { header: true, widthPct: 11 }),
            makeCell('Xм, м', { header: true, widthPct: 9 }),
            makeCell('Cx, мг/м³', { header: true, widthPct: 11 }),
            makeCell('Cy, мг/м³', { header: true, widthPct: 11 }),
            makeCell('Cф, мг/м³', { header: true, widthPct: 10 }),
            makeCell('Cдейств', { header: true, widthPct: 11 }),
            makeCell('ПДКмр', { header: true, widthPct: 10 }),
            makeCell('Доля ПДК', { header: true, widthPct: 11 }),
          ],
        }),
        ...section5.pointConcentrations.map(
          (row) =>
            new TableRow({
              cantSplit: true,
              children: [
                makeCell(row.formula, { align: AlignmentType.LEFT, bold: row.isDominant, sizePt: 8.5, widthPct: 16 }),
                makeCell(fmtNum(row.C_m, 4), { sizePt: 8.5, widthPct: 11 }),
                makeCell(fmtNum(row.X_m, 1), { sizePt: 8.5, widthPct: 9 }),
                makeCell(fmtNum(row.C_x, 4), { sizePt: 8.5, widthPct: 11 }),
                makeCell(fmtNum(row.C_y, 4), { sizePt: 8.5, widthPct: 11 }),
                makeCell(fmtNum(row.cBackground, 4), { sizePt: 8.5, widthPct: 10 }),
                makeCell(fmtNum(row.C_actual, 4), { bold: row.isDominant, sizePt: 8.5, widthPct: 11 }),
                makeCell(fmtTrim(row.pdkMr, 3), { sizePt: 8.5, widthPct: 10 }),
                makeCell(`${fmtNum(row.pdkRatioPercent, 1)}%`, { bold: row.isDominant, sizePt: 8.5, widthPct: 11 }),
              ],
            })
        ),
      ],
    }),
    ...axialDrawing,
    ...transDrawing,

    // ==================== РАЗДЕЛ 6 ====================
    pHeading('6 РАСЧЕТ ЭКОНОМИЧЕСКОГО УЩЕРБА ОТ ЗАГРЯЗНЕНИЯ АТМОСФЕРНОГО ВОЗДУХА ВЫБРОСАМИ ПРОЕКТИРУЕМОГО ОБЪЕКТА', 1),
    pHeading('6.1 Определение возможного ущерба народному хозяйству. Расчет возможного количества налогов и штрафов', 2),
    pText('Поправка на рассеивание примесей по высоте трубы и тепловому подъёму факела [1, с. 486–489]:'),
    ...pFormula(
      `φ = 1 + Δt / 75 = 1 + ${fmtNum(section4.deltaT, 1)} / 75 = ${fmtNum(section6.phi, 3)};   f_ущ = 100 / (100 + φ · H) = 100 / (100 + ${fmtNum(section6.phi, 3)} · ${fmtTrim(inputs.stackHeight, 1)}) = ${fmtNum(section6.fDamage, 4)}`,
      '(6.1)'
    ),
    ...pFormula(
      `У_{в,i} = γ · δ · f_i · A_i · M'_{в,i};   У_в = ∑ У_{в,i} = ${fmtNum(section6.sumDamage_noCleanup, 2)} у.е./год`,
      '(6.2)'
    ),
    ...pFormula(
      `У_{в.полн} = У_в + У_{н.в} + У_{ш.в} = ${fmtNum(section6.sumDamage_noCleanup, 2)} + ${fmtNum(section6.sumTaxes_noCleanup, 2)} + ${fmtNum(section6.sumFines_noCleanup, 2)} = ${fmtNum(section6.sumTotalDamage_noCleanup, 2)} у.е./год`,
      '(6.3)'
    ),
    ...pLegend([
      `γ = ${fmtNum(section6.gamma, 2)} у.е./усл.т — удельный экономический ущерб от выброса условной тонны примеси;`,
      `δ = ${fmtNum(section6.delta, 2)} — коэффициент относительной опасности загрязнения территории (${section6.zoneName});`,
      `fтв = ${fmtNum(section6.fSolid, 4)}, fгаз = ${fmtNum(section6.fGas, 4)} — коэффициенты характера рассеивания в атмосфере;`,
      `kш = ${fmtTrim(section6.penaltyMultiplier, 0)} — кратность штрафа за сверхлимитный выброс (M' > НДВ').`,
    ]),
    pHeading('6.2 Определение фактического ущерба народному хозяйству с учетом природоохранных мероприятий', 2),
    ...pFormula(
      `У_{ф,i} = γ · δ · f_i · A_i · M'_{ф,i};   У_ф = ∑ У_{ф,i} = ${fmtNum(section6.sumDamage_actual, 2)} у.е./год`,
      '(6.4)'
    ),
    ...pFormula(
      `У_{ф.полн} = У_ф + У_н + У_ш = ${fmtNum(section6.sumDamage_actual, 2)} + ${fmtNum(section6.sumTaxes_actual, 2)} + ${fmtNum(section6.sumFines_actual, 2)} = ${fmtNum(section6.sumTotalDamage_actual, 2)} у.е./год`,
      '(6.5)'
    ),
    ...pFormula(
      `У_пред = У_{в.полн} − У_{ф.полн} = ${fmtNum(section6.sumTotalDamage_noCleanup, 2)} − ${fmtNum(section6.sumTotalDamage_actual, 2)} = ${fmtNum(section6.preventedDamage, 2)} у.е./год`,
      '(6.6)'
    ),
    pTableCaption('Таблица 6.1 — Эколого-экономический ущерб, налог и штраф по веществам (у.е./год)'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('Вещество', { header: true, widthPct: 14 }),
            makeCell('Ai', { header: true, widthPct: 8 }),
            makeCell("M'без оч.", { header: true, widthPct: 11 }),
            makeCell("M'факт", { header: true, widthPct: 11 }),
            makeCell('Ув, у.е./г', { header: true, widthPct: 11 }),
            makeCell('Уф, у.е./г', { header: true, widthPct: 11 }),
            makeCell('Налог Ун', { header: true, widthPct: 11 }),
            makeCell('Штраф Уш', { header: true, widthPct: 11 }),
            makeCell('Уф.полн', { header: true, widthPct: 12 }),
          ],
        }),
        ...section6.rows.map(
          (r) =>
            new TableRow({
              cantSplit: true,
              children: [
                makeCell(r.formula, { align: AlignmentType.LEFT, sizePt: 8.5, widthPct: 14 }),
                makeCell(fmtNum(r.Ai, 1), { sizePt: 8.5, widthPct: 8 }),
                makeCell(fmtNum(r.M_tpy_noCleanup, 2), { sizePt: 8.5, widthPct: 11 }),
                makeCell(fmtNum(r.M_tpy_actual, 2), { sizePt: 8.5, widthPct: 11 }),
                makeCell(fmtNum(r.damage_noCleanup, 1), { sizePt: 8.5, widthPct: 11 }),
                makeCell(fmtNum(r.damage_actual, 1), { sizePt: 8.5, widthPct: 11 }),
                makeCell(fmtNum(r.tax_actual, 1), { sizePt: 8.5, widthPct: 11 }),
                makeCell(fmtNum(r.fine_actual, 1), { sizePt: 8.5, widthPct: 11 }),
                makeCell(fmtNum(r.totalDamage_actual, 1), { bold: true, sizePt: 8.5, widthPct: 12 }),
              ],
            })
        ),
        new TableRow({
          children: [
            makeCell('Итого по котельной', { bold: true, align: AlignmentType.LEFT, colSpan: 4, widthPct: 44 }),
            makeCell(fmtNum(section6.sumDamage_noCleanup, 1), { bold: true, sizePt: 8.5, widthPct: 11 }),
            makeCell(fmtNum(section6.sumDamage_actual, 1), { bold: true, sizePt: 8.5, widthPct: 11 }),
            makeCell(fmtNum(section6.sumTaxes_actual, 1), { bold: true, sizePt: 8.5, widthPct: 11 }),
            makeCell(fmtNum(section6.sumFines_actual, 1), { bold: true, sizePt: 8.5, widthPct: 11 }),
            makeCell(fmtNum(section6.sumTotalDamage_actual, 1), { bold: true, sizePt: 8.5, widthPct: 12 }),
          ],
        }),
      ],
    }),

    // ==================== РАЗДЕЛ 7 ====================
    pHeading('7 РАСЧЕТ ЭКОНОМИЧЕСКОГО ЭФФЕКТА ОТ ПРИРОДООХРАННЫХ МЕРОПРИЯТИЙ', 1),
    pText(`Годовые текущие затраты на содержание и эксплуатацию газоочистного оборудования («${collector.name}») и экономическая эффективность природоохранных мероприятий определяются согласно [1, с. 490]:`),
    ...pFormula(
      `N_у = (L_д · ΔP · k) / 1000 = (${fmtNum(section4.L_d, 3)} · ${fmtTrim(collector.deltaP, 0)} · ${fmtNum(section7.kFanReserve, 2)}) / 1000 = ${fmtNum(section7.N_u_kW, 2)} кВт;   N_г = N_у · τ = ${fmtNum(section7.N_u_kW, 2)} · ${fmtTrim(inputs.operatingHours, 0)} = ${fmtNum(section7.N_g_kWh, 0)} кВт·ч/год`,
      '(7.1)'
    ),
    ...pFormula(
      `З_э = N_г · С_э = ${fmtNum(section7.N_g_kWh, 0)} · ${fmtNum(section7.electricityPrice, 3)} = ${fmtNum(section7.Z_e, 2)} у.е./год`,
      '(7.2)'
    ),
    ...pFormula(
      `З_а = α_а · З_{кап} = ${fmtNum(section7.amortizationRate, 3)} · ${fmtTrim(section7.Z_cap, 0)} = ${fmtNum(section7.Z_a, 2)} у.е./год;   З_р = α_р · З_{кап} = ${fmtNum(section7.repairRate, 4)} · ${fmtTrim(section7.Z_cap, 0)} = ${fmtNum(section7.Z_r, 2)} у.е./год`,
      '(7.3)'
    ),
    ...pFormula(
      `З_{тек} = З_э + З_а + З_р = ${fmtNum(section7.Z_e, 2)} + ${fmtNum(section7.Z_a, 2)} + ${fmtNum(section7.Z_r, 2)} = ${fmtNum(section7.Z_tek, 2)} у.е./год`,
      '(7.4)'
    ),
    ...pLegend([
      `ΔP = ${fmtTrim(collector.deltaP, 0)} Па — гидравлическое сопротивление газоочистного аппарата; k = ${fmtNum(section7.kFanReserve, 2)} — коэффициент запаса;`,
      `Сэ = ${fmtNum(section7.electricityPrice, 3)} у.е./(кВт·ч) — тариф на электроэнергию; Зкап = ${fmtTrim(section7.Z_cap, 0)} у.е. — капиталовложения;`,
      `αа = ${fmtNum(section7.amortizationRate, 3)}, αр = ${fmtNum(section7.repairRate, 4)}, kн = ${fmtNum(section7.normEfficiency, 2)} — нормы амортизации, ремонта и эффективности.`,
    ]),
    ...pFormula(
      section7.paybackYears !== null
        ? `Э_о = У_пред − З_{тек} = ${fmtNum(section6.preventedDamage, 2)} − ${fmtNum(section7.Z_tek, 2)} = ${fmtNum(section7.E_o, 2)} у.е./год;   Э_х = Э_о − k_н · З_{кап} = ${fmtNum(section7.E_h, 2)} у.е./год;   T_{ок} = З_{кап} / Э_о = ${fmtNum(section7.paybackYears, 2)} лет`
        : `Э_о = У_пред − З_{тек} = ${fmtNum(section6.preventedDamage, 2)} − ${fmtNum(section7.Z_tek, 2)} = ${fmtNum(section7.E_o, 2)} у.е./год;   Э_х = Э_о − k_н · З_{кап} = ${fmtNum(section7.E_h, 2)} у.е./год`,
      '(7.5)'
    ),
    pTableCaption('Таблица 7.1 — Технико-экономические показатели принятого газоочистного оборудования'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('Наименование показателя', { header: true, widthPct: 48 }),
            makeCell('Обозначение', { header: true, widthPct: 14 }),
            makeCell('Значение', { header: true, widthPct: 22 }),
            makeCell('Ед. изм.', { header: true, widthPct: 16 }),
          ],
        }),
        ...[
          ['Принятый газоочистной аппарат', '—', collector.name, '—'],
          ['КПД улавливания твёрдых частиц', 'ηз', fmtNum(collector.etaAsh * 100, 1), '%'],
          ['Гидравлическое сопротивление', 'ΔP', fmtTrim(collector.deltaP, 0), 'Па'],
          ['Капитальные вложения на газоочистку', 'Зкап', fmtTrim(section7.Z_cap, 0), 'у.е.'],
          ['Установленная мощность вентилятора', 'Nу', fmtNum(section7.N_u_kW, 2), 'кВт'],
          ['Годовой расход электроэнергии', 'Nг', fmtNum(section7.N_g_kWh, 0), 'кВт·ч/год'],
          ['Годовые затраты на электроэнергию', 'Зэ', fmtNum(section7.Z_e, 1), 'у.е./год'],
          ['Амортизационные отчисления', 'За', fmtNum(section7.Z_a, 1), 'у.е./год'],
          ['Затраты на текущий ремонт', 'Зр', fmtNum(section7.Z_r, 1), 'у.е./год'],
          ['Суммарные эксплуатационные затраты', 'Зтек', fmtNum(section7.Z_tek, 1), 'у.е./год'],
          ['Предотвращённый экономический ущерб', 'Упред', fmtNum(section6.preventedDamage, 1), 'у.е./год'],
          ['Общий экономический эффект', 'Эо', fmtNum(section7.E_o, 1), 'у.е./год'],
          ['Хозрасчётный экономический эффект', 'Эх', fmtNum(section7.E_h, 1), 'у.е./год'],
          [
            'Срок окупаемости капитальных вложений',
            'Ток',
            section7.paybackYears !== null ? fmtNum(section7.paybackYears, 2) : 'не окупается',
            section7.paybackYears !== null ? 'лет' : '—',
          ],
        ].map(
          ([name, sym, val, unit]) =>
            new TableRow({
              cantSplit: true,
              children: [
                makeCell(name, { align: AlignmentType.LEFT, sizePt: 9.5, bold: sym === 'Эх', widthPct: 48 }),
                makeCell(sym, { sizePt: 9.5, widthPct: 14 }),
                makeCell(val, { bold: true, sizePt: 9.5, widthPct: 22 }),
                makeCell(unit, { sizePt: 9.5, widthPct: 16 }),
              ],
            })
        ),
      ],
    }),
    ...econDrawing,

    // ==================== ЗАКЛЮЧЕНИЕ И ИСТОЧНИКИ ====================
    pHeading('ЗАКЛЮЧЕНИЕ', 1),
    pText(
      `1. Для котельной в г. ${city.name} на топливе «${fuel.name}» при установке газоочистки «${collector.name}» (ηз = ${fmtNum(collector.etaAsh * 100, 1)}%) валовый выброс ЗВ снижен с ${fmtNum(section3.totalM_noCleanup_tpy, 2)} т/год до ${fmtNum(section3.totalM_tpy, 2)} т/год.`
    ),
    pText(
      `2. Объёмный расход дымовых газов составил Lд = ${fmtNum(section4.L_d, 3)} м³/с (Lд.год = ${fmtNum(section4.L_d_annual, 0)} м³/год), диаметр устья трубы D = ${fmtNum(section4.D_stack, 3)} м. Ведущий фактор загрязнения атмосферы — ${section4.dominant.name} (${section4.dominant.formula}) с показателем Π = ${fmtNum(section4.dominant.Pi, 0)} м³/с.`
    ),
    pText(
      `3. Категория опасности предприятия КОП = ${fmtNum(section5.KOP, 1)} (${section5.hazardCategory} категория), максимальная СЗЗ по противоположному откладыванию розы ветров — ${fmtNum(section5.szzMax, 1)} м (румб ${bestSzzRhomb.label}, от ветра ${bestSzzRhomb.windSourceLabel} ${fmtNum(bestSzzRhomb.P_percent, 1)}%). По методике ОНД-86 Cм + Cф = ${fmtNum(section5.C_m_withBg, 4)} мг/м³, концентрация в контрольной точке Cдейств = ${fmtNum(section5.C_actual, 4)} мг/м³ (${fmtNum(section5.pdkRatioPercent, 1)}% от ПДКмр).`
    ),
    pText(
      `4. Предотвращённый эколого-экономический ущерб равен Упред = ${fmtNum(section6.preventedDamage, 1)} у.е./год (fущ = ${fmtNum(section6.fDamage, 3)}), хозрасчётный экономический эффект составляет Эх = ${fmtNum(section7.E_h, 1)} у.е./год (${section7.isEconomicallyEffective ? 'вариант экономически эффективен' : 'требуется корректировка оборудования'}).`
    ),
    pHeading('СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ', 1),
    pText(
      '1. Хрусталёв Б. М. Теплоснабжение и вентиляция. Курсовое и дипломное проектирование : учеб. пособие / Б. М. Хрусталёв, Ю. Я. Кувшинов, В. М. Копко. – М. : Изд-во АСВ, 2008. – 784 с. (Глава VI, с. 475–492).'
    ),
    pText(
      '2. ОНД-86. Методика расчёта концентраций в атмосферном воздухе вредных веществ, содержащихся в выбросах предприятий. – Л. : Гидрометеоиздат, 1987. – 94 с.'
    ),
    pText('3. СНиП II-33-75 / СНиП 23-01-99*. Строительная климатология. – М. : Госстрой России, 2003. – 74 с.'),
    pText('4. СанПиН. Санитарно-защитные зоны и санитарная классификация предприятий, сооружений и иных объектов.'),
    pText('5. ГОСТ 2.105-95. Единая система конструкторской документации. Общие требования к текстовым документам.'),
  ];

  const a3SectionChildren: (Paragraph | Table)[] = [
    pText('ПРИЛОЖЕНИЕ А — Графическая часть курсовой работы (Лист А3 ЕСКД)', {
      bold: true,
      sizePt: 11,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceBeforeTwips: 0,
      spaceAfterTwips: 40,
    }),
    ...(a3SheetDrawing.length > 0
      ? a3SheetDrawing
      : [
          pText(
            `Лист А3 формируется при экспорте из браузера: г. ${city.name}, КОП = ${fmtNum(section5.KOP, 1)}, СЗЗ max = ${fmtNum(section5.szzMax, 1)} м, Cм = ${fmtNum(section5.C_m, 4)} мг/м³.`,
            { align: AlignmentType.CENTER, indentFirstLineTwips: 0 }
          ),
        ]),
  ];

  return new Document({
    creator: 'БНТУ Инженерная экология',
    title: `Пояснительная записка БНТУ — ${city.name} (${cipher.rawCipher})`,
    description: 'Эколого-экономическое обоснование проектируемого промышленного объекта (Хрусталёв Глава VI, ОНД-86)',
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 709,
              bottom: 709,
              left: 1417,
              right: 567,
            },
            borders: {
              pageBorders: {
                display: PageBorderDisplay.ALL_PAGES,
                offsetFrom: PageBorderOffsetFrom.TEXT,
                zOrder: PageBorderZOrder.FRONT,
              },
              pageBorderTop: { style: BorderStyle.SINGLE, size: 12, color: '000000', space: 12 },
              pageBorderBottom: { style: BorderStyle.SINGLE, size: 12, color: '000000', space: 12 },
              pageBorderLeft: { style: BorderStyle.SINGLE, size: 12, color: '000000', space: 12 },
              pageBorderRight: { style: BorderStyle.SINGLE, size: 12, color: '000000', space: 12 },
            },
          },
        },
        children,
      },
      {
        properties: {
          page: {
            size: {
              // docx при PageOrientation.LANDSCAPE ожидает width = короткая сторона (297 мм), height = длинная (420 мм)
              width: 16838,
              height: 23811,
              orientation: PageOrientation.LANDSCAPE,
            },
            margin: {
              top: 283,
              bottom: 283,
              left: 283,
              right: 283,
            },
          },
        },
        children: a3SectionChildren,
      },
    ],
  });
}

export async function buildCourseworkDocxBuffer(
  calc: FullCourseworkCalculation
): Promise<Uint8Array> {
  const doc = await buildCourseworkWordDocument(calc);
  const u8 = await Packer.toBuffer(doc);
  return new Uint8Array(u8);
}

export async function exportCourseworkToWord(calc: FullCourseworkCalculation): Promise<void> {
  const doc = await buildCourseworkWordDocument(calc);
  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeCity = calc.city.name.replace(/[^\wа-яА-ЯёЁ-]+/g, '_');
  link.href = url;
  link.download = `ПЗ_Экология_БНТУ_${safeCity}_${calc.cipher.wallCode}_${calc.cipher.roofCode}.docx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
