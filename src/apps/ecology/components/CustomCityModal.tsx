/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модальное окно добавления и редактирования пользовательского города (климатология и роза ветров)
 */

import React, { useEffect, useMemo, useState } from 'react';
import { X, MapPin, Wind, Check, RotateCcw, Sparkles, AlertTriangle } from 'lucide-react';
import {
  CITIES_DATA,
  EcologyCityData,
  WIND_DIRECTION_LABELS,
  WIND_DIRECTION_ORDER,
  WindDirection,
  WindRose,
  generateCityCodeFromName,
  getAllCitiesMap,
  normalizeWindRose,
  sanitizeCityCode,
  saveCustomCity,
} from '../data/climate';
import { NumericInput } from './NumericInput';

interface CustomCityModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingCity?: EcologyCityData | null;
  templateCity?: EcologyCityData;
  onSaved?: (savedCity: EcologyCityData) => void;
}

const DEFAULT_ROSE: WindRose = {
  N: 12.5,
  NE: 12.5,
  E: 12.5,
  SE: 12.5,
  S: 12.5,
  SW: 12.5,
  W: 12.5,
  NW: 12.5,
};

export const CustomCityModal: React.FC<CustomCityModalProps> = ({
  isOpen,
  onClose,
  editingCity,
  templateCity,
  onSaved,
}) => {
  const isEditMode = Boolean(editingCity?.isCustom);

  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [isCodeManuallyEdited, setIsCodeManuallyEdited] = useState(false);
  const [region, setRegion] = useState('Республика Беларусь');
  const [A, setA] = useState<number>(160);
  const [t_v, setTv] = useState<number>(23.0);
  const [u_avg, setUavg] = useState<number>(3.8);
  const [eta_p, setEtaP] = useState<number>(1.0);
  const [windRose, setWindRose] = useState<WindRose>(DEFAULT_ROSE);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (editingCity && editingCity.isCustom) {
      setName(editingCity.name);
      setCode(editingCity.id);
      setIsCodeManuallyEdited(true);
      setRegion(editingCity.region);
      setA(editingCity.A);
      setTv(editingCity.t_v);
      setUavg(editingCity.u_avg);
      setEtaP(editingCity.eta_p);
      setWindRose({ ...editingCity.windRose });
    } else {
      const base = templateCity;
      setName('');
      setCode('');
      setIsCodeManuallyEdited(false);
      setRegion(base?.region || 'Республика Беларусь');
      setA(base?.A ?? 160);
      setTv(base?.t_v ?? 23.0);
      setUavg(base?.u_avg ?? 3.8);
      setEtaP(base?.eta_p ?? 1.0);
      setWindRose(base ? { ...base.windRose } : { ...DEFAULT_ROSE });
    }
  }, [isOpen, editingCity, templateCity]);

  const roseSum = useMemo(
    () => WIND_DIRECTION_ORDER.reduce((acc, d) => acc + (windRose[d] || 0), 0),
    [windRose]
  );

  if (!isOpen) return null;

  const handleNameChange = (val: string) => {
    setName(val);
    setError(null);
    if (!isEditMode && !isCodeManuallyEdited) {
      const taken = new Set(Object.keys(getAllCitiesMap()));
      setCode(val.trim() ? generateCityCodeFromName(val, taken) : '');
    }
  };

  const handleNormalizeRose = () => {
    setWindRose(normalizeWindRose(windRose));
  };

  const handleUniformRose = () => {
    setWindRose({ ...DEFAULT_ROSE });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanName = name.trim();
    if (cleanName.length < 2) {
      setError('Введите корректное название города (не менее 2 символов).');
      return;
    }
    const sanitizedCode =
      sanitizeCityCode(code) ||
      generateCityCodeFromName(cleanName, new Set(Object.keys(getAllCitiesMap())));

    if (CITIES_DATA[sanitizedCode]) {
      setError(
        `Шифр «${sanitizedCode}» зарезервирован встроенным справочником (${CITIES_DATA[sanitizedCode].name}). Укажите другой код, например «${sanitizedCode}2».`
      );
      return;
    }

    try {
      const saved = saveCustomCity({
        id: sanitizedCode,
        name: cleanName,
        region: region.trim() || 'Пользовательский город',
        A,
        t_v,
        u_avg,
        eta_p,
        windRose,
        isCustom: true,
      });
      onSaved?.(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить город.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Шапка */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-950/80">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-white">
                {isEditMode ? `Редактировать город: ${editingCity?.name}` : 'Добавить свой город в справочник'}
              </h2>
              <p className="text-[11px] text-slate-400">
                Климатология по СНиП 23-01-99* / ОНД-86 и повторяемость румбов розы ветров (%)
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

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Название, шифр, регион */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label className="text-xs font-medium text-slate-300 block">
                Название города <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="Например: Слуцк или Тверь"
                autoFocus
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-300 block">
                Шифр (код в строке)
              </label>
              <input
                type="text"
                value={code}
                disabled={isEditMode}
                onChange={(e) => {
                  setIsCodeManuallyEdited(true);
                  setCode(sanitizeCityCode(e.target.value));
                  setError(null);
                }}
                placeholder="СЛЦ"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs sm:text-sm font-mono uppercase text-emerald-300 placeholder-slate-500 focus:outline-none focus:border-emerald-500 disabled:opacity-60"
              />
            </div>

            <div className="sm:col-span-3 space-y-1">
              <label className="text-xs font-medium text-slate-300 block">
                Регион / область
              </label>
              <input
                type="text"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                placeholder="Например: Республика Беларусь (Минская обл.)"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Климатические параметры ОНД-86 */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-200">
                Климатические параметры (ОНД-86 / СНиП)
              </span>
              <div className="flex flex-wrap items-center gap-1 text-[10px]">
                <span className="text-slate-400 mr-1">Быстрый A:</span>
                {[140, 160, 180, 200, 250].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setA(val)}
                    className={`px-2 py-0.5 rounded border font-mono cursor-pointer transition ${
                      A === val
                        ? 'bg-emerald-600/30 border-emerald-500 text-emerald-200'
                        : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                    }`}
                  >
                    {val}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] text-slate-400 block">Стратификация A</label>
                <NumericInput
                  value={A}
                  min={100}
                  max={350}
                  onChange={(v) => v !== undefined && setA(v)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-slate-400 block">tв (жарк. мес.), °C</label>
                <NumericInput
                  value={t_v}
                  min={-20}
                  max={50}
                  onChange={(v) => v !== undefined && setTv(v)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-slate-400 block">Скорость uср, м/с</label>
                <NumericInput
                  value={u_avg}
                  min={0.5}
                  max={20}
                  onChange={(v) => v !== undefined && setUavg(v)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-slate-400 block">Рельеф ηр</label>
                <NumericInput
                  value={eta_p}
                  min={1.0}
                  max={4.0}
                  onChange={(v) => v !== undefined && setEtaP(v)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                />
              </div>
            </div>
          </div>

          {/* Роза ветров по 8 румбам */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <Wind className="w-3.5 h-3.5 text-sky-400" />
                <span>Роза ветров по 8 румбам, %</span>
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`text-xs font-mono font-bold ${
                    Math.abs(roseSum - 100) <= 0.2 ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  Σ = {roseSum.toFixed(1)}%
                </span>
                <button
                  type="button"
                  onClick={handleNormalizeRose}
                  className="px-2 py-1 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-[11px] text-sky-300 font-medium flex items-center gap-1 cursor-pointer"
                  title="Пропорционально привести сумму к 100.0%"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Привести к 100%</span>
                </button>
                <button
                  type="button"
                  onClick={handleUniformRose}
                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-300 flex items-center gap-1 cursor-pointer"
                  title="Заполнить по 12.5% для всех румбов"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>12.5%</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2.5">
              {WIND_DIRECTION_ORDER.map((dir: WindDirection) => (
                <div key={dir} className="space-y-1">
                  <label className="text-[11px] text-slate-400 font-semibold block">
                    {WIND_DIRECTION_LABELS[dir]} ({dir})
                  </label>
                  <NumericInput
                    value={windRose[dir]}
                    min={0}
                    max={1000}
                    onChange={(val) => {
                      if (val === undefined) return;
                      setWindRose((prev) => ({ ...prev, [dir]: val }));
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono text-white"
                  />
                </div>
              ))}
            </div>
            <p className="text-[11px] text-slate-500">
              При сохранении сумма румбов автоматически нормируется к 100,0%, если отличается от 100%.
            </p>
          </div>

          {/* Кнопки */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              data-testid="save-custom-city-btn"
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow"
            >
              <Check className="w-4 h-4" />
              <span>{isEditMode ? 'Сохранить изменения' : 'Добавить и выбрать город'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
