/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модальный редактор всех расчётных параметров курсовой работы по «Инженерной экологии»
 */

import React, { useState } from 'react';
import {
  X,
  Sliders,
  RotateCcw,
  Wind,
  Flame,
  Filter,
  Coins,
  Factory,
  AlertCircle,
  Shield,
} from 'lucide-react';
import {
  DecodedCipher,
  CalculationOverrides,
  EcologyEconomicsOverrides,
} from '../logic/decodeCipher';
import { FullCourseworkCalculation } from '../logic/calculations';
import {
  WIND_DIRECTION_LABELS,
  WIND_DIRECTION_ORDER,
  WindDirection,
  getCityById,
} from '../data/climate';
import {
  POLLUTANTS_STANDARDS,
  PollutantStandard,
  TERRITORY_ZONES,
} from '../data/ecologyCatalog';
import { NumericInput } from './NumericInput';

interface CalculationOverridesEditorProps {
  isOpen: boolean;
  onClose: () => void;
  cipher: DecodedCipher;
  calc: FullCourseworkCalculation;
  onUpdateCipher: (updated: DecodedCipher) => void;
  isAdminMode?: boolean;
  isCipherLocked?: boolean;
  isBasementLocked?: boolean;
}

type EditorTab = 'source' | 'climate' | 'fuel' | 'norms' | 'economics' | 'stamp';

export const CalculationOverridesEditor: React.FC<CalculationOverridesEditorProps> = ({
  isOpen,
  onClose,
  cipher,
  calc,
  onUpdateCipher,
  isAdminMode = false,
  isCipherLocked = false,
  isBasementLocked = false,
}) => {
  const [activeTab, setActiveTab] = useState<EditorTab>('source');

  if (!isOpen) return null;

  const isMainTabsLocked = !isAdminMode && isCipherLocked;
  const UNBLOCKED_OVERRIDE_KEYS = new Set<string>([
    'furnaceF',
    'furnaceAlpha',
    'furnaceQ3',
    'furnaceQ4',
    'furnaceR',
    'furnaceEtaSO2',
    'furnaceBeta',
    'kNo2Override',
    'collectorEtaAsh',
    'collectorEtaSO2',
    'collectorDeltaP',
    'collectorCapitalCost',
    'economicsOverrides',
  ]);
  const isActiveTabLocked =
    activeTab !== 'economics' && activeTab !== 'fuel' && isMainTabsLocked;

  const ov = cipher.overrides || {};
  const econ = ov.economicsOverrides || {};
  const baseCity = getCityById(cipher.cityCode, ov.customCityData);

  const updateOverrideFields = (patch: Partial<CalculationOverrides>) => {
    const entries = Object.entries(patch).filter(([k]) => {
      if (UNBLOCKED_OVERRIDE_KEYS.has(k)) return true;
      return !isMainTabsLocked;
    });
    if (entries.length === 0) return;

    const next: Record<string, unknown> = { ...ov };
    for (const [k, val] of entries) {
      if (val === undefined || val === null || (typeof val === 'number' && Number.isNaN(val))) {
        delete next[k];
      } else {
        next[k] = val;
      }
      if (k === 'collectorDeltaP' && next.economicsOverrides) {
        const nextEcon = { ...(next.economicsOverrides as EcologyEconomicsOverrides) };
        delete nextEcon.collectorDeltaP;
        if (Object.keys(nextEcon).length > 0) {
          next.economicsOverrides = nextEcon;
        } else {
          delete next.economicsOverrides;
        }
      }
      if (k === 'collectorCapitalCost' && next.economicsOverrides) {
        const nextEcon = { ...(next.economicsOverrides as EcologyEconomicsOverrides) };
        delete nextEcon.collectorCapitalCost;
        if (Object.keys(nextEcon).length > 0) {
          next.economicsOverrides = nextEcon;
        } else {
          delete next.economicsOverrides;
        }
      }
    }
    onUpdateCipher({
      ...cipher,
      overrides: Object.keys(next).length > 0 ? (next as CalculationOverrides) : undefined,
    });
  };

  const updateOverrideField = <K extends keyof CalculationOverrides>(
    field: K,
    val: CalculationOverrides[K] | undefined
  ) => {
    updateOverrideFields({ [field]: val } as Partial<CalculationOverrides>);
  };

  const updateDirectCipherField = <K extends keyof DecodedCipher>(
    field: K,
    val: DecodedCipher[K]
  ) => {
    onUpdateCipher({
      ...cipher,
      [field]: val,
    });
  };

  const updateEconField = <K extends keyof EcologyEconomicsOverrides>(
    field: K,
    val: EcologyEconomicsOverrides[K] | undefined
  ) => {
    const nextEcon: Record<string, unknown> = { ...econ };
    if (val === undefined || val === null || (typeof val === 'number' && Number.isNaN(val))) {
      delete nextEcon[field];
    } else {
      nextEcon[field] = val;
    }
    updateOverrideField(
      'economicsOverrides',
      Object.keys(nextEcon).length > 0 ? (nextEcon as EcologyEconomicsOverrides) : undefined
    );
  };

  const handleResetAll = () => {
    if (isMainTabsLocked) return;
    onUpdateCipher({
      ...cipher,
      overrides: {
        fuelAnnual: ov.fuelAnnual,
        operatingHours: ov.operatingHours,
        stackHeight: ov.stackHeight,
        gasVelocity: ov.gasVelocity,
        flueGasTemp: ov.flueGasTemp,
        controlPointX: ov.controlPointX,
        controlPointY: ov.controlPointY,
        controlPointDirection: ov.controlPointDirection,
      },
    });
  };

  const pollutantIds: PollutantStandard['id'][] = calc.section3.pollutants.map((p) => p.id);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-5xl max-h-[92vh] overflow-y-auto shadow-2xl flex flex-col text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-800 bg-slate-950/80 sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-600/20 text-emerald-400 border border-emerald-500/30">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100 flex items-center gap-2">
                <span>Редактор всех расчётных параметров («Инженерная экология»)</span>
                {isAdminMode && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-indigo-600/30 text-indigo-200 border border-indigo-500/40">
                    Мастер / Админ
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-400">
                Ручная корректировка климата, розы ветров, свойств топлива, топки, золоуловителя, ПДК и экономики разделов 6–7
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quick actions bar */}
        <div className="p-3 bg-slate-950/50 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-400">
            Активный город: <b className="text-white">{calc.city.name}</b> • Сумма розы ветров:{' '}
            <b
              className={
                Math.abs(calc.windRoseSum - 100) <= 0.5 ? 'text-emerald-400' : 'text-amber-400'
              }
            >
              {calc.windRoseSum.toFixed(1)}%
            </b>{' '}
            • Ведущий фактор: <b className="text-sky-300">{calc.section4.dominant.formula}</b>
          </span>
          <button
            type="button"
            disabled={isMainTabsLocked}
            onClick={handleResetAll}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            title="Сбросить справочные переопределения, оставив базовые параметры котельной"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Сбросить справочные правки</span>
          </button>
        </div>

        {/* Tab navigation bar */}
        <div className="flex flex-wrap border-b border-slate-800 bg-slate-950/30 text-xs px-2 pt-2 gap-1">
          {(
            [
              { id: 'source', label: '1. Котельная и труба', icon: Factory },
              { id: 'climate', label: '2. Климат и роза ветров', icon: Wind },
              { id: 'fuel', label: '3. Топливо, топка, очистка', icon: Flame },
              { id: 'norms', label: '4. ПДК, фон и F (ОНД-86)', icon: Filter },
              { id: 'economics', label: '5. Экономика (разд. 6–7)', icon: Coins },
              { id: 'stamp', label: '6. Штамп и титул', icon: Shield },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3 py-2 rounded-t-lg font-medium transition cursor-pointer flex items-center gap-1.5 shrink-0 ${
                  active
                    ? 'bg-slate-900 text-emerald-400 border-t-2 border-t-emerald-500 font-semibold border-x border-slate-800'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 space-y-5 text-xs flex-1">
          {isActiveTabLocked && (
            <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-500/40 text-amber-200 flex items-center gap-2 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
              <span>
                Параметры варианта зафиксированы после расчёта и доступны только для просмотра.
              </span>
            </div>
          )}
          {activeTab === 'fuel' && isMainTabsLocked && (
            <div className="p-3 rounded-xl bg-sky-950/40 border border-sky-500/30 text-sky-200 flex items-center gap-2 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 text-sky-400" />
              <span>
                Состав топлива зафиксирован за ключом; блоки «Параметры топки» и «Золоуловитель» открыты для редактирования.
              </span>
            </div>
          )}

          {/* TAB 1: Котельная и труба */}
          {activeTab === 'source' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                  <label className="text-[11px] text-slate-400 block">
                    Годовой расход топлива Bт ({calc.fuel.isGas ? 'тыс.м³/год' : 'т/год'}):
                  </label>
                  <NumericInput
                    min={1}
                    max={500000}
                    disabled={isMainTabsLocked}
                    value={calc.inputs.fuelAnnual}
                    onChange={(v) => v !== undefined && updateOverrideField('fuelAnnual', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
                <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                  <label className="text-[11px] text-slate-400 block">
                    Время работы котельной τ, ч/год:
                  </label>
                  <NumericInput
                    min={10}
                    max={8760}
                    disabled={isMainTabsLocked}
                    value={calc.inputs.operatingHours}
                    onChange={(v) => v !== undefined && updateOverrideField('operatingHours', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
                <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                  <label className="text-[11px] text-slate-400 block">Высота дымовой трубы H, м:</label>
                  <NumericInput
                    min={5}
                    max={250}
                    disabled={isMainTabsLocked}
                    value={calc.inputs.stackHeight}
                    onChange={(v) => v !== undefined && updateOverrideField('stackHeight', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
                <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                  <label className="text-[11px] text-slate-400 block">
                    Скорость выхода газов w₀, м/с:
                  </label>
                  <NumericInput
                    min={0.5}
                    max={40}
                    disabled={isMainTabsLocked}
                    value={calc.inputs.gasVelocity}
                    onChange={(v) => v !== undefined && updateOverrideField('gasVelocity', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
                <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                  <label className="text-[11px] text-slate-400 block">
                    Температура уходящих газов tд, °C:
                  </label>
                  <NumericInput
                    min={40}
                    max={800}
                    disabled={isMainTabsLocked}
                    value={calc.inputs.flueGasTemp}
                    onChange={(v) => v !== undefined && updateOverrideField('flueGasTemp', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
                <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                  <label className="text-[11px] text-slate-400 block">
                    Доля фоновой концентрации Cф / ПДКмр:
                  </label>
                  <NumericInput
                    min={0}
                    max={0.95}
                    disabled={isMainTabsLocked}
                    value={calc.inputs.backgroundFraction}
                    onChange={(v) =>
                      updateOverrideField(
                        'backgroundFraction',
                        v === undefined ? undefined : Math.max(0, Math.min(0.95, v))
                      )
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="font-bold text-slate-200">
                  Контрольная точка и режим скорости ветра для профиля C(y)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400 block">Расстояние X, м:</label>
                    <NumericInput
                      min={10}
                      max={20000}
                      disabled={isMainTabsLocked}
                      value={calc.inputs.controlPointX}
                      onChange={(v) => v !== undefined && updateOverrideField('controlPointX', v)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400 block">Поперечная Y, м:</label>
                    <NumericInput
                      min={0}
                      max={10000}
                      disabled={isMainTabsLocked}
                      value={calc.inputs.controlPointY}
                      onChange={(v) => v !== undefined && updateOverrideField('controlPointY', v)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400 block">Румб направления:</label>
                    <select
                      disabled={isMainTabsLocked}
                      value={calc.inputs.controlPointDirection}
                      onChange={(e) =>
                        updateOverrideField('controlPointDirection', e.target.value as WindDirection)
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white disabled:opacity-60"
                    >
                      {WIND_DIRECTION_ORDER.map((d) => (
                        <option key={d} value={d}>
                          {WIND_DIRECTION_LABELS[d]} ({d})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400 block">Скорость u в t_y:</label>
                    <select
                      disabled={isMainTabsLocked}
                      value={calc.inputs.windSpeedMode}
                      onChange={(e) =>
                        updateOverrideField('windSpeedMode', e.target.value as 'u_m' | 'u_avg')
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white disabled:opacity-60"
                    >
                      <option value="u_m">Опасная скорость uм ({calc.section5.u_m.toFixed(2)} м/с)</option>
                      <option value="u_avg">Среднегодовая uср ({calc.city.u_avg.toFixed(1)} м/с)</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Климат и роза ветров */}
          {activeTab === 'climate' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                  <label className="text-[11px] text-slate-400 block">
                    Коэффициент стратификации A (справ. {baseCity.A}):
                  </label>
                  <NumericInput
                    allowEmpty
                    disabled={isMainTabsLocked}
                    min={100}
                    max={300}
                    value={ov.cityA ?? calc.city.A}
                    onChange={(v) => updateOverrideField('cityA', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
                <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                  <label className="text-[11px] text-slate-400 block">
                    Температура самого жаркого месяца tв, °C:
                  </label>
                  <NumericInput
                    allowEmpty
                    disabled={isMainTabsLocked}
                    min={-10}
                    max={45}
                    value={ov.cityTv ?? calc.city.t_v}
                    onChange={(v) => updateOverrideField('cityTv', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
                <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                  <label className="text-[11px] text-slate-400 block">
                    Среднегодовая скорость ветра uср, м/с:
                  </label>
                  <NumericInput
                    allowEmpty
                    disabled={isMainTabsLocked}
                    min={0.5}
                    max={15}
                    value={ov.cityUavg ?? calc.city.u_avg}
                    onChange={(v) => updateOverrideField('cityUavg', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
                <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5">
                  <label className="text-[11px] text-slate-400 block">
                    Коэффициент рельефа ηр (равнина = 1.0):
                  </label>
                  <NumericInput
                    allowEmpty
                    disabled={isMainTabsLocked}
                    min={1}
                    max={4}
                    value={ov.cityEtaP ?? calc.city.eta_p}
                    onChange={(v) => updateOverrideField('cityEtaP', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-bold text-slate-200">
                    Роза ветров по 8 румбам, % (норма: сумма = 100%, P₀ = 12,5%)
                  </span>
                  {ov.windRoseOverride && !isMainTabsLocked && (
                    <button
                      type="button"
                      onClick={() => updateOverrideField('windRoseOverride', undefined)}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] cursor-pointer"
                    >
                      Сбросить к городу ({baseCity.name})
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {WIND_DIRECTION_ORDER.map((dir) => (
                    <div key={dir} className="space-y-1">
                      <label className="text-[11px] text-slate-400 block">
                        P({WIND_DIRECTION_LABELS[dir]}), %:
                      </label>
                      <NumericInput
                        min={0}
                        max={100}
                        disabled={isMainTabsLocked}
                        value={calc.windRose[dir]}
                        onChange={(v) => {
                          if (v === undefined) return;
                          updateOverrideField('windRoseOverride', {
                            ...(ov.windRoseOverride || {}),
                            [dir]: v,
                          });
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                      />
                    </div>
                  ))}
                </div>
                {Math.abs(calc.windRoseSum - 100) > 0.5 && (
                  <div className="p-2.5 rounded-lg bg-amber-950/40 border border-amber-500/40 text-amber-200 flex items-center gap-2 text-[11px]">
                    <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
                    <span>
                      Текущая сумма повторяемостей составляет {calc.windRoseSum.toFixed(1)}% вместо 100%.
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: Топливо, топка, очистка */}
          {activeTab === 'fuel' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="font-bold text-slate-200">
                  Состав топлива ({calc.fuel.name}) — табл. 6.12
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {(
                    [
                      ['fuelWp', 'W^p (влажность), %', calc.fuel.Wp, 0, 80],
                      ['fuelAp', 'A^p (зольность), %', calc.fuel.Ap, 0, 60],
                      ['fuelSp', 'S^p (сера), %', calc.fuel.Sp, 0, 10],
                      ['fuelQnp', 'Qн^p, МДж/кг (м³)', calc.fuel.Qnp, 1, 60],
                      ['fuelLg0', 'Lг^0, м³/кг (м³)', calc.fuel.Lg0, 1, 25],
                    ] as const
                  ).map(([key, label, val, min, max]) => (
                    <div key={key} className="space-y-1">
                      <label className="text-[11px] text-slate-400 block">{label}:</label>
                      <NumericInput
                        allowEmpty
                        disabled={isMainTabsLocked}
                        min={min}
                        max={max}
                        value={ov[key] ?? val}
                        onChange={(v) => updateOverrideField(key, v)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="font-bold text-slate-200">
                  Параметры топки ({calc.furnace.name}) и K_NO2 — табл. 6.13–6.14
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {(
                    [
                      ['furnaceF', 'Унос золы f', calc.furnace.f, 0, 1],
                      ['furnaceAlpha', 'Избыток воздуха α', calc.furnace.alpha, 1, 3],
                      ['furnaceQ3', 'Хим. неполнота q₃, %', calc.furnace.q3, 0, 15],
                      ['furnaceQ4', 'Мех. неполнота q₄, %', calc.furnace.q4, 0, 25],
                      ['furnaceR', 'Коэфф. R (CO)', calc.furnace.R, 0.1, 3],
                      ['furnaceEtaSO2', "Связывание SO₂ η'", calc.furnace.etaSO2_furnace, 0, 0.9],
                      ['furnaceBeta', 'Снижение NO₂ β', calc.furnace.beta, 0, 0.9],
                      ['kNo2Override', 'K_NO2 (рис. 6.2), кг/ГДж', calc.section3.K_NO2, 0.01, 1],
                    ] as const
                  ).map(([key, label, val, min, max]) => (
                    <div key={key} className="space-y-1">
                      <label className="text-[11px] text-slate-400 block">{label}:</label>
                      <NumericInput
                        allowEmpty
                        min={min}
                        max={max}
                        value={ov[key] ?? val}
                        onChange={(v) => updateOverrideField(key, v)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="font-bold text-slate-200">
                  Золоуловитель ({calc.collector.name}) — табл. 6.10
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400 block">КПД по золе ηз (0..0.999):</label>
                    <NumericInput
                      allowEmpty
                      min={0}
                      max={0.999}
                      value={ov.collectorEtaAsh ?? calc.collector.etaAsh}
                      onChange={(v) => updateOverrideField('collectorEtaAsh', v)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400 block">Улавливание SO₂ η'' (0..0.9):</label>
                    <NumericInput
                      allowEmpty
                      min={0}
                      max={0.9}
                      value={ov.collectorEtaSO2 ?? calc.collector.etaSO2_collector}
                      onChange={(v) => updateOverrideField('collectorEtaSO2', v)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400 block">Гидросопротивление ΔP, Па:</label>
                    <NumericInput
                      allowEmpty
                      min={0}
                      max={5000}
                      value={ov.collectorDeltaP ?? calc.collector.deltaP}
                      onChange={(v) => updateOverrideField('collectorDeltaP', v)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400 block">Капитальные затраты Зкап, у.е.:</label>
                    <NumericInput
                      allowEmpty
                      min={0}
                      max={1000000}
                      value={ov.collectorCapitalCost ?? calc.collector.capitalCost}
                      onChange={(v) => updateOverrideField('collectorCapitalCost', v)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: ПДК и коэффициент F */}
          {activeTab === 'norms' && (
            <div className="space-y-4">
              <div className="overflow-x-auto bg-slate-950/70 border border-slate-800 rounded-xl">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3">Вещество</th>
                      <th className="py-2.5 px-2">ПДКмр, мг/м³</th>
                      <th className="py-2.5 px-2">ПДКсс, мг/м³</th>
                      <th className="py-2.5 px-2">Фон Cф, мг/м³</th>
                      <th className="py-2.5 px-2">Коэфф. оседания F</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {pollutantIds.map((pid) => {
                      const row = calc.section3.pollutants.find((p) => p.id === pid)!;
                      const std = POLLUTANTS_STANDARDS[pid];
                      return (
                        <tr key={pid} className="hover:bg-slate-900/40">
                          <td className="py-2 px-3 font-medium text-white">
                            {std.name} <span className="text-sky-400 font-mono">({std.formula})</span>
                          </td>
                          <td className="py-2 px-2">
                            <NumericInput
                              allowEmpty
                              disabled={isMainTabsLocked}
                              min={0.0001}
                              max={100}
                              value={ov.pdkMrOverrides?.[pid] ?? row.pdkMr}
                              onChange={(v) =>
                                updateOverrideField('pdkMrOverrides', {
                                  ...(ov.pdkMrOverrides || {}),
                                  [pid]: v,
                                })
                              }
                              className="w-28 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white font-mono"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <NumericInput
                              allowEmpty
                              disabled={isMainTabsLocked}
                              min={0.0001}
                              max={100}
                              value={ov.pdkSsOverrides?.[pid] ?? row.pdkSs}
                              onChange={(v) =>
                                updateOverrideField('pdkSsOverrides', {
                                  ...(ov.pdkSsOverrides || {}),
                                  [pid]: v,
                                })
                              }
                              className="w-28 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white font-mono"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <NumericInput
                              allowEmpty
                              disabled={isMainTabsLocked}
                              min={0}
                              max={100}
                              value={ov.cBackgroundOverrides?.[pid] ?? +row.cBackground.toFixed(4)}
                              onChange={(v) =>
                                updateOverrideField('cBackgroundOverrides', {
                                  ...(ov.cBackgroundOverrides || {}),
                                  [pid]: v,
                                })
                              }
                              className="w-28 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white font-mono"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <NumericInput
                              allowEmpty
                              disabled={isMainTabsLocked}
                              min={1}
                              max={3}
                              value={ov.fFactorOverrides?.[pid] ?? row.F}
                              onChange={(v) =>
                                updateOverrideField('fFactorOverrides', {
                                  ...(ov.fFactorOverrides || {}),
                                  [pid]: v,
                                })
                              }
                              className="w-24 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white font-mono"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 5: Экономика разделов 6-7 */}
          {activeTab === 'economics' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                  <label className="text-[11px] text-slate-400 block">Валюта / Единицы экономики:</label>
                  <select
                    value={econ.currencyUnit ?? 'u.e.'}
                    onChange={(e) => updateEconField('currencyUnit', e.target.value as 'u.e.' | 'BYN')}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                  >
                    <option value="u.e.">Условные единицы (у.е.)</option>
                    <option value="BYN">Белорусские рубли (BYN)</option>
                  </select>
                </div>
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                  <label className="text-[11px] text-slate-400 block">Удельный ущерб γ, у.е./усл.т:</label>
                  <NumericInput
                    allowEmpty
                    min={0.1}
                    max={100}
                    value={econ.gamma ?? calc.section6.gamma}
                    onChange={(v) => updateEconField('gamma', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                  <label className="text-[11px] text-slate-400 block">Тип территории (δ, табл. 6.17):</label>
                  <select
                    value={econ.zoneId ?? 'rural'}
                    onChange={(e) => {
                      const z = TERRITORY_ZONES.find((item) => item.id === e.target.value);
                      updateOverrideField('economicsOverrides', {
                        ...econ,
                        zoneId: e.target.value,
                        delta: z?.delta ?? econ.delta,
                      });
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                  >
                    {TERRITORY_ZONES.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name} (δ = {z.delta})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                  <label className="text-[11px] text-slate-400 block">Опасность δ (ручное):</label>
                  <NumericInput
                    allowEmpty
                    min={0.1}
                    max={20}
                    value={econ.delta ?? calc.section6.delta}
                    onChange={(v) => updateEconField('delta', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                  <label className="text-[11px] text-slate-400 block">Кратность штрафа (&gt; НДВ):</label>
                  <NumericInput
                    allowEmpty
                    min={1}
                    max={50}
                    value={econ.penaltyMultiplier ?? calc.section6.penaltyMultiplier}
                    onChange={(v) => updateEconField('penaltyMultiplier', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                  <label className="text-[11px] text-slate-400 block">
                    Поправка f_ущ (авт. {calc.section6.fDamage.toFixed(3)}):
                  </label>
                  <NumericInput
                    allowEmpty
                    min={0.05}
                    max={50}
                    value={econ.fDamageOverride ?? calc.section6.fDamage}
                    onChange={(v) => updateEconField('fDamageOverride', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                  <label className="text-[11px] text-slate-400 block">Рассеивание тв. частиц fтв:</label>
                  <NumericInput
                    allowEmpty
                    min={0.05}
                    max={50}
                    value={econ.fSolid ?? calc.section6.fSolid}
                    onChange={(v) => updateEconField('fSolid', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                  <label className="text-[11px] text-slate-400 block">Рассеивание газов fгаз:</label>
                  <NumericInput
                    allowEmpty
                    min={0.05}
                    max={50}
                    value={econ.fGas ?? calc.section6.fGas}
                    onChange={(v) => updateEconField('fGas', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                  <label className="text-[11px] text-slate-400 block">Тариф Сэ, у.е./(кВт·ч):</label>
                  <NumericInput
                    allowEmpty
                    min={0.001}
                    max={5}
                    value={econ.electricityPrice ?? calc.section7.electricityPrice}
                    onChange={(v) => updateEconField('electricityPrice', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                  <label className="text-[11px] text-slate-400 block">Запас вентилятора k:</label>
                  <NumericInput
                    allowEmpty
                    min={1}
                    max={3}
                    value={econ.kFanReserve ?? calc.section7.kFanReserve}
                    onChange={(v) => updateEconField('kFanReserve', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                  <label className="text-[11px] text-slate-400 block">Амортизация αа:</label>
                  <NumericInput
                    allowEmpty
                    min={0}
                    max={1}
                    value={econ.amortizationRate ?? calc.section7.amortizationRate}
                    onChange={(v) => updateEconField('amortizationRate', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                  <label className="text-[11px] text-slate-400 block">Текущий ремонт αр:</label>
                  <NumericInput
                    allowEmpty
                    min={0}
                    max={1}
                    value={econ.repairRate ?? calc.section7.repairRate}
                    onChange={(v) => updateEconField('repairRate', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1">
                  <label className="text-[11px] text-slate-400 block">Коэфф. эффективности kн:</label>
                  <NumericInput
                    allowEmpty
                    min={0.01}
                    max={1}
                    value={econ.normEfficiency ?? calc.section7.normEfficiency}
                    onChange={(v) => updateEconField('normEfficiency', v)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: Штамп и титул */}
          {activeTab === 'stamp' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                <div className="font-bold text-slate-200">
                  Реквизиты штампа чертежа и титульного листа (доступны всегда, не блокируются)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400 block">ФИО студента:</label>
                    <input
                      type="text"
                      value={cipher.studentName ?? ''}
                      onChange={(e) => updateDirectCipherField('studentName', e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400 block">Учебная группа:</label>
                    <input
                      type="text"
                      value={cipher.groupName ?? ''}
                      onChange={(e) => updateDirectCipherField('groupName', e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400 block">Преподаватель / Руководитель:</label>
                    <input
                      type="text"
                      value={cipher.reviewerName ?? ''}
                      onChange={(e) => updateDirectCipherField('reviewerName', e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400 block">Учебный год:</label>
                    <input
                      type="text"
                      value={cipher.academicYear ?? ''}
                      onChange={(e) => updateDirectCipherField('academicYear', e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400 block">Шифр задания (код):</label>
                    <input
                      type="text"
                      value={cipher.taskCipherCode ?? ''}
                      onChange={(e) => updateDirectCipherField('taskCipherCode', e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-slate-400 block">Тип объекта:</label>
                    <select
                      value={cipher.buildingType ?? 'Котельная'}
                      onChange={(e) => updateDirectCipherField('buildingType', e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white"
                    >
                      <option value="Котельная">Котельная</option>
                      <option value="Промкотельная">Промкотельная</option>
                      <option value="ТЭЦ">ТЭЦ</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/80 flex items-center justify-between gap-2 text-xs sticky bottom-0">
          <span className="text-slate-400">
            Все графики, таблицы, Excel, Word и PDF пересчитываются мгновенно.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition cursor-pointer"
          >
            Применить и закрыть
          </button>
        </div>
      </div>
    </div>
  );
};
