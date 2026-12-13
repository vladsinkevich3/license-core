/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Раздел 3: Расчет количества выбросов загрязняющих веществ в атмосферу при сжигании топлива (по 18.11.2026.pdf / Хрусталёв Глава VI)
 */

import React, { useMemo } from 'react';
import { Flame, Sliders, CheckCircle2 } from 'lucide-react';
import { FullCourseworkCalculation } from '../logic/calculations';
import { DecodedCipher } from '../logic/decodeCipher';
import { generateKNo2ChartSvg } from './EcologyDiagrams';
import { SvgDiagramFrame } from './SvgDiagramFrame';
import { NumericInput } from './NumericInput';

interface EmissionsCalculatorProps {
  calc: FullCourseworkCalculation;
  cipher: DecodedCipher;
  onChangeCipher: (next: DecodedCipher) => void;
  onUpdateUnblockedKNo2?: (val: number | undefined) => void;
  onOpenOverridesEditor: () => void;
  isCipherLocked?: boolean;
}

export const EmissionsCalculator: React.FC<EmissionsCalculatorProps> = ({
  calc,
  cipher,
  onChangeCipher,
  onUpdateUnblockedKNo2,
  onOpenOverridesEditor,
}) => {
  const { section3, fuel, furnace, collector, inputs } = calc;

  const kNo2Svg = useMemo(() => generateKNo2ChartSvg(calc, 'light'), [calc]);

  const ashRow = section3.pollutants.find((p) => p.id === 'ash');
  const so2Row = section3.pollutants.find((p) => p.id === 'so2');
  const coRow = section3.pollutants.find((p) => p.id === 'co');
  const no2Row = section3.pollutants.find((p) => p.id === 'no2');
  const v2o5Row = section3.pollutants.find((p) => p.id === 'v2o5');

  return (
    <div className="space-y-6">
      {/* Шапка раздела */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Flame className="w-5 h-5 text-amber-400" />
            <span>3. Расчёт количества выбросов загрязняющих веществ в атмосферу при сжигании топлива</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Подразделы 3.1–3.4 по методике Б. М. Хрусталёва (глава VI) для топлива «{fuel.name}»
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenOverridesEditor}
          className="px-3.5 py-2 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/40 text-xs font-semibold flex items-center gap-1.5 self-start sm:self-center cursor-pointer"
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Параметры расчёта</span>
        </button>
      </div>

      {/* Основные показатели расхода топлива */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400">Годовой расход топлива Bт</div>
          <div className="text-xl font-bold font-mono text-white mt-1">
            {inputs.fuelAnnual.toFixed(0)}{' '}
            <span className="text-xs font-normal text-slate-400">
              {fuel.isGas ? 'тыс.м³/г' : 'т/год'}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">τ = {inputs.operatingHours} ч/год</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400">Секундный расход Bс</div>
          <div className="text-xl font-bold font-mono text-sky-400 mt-1">
            {section3.B_sec.toFixed(2)}{' '}
            <span className="text-xs font-normal text-slate-400">
              {fuel.isGas ? 'дм³/с' : 'г/с'}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Bч = {section3.B_hour.toFixed(2)} {fuel.isGas ? 'м³/ч' : 'кг/ч'}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400">Тепловая мощность Qp</div>
          <div className="text-xl font-bold font-mono text-amber-400 mt-1">
            {section3.Q_p_MW.toFixed(2)}{' '}
            <span className="text-xs font-normal text-slate-400">МВт</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">{section3.Q_p_kW.toFixed(1)} кВт</div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400">Суммарный выброс (с очисткой)</div>
          <div className="text-xl font-bold font-mono text-emerald-400 mt-1">
            {section3.totalM_gs.toFixed(3)}{' '}
            <span className="text-xs font-normal text-slate-400">г/с</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {section3.totalM_tpy.toFixed(2)} т/год (без очистки {section3.totalM_noCleanup_tpy.toFixed(2)} т/г)
          </div>
        </div>
      </div>

      {/* Подробные пошаговые расчёты по каждому веществу */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-white border-b border-slate-800 pb-2">
            Подробный расчёт выбросов по подразделам 3.1–3.4
          </h3>

          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-1.5 text-xs">
            <div className="font-semibold text-sky-300">Расход топлива и тепловая мощность:</div>
            <div className="font-mono text-slate-300 leading-relaxed">
              Bс = (Bт · 10⁶) / (τ · 3600) = ({inputs.fuelAnnual.toFixed(0)} · 10⁶) / ({inputs.operatingHours} · 3600) ={' '}
              <b className="text-white">{section3.B_sec.toFixed(2)} {fuel.isGas ? 'дм³/с' : 'г/с'}</b>
            </div>
            <div className="font-mono text-slate-300 leading-relaxed">
              Qp = Qнᵖ · Bс = {fuel.Qnp.toFixed(2)} · {section3.B_sec.toFixed(2)} ={' '}
              <b className="text-white">{section3.Q_p_kW.toFixed(1)} кВт = {section3.Q_p_MW.toFixed(2)} МВт</b>
            </div>
          </div>

          {ashRow && (
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-1.5 text-xs">
              <div className="font-semibold text-amber-300">3.1 Расчёт выбросов твёрдых частиц (золы):</div>
              <div className="font-mono text-slate-300 leading-relaxed">
                Mтв = Bс · Aᵖ · f · (1 − ηз) = {section3.B_sec.toFixed(2)} · {fuel.Ap.toFixed(1)} · {furnace.f} · (1 − {collector.etaAsh.toFixed(2)}) ={' '}
                <b className="text-white">{ashRow.M_gs.toFixed(3)} г/с</b>
              </div>
              <div className="font-mono text-slate-300 leading-relaxed">
                M&apos;тв = Mтв · τ · 3600 · 10⁻⁶ = {ashRow.M_gs.toFixed(3)} · {inputs.operatingHours} · 3,6 · 10⁻³ ={' '}
                <b className="text-emerald-400">{ashRow.M_tpy.toFixed(2)} т/год</b>
              </div>
              <div className="text-[11px] text-slate-400">
                где Aᵖ = {fuel.Ap}% — зольность топлива; f = {furnace.f} — доля уноса золы; ηз = {collector.etaAsh.toFixed(2)} — КПД золоуловителя. Без очистки: {ashRow.M_gs_noCleanup.toFixed(3)} г/с ({ashRow.M_tpy_noCleanup.toFixed(2)} т/год).
              </div>
            </div>
          )}

          {so2Row && (
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-1.5 text-xs">
              <div className="font-semibold text-sky-300">3.2 Расчёт выбросов диоксида серы (SO₂):</div>
              <div className="font-mono text-slate-300 leading-relaxed">
                M_SO₂ = 0,02 · Bс · Sᵖ · (1 − η&apos;SO₂) · (1 − η&quot;SO₂) = 0,02 · {section3.B_sec.toFixed(2)} · {fuel.Sp.toFixed(2)} · (1 − {furnace.etaSO2_furnace.toFixed(2)}) · (1 − {collector.etaSO2_collector.toFixed(2)}) ={' '}
                <b className="text-white">{so2Row.M_gs.toFixed(3)} г/с</b> (<b className="text-emerald-400">{so2Row.M_tpy.toFixed(2)} т/год</b>)
              </div>
              <div className="text-[11px] text-slate-400">
                где Sᵖ = {fuel.Sp}% — содержание серы; η&apos;SO₂ = {furnace.etaSO2_furnace.toFixed(2)} и η&quot;SO₂ = {collector.etaSO2_collector.toFixed(2)} — доли связывания SO₂ в топке и золоуловителе.
              </div>
            </div>
          )}

          {coRow && (
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-1.5 text-xs">
              <div className="font-semibold text-purple-300">3.3 Расчёт выбросов оксида углерода (CO):</div>
              <div className="font-mono text-slate-300 leading-relaxed">
                C_CO = q₃ · R · Qнᵖ = {furnace.q3.toFixed(2)} · {furnace.R.toFixed(1)} · {fuel.Qnp.toFixed(2)} = {section3.C_CO_kgPerT.toFixed(3)} кг/т
                <br />
                M_CO = 0,001 · Bс · C_CO · (1 − q₄/100) = 0,001 · {section3.B_sec.toFixed(2)} · {section3.C_CO_kgPerT.toFixed(3)} · (1 − {furnace.q4}/100) ={' '}
                <b className="text-white">{coRow.M_gs.toFixed(3)} г/с</b> (<b className="text-emerald-400">{coRow.M_tpy.toFixed(2)} т/год</b>)
              </div>
            </div>
          )}

          {no2Row && (
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-rose-300">3.4 Расчёт выбросов диоксида азота (NO₂):</span>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-400">Ручн. K_NO₂:</span>
                  <NumericInput
                    value={cipher.overrides?.kNo2Override}
                    allowEmpty
                    placeholder={section3.K_NO2.toFixed(3)}
                    min={0.01}
                    max={1.0}
                    onChange={(v) => {
                      if (onUpdateUnblockedKNo2) {
                        onUpdateUnblockedKNo2(v);
                        return;
                      }
                      onChangeCipher({
                        ...cipher,
                        overrides: { ...(cipher.overrides || {}), kNo2Override: v },
                      });
                    }}
                    className="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-0.5 text-xs font-mono text-white"
                  />
                </div>
              </div>
              <div className="font-mono text-slate-300 leading-relaxed">
                K_NO₂ = {section3.K_NO2.toFixed(3)} кг/ГДж (по кривой №{fuel.kNo2Curve}, Qp = {section3.Q_p_MW.toFixed(2)} МВт)
                <br />
                M_NO₂ = 0,001 · Bс · Qнᵖ · K_NO₂ · (1 − β) = 0,001 · {section3.B_sec.toFixed(2)} · {fuel.Qnp.toFixed(2)} · {section3.K_NO2.toFixed(3)} · (1 − {furnace.beta.toFixed(2)}) ={' '}
                <b className="text-white">{no2Row.M_gs.toFixed(3)} г/с</b> (<b className="text-emerald-400">{no2Row.M_tpy.toFixed(2)} т/год</b>)
              </div>
            </div>
          )}

          {v2o5Row && (
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-1 text-xs font-mono text-slate-300">
              <div className="font-sans font-semibold text-cyan-300">Дополнительно для мазута — Пятиокись ванадия (V₂O₅):</div>
              <div>q_V2O5 = 95,4·Sᵖ − 31,6 = {section3.q_V2O5_gPerT.toFixed(1)} г/т</div>
              <div>
                M_V2O5 = <b className="text-white">{v2o5Row.M_gs.toFixed(5)} г/с</b> ({v2o5Row.M_tpy.toFixed(4)} т/год)
              </div>
            </div>
          )}
        </div>

        {/* График рис. 6.2 K_NO2 */}
        <SvgDiagramFrame
          title="График K_NO₂ по рис. 6.2 учебного пособия Б. М. Хрусталёва"
          subtitle={`Активная кривая №${fuel.kNo2Curve} · Рабочая точка (Qp = ${section3.Q_p_MW.toFixed(2)} МВт; K_NO₂ = ${section3.K_NO2.toFixed(3)} кг/ГДж)`}
          svg={kNo2Svg}
          fileName={`k_no2_fig62_${calc.city.id}`}
        />
      </div>

      {/* Сводная таблица выбросов */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>Таблица 3.1 — Сводная ведомость выбросов вредных веществ</span>
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-3">Загрязняющее вещество</th>
                <th className="py-2.5 px-3 text-center">Класс</th>
                <th className="py-2.5 px-3 text-right">ПДКмр, мг/м³</th>
                <th className="py-2.5 px-3 text-right">Без очистки, г/с</th>
                <th className="py-2.5 px-3 text-right">Без очистки, т/г</th>
                <th className="py-2.5 px-3 text-right">С очисткой, г/с</th>
                <th className="py-2.5 pl-3 text-right">С очисткой, т/г</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono">
              {section3.pollutants.map((p) => (
                <tr key={p.id} className="hover:bg-slate-800/30">
                  <td className="py-2.5 pr-3 font-sans font-medium text-white">
                    {p.name} <span className="text-slate-400">({p.formula})</span>
                  </td>
                  <td className="py-2.5 px-3 text-center text-slate-300">{p.hazardClass}</td>
                  <td className="py-2.5 px-3 text-right text-slate-300">{p.pdkMr.toFixed(3)}</td>
                  <td className="py-2.5 px-3 text-right text-slate-400">{p.M_gs_noCleanup.toFixed(3)}</td>
                  <td className="py-2.5 px-3 text-right text-slate-400">{p.M_tpy_noCleanup.toFixed(2)}</td>
                  <td className="py-2.5 px-3 text-right text-sky-300 font-semibold">{p.M_gs.toFixed(3)}</td>
                  <td className="py-2.5 pl-3 text-right text-emerald-400 font-bold">{p.M_tpy.toFixed(2)}</td>
                </tr>
              ))}
              <tr className="bg-slate-950/60 font-bold text-white">
                <td className="py-2.5 pr-3 font-sans" colSpan={3}>
                  ИТОГО ПО КОТЕЛЬНОЙ:
                </td>
                <td className="py-2.5 px-3 text-right text-slate-300">{section3.totalM_noCleanup_gs.toFixed(3)}</td>
                <td className="py-2.5 px-3 text-right text-slate-300">{section3.totalM_noCleanup_tpy.toFixed(2)}</td>
                <td className="py-2.5 px-3 text-right text-sky-300">{section3.totalM_gs.toFixed(3)}</td>
                <td className="py-2.5 pl-3 text-right text-emerald-400">{section3.totalM_tpy.toFixed(2)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
