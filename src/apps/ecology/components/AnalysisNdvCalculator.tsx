/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Раздел 4: Анализ выбросов загрязняющих веществ в атмосферу (4.1, 4.2, 4.3 НДВ)
 */

import React from 'react';
import { Activity, CheckCircle2, AlertTriangle, Sliders, Crown } from 'lucide-react';
import { FullCourseworkCalculation } from '../logic/calculations';

interface AnalysisNdvCalculatorProps {
  calc: FullCourseworkCalculation;
  onOpenOverridesEditor: () => void;
}

export const AnalysisNdvCalculator: React.FC<AnalysisNdvCalculatorProps> = ({
  calc,
  onOpenOverridesEditor,
}) => {
  const { section3, section4, inputs, city } = calc;

  return (
    <div className="space-y-6">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Activity className="w-5 h-5 text-sky-400" />
            <span>4. Анализ выбросов загрязняющих веществ в атмосферу (4.1–4.3)</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Объём дымовых газов Lд, диаметр устья D, группа суммации №7, ведущий фактор Πi и нормативы допустимых выбросов НДВ
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenOverridesEditor}
          className="px-3.5 py-2 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/40 text-xs font-semibold flex items-center gap-1.5 self-start sm:self-center cursor-pointer"
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Параметры и нормативы</span>
        </button>
      </div>

      {/* Параметры трубы и аэродинамики */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {[
          { label: 'Расход газов Lд', val: `${section4.L_d.toFixed(3)} м³/с`, color: 'text-sky-400' },
          { label: 'Диаметр трубы D', val: `${section4.D_stack.toFixed(3)} м`, color: 'text-white' },
          { label: 'Перепад Δt', val: `${section4.deltaT.toFixed(1)} °C`, color: 'text-amber-300' },
          { label: 'Параметр f', val: section4.f_param.toFixed(3), color: 'text-slate-200' },
          { label: 'Параметр vм', val: `${section4.v_m.toFixed(3)} м/с`, color: 'text-slate-200' },
          { label: 'Коэффициент m', val: section4.m_coef.toFixed(3), color: 'text-emerald-400' },
          { label: 'Коэффициент n', val: section4.n_coef.toFixed(3), color: 'text-emerald-400' },
        ].map((card) => (
          <div key={card.label} className="bg-slate-900 border border-slate-800 rounded-xl p-3">
            <div className="text-[11px] text-slate-400">{card.label}</div>
            <div className={`text-sm font-bold font-mono mt-1 ${card.color}`}>{card.val}</div>
          </div>
        ))}
      </div>

      {/* Подробные пошаговые формулы подразделов 4.1–4.3 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3 text-xs">
          <h3 className="text-sm font-bold text-white border-b border-slate-800 pb-2">
            4.1–4.2 Аэродинамика дымовой трубы и группа суммации №7
          </h3>
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 font-mono text-slate-300 space-y-2 leading-relaxed">
            <div>
              Lд = α · Lг⁰ · ((273 + tд) / 293) · Bс · 10⁻³ = {calc.furnace.alpha.toFixed(2)} ·{' '}
              {calc.fuel.Lg0.toFixed(2)} · ((273 + {inputs.flueGasTemp}) / 293) ·{' '}
              {section3.B_sec.toFixed(2)} · 10⁻³ = <b className="text-sky-300">{section4.L_d.toFixed(3)} м³/с</b>
            </div>
            <div>
              D = √(4·Lд / (π·w₀)) = √(4·{section4.L_d.toFixed(3)} / (π·{inputs.gasVelocity})) ={' '}
              <b className="text-white">{section4.D_stack.toFixed(3)} м</b>
            </div>
            <div>
              Δt = tд − tв = {inputs.flueGasTemp} − {city.t_v.toFixed(1)} = <b className="text-amber-300">{section4.deltaT.toFixed(1)} °C</b>;{' '}
              f = 1000·w₀²·D / (H²·Δt) = <b className="text-white">{section4.f_param.toFixed(3)}</b>
            </div>
            <div>
              vм = 0,65 · ∛(Lд · Δt / H) = <b className="text-white">{section4.v_m.toFixed(3)} м/с</b>;{' '}
              m = <b className="text-emerald-300">{section4.m_coef.toFixed(3)}</b>;{' '}
              n = <b className="text-emerald-300">{section4.n_coef.toFixed(3)}</b>
            </div>
            <div className="pt-2 border-t border-slate-800/80 text-amber-200 font-sans font-semibold">
              Группа суммации №7 (NO₂ + SO₂ → приведение к NO₂):
            </div>
            <div>
              Cп = C_NO₂ + C_SO₂ · (ПДК_NO₂ / ПДК_SO₂) = <b className="text-white">{section4.group7.C_p_gm3.toFixed(4)} г/м³</b> ({section4.group7.C_p_mgm3.toFixed(1)} мг/м³)
            </div>
            <div>
              Mп = M_NO₂ + M_SO₂ · (0,085 / 0,500) = <b className="text-emerald-300">{section4.group7.M_p_gs.toFixed(3)} г/с</b> ({section4.group7.M_p_tpy.toFixed(2)} т/год)
            </div>
          </div>
        </div>

        {/* 4.3 Ведущий фактор загрязнения и НДВ */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-amber-300 text-xs font-bold uppercase tracking-wider">
              <Crown className="w-4 h-4" />
              <span>4.3 Ведущий фактор загрязнения (макс. Πi) и расчёт НДВ</span>
            </div>
            <div className="text-lg font-bold text-white">{section4.dominant.name}</div>
            <p className="text-xs text-slate-400 leading-relaxed">
              По критерию кратности разбавления R = (D/(H+D))·(C/ПДКмр) и условно необходимому расходу воздуха Lп = 1000·M/ПДКмр наибольший показатель Π = Lп·R имеет <b className="text-white">{section4.dominant.formula}</b>.
            </p>
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 font-mono text-xs text-slate-300 leading-relaxed">
              НДВ_i = ((ПДКмр,i − Cф,i) · H² · ∛(Lд · Δt)) / (A · m · n · ηр · F_i)
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 text-xs font-mono">
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-400 text-[10px] block">Показатель Π_дом</span>
              <span className="text-amber-300 font-bold text-sm">{section4.dominant.Pi.toFixed(1)} м³/с</span>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-400 text-[10px] block">Выброс M_дом</span>
              <span className="text-white font-bold text-sm">{section4.dominant.M_gs.toFixed(3)} г/с</span>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-400 text-[10px] block">Коэф. оседания F</span>
              <span className="text-sky-300 font-bold text-sm">{section4.dominant.F.toFixed(1)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Таблица 4.1: Анализ загрязнения и НДВ */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
        <h3 className="text-sm font-bold text-white">
          Таблица 4.1 — Определение ведущего фактора (Πi) и нормативов допустимых выбросов (НДВ)
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-3">Вещество / Группа</th>
                <th className="py-2.5 px-2 text-right">C, мг/м³</th>
                <th className="py-2.5 px-2 text-right">ПДКмр</th>
                <th className="py-2.5 px-2 text-right">Cф</th>
                <th className="py-2.5 px-2 text-right">Lп, м³/с</th>
                <th className="py-2.5 px-2 text-right">R</th>
                <th className="py-2.5 px-2 text-right">Π, м³/с</th>
                <th className="py-2.5 px-2 text-right">M, г/с</th>
                <th className="py-2.5 px-2 text-right">НДВ, г/с</th>
                <th className="py-2.5 px-2 text-right">M&apos;, т/г</th>
                <th className="py-2.5 px-2 text-right">НДВ&apos;, т/г</th>
                <th className="py-2.5 pl-2 text-center">Статус</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono">
              {section3.pollutants.map((p) => {
                const isDom = section4.dominant.id === p.id;
                return (
                  <tr
                    key={p.id}
                    className={isDom ? 'bg-amber-950/20' : 'hover:bg-slate-800/30'}
                  >
                    <td className="py-2.5 pr-3 font-sans font-semibold text-white">
                      {p.formula}
                      {isDom && (
                        <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                          Ведущее
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-right text-slate-300">{p.C_mgm3.toFixed(1)}</td>
                    <td className="py-2.5 px-2 text-right text-slate-300">{p.pdkMr.toFixed(3)}</td>
                    <td className="py-2.5 px-2 text-right text-slate-400">{p.cBackground.toFixed(4)}</td>
                    <td className="py-2.5 px-2 text-right text-slate-300">{p.L_pi.toFixed(1)}</td>
                    <td className="py-2.5 px-2 text-right text-slate-300">{p.R_i.toFixed(2)}</td>
                    <td className="py-2.5 px-2 text-right text-sky-300 font-semibold">{p.Pi_i.toFixed(1)}</td>
                    <td className="py-2.5 px-2 text-right text-white">{p.M_gs.toFixed(3)}</td>
                    <td className="py-2.5 px-2 text-right text-emerald-300">{p.ndv_gs.toFixed(3)}</td>
                    <td className="py-2.5 px-2 text-right text-white">{p.M_tpy.toFixed(2)}</td>
                    <td className="py-2.5 px-2 text-right text-emerald-300">{p.ndv_tpy.toFixed(2)}</td>
                    <td className="py-2.5 pl-2 text-center">
                      {p.isNdvCompliant ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400 font-sans text-[11px] font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Норма
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-400 font-sans text-[11px] font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" /> +{p.excess_tpy.toFixed(1)} т
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}

              {/* Строка Группы суммации №7 */}
              <tr className={section4.dominant.id === 'group7' ? 'bg-amber-950/25 font-semibold' : 'bg-slate-950/40'}>
                <td className="py-2.5 pr-3 font-sans font-bold text-amber-300">
                  Гр. №7 (NO₂+SO₂)
                  {section4.dominant.id === 'group7' && (
                    <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      Ведущее
                    </span>
                  )}
                </td>
                <td className="py-2.5 px-2 text-right text-white">{section4.group7.C_p_mgm3.toFixed(1)}</td>
                <td className="py-2.5 px-2 text-right text-white">{section4.group7.pdkMr.toFixed(3)}</td>
                <td className="py-2.5 px-2 text-right text-slate-400">{section4.group7.cBackground.toFixed(4)}</td>
                <td className="py-2.5 px-2 text-right text-white">{section4.group7.L_p.toFixed(1)}</td>
                <td className="py-2.5 px-2 text-right text-white">{section4.group7.R_p.toFixed(2)}</td>
                <td className="py-2.5 px-2 text-right text-amber-300 font-bold">{section4.group7.Pi_p.toFixed(1)}</td>
                <td className="py-2.5 px-2 text-right text-white">{section4.group7.M_p_gs.toFixed(3)}</td>
                <td className="py-2.5 px-2 text-right text-emerald-300">{section4.group7.ndv_gs.toFixed(3)}</td>
                <td className="py-2.5 px-2 text-right text-white">{section4.group7.M_p_tpy.toFixed(2)}</td>
                <td className="py-2.5 px-2 text-right text-emerald-300">{section4.group7.ndv_tpy.toFixed(2)}</td>
                <td className="py-2.5 pl-2 text-center">
                  {section4.group7.isNdvCompliant ? (
                    <span className="inline-flex items-center gap-1 text-emerald-400 font-sans text-[11px] font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Норма
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-rose-400 font-sans text-[11px] font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5" /> Превыш.
                    </span>
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-slate-400">
          Примечание: НДВ рассчитан при A = {city.A}, H = {inputs.stackHeight} м, Δt = {section4.deltaT.toFixed(1)}°C, m = {section4.m_coef.toFixed(3)}, n = {section4.n_coef.toFixed(3)}, ηр = {city.eta_p.toFixed(2)}.
        </p>
      </div>
    </div>
  );
};
