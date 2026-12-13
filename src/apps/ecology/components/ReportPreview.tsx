/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Академическая расчетно-пояснительная записка по ГОСТ 2.105-95 / ЕСКД
 * Дисциплина «Инженерная экология» — Эколого-экономическое обоснование проектируемого промышленного объекта (БНТУ, ФЭС)
 */

import React from 'react';
import {
  FullCourseworkCalculation,
  PollutantEmissionResult,
  PointDispersionItem,
} from '../logic/calculations';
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
} from './EcologyDiagrams';
import { Printer, Download, FileText, FileSpreadsheet, Lock, CheckCircle2, AlertTriangle, Compass } from 'lucide-react';
import { exportSvgToDwg } from '../export/dwgExport';

interface ReportPreviewProps {
  calc: FullCourseworkCalculation;
  onPrint: () => void;
  onExportPdf: () => void;
  onExportWord?: () => void;
  onExportExcel?: () => void;
  isWordLicensed?: boolean;
}

const TOTAL_PAGES = 19;

const ReportFigure: React.FC<{ svg: string; caption: string; testId?: string }> = ({
  svg,
  caption,
  testId,
}) => {
  const dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return (
    <figure className="my-2.5 text-center break-inside-avoid bg-white" data-testid={testId}>
      <img
        src={dataUri}
        alt={caption}
        className="mx-auto max-w-full h-auto border border-gray-300 bg-white"
      />
      <figcaption className="text-[11px] mt-1 font-serif text-black">{caption}</figcaption>
    </figure>
  );
};

/** Чистая вертикальная дробь для академического HTML/PDF отчёта (без LaTeX) */
const Frac: React.FC<{ num: React.ReactNode; den: React.ReactNode }> = ({ num, den }) => (
  <span className="inline-flex flex-col items-center align-middle mx-0.5 text-[11px] leading-tight">
    <span className="border-b border-black px-1 pb-0.5">{num}</span>
    <span className="px-1 pt-0.5">{den}</span>
  </span>
);

/** Чистый знак корня с верхней чертой над подкоренным выражением */
const Root: React.FC<{ deg?: number; children: React.ReactNode }> = ({ deg, children }) => (
  <span className="inline-flex items-baseline align-middle">
    {deg ? <sup className="text-[8.5px] -mr-0.5">{deg}</sup> : null}
    <span className="text-[13px] leading-none">√</span>
    <span className="border-t border-black px-0.5 leading-snug">{children}</span>
  </span>
);

/** Основная надпись по ГОСТ 2.104-2006 (Форма 1) для листа «ОГЛАВЛЕНИЕ» */
const BigEskdStamp: React.FC<{
  docCode: string;
  studentName: string;
  reviewerName: string;
  groupName: string;
  cityName: string;
  pageNum: number;
  totalPages: number;
}> = ({ docCode, studentName, reviewerName, groupName, cityName, pageNum, totalPages }) => (
  <div className="mt-6 pt-2">
    <table className="w-full table-fixed border-collapse border border-black text-[9.5px] font-sans leading-tight">
      <colgroup>
        <col style={{ width: '5%' }} />
        <col style={{ width: '5%' }} />
        <col style={{ width: '14%' }} />
        <col style={{ width: '9%' }} />
        <col style={{ width: '8%' }} />
        <col style={{ width: '38%' }} />
        <col style={{ width: '7%' }} />
        <col style={{ width: '7%' }} />
        <col style={{ width: '7%' }} />
      </colgroup>
      <tbody>
        <tr>
          <td className="border border-black px-1 py-0.5 text-center">Изм.</td>
          <td className="border border-black px-1 py-0.5 text-center">Лист</td>
          <td className="border border-black px-1 py-0.5 text-center">№ докум.</td>
          <td className="border border-black px-1 py-0.5 text-center">Подпись</td>
          <td className="border border-black px-1 py-0.5 text-center">Дата</td>
          <td className="border border-black px-2 py-1 text-center font-bold text-[10.5px]" colSpan={4} rowSpan={2}>
            {docCode}
          </td>
        </tr>
        <tr>
          <td className="border border-black px-1 py-0.5 h-4"></td>
          <td className="border border-black px-1 py-0.5"></td>
          <td className="border border-black px-1 py-0.5"></td>
          <td className="border border-black px-1 py-0.5"></td>
          <td className="border border-black px-1 py-0.5"></td>
        </tr>
        <tr>
          <td className="border border-black px-1.5 py-0.5" colSpan={2}>Разраб.</td>
          <td className="border border-black px-1.5 py-0.5 font-medium truncate">{studentName || 'Синькевич В.А.'}</td>
          <td className="border border-black px-1 py-0.5"></td>
          <td className="border border-black px-1 py-0.5"></td>
          <td className="border border-black px-2 py-1 text-center font-semibold" rowSpan={4}>
            Эколого-экономическое обоснование проектируемого промышленного объекта (г. {cityName})
            <div className="font-normal text-[9px] mt-0.5">Пояснительная записка</div>
          </td>
          <td className="border border-black px-1 py-0.5 text-center">Лит.</td>
          <td className="border border-black px-1 py-0.5 text-center">Лист</td>
          <td className="border border-black px-1 py-0.5 text-center">Листов</td>
        </tr>
        <tr>
          <td className="border border-black px-1.5 py-0.5" colSpan={2}>Пров.</td>
          <td className="border border-black px-1.5 py-0.5 font-medium truncate">{reviewerName || 'Золотарева И.М.'}</td>
          <td className="border border-black px-1 py-0.5"></td>
          <td className="border border-black px-1 py-0.5"></td>
          <td className="border border-black px-1 py-0.5 text-center font-bold">У</td>
          <td className="border border-black px-1 py-0.5 text-center font-bold">{pageNum}</td>
          <td className="border border-black px-1 py-0.5 text-center font-bold">{totalPages}</td>
        </tr>
        <tr>
          <td className="border border-black px-1.5 py-0.5" colSpan={2}>Н. контр.</td>
          <td className="border border-black px-1.5 py-0.5"></td>
          <td className="border border-black px-1 py-0.5"></td>
          <td className="border border-black px-1 py-0.5"></td>
          <td className="border border-black px-1.5 py-1 text-center font-semibold" colSpan={3} rowSpan={2}>
            БНТУ ФЭС каф. ТГВ
            <div className="font-normal text-[9px]">гр. {groupName || '11004224'}</div>
          </td>
        </tr>
        <tr>
          <td className="border border-black px-1.5 py-0.5" colSpan={2}>Утв.</td>
          <td className="border border-black px-1.5 py-0.5"></td>
          <td className="border border-black px-1 py-0.5"></td>
          <td className="border border-black px-1 py-0.5"></td>
        </tr>
      </tbody>
    </table>
  </div>
);

/** Последующая основная надпись по ГОСТ 2.104-2006 (Форма 2а) для текстовых листов */
const EskdFooterStamp: React.FC<{ pageNum: number; docCode: string }> = ({ pageNum, docCode }) => (
  <div className="mt-6 pt-2">
    <table className="w-full table-fixed border-collapse border border-black text-[10px] font-sans">
      <colgroup>
        <col style={{ width: '7%' }} />
        <col style={{ width: '7%' }} />
        <col style={{ width: '16%' }} />
        <col style={{ width: '11%' }} />
        <col style={{ width: '11%' }} />
        <col style={{ width: '38%' }} />
        <col style={{ width: '10%' }} />
      </colgroup>
      <tbody>
        <tr>
          <td className="border border-black px-1.5 py-0.5 text-center">Изм.</td>
          <td className="border border-black px-1.5 py-0.5 text-center">Лист</td>
          <td className="border border-black px-1.5 py-0.5 text-center">№ докум.</td>
          <td className="border border-black px-1.5 py-0.5 text-center">Подпись</td>
          <td className="border border-black px-1.5 py-0.5 text-center">Дата</td>
          <td className="border border-black px-2 py-0.5 text-center font-semibold" rowSpan={2}>
            {docCode}
          </td>
          <td className="border border-black px-2 py-0.5 text-center">Лист</td>
        </tr>
        <tr>
          <td className="border border-black px-1.5 py-0.5 h-4"></td>
          <td className="border border-black px-1.5 py-0.5"></td>
          <td className="border border-black px-1.5 py-0.5"></td>
          <td className="border border-black px-1.5 py-0.5"></td>
          <td className="border border-black px-1.5 py-0.5"></td>
          <td className="border border-black px-2 py-0.5 text-center font-bold">{pageNum}</td>
        </tr>
      </tbody>
    </table>
  </div>
);

const GostSheet: React.FC<{
  children: React.ReactNode;
  pageNum?: number;
  docCode?: string;
  bigStamp?: {
    studentName: string;
    reviewerName: string;
    groupName: string;
    cityName: string;
    totalPages: number;
  };
  pageFormat?: 'a4-portrait' | 'a3-landscape';
  testId?: string;
}> = ({ children, pageNum, docCode, bigStamp, pageFormat = 'a4-portrait', testId }) => {
  const isA3 = pageFormat === 'a3-landscape';
  return (
    <section
      className="bg-white p-3 pl-8 sm:p-4 sm:pl-12 rounded-xl shadow-2xl border border-gray-300"
      data-page-format={pageFormat}
      data-testid={testId}
    >
      <div
        className={isA3 ? 'space-y-2' : 'border-2 border-black p-5 sm:p-7 space-y-2.5'}
        data-testid="gost-sheet-frame"
        data-no-frame={isA3 ? '1' : undefined}
      >
        {children}
        {!isA3 && pageNum !== undefined && docCode && bigStamp ? (
          <BigEskdStamp
            docCode={docCode}
            studentName={bigStamp.studentName}
            reviewerName={bigStamp.reviewerName}
            groupName={bigStamp.groupName}
            cityName={bigStamp.cityName}
            pageNum={pageNum}
            totalPages={bigStamp.totalPages}
          />
        ) : (
          !isA3 && pageNum !== undefined && docCode && <EskdFooterStamp pageNum={pageNum} docCode={docCode} />
        )}
      </div>
    </section>
  );
};

const FormulaBlock: React.FC<{
  num?: string;
  legend?: React.ReactNode;
  children: React.ReactNode;
}> = ({ num, legend, children }) => (
  <div className="space-y-1">
    <div className="grid grid-cols-[1.5rem_1fr_3.5rem] items-center gap-1.5 py-0.5 px-1 font-serif text-[12px] text-black">
      <span />
      <div className="overflow-x-auto text-center leading-relaxed">{children}</div>
      <span className="text-right font-serif text-xs shrink-0">{num ? `(${num})` : ''}</span>
    </div>
    {legend && <div className="text-[11.5px] text-justify leading-snug">{legend}</div>}
  </div>
);

/** Блок расшифровки переменных «где:» с маркированным списком как в методическом образце */
const LegendList: React.FC<{ title?: string; items: React.ReactNode[] }> = ({
  title = 'где:',
  items,
}) => (
  <div className="text-[11.5px] leading-snug space-y-0.5 text-justify">
    {title && <p>{title}</p>}
    <ul className="list-disc pl-6 space-y-0.5">
      {items.map((item, idx) => (
        <li key={idx}>{item}</li>
      ))}
    </ul>
  </div>
);

function fmtNum(val: number, decimals = 2): string {
  return val.toFixed(decimals).replace('.', ',');
}

function fmtTrim(val: number, maxDec = 4): string {
  return Number(val.toFixed(maxDec)).toString().replace('.', ',');
}

function fmtSpacedInt(val: number, decimals = 0): string {
  const fixed = val.toFixed(decimals);
  const [intPart, decPart] = fixed.split('.');
  const spaced = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
  return decPart !== undefined ? `${spaced},${decPart}` : spaced;
}

function renderPollutantSub(id: PollutantEmissionResult['id'] | string): React.ReactNode {
  switch (id) {
    case 'ash':
      return 'тв';
    case 'so2':
      return (
        <>
          SO<sub>2</sub>
        </>
      );
    case 'co':
      return 'CO';
    case 'no2':
      return (
        <>
          NO<sub>2</sub>
        </>
      );
    case 'v2o5':
      return (
        <>
          V<sub>2</sub>O<sub>5</sub>
        </>
      );
    case 'group7':
      return 'Σ';
    default:
      return id;
  }
}

function pollutantGenitiveLabel(p: { id: string; name: string; formula: string }): React.ReactNode {
  switch (p.id) {
    case 'ash':
      return 'твёрдых частиц (летучей золы)';
    case 'so2':
      return (
        <>
          диоксида серы (SO<sub>2</sub>)
        </>
      );
    case 'co':
      return 'оксида углерода (CO)';
    case 'no2':
      return (
        <>
          диоксида азота (NO<sub>2</sub>)
        </>
      );
    case 'v2o5':
      return (
        <>
          пятиокиси ванадия (V<sub>2</sub>O<sub>5</sub>)
        </>
      );
    case 'group7':
      return (
        <>
          доминирующей группы суммации (NO<sub>2</sub> + SO<sub>2</sub>, приведённой к NO<sub>2</sub>)
        </>
      );
    default:
      return `${p.name} (${p.formula})`;
  }
}

export const ReportPreview: React.FC<ReportPreviewProps> = ({
  calc,
  onPrint,
  onExportPdf,
  onExportWord,
  onExportExcel,
  isWordLicensed = false,
}) => {
  const { cipher, city, windRose, fuel, furnace, collector, inputs, section3, section4, section5, section6, section7 } =
    calc;

  const docCode = `БНТУ.ФЭС.${cipher.groupName || '11004224'}.ИЭ.ПЗ`;
  const fuelUnitAnnual = fuel.isGas ? 'тыс. м³/год' : 'т/год';
  const fuelUnitHour = fuel.isGas ? 'м³/ч' : 'кг/ч';
  const fuelUnitSec = fuel.isGas ? 'дм³/с' : 'г/с';
  const fuelUnitMassSec = 'г/с';
  const fuelUnitHeat = fuel.isGas ? 'МДж/м³' : 'МДж/кг';
  const fuelUnitLg0 = fuel.isGas ? 'м³/м³' : 'м³/кг';

  const ashRow = section3.pollutants.find((p) => p.id === 'ash');
  const so2Row = section3.pollutants.find((p) => p.id === 'so2');
  const coRow = section3.pollutants.find((p) => p.id === 'co');
  const no2Row = section3.pollutants.find((p) => p.id === 'no2');
  const v2o5Row = section3.pollutants.find((p) => p.id === 'v2o5');

  const windOnlySvg = generateWindRoseOnlySvg(calc, 'light');
  const boilerSvg = generateBoilerProcessSvg(calc, 'light');
  const kNo2Svg = generateKNo2ChartSvg(calc, 'light');
  const windRoseSzzSvg = generateWindRoseSzzSvg(calc, 'light');
  const axialSvg = generateDispersionProfileSvg(calc, 'light');
  const transPlanSvg = generateTransversePlanSvg(calc, 'light');
  const econSvg = generateEconomicsChartSvg(calc, 'light');
  const a3SheetSvg = generateA3CourseworkSheetSvg(calc, 'light');
  const a3SheetDataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(a3SheetSvg)}`;

  const bestSzzRhomb = [...section5.szzRose].sort((a, b) => b.l_adopted - a.l_adopted)[0];

  // Промежуточные расчётные величины для пошаговой детализации
  const B_sec_kgS = section3.B_sec * 1e-3;
  const gasDensityFactor = fuel.isGas ? fuel.density ?? 0.73 : 1.0;
  const B_sec_mass = section3.B_sec * gasDensityFactor;
  const T_flue_K = inputs.flueGasTemp + 273;
  const L_d_prod = section4.L_d * section4.deltaT;
  const L_d_cbrt = Math.cbrt(L_d_prod);
  const H2 = inputs.stackHeight * inputs.stackHeight;
  const kpNumerator = H2 * L_d_cbrt;
  const kpDenomGas = city.A * section4.m_coef * section4.n_coef * city.eta_p;

  const ashNoCleanupGs = ashRow ? ashRow.M_gs_noCleanup : 0;
  const so2PreFactor = so2Row ? 0.02 * B_sec_mass * fuel.Sp : 0;
  const coPreFactor = 0.001 * section3.B_sec * section3.C_CO_kgPerT;
  const ratioN = H2 > 0 && section4.deltaT > 0 ? 1000 * inputs.gasVelocity * inputs.gasVelocity * section4.D_stack : 0;
  const ratioD = H2 * section4.deltaT;
  const dH_factor = section4.D_stack / (inputs.stackHeight + section4.D_stack);

  // Для раздела 4.2 объединяем вещества и Группу №7
  const analysisItems: Array<{
    id: string;
    name: string;
    formula: string;
    M_gs: number;
    C_gm3: number;
    C_mgm3: number;
    pdkMr: number;
    L_pi: number;
    R_i: number;
    Pi_i: number;
    cBackground: number;
    F: number;
    ndv_gs: number;
    ndv_tpy: number;
    C_ndv_gm3: number;
    isNdvCompliant: boolean;
  }> = [
    ...section3.pollutants.map((p) => ({
      id: p.id,
      name: p.name,
      formula: p.formula,
      M_gs: p.M_gs,
      C_gm3: p.C_gm3,
      C_mgm3: p.C_mgm3,
      pdkMr: p.pdkMr,
      L_pi: p.L_pi,
      R_i: p.R_i,
      Pi_i: p.Pi_i,
      cBackground: p.cBackground,
      F: p.F,
      ndv_gs: p.ndv_gs,
      ndv_tpy: p.ndv_tpy,
      C_ndv_gm3: p.C_ndv_gm3,
      isNdvCompliant: p.isNdvCompliant,
    })),
    {
      id: 'group7',
      name: section4.group7.name,
      formula: 'NO₂ + SO₂ (Гр. №7)',
      M_gs: section4.group7.M_p_gs,
      C_gm3: section4.group7.C_p_gm3,
      C_mgm3: section4.group7.C_p_mgm3,
      pdkMr: section4.group7.pdkMr,
      L_pi: section4.group7.L_p,
      R_i: section4.group7.R_p,
      Pi_i: section4.group7.Pi_p,
      cBackground: section4.group7.cBackground,
      F: 1.0,
      ndv_gs: section4.group7.ndv_gs,
      ndv_tpy: section4.group7.ndv_tpy,
      C_ndv_gm3: section4.group7.C_ndv_gm3,
      isNdvCompliant: section4.group7.isNdvCompliant,
    },
  ];

  // Группы коэффициента F для X_m и S_1
  const distinctFGroups: Array<{ F: number; label: string; X_m: number; xRatio: number; S1: number }> = [];
  for (const item of section5.pointConcentrations) {
    if (!distinctFGroups.some((g) => Math.abs(g.F - item.F) < 1e-6)) {
      const label =
        item.F <= 1.01
          ? `для газообразных веществ и группы суммации №7 (F = ${fmtNum(item.F, 1)})`
          : `для твёрдых частиц (F = ${fmtNum(item.F, 1)})`;
      distinctFGroups.push({
        F: item.F,
        label,
        X_m: item.X_m,
        xRatio: item.xRatio,
        S1: item.S1,
      });
    }
  }

  // Вычисления слагаемых полинома S_2 в контрольной точке
  const ty1 = section5.t_y;
  const s2_t1 = 5 * ty1;
  const s2_t2 = 12.8 * ty1 ** 2;
  const s2_t3 = 17 * ty1 ** 3;
  const s2_t4 = 45.1 * ty1 ** 4;
  const s2_sum = 1 + s2_t1 + s2_t2 + s2_t3 + s2_t4;
  const s2_sumSq = s2_sum * s2_sum;

  // Упорядочим для раздела 5.3: сначала доминирующая группа / вещество, затем остальные
  const orderedPointItems: PointDispersionItem[] = [
    ...section5.pointConcentrations.filter((r) => r.isDominant),
    ...section5.pointConcentrations.filter((r) => !r.isDominant),
  ];

  const allNdvCompliant = section3.pollutants.every((p) => p.isNdvCompliant) && section4.group7.isNdvCompliant;
  const allPointCompliant = section5.pointConcentrations.every((p) => p.isPointCompliant);

  return (
    <div className="space-y-6">
      {/* Панель управления отчётом */}
      <div className="no-print bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <span>Пояснительная записка (ГОСТ 2.105-95 / ЕСКД)</span>
            {calc.summary.totalCompliance ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-emerald-950/80 border border-emerald-700/60 text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5" />
                ПДК и НДВ соблюдены
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-amber-950/80 border border-amber-700/60 text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5" />
                Есть замечания ({calc.normativeWarnings.length})
              </span>
            )}
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            г. {city.name} · {fuel.name} · {collector.shortName} · Эх = {fmtNum(section7.E_h, 1)} у.е./год
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onPrint}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Печать</span>
          </button>

          <button
            type="button"
            onClick={onExportPdf}
            className="px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF (ГОСТ + А3)</span>
          </button>

          {onExportWord && (
            <button
              type="button"
              onClick={onExportWord}
              className="px-3.5 py-2 rounded-xl bg-sky-700 hover:bg-sky-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              {!isWordLicensed && <Lock className="w-3.5 h-3.5 text-amber-300" />}
              <FileText className="w-3.5 h-3.5" />
              <span>Word (.docx)</span>
            </button>
          )}

          {onExportExcel && (
            <button
              type="button"
              onClick={onExportExcel}
              className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              {!isWordLicensed && <Lock className="w-3.5 h-3.5 text-amber-300" />}
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel (.xlsx)</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => exportSvgToDwg(a3SheetSvg, `Лист_А3_${city.id}_${cipher.wallCode}.dwg`, 420)}
            className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Лист А3 (.dwg)</span>
          </button>
        </div>
      </div>

      {/* Листы пояснительной записки */}
      <div
        id="academic-report-document"
        className="space-y-8 max-w-4xl mx-auto text-black font-serif leading-relaxed"
      >
        {/* ЛИСТ 1: ТИТУЛЬНЫЙ ЛИСТ */}
        <GostSheet testId="gost-sheet-title">
          <div className="min-h-[820px] flex flex-col justify-between text-center py-4">
            <div className="space-y-1.5 text-xs uppercase tracking-wide">
              <p className="font-bold">Министерство образования Республики Беларусь</p>
              <p className="font-bold">Белорусский национальный технический университет</p>
              <p>Факультет энергетического строительства</p>
              <p>Кафедра «Теплогазоснабжение и вентиляция»</p>
            </div>

            <div className="space-y-4 my-10">
              <p className="text-lg font-bold uppercase tracking-wider">КУРСОВАЯ РАБОТА</p>
              <p className="text-sm font-bold">по дисциплине «Инженерная экология»</p>
              <p className="text-base font-bold max-w-xl mx-auto">
                Эколого-экономическое обоснование проектируемого промышленного объекта в г. {city.name}
              </p>
              <div className="inline-block border border-black px-5 py-2.5 text-xs text-left space-y-1 mt-3">
                <p>
                  <strong>Шифр задания:</strong> {cipher.rawCipher}
                </p>
                <p>
                  <strong>Район строительства:</strong> г. {city.name} ({city.region})
                </p>
                <p>
                  <strong>Вид топлива:</strong> {fuel.name}
                </p>
                <p>
                  <strong>Топочное устройство:</strong> {furnace.name}
                </p>
                <p>
                  <strong>Газоочистное оборудование:</strong> {collector.name}
                </p>
              </div>
            </div>

            <div className="space-y-8 text-xs text-left max-w-2xl mx-auto w-full pt-6">
              <div className="grid grid-cols-2 gap-8 items-end">
                <div>
                  <p className="font-semibold">Выполнил:</p>
                  <p>студент группы {cipher.groupName || '11004224'}</p>
                </div>
                <div className="text-center">
                  <p className="pb-4 font-medium">{cipher.studentName || 'Синькевич Владислав Андреевич'}</p>
                  <p className="border-t border-black pt-0.5 text-[10px]">(подпись)</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-8 items-end">
                <div>
                  <p className="font-semibold">Проверил:</p>
                  <p>старший преподаватель</p>
                </div>
                <div className="text-center">
                  <p className="pb-4 font-medium">{cipher.reviewerName || 'Золотарева Ирина Михайловна'}</p>
                  <p className="border-t border-black pt-0.5 text-[10px]">(подпись)</p>
                </div>
              </div>
            </div>

            <div className="text-xs font-semibold pt-8">Минск {cipher.academicYear || '2026'}</div>
          </div>
        </GostSheet>

        {/* ЛИСТ 2: ОГЛАВЛЕНИЕ (СО ШТАМПОМ ФОРМЫ 1) */}
        <GostSheet
          pageNum={2}
          docCode={docCode}
          bigStamp={{
            studentName: cipher.studentName || 'Синькевич В.А.',
            reviewerName: cipher.reviewerName || 'Золотарева И.М.',
            groupName: cipher.groupName || '11004224',
            cityName: city.name,
            totalPages: TOTAL_PAGES,
          }}
          testId="gost-sheet-toc"
        >
          <h2 className="text-center font-bold text-sm uppercase tracking-wide">ОГЛАВЛЕНИЕ</h2>
          <div className="text-[11px] space-y-1 pb-2">
            {[
              ['ВВЕДЕНИЕ', '3', false],
              ['1 ИСХОДНЫЕ ДАННЫЕ ОБЪЕКТА ПРОЕКТИРОВАНИЯ', '3', false],
              ['2 ОПИСАНИЕ ТЕХНОЛОГИЧЕСКОГО ПРОЦЕССА ОБЪЕКТА ПРОЕКТИРОВАНИЯ', '4', false],
              ['3 РАСЧЕТ КОЛИЧЕСТВА ВЫБРОСОВ ЗАГРЯЗНЯЮЩИХ ВЕЩЕСТВ В АТМОСФЕРУ ПРИ СЖИГАНИИ ТОПЛИВА', '5', false],
              ['3.1 Расчет выбросов твердых частиц (летучей золы)', '5', true],
              ['3.2 Расчет выбросов диоксида серы (SO₂)', '5', true],
              ['3.3 Расчет выбросов оксида углерода (CO)', '6', true],
              ['3.4 Расчет выбросов диоксида азота (NO₂)', '6', true],
              ...(v2o5Row ? [['3.5 Расчет выбросов пятиокиси ванадия (V₂O₅)', '6', true] as [string, string, boolean]] : []),
              ['4 АНАЛИЗ ВЫБРОСОВ ЗАГРЯЗНЯЮЩИХ ВЕЩЕСТВ В АТМОСФЕРУ', '7', false],
              [
                '4.1 Выявление веществ, обладающих эффектом суммации вредного воздействия, определение для них приведенных концентраций и валового выброса',
                '7',
                true,
              ],
              ['4.2 Определение доминирующего загрязняющего вещества', '8', true],
              ['4.3 Расчет нормативно допустимых выбросов (НДВ)', '9', true],
              ['5 АНАЛИЗ ВЛИЯНИЯ ПРОЕКТИРУЕМОГО ОБЪЕКТА НА СОСТОЯНИЕ ОКРУЖАЮЩЕЙ СРЕДЫ', '11', false],
              ['5.1 Определение коэффициента опасности предприятия (КОП)', '11', true],
              ['5.2 Выбор и расчет санитарно-защитной зоны (СЗЗ)', '12', true],
              ['5.3 Расчет концентрации доминирующего вредного вещества в заданной точке местности', '13', true],
              ['6 РАСЧЕТ ЭКОНОМИЧЕСКОГО УЩЕРБА ОТ ЗАГРЯЗНЕНИЯ АТМОСФЕРНОГО ВОЗДУХА ВЫБРОСАМИ ПРОЕКТИРУЕМОГО ОБЪЕКТА', '16', false],
              ['6.1 Определение возможного ущерба народному хозяйству. Расчет возможного количества налогов и штрафов', '16', true],
              ['6.2 Определение фактического ущерба народному хозяйству с учетом природоохранных мероприятий', '16', true],
              ['7 РАСЧЕТ ЭКОНОМИЧЕСКОГО ЭФФЕКТА ОТ ПРИРОДООХРАННЫХ МЕРОПРИЯТИЙ', '17', false],
              ['ЗАКЛЮЧЕНИЕ', '18', false],
              ['СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ', '18', false],
              ['ПРИЛОЖЕНИЕ А. Графическая часть курсовой работы (Лист А3)', '19', false],
            ].map(([title, pg, isSub]) => (
              <div
                key={String(title)}
                className={`flex items-baseline justify-between gap-2 ${isSub ? 'pl-5 text-[10.5px]' : 'font-semibold'}`}
              >
                <span>{title}</span>
                <span className="flex-1 border-b border-dotted border-gray-500 mx-1 min-w-[20px]" />
                <span className="font-semibold shrink-0">{pg}</span>
              </div>
            ))}
          </div>
        </GostSheet>

        {/* ЛИСТ 3: ВВЕДЕНИЕ И РАЗДЕЛ 1 */}
        <GostSheet pageNum={3} docCode={docCode} testId="gost-sheet-sec1">
          <h2 className="text-center font-bold text-sm uppercase">ВВЕДЕНИЕ</h2>
          <p className="text-xs text-justify indent-7">
            Охрана атмосферного воздуха от загрязнения промышленными выбросами теплоэнергетических объектов
            является одной из ключевых задач инженерной экологии [1, с. 475]. Работающие на органическом топливе
            котельные установки выбрасывают в атмосферу твёрдые частицы (летучую золу и сажу), диоксид серы (SO₂),
            оксид углерода (CO), диоксид азота (NO₂){v2o5Row ? ' и пятиокись ванадия (V₂O₅)' : ''}. Целью
            курсовой работы является выполнение комплексного эколого-экономического обоснования проектируемой
            котельной установки в г. {city.name} с расчётом массовых и валовых выбросов, нормативов допустимых
            выбросов (НДВ), санитарно-защитной зоны (СЗЗ), полей приземных концентраций по ОНД-86,
            предотвращённого ущерба и хозрасчётного экономического эффекта от газоочистных мероприятий.
          </p>
          <p className="text-xs text-justify indent-7">
            Расчёты выполнены в соответствии с методикой учебного пособия Б. М. Хрусталёва «Теплоснабжение и
            вентиляция. Курсовое и дипломное проектирование» (Глава VI) [1], методикой ОНД-86 [2], СНиП II-33-75 /
            СНиП 23-01-99* [3] и гигиеническими нормативами ПДК загрязняющих веществ в воздухе населённых мест [4].
          </p>

          <h2 className="font-bold text-sm uppercase pt-1">1 ИСХОДНЫЕ ДАННЫЕ ОБЪЕКТА ПРОЕКТИРОВАНИЯ</h2>
          <p className="text-xs text-justify indent-7">
            Проектируемый объект — котельная установка, размещённая в г. {city.name} ({city.region}).
            Климатические характеристики района строительства приняты по СНиП II-33-75 и ОНД-86 [2; 3]:
            коэффициент температурной стратификации атмосферы A = {fmtTrim(city.A, 0)}, расчётная температура
            наружного воздуха самого жаркого месяца t<sub>в</sub> = {fmtNum(city.t_v, 1)} °C, среднегодовая
            скорость ветра u<sub>ср</sub> = {fmtNum(city.u_avg, 2)} м/с, коэффициент рельефа местности η<sub>р</sub> ={' '}
            {fmtNum(city.eta_p, 2)}. Топливо — «{fuel.name}» [1, табл. 6.12, с. 475], топка — {furnace.name.toLowerCase()},
            принятый газоочистной аппарат — {collector.name.toLowerCase()}.
          </p>

          <p className="text-xs font-semibold">Таблица 1.1 — Исходные данные по объекту, топливу и оборудованию</p>
          <table className="w-full table-fixed border-collapse border border-black text-[10px]">
            <colgroup>
              <col style={{ width: '50%' }} />
              <col style={{ width: '16%' }} />
              <col style={{ width: '19%' }} />
              <col style={{ width: '15%' }} />
            </colgroup>
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-black px-2 py-1 text-left">Показатель</th>
                <th className="border border-black px-2 py-1 text-center">Обозначение</th>
                <th className="border border-black px-2 py-1 text-center">Значение</th>
                <th className="border border-black px-2 py-1 text-center">Ед. изм.</th>
              </tr>
            </thead>
            <tbody>
              {[
                ['Годовой расход топлива', 'Bт', fmtTrim(inputs.fuelAnnual, 2), fuelUnitAnnual],
                ['Годовая продолжительность работы котельной', 'τ', fmtTrim(inputs.operatingHours, 0), 'ч/год'],
                ['Высота дымовой трубы', 'H', fmtTrim(inputs.stackHeight, 1), 'м'],
                ['Скорость выхода дымовых газов из устья трубы', 'w₀', fmtTrim(inputs.gasVelocity, 2), 'м/с'],
                ['Температура дымовых газов на выходе', 'tд', fmtTrim(inputs.flueGasTemp, 1), '°C'],
                [
                  'Координаты контрольной точки / Доля фона',
                  'X; Y / kф',
                  `${fmtTrim(inputs.controlPointX, 0)}; ${fmtTrim(inputs.controlPointY, 0)} / ${fmtNum(inputs.backgroundFraction, 2)}`,
                  'м / —',
                ],
                ['Влажность / Зольность / Сернистость топлива', 'Wᵖ / Aᵖ / Sᵖ', `${fmtNum(fuel.Wp, 1)} / ${fmtNum(fuel.Ap, 1)} / ${fmtNum(fuel.Sp, 2)}`, '%'],
                ['Низшая теплота сгорания топлива', 'Qнᵖ', fmtNum(fuel.Qnp, 2), fuelUnitHeat],
                ['Теоретический объём дымовых газов', 'Lг⁰', fmtNum(fuel.Lg0, 2), fuelUnitLg0],
                ['Коэффициент избытка воздуха в топке', 'α', fmtNum(furnace.alpha, 2), '—'],
                ['Доля уносимой золы / потери q₃ / q₄', 'f / q₃ / q₄', `${fmtTrim(furnace.f, 4)} / ${fmtNum(furnace.q3, 2)} / ${fmtNum(furnace.q4, 1)}`, '— / % / %'],
                ['КПД золоуловителя по золе / по SO₂', 'ηз / η"SO₂', `${fmtNum(collector.etaAsh * 100, 1)} / ${fmtNum(collector.etaSO2_collector * 100, 1)}`, '%'],
                ['Гидравлическое сопротивление / Капзатраты', 'ΔP / Зкап', `${fmtTrim(collector.deltaP, 0)} / ${fmtTrim(collector.capitalCost, 0)}`, 'Па / у.е.'],
              ].map(([name, sym, val, unit]) => (
                <tr key={name}>
                  <td className="border border-black px-2 py-0.5">{name}</td>
                  <td className="border border-black px-2 py-0.5 text-center whitespace-nowrap">{sym}</td>
                  <td className="border border-black px-2 py-0.5 text-center font-semibold whitespace-nowrap">{val}</td>
                  <td className="border border-black px-2 py-0.5 text-center whitespace-nowrap">{unit}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <p className="text-xs font-semibold">
            Таблица 1.2 — Повторяемость направлений ветра в июле для г. {city.name} (СНиП II-33-75, P₀ = 12,5%) [3]
          </p>
          <table className="w-full table-fixed border-collapse border border-black text-[10px] text-center">
            <colgroup>
              <col style={{ width: '20%' }} />
              {WIND_DIRECTION_ORDER.map((d) => (
                <col key={d} style={{ width: '8.75%' }} />
              ))}
              <col style={{ width: '10%' }} />
            </colgroup>
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-black px-1 py-1">Румб (откуда дует)</th>
                {WIND_DIRECTION_ORDER.map((d) => (
                  <th key={d} className="border border-black px-1 py-1">{WIND_DIRECTION_LABELS[d]}</th>
                ))}
                <th className="border border-black px-1 py-1">Сумма</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-black px-1 py-1 font-semibold">Повторяемость P, %</td>
                {WIND_DIRECTION_ORDER.map((d) => (
                  <td key={d} className="border border-black px-1 py-1 whitespace-nowrap">{fmtNum(windRose[d], 1)}</td>
                ))}
                <td className="border border-black px-1 py-1 font-bold whitespace-nowrap">{fmtNum(calc.windRoseSum, 1)}</td>
              </tr>
            </tbody>
          </table>

          <ReportFigure svg={windOnlySvg} caption={`Рисунок 1.1 — Роза ветров по 8 румбам для г. ${city.name}`} />
        </GostSheet>

        {/* ЛИСТ 4: РАЗДЕЛ 2 — ТЕХНОЛОГИЧЕСКИЙ ПРОЦЕСС */}
        <GostSheet pageNum={4} docCode={docCode} testId="gost-sheet-sec2">
          <h2 className="font-bold text-sm uppercase">2 ОПИСАНИЕ ТЕХНОЛОГИЧЕСКОГО ПРОЦЕССА ОБЪЕКТА ПРОЕКТИРОВАНИЯ</h2>
          <p className="text-xs text-justify indent-7">
            Проектируемая котельная установка предназначена для теплоснабжения промышленных и жилищно-коммунальных
            потребителей с годовой продолжительностью работы τ = {fmtTrim(inputs.operatingHours, 0)} ч/год. В качестве
            топлива принято «{fuel.name}» с низшей теплотой сгорания Q<sub>н</sub><sup>р</sup> = {fmtNum(fuel.Qnp, 2)}{' '}
            {fuelUnitHeat} и теоретическим выходом дымовых газов L<sub>г</sub><sup>0</sup> = {fmtNum(fuel.Lg0, 2)}{' '}
            {fuelUnitLg0} [1, табл. 6.12]. Годовой расход топлива составляет B<sub>т</sub> = {fmtTrim(inputs.fuelAnnual, 2)}{' '}
            {fuelUnitAnnual}, расчётная тепловая мощность котельной — Q<sub>p</sub> = {fmtNum(section3.Q_p_MW, 3)} МВт.
          </p>
          <p className="text-xs text-justify indent-7">
            Сжигание топлива организовано в топочном устройстве ({furnace.name.toLowerCase()}) при коэффициенте избытка
            воздуха α = {fmtNum(furnace.alpha, 2)}. При горении органической и минеральной массы топлива образуются
            дымовые газы объёмным расходом L<sub>д</sub> = {fmtNum(section4.L_d, 3)} м³/с (при температуре t<sub>д</sub> ={' '}
            {fmtTrim(inputs.flueGasTemp, 1)} °C). Вследствие химического и механического недожога (q₃ ={' '}
            {fmtNum(furnace.q3, 2)}%, q₄ = {fmtNum(furnace.q4, 1)}%) в газовый тракт поступают:
            {fuel.isGas
              ? ' оксид углерода (CO) и диоксид азота (NO₂); твёрдые частицы золы при сжигании природного газа не образуются.'
              : ` летучая зола (доля уноса f = ${fmtTrim(furnace.f, 4)}), диоксид серы SO₂ (Sᵖ = ${fmtNum(fuel.Sp, 2)}%), оксид углерода CO, оксиды азота в пересчёте на NO₂${v2o5Row ? ' и пятиокись ванадия V₂O₅' : ''}.`}
          </p>
          <p className="text-xs text-justify indent-7">
            Для снижения антропогенной нагрузки на атмосферу перед дымососом установлен газоочистной аппарат:{' '}
            {collector.name.toLowerCase()} (степень улавливания твёрдых частиц η<sub>з</sub> ={' '}
            {fmtNum(collector.etaAsh * 100, 1)}%, попутное улавливание SO₂ η&quot;<sub>SO₂</sub> ={' '}
            {fmtNum(collector.etaSO2_collector * 100, 1)}%, гидравлическое сопротивление ΔP ={' '}
            {fmtTrim(collector.deltaP, 0)} Па). Очищенные дымовые газы выбрасываются через дымовую трубу высотой
            H = {fmtTrim(inputs.stackHeight, 1)} м, диаметром устья D = {fmtNum(section4.D_stack, 3)} м со скоростью
            w₀ = {fmtTrim(inputs.gasVelocity, 2)} м/с.
          </p>

          <ReportFigure svg={boilerSvg} caption="Рисунок 2.1 — Принципиальная технологическая схема котельной и газоочистки" />
        </GostSheet>

        {/* ЛИСТ 5: РАЗДЕЛ 3 (ЧАСТЬ 1: B_с, B_ч, 3.1 ЗОЛА, 3.2 SO2) */}
        <GostSheet pageNum={5} docCode={docCode} testId="gost-sheet-sec3-part1">
          <h2 className="font-bold text-sm uppercase">
            3 РАСЧЕТ КОЛИЧЕСТВА ВЫБРОСОВ ЗАГРЯЗНЯЮЩИХ ВЕЩЕСТВ В АТМОСФЕРУ ПРИ СЖИГАНИИ ТОПЛИВА
          </h2>
          <p className="text-xs text-justify indent-7">
            При сжигании топлива («{fuel.name}») в топках котельных установок в атмосферный воздух выделяются
            загрязняющие вещества, основными из которых являются твёрдые частицы (летучая зола), диоксид серы (SO₂),
            оксид углерода (CO) и диоксид азота (NO₂){v2o5Row ? ', а также пятиокись ванадия (V₂O₅)' : ''}. Масса
            образующихся вредных веществ зависит от элементарного и технического состава топлива, конструкции
            топочного устройства и организации процесса горения. Расчёт выделения загрязняющих веществ выполняется по
            удельным показателям и балансовым зависимостям согласно методике Б. М. Хрусталёва [1, с. 474–481].
          </p>
          <p className="text-xs text-justify indent-7">
            Предварительно определяем секундный B<sub>с</sub> ({fuelUnitSec}) и часовой B<sub>ч</sub> ({fuelUnitHour})
            расходы натурального топлива по зависимостям [1, с. 474]:
          </p>
          <FormulaBlock num="3.1">
            B<sub>с</sub> = <Frac num={<>B<sub>т</sub> · 10⁶</>} den={<>τ · 3600</>} />, &nbsp;{fuelUnitSec}
          </FormulaBlock>
          <FormulaBlock num="3.2">
            B<sub>ч</sub> = <Frac num={<>B<sub>т</sub> · 10³</>} den="τ" />, &nbsp;{fuelUnitHour}
          </FormulaBlock>
          <LegendList
            items={[
              <>B<sub>т</sub> = {fmtTrim(inputs.fuelAnnual, 2)} {fuelUnitAnnual} — годовой расход топлива котельной (по заданию);</>,
              <>τ = {fmtTrim(inputs.operatingHours, 0)} ч/год — годовой фонд рабочего времени котельной (по заданию);</>,
              fuel.isGas
                ? <>10⁶ — коэффициент перевода тыс. м³ в дм³ (1 тыс. м³ = 10⁶ дм³), 10³ — тыс. м³ в м³;</>
                : <>10⁶ — коэффициент перевода тонн в граммы (1 т = 10⁶ г), 10³ — тонн в килограммы (1 т = 10³ кг);</>,
              <>3600 — количество секунд в одном часе (1 ч = 3600 с).</>,
            ]}
          />
          <p className="text-xs">Выполняем подстановку исходных данных и расчёт:</p>
          <FormulaBlock>
            B<sub>с</sub> = <Frac num={<>{fmtTrim(inputs.fuelAnnual, 2)} · 10⁶</>} den={<>{fmtTrim(inputs.operatingHours, 0)} · 3600</>} /> ={' '}
            <Frac num={fmtSpacedInt(inputs.fuelAnnual * 1e6)} den={fmtSpacedInt(inputs.operatingHours * 3600)} /> ={' '}
            <strong>{fmtNum(section3.B_sec, 2)} {fuelUnitSec}</strong> &nbsp;({fmtNum(B_sec_kgS, 5)} {fuel.isGas ? 'м³/с' : 'кг/с'})
          </FormulaBlock>
          <FormulaBlock>
            B<sub>ч</sub> = <Frac num={<>{fmtTrim(inputs.fuelAnnual, 2)} · 10³</>} den={fmtTrim(inputs.operatingHours, 0)} /> ={' '}
            <Frac num={fmtSpacedInt(inputs.fuelAnnual * 1e3)} den={fmtTrim(inputs.operatingHours, 0)} /> ={' '}
            <strong>{fmtNum(section3.B_hour, 2)} {fuelUnitHour}</strong>
          </FormulaBlock>

          {ashRow && (
            <>
              <h3 className="font-bold text-xs pt-0.5">3.1 Расчет выбросов твердых частиц (летучей золы)</h3>
              {fuel.isGas ? (
                <p className="text-xs text-justify indent-7">
                  При сжигании природного газа зольность на рабочую массу A<sup>р</sup> = 0%, поэтому выбросы твёрдых
                  частиц отсутствуют: M<sub>тв</sub> = 0 г/с, M&apos;<sub>тв</sub> = 0 т/год.
                </p>
              ) : (
                <>
                  <p className="text-xs text-justify indent-7">
                    Массовый секундный выброс твёрдых частиц (летучей золы) M<sub>тв</sub> (г/с), поступающих в
                    атмосферу после очистки в золоуловителе, рассчитывается по формуле [1, с. 476, ф-ла (6.12)]:
                  </p>
                  <FormulaBlock num="3.3">
                    M<sub>тв</sub> = B<sub>с</sub> · A<sup>р</sup> · f · (1 − η<sub>з</sub>), &nbsp;г/с
                  </FormulaBlock>
                  <LegendList
                    items={[
                      <>B<sub>с</sub> = {fmtNum(section3.B_sec, 2)} г/с — секундный расход натурального топлива;</>,
                      <>A<sup>р</sup> = {fmtNum(fuel.Ap, 1)}% — зольность топлива на рабочую массу (по табл. 6.12) [1, с. 475];</>,
                      <>f = {fmtTrim(furnace.f, 4)} — коэффициент уноса золы, принимаемый для топки «{furnace.name}» по табл. 6.13 [1, с. 478];</>,
                      <>η<sub>з</sub> = {fmtNum(collector.etaAsh, 2)} — степень очистки дымовых газов от твёрдых частиц в аппарате «{collector.name}» [1, с. 471].</>,
                    ]}
                  />
                  <p className="text-xs">Подставляем численные значения в формулу (3.3):</p>
                  <FormulaBlock>
                    M<sub>тв</sub> = {fmtNum(section3.B_sec, 2)} · {fmtNum(fuel.Ap, 1)} · {fmtTrim(furnace.f, 4)} · (1 − {fmtNum(collector.etaAsh, 2)}) ={' '}
                    {fmtNum(ashNoCleanupGs, 4)} · {fmtNum(1 - collector.etaAsh, 2)} ={' '}
                    <strong>{fmtNum(ashRow.M_gs, 4)} г/с</strong> &nbsp;(≈ {fmtNum(ashRow.M_gs, 2)} г/с)
                  </FormulaBlock>
                  <p className="text-xs">Для оценки выбросов до очистки (при отсутствии золоуловителя, η<sub>з</sub> = 0):</p>
                  <FormulaBlock>
                    M<sub>тв,0</sub> = {fmtNum(section3.B_sec, 2)} · {fmtNum(fuel.Ap, 1)} · {fmtTrim(furnace.f, 4)} · (1 − 0) ={' '}
                    <strong>{fmtNum(ashRow.M_gs_noCleanup, 2)} г/с</strong>
                  </FormulaBlock>
                  <p className="text-xs text-justify indent-7">
                    Валовой годовой выброс твёрдых частиц M&apos;<sub>тв</sub> (т/год) определяется по формуле [1, с. 476, ф-ла (6.13)]:
                  </p>
                  <FormulaBlock num="3.4">
                    M&apos;<sub>тв</sub> = M<sub>тв</sub> · τ · 3600 · 10⁻⁶, &nbsp;т/год
                  </FormulaBlock>
                  <FormulaBlock>
                    M&apos;<sub>тв</sub> = {fmtNum(ashRow.M_gs, 4)} · {fmtTrim(inputs.operatingHours, 0)} · 3600 · 10⁻⁶ ={' '}
                    <strong>{fmtNum(ashRow.M_tpy, 2)} т/год</strong>
                    ; &nbsp;без очистки: M&apos;<sub>тв,0</sub> = {fmtNum(ashRow.M_gs_noCleanup, 4)} · {fmtTrim(inputs.operatingHours, 0)} · 3600 · 10⁻⁶ ={' '}
                    <strong>{fmtNum(ashRow.M_tpy_noCleanup, 2)} т/год</strong>
                  </FormulaBlock>
                </>
              )}
            </>
          )}

          {so2Row && (
            <>
              <h3 className="font-bold text-xs pt-0.5">3.2 Расчет выбросов диоксида серы (SO₂)</h3>
              <p className="text-xs text-justify indent-7">
                Массовый секундный выброс диоксида серы M<sub>SO₂</sub> (г/с), поступающего в атмосферу с дымовыми газами
                котлоагрегата, определяется по формуле [1, с. 477, ф-ла (6.15)]:
              </p>
              <FormulaBlock num="3.5">
                M<sub>SO₂</sub> = 0,02 · B<sub>с</sub> · S<sup>р</sup> · (1 − η&apos;<sub>SO₂</sub>) · (1 − η&quot;<sub>SO₂</sub>), &nbsp;г/с
              </FormulaBlock>
              <LegendList
                items={[
                  <>0,02 — стехиометрический коэффициент перевода массы серы в массу диоксида серы (64 / (32 · 100) = 0,02);</>,
                  <>B<sub>с</sub> = {fmtNum(B_sec_mass, 2)} {fuelUnitMassSec} — секундный массовый расход топлива{fuel.isGas ? ` (с учётом плотности ρ = ${fmtNum(gasDensityFactor, 2)} кг/м³)` : ''};</>,
                  <>S<sup>р</sup> = {fmtNum(fuel.Sp, 2)}% — содержание серы в топливе на рабочую массу (по табл. 6.12) [1, с. 475];</>,
                  <>η&apos;<sub>SO₂</sub> = {fmtNum(furnace.etaSO2_furnace, 2)} — доля оксидов серы, связываемых щелочными компонентами золы в топке [1, с. 477];</>,
                  <>η&quot;<sub>SO₂</sub> = {fmtNum(collector.etaSO2_collector, 2)} — доля оксидов серы, улавливаемых в газоочистном аппарате [1, с. 477].</>,
                ]}
              />
              <p className="text-xs">Подставляем численные значения в формулу (3.5) и вычисляем валовой выброс:</p>
              <FormulaBlock>
                M<sub>SO₂</sub> = 0,02 · {fmtNum(B_sec_mass, 2)} · {fmtNum(fuel.Sp, 2)} · (1 − {fmtNum(furnace.etaSO2_furnace, 2)}) · (1 − {fmtNum(collector.etaSO2_collector, 2)}) ={' '}
                {fmtNum(so2PreFactor, 5)} · {fmtNum(1 - furnace.etaSO2_furnace, 2)} · {fmtNum(1 - collector.etaSO2_collector, 2)} ={' '}
                <strong>{fmtNum(so2Row.M_gs, 4)} г/с</strong>
              </FormulaBlock>
              <FormulaBlock>
                M&apos;<sub>SO₂</sub> = M<sub>SO₂</sub> · τ · 3600 · 10⁻⁶ = {fmtNum(so2Row.M_gs, 4)} · {fmtTrim(inputs.operatingHours, 0)} · 3600 · 10⁻⁶ ={' '}
                <strong>{fmtNum(so2Row.M_tpy, 2)} т/год</strong>
              </FormulaBlock>
            </>
          )}
        </GostSheet>

        {/* ЛИСТ 6: РАЗДЕЛ 3 (ЧАСТЬ 2: 3.3 CO, 3.4 NO2, 3.5 V2O5, РИС. 3.1, ТАБЛ. 3.1) */}
        <GostSheet pageNum={6} docCode={docCode} testId="gost-sheet-sec3-part2">
          {coRow && (
            <>
              <h3 className="font-bold text-xs">3.3 Расчет выбросов оксида углерода (CO)</h3>
              <p className="text-xs text-justify indent-7">
                Образование оксида углерода (угарного газа) в топочном устройстве обусловлено химической неполнотой
                сгорания топлива. Предварительно определяем удельный выход оксида углерода C<sub>CO</sub> (кг/т) по
                формуле [1, с. 478, ф-ла (6.16)]:
              </p>
              <FormulaBlock num="3.6">
                C<sub>CO</sub> = q₃ · R · Q<sub>н</sub><sup>р</sup>, &nbsp;кг/т
              </FormulaBlock>
              <LegendList
                items={[
                  <>q₃ = {fmtNum(furnace.q3, 2)}% — потери теплоты вследствие химической неполноты сгорания по табл. 6.13 [1, с. 478];</>,
                  <>R = {fmtNum(furnace.R, 2)} — безразмерный коэффициент доли потерь от химической неполноты сгорания от CO [1, с. 478];</>,
                  <>Q<sub>н</sub><sup>р</sup> = {fmtNum(fuel.Qnp, 2)} {fuelUnitHeat} — низшая теплота сгорания топлива (по табл. 6.12) [1, с. 475].</>,
                ]}
              />
              <FormulaBlock>
                C<sub>CO</sub> = {fmtNum(furnace.q3, 2)} · {fmtNum(furnace.R, 2)} · {fmtNum(fuel.Qnp, 2)} ={' '}
                <strong>{fmtNum(section3.C_CO_kgPerT, 3)} кг/т</strong>
              </FormulaBlock>
              <p className="text-xs text-justify indent-7">
                Массовый секундный выброс оксида углерода M<sub>CO</sub> (г/с) определяется с учётом механического
                недожога топлива по формуле [1, с. 478, ф-ла (6.17)]:
              </p>
              <FormulaBlock num="3.7">
                M<sub>CO</sub> = 0,001 · B<sub>с</sub> · C<sub>CO</sub> · (1 − <Frac num="q₄" den="100" />), &nbsp;г/с
              </FormulaBlock>
              <LegendList
                items={[
                  <>0,001 — коэффициент согласования размерностей (1 кг/т = 0,001 г/г);</>,
                  <>q₄ = {fmtNum(furnace.q4, 1)}% — потери теплоты вследствие механической неполноты сгорания [1, с. 478].</>,
                ]}
              />
              <FormulaBlock>
                M<sub>CO</sub> = 0,001 · {fmtNum(section3.B_sec, 2)} · {fmtNum(section3.C_CO_kgPerT, 3)} · (1 − <Frac num={fmtNum(furnace.q4, 1)} den="100" />) ={' '}
                {fmtNum(coPreFactor, 4)} · {fmtNum(1 - furnace.q4 / 100, 3)} ={' '}
                <strong>{fmtNum(coRow.M_gs, 4)} г/с</strong>
              </FormulaBlock>
              <FormulaBlock>
                M&apos;<sub>CO</sub> = M<sub>CO</sub> · τ · 3600 · 10⁻⁶ = {fmtNum(coRow.M_gs, 4)} · {fmtTrim(inputs.operatingHours, 0)} · 3600 · 10⁻⁶ ={' '}
                <strong>{fmtNum(coRow.M_tpy, 2)} т/год</strong>
              </FormulaBlock>
            </>
          )}

          {no2Row && (
            <>
              <h3 className="font-bold text-xs pt-0.5">3.4 Расчет выбросов диоксида азота (NO₂)</h3>
              <p className="text-xs text-justify indent-7">
                Для определения удельного показателя образования оксидов азота предварительно вычисляем фактическую
                тепловую мощность (теплопроизводительность) котлоагрегата Q<sub>p</sub> (кВт) по формуле [1, с. 480]:
              </p>
              <FormulaBlock num="3.8">
                Q<sub>p</sub> = <Frac num={<>Q<sub>н</sub><sup>р</sup> · 10³ · B<sub>т</sub> · 10³</>} den="3600 · τ" /> = Q<sub>н</sub><sup>р</sup> · B<sub>с</sub>, &nbsp;кВт
              </FormulaBlock>
              <FormulaBlock>
                Q<sub>p</sub> = {fmtNum(fuel.Qnp, 2)} · {fmtNum(section3.B_sec, 2)} ={' '}
                <strong>{fmtNum(section3.Q_p_kW, 2)} кВт</strong> &nbsp;({fmtNum(section3.Q_p_MW, 2)} МВт)
              </FormulaBlock>
              <p className="text-xs text-justify indent-7">
                По графику зависимости удельного выброса оксидов азота от тепловой мощности котла [1, с. 480, рис. 6.2]
                (кривая {fuel.kNo2Curve}, рисунок 3.1) при Q<sub>p</sub> = {fmtNum(section3.Q_p_MW, 2)} МВт принимаем
                удельный показатель K<sub>NO₂</sub> = <strong>{fmtNum(section3.K_NO2, 3)} кг/ГДж</strong>.
              </p>
              <FormulaBlock num="3.9">
                M<sub>NO₂</sub> = 0,001 · B<sub>с</sub> · Q<sub>н</sub><sup>р</sup> · K<sub>NO₂</sub> · (1 − β), &nbsp;г/с
              </FormulaBlock>
              <LegendList
                items={[
                  <>0,001 — коэффициент перевода размерностей (1 кг/ГДж = 10⁻³ г/МДж);</>,
                  <>β = {fmtNum(furnace.beta, 2)} — безразмерный коэффициент снижения выбросов NOₓ технологическими методами [1, с. 480].</>,
                ]}
              />
              <FormulaBlock>
                M<sub>NO₂</sub> = 0,001 · {fmtNum(section3.B_sec, 2)} · {fmtNum(fuel.Qnp, 2)} · {fmtNum(section3.K_NO2, 3)} · (1 − {fmtNum(furnace.beta, 2)}) ={' '}
                <strong>{fmtNum(no2Row.M_gs, 4)} г/с</strong>; &nbsp;
                M&apos;<sub>NO₂</sub> = {fmtNum(no2Row.M_gs, 4)} · {fmtTrim(inputs.operatingHours, 0)} · 3600 · 10⁻⁶ ={' '}
                <strong>{fmtNum(no2Row.M_tpy, 2)} т/год</strong>
              </FormulaBlock>
            </>
          )}

          {v2o5Row && (
            <>
              <h3 className="font-bold text-xs pt-0.5">3.5 Расчет выбросов пятиокиси ванадия (V₂O₅)</h3>
              <FormulaBlock num="3.10">
                q<sub>V₂O₅</sub> = 95,4 · S<sup>р</sup> − 31,6 = 95,4 · {fmtNum(fuel.Sp, 2)} − 31,6 = {fmtNum(section3.q_V2O5_gPerT, 2)} г/т; &nbsp;
                M<sub>V₂O₅</sub> = <Frac num={<>B<sub>с</sub> · q<sub>V₂O₅</sub> · (1 − 0,5 · η<sub>з</sub>)</>} den="10⁶" /> ={' '}
                <strong>{fmtNum(v2o5Row.M_gs, 5)} г/с</strong> &nbsp;(M&apos;<sub>V₂O₅</sub> = <strong>{fmtNum(v2o5Row.M_tpy, 3)} т/год</strong>)
              </FormulaBlock>
            </>
          )}

          <ReportFigure svg={kNo2Svg} caption="Рисунок 3.1 — Определение удельного выброса K_NO₂ по тепловой мощности Q_p (рис. 6.2) [1]" />

          <p className="text-xs font-semibold">Таблица 3.1 — Количественные показатели выбросов загрязняющих веществ в атмосферу</p>
          <table className="w-full table-fixed border-collapse border border-black text-[10px]">
            <colgroup>
              <col style={{ width: '28%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '14%' }} />
              <col style={{ width: '13%' }} />
              <col style={{ width: '13%' }} />
            </colgroup>
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-black px-1.5 py-1 text-left">Загрязняющее вещество</th>
                <th className="border border-black px-1 py-1 text-center">Класс</th>
                <th className="border border-black px-1 py-1 text-center">ПДКмр, мг/м³</th>
                <th className="border border-black px-1 py-1 text-center">ПДКсс, мг/м³</th>
                <th className="border border-black px-1 py-1 text-center">Без оч., т/год</th>
                <th className="border border-black px-1 py-1 text-center">M, г/с</th>
                <th className="border border-black px-1 py-1 text-center">M&apos;, т/год</th>
              </tr>
            </thead>
            <tbody>
              {section3.pollutants.map((p) => (
                <tr key={p.id}>
                  <td className="border border-black px-1.5 py-1">{p.name} ({p.formula})</td>
                  <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{p.hazardClass}</td>
                  <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtTrim(p.pdkMr, 3)}</td>
                  <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtTrim(p.pdkSs, 3)}</td>
                  <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(p.M_tpy_noCleanup, 2)}</td>
                  <td className="border border-black px-1 py-1 text-center font-semibold whitespace-nowrap">{fmtNum(p.M_gs, 4)}</td>
                  <td className="border border-black px-1 py-1 text-center font-semibold whitespace-nowrap">{fmtNum(p.M_tpy, 2)}</td>
                </tr>
              ))}
              <tr className="bg-gray-50 font-bold">
                <td className="border border-black px-1.5 py-1" colSpan={4}>Итого выбросов по котельной</td>
                <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(section3.totalM_noCleanup_tpy, 2)}</td>
                <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(section3.totalM_gs, 4)}</td>
                <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(section3.totalM_tpy, 2)}</td>
              </tr>
            </tbody>
          </table>
        </GostSheet>

        {/* ЛИСТ 7: РАЗДЕЛ 4 (4.1 — НОРМАТИВЫ, L_д, КОНЦЕНТРАЦИИ C_i, СУММАЦИЯ C_п и M_п) */}
        <GostSheet pageNum={7} docCode={docCode} testId="gost-sheet-sec4-part1">
          <h2 className="font-bold text-sm uppercase">4 АНАЛИЗ ВЫБРОСОВ ЗАГРЯЗНЯЮЩИХ ВЕЩЕСТВ В АТМОСФЕРУ</h2>
          <h3 className="font-bold text-xs">
            4.1 Выявление веществ, обладающих эффектом суммации вредного воздействия, определение для них приведенных концентраций и валового выброса
          </h3>
          <p className="text-xs text-justify indent-7">
            Основным гигиеническим критерием качества атмосферного воздуха населённых мест является предельно допустимая
            концентрация (ПДК) загрязняющих веществ [1, с. 458]. Согласно нормативным требованиям, в приземном слое
            атмосферы должно выполняться условие [1, с. 458; 4]:
          </p>
          <FormulaBlock num="4.1">
            <Frac num={<>C<sub>i</sub></>} den={<>ПДК<sub>мр, i</sub></>} /> ≤ 1
          </FormulaBlock>
          <LegendList
            items={[
              <>C<sub>i</sub> — расчётная приземная концентрация i-го загрязняющего вещества в атмосферном воздухе, мг/м³;</>,
              <>ПДК<sub>мр, i</sub> — максимальная разовая предельно допустимая концентрация i-го вещества, мг/м³ [4].</>,
            ]}
          />

          <p className="text-xs font-semibold">Таблица 4.1 — Гигиенические нормативы и классы опасности загрязняющих веществ</p>
          <table className="w-full table-fixed border-collapse border border-black text-[10px]">
            <colgroup>
              <col style={{ width: '28%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '16%' }} />
              <col style={{ width: '16%' }} />
              <col style={{ width: '15%' }} />
              <col style={{ width: '15%' }} />
            </colgroup>
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-black px-1.5 py-1 text-left">Загрязняющее вещество</th>
                <th className="border border-black px-1 py-1 text-center">Кл. оп.</th>
                <th className="border border-black px-1 py-1 text-center">ПДКмр, мг/м³</th>
                <th className="border border-black px-1 py-1 text-center">ПДКсс, мг/м³</th>
                <th className="border border-black px-1 py-1 text-center">Cф, мг/м³</th>
                <th className="border border-black px-1 py-1 text-center">Коэф. F</th>
              </tr>
            </thead>
            <tbody>
              {section3.pollutants.map((p) => (
                <tr key={p.id}>
                  <td className="border border-black px-1.5 py-0.5">{p.name} ({p.formula})</td>
                  <td className="border border-black px-1 py-0.5 text-center whitespace-nowrap">{p.hazardClass}</td>
                  <td className="border border-black px-1 py-0.5 text-center whitespace-nowrap">{fmtTrim(p.pdkMr, 3)}</td>
                  <td className="border border-black px-1 py-0.5 text-center whitespace-nowrap">{fmtTrim(p.pdkSs, 3)}</td>
                  <td className="border border-black px-1 py-0.5 text-center whitespace-nowrap">{fmtNum(p.cBackground, 4)}</td>
                  <td className="border border-black px-1 py-0.5 text-center whitespace-nowrap">{fmtNum(p.F, 1)}</td>
                </tr>
              ))}
              <tr className="bg-gray-50 font-semibold">
                <td className="border border-black px-1.5 py-0.5">Гр. суммации №7 (NO₂ + SO₂)</td>
                <td className="border border-black px-1 py-0.5 text-center">2+3</td>
                <td className="border border-black px-1 py-0.5 text-center whitespace-nowrap">{fmtTrim(section4.group7.pdkMr, 3)}</td>
                <td className="border border-black px-1 py-0.5 text-center">—</td>
                <td className="border border-black px-1 py-0.5 text-center whitespace-nowrap">{fmtNum(section4.group7.cBackground, 4)}</td>
                <td className="border border-black px-1 py-0.5 text-center whitespace-nowrap">1,0</td>
              </tr>
            </tbody>
          </table>

          <p className="text-xs text-justify indent-7">
            Для определения начальных концентраций загрязняющих веществ в устье дымовой трубы предварительно рассчитываем
            объёмный расход дымовых газов L<sub>д</sub> (м³/с) при фактической температуре на выходе [1, с. 495, ф-ла (6.60)]:
          </p>
          <FormulaBlock num="4.2">
            L<sub>д</sub> = α · L<sub>г</sub><sup>0</sup> · (<Frac num={<>T<sub>д</sub></>} den={<>273 + t<sub>н.у.</sub></>} />) · B<sub>с</sub> · 10⁻³, &nbsp;м³/с
          </FormulaBlock>
          <LegendList
            items={[
              <>α = {fmtNum(furnace.alpha, 2)} — коэффициент избытка воздуха в дымовых газах (по табл. 6.14) [1, с. 478];</>,
              <>L<sub>г</sub><sup>0</sup> = {fmtNum(fuel.Lg0, 2)} {fuelUnitLg0} — теоретический объём продуктов сгорания (по табл. 6.12) [1, с. 475];</>,
              <>T<sub>д</sub> = t<sub>д</sub> + 273 = {fmtTrim(inputs.flueGasTemp, 1)} + 273 = {fmtTrim(T_flue_K, 1)} К — абсолютная температура дымовых газов;</>,
              <>t<sub>н.у.</sub> = 20 °C (273 + 20 = 293 К) — температура воздуха при нормальных условиях [1, с. 495];</>,
              <>B<sub>с</sub> = {fmtNum(section3.B_sec, 2)} {fuelUnitSec} — секундный расход топлива; 10⁻³ — перевод из {fuelUnitSec} в {fuel.isGas ? 'м³/с' : 'кг/с'}.</>,
            ]}
          />
          <FormulaBlock>
            L<sub>д</sub> = {fmtNum(furnace.alpha, 2)} · {fmtNum(fuel.Lg0, 2)} · <Frac num={fmtTrim(T_flue_K, 1)} den="293" /> · {fmtNum(section3.B_sec, 2)} · 10⁻³ ={' '}
            {fmtNum(furnace.alpha * fuel.Lg0, 3)} · {fmtNum(T_flue_K / 293, 3)} · {fmtNum(B_sec_kgS, 5)} ={' '}
            <strong>{fmtNum(section4.L_d, 3)} м³/с</strong>
          </FormulaBlock>
          <FormulaBlock>
            L<sub>д, год</sub> = L<sub>д</sub> · 3600 · τ = {fmtNum(section4.L_d, 3)} · 3600 · {fmtTrim(inputs.operatingHours, 0)} ={' '}
            <strong>{fmtSpacedInt(section4.L_d_annual, 0)} м³/год</strong> &nbsp;({fmtNum(section4.L_d_annual / 1e7, 3)} · 10⁷ м³/год)
          </FormulaBlock>

          <p className="text-xs text-justify indent-7">
            Начальная концентрация каждого загрязняющего вещества в дымовых газах на выходе из трубы C<sub>i</sub> (г/м³ или мг/м³) определяется по формуле [1, с. 482]:
          </p>
          <FormulaBlock num="4.3">
            C<sub>i</sub> = <Frac num={<>M<sub>i</sub></>} den={<>L<sub>д</sub></>} />, &nbsp;г/м³
          </FormulaBlock>
          <div className="text-[11px] space-y-0.5 pl-4">
            {section3.pollutants.map((p) => (
              <div key={p.id}>
                • для {pollutantGenitiveLabel(p)}: &nbsp;C<sub>{renderPollutantSub(p.id)}</sub> ={' '}
                <Frac num={fmtNum(p.M_gs, 4)} den={fmtNum(section4.L_d, 3)} /> ={' '}
                <strong>{fmtNum(p.C_gm3, 4)} г/м³</strong> = <strong>{fmtNum(p.C_mgm3, 1)} мг/м³</strong>;
              </div>
            ))}
          </div>

          <p className="text-xs text-justify indent-7">
            Из выбрасываемых котельной веществ эффектом суммации обладают диоксид азота (NO₂) и диоксид серы (SO₂) (группа суммации № 7) [1, с. 460; 4]. Приведённая концентрация C<sub>п</sub> и приведённый выброс M<sub>п</sub> (к наиболее токсичному веществу группы — NO₂, ПДК<sub>мр</sub> = {fmtTrim(section4.group7.pdkMr, 3)} мг/м³) рассчитываются по формулам [1, с. 482, ф-ла (6.28)]:
          </p>
          <FormulaBlock num="4.4">
            C<sub>п</sub> = C<sub>NO₂</sub> + C<sub>SO₂</sub> · <Frac num={<>ПДК<sub>мр, NO₂</sub></>} den={<>ПДК<sub>мр, SO₂</sub></>} /> ={' '}
            {no2Row ? fmtNum(no2Row.C_gm3, 4) : '0'} + {so2Row ? fmtNum(so2Row.C_gm3, 4) : '0'} · <Frac num={no2Row ? fmtTrim(no2Row.pdkMr, 3) : '0,085'} den={so2Row ? fmtTrim(so2Row.pdkMr, 3) : '0,500'} /> ={' '}
            <strong>{fmtNum(section4.group7.C_p_gm3, 4)} г/м³</strong> &nbsp;(<strong>{fmtNum(section4.group7.C_p_mgm3, 1)} мг/м³</strong>)
          </FormulaBlock>
          <FormulaBlock num="4.5">
            M<sub>п</sub> = M<sub>NO₂</sub> + M<sub>SO₂</sub> · <Frac num={<>ПДК<sub>мр, NO₂</sub></>} den={<>ПДК<sub>мр, SO₂</sub></>} /> ={' '}
            {no2Row ? fmtNum(no2Row.M_gs, 4) : '0'} + {so2Row ? fmtNum(so2Row.M_gs, 4) : '0'} · <Frac num={no2Row ? fmtTrim(no2Row.pdkMr, 3) : '0,085'} den={so2Row ? fmtTrim(so2Row.pdkMr, 3) : '0,500'} /> ={' '}
            <strong>{fmtNum(section4.group7.M_p_gs, 4)} г/с</strong>; &nbsp;
            M&apos;<sub>п</sub> = M<sub>п</sub> · τ · 3600 · 10⁻⁶ = <strong>{fmtNum(section4.group7.M_p_tpy, 2)} т/год</strong>
          </FormulaBlock>
        </GostSheet>

        {/* ЛИСТ 8: РАЗДЕЛ 4 (4.2 ОПРЕДЕЛЕНИЕ ДОМИНИРУЮЩЕГО ЗАГРЯЗНЯЮЩЕГО ВЕЩЕСТВА) */}
        <GostSheet pageNum={8} docCode={docCode} testId="gost-sheet-sec4-part2">
          <h3 className="font-bold text-xs">4.2 Определение доминирующего загрязняющего вещества</h3>
          <p className="text-xs text-justify indent-7">
            Для выявления загрязняющего вещества, оказывающего наибольшее воздействие на загрязнение атмосферного
            воздуха (доминирующего компонента), для каждого вещества рассчитывается комплексный параметр воздействия
            Π<sub>i</sub> (м³/с) по методике [1, с. 483]:
          </p>
          <FormulaBlock num="4.6">
            Π<sub>i</sub> = L<sub>п, i</sub> · R<sub>i</sub>, &nbsp;м³/с
          </FormulaBlock>
          <LegendList
            items={[
              <>L<sub>п, i</sub> — условно потребный расход чистого воздуха для разбавления выброса i-го вещества до уровня ПДК<sub>мр, i</sub>, м³/с;</>,
              <>R<sub>i</sub> — безразмерный геометрический и концентрационный фактор влияния источника выброса.</>,
            ]}
          />

          <p className="text-xs text-justify indent-7">
            Требуемый расход воздуха L<sub>п, i</sub> (м³/с) рассчитывается по формуле [1, с. 483]:
          </p>
          <FormulaBlock num="4.7">
            L<sub>п, i</sub> = <Frac num={<>M<sub>i</sub> · 10³</>} den={<>ПДК<sub>мр, i</sub></>} />, &nbsp;м³/с
          </FormulaBlock>
          <div className="text-[11px] space-y-0.5 pl-4">
            {analysisItems.map((item) => (
              <div key={item.id}>
                • для {pollutantGenitiveLabel(item)}: &nbsp;L<sub>п, {renderPollutantSub(item.id)}</sub> ={' '}
                <Frac num={<>{fmtNum(item.M_gs, 4)} · 10³</>} den={fmtTrim(item.pdkMr, 3)} /> ={' '}
                <strong>{fmtSpacedInt(item.L_pi, 1)} м³/с</strong>;
              </div>
            ))}
          </div>

          <p className="text-xs text-justify indent-7 pt-1">
            Предварительно определяем диаметр устья круглой дымовой трубы D (м) по формуле [1, с. 495, ф-ла (6.61)]:
          </p>
          <FormulaBlock num="4.8">
            D = <Root><Frac num={<>4 · L<sub>д</sub></>} den={<>π · w₀</>} /></Root> ={' '}
            <Root><Frac num={<>4 · {fmtNum(section4.L_d, 3)}</>} den={<>3,1416 · {fmtNum(inputs.gasVelocity, 2)}</>} /></Root> ={' '}
            <Root><Frac num={fmtNum(4 * section4.L_d, 3)} den={fmtNum(Math.PI * inputs.gasVelocity, 3)} /></Root> ={' '}
            <Root>{fmtNum((4 * section4.L_d) / (Math.PI * inputs.gasVelocity), 4)}</Root> ={' '}
            <strong>{fmtNum(section4.D_stack, 3)} м</strong>
          </FormulaBlock>

          <p className="text-xs text-justify indent-7">
            Безразмерный коэффициент R<sub>i</sub> рассчитывается при H = {fmtTrim(inputs.stackHeight, 1)} м и D = {fmtNum(section4.D_stack, 3)} м
            (отношение D / (H + D) = {fmtNum(dH_factor, 5)}) по формуле [1, с. 483]:
          </p>
          <FormulaBlock num="4.9">
            R<sub>i</sub> = <Frac num="D" den="H + D" /> · <Frac num={<>C&apos;<sub>i</sub></>} den={<>ПДК<sub>мр, i</sub></>} />
          </FormulaBlock>
          <div className="text-[11px] space-y-0.5 pl-4">
            {analysisItems.map((item) => (
              <div key={item.id}>
                • для {pollutantGenitiveLabel(item)}: &nbsp;R<sub>{renderPollutantSub(item.id)}</sub> ={' '}
                <Frac num={fmtNum(section4.D_stack, 3)} den={<>{fmtTrim(inputs.stackHeight, 1)} + {fmtNum(section4.D_stack, 3)}</>} /> ·{' '}
                <Frac num={fmtNum(item.C_mgm3, 1)} den={fmtTrim(item.pdkMr, 3)} /> ={' '}
                {fmtNum(dH_factor, 5)} · {fmtNum(item.pdkMr > 0 ? item.C_mgm3 / item.pdkMr : 0, 2)} ={' '}
                <strong>{fmtNum(item.R_i, 2)}</strong>;
              </div>
            ))}
          </div>

          <p className="text-xs pt-1">Определяем комплексный параметр воздействия Π<sub>i</sub> (м³/с) по формуле (4.6):</p>
          <div className="text-[11px] space-y-0.5 pl-4">
            {analysisItems.map((item) => (
              <div key={item.id}>
                • Π<sub>{renderPollutantSub(item.id)}</sub> = {fmtSpacedInt(item.L_pi, 1)} · {fmtNum(item.R_i, 2)} ={' '}
                <strong>{fmtSpacedInt(item.Pi_i, 1)} м³/с</strong>;
              </div>
            ))}
          </div>
          <p className="text-xs text-justify indent-7 pt-1">
            <strong>Вывод:</strong> наибольшее значение параметра воздействия имеет{' '}
            <strong>{section4.dominant.name} ({section4.dominant.formula})</strong> с{' '}
            Π<sub>max</sub> = <strong>{fmtSpacedInt(section4.dominant.Pi, 0)} м³/с</strong> (≈{' '}
            {fmtNum(section4.dominant.Pi / 1e6, 2)} · 10⁶ м³/с), следовательно, данная позиция принимается в качестве
            доминирующей при дальнейшем анализе рассеивания.
          </p>
        </GostSheet>

        {/* ЛИСТ 9: РАЗДЕЛ 4 (4.3 НДВ — ПОДРОБНЫЙ РАСЧЕТ ПАРАМЕТРОВ И ПОКОМПОНЕНТНЫЕ ЗНАЧЕНИЯ) */}
        <GostSheet pageNum={9} docCode={docCode} testId="gost-sheet-sec4-ndv-calc">
          <h3 className="font-bold text-xs">4.3 Расчет нормативно допустимых выбросов (НДВ)</h3>
          <p className="text-xs text-justify indent-7">
            Нормативно допустимый выброс НДВ<sub>i</sub> (г/с) для одиночного точечного источника с круглым устьем
            определяется из условия обеспечения приземных концентраций в атмосферном воздухе не выше ПДК<sub>мр</sub> по
            методике ОНД-86 [1, с. 495, ф-ла (6.64); 2]:
          </p>
          <FormulaBlock num="4.10">
            НДВ<sub>i</sub> = <Frac num={<>(ПДК<sub>мр, i</sub> − C<sub>ф, i</sub>) · H²</>} den={<>A · F<sub>i</sub> · m · n · η<sub>р</sub></>} /> ·{' '}
            <Root deg={3}><>L<sub>д</sub> · Δt</></Root>, &nbsp;г/с
          </FormulaBlock>
          <LegendList
            items={[
              <>ПДК<sub>мр, i</sub> — максимальная разовая ПДК i-го загрязняющего вещества, мг/м³;</>,
              <>
                C<sub>ф, i</sub> = {fmtNum(inputs.backgroundFraction, 2)} · ПДК<sub>мр, i</sub> — ориентировочная фоновая
                концентрация (доля фона {fmtNum(inputs.backgroundFraction * 100, 0)}%), мг/м³:{' '}
                {section3.pollutants.map((p, i) => (
                  <span key={p.id}>
                    {i > 0 ? '; ' : ''}C<sub>ф,{renderPollutantSub(p.id)}</sub> = {fmtNum(p.cBackground, 4)} мг/м³
                  </span>
                ))};
              </>,
              <>H = {fmtTrim(inputs.stackHeight, 1)} м — высота дымовой трубы; A = {fmtTrim(city.A, 0)} с²/³·мг·град¹/³/(г·м³) — коэффициент температурной стратификации (г. {city.name}); η<sub>р</sub> = {fmtNum(city.eta_p, 2)} — коэффициент рельефа;</>,
              <>
                F<sub>i</sub> — безразмерный коэффициент скорости оседания примесей: для газообразных (SO₂, CO, NO₂, Гр. №7) F = 1,0;{' '}
                {ashRow ? `для твёрдых частиц при ηз = ${fmtNum(collector.etaAsh * 100, 1)}% принято F = ${fmtNum(ashRow.F, 1)}; ` : ''}
                {v2o5Row ? `для V₂O₅ F = ${fmtNum(v2o5Row.F, 1)}` : ''}
              </>,
              <>Δt = t<sub>д</sub> − t<sub>в</sub> = {fmtTrim(inputs.flueGasTemp, 1)} − {fmtNum(city.t_v, 1)} = <strong>{fmtNum(section4.deltaT, 1)} °C</strong> (ф-ла 4.11) — разность температур газов и наружного воздуха.</>,
            ]}
          />

          <p className="text-xs text-justify indent-7">
            Параметры f и v<sub>м</sub>, определяющие условия выхода газовоздушной смеси из устья трубы, вычисляются по формулам ОНД-86 [2, п. 2.3; 1, с. 495, ф-лы (6.62)–(6.63)]:
          </p>
          <FormulaBlock num="4.12">
            f = <Frac num={<>10³ · w₀² · D</>} den={<>H² · Δt</>} /> ={' '}
            <Frac num={<>1000 · {fmtNum(inputs.gasVelocity, 2)}² · {fmtNum(section4.D_stack, 3)}</>} den={<>{fmtTrim(inputs.stackHeight, 1)}² · {fmtNum(section4.deltaT, 1)}</>} /> ={' '}
            <Frac num={fmtSpacedInt(ratioN, 1)} den={fmtSpacedInt(ratioD, 1)} /> = <strong>{fmtNum(section4.f_param, 4)}</strong>
          </FormulaBlock>
          <FormulaBlock num="4.13">
            v<sub>м</sub> = 0,65 · <Root deg={3}><Frac num={<>L<sub>д</sub> · Δt</>} den="H" /></Root> ={' '}
            0,65 · <Root deg={3}><Frac num={<>{fmtNum(section4.L_d, 3)} · {fmtNum(section4.deltaT, 1)}</>} den={fmtTrim(inputs.stackHeight, 1)} /></Root> ={' '}
            0,65 · <Root deg={3}>{fmtNum(L_d_prod / inputs.stackHeight, 3)}</Root> ={' '}
            0,65 · {fmtNum(Math.cbrt(L_d_prod / inputs.stackHeight), 3)} = <strong>{fmtNum(section4.v_m, 3)} м/с</strong>
          </FormulaBlock>

          {section4.f_param < 100 ? (
            <>
              <p className="text-xs">Так как f = {fmtNum(section4.f_param, 4)} &lt; 100, безразмерный коэффициент m вычисляется по формуле [2, п. 2.3]:</p>
              <FormulaBlock num="4.14">
                m = <Frac num="1" den={<>0,67 + 0,1 · √f + 0,34 · ∛f</>} /> ={' '}
                <Frac
                  num="1"
                  den={<>0,67 + 0,1 · {fmtNum(Math.sqrt(section4.f_param), 4)} + 0,34 · {fmtNum(Math.cbrt(section4.f_param), 4)}</>}
                /> = <Frac num="1" den={fmtNum(1 / section4.m_coef, 4)} /> = <strong>{fmtNum(section4.m_coef, 3)}</strong>
              </FormulaBlock>
            </>
          ) : (
            <>
              <p className="text-xs">Так как f = {fmtNum(section4.f_param, 3)} ≥ 100 (холодный выброс), коэффициент m вычисляется по формуле:</p>
              <FormulaBlock num="4.14">
                m = <Frac num="1,47" den={<>∛f</>} /> = <Frac num="1,47" den={fmtNum(Math.cbrt(section4.f_param), 4)} /> = <strong>{fmtNum(section4.m_coef, 3)}</strong>
              </FormulaBlock>
            </>
          )}

          <p className="text-xs">
            {section4.v_m >= 2
              ? `Так как vм = ${fmtNum(section4.v_m, 3)} м/с ≥ 2 м/с, коэффициент n принимается равным n = ${fmtNum(section4.n_coef, 2)} [2, п. 2.4].`
              : section4.v_m >= 0.5
              ? `Так как 0,5 ≤ vм = ${fmtNum(section4.v_m, 3)} < 2 м/с, коэффициент n = 0,532·vм² − 2,13·vм + 3,13 = ${fmtNum(section4.n_coef, 3)} [2, п. 2.4].`
              : `Так как vм = ${fmtNum(section4.v_m, 3)} < 0,5 м/с, коэффициент n = 4,4·vм = ${fmtNum(section4.n_coef, 3)} [2, п. 2.4].`}
          </p>

          <p className="text-xs">Вычисляем общий комплексный множитель рассеивания K<sub>р</sub> (для газообразных веществ при F = 1,0):</p>
          <FormulaBlock>
            K<sub>р</sub> = <Frac num={<>H² · <Root deg={3}><>L<sub>д</sub> · Δt</></Root></>} den={<>A · F · m · n · η<sub>р</sub></>} /> ={' '}
            <Frac num={<>{fmtNum(H2, 1)} · <Root deg={3}>{fmtNum(L_d_prod, 2)}</Root></>} den={<>{fmtTrim(city.A, 0)} · 1,0 · {fmtNum(section4.m_coef, 3)} · {fmtNum(section4.n_coef, 3)} · {fmtNum(city.eta_p, 2)}</>} /> ={' '}
            <Frac num={fmtSpacedInt(kpNumerator, 2)} den={fmtNum(kpDenomGas, 2)} /> = <strong>{fmtNum(section4.K_p_gas, 3)}</strong>
          </FormulaBlock>

          <p className="text-xs">Подставляем значения в формулу (4.10) и рассчитываем НДВ<sub>i</sub> (г/с), годовой норматив НДВ&apos;<sub>i</sub> (т/год, ф-ла 4.15) и допустимую концентрацию в устье C<sub>НДВ,i</sub> (г/м³, ф-ла 4.16):</p>
          <div className="text-[11px] space-y-0.5 pl-4">
            {analysisItems.map((item) => (
              <div key={item.id}>
                • для {pollutantGenitiveLabel(item)} (F = {fmtNum(item.F, 1)}): &nbsp;
                {Math.abs(item.F - 1.0) > 1e-6 ? (
                  <>
                    НДВ<sub>{renderPollutantSub(item.id)}</sub> = <Frac num={<>({fmtTrim(item.pdkMr, 3)} − {fmtNum(item.cBackground, 4)}) · {fmtSpacedInt(kpNumerator, 2)}</>} den={<>{fmtNum(kpDenomGas, 2)} · {fmtNum(item.F, 1)}</>} /> = <strong>{fmtNum(item.ndv_gs, 3)} г/с</strong>;
                  </>
                ) : (
                  <>
                    НДВ<sub>{renderPollutantSub(item.id)}</sub> = ({fmtTrim(item.pdkMr, 3)} − {fmtNum(item.cBackground, 4)}) · {fmtNum(section4.K_p_gas, 3)} = <strong>{fmtNum(item.ndv_gs, 3)} г/с</strong>;
                  </>
                )}
                {' '}НДВ&apos;<sub>{renderPollutantSub(item.id)}</sub> = <strong>{fmtNum(item.ndv_tpy, 2)} т/год</strong>;{' '}
                C<sub>НДВ,{renderPollutantSub(item.id)}</sub> = <Frac num={fmtNum(item.ndv_gs, 3)} den={fmtNum(section4.L_d, 3)} /> = <strong>{fmtNum(item.C_ndv_gm3, 3)} г/м³</strong>.
              </div>
            ))}
          </div>
        </GostSheet>

        {/* ЛИСТ 10: РАЗДЕЛ 4 — ТАБЛИЦА 4.2 И ВЫВОД */}
        <GostSheet pageNum={10} docCode={docCode} testId="gost-sheet-sec4-ndv">
          <p className="text-xs font-semibold">
            Таблица 4.2 — Сводные показатели выбросов, расчёта доминирующего вещества и нормативов допустимых выбросов (НДВ)
          </p>
          <table className="w-full table-fixed border-collapse border border-black text-[9.5px]">
            <colgroup>
              <col style={{ width: '16%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '12%' }} />
            </colgroup>
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-black px-1 py-1 text-left">Вещество</th>
                <th className="border border-black px-1 py-1 text-center">M, г/с</th>
                <th className="border border-black px-1 py-1 text-center">C, г/м³</th>
                <th className="border border-black px-1 py-1 text-center">Lп, м³/с</th>
                <th className="border border-black px-1 py-1 text-center">Π, м³/с</th>
                <th className="border border-black px-1 py-1 text-center">НДВ, г/с</th>
                <th className="border border-black px-1 py-1 text-center">НДВ&apos;, т/г</th>
                <th className="border border-black px-1 py-1 text-center">Cндв, г/м³</th>
                <th className="border border-black px-1 py-1 text-center">Собл. НДВ</th>
              </tr>
            </thead>
            <tbody>
              {section3.pollutants.map((p) => (
                <tr key={p.id}>
                  <td className="border border-black px-1 py-1 font-medium">{p.formula}</td>
                  <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(p.M_gs, 4)}</td>
                  <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(p.C_gm3, 4)}</td>
                  <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(p.L_pi, 0)}</td>
                  <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(p.Pi_i, 0)}</td>
                  <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(p.ndv_gs, 3)}</td>
                  <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(p.ndv_tpy, 2)}</td>
                  <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(p.C_ndv_gm3, 3)}</td>
                  <td className="border border-black px-1 py-1 text-center font-semibold whitespace-nowrap">
                    {p.isNdvCompliant ? 'Соблюдено' : `+${fmtNum(p.excess_tpy, 2)} т/г`}
                  </td>
                </tr>
              ))}
              <tr className="bg-gray-50 font-semibold">
                <td className="border border-black px-1 py-1">Гр. №7 (NO₂+SO₂)</td>
                <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(section4.group7.M_p_gs, 4)}</td>
                <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(section4.group7.C_p_gm3, 4)}</td>
                <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(section4.group7.L_p, 0)}</td>
                <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(section4.group7.Pi_p, 0)}</td>
                <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(section4.group7.ndv_gs, 3)}</td>
                <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(section4.group7.ndv_tpy, 2)}</td>
                <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(section4.group7.C_ndv_gm3, 3)}</td>
                <td className="border border-black px-1 py-1 text-center whitespace-nowrap">
                  {section4.group7.isNdvCompliant ? 'Соблюдено' : 'Превышено'}
                </td>
              </tr>
            </tbody>
          </table>

          <p className="text-xs text-justify indent-7 pt-2">
            <strong>Вывод по разделу 4:</strong>{' '}
            {allNdvCompliant
              ? 'по всем выбрасываемым котельной загрязняющим веществам и группе суммации №7 (NO₂ + SO₂) фактические секундные и годовые выбросы не превышают установленных нормативов допустимых выбросов (Mᵢ ≤ НДВᵢ).'
              : 'по отдельным компонентам зафиксировано превышение установленных нормативов НДВ (отмечено в таблице 4.2), что учитывается при начислении штрафов в разделе 6 и требует повышения высоты трубы H или эффективности очистки.'}
          </p>
        </GostSheet>

        {/* ЛИСТ 11: РАЗДЕЛ 5 (5.1 КОП — ПОСЛАГАЕМЫЙ РАСЧЕТ И ТАБЛИЦА 5.1) */}
        <GostSheet pageNum={11} docCode={docCode} testId="gost-sheet-sec5-kop">
          <h2 className="font-bold text-sm uppercase">
            5 АНАЛИЗ ВЛИЯНИЯ ПРОЕКТИРУЕМОГО ОБЪЕКТА НА СОСТОЯНИЕ ОКРУЖАЮЩЕЙ СРЕДЫ
          </h2>
          <h3 className="font-bold text-xs">5.1 Определение коэффициента опасности предприятия (КОП)</h3>
          <p className="text-xs text-justify indent-7">
            Категория опасности предприятия по воздействию выбросов загрязняющих веществ на атмосферный воздух
            определяется величиной коэффициента опасности предприятия (КОП), рассчитываемого по методике [1, с. 496, ф-ла (6.65)]:
          </p>
          <FormulaBlock num="5.1">
            КОП = ∑ (<Frac num={<>M&apos;<sub>i</sub></>} den={<>ПДК<sub>сс, i</sub></>} />)<sup>α<sub>i</sub></sup>
          </FormulaBlock>
          <LegendList
            items={[
              <>M&apos;<sub>i</sub> — валовой годовой выброс i-го загрязняющего вещества в атмосферу, т/год;</>,
              <>ПДК<sub>сс, i</sub> — среднесуточная предельно допустимая концентрация i-го вещества, мг/м³ [4];</>,
              <>α<sub>i</sub> — безразмерная константа соотнесения вредности: для 1-го класса опасности α<sub>i</sub> = 1,7; 2-го класса — α<sub>i</sub> = 1,3; 3-го класса — α<sub>i</sub> = 1,0; 4-го класса — α<sub>i</sub> = 0,9 [1, с. 496]. Учитываются вещества, для которых M&apos;<sub>i</sub> / ПДК<sub>сс, i</sub> &gt; 1.</>,
            ]}
          />
          <p className="text-xs">Исходные данные для расчёта КОП и вычисление каждого слагаемого:</p>
          <div className="text-[11px] space-y-0.5 pl-4">
            {section3.pollutants.map((p) => {
              const alpha = POLLUTANTS_STANDARDS[p.id].alphaKop;
              const ratio = p.pdkSs > 0 ? p.M_tpy / p.pdkSs : 0;
              return (
                <div key={p.id}>
                  • для {pollutantGenitiveLabel(p)} ({p.hazardClass}-й кл., M&apos; = {fmtNum(p.M_tpy, 2)} т/год, ПДК<sub>сс</sub> = {fmtTrim(p.pdkSs, 3)} мг/м³, α = {fmtTrim(alpha, 2)}):{' '}
                  {ratio > 1 ? (
                    <>
                      КОП<sub>{renderPollutantSub(p.id)}</sub> = (<Frac num={fmtNum(p.M_tpy, 2)} den={fmtTrim(p.pdkSs, 3)} />)<sup>{fmtTrim(alpha, 2)}</sup> = ({fmtNum(ratio, 2)})<sup>{fmtTrim(alpha, 2)}</sup> = <strong>{fmtNum(p.kopTerm, 2)}</strong>;
                    </>
                  ) : (
                    <>
                      M&apos;/ПДК<sub>сс</sub> = {fmtNum(ratio, 2)} ≤ 1 ⇒ КОП<sub>{renderPollutantSub(p.id)}</sub> = <strong>0</strong>;
                    </>
                  )}
                </div>
              );
            })}
          </div>
          <p className="text-xs pt-1">Суммируем полученные слагаемые:</p>
          <FormulaBlock>
            КОП = {section3.pollutants.filter((p) => p.kopTerm > 0).map((p) => fmtNum(p.kopTerm, 2)).join(' + ') || '0'} ={' '}
            <strong>{fmtNum(section5.KOP, 2)}</strong>
          </FormulaBlock>

          <p className="text-xs font-semibold">Таблица 5.1 — Классификация предприятий по категориям опасности и базовым размерам СЗЗ [1, с. 496; 4]</p>
          <table className="w-full table-fixed border-collapse border border-black text-[9.5px] text-center">
            <colgroup>
              <col style={{ width: '25%' }} />
              <col style={{ width: '25%' }} />
              <col style={{ width: '25%' }} />
              <col style={{ width: '25%' }} />
            </colgroup>
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-black px-1.5 py-0.5">Категория опасности</th>
                <th className="border border-black px-1.5 py-0.5">Диапазон КОП</th>
                <th className="border border-black px-1.5 py-0.5">Базовая СЗЗ l₀, м</th>
                <th className="border border-black px-1.5 py-0.5">Принято по объекту</th>
              </tr>
            </thead>
            <tbody>
              {[
                ['I категория', 'КОП > 10⁶', '1000', section5.hazardCategory === 'I'],
                ['II категория', '10⁴ < КОП ≤ 10⁶', '500', section5.hazardCategory === 'II'],
                ['III категория', '10³ < КОП ≤ 10⁴', '300', section5.hazardCategory === 'III'],
                ['IV категория', 'КОП ≤ 10³', '100', section5.hazardCategory === 'IV'],
              ].map(([cat, rng, l0val, isCur]) => (
                <tr key={String(cat)} className={isCur ? 'bg-blue-50 font-bold' : ''}>
                  <td className="border border-black px-1.5 py-0.5">{cat}</td>
                  <td className="border border-black px-1.5 py-0.5 whitespace-nowrap">{rng}</td>
                  <td className="border border-black px-1.5 py-0.5 whitespace-nowrap">{l0val}</td>
                  <td className="border border-black px-1.5 py-0.5">{isCur ? `Да (КОП = ${fmtNum(section5.KOP, 2)})` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <p className="text-xs text-justify indent-7 pt-1">
            <strong>Вывод:</strong> так как расчётное значение КОП = {fmtNum(section5.KOP, 2)}, проектируемая котельная
            относится к <strong>{section5.hazardCategory} категории</strong> опасности предприятий, для которой
            нормативный (базовый) размер санитарно-защитной зоны составляет <strong>l₀ = {section5.l0} м</strong> [1, с. 496; 4].
          </p>
        </GostSheet>

        {/* ЛИСТ 12: РАЗДЕЛ 5 (5.2 СЗЗ — 8 РУМБОВ, ТАБЛИЦА 5.2, РИС. 5.1) */}
        <GostSheet pageNum={12} docCode={docCode} testId="gost-sheet-sec5-szz">
          <h3 className="font-bold text-xs">5.2 Выбор и расчет санитарно-защитной зоны (СЗЗ)</h3>
          <p className="text-xs text-justify indent-7">
            Размеры санитарно-защитной зоны (СЗЗ) уточняются по 8 румбам с учётом повторяемости направлений ветра
            (розы ветров) для г. {city.name} по формуле [1, с. 497, ф-ла (6.66); 4]:
          </p>
          <FormulaBlock num="5.2">
            l<sub>р</sub> = l₀ · <Frac num={<>P<sub>р</sub></>} den={<>P₀</>} />, &nbsp;м
          </FormulaBlock>
          <LegendList
            items={[
              <>l<sub>р</sub> — расчётная протяжённость СЗЗ в рассматриваемом румбе, м;</>,
              <>l₀ = {section5.l0} м — нормативный размер СЗЗ для предприятия {section5.hazardCategory} категории опасности;</>,
              <>P<sub>р</sub> — повторяемость ветров, дующих в сторону рассматриваемой границы СЗЗ (противоположного румба), % [3];</>,
              <>P₀ = 100% / 8 = 12,5% — повторяемость ветров при круговой розе ветров [1, с. 497].</>,
            ]}
          />
          <p className="text-xs text-justify indent-7">
            Корректировка размеров СЗЗ выполняется только в сторону увеличения относительно l₀ (l<sub>прин</sub> = max(l₀; l<sub>р</sub>)).
            Поскольку роза ветров показывает направление, <strong>откуда</strong> дует ветер, перенос примесей и вытянутость
            СЗЗ откладываются в <strong>противоположном</strong> направлении:
          </p>
          <div className="text-[11px] space-y-0.5 pl-4">
            {section5.szzRose.map((row) => (
              <div key={row.direction}>
                • Граница СЗЗ <strong>{row.label}</strong> (ветер с румба {row.windSourceLabel}, P = {fmtNum(row.P_percent, 1)}%): &nbsp;
                l<sub>р,{row.label}</sub> = {section5.l0} · <Frac num={fmtNum(row.P_percent, 1)} den="12,5" /> = {fmtNum(row.l_p, 1)} м ⇒{' '}
                l<sub>прин,{row.label}</sub> = <strong>{fmtNum(row.l_adopted, 1)} м</strong>;
              </div>
            ))}
          </div>

          <p className="text-xs font-semibold pt-1">
            Таблица 5.2 — Расчёт размеров санитарно-защитной зоны (СЗЗ) котельной в г. {city.name} на противоположных румбах
          </p>
          <table className="w-full table-fixed border-collapse border border-black text-[9.5px] text-center">
            <colgroup>
              <col style={{ width: '14%' }} />
              <col style={{ width: '14%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '13%' }} />
              <col style={{ width: '13%' }} />
              <col style={{ width: '13%' }} />
            </colgroup>
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-black px-1 py-0.5">Граница СЗЗ</th>
                <th className="border border-black px-1 py-0.5">Ветер ОТКУДА</th>
                <th className="border border-black px-1 py-0.5">P, %</th>
                <th className="border border-black px-1 py-0.5">P₀, %</th>
                <th className="border border-black px-1 py-0.5">P / P₀</th>
                <th className="border border-black px-1 py-0.5">Баз. l₀, м</th>
                <th className="border border-black px-1 py-0.5">Расч. lр, м</th>
                <th className="border border-black px-1 py-0.5">Прин. lприн, м</th>
              </tr>
            </thead>
            <tbody>
              {section5.szzRose.map((row) => (
                <tr key={row.direction}>
                  <td className="border border-black px-1 py-0.5 font-semibold">{row.label}</td>
                  <td className="border border-black px-1 py-0.5">{row.windSourceLabel}</td>
                  <td className="border border-black px-1 py-0.5 whitespace-nowrap">{fmtNum(row.P_percent, 1)}</td>
                  <td className="border border-black px-1 py-0.5 whitespace-nowrap">{fmtNum(row.P0_percent, 1)}</td>
                  <td className="border border-black px-1 py-0.5 whitespace-nowrap">{fmtNum(row.P_percent / row.P0_percent, 2)}</td>
                  <td className="border border-black px-1 py-0.5 whitespace-nowrap">{fmtTrim(row.l0, 0)}</td>
                  <td className="border border-black px-1 py-0.5 whitespace-nowrap">{fmtNum(row.l_p, 1)}</td>
                  <td className="border border-black px-1 py-0.5 font-bold whitespace-nowrap">{fmtNum(row.l_adopted, 1)}</td>
                </tr>
              ))}
              <tr className="bg-gray-50 font-bold">
                <td className="border border-black px-1 py-0.5" colSpan={2}>Итого / Максимум</td>
                <td className="border border-black px-1 py-0.5 whitespace-nowrap">{fmtNum(calc.windRoseSum, 1)}</td>
                <td className="border border-black px-1 py-0.5">—</td>
                <td className="border border-black px-1 py-0.5">—</td>
                <td className="border border-black px-1 py-0.5">—</td>
                <td className="border border-black px-1 py-0.5">—</td>
                <td className="border border-black px-1 py-0.5 whitespace-nowrap">max {fmtNum(section5.szzMax, 1)}</td>
              </tr>
            </tbody>
          </table>

          <ReportFigure svg={windRoseSzzSvg} caption="Рисунок 5.1 — Расчетная санитарно-защитная зона (СЗЗ) по направлениям переноса факела" />
        </GostSheet>

        {/* ЛИСТ 13: РАЗДЕЛ 5 (5.3 — ШАГИ 1 И 2: C_м, u_м, d, X_м) */}
        <GostSheet pageNum={13} docCode={docCode} testId="gost-sheet-sec5-ond86-p1">
          <h3 className="font-bold text-xs">
            5.3 Расчет концентрации доминирующего вредного вещества в заданной точке местности ({section4.dominant.formula})
          </h3>
          <p className="text-xs text-justify indent-7">
            Расчёт рассеивания выбросов загрязняющих веществ в приземном слое атмосферы выполняется по методике ОНД-86 [2; 1, с. 494–499].
            Расчётная точка местности имеет координаты X = {fmtTrim(inputs.controlPointX, 0)} м (по оси факела от источника) и{' '}
            Y = {fmtTrim(inputs.controlPointY, 0)} м (по перпендикуляру к оси факела).
          </p>

          <p className="text-xs font-bold pt-1">
            1. Максимальная приземная концентрация C<sub>м, i</sub> и опасная скорость ветра u<sub>м</sub>
          </p>
          <p className="text-xs text-justify indent-7">
            Максимальное значение приземной концентрации i-го загрязняющего вещества C<sub>м, i</sub> (мг/м³) при неблагоприятных
            метеорологических условиях и опасной скорости ветра определяется по формуле [2, п. 2.1; 1, с. 494, ф-ла (6.59)]:
          </p>
          <FormulaBlock num="5.3">
            C<sub>м, i</sub> = <Frac num={<>A · M<sub>i</sub> · F<sub>i</sub> · m · n · η<sub>р</sub></>} den={<>H² · <Root deg={3}><>L<sub>д</sub> · Δt</></Root></>} />, &nbsp;мг/м³
          </FormulaBlock>
          <p className="text-xs">
            Используя вычисленный ранее комплексный знаменатель H² · ∛(L<sub>д</sub> · Δt) = {fmtSpacedInt(kpNumerator, 2)} и параметры
            A = {fmtTrim(city.A, 0)}, m = {fmtNum(section4.m_coef, 3)}, n = {fmtNum(section4.n_coef, 3)}, η<sub>р</sub> = {fmtNum(city.eta_p, 2)},
            находим C<sub>м, i</sub> для каждого вещества и группы суммации:
          </p>
          <div className="text-[11px] space-y-0.5 pl-4">
            {orderedPointItems.map((item) => {
              const numVal = city.A * item.M_gs * item.F * section4.m_coef * section4.n_coef * city.eta_p;
              return (
                <div key={item.id}>
                  • для {pollutantGenitiveLabel(item)} (M = {fmtNum(item.M_gs, 4)} г/с, F = {fmtNum(item.F, 1)}):{' '}
                  C<sub>м,{renderPollutantSub(item.id)}</sub> ={' '}
                  <Frac
                    num={<>{fmtTrim(city.A, 0)} · {fmtNum(item.M_gs, 4)} · {fmtNum(item.F, 1)} · {fmtNum(section4.m_coef, 3)} · {fmtNum(section4.n_coef, 3)} · {fmtNum(city.eta_p, 2)}</>}
                    den={fmtSpacedInt(kpNumerator, 2)}
                  /> = <Frac num={fmtNum(numVal, 2)} den={fmtSpacedInt(kpNumerator, 2)} /> ={' '}
                  <strong>{fmtNum(item.C_m, 4)} мг/м³</strong>;
                </div>
              );
            })}
          </div>

          <p className="text-xs pt-1">
            Опасная скорость ветра u<sub>м</sub> (м/с) определяется в зависимости от v<sub>м</sub> = {fmtNum(section4.v_m, 3)} м/с и f = {fmtNum(section4.f_param, 4)} [2, п. 2.9; 1, с. 498]:
          </p>
          {section4.v_m <= 0.5 ? (
            <FormulaBlock num="5.4">
              Так как v<sub>м</sub> ≤ 0,5 м/с: &nbsp;u<sub>м</sub> = <strong>0,500 м/с</strong>
            </FormulaBlock>
          ) : section4.v_m <= 2.0 ? (
            <FormulaBlock num="5.4">
              Так как 0,5 &lt; v<sub>м</sub> ≤ 2,0 м/с: &nbsp;u<sub>м</sub> = v<sub>м</sub> = <strong>{fmtNum(section5.u_m, 3)} м/с</strong>
            </FormulaBlock>
          ) : (
            <FormulaBlock num="5.4">
              u<sub>м</sub> = v<sub>м</sub> · (1 + 0,12 · √f) = {fmtNum(section4.v_m, 3)} · (1 + 0,12 · {fmtNum(Math.sqrt(section4.f_param), 4)}) ={' '}
              {fmtNum(section4.v_m, 3)} · {fmtNum(1 + 0.12 * Math.sqrt(section4.f_param), 4)} = <strong>{fmtNum(section5.u_m, 3)} м/с</strong>
            </FormulaBlock>
          )}

          <p className="text-xs font-bold pt-1">2. Расстояние X<sub>м</sub>, на котором достигается максимальная концентрация</p>
          <FormulaBlock num="5.5">
            X<sub>м</sub> = <Frac num="5 − F" den="4" /> · d · H, &nbsp;м
          </FormulaBlock>
          {section4.v_m <= 0.5 ? (
            <FormulaBlock num="5.6">
              d = 2,48 · (1 + 0,28 · ∛f) = 2,48 · (1 + 0,28 · {fmtNum(Math.cbrt(section4.f_param), 4)}) = <strong>{fmtNum(section5.d_coef, 3)}</strong>
            </FormulaBlock>
          ) : section4.v_m <= 2.0 ? (
            <FormulaBlock num="5.6">
              d = 4,95 · (1 + 0,28 · ∛f) = 4,95 · (1 + 0,28 · {fmtNum(Math.cbrt(section4.f_param), 4)}) = <strong>{fmtNum(section5.d_coef, 3)}</strong>
            </FormulaBlock>
          ) : (
            <FormulaBlock num="5.6">
              d = 7 · √v<sub>м</sub> · (1 + 0,28 · ∛f) = 7 · {fmtNum(Math.sqrt(section4.v_m), 4)} · (1 + 0,28 · {fmtNum(Math.cbrt(section4.f_param), 4)}) ={' '}
              {fmtNum(7 * Math.sqrt(section4.v_m), 3)} · {fmtNum(1 + 0.28 * Math.cbrt(section4.f_param), 4)} = <strong>{fmtNum(section5.d_coef, 3)}</strong>
            </FormulaBlock>
          )}
          <div className="text-[11px] space-y-0.5 pl-4">
            {distinctFGroups.map((g) => (
              <div key={g.F}>
                • {g.label}: &nbsp;X<sub>м</sub> = <Frac num={<>5 − {fmtNum(g.F, 1)}</>} den="4" /> · {fmtNum(section5.d_coef, 3)} · {fmtTrim(inputs.stackHeight, 1)} ={' '}
                {fmtNum((5 - g.F) / 4, 3)} · {fmtNum(section5.d_coef * inputs.stackHeight, 2)} = <strong>{fmtNum(g.X_m, 2)} м</strong>;
              </div>
            ))}
          </div>
        </GostSheet>

        {/* ЛИСТ 14: РАЗДЕЛ 5 (5.3 — ШАГИ 3 И 4: S₁, C_x, t_y, S₂, C_y И C_действ) */}
        <GostSheet pageNum={14} docCode={docCode} testId="gost-sheet-sec5-ond86-p2">
          <p className="text-xs font-bold">
            3. Концентрация C<sub>x</sub> на расстоянии X = {fmtTrim(inputs.controlPointX, 0)} м по оси факела
          </p>
          <FormulaBlock num="5.7">
            C<sub>x</sub> = S₁ · C<sub>м</sub>, &nbsp;мг/м³
          </FormulaBlock>
          <p className="text-xs">
            Вычисляем безразмерное отношение X̄ = X / X<sub>м</sub> и коэффициент S₁ по формулам ОНД-86 [2, п. 2.13; 1, с. 498]:
          </p>
          <div className="text-[11px] space-y-1 pl-4">
            {distinctFGroups.map((g) => (
              <div key={g.F}>
                • {g.label} (X<sub>м</sub> = {fmtNum(g.X_m, 2)} м):{' '}
                X̄ = <Frac num={fmtTrim(inputs.controlPointX, 0)} den={fmtNum(g.X_m, 2)} /> = <strong>{fmtNum(g.xRatio, 3)}</strong>.{' '}
                {g.xRatio <= 1 ? (
                  <>
                    При X̄ ≤ 1: S₁ = 3·X̄⁴ − 8·X̄³ + 6·X̄² = <strong>{fmtNum(g.S1, 3)}</strong>.
                  </>
                ) : g.xRatio <= 8 ? (
                  <>
                    При 1 &lt; X̄ ≤ 8 (ф-ла 5.8): S₁ = <Frac num="1,13" den={<>0,13 · {fmtNum(g.xRatio, 3)}² + 1</>} /> ={' '}
                    <Frac num="1,13" den={fmtNum(0.13 * g.xRatio * g.xRatio + 1, 3)} /> = <strong>{fmtNum(g.S1, 3)}</strong>.
                  </>
                ) : g.F <= 1.5 ? (
                  <>
                    При X̄ &gt; 8 (F ≤ 1,5): S₁ = <Frac num={fmtNum(g.xRatio, 3)} den={<>3,58·X̄² − 35,2·X̄ + 120</>} /> = <strong>{fmtNum(g.S1, 3)}</strong>.
                  </>
                ) : (
                  <>
                    При X̄ &gt; 8 (F &gt; 1,5): S₁ = <Frac num="1" den={<>0,1·X̄² + 2,47·X̄ − 17,8</>} /> = <strong>{fmtNum(g.S1, 3)}</strong>.
                  </>
                )}
              </div>
            ))}
          </div>
          <p className="text-xs pt-0.5">Определяем осевые концентрации C<sub>x</sub> (мг/м³) при X = {fmtTrim(inputs.controlPointX, 0)} м:</p>
          <div className="text-[11px] space-y-0.5 pl-4">
            {orderedPointItems.map((item) => (
              <div key={item.id}>
                • для {pollutantGenitiveLabel(item)}: &nbsp;C<sub>x,{renderPollutantSub(item.id)}</sub> ={' '}
                {fmtNum(item.S1, 3)} · {fmtNum(item.C_m, 4)} = <strong>{fmtNum(item.C_x, 4)} мг/м³</strong>;
              </div>
            ))}
          </div>

          <p className="text-xs font-bold pt-1">
            4. Концентрация C<sub>y</sub> в точке местности (X = {fmtTrim(inputs.controlPointX, 0)} м; Y = {fmtTrim(inputs.controlPointY, 0)} м) и проверка санитарного норматива
          </p>
          <FormulaBlock num="5.9">
            C<sub>y</sub> = S₂ · C<sub>x</sub>, &nbsp;мг/м³; &nbsp;&nbsp;
            t<sub>y</sub> = <Frac num={<>u · Y²</>} den="X²" /> ={' '}
            <Frac num={<>{fmtNum(section5.u_used_for_Cy, 3)} · {fmtTrim(inputs.controlPointY, 0)}²</>} den={<>{fmtTrim(inputs.controlPointX, 0)}²</>} /> ={' '}
            <Frac num={fmtNum(section5.u_used_for_Cy * inputs.controlPointY ** 2, 1)} den={fmtSpacedInt(inputs.controlPointX ** 2, 0)} /> ={' '}
            <strong>{fmtNum(section5.t_y, 3)}</strong> &nbsp;(5.10)
          </FormulaBlock>
          <FormulaBlock num="5.11">
            S₂ = <Frac num="1" den={<>(1 + 5 · t<sub>y</sub> + 12,8 · t<sub>y</sub>² + 17 · t<sub>y</sub>³ + 45,1 · t<sub>y</sub>⁴)²</>} /> ={' '}
            <Frac
              num="1"
              den={<>(1 + {fmtNum(s2_t1, 3)} + {fmtNum(s2_t2, 3)} + {fmtNum(s2_t3, 3)} + {fmtNum(s2_t4, 3)})²</>}
            /> = <Frac num="1" den={<>({fmtNum(s2_sum, 3)})²</>} /> = <Frac num="1" den={fmtNum(s2_sumSq, 3)} /> = <strong>{fmtNum(section5.S2, 3)}</strong>
          </FormulaBlock>

          <p className="text-xs">Вычисляем концентрацию C<sub>y</sub> в заданной точке и полную действительную концентрацию C<sub>действ, i</sub> = C<sub>y, i</sub> + C<sub>ф, i</sub> [1, с. 499]:</p>
          <div className="text-[11px] space-y-0.5 pl-4">
            {orderedPointItems.map((item) => (
              <div key={item.id}>
                • для {pollutantGenitiveLabel(item)}:{' '}
                C<sub>y,{renderPollutantSub(item.id)}</sub> = {fmtNum(section5.S2, 3)} · {fmtNum(item.C_x, 4)} = <strong>{fmtNum(item.C_y, 4)} мг/м³</strong>;{' '}
                C<sub>действ,{renderPollutantSub(item.id)}</sub> = {fmtNum(item.C_y, 4)} + {fmtNum(item.cBackground, 4)} ={' '}
                <strong>{fmtNum(item.C_actual, 4)} мг/м³</strong>{' '}
                {item.isPointCompliant ? '<' : '>'} ПДК<sub>мр</sub> = {fmtTrim(item.pdkMr, 3)} мг/м³ ({item.isPointCompliant ? 'условие выполняется' : 'превышение ПДК'});
              </div>
            ))}
          </div>
        </GostSheet>

        {/* ЛИСТ 15: РАЗДЕЛ 5 — ТАБЛИЦА 5.3, ВЫВОД И РИСУНКИ 5.2, 5.3 */}
        <GostSheet pageNum={15} docCode={docCode} testId="gost-sheet-sec5-ond86">
          <p className="text-xs font-semibold">
            Таблица 5.3 — Результаты расчёта приземных концентраций в точке (X = {fmtTrim(inputs.controlPointX, 0)} м; Y = {fmtTrim(inputs.controlPointY, 0)} м) по всем веществам
          </p>
          <table className="w-full table-fixed border-collapse border border-black text-[9.5px]">
            <colgroup>
              <col style={{ width: '17%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '10%' }} />
            </colgroup>
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-black px-1 py-1 text-left">Вещество</th>
                <th className="border border-black px-1 py-1 text-center">Cм, мг/м³</th>
                <th className="border border-black px-1 py-1 text-center">Xм, м</th>
                <th className="border border-black px-1 py-1 text-center">Cx, мг/м³</th>
                <th className="border border-black px-1 py-1 text-center">Cy, мг/м³</th>
                <th className="border border-black px-1 py-1 text-center">Cф, мг/м³</th>
                <th className="border border-black px-1 py-1 text-center">Cдейств</th>
                <th className="border border-black px-1 py-1 text-center">ПДКмр</th>
                <th className="border border-black px-1 py-1 text-center">Доля ПДК</th>
              </tr>
            </thead>
            <tbody>
              {section5.pointConcentrations.map((row) => (
                <tr key={row.id} className={row.isDominant ? 'bg-blue-50 font-semibold' : ''}>
                  <td className="border border-black px-1 py-0.5">{row.formula}</td>
                  <td className="border border-black px-1 py-0.5 text-center whitespace-nowrap">{fmtNum(row.C_m, 4)}</td>
                  <td className="border border-black px-1 py-0.5 text-center whitespace-nowrap">{fmtNum(row.X_m, 1)}</td>
                  <td className="border border-black px-1 py-0.5 text-center whitespace-nowrap">{fmtNum(row.C_x, 4)}</td>
                  <td className="border border-black px-1 py-0.5 text-center whitespace-nowrap">{fmtNum(row.C_y, 4)}</td>
                  <td className="border border-black px-1 py-0.5 text-center whitespace-nowrap">{fmtNum(row.cBackground, 4)}</td>
                  <td className="border border-black px-1 py-0.5 text-center whitespace-nowrap">{fmtNum(row.C_actual, 4)}</td>
                  <td className="border border-black px-1 py-0.5 text-center whitespace-nowrap">{fmtTrim(row.pdkMr, 3)}</td>
                  <td className="border border-black px-1 py-0.5 text-center whitespace-nowrap">{fmtNum(row.pdkRatioPercent, 1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>

          <p className="text-xs text-justify indent-7">
            <strong>Вывод:</strong> в заданной расчётной точке местности ({fmtTrim(inputs.controlPointX, 0)}; {fmtTrim(inputs.controlPointY, 0)}) м{' '}
            {allPointCompliant
              ? 'приземные концентрации всех выбрасываемых веществ и доминирующей группы суммации (NO₂ + SO₂) с учётом фонового загрязнения ниже ПДКмр (Cдейств ≤ ПДКмр), что подтверждает экологическую безопасность работы проектируемой котельной.'
              : `отмечено превышение ПДКмр; ориентировочная безопасная высота трубы составляет Hрек ≥ ${section5.recommendedH} м.`}
          </p>

          <ReportFigure svg={axialSvg} caption="Рисунок 5.2 — Осевой профиль приземных концентраций Cx(x) по ОНД-86" />
          <ReportFigure svg={transPlanSvg} caption="Рисунок 5.3 — Ситуационный план источника и поперечный профиль Cy(y)" />
        </GostSheet>

        {/* ЛИСТ 16: РАЗДЕЛ 6 — ЭКОНОМИЧЕСКИЙ УЩЕРБ */}
        <GostSheet pageNum={16} docCode={docCode} testId="gost-sheet-sec6">
          <h2 className="font-bold text-sm uppercase">
            6 РАСЧЕТ ЭКОНОМИЧЕСКОГО УЩЕРБА ОТ ЗАГРЯЗНЕНИЯ АТМОСФЕРНОГО ВОЗДУХА ВЫБРОСАМИ ПРОЕКТИРУЕМОГО ОБЪЕКТА
          </h2>
          <h3 className="font-bold text-xs">
            6.1 Определение возможного ущерба народному хозяйству. Расчет возможного количества налогов и штрафов
          </h3>
          <p className="text-xs text-justify indent-7">
            Расчёт экономического ущерба от загрязнения атмосферы выполняется по методике Б. М. Хрусталёва [1, с. 486–489].
            Предварительно определяются температурная поправка φ и безразмерный коэффициент характера рассеивания f<sub>ущ</sub>:
          </p>
          <FormulaBlock num="6.1">
            φ = 1 + <Frac num="Δt" den="75" /> = 1 + <Frac num={fmtNum(section4.deltaT, 1)} den="75" /> = <strong>{fmtNum(section6.phi, 3)}</strong>; &nbsp;
            f<sub>ущ</sub> = <Frac num="100" den="100 + φ · H" /> = <Frac num="100" den={<>100 + {fmtNum(section6.phi, 3)} · {fmtTrim(inputs.stackHeight, 1)}</>} /> ={' '}
            <Frac num="100" den={fmtNum(100 + section6.phi * inputs.stackHeight, 2)} /> = <strong>{fmtNum(section6.fDamage, 4)}</strong>
          </FormulaBlock>
          <LegendList
            items={[
              <>γ = {fmtNum(section6.gamma, 2)} у.е./усл.т — константа удельного ущерба; δ = {fmtNum(section6.delta, 2)} — коэффициент относительной опасности загрязнения территории ({section6.zoneName});</>,
              <>f<sub>тв</sub> = {fmtNum(section6.fSolid, 4)}, f<sub>газ</sub> = {fmtNum(section6.fGas, 4)} — коэффициенты рассеивания для твёрдых и газообразных примесей;</>,
              <>A<sub>i</sub> — показатель относительной агрессивности i-го вещества, усл.т/т; n<sub>i</sub> — ставка налога, у.е./т; k<sub>ш</sub> = {fmtTrim(section6.penaltyMultiplier, 0)} — кратность штрафа за превышение НДВ.</>,
            ]}
          />
          <FormulaBlock num="6.2">
            M<sub>прив.без</sub> = ∑ (M&apos;<sub>без оч., i</sub> · A<sub>i</sub>) ={' '}
            {section6.rows.map((r) => `${fmtNum(r.M_tpy_noCleanup, 2)} · ${fmtNum(r.Ai, 1)}`).join(' + ')} ={' '}
            <strong>{fmtNum(section6.totalReducedMass_noCleanup, 2)} усл.т/год</strong>
          </FormulaBlock>
          <FormulaBlock num="6.3">
            У<sub>в</sub> = ∑ (γ · δ · f<sub>i</sub> · M&apos;<sub>без оч., i</sub> · A<sub>i</sub>) = <strong>{fmtNum(section6.sumDamage_noCleanup, 2)} у.е./год</strong>; &nbsp;
            У<sub>н.без</sub> = <strong>{fmtNum(section6.sumTaxes_noCleanup, 2)} у.е./год</strong>; &nbsp;
            У<sub>ш.без</sub> = <strong>{fmtNum(section6.sumFines_noCleanup, 2)} у.е./год</strong>
          </FormulaBlock>
          <FormulaBlock num="6.4">
            У<sub>в.полн</sub> = У<sub>в</sub> + У<sub>н.без</sub> + У<sub>ш.без</sub> = {fmtNum(section6.sumDamage_noCleanup, 2)} + {fmtNum(section6.sumTaxes_noCleanup, 2)} + {fmtNum(section6.sumFines_noCleanup, 2)} ={' '}
            <strong>{fmtNum(section6.sumTotalDamage_noCleanup, 2)} у.е./год</strong>
          </FormulaBlock>

          <h3 className="font-bold text-xs pt-0.5">
            6.2 Определение фактического ущерба народному хозяйству с учетом природоохранных мероприятий
          </h3>
          <FormulaBlock num="6.5">
            M<sub>прив.ф</sub> = ∑ (M&apos;<sub>факт, i</sub> · A<sub>i</sub>) ={' '}
            {section6.rows.map((r) => `${fmtNum(r.M_tpy_actual, 2)} · ${fmtNum(r.Ai, 1)}`).join(' + ')} ={' '}
            <strong>{fmtNum(section6.totalReducedMass_actual, 2)} усл.т/год</strong>
          </FormulaBlock>
          <FormulaBlock num="6.6">
            У<sub>ф</sub> = <strong>{fmtNum(section6.sumDamage_actual, 2)} у.е./год</strong>; &nbsp;
            У<sub>н</sub> = <strong>{fmtNum(section6.sumTaxes_actual, 2)} у.е./год</strong>; &nbsp;
            У<sub>ш</sub> = <strong>{fmtNum(section6.sumFines_actual, 2)} у.е./год</strong>; &nbsp;
            У<sub>ф.полн</sub> = <strong>{fmtNum(section6.sumTotalDamage_actual, 2)} у.е./год</strong>
          </FormulaBlock>
          <FormulaBlock num="6.7">
            У<sub>пред</sub> = У<sub>в.полн</sub> − У<sub>ф.полн</sub> ={' '}
            {fmtNum(section6.sumTotalDamage_noCleanup, 2)} − {fmtNum(section6.sumTotalDamage_actual, 2)} ={' '}
            <strong>{fmtNum(section6.preventedDamage, 2)} у.е./год</strong>
          </FormulaBlock>

          <p className="text-xs font-semibold">Таблица 6.1 — Расчёт экономического ущерба, налога и штрафов (у.е./год)</p>
          <table className="w-full table-fixed border-collapse border border-black text-[9.5px]">
            <colgroup>
              <col style={{ width: '13%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '12%' }} />
            </colgroup>
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-black px-1 py-1 text-left">Вещество</th>
                <th className="border border-black px-1 py-1 text-center">Ai</th>
                <th className="border border-black px-1 py-1 text-center">M&apos;без оч.</th>
                <th className="border border-black px-1 py-1 text-center">M&apos;факт</th>
                <th className="border border-black px-1 py-1 text-center">Ув, у.е./г</th>
                <th className="border border-black px-1 py-1 text-center">Уф, у.е./г</th>
                <th className="border border-black px-1 py-1 text-center">Налог Ун</th>
                <th className="border border-black px-1 py-1 text-center">Штраф Уш</th>
                <th className="border border-black px-1 py-1 text-center">Полн. Уф.полн</th>
              </tr>
            </thead>
            <tbody>
              {section6.rows.map((r) => (
                <tr key={r.id}>
                  <td className="border border-black px-1 py-1">{r.formula}</td>
                  <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(r.Ai, 1)}</td>
                  <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(r.M_tpy_noCleanup, 2)}</td>
                  <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(r.M_tpy_actual, 2)}</td>
                  <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(r.damage_noCleanup, 1)}</td>
                  <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(r.damage_actual, 1)}</td>
                  <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(r.tax_actual, 1)}</td>
                  <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(r.fine_actual, 1)}</td>
                  <td className="border border-black px-1 py-1 text-center font-semibold whitespace-nowrap">{fmtNum(r.totalDamage_actual, 1)}</td>
                </tr>
              ))}
              <tr className="bg-gray-50 font-bold">
                <td className="border border-black px-1 py-1" colSpan={4}>Итого по котельной</td>
                <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(section6.sumDamage_noCleanup, 1)}</td>
                <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(section6.sumDamage_actual, 1)}</td>
                <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(section6.sumTaxes_actual, 1)}</td>
                <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(section6.sumFines_actual, 1)}</td>
                <td className="border border-black px-1 py-1 text-center whitespace-nowrap">{fmtNum(section6.sumTotalDamage_actual, 1)}</td>
              </tr>
            </tbody>
          </table>
        </GostSheet>

        {/* ЛИСТ 17: РАЗДЕЛ 7 — ЭКОНОМИЧЕСКИЙ ЭФФЕКТ */}
        <GostSheet pageNum={17} docCode={docCode} testId="gost-sheet-sec7">
          <h2 className="font-bold text-sm uppercase">7 РАСЧЕТ ЭКОНОМИЧЕСКОГО ЭФФЕКТА ОТ ПРИРОДООХРАННЫХ МЕРОПРИЯТИЙ</h2>
          <p className="text-xs text-justify indent-7">
            Годовые эксплуатационные затраты на содержание и эксплуатацию газоочистного оборудования ({collector.name})
            определяются согласно [1, с. 490] с учётом затрат на электроэнергию, амортизацию и текущий ремонт:
          </p>
          <FormulaBlock num="7.1">
            N<sub>у</sub> = <Frac num={<>L<sub>д</sub> · ΔP · k</>} den="1000" /> ={' '}
            <Frac num={<>{fmtNum(section4.L_d, 3)} · {fmtTrim(collector.deltaP, 0)} · {fmtNum(section7.kFanReserve, 2)}</>} den="1000" /> ={' '}
            <strong>{fmtNum(section7.N_u_kW, 2)} кВт</strong>; &nbsp;
            N<sub>г</sub> = N<sub>у</sub> · τ = {fmtNum(section7.N_u_kW, 2)} · {fmtTrim(inputs.operatingHours, 0)} ={' '}
            <strong>{fmtSpacedInt(section7.N_g_kWh, 0)} кВт·ч/год</strong>
          </FormulaBlock>
          <FormulaBlock num="7.2">
            З<sub>э</sub> = N<sub>г</sub> · С<sub>э</sub> = {fmtSpacedInt(section7.N_g_kWh, 0)} · {fmtNum(section7.electricityPrice, 3)} ={' '}
            <strong>{fmtNum(section7.Z_e, 2)} у.е./год</strong>
          </FormulaBlock>
          <FormulaBlock num="7.3">
            З<sub>а</sub> = α<sub>а</sub> · З<sub>кап</sub> = {fmtNum(section7.amortizationRate, 3)} · {fmtTrim(section7.Z_cap, 0)} = <strong>{fmtNum(section7.Z_a, 2)} у.е./год</strong>; &nbsp;
            З<sub>р</sub> = α<sub>р</sub> · З<sub>кап</sub> = {fmtNum(section7.repairRate, 4)} · {fmtTrim(section7.Z_cap, 0)} = <strong>{fmtNum(section7.Z_r, 2)} у.е./год</strong>
          </FormulaBlock>
          <FormulaBlock num="7.4">
            З<sub>тек</sub> = З<sub>э</sub> + З<sub>а</sub> + З<sub>р</sub> = {fmtNum(section7.Z_e, 2)} + {fmtNum(section7.Z_a, 2)} + {fmtNum(section7.Z_r, 2)} ={' '}
            <strong>{fmtNum(section7.Z_tek, 2)} у.е./год</strong>
          </FormulaBlock>
          <LegendList
            items={[
              <>ΔP = {fmtTrim(collector.deltaP, 0)} Па — гидравлическое сопротивление газоочистки; k = {fmtNum(section7.kFanReserve, 2)} — коэффициент запаса;</>,
              <>С<sub>э</sub> = {fmtNum(section7.electricityPrice, 3)} у.е./(кВт·ч) — тариф на электроэнергию; З<sub>кап</sub> = {fmtTrim(section7.Z_cap, 0)} у.е. — капиталовложения;</>,
              <>α<sub>а</sub> = {fmtNum(section7.amortizationRate, 3)}, α<sub>р</sub> = {fmtNum(section7.repairRate, 4)}, k<sub>н</sub> = {fmtNum(section7.normEfficiency, 2)} — нормы амортизации, ремонта и эффективности.</>,
            ]}
          />
          <FormulaBlock num="7.5">
            Э<sub>о</sub> = У<sub>пред</sub> − З<sub>тек</sub> = {fmtNum(section6.preventedDamage, 2)} − {fmtNum(section7.Z_tek, 2)} ={' '}
            <strong>{fmtNum(section7.E_o, 2)} у.е./год</strong>; &nbsp;
            Э<sub>х</sub> = Э<sub>о</sub> − k<sub>н</sub> · З<sub>кап</sub> = {fmtNum(section7.E_o, 2)} − {fmtNum(section7.normEfficiency, 2)} · {fmtTrim(section7.Z_cap, 0)} ={' '}
            <strong>{fmtNum(section7.E_h, 2)} у.е./год</strong>
            {section7.paybackYears !== null && (
              <>
                ; &nbsp;T<sub>ок</sub> = <Frac num={<>З<sub>кап</sub></>} den={<>Э<sub>о</sub></>} /> = <strong>{fmtNum(section7.paybackYears, 2)} лет</strong>
              </>
            )}
          </FormulaBlock>

          <p className="text-xs font-semibold">Таблица 7.1 — Технико-экономические показатели принятого газоочистного оборудования</p>
          <table className="w-full table-fixed border-collapse border border-black text-[10px]">
            <colgroup>
              <col style={{ width: '50%' }} />
              <col style={{ width: '14%' }} />
              <col style={{ width: '20%' }} />
              <col style={{ width: '16%' }} />
            </colgroup>
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-black px-1.5 py-1 text-left">Наименование показателя</th>
                <th className="border border-black px-1.5 py-1 text-center">Обозначение</th>
                <th className="border border-black px-1.5 py-1 text-center">Значение</th>
                <th className="border border-black px-1.5 py-1 text-center">Ед. изм.</th>
              </tr>
            </thead>
            <tbody>
              {[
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
              ].map(([name, sym, val, unit]) => (
                <tr key={name} className={sym === 'Эх' ? 'bg-blue-50 font-bold' : ''}>
                  <td className="border border-black px-1.5 py-0.5">{name}</td>
                  <td className="border border-black px-1.5 py-0.5 text-center whitespace-nowrap">{sym}</td>
                  <td className="border border-black px-1.5 py-0.5 text-center font-semibold whitespace-nowrap">{val}</td>
                  <td className="border border-black px-1.5 py-0.5 text-center whitespace-nowrap">{unit}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <ReportFigure svg={econSvg} caption="Рисунок 7.1 — Эколого-экономические показатели принятого проекта (ущерб, затраты и эффект Эх)" />
        </GostSheet>

        {/* ЛИСТ 18: ЗАКЛЮЧЕНИЕ И СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ */}
        <GostSheet pageNum={18} docCode={docCode} testId="gost-sheet-conclusion">
          <h2 className="text-center font-bold text-sm uppercase">ЗАКЛЮЧЕНИЕ</h2>
          <div className="text-xs space-y-2 text-justify">
            <p className="indent-7">
              1. Для проектируемой котельной в г. {city.name} при сжигании топлива «{fuel.name}» с годовым расходом{' '}
              {fmtTrim(inputs.fuelAnnual, 2)} {fuelUnitAnnual} и принятом газоочистном аппарате «{collector.name}»
              (η<sub>з</sub> = {fmtNum(collector.etaAsh * 100, 1)}%) суммарный валовый выброс загрязняющих веществ снижен с{' '}
              {fmtNum(section3.totalM_noCleanup_tpy, 2)} т/год до {fmtNum(section3.totalM_tpy, 2)} т/год.
            </p>
            <p className="indent-7">
              2. Объёмный расход дымовых газов составил L<sub>д</sub> = {fmtNum(section4.L_d, 3)} м³/с (годовой объём
              L<sub>д.год</sub> = {fmtSpacedInt(section4.L_d_annual, 0)} м³/год), диаметр устья трубы D ={' '}
              {fmtNum(section4.D_stack, 3)} м при высоте H = {fmtTrim(inputs.stackHeight, 1)} м. Ведущим фактором
              загрязнения атмосферного воздуха принята позиция: {section4.dominant.name} ({section4.dominant.formula}) с
              Π<sub>max</sub> = {fmtSpacedInt(section4.dominant.Pi, 0)} м³/с.
            </p>
            <p className="indent-7">
              3. Категория опасности предприятия КОП = {fmtNum(section5.KOP, 2)} ({section5.hazardCategory} категория),
              базовая санитарно-защитная зона l₀ = {section5.l0} м. С учётом противоположного откладывания розы ветров
              максимальный размер СЗЗ составляет {fmtNum(section5.szzMax, 1)} м (румб {bestSzzRhomb.label}, от ветра{' '}
              {bestSzzRhomb.windSourceLabel} {fmtNum(bestSzzRhomb.P_percent, 1)}%).
            </p>
            <p className="indent-7">
              4. По методике ОНД-86 максимальная приземная концентрация на расстоянии X<sub>м</sub> ={' '}
              {fmtNum(section5.X_m, 1)} м составляет C<sub>м</sub> + C<sub>ф</sub> = {fmtNum(section5.C_m_withBg, 4)} мг/м³
              (ПДК<sub>мр</sub> = {fmtTrim(section4.dominant.pdkMr, 3)} мг/м³). В контрольной точке (
              {fmtTrim(inputs.controlPointX, 0)}; {fmtTrim(inputs.controlPointY, 0)}) м расчётная концентрация равна
              C<sub>действ</sub> = {fmtNum(section5.C_actual, 4)} мг/м³ ({fmtNum(section5.pdkRatioPercent, 1)}% от ПДК<sub>мр</sub>).
            </p>
            <p className="indent-7">
              5. Предотвращённый экономический ущерб от газоочистных мероприятий составляет У<sub>пред</sub> ={' '}
              {fmtNum(section6.preventedDamage, 1)} у.е./год при эксплуатационных затратах З<sub>тек</sub> ={' '}
              {fmtNum(section7.Z_tek, 1)} у.е./год и капитальных вложениях З<sub>кап</sub> = {fmtTrim(section7.Z_cap, 0)} у.е.
              Хозрасчётный экономический эффект равен Э<sub>х</sub> = {fmtNum(section7.E_h, 1)} у.е./год (
              {section7.isEconomicallyEffective ? 'мероприятие экономически эффективно' : 'требуется оптимизация параметров'}).
            </p>
          </div>

          <h2 className="text-center font-bold text-sm uppercase pt-4">СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ</h2>
          <ol className="text-xs space-y-1.5 list-decimal pl-6">
            <li>
              Хрусталёв Б. М. Теплоснабжение и вентиляция. Курсовое и дипломное проектирование : учебное пособие /
              Б. М. Хрусталёв, Ю. Я. Кувшинов, В. М. Копко. — М. : Изд-во АСВ, 2008. — 784 с. (Глава VI, с. 475–492).
            </li>
            <li>
              ОНД-86. Методика расчёта концентраций в атмосферном воздухе вредных веществ, содержащихся в
              выбросах предприятий. — Л. : Гидрометеоиздат, 1987. — 94 с.
            </li>
            <li>
              СНиП II-33-75 / СНиП 23-01-99*. Строительная климатология. — М. : Госстрой России, 2003. — 74 с.
            </li>
            <li>
              СанПиН. Санитарно-защитные зоны и санитарная классификация предприятий, сооружений и иных объектов.
            </li>
            <li>
              ГОСТ 2.105-95. Единая система конструкторской документации. Общие требования к текстовым документам.
            </li>
          </ol>
        </GostSheet>

        {/* ЛИСТ 19 (ПРИЛОЖЕНИЕ А): ГРАФИЧЕСКАЯ ЧАСТЬ — ЛИСТ А3 ЕСКД (420×297 мм) */}
        <GostSheet pageFormat="a3-landscape" testId="gost-sheet-appendix-a3">
          <p className="no-print text-xs font-bold uppercase tracking-wide text-slate-700">
            ПРИЛОЖЕНИЕ А — Графическая часть курсовой работы (Формат А3, 420×297 мм, ЕСКД)
          </p>
          <img
            src={a3SheetDataUri}
            alt="Приложение А — Лист А3 графической части курсовой работы"
            className="w-full h-auto border border-gray-300 bg-white block"
          />
        </GostSheet>
      </div>
    </div>
  );
};
