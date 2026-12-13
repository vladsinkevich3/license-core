/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Раздел 5: Анализ влияния проектируемого объекта на состояние ОС (5.1 КОП, 5.2 СЗЗ по противоположным румбам, 5.3 ОНД-86)
 */

import React, { useMemo } from 'react';
import { Compass, CheckCircle2, AlertTriangle, Sliders } from 'lucide-react';
import { FullCourseworkCalculation } from '../logic/calculations';
import { DecodedCipher } from '../logic/decodeCipher';
import {
  generateDispersionProfileSvg,
  generateTransversePlanSvg,
  generateWindRoseOnlySvg,
  generateWindRoseSzzSvg,
} from './EcologyDiagrams';
import { SvgDiagramFrame } from './SvgDiagramFrame';
import { NumericInput } from './NumericInput';

interface DispersionSzzCalculatorProps {
  calc: FullCourseworkCalculation;
  cipher: DecodedCipher;
  onChangeCipher: (next: DecodedCipher) => void;
  onOpenOverridesEditor: () => void;
  isCipherLicensed: boolean;
  isCipherLocked?: boolean;
}

export const DispersionSzzCalculator: React.FC<DispersionSzzCalculatorProps> = ({
  calc,
  cipher,
  onChangeCipher,
  onOpenOverridesEditor,
  isCipherLicensed,
  isCipherLocked = false,
}) => {
  const { section5, section4, inputs, city } = calc;

  const windOnlySvg = useMemo(() => generateWindRoseOnlySvg(calc, 'light'), [calc]);
  const windRoseSzzSvg = useMemo(() => generateWindRoseSzzSvg(calc, 'light'), [calc]);
  const axialSvg = useMemo(() => generateDispersionProfileSvg(calc, 'light'), [calc]);
  const transSvg = useMemo(() => generateTransversePlanSvg(calc, 'light'), [calc]);

  const patchControlPoint = (patch: {
    controlPointX?: number;
    controlPointY?: number;
    windSpeedMode?: 'u_m' | 'u_avg';
  }) => {
    if (!isCipherLicensed || isCipherLocked) return;
    onChangeCipher({
      ...cipher,
      overrides: { ...(cipher.overrides || {}), ...patch },
    });
  };

  return (
    <div className="space-y-6">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Compass className="w-5 h-5 text-emerald-400" />
            <span>5. Анализ влияния проектируемого объекта на состояние окружающей среды (5.1–5.3)</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            5.1 КОП · 5.2 СЗЗ по противоположным румбам · 5.3 Рассеивание по ОНД-86 для «{section4.dominant.formula}» (г. {city.name}, A = {city.A})
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenOverridesEditor}
          className="px-3.5 py-2 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/40 text-xs font-semibold flex items-center gap-1.5 self-start sm:self-center cursor-pointer"
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Параметры ОНД-86</span>
        </button>
      </div>

      {/* КОП, Категория опасности, СЗЗ и ОНД-86 карточки */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400">5.1 Показатель КОП</div>
          <div className="text-xl font-bold font-mono text-white mt-1">
            {section5.KOP.toFixed(1)}
          </div>
          <div className="text-[11px] text-sky-400 mt-1 font-semibold">
            Категория опасности: {section5.hazardCategory} (l₀ = {section5.l0} м)
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400">5.2 Макс. СЗЗ (против. румб)</div>
          <div className="text-xl font-bold font-mono text-emerald-400 mt-1">
            {section5.szzMax.toFixed(0)} <span className="text-xs font-normal text-slate-400">м</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Опасная скорость ветра uм = {section5.u_m.toFixed(2)} м/с
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400">5.3 Максимум факела (Xм / Cм+Cф)</div>
          <div className="text-xl font-bold font-mono text-amber-300 mt-1">
            {section5.X_m.toFixed(1)} м
          </div>
          <div
            className={`text-[11px] mt-1 font-mono font-semibold ${
              section5.isCmCompliant ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            Cм+Cф = {section5.C_m_withBg.toFixed(4)} {section5.isCmCompliant ? '≤' : '>'} ПДК ({section4.dominant.pdkMr})
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400">В контрольной точке ({inputs.controlPointX}; {inputs.controlPointY})</div>
          <div
            className={`text-xl font-bold font-mono mt-1 ${
              section5.isPointCompliant ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {section5.C_actual.toFixed(4)}{' '}
            <span className="text-xs font-normal text-slate-400">мг/м³</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1 font-mono">
            {section5.pdkRatioPercent.toFixed(1)}% от ПДКмр ({section4.dominant.pdkMr})
          </div>
        </div>
      </div>

      {/* Интерактивная панель контрольной точки и подробные формулы ОНД-86 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-white">Настройка контрольной точки</h3>
          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <label className="text-slate-400 block">Продольная координата X, м</label>
              <NumericInput
                value={inputs.controlPointX}
                min={10}
                max={20000}
                disabled={!isCipherLicensed || isCipherLocked}
                onChange={(v) => v !== undefined && patchControlPoint({ controlPointX: v })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="text-slate-400 block">Поперечное смещение Y, м</label>
              <NumericInput
                value={inputs.controlPointY}
                min={0}
                max={5000}
                disabled={!isCipherLicensed || isCipherLocked}
                onChange={(v) => v !== undefined && patchControlPoint({ controlPointY: v })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="text-slate-400 block">Скорость ветра для расчёта ty и S₂</label>
              <div className="grid grid-cols-2 gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
                <button
                  type="button"
                  disabled={!isCipherLicensed || isCipherLocked}
                  onClick={() => patchControlPoint({ windSpeedMode: 'u_m' })}
                  className={`py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${
                    inputs.windSpeedMode === 'u_m'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Опасная uм ({section5.u_m.toFixed(2)})
                </button>
                <button
                  type="button"
                  disabled={!isCipherLicensed || isCipherLocked}
                  onClick={() => patchControlPoint({ windSpeedMode: 'u_avg' })}
                  className={`py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${
                    inputs.windSpeedMode === 'u_avg'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Средняя uср ({city.u_avg.toFixed(2)})
                </button>
              </div>
            </div>
          </div>

          <div
            className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
              section5.isPointCompliant
                ? 'bg-emerald-950/40 border-emerald-700/50 text-emerald-200'
                : 'bg-rose-950/40 border-rose-700/50 text-rose-200'
            }`}
          >
            {section5.isPointCompliant ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            )}
            <span>
              {section5.isPointCompliant
                ? `Условие ОНД-86 выполнено: Cдейств = ${section5.C_actual.toFixed(4)} ≤ ПДКмр = ${section4.dominant.pdkMr} мг/м³.`
                : `Превышение ПДКмр! Рекомендуемая высота трубы H ≥ ${section5.recommendedH} м.`}
            </span>
          </div>
        </div>

        <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3 text-xs">
          <h3 className="text-sm font-bold text-white border-b border-slate-800 pb-2">
            5.3 Подробный пошаговый расчёт рассеивания по методике ОНД-86
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-slate-300 leading-relaxed">
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-1.5">
              <div className="text-sky-300 font-sans font-semibold">1. Координаты максимума Xм и Cм:</div>
              <div>
                uм = {section4.v_m > 2 ? 'vм·(1 + 0,12·√f)' : 'vм'} = <b className="text-white">{section5.u_m.toFixed(3)} м/с</b>
              </div>
              <div>
                d = {section4.v_m <= 0.5 ? '2,48·(1+0,28·∛f)' : section4.v_m <= 2 ? '4,95·(1+0,28·∛f)' : '7·√vм·(1+0,28·∛f)'} = <b className="text-white">{section5.d_coef.toFixed(3)}</b>
              </div>
              <div>
                Xм = ((5 − F)/4) · d · H = ((5 − {section4.dominant.F}) / 4) · {section5.d_coef.toFixed(2)} · {inputs.stackHeight} = <b className="text-white">{section5.X_m.toFixed(1)} м</b>
              </div>
              <div>
                Cм = (A·M·F·m·n·ηр) / (H²·∛(Lд·Δt)) = <b className="text-amber-300">{section5.C_m.toFixed(4)} мг/м³</b>
              </div>
              <div>
                Cм + Cф = {section5.C_m.toFixed(4)} + {section4.dominant.cBackground.toFixed(4)} ={' '}
                <b className={section5.isCmCompliant ? 'text-emerald-300' : 'text-rose-400'}>
                  {section5.C_m_withBg.toFixed(4)} мг/м³
                </b>
              </div>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-1.5">
              <div className="text-emerald-300 font-sans font-semibold">2. Концентрация в контрольной точке (X; Y):</div>
              <div>
                X/Xм = {inputs.controlPointX} / {section5.X_m.toFixed(1)} = {section5.xRatio.toFixed(3)}
              </div>
              <div>
                S₁ = {section5.xRatio <= 1
                  ? '3(X/Xм)⁴−8(X/Xм)³+6(X/Xм)²'
                  : section5.xRatio <= 8
                  ? '1,13/(0,13(X/Xм)²+1)'
                  : section4.dominant.F <= 1.5
                  ? '(X/Xм)/(3,58(X/Xм)²−35,2(X/Xм)+120)'
                  : '1/(0,1(X/Xм)²+2,47(X/Xм)−17,8)'} ={' '}
                <b className="text-white">{section5.S1.toFixed(4)}</b>
              </div>
              <div>
                Cx = S₁ · Cм = {section5.S1.toFixed(4)} · {section5.C_m.toFixed(4)} = <b className="text-white">{section5.C_x.toFixed(4)} мг/м³</b>
              </div>
              <div>
                ty = ({section5.u_used_for_Cy.toFixed(2)}·{inputs.controlPointY}²)/{inputs.controlPointX}² ={' '}
                {section5.t_y.toFixed(4)} ⇒ S₂ = <b className="text-white">{section5.S2.toFixed(4)}</b>
              </div>
              <div>
                Cy = S₂ · Cx = {section5.C_y.toFixed(4)};{' '}
                <b className={section5.isPointCompliant ? 'text-emerald-300' : 'text-rose-400'}>
                  Cдейств = {section5.C_actual.toFixed(4)} мг/м³
                </b>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Таблица 5.1 СЗЗ по противоположным румбам */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-white">
            Таблица 5.1 — Расчёт санитарно-защитной зоны (5.2) по противоположным румбам
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Ветер дует с указанного в розе румба и переносит шлейф выбросов в противоположную сторону: l_расч(r) = l₀ · P(противоп. румб) / 12,5%.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-3">Граница СЗЗ (румб)</th>
                <th className="py-2 px-3">Ветер ОТКУДА (против. румб)</th>
                <th className="py-2 px-3 text-right">P(против.), %</th>
                <th className="py-2 px-3 text-right">P₀, %</th>
                <th className="py-2 px-3 text-right">Базовая l₀, м</th>
                <th className="py-2 px-3 text-right">Расчётная lр, м</th>
                <th className="py-2 pl-3 text-right">Принятая lприн, м</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono">
              {section5.szzRose.map((row) => (
                <tr key={row.direction} className={row.l_adopted > row.l0 ? 'bg-emerald-950/20' : 'hover:bg-slate-800/30'}>
                  <td className="py-2 pr-3 font-sans font-bold text-white">{row.label}</td>
                  <td className="py-2 px-3 font-sans text-sky-300">от {row.windSourceLabel}</td>
                  <td className="py-2 px-3 text-right text-slate-300">{row.P_percent.toFixed(1)}</td>
                  <td className="py-2 px-3 text-right text-slate-500">{row.P0_percent.toFixed(1)}</td>
                  <td className="py-2 px-3 text-right text-slate-400">{row.l0.toFixed(0)}</td>
                  <td className="py-2 px-3 text-right text-amber-300">{row.l_p.toFixed(1)}</td>
                  <td className="py-2 pl-3 text-right text-emerald-400 font-bold">{row.l_adopted.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Таблица 5.3 Приземные концентрации по всем ЗВ и группе суммации в контрольной точке */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-white">
            Таблица 5.3 — Результаты расчёта приземных концентраций в точке (X = {inputs.controlPointX} м; Y = {inputs.controlPointY} м)
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Сопоставление максимальных (Cм), осевых (Cx), поперечных (Cy) и действительных (Cдейств = Cy + Cф) концентраций с ПДКмр.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-3">Загрязняющее вещество</th>
                <th className="py-2 px-2 text-right">Xм, м</th>
                <th className="py-2 px-2 text-right">Cм, мг/м³</th>
                <th className="py-2 px-2 text-right">Cx, мг/м³</th>
                <th className="py-2 px-2 text-right">Cy, мг/м³</th>
                <th className="py-2 px-2 text-right">Cф, мг/м³</th>
                <th className="py-2 px-2 text-right">Cдейств, мг/м³</th>
                <th className="py-2 px-2 text-right">ПДКмр, мг/м³</th>
                <th className="py-2 pl-2 text-right">Доля ПДКмр</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono">
              {section5.pointConcentrations.map((row) => (
                <tr key={row.id} className={row.isDominant ? 'bg-amber-950/20' : 'hover:bg-slate-800/30'}>
                  <td className="py-2 pr-3 font-sans font-semibold text-white">
                    {row.name} {row.isDominant && <span className="ml-1 text-[10px] text-amber-400">(домин.)</span>}
                  </td>
                  <td className="py-2 px-2 text-right text-slate-300">{row.X_m.toFixed(1)}</td>
                  <td className="py-2 px-2 text-right text-amber-300">{row.C_m.toFixed(4)}</td>
                  <td className="py-2 px-2 text-right text-slate-300">{row.C_x.toFixed(4)}</td>
                  <td className="py-2 px-2 text-right text-sky-300">{row.C_y.toFixed(4)}</td>
                  <td className="py-2 px-2 text-right text-slate-400">{row.cBackground.toFixed(4)}</td>
                  <td className={`py-2 px-2 text-right font-bold ${row.isPointCompliant ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {row.C_actual.toFixed(4)}
                  </td>
                  <td className="py-2 px-2 text-right text-slate-400">{row.pdkMr.toFixed(3)}</td>
                  <td className="py-2 pl-2 text-right text-slate-200">{(row.pdkRatioPercent / 100).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Векторные графики и схемы раздела 5 на белом фоне */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <SvgDiagramFrame
          title="Роза ветров района строительства (откуда дует ветер, %)"
          subtitle={`г. ${city.name} · Сумма повторяемостей = ${calc.windRoseSum.toFixed(1)}% · Средняя P₀ = 12,5%`}
          svg={windOnlySvg}
          fileName={`wind_rose_${city.id}`}
          pngHeight={440}
        />

        <SvgDiagramFrame
          title="Конфигурация СЗЗ по противоположным румбам"
          subtitle={`Категория опасности ${section5.hazardCategory} · Базовая СЗЗ l₀ = ${section5.l0} м · Макс. принятая СЗЗ = ${section5.szzMax.toFixed(0)} м`}
          svg={windRoseSzzSvg}
          fileName={`wind_rose_szz_${city.id}`}
          pngWidth={1440}
          pngHeight={920}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <SvgDiagramFrame
          title="Осевой профиль концентрации Cx(x) по ОНД-86"
          subtitle={`Максимум Cм+Cф = ${section5.C_m_withBg.toFixed(4)} мг/м³ на расстоянии Xм = ${section5.X_m.toFixed(1)} м`}
          svg={axialSvg}
          fileName={`ond86_axial_${city.id}`}
        />
        <SvgDiagramFrame
          title="Ситуационная схема факела и профиль Cy(y)"
          subtitle={`Контрольная точка (${inputs.controlPointX}; ${inputs.controlPointY}) · Cдейств = ${section5.C_actual.toFixed(4)} мг/м³`}
          svg={transSvg}
          fileName={`ond86_transverse_${city.id}`}
        />
      </div>
    </div>
  );
};
