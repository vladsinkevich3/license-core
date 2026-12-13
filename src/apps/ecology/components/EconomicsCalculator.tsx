/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Разделы 6–7: Эколого-экономическое обоснование (ущерб, налоги, штрафы, Зтек, Эо, Эх)
 * Защищено вторым ключом доступа (scope: 'basement'), с фиксацией при нажатии «Рассчитать»
 */

import React, { useMemo } from 'react';
import {
  TrendingUp,
  Lock,
  Unlock,
  KeyRound,
  Calculator,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Send,
} from 'lucide-react';
import { FullCourseworkCalculation } from '../logic/calculations';
import {
  CalculationOverrides,
  DecodedCipher,
  EcologyEconomicsOverrides,
} from '../logic/decodeCipher';
import { TERRITORY_ZONES } from '../data/ecologyCatalog';
import { generateEconomicsChartSvg } from './EcologyDiagrams';
import { SvgDiagramFrame } from './SvgDiagramFrame';
import { NumericInput } from './NumericInput';
import { LicenseScope } from '../logic/licenseBridge';

export const ECONOMICS_OVERRIDE_KEYS: ReadonlyArray<keyof CalculationOverrides> = [
  'economicsOverrides',
];

export function extractEconomicsOverrides(
  overrides?: CalculationOverrides
): Partial<CalculationOverrides> {
  if (!overrides?.economicsOverrides) return {};
  return {
    economicsOverrides: JSON.parse(
      JSON.stringify(overrides.economicsOverrides)
    ) as EcologyEconomicsOverrides,
  };
}

interface EconomicsCalculatorProps {
  calc: FullCourseworkCalculation;
  cipher: DecodedCipher;
  draftOverrides: Partial<CalculationOverrides>;
  onChangeCipher: (next: DecodedCipher) => void;
  onChangeDraftOverrides: (next: Partial<CalculationOverrides>) => void;
  onCommitEconomics: () => void;
  onResetDraftEconomics: () => void;
  onUpdateUnblockedEconomics?: (nextEcon: EcologyEconomicsOverrides) => void;
  isEconomicsLicensed: boolean;
  isEconomicsLocked: boolean;
  onRequireEconomicsLicense: (msg?: string) => void;
  onBackToLauncher?: () => void;
  onOpenChangeRequest?: (scope?: LicenseScope) => void;
}

export const EconomicsCalculator: React.FC<EconomicsCalculatorProps> = ({
  calc,
  cipher,
  draftOverrides,
  onChangeCipher,
  onChangeDraftOverrides,
  onCommitEconomics,
  onResetDraftEconomics,
  onUpdateUnblockedEconomics,
  isEconomicsLicensed,
  isEconomicsLocked,
  onRequireEconomicsLicense,
  onBackToLauncher,
  onOpenChangeRequest,
}) => {
  const { section6, section7, collector } = calc;

  const activeEconOv: EcologyEconomicsOverrides = isEconomicsLocked
    ? cipher.overrides?.economicsOverrides || {}
    : draftOverrides.economicsOverrides || cipher.overrides?.economicsOverrides || {};

  const currencyLabel = activeEconOv.currencyUnit === 'BYN' ? 'BYN' : 'у.е.';

  const isDirty = useMemo(() => {
    const cur = JSON.stringify(cipher.overrides?.economicsOverrides || {});
    const dr = JSON.stringify(draftOverrides.economicsOverrides || {});
    return cur !== dr;
  }, [cipher.overrides?.economicsOverrides, draftOverrides.economicsOverrides]);

  const econSvg = useMemo(() => generateEconomicsChartSvg(calc, 'light'), [calc]);

  const patchEcon = (patch: Partial<EcologyEconomicsOverrides>) => {
    if (!isEconomicsLicensed) {
      onRequireEconomicsLicense(
        'Для изменения экономических параметров и расчёта эффективности активируйте 2-й ключ.'
      );
      return;
    }
    const nextEcon: EcologyEconomicsOverrides = {
      ...activeEconOv,
      ...patch,
    };
    if (isEconomicsLocked && onUpdateUnblockedEconomics) {
      onUpdateUnblockedEconomics(nextEcon);
      return;
    }
    onChangeDraftOverrides({
      ...draftOverrides,
      economicsOverrides: nextEcon,
    });
  };

  if (!isEconomicsLicensed) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-10 text-center space-y-5 shadow-xl">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400">
          <Lock className="w-7 h-7" />
        </div>
        <div className="max-w-lg mx-auto space-y-2">
          <h2 className="text-lg font-bold text-white">
            Разделы 6–7: Эколого-экономическое обоснование заблокированы
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Для расчёта предотвращённого экономического ущерба, экологических налогов, штрафов за превышение НДВ, эксплуатационных затрат Зтек и хозрасчётного эффекта Эх активируйте 2-й ключ доступа.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl mx-auto text-left text-xs">
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
            <div className="text-slate-400 text-[11px]">Демо-ориентир (Упред)</div>
            <div className="text-sky-400 font-bold font-mono mt-1">
              {section6.preventedDamage.toFixed(1)} {currencyLabel}/год
            </div>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
            <div className="text-slate-400 text-[11px]">Текущие затраты (Зтек)</div>
            <div className="text-amber-300 font-bold font-mono mt-1">
              {section7.Z_tek.toFixed(1)} {currencyLabel}/год
            </div>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
            <div className="text-slate-400 text-[11px]">Эффект (Эх)</div>
            <div className="text-emerald-400 font-bold font-mono mt-1">
              {section7.E_h.toFixed(1)} {currencyLabel}/год
            </div>
          </div>
        </div>

        {onBackToLauncher ? (
          <button
            type="button"
            onClick={onBackToLauncher}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer shadow-lg whitespace-nowrap"
          >
            <KeyRound className="w-4 h-4" />
            <span>Ввести ключ на главной</span>
          </button>
        ) : (
          <div className="text-xs text-slate-400">
            Активируйте лицензионный ключ с доступом к разделу «Экономика» на главном экране комплекса.
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Шапка и фиксация */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-emerald-400" />
              <span>Разделы 6–7. Эколого-экономическое обоснование и эффективность очистки</span>
            </h2>
            {isEconomicsLocked ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold">
                <Unlock className="w-3 h-3" /> Рассчитано · редактирование открыто
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold">
                <Unlock className="w-3 h-3" /> Открыто для редактирования
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Территория: {section6.zoneName} (δ = {section6.delta.toFixed(2)}) · φ = {section6.phi.toFixed(3)} · f_ущ = {section6.fDamage.toFixed(3)} · Аппарат: {collector.name}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isDirty && !isEconomicsLocked && (
            <button
              type="button"
              onClick={onResetDraftEconomics}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Сбросить</span>
            </button>
          )}
          <button
            type="button"
            onClick={onCommitEconomics}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-lg"
          >
            <Calculator className="w-4 h-4" />
            <span>{isEconomicsLocked ? 'Экономика рассчитана' : 'Рассчитать и зафиксировать'}</span>
          </button>
          {isEconomicsLicensed && onOpenChangeRequest && (
            <button
              type="button"
              data-testid="economics-change-request-btn"
              onClick={() => onOpenChangeRequest('basement')}
              className="px-3.5 py-2 rounded-xl bg-amber-600/20 hover:bg-amber-600/30 text-amber-200 border border-amber-500/40 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
            >
              <Send className="w-3.5 h-3.5 text-amber-300" />
              <span>Запросить изменение</span>
            </button>
          )}
        </div>
      </div>

      {/* Ключевые метрики разделов 6–7 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400">Предотвращённый ущерб Упред</div>
          <div className="text-xl font-bold font-mono text-sky-400 mt-1">
            {section6.preventedDamage.toFixed(1)}{' '}
            <span className="text-xs font-normal text-slate-400">{currencyLabel}/год</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Было {section6.sumTotalDamage_noCleanup.toFixed(0)} → стало {section6.sumTotalDamage_actual.toFixed(0)} {currencyLabel}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400">Эксплуатационные затраты Зтек</div>
          <div className="text-xl font-bold font-mono text-amber-300 mt-1">
            {section7.Z_tek.toFixed(1)}{' '}
            <span className="text-xs font-normal text-slate-400">{currencyLabel}/год</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Nу = {section7.N_u_kW.toFixed(2)} кВт · Зкап = {section7.Z_cap} {currencyLabel}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400">Общий эффект Эо</div>
          <div className="text-xl font-bold font-mono text-white mt-1">
            {section7.E_o.toFixed(1)}{' '}
            <span className="text-xs font-normal text-slate-400">{currencyLabel}/год</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Срок окупаемости: {section7.paybackYears !== null ? `${section7.paybackYears.toFixed(2)} г.` : '—'}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400">Хозрасчётный эффект Эх</div>
          <div
            className={`text-xl font-bold font-mono mt-1 ${
              section7.isEconomicallyEffective ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {section7.E_h.toFixed(1)}{' '}
            <span className="text-xs font-normal text-slate-400">{currencyLabel}/год</span>
          </div>
          <div className="text-[11px] mt-1 flex items-center gap-1">
            {section7.isEconomicallyEffective ? (
              <span className="text-emerald-400 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" /> Проект эффективен (Эх &gt; 0)
              </span>
            ) : (
              <span className="text-rose-400 inline-flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" /> Неэффективно (Эх ≤ 0)
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Настройка коэффициентов разделов 6–7 */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <h3 className="text-sm font-bold text-white">Параметры расчёта ущерба, налогов и затрат</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-xs">
          <div className="col-span-2 space-y-1">
            <label className="text-slate-400 block">Тип территории (табл. 6.17)</label>
            <select
              value={activeEconOv.zoneId ?? 'rural'}
              onChange={(e) => {
                const z = TERRITORY_ZONES.find((item) => item.id === e.target.value);
                patchEcon({ zoneId: e.target.value, delta: z?.delta ?? 0.4 });
              }}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
            >
              {TERRITORY_ZONES.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name} (δ={z.delta})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-slate-400 block">Валюта</label>
            <select
              value={activeEconOv.currencyUnit ?? 'u.e.'}
              onChange={(e) => patchEcon({ currencyUnit: e.target.value as 'u.e.' | 'BYN' })}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
            >
              <option value="u.e.">у.е.</option>
              <option value="BYN">BYN</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-slate-400 block">δ территории</label>
            <NumericInput
              value={activeEconOv.delta ?? section6.delta}
              min={0.1}
              max={10}
              onChange={(v) => patchEcon({ delta: v })}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
            />
          </div>

          <div className="space-y-1">
            <label className="text-slate-400 block">γ, {currencyLabel}/т</label>
            <NumericInput
              value={activeEconOv.gamma ?? section6.gamma}
              min={0.1}
              max={100}
              onChange={(v) => patchEcon({ gamma: v })}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
            />
          </div>

          <div className="space-y-1">
            <label className="text-slate-400 block">Сэ, {currencyLabel}/кВт·ч</label>
            <NumericInput
              value={activeEconOv.electricityPrice ?? section7.electricityPrice}
              min={0.01}
              max={5}
              onChange={(v) => patchEcon({ electricityPrice: v })}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
            />
          </div>

          <div className="space-y-1">
            <label className="text-slate-400 block">Зкап, {currencyLabel}</label>
            <NumericInput
              value={activeEconOv.collectorCapitalCost ?? section7.Z_cap}
              min={0}
              max={1000000}
              onChange={(v) => patchEcon({ collectorCapitalCost: v })}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
            />
          </div>

          <div className="space-y-1">
            <label className="text-slate-400 block">ΔP, Па</label>
            <NumericInput
              value={activeEconOv.collectorDeltaP ?? collector.deltaP}
              min={0}
              max={10000}
              onChange={(v) => patchEcon({ collectorDeltaP: v })}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
            />
          </div>
        </div>
      </div>

      {/* Таблица 6.1: Экономический ущерб, налоги и штрафы */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
        <h3 className="text-sm font-bold text-white">
          Таблица 6.1. Расчёт экономического ущерба, налогов и штрафов ({currencyLabel}/год)
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-3">Вещество</th>
                <th className="py-2 px-2 text-right">M&apos;, т/г</th>
                <th className="py-2 px-2 text-right">НДВ&apos;, т/г</th>
                <th className="py-2 px-2 text-right">Ai</th>
                <th className="py-2 px-2 text-right">f</th>
                <th className="py-2 px-2 text-right">Ув (без оч.)</th>
                <th className="py-2 px-2 text-right">Уф (с оч.)</th>
                <th className="py-2 px-2 text-right">Налог Ун</th>
                <th className="py-2 px-2 text-right">Штраф Уш</th>
                <th className="py-2 pl-2 text-right">Уф.полн</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono">
              {section6.rows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-800/30">
                  <td className="py-2 pr-3 font-sans font-semibold text-white">{r.formula}</td>
                  <td className="py-2 px-2 text-right text-slate-200">{r.M_tpy_actual.toFixed(2)}</td>
                  <td className="py-2 px-2 text-right text-slate-400">{r.ndv_tpy.toFixed(2)}</td>
                  <td className="py-2 px-2 text-right text-slate-400">{r.Ai.toFixed(1)}</td>
                  <td className="py-2 px-2 text-right text-slate-400">{r.f_dispersal.toFixed(2)}</td>
                  <td className="py-2 px-2 text-right text-rose-300">{r.damage_noCleanup.toFixed(1)}</td>
                  <td className="py-2 px-2 text-right text-sky-300">{r.damage_actual.toFixed(1)}</td>
                  <td className="py-2 px-2 text-right text-amber-300">{r.tax_actual.toFixed(1)}</td>
                  <td className="py-2 px-2 text-right text-rose-400">{r.fine_actual.toFixed(1)}</td>
                  <td className="py-2 pl-2 text-right text-emerald-300 font-bold">
                    {r.totalDamage_actual.toFixed(1)}
                  </td>
                </tr>
              ))}
              <tr className="bg-slate-950/60 font-bold text-white">
                <td className="py-2.5 pr-3 font-sans" colSpan={5}>
                  ИТОГО ПО КОТЕЛЬНОЙ:
                </td>
                <td className="py-2.5 px-2 text-right text-rose-300">
                  {section6.sumDamage_noCleanup.toFixed(1)}
                </td>
                <td className="py-2.5 px-2 text-right text-sky-300">
                  {section6.sumDamage_actual.toFixed(1)}
                </td>
                <td className="py-2.5 px-2 text-right text-amber-300">
                  {section6.sumTaxes_actual.toFixed(1)}
                </td>
                <td className="py-2.5 px-2 text-right text-rose-400">
                  {section6.sumFines_actual.toFixed(1)}
                </td>
                <td className="py-2.5 pl-2 text-right text-emerald-400">
                  {section6.sumTotalDamage_actual.toFixed(1)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Показатели раздела 7 и диаграмма проекта */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">
            Таблица 7.1. Технико-экономические показатели принятого газоочистного оборудования
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-2">Показатель</th>
                  <th className="py-2 px-2 text-center">Обозн.</th>
                  <th className="py-2 px-2 text-right">Значение</th>
                  <th className="py-2 pl-2 text-right">Ед. изм.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {[
                  ['КПД улавливания твёрдых частиц', 'ηз', `${(collector.etaAsh * 100).toFixed(1)}`, '%'],
                  ['Гидравлическое сопротивление', 'ΔP', `${collector.deltaP.toFixed(0)}`, 'Па'],
                  ['Капитальные вложения на газоочистку', 'Зкап', `${section7.Z_cap.toFixed(0)}`, currencyLabel],
                  ['Установленная мощность вентилятора', 'Nу', `${section7.N_u_kW.toFixed(2)}`, 'кВт'],
                  ['Годовой расход электроэнергии', 'Nг', `${section7.N_g_kWh.toFixed(0)}`, 'кВт·ч/год'],
                  ['Затраты на электроэнергию', 'Зэ', `${section7.Z_e.toFixed(1)}`, `${currencyLabel}/год`],
                  ['Амортизационные отчисления', 'За', `${section7.Z_a.toFixed(1)}`, `${currencyLabel}/год`],
                  ['Затраты на текущий ремонт', 'Зр', `${section7.Z_r.toFixed(1)}`, `${currencyLabel}/год`],
                  ['Суммарные эксплуатационные затраты', 'Зтек', `${section7.Z_tek.toFixed(1)}`, `${currencyLabel}/год`],
                  ['Предотвращённый экономический ущерб', 'Упред', `${section6.preventedDamage.toFixed(1)}`, `${currencyLabel}/год`],
                  ['Общий экономический эффект', 'Эо', `${section7.E_o.toFixed(1)}`, `${currencyLabel}/год`],
                  ['Хозрасчётный экономический эффект', 'Эх', `${section7.E_h.toFixed(1)}`, `${currencyLabel}/год`],
                  [
                    'Срок окупаемости капвложений',
                    'Ток',
                    section7.paybackYears !== null ? `${section7.paybackYears.toFixed(2)}` : 'не окупается',
                    section7.paybackYears !== null ? 'лет' : '—',
                  ],
                ].map(([label, sym, val, unit]) => (
                  <tr
                    key={sym}
                    className={sym === 'Эх' ? 'bg-emerald-950/25 font-bold' : 'hover:bg-slate-800/30'}
                  >
                    <td className="py-2 pr-2 text-slate-200">{label}</td>
                    <td className="py-2 px-2 text-center font-mono text-slate-400">{sym}</td>
                    <td
                      className={`py-2 px-2 text-right font-mono font-semibold ${
                        sym === 'Эх'
                          ? section7.isEconomicallyEffective
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                          : 'text-white'
                      }`}
                    >
                      {val}
                    </td>
                    <td className="py-2 pl-2 text-right text-slate-400">{unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 font-mono text-xs text-slate-300 space-y-1 leading-relaxed">
            <div>
              φ = 1 + Δt / 75 = 1 + {calc.section4.deltaT.toFixed(1)} / 75 = <b className="text-white">{section6.phi.toFixed(3)}</b>;{' '}
              f_ущ = 100 / (100 + φ · H) = 100 / (100 + {section6.phi.toFixed(3)} · {calc.inputs.stackHeight}) ={' '}
              <b className="text-sky-300">{section6.fDamage.toFixed(3)}</b>
            </div>
            <div>
              Nу = (Lд · ΔP · k) / 1000 = ({calc.section4.L_d.toFixed(3)} · {collector.deltaP} · {section7.kFanReserve}) / 1000 ={' '}
              <b className="text-white">{section7.N_u_kW.toFixed(2)} кВт</b>
            </div>
            <div>
              Зэ = {section7.N_g_kWh.toFixed(0)} · {section7.electricityPrice} = {section7.Z_e.toFixed(1)} {currencyLabel}; За ={' '}
              {section7.Z_a.toFixed(1)} {currencyLabel}; Зр = {section7.Z_r.toFixed(1)} {currencyLabel}
            </div>
            <div>
              Зтек = {section7.Z_tek.toFixed(1)} {currencyLabel}/год; Эо = {section7.E_o.toFixed(1)} {currencyLabel}/год;{' '}
              <b className="text-emerald-400">Эх = {section7.E_h.toFixed(1)} {currencyLabel}/год</b>
            </div>
          </div>
        </div>

        <SvgDiagramFrame
          title="Эколого-экономические показатели принятого проекта (разд. 6–7)"
          subtitle="Полный ущерб до и после очистки, предотвращённый ущерб Упред, затраты Зтек и эффект Эх"
          svg={econSvg}
          fileName={`economics_project_${calc.city.id}`}
        />
      </div>
    </div>
  );
};
