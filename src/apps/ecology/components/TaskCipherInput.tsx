/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Раздел 1: Исходные данные задания, климатология города, роза ветров, топливо, топка, труба и фиксация варианта
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Flame,
  Wind,
  MapPin,
  Calculator,
  Lock,
  Unlock,
  RotateCcw,
  Sliders,
  FileSpreadsheet,
  FileText,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
  Factory,
  User,
  Plus,
  Pencil,
  Trash2,
  Send,
} from 'lucide-react';
import {
  DecodedCipher,
  CalculationOverrides,
  KHABAROVSK_DM_CIPHER,
  formatCipherString,
  parseTaskCipher,
} from '../logic/decodeCipher';
import { FullCourseworkCalculation } from '../logic/calculations';
import {
  DEFAULT_CITY_ID,
  EcologyCityData,
  WIND_DIRECTION_LABELS,
  WIND_DIRECTION_ORDER,
  WindDirection,
  deleteCustomCity,
  getAllCitiesMap,
  getCityById,
  normalizeWindRose,
  subscribeCustomCities,
} from '../data/climate';
import {
  COLLECTORS_CATALOG,
  FUELS_CATALOG,
  FURNACES_CATALOG,
} from '../data/ecologyCatalog';
import { PRESET_PROJECTS } from '../db/projectsDb';
import { NumericInput } from './NumericInput';
import { CustomCityModal } from './CustomCityModal';
import { LicenseScope } from '../logic/licenseBridge';

interface TaskCipherInputProps {
  cipher: DecodedCipher;
  draftCipher: DecodedCipher;
  calc: FullCourseworkCalculation;
  onChangeCipher: (next: DecodedCipher) => void;
  onChangeDraftCipher: (next: DecodedCipher) => void;
  onUpdateUnblockedParams: (patch: {
    roofCode?: string;
    basementCode?: string;
    overrides?: Partial<CalculationOverrides>;
  }) => void;
  onCommitCipher: () => void;
  onResetDraftCipher: () => void;
  onUpdateStudentInfo: (patch: { studentName?: string; groupName?: string; reviewerName?: string }) => void;
  isCipherLocked: boolean;
  onOpenOverridesEditor: () => void;
  onExportExcel: () => void;
  onExportWord: () => void;
  isCipherLicensed: boolean;
  isBasementLicensed: boolean;
  onRequireCipherLicense: (msg?: string) => void;
  onBackToLauncher?: () => void;
  onOpenChangeRequest?: (scope?: LicenseScope) => void;
}

export const TaskCipherInput: React.FC<TaskCipherInputProps> = ({
  cipher,
  draftCipher,
  calc,
  onChangeCipher,
  onChangeDraftCipher,
  onUpdateUnblockedParams,
  onCommitCipher,
  onResetDraftCipher,
  onUpdateStudentInfo,
  isCipherLocked,
  onOpenOverridesEditor,
  onExportExcel,
  onExportWord,
  isCipherLicensed,
  isBasementLicensed,
  onRequireCipherLicense,
  onBackToLauncher,
  onOpenChangeRequest,
}) => {
  const activeCipher = isCipherLocked ? cipher : draftCipher;
  const ov = activeCipher.overrides || {};

  const [cipherInputText, setCipherInputText] = useState(activeCipher.rawCipher);
  const [citySearch, setCitySearch] = useState('');
  const [citiesMap, setCitiesMap] = useState<Record<string, EcologyCityData>>(() => getAllCitiesMap());
  const [isCityModalOpen, setIsCityModalOpen] = useState(false);
  const [editingCustomCity, setEditingCustomCity] = useState<EcologyCityData | null>(null);

  useEffect(() => {
    setCipherInputText(activeCipher.rawCipher);
  }, [activeCipher.rawCipher]);

  useEffect(() => {
    setCitiesMap(getAllCitiesMap());
    return subscribeCustomCities(() => {
      setCitiesMap(getAllCitiesMap());
    });
  }, []);

  const selectedCity = getCityById(activeCipher.cityCode, activeCipher.overrides?.customCityData);
  const selectedFuel = FUELS_CATALOG[activeCipher.wallCode] ?? FUELS_CATALOG.gorlovsky_dm;
  const selectedFurnace = FURNACES_CATALOG[activeCipher.roofCode] ?? FURNACES_CATALOG.pneumo_grate;
  const selectedCollector =
    COLLECTORS_CATALOG[activeCipher.basementCode] ?? COLLECTORS_CATALOG.cyclone_cn15;

  const isDirty = useMemo(
    () => JSON.stringify(draftCipher) !== JSON.stringify(cipher),
    [draftCipher, cipher]
  );

  const filteredCities = useMemo(() => {
    const q = citySearch.trim().toLowerCase().replace(/ё/g, 'е');
    const list = Object.values(citiesMap);
    const matched = !q
      ? list
      : list.filter(
          (c) =>
            c.name.toLowerCase().replace(/ё/g, 'е').includes(q) ||
            c.id.toLowerCase().includes(q) ||
            c.region.toLowerCase().replace(/ё/g, 'е').includes(q)
        );
    if (selectedCity && !matched.some((c) => c.id === selectedCity.id)) {
      return [selectedCity, ...matched];
    }
    return matched;
  }, [citiesMap, citySearch, selectedCity]);

  const customCitiesList = useMemo(
    () => filteredCities.filter((c) => c.isCustom),
    [filteredCities]
  );
  const groupedBuiltinCities = useMemo(() => {
    const builtins = filteredCities.filter((c) => !c.isCustom);
    const byName = (a: EcologyCityData, b: EcologyCityData) => a.name.localeCompare(b.name, 'ru');
    const belarus = builtins.filter((c) => c.region.includes('Беларусь')).sort(byName);
    const russia = builtins.filter(
      (c) => c.region.includes('Российская Федерация') || c.region.includes('Хабаровский') || c.region.includes('Калининградская')
    ).sort(byName);
    const ukraine = builtins.filter((c) => c.region.includes('Украина') || c.region.includes('Крым')).sort(byName);
    const moldova = builtins.filter((c) => c.region.includes('Молдова')).sort(byName);
    const other = builtins
      .filter((c) => !belarus.includes(c) && !russia.includes(c) && !ukraine.includes(c) && !moldova.includes(c))
      .sort(byName);
    return [
      { label: `Республика Беларусь (${belarus.length})`, items: belarus },
      { label: `Российская Федерация (${russia.length})`, items: russia },
      { label: `Украина (${ukraine.length})`, items: ukraine },
      { label: `Республика Молдова (${moldova.length})`, items: moldova },
      { label: `СНГ и Балтия (${other.length})`, items: other },
    ].filter((g) => g.items.length > 0);
  }, [filteredCities]);

  const updateDraft = (updater: (prev: DecodedCipher) => DecodedCipher) => {
    if (!isCipherLicensed) {
      onRequireCipherLicense('Для изменения исходных данных задания активируйте 1-й ключ доступа.');
      return;
    }
    if (isCipherLocked) {
      return;
    }
    const next = updater(draftCipher);
    next.rawCipher = formatCipherString(next);
    setCipherInputText(next.rawCipher);
    onChangeDraftCipher(next);
  };

  const patchOverrides = (patch: Partial<CalculationOverrides>) => {
    if (!isCipherLicensed) {
      onRequireCipherLicense('Для изменения исходных параметров активируйте 1-й ключ доступа.');
      return;
    }
    if (isCipherLocked) {
      return;
    }
    updateDraft((prev) => ({
      ...prev,
      overrides: { ...(prev.overrides || {}), ...patch },
      floorsCount:
        patch.stackHeight !== undefined ? Math.round(patch.stackHeight) : prev.floorsCount,
      insulationCode:
        patch.fuelAnnual !== undefined ? `B${Math.round(patch.fuelAnnual)}` : prev.insulationCode,
    }));
  };

  const patchUnblockedParams = (patch: {
    roofCode?: string;
    basementCode?: string;
    overrides?: Partial<CalculationOverrides>;
  }) => {
    const isSelectSwitch = patch.roofCode !== undefined || patch.basementCode !== undefined;
    if (isSelectSwitch && isCipherLicensed && !isCipherLocked) {
      const next: DecodedCipher = {
        ...draftCipher,
        ...(patch.roofCode !== undefined ? { roofCode: patch.roofCode } : {}),
        ...(patch.basementCode !== undefined ? { basementCode: patch.basementCode } : {}),
        overrides: {
          ...(draftCipher.overrides || {}),
          ...(patch.overrides || {}),
        },
      };
      next.rawCipher = formatCipherString(next);
      setCipherInputText(next.rawCipher);
      onChangeDraftCipher(next);
      return;
    }
    onUpdateUnblockedParams(patch);
  };

  const handleApplyRawCipher = () => {
    if (!isCipherLicensed) {
      onRequireCipherLicense();
      return;
    }
    if (isCipherLocked) return;
    const parsed = parseTaskCipher(cipherInputText);
    const nextOverrides: CalculationOverrides = {
      ...(draftCipher.overrides || {}),
      ...(parsed.overrides || {}),
    };
    if (parsed.overrides?.collectorEtaAsh === undefined) {
      delete nextOverrides.collectorEtaAsh;
    }
    const next: DecodedCipher = {
      ...draftCipher,
      ...parsed,
      overrides: nextOverrides,
    };
    next.rawCipher = formatCipherString(next);
    setCipherInputText(next.rawCipher);
    onChangeDraftCipher(next);
  };

  const handleApplyPreset = (presetCipher: DecodedCipher) => {
    if (!isCipherLicensed) {
      onRequireCipherLicense('Для переключения на другой эталонный вариант активируйте 1-й ключ.');
      return;
    }
    if (isCipherLocked) return;
    const cloned = JSON.parse(JSON.stringify(presetCipher)) as DecodedCipher;
    setCipherInputText(cloned.rawCipher);
    onChangeDraftCipher(cloned);
  };

  const currentRose = {
    ...selectedCity.windRose,
    ...(ov.windRoseOverride || {}),
  };
  const roseSum = WIND_DIRECTION_ORDER.reduce((acc, dir) => acc + (currentRose[dir] || 0), 0);

  return (
    <div className="space-y-6">
      {/* Статус доступа и кнопка "Рассчитать" */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-xs font-bold">
              <Factory className="w-3.5 h-3.5" />
              <span>Раздел 1–2 · Характеристика объекта и климат</span>
            </span>
            {isCipherLocked ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 text-xs font-semibold">
                <Lock className="w-3.5 h-3.5" />
                <span>Вариант зафиксирован за ключом</span>
              </span>
            ) : isCipherLicensed ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-300 border border-sky-500/30 text-xs font-semibold">
                <Unlock className="w-3.5 h-3.5" />
                <span>Редактирование открыто</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30 text-xs font-semibold">
                <KeyRound className="w-3.5 h-3.5" />
                <span>Демо-режим (Эталон: Хабаровск, ДМ)</span>
              </span>
            )}
          </div>
          <div className="text-xs font-mono text-slate-300 break-all">
            Текущий шифр: <span className="text-white font-semibold">{calc.cipher.rawCipher}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isCipherLicensed && onBackToLauncher && (
            <button
              type="button"
              onClick={onBackToLauncher}
              className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Ввести ключ на главной</span>
            </button>
          )}
          {isDirty && !isCipherLocked && isCipherLicensed && (
            <button
              type="button"
              onClick={onResetDraftCipher}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Отменить правки</span>
            </button>
          )}
          <button
            type="button"
            onClick={onCommitCipher}
            data-testid="commit-cipher-btn"
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-lg shadow-emerald-950/50"
          >
            <Calculator className="w-4 h-4" />
            <span>{isCipherLocked ? 'Вариант рассчитан и зафиксирован' : 'Рассчитать и зафиксировать'}</span>
          </button>
          {isCipherLicensed && onOpenChangeRequest && (
            <button
              type="button"
              data-testid="task-change-request-btn"
              onClick={() => onOpenChangeRequest('cipher')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer border ${
                isCipherLocked
                  ? 'bg-amber-600/20 hover:bg-amber-600/30 text-amber-200 border-amber-500/40'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
              }`}
            >
              <Send className="w-3.5 h-3.5 text-amber-300" />
              <span>Запросить изменение</span>
            </button>
          )}
        </div>
      </div>

      {/* Быстрые пресеты + строка шифра */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-sky-400" />
              <span>Готовые эталонные варианты и парсер шифра</span>
            </h2>
            <p className="text-xs text-slate-400">
              Выберите эталонный вариант или введите шифр в формате «Котельная – ХАБ – ДМ – ТПР – ЦН15 – η0.78 – B1540 – T1600-H27»
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenOverridesEditor}
              className="px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/40 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Тонкая настройка</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {PRESET_PROJECTS.map((p) => (
            <button
              key={p.id}
              type="button"
              disabled={isCipherLocked}
              onClick={() => handleApplyPreset(p.cipher)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer disabled:opacity-50 ${
                activeCipher.cityCode === p.cipher.cityCode &&
                activeCipher.wallCode === p.cipher.wallCode
                  ? 'bg-blue-600/25 border-blue-500 text-blue-200'
                  : 'bg-slate-950 border-slate-800 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {p.name}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={cipherInputText}
            disabled={isCipherLocked || !isCipherLicensed}
            onChange={(e) => setCipherInputText(e.target.value)}
            placeholder="Котельная – ХАБ – ДМ – ТПР – ЦН15 – η0.78 – B1540 – T1600-H27"
            className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 disabled:opacity-60"
          />
          <button
            type="button"
            disabled={isCipherLocked || !isCipherLicensed}
            onClick={handleApplyRawCipher}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer transition shrink-0"
          >
            Расшифровать строку
          </button>
        </div>
      </div>

      {/* Сетка основных выборов: Город + Топливо/Топка/Золоуловитель + Котельная/Труба */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Блок А: Город и климатология */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <MapPin className="w-4 h-4 text-emerald-400" />
              <span>1. Район строительства и климатология ({Object.keys(citiesMap).length} гор.)</span>
            </h3>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-mono text-emerald-300 bg-emerald-950/60 border border-emerald-700/40 px-2 py-0.5 rounded">
                {selectedCity.id}
                {selectedCity.isCustom ? ' · свой' : ''}
              </span>
              {selectedCity.isCustom && !isCipherLocked && isCipherLicensed && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCustomCity(selectedCity);
                      setIsCityModalOpen(true);
                    }}
                    className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 cursor-pointer"
                    title="Редактировать параметры этого пользовательского города"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      deleteCustomCity(selectedCity.id);
                      updateDraft((prev) => ({
                        ...prev,
                        cityCode: DEFAULT_CITY_ID,
                        overrides: {
                          ...(prev.overrides || {}),
                          customCityData: undefined,
                          cityA: undefined,
                          cityTv: undefined,
                          cityUavg: undefined,
                          cityEtaP: undefined,
                          windRoseOverride: undefined,
                        },
                      }));
                    }}
                    className="p-1 rounded bg-slate-800 hover:bg-rose-950 text-rose-300 border border-slate-700 cursor-pointer"
                    title="Удалить пользовательский город"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  if (!isCipherLicensed) {
                    onRequireCipherLicense('Для добавления своего города активируйте 1-й ключ доступа.');
                    return;
                  }
                  setEditingCustomCity(null);
                  setIsCityModalOpen(true);
                }}
                disabled={isCipherLocked}
                data-testid="add-custom-city-btn"
                className="px-2 py-0.5 rounded bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/40 text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40"
                title="Добавить свой город в справочник"
              >
                <Plus className="w-3 h-3" />
                <span>Свой город</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs text-slate-400 block">Поиск и выбор города</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={citySearch}
                  onChange={(e) => setCitySearch(e.target.value)}
                  placeholder="Поиск города, региона или кода..."
                  className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
                <select
                  value={activeCipher.cityCode}
                  disabled={isCipherLocked || !isCipherLicensed}
                  onChange={(e) => {
                    const nextCode = e.target.value;
                    const chosen = getCityById(nextCode);
                    updateDraft((prev) => ({
                      ...prev,
                      cityCode: nextCode,
                      overrides: {
                        ...(prev.overrides || {}),
                        customCityData: chosen.isCustom ? chosen : undefined,
                        cityA: undefined,
                        cityTv: undefined,
                        cityUavg: undefined,
                        cityEtaP: undefined,
                        windRoseOverride: undefined,
                      },
                    }));
                  }}
                  className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 disabled:opacity-60"
                >
                  {customCitiesList.length > 0 && (
                    <optgroup label={`Пользовательские города (${customCitiesList.length})`}>
                      {customCitiesList.map((c) => (
                        <option key={c.id} value={c.id}>
                          ★ г. {c.name} (A={c.A}, tв={c.t_v}°C)
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {groupedBuiltinCities.map((group) => (
                    <optgroup key={group.label} label={group.label}>
                      {group.items.map((c) => (
                        <option key={c.id} value={c.id}>
                          г. {c.name} (A={c.A}, tв={c.t_v}°C)
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-slate-400 block">Стратификация A</label>
              <NumericInput
                value={ov.cityA ?? selectedCity.A}
                min={100}
                max={300}
                disabled={isCipherLocked || !isCipherLicensed}
                onChange={(val) => patchOverrides({ cityA: val })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs text-slate-400 block">tв (самого жаркого мес.), °C</label>
              <NumericInput
                value={ov.cityTv ?? selectedCity.t_v}
                min={5}
                max={45}
                disabled={isCipherLocked || !isCipherLicensed}
                onChange={(val) => patchOverrides({ cityTv: val })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs text-slate-400 block">Скорость ветра uср, м/с</label>
              <NumericInput
                value={ov.cityUavg ?? selectedCity.u_avg}
                min={0.5}
                max={15}
                disabled={isCipherLocked || !isCipherLicensed}
                onChange={(val) => patchOverrides({ cityUavg: val })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs text-slate-400 block">Рельеф местности ηр</label>
              <NumericInput
                value={ov.cityEtaP ?? selectedCity.eta_p}
                min={1.0}
                max={3.0}
                disabled={isCipherLocked || !isCipherLicensed}
                onChange={(val) => patchOverrides({ cityEtaP: val })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-white"
              />
            </div>
          </div>

          {/* Роза ветров по 8 румбам */}
          <div className="pt-2 border-t border-slate-800 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-200 flex items-center gap-1.5">
                <Wind className="w-3.5 h-3.5 text-sky-400" />
                <span>Роза ветров по 8 румбам, % (ср. P₀ = 12.5%)</span>
              </span>
              <div className="flex items-center gap-2">
                {Math.abs(roseSum - 100) > 0.2 && isCipherLicensed && !isCipherLocked && (
                  <button
                    type="button"
                    onClick={() => patchOverrides({ windRoseOverride: normalizeWindRose(currentRose) })}
                    className="px-2 py-0.5 rounded bg-sky-600/20 hover:bg-sky-600/35 text-sky-300 border border-sky-500/40 text-[10px] font-semibold cursor-pointer"
                  >
                    Нормировать до 100%
                  </button>
                )}
                <span
                  className={`font-mono font-bold ${
                    Math.abs(roseSum - 100) <= 0.5 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  Σ = {roseSum.toFixed(1)}%
                </span>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {WIND_DIRECTION_ORDER.map((dir) => (
                <div key={dir} className="space-y-1">
                  <label className="text-[11px] text-slate-400 block font-semibold">
                    {WIND_DIRECTION_LABELS[dir]}
                  </label>
                  <NumericInput
                    value={currentRose[dir]}
                    min={0}
                    max={100}
                    disabled={isCipherLocked || !isCipherLicensed}
                    onChange={(val) => {
                      if (val === undefined) return;
                      patchOverrides({
                        windRoseOverride: {
                          ...currentRose,
                          [dir]: val,
                        },
                      });
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono text-white"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Блок Б: Топливо, Топка и Золоуловитель */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Flame className="w-4 h-4 text-amber-400" />
            <span>2. Топливо (табл. 6.12), топка и золоуловитель</span>
          </h3>

          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs text-slate-400 block">Вид и марка топлива (табл. 6.12)</label>
              <select
                value={activeCipher.wallCode}
                disabled={isCipherLocked || !isCipherLicensed}
                onChange={(e) => {
                  const fuelId = e.target.value;
                  const fSpec = FUELS_CATALOG[fuelId];
                  updateDraft((prev) => ({
                    ...prev,
                    wallCode: fuelId,
                    roofCode:
                      fSpec?.isGas || fSpec?.isLiquid
                        ? 'gas_mazut_burner'
                        : prev.roofCode === 'gas_mazut_burner'
                        ? 'pneumo_grate'
                        : prev.roofCode,
                    overrides: {
                      ...(prev.overrides || {}),
                      fuelWp: undefined,
                      fuelAp: undefined,
                      fuelSp: undefined,
                      fuelQnp: undefined,
                      fuelLg0: undefined,
                    },
                  }));
                }}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500 disabled:opacity-60"
              >
                {Array.from(new Set(Object.values(FUELS_CATALOG).map((f) => f.basin))).map((basin) => (
                  <optgroup key={basin} label={basin}>
                    {Object.values(FUELS_CATALOG)
                      .filter((f) => f.basin === basin)
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name} (Qнр={f.Qnp}, Ap={f.Ap}%, Sp={f.Sp}%)
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </div>

            {/* Характеристики топлива (редактируемые) */}
            <div className="grid grid-cols-5 gap-2 bg-slate-950/70 border border-slate-800 rounded-xl p-2.5">
              <div>
                <label className="text-[10px] text-slate-400 block">Wᵖ, %</label>
                <NumericInput
                  value={ov.fuelWp ?? selectedFuel.Wp}
                  min={0}
                  max={80}
                  disabled={isCipherLocked || !isCipherLicensed}
                  onChange={(v) => patchOverrides({ fuelWp: v })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block">Aᵖ, %</label>
                <NumericInput
                  value={ov.fuelAp ?? selectedFuel.Ap}
                  min={0}
                  max={70}
                  disabled={isCipherLocked || !isCipherLicensed}
                  onChange={(v) => patchOverrides({ fuelAp: v })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block">Sᵖ, %</label>
                <NumericInput
                  value={ov.fuelSp ?? selectedFuel.Sp}
                  min={0}
                  max={10}
                  disabled={isCipherLocked || !isCipherLicensed}
                  onChange={(v) => patchOverrides({ fuelSp: v })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block">Qнᵖ, МДж</label>
                <NumericInput
                  value={ov.fuelQnp ?? selectedFuel.Qnp}
                  min={1}
                  max={60}
                  disabled={isCipherLocked || !isCipherLicensed}
                  onChange={(v) => patchOverrides({ fuelQnp: v })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block">Lг⁰, м³</label>
                <NumericInput
                  value={ov.fuelLg0 ?? selectedFuel.Lg0}
                  min={1}
                  max={25}
                  disabled={isCipherLocked || !isCipherLicensed}
                  onChange={(v) => patchOverrides({ fuelLg0: v })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono text-white"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-slate-400 block">Тип топочного устройства (табл. 6.13–6.14)</label>
              <select
                value={activeCipher.roofCode}
                disabled={!isCipherLicensed}
                onChange={(e) => {
                  const fnId = e.target.value;
                  patchUnblockedParams({
                    roofCode: fnId,
                    overrides: {
                      furnaceF: undefined,
                      furnaceAlpha: undefined,
                      furnaceQ3: undefined,
                      furnaceQ4: undefined,
                      furnaceR: undefined,
                      furnaceEtaSO2: undefined,
                      furnaceBeta: undefined,
                    },
                  });
                }}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500 disabled:opacity-60"
              >
                {Object.values(FURNACES_CATALOG).map((fn) => (
                  <option key={fn.id} value={fn.id}>
                    {fn.name} (α={fn.alpha}, f={fn.f})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-5 gap-2 bg-slate-950/70 border border-slate-800 rounded-xl p-2.5 text-xs">
              <div>
                <label className="text-[10px] text-slate-400 block">fун</label>
                <NumericInput
                  allowEmpty
                  value={ov.furnaceF ?? selectedFurnace.f}
                  min={0}
                  max={0.05}
                  data-testid="cipher-furnace-f"
                  onChange={(v) => patchUnblockedParams({ overrides: { furnaceF: v } })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block">α</label>
                <NumericInput
                  allowEmpty
                  value={ov.furnaceAlpha ?? selectedFurnace.alpha}
                  min={1}
                  max={3}
                  onChange={(v) => patchUnblockedParams({ overrides: { furnaceAlpha: v } })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block">q₃, %</label>
                <NumericInput
                  allowEmpty
                  value={ov.furnaceQ3 ?? selectedFurnace.q3}
                  min={0}
                  max={10}
                  onChange={(v) => patchUnblockedParams({ overrides: { furnaceQ3: v } })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block">q₄, %</label>
                <NumericInput
                  allowEmpty
                  value={ov.furnaceQ4 ?? selectedFurnace.q4}
                  min={0}
                  max={25}
                  onChange={(v) => patchUnblockedParams({ overrides: { furnaceQ4: v } })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400 block">η&apos;SO₂</label>
                <NumericInput
                  allowEmpty
                  value={ov.furnaceEtaSO2 ?? selectedFurnace.etaSO2_furnace}
                  min={0}
                  max={0.9}
                  onChange={(v) => patchUnblockedParams({ overrides: { furnaceEtaSO2: v } })}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono text-white"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="space-y-1">
                <label className="text-xs text-slate-400 block">Газоочистная установка / золоуловитель (табл. 6.10)</label>
                <select
                  value={activeCipher.basementCode}
                  disabled={!isCipherLicensed}
                  onChange={(e) => {
                    const colId = e.target.value;
                    patchUnblockedParams({
                      basementCode: colId,
                      overrides: {
                        collectorEtaAsh: undefined,
                        collectorEtaSO2: undefined,
                        collectorDeltaP: undefined,
                        collectorCapitalCost: undefined,
                      },
                    });
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 disabled:opacity-60"
                >
                  {Object.values(COLLECTORS_CATALOG).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} (ηз={(c.etaAsh * 100).toFixed(0)}%, ΔP={c.deltaP} Па)
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400">{selectedCollector.description}</p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-950/70 border border-slate-800 rounded-xl p-2.5 text-xs">
                <div>
                  <label className="text-[10px] text-emerald-300 font-semibold block">КПД золоул. ηз</label>
                  <NumericInput
                    allowEmpty
                    value={ov.collectorEtaAsh ?? selectedCollector.etaAsh}
                    min={0}
                    max={0.999}
                    data-testid="cipher-collector-eta-ash"
                    onChange={(v) => patchUnblockedParams({ overrides: { collectorEtaAsh: v } })}
                    className="w-full bg-slate-900 border border-emerald-700/60 focus:border-emerald-500 rounded px-2 py-1 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 block">Улавл. SO₂ η&quot;</label>
                  <NumericInput
                    allowEmpty
                    value={ov.collectorEtaSO2 ?? selectedCollector.etaSO2_collector}
                    min={0}
                    max={0.9}
                    onChange={(v) => patchUnblockedParams({ overrides: { collectorEtaSO2: v } })}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 block">ΔP, Па</label>
                  <NumericInput
                    allowEmpty
                    value={ov.collectorDeltaP ?? selectedCollector.deltaP}
                    min={0}
                    max={5000}
                    onChange={(v) => patchUnblockedParams({ overrides: { collectorDeltaP: v } })}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 block">Зкап, у.е.</label>
                  <NumericInput
                    allowEmpty
                    value={ov.collectorCapitalCost ?? selectedCollector.capitalCost}
                    min={0}
                    max={1000000}
                    onChange={(v) => patchUnblockedParams({ overrides: { collectorCapitalCost: v } })}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono text-white"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Блок В: Параметры котельной, трубы, контрольной точки и данные студента */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
          <h3 className="text-sm font-bold text-white">
            3. Параметры котельной, дымовой трубы и контрольной точки
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="space-y-1">
              <label className="text-slate-400 block">
                Годовой расход Bт, {selectedFuel.isGas ? 'тыс.м³/год' : 'т/год'}
              </label>
              <NumericInput
                value={ov.fuelAnnual ?? 1540}
                min={1}
                max={1000000}
                disabled={isCipherLocked || !isCipherLicensed}
                onChange={(v) => patchOverrides({ fuelAnnual: v })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-400 block">Время работы τ, ч/год</label>
              <NumericInput
                value={ov.operatingHours ?? 1600}
                min={10}
                max={8760}
                disabled={isCipherLocked || !isCipherLicensed}
                onChange={(v) => patchOverrides({ operatingHours: v })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-400 block">Высота трубы H, м</label>
              <NumericInput
                value={ov.stackHeight ?? 27}
                min={5}
                max={250}
                disabled={isCipherLocked || !isCipherLicensed}
                onChange={(v) => patchOverrides({ stackHeight: v })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-400 block">Скорость газов w₀, м/с</label>
              <NumericInput
                value={ov.gasVelocity ?? 5.7}
                min={0.5}
                max={40}
                disabled={isCipherLocked || !isCipherLicensed}
                onChange={(v) => patchOverrides({ gasVelocity: v })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-400 block">Температура газов tд, °C</label>
              <NumericInput
                value={ov.flueGasTemp ?? 480}
                min={50}
                max={900}
                disabled={isCipherLocked || !isCipherLicensed}
                onChange={(v) => patchOverrides({ flueGasTemp: v })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-400 block">Контрольная точка X, м</label>
              <NumericInput
                value={ov.controlPointX ?? 1210}
                min={10}
                max={20000}
                disabled={isCipherLocked || !isCipherLicensed}
                onChange={(v) => patchOverrides({ controlPointX: v })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-400 block">Смещение от оси Y, м</label>
              <NumericInput
                value={ov.controlPointY ?? 297}
                min={0}
                max={5000}
                disabled={isCipherLocked || !isCipherLicensed}
                onChange={(v) => patchOverrides({ controlPointY: v })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-400 block">Фон Cф / ПДКмр</label>
              <NumericInput
                value={ov.backgroundFraction ?? 0.1}
                min={0}
                max={0.9}
                disabled={isCipherLocked || !isCipherLicensed}
                onChange={(v) => patchOverrides({ backgroundFraction: v })}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5">
              <span className="text-slate-400 text-[10px] block">Секундный расход Bс</span>
              <span className="text-white font-bold">
                {calc.section3.B_sec.toFixed(2)} {calc.fuel.isGas ? 'дм³/с' : 'г/с'}
              </span>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5">
              <span className="text-slate-400 text-[10px] block">Мощность котлов Qp</span>
              <span className="text-sky-400 font-bold">{calc.section3.Q_p_MW.toFixed(2)} МВт</span>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5">
              <span className="text-slate-400 text-[10px] block">Расход газов Lд / D</span>
              <span className="text-emerald-400 font-bold">
                {calc.section4.L_d.toFixed(2)} м³/с · {calc.section4.D_stack.toFixed(2)} м
              </span>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5">
              <span className="text-slate-400 text-[10px] block">Cдейств (в КТ) / ПДК</span>
              <span
                className={`font-bold ${
                  calc.section5.isPointCompliant ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {calc.section5.C_actual.toFixed(4)} / {calc.section4.dominant.pdkMr}
              </span>
            </div>
          </div>
        </div>

        {/* Блок Г: Данные студента + быстрый экспорт */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <User className="w-4 h-4 text-blue-400" />
              <span>Оформление титульного листа</span>
            </h3>
            <div className="space-y-2 text-xs">
              <div>
                <label className="text-slate-400 block mb-1">ФИО студента</label>
                <input
                  type="text"
                  value={activeCipher.studentName || ''}
                  disabled={isCipherLocked || !isCipherLicensed}
                  onChange={(e) => onUpdateStudentInfo({ studentName: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white disabled:opacity-60"
                  placeholder="Иванов И. И."
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-slate-400 block mb-1">Группа</label>
                  <input
                    type="text"
                    value={activeCipher.groupName || ''}
                    disabled={isCipherLocked || !isCipherLicensed}
                    onChange={(e) => onUpdateStudentInfo({ groupName: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono disabled:opacity-60"
                    placeholder="11004224"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Проверил</label>
                  <input
                    type="text"
                    value={activeCipher.reviewerName || ''}
                    disabled={isCipherLocked || !isCipherLicensed}
                    onChange={(e) => onUpdateStudentInfo({ reviewerName: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white disabled:opacity-60"
                    placeholder="Хрусталёв Б. М."
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-slate-800">
            <div
              className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium border ${
                calc.summary.totalCompliance
                  ? 'bg-emerald-950/50 text-emerald-300 border-emerald-700/50'
                  : 'bg-rose-950/50 text-rose-300 border-rose-700/50'
              }`}
            >
              {calc.summary.totalCompliance ? (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Все нормативы ОНД-86 и НДВ соблюдены</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Есть замечания ({calc.normativeWarnings.length}) — проверьте H или очистку</span>
                </>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onExportExcel}
                className="px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={onExportWord}
                className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Word (.docx)</span>
                {!isBasementLicensed && <Lock className="w-3 h-3 opacity-80" />}
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleApplyPreset(KHABAROVSK_DM_CIPHER)}
              disabled={isCipherLocked || !isCipherLicensed}
              className="w-full py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 text-[11px] transition cursor-pointer disabled:opacity-40"
            >
              Сбросить к эталону Хабаровск (ДМ)
            </button>
          </div>
        </div>
      </div>

      <CustomCityModal
        isOpen={isCityModalOpen}
        onClose={() => {
          setIsCityModalOpen(false);
          setEditingCustomCity(null);
        }}
        editingCity={editingCustomCity}
        templateCity={selectedCity}
        onSaved={(savedCity) => {
          setCitiesMap(getAllCitiesMap());
          if (!isCipherLocked && isCipherLicensed) {
            updateDraft((prev) => ({
              ...prev,
              cityCode: savedCity.id,
              overrides: {
                ...(prev.overrides || {}),
                customCityData: savedCity,
                cityA: undefined,
                cityTv: undefined,
                cityUavg: undefined,
                cityEtaP: undefined,
                windRoseOverride: undefined,
              },
            }));
          }
        }}
      />
    </div>
  );
};
