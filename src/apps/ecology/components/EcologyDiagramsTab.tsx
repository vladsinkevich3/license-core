/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Вкладка 6: Сводная галерея векторных схем и инженерных графиков на белом фоне с экспортом SVG / PNG
 */

import React, { useMemo } from 'react';
import { LineChart, FileSpreadsheet, Layers, Download } from 'lucide-react';
import { FullCourseworkCalculation } from '../logic/calculations';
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
import { SvgDiagramFrame } from './SvgDiagramFrame';
import { exportSvgToDwg } from '../export/dwgExport';

interface EcologyDiagramsTabProps {
  calc: FullCourseworkCalculation;
  onExportExcel: () => void;
}

export const EcologyDiagramsTab: React.FC<EcologyDiagramsTabProps> = ({
  calc,
  onExportExcel,
}) => {
  const a3SheetSvg = useMemo(() => generateA3CourseworkSheetSvg(calc, 'light'), [calc]);
  const windOnlySvg = useMemo(() => generateWindRoseOnlySvg(calc, 'light'), [calc]);
  const roseSzzSvg = useMemo(() => generateWindRoseSzzSvg(calc, 'light'), [calc]);
  const processSvg = useMemo(() => generateBoilerProcessSvg(calc, 'light'), [calc]);
  const kNo2Svg = useMemo(() => generateKNo2ChartSvg(calc, 'light'), [calc]);
  const axialSvg = useMemo(() => generateDispersionProfileSvg(calc, 'light'), [calc]);
  const transSvg = useMemo(() => generateTransversePlanSvg(calc, 'light'), [calc]);
  const econSvg = useMemo(() => generateEconomicsChartSvg(calc, 'light'), [calc]);

  return (
    <div className="space-y-6">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <LineChart className="w-5 h-5 text-sky-400" />
            <span>Графическая часть курсовой работы (Лист А3 ЕСКД + 7 чертежей и графиков)</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Все схемы выполнены на чистом белом фоне в стандарте ЕСКД, экспортируются в AutoCAD (.dwg), SVG, PNG и встраиваются в Word/PDF.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
          <button
            type="button"
            onClick={() => exportSvgToDwg(a3SheetSvg, `Лист_А3_${calc.city.id}_${calc.cipher.wallCode}.dwg`, 420)}
            className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Лист А3 (.dwg)</span>
          </button>
          <button
            type="button"
            onClick={onExportExcel}
            className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Таблица расчёта в Excel</span>
          </button>
        </div>
      </div>

      {/* Сводный чертёж Лист А3 (420×297 мм, ЕСКД) */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400 px-1">
          <Layers className="w-4 h-4" />
          <span>Сводный графический лист курсовой работы — Формат А3 (420×297 мм)</span>
        </div>
        <SvgDiagramFrame
          title="Лист 1 (Формат А3). Экологическое обоснование проектируемого промышленного объекта"
          subtitle={`г. ${calc.city.name} · ${calc.fuel.mark} · КОП = ${calc.section5.KOP.toFixed(1)} (${calc.section5.hazardCategory} кат.) · СЗЗ max = ${calc.section5.szzMax.toFixed(0)} м · Cм = ${calc.section5.C_m.toFixed(4)} мг/м³`}
          svg={a3SheetSvg}
          fileName={`a3_sheet_${calc.city.id}`}
          pngWidth={1680}
          pngHeight={1188}
          dwgWidthMm={420}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <SvgDiagramFrame
          title="Рис. 1. Роза ветров района строительства (Pветра, %)"
          subtitle={`г. ${calc.city.name} · Показывает, откуда дует ветер (сумма = ${calc.windRoseSum.toFixed(1)}%)`}
          svg={windOnlySvg}
          fileName={`ris1_wind_rose_${calc.city.id}`}
        />

        <SvgDiagramFrame
          title="Рис. 2. Границы СЗЗ по противоположным румбам"
          subtitle={`Категория ${calc.section5.hazardCategory} · Базовая l₀ = ${calc.section5.l0} м · Макс. СЗЗ = ${calc.section5.szzMax.toFixed(0)} м`}
          svg={roseSzzSvg}
          fileName={`ris2_szz_contour_${calc.city.id}`}
        />

        <SvgDiagramFrame
          title="Рис. 3. Принципиальная схема газоочистки котельной"
          subtitle={`${calc.fuel.mark} · ${calc.collector.shortName} (ηз = ${(calc.collector.etaAsh * 100).toFixed(0)}%) · Труба H = ${calc.inputs.stackHeight} м`}
          svg={processSvg}
          fileName={`ris3_boiler_process_${calc.city.id}`}
        />

        <SvgDiagramFrame
          title="Рис. 4. Кривые удельного выделения NO₂ (рис. 6.2 Хрусталёва)"
          subtitle={`Qp = ${calc.section3.Q_p_MW.toFixed(2)} МВт → K_NO₂ = ${calc.section3.K_NO2.toFixed(3)} кг/ГДж`}
          svg={kNo2Svg}
          fileName={`ris4_k_no2_chart_${calc.city.id}`}
        />

        <SvgDiagramFrame
          title="Рис. 5. Осевой профиль рассеивания Cx(x) по ОНД-86"
          subtitle={`Xм = ${calc.section5.X_m.toFixed(1)} м · Cм+Cф = ${calc.section5.C_m_withBg.toFixed(4)} мг/м³`}
          svg={axialSvg}
          fileName={`ris5_ond86_axial_${calc.city.id}`}
        />

        <SvgDiagramFrame
          title="Рис. 6. Ситуационный план и поперечный профиль Cy(y)"
          subtitle={`Контрольная точка (${calc.inputs.controlPointX}; ${calc.inputs.controlPointY}) · Cдейств = ${calc.section5.C_actual.toFixed(4)} мг/м³`}
          svg={transSvg}
          fileName={`ris6_ond86_plan_cy_${calc.city.id}`}
        />

        <SvgDiagramFrame
          title="Рис. 7. Эколого-экономические показатели принятого проекта (разд. 6–7)"
          subtitle={`Упред = ${calc.section6.preventedDamage.toFixed(1)} · Зтек = ${calc.section7.Z_tek.toFixed(1)} · Эх = ${calc.section7.E_h.toFixed(1)} у.е./год`}
          svg={econSvg}
          fileName={`ris7_economics_${calc.city.id}`}
        />
      </div>
    </div>
  );
};
