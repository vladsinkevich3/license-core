/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Нормативный справочник Б. М. Хрусталёва (Глава VI), ОНД-86 и СНиП 23-01-99*
 */

import React, { useEffect, useMemo, useState } from 'react';
import { X, Search, BookOpen, Plus, Pencil, Trash2 } from 'lucide-react';
import {
  COLLECTORS_CATALOG,
  FUELS_CATALOG,
  FURNACES_CATALOG,
  POLLUTANTS_STANDARDS,
  TERRITORY_ZONES,
} from '../data/ecologyCatalog';
import {
  EcologyCityData,
  WIND_DIRECTION_LABELS,
  WIND_DIRECTION_ORDER,
  deleteCustomCity,
  getAllCitiesMap,
  subscribeCustomCities,
} from '../data/climate';
import { CustomCityModal } from './CustomCityModal';

interface MaterialsCatalogModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeCityCode?: string;
  activeFuelId?: string;
  activeFurnaceId?: string;
  activeCollectorId?: string;
}

type CatalogTab = 'fuels' | 'furnaces' | 'collectors' | 'pollutants' | 'cities';

export const MaterialsCatalogModal: React.FC<MaterialsCatalogModalProps> = ({
  isOpen,
  onClose,
  activeCityCode,
  activeFuelId,
  activeFurnaceId,
  activeCollectorId,
}) => {
  const [tab, setTab] = useState<CatalogTab>('fuels');
  const [search, setSearch] = useState('');
  const [citiesMap, setCitiesMap] = useState<Record<string, EcologyCityData>>(() => getAllCitiesMap());
  const [isCityModalOpen, setIsCityModalOpen] = useState(false);
  const [editingCity, setEditingCity] = useState<EcologyCityData | null>(null);

  useEffect(() => {
    setCitiesMap(getAllCitiesMap());
    return subscribeCustomCities(() => setCitiesMap(getAllCitiesMap()));
  }, []);

  const fuels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return Object.values(FUELS_CATALOG).filter(
      (f) =>
        !q ||
        f.name.toLowerCase().includes(q) ||
        f.code.toLowerCase().includes(q) ||
        f.basin.toLowerCase().includes(q)
    );
  }, [search]);

  const cities = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = Object.values(citiesMap).sort((a, b) => {
      if (Boolean(a.isCustom) !== Boolean(b.isCustom)) return a.isCustom ? -1 : 1;
      return a.name.localeCompare(b.name, 'ru');
    });
    return list.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.region.toLowerCase().includes(q)
    );
  }, [citiesMap, search]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-6xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Шапка */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-950/70">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                Нормативный справочник (Б. М. Хрусталёв, Глава VI / ОНД-86 / СНиП 23-01-99*)
              </h2>
              <p className="text-xs text-slate-400">
                Таблицы 6.10, 6.12–6.18: характеристики топлив, топок, золоуловителей, ПДК и климатологии городов
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            title="Закрыть справочник"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Вкладки справочника и поиск */}
        <div className="px-5 py-3 border-b border-slate-800 bg-slate-900/90 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5 text-xs">
            {[
              { id: 'fuels' as const, label: `Топливо (табл. 6.12 · ${Object.keys(FUELS_CATALOG).length})` },
              { id: 'furnaces' as const, label: `Топки (табл. 6.13–6.14 · ${Object.keys(FURNACES_CATALOG).length})` },
              { id: 'collectors' as const, label: `Золоуловители (табл. 6.10 · ${Object.keys(COLLECTORS_CATALOG).length})` },
              { id: 'pollutants' as const, label: 'ПДК, КОП и налоги (табл. 6.15, 6.17, 6.18)' },
              { id: 'cities' as const, label: `Города и роза ветров (${Object.keys(citiesMap).length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  tab === t.id
                    ? 'bg-emerald-600 text-white shadow'
                    : 'bg-slate-950 text-slate-300 border border-slate-800 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {(tab === 'fuels' || tab === 'cities') && (
            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tab === 'fuels' ? 'Поиск марки или бассейна...' : 'Поиск города или региона...'}
                className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          )}
        </div>

        {/* Содержимое таблиц */}
        <div className="flex-1 overflow-auto p-4">
          {tab === 'fuels' && (
            <table className="w-full text-xs text-left border-collapse">
              <thead className="sticky top-0 bg-slate-950 text-slate-300 border-b border-slate-800">
                <tr>
                  <th className="py-2.5 px-3">Код</th>
                  <th className="py-2.5 px-3">Наименование топлива</th>
                  <th className="py-2.5 px-2.5 text-right">Wᵖ, %</th>
                  <th className="py-2.5 px-2.5 text-right">Aᵖ, %</th>
                  <th className="py-2.5 px-2.5 text-right">Sᵖ, %</th>
                  <th className="py-2.5 px-2.5 text-right">Qнᵖ, МДж/кг</th>
                  <th className="py-2.5 px-2.5 text-right">Lг⁰, м³/кг</th>
                  <th className="py-2.5 px-3 text-center">Кривая NO₂</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {fuels.map((f) => {
                  const isActive = f.id === activeFuelId;
                  return (
                    <tr key={f.id} className={isActive ? 'bg-emerald-950/30' : 'hover:bg-slate-800/40'}>
                      <td className="py-2 px-3 font-mono font-bold text-amber-300">{f.code}</td>
                      <td className="py-2 px-3">
                        <div className="font-medium text-white">{f.name}</div>
                        <div className="text-[10px] text-slate-500">{f.basin}</div>
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono text-slate-300">{f.Wp.toFixed(1)}</td>
                      <td className="py-2 px-2.5 text-right font-mono text-slate-300">{f.Ap.toFixed(2)}</td>
                      <td className="py-2 px-2.5 text-right font-mono text-slate-300">{f.Sp.toFixed(3)}</td>
                      <td className="py-2 px-2.5 text-right font-mono text-emerald-300 font-semibold">{f.Qnp.toFixed(2)}</td>
                      <td className="py-2 px-2.5 text-right font-mono text-sky-300">{f.Lg0.toFixed(2)}</td>
                      <td className="py-2 px-3 text-center font-mono text-slate-300">Кр. {f.kNo2Curve}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {tab === 'furnaces' && (
            <table className="w-full text-xs text-left border-collapse">
              <thead className="sticky top-0 bg-slate-950 text-slate-300 border-b border-slate-800">
                <tr>
                  <th className="py-2.5 px-3">Код</th>
                  <th className="py-2.5 px-3">Наименование топочного устройства</th>
                  <th className="py-2.5 px-2.5 text-right">f</th>
                  <th className="py-2.5 px-2.5 text-right">α</th>
                  <th className="py-2.5 px-2.5 text-right">q₃, %</th>
                  <th className="py-2.5 px-2.5 text-right">q₄, %</th>
                  <th className="py-2.5 px-2.5 text-right">R</th>
                  <th className="py-2.5 px-2.5 text-right">η'SO₂</th>
                  <th className="py-2.5 px-3 text-right">β</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {Object.values(FURNACES_CATALOG).map((fn) => {
                  const isActive = fn.id === activeFurnaceId;
                  return (
                    <tr key={fn.id} className={isActive ? 'bg-emerald-950/30' : 'hover:bg-slate-800/40'}>
                      <td className="py-2.5 px-3 font-mono font-bold text-amber-300">{fn.code}</td>
                      <td className="py-2.5 px-3 text-white font-medium">{fn.name}</td>
                      <td className="py-2.5 px-2.5 text-right font-mono text-slate-200">{fn.f.toFixed(4)}</td>
                      <td className="py-2.5 px-2.5 text-right font-mono text-sky-300">{fn.alpha.toFixed(2)}</td>
                      <td className="py-2.5 px-2.5 text-right font-mono text-slate-300">{fn.q3.toFixed(2)}</td>
                      <td className="py-2.5 px-2.5 text-right font-mono text-slate-300">{fn.q4.toFixed(1)}</td>
                      <td className="py-2.5 px-2.5 text-right font-mono text-slate-300">{fn.R.toFixed(1)}</td>
                      <td className="py-2.5 px-2.5 text-right font-mono text-emerald-300">{fn.etaSO2_furnace.toFixed(2)}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-400">{fn.beta.toFixed(2)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {tab === 'collectors' && (
            <table className="w-full text-xs text-left border-collapse">
              <thead className="sticky top-0 bg-slate-950 text-slate-300 border-b border-slate-800">
                <tr>
                  <th className="py-2.5 px-3">Код</th>
                  <th className="py-2.5 px-3">Наименование золоуловителя</th>
                  <th className="py-2.5 px-3 text-right">КПД золы ηз</th>
                  <th className="py-2.5 px-3 text-right">КПД η''SO₂</th>
                  <th className="py-2.5 px-3 text-right">Сопротивление ΔP, Па</th>
                  <th className="py-2.5 px-3 text-right">Зкап, у.е.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {Object.values(COLLECTORS_CATALOG).map((c) => {
                  const isActive = c.id === activeCollectorId;
                  return (
                    <tr key={c.id} className={isActive ? 'bg-emerald-950/30' : 'hover:bg-slate-800/40'}>
                      <td className="py-2.5 px-3 font-mono font-bold text-amber-300">{c.code}</td>
                      <td className="py-2.5 px-3">
                        <div className="text-white font-medium">{c.name}</div>
                        <div className="text-[10px] text-slate-500">{c.description}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-emerald-300 font-bold">
                        {(c.etaAsh * 100).toFixed(0)}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-sky-300">
                        {(c.etaSO2_collector * 100).toFixed(0)}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-300">{c.deltaP}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-amber-300">{c.capitalCost}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {tab === 'pollutants' && (
            <div className="space-y-6">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-slate-950 text-slate-300 border-b border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3">Вещество</th>
                    <th className="py-2.5 px-2.5 text-center">Класс опасн.</th>
                    <th className="py-2.5 px-2.5 text-right">ПДКмр, мг/м³</th>
                    <th className="py-2.5 px-2.5 text-right">ПДКсс, мг/м³</th>
                    <th className="py-2.5 px-2.5 text-right">Показатель αi (КОП)</th>
                    <th className="py-2.5 px-2.5 text-right">Агрессивность Ai, усл.т/т</th>
                    <th className="py-2.5 px-3 text-right">Ставка налога ni, у.е./т</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {Object.values(POLLUTANTS_STANDARDS).map((p) => (
                    <tr key={p.id} className="hover:bg-slate-800/40">
                      <td className="py-2.5 px-3">
                        <span className="font-bold text-white">{p.formula}</span> —{' '}
                        <span className="text-slate-300">{p.name}</span>
                      </td>
                      <td className="py-2.5 px-2.5 text-center font-mono text-amber-300">{p.hazardClass}</td>
                      <td className="py-2.5 px-2.5 text-right font-mono text-sky-300">{p.pdkMr}</td>
                      <td className="py-2.5 px-2.5 text-right font-mono text-slate-300">{p.pdkSs}</td>
                      <td className="py-2.5 px-2.5 text-right font-mono text-slate-300">{p.alphaKop}</td>
                      <td className="py-2.5 px-2.5 text-right font-mono text-emerald-300">{p.Ai}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-amber-200">{p.taxRate.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2">
                <div className="text-xs font-bold text-white">
                  Показатель относительной опасности территории δ (Табл. 6.17)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                  {TERRITORY_ZONES.map((z) => (
                    <div key={z.id} className="bg-slate-900 border border-slate-800 rounded-lg p-2.5">
                      <div className="text-slate-300">{z.name}</div>
                      <div className="text-emerald-400 font-mono font-bold mt-1">δ = {z.delta}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'cities' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-400">
                  Показано городов: <span className="text-white font-semibold">{cities.length}</span> (в т.ч. пользовательских:{' '}
                  <span className="text-emerald-300 font-semibold">
                    {cities.filter((c) => c.isCustom).length}
                  </span>
                  )
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingCity(null);
                    setIsCityModalOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Добавить свой город</span>
                </button>
              </div>
              <table className="w-full text-xs text-left border-collapse">
                <thead className="sticky top-0 bg-slate-950 text-slate-300 border-b border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3">Код</th>
                    <th className="py-2.5 px-3">Город / Регион</th>
                    <th className="py-2.5 px-2 text-right">A</th>
                    <th className="py-2.5 px-2 text-right">tв, °C</th>
                    <th className="py-2.5 px-2 text-right">uср, м/с</th>
                    {WIND_DIRECTION_ORDER.map((dir) => (
                      <th key={dir} className="py-2.5 px-2 text-right">
                        {WIND_DIRECTION_LABELS[dir]}%
                      </th>
                    ))}
                    <th className="py-2.5 px-2 text-right">Действия</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {cities.map((c) => {
                    const isActive = c.id === activeCityCode;
                    return (
                      <tr key={c.id} className={isActive ? 'bg-emerald-950/30' : 'hover:bg-slate-800/40'}>
                        <td className="py-2 px-3 font-mono font-bold text-amber-300">{c.id}</td>
                        <td className="py-2 px-3">
                          <div className="font-medium text-white flex items-center gap-1.5">
                            <span>{c.name}</span>
                            {c.isCustom && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px]">
                                свой
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500">{c.region}</div>
                        </td>
                        <td className="py-2 px-2 text-right font-mono text-sky-300">{c.A}</td>
                        <td className="py-2 px-2 text-right font-mono text-amber-200">{c.t_v}</td>
                        <td className="py-2 px-2 text-right font-mono text-slate-300">{c.u_avg}</td>
                        {WIND_DIRECTION_ORDER.map((dir) => (
                          <td key={dir} className="py-2 px-2 text-right font-mono text-slate-300">
                            {c.windRose[dir]}
                          </td>
                        ))}
                        <td className="py-2 px-2 text-right">
                          {c.isCustom ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCity(c);
                                  setIsCityModalOpen(true);
                                }}
                                className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 cursor-pointer"
                                title="Редактировать"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteCustomCity(c.id)}
                                className="p-1 rounded bg-slate-800 hover:bg-rose-950 text-rose-300 cursor-pointer"
                                title="Удалить"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-600">СНиП</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Подвал */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/70 flex items-center justify-between text-[11px] text-slate-400">
          <span>Справочные таблицы Б. М. Хрусталёва интегрированы в расчётное ядро и книгу Excel</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-medium cursor-pointer"
          >
            Закрыть
          </button>
        </div>
      </div>

      <CustomCityModal
        isOpen={isCityModalOpen}
        onClose={() => {
          setIsCityModalOpen(false);
          setEditingCity(null);
        }}
        editingCity={editingCity}
        onSaved={() => setCitiesMap(getAllCitiesMap())}
      />
    </div>
  );
};
