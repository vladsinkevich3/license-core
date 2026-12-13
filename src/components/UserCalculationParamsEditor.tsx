/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Интерактивный редактор любых параметров расчёта пользователя
 * (rawCipherPreview, cipherSnapshot, basementOverrides, locked)
 */

import React, { useEffect, useState } from 'react';
import {
  Save,
  Plus,
  Trash2,
  Code2,
  SlidersHorizontal,
  Lock,
  Unlock,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import {
  CalculationKey,
  CalculationSlotState,
  CalculationStatesMap,
  ManagedLicenseRecord,
  StandardCalculationKey,
} from '../types/licensing';
import {
  CALCULATION_DEFINITIONS,
  STANDARD_CALCULATION_KEYS,
  normalizeCalculationStates,
} from '../logic/appRegistry';
import {
  FIELD_VALUE_OPTIONS,
  KNOWN_BASEMENT_FIELDS,
  KNOWN_SNAPSHOT_FIELDS,
} from '../logic/fieldOptions';

interface UserCalculationParamsEditorProps {
  license: ManagedLicenseRecord;
  onSave: (
    license: ManagedLicenseRecord,
    params: {
      calcKey?: CalculationKey;
      rawCipherPreview: string;
      cipherSnapshot?: Record<string, unknown> | null;
      basementOverrides?: Record<string, unknown> | null;
      calculationStates?: CalculationStatesMap;
      slotSnapshot?: Record<string, unknown> | null;
      locked: boolean;
      actionLabel?: string;
      details?: string;
    }
  ) => Promise<void>;
  onCancel?: () => void;
}

const PARAM_LABELS_RU: Record<string, string> = {
  rawCipher: 'Шифр задания',
  studentName: 'ФИО студента',
  groupName: 'Группа',
  reviewerName: 'Проверяющий / преподаватель',
  buildingType: 'Тип здания',
  cityCode: 'Город / климат',
  floorsCount: 'Число этажей',
  wallCode: 'Стена / топливо (wallCode)',
  roofCode: 'Покрытие / топка (roofCode)',
  basementCode: 'Подвал / золоуловитель',
  insulationCode: 'Утеплитель',
  windowCode: 'Окна',
  gradebookLastDigit: 'Посл. цифра зачётки',
  fuelCode: 'Шифр топлива',
  boilerId: 'Марка котла',
  loadRatio: 'Нагрузка котла (β)',
  coldAirTempC: 't хол. воздуха (°C)',
  hotAirTempC: 't гор. воздуха (°C)',
  exitGasTempC: 't уходящих газов θух (°C)',
  feedWaterTempC: 't питательной воды (°C)',
  blowdownPercent: 'Продувка (%)',
  economizerPipeLengthMm: 'Длина труб экономайзера (мм)',
  economizerPipesPerRow: 'Труб в ряду экономайзера',
  alphaFurnaceOverride: 'Коэф. избытка воздуха αт',
  variantTitle: 'Название варианта',
  overrides: 'Переопределения расчёта',
};

const SNAPSHOT_TEMPLATES: Record<'tgu' | 'thermophysics' | 'ecology', Record<string, unknown>> = {
  tgu: {
    boilerId: 'ДЕ-25-14 ГМ',
    fuelCode: '31',
    loadRatio: 1,
    exitGasTempC: 140,
    coldAirTempC: 20,
    feedWaterTempC: 104,
    blowdownPercent: 2,
    studentName: '',
    groupName: '',
  },
  thermophysics: {
    rawCipher: '',
    cityCode: 'Минск',
    buildingType: 'Жилое',
    wallCode: '',
    roofCode: '',
    basementCode: '',
    insulationCode: '',
    windowCode: '',
    floorsCount: 5,
    studentName: '',
    groupName: '',
  },
  ecology: {
    rawCipher: '',
    cityCode: 'Минск',
    wallCode: 'Природный газ',
    roofCode: '',
    basementCode: '',
    studentName: '',
    groupName: '',
  },
};

type NewFieldType = 'string' | 'number' | 'boolean';

function cloneRecord(obj?: Record<string, unknown> | null): Record<string, unknown> {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  try {
    return JSON.parse(JSON.stringify(obj)) as Record<string, unknown>;
  } catch {
    return { ...obj };
  }
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v));
}

function isSecondarySlotKey(calcKey: StandardCalculationKey): boolean {
  return calcKey === 'thermophysics_2' || calcKey === 'ecology_2';
}

function getNormalizedSlots(license: ManagedLicenseRecord): CalculationStatesMap {
  return normalizeCalculationStates(license.calculationStates, {
    locked: license.locked,
    lockedAt: license.lockedAt,
    rawCipherPreview: license.rawCipherPreview,
    cipherSnapshot: license.cipherSnapshot,
    basementOverrides: license.basementOverrides,
    subject: license.subject,
    lastAppId: license.lastAppId,
    scope: license.scope,
  });
}

function resolveInitialSlotKey(license: ManagedLicenseRecord): StandardCalculationKey {
  const slots = getNormalizedSlots(license);
  const lockedWithData = STANDARD_CALCULATION_KEYS.find((k) => Boolean(slots[k]?.locked));
  if (lockedWithData) return lockedWithData;
  const anyWithData = STANDARD_CALCULATION_KEYS.find(
    (k) => Boolean(slots[k]?.snapshot || slots[k]?.rawCipherPreview)
  );
  if (anyWithData) return anyWithData;
  const firstEnabled = STANDARD_CALCULATION_KEYS.find((k) => Boolean(license.enabledCalculations?.[k]));
  return firstEnabled || 'thermophysics_1';
}

function readSlotForEdit(license: ManagedLicenseRecord, calcKey: StandardCalculationKey) {
  const slots = getNormalizedSlots(license);
  const slot = slots[calcKey];
  const secondary = isSecondarySlotKey(calcKey);
  const snapObj = cloneRecord(slot?.snapshot);
  return {
    rawPreview: slot?.rawCipherPreview || '',
    locked: Boolean(slot?.locked),
    snapshot: secondary ? {} : snapObj,
    basement: secondary ? snapObj : {},
  };
}

export const UserCalculationParamsEditor: React.FC<UserCalculationParamsEditorProps> = ({
  license,
  onSave,
  onCancel,
}) => {
  const [selectedCalcKey, setSelectedCalcKey] = useState<StandardCalculationKey>(() =>
    resolveInitialSlotKey(license)
  );
  const initialSlotData = readSlotForEdit(license, selectedCalcKey);

  const [rawPreview, setRawPreview] = useState<string>(initialSlotData.rawPreview);
  const [locked, setLocked] = useState<boolean>(initialSlotData.locked);
  const [snapshot, setSnapshot] = useState<Record<string, unknown>>(initialSlotData.snapshot);
  const [basement, setBasement] = useState<Record<string, unknown>>(initialSlotData.basement);

  const [jsonMode, setJsonMode] = useState<boolean>(false);
  const [snapshotJsonText, setSnapshotJsonText] = useState<string>(() =>
    JSON.stringify(initialSlotData.snapshot, null, 2)
  );
  const [basementJsonText, setBasementJsonText] = useState<string>(() =>
    JSON.stringify(initialSlotData.basement, null, 2)
  );

  // Поля добавления нового произвольного параметра
  const [newSnapPresetKey, setNewSnapPresetKey] = useState('fuelCode');
  const [newSnapKey, setNewSnapKey] = useState('fuelCode');
  const [newSnapType, setNewSnapType] = useState<NewFieldType>('string');
  const [newSnapValue, setNewSnapValue] = useState('');

  const [newBasePresetKey, setNewBasePresetKey] = useState('floorAreaM2');
  const [newBaseKey, setNewBaseKey] = useState('floorAreaM2');
  const [newBaseType, setNewBaseType] = useState<NewFieldType>('number');
  const [newBaseValue, setNewBaseValue] = useState('');

  const [newNestedKey, setNewNestedKey] = useState<Record<string, string>>({});
  const [newNestedVal, setNewNestedVal] = useState<Record<string, string>>({});

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadSlotState = (targetLic: ManagedLicenseRecord, nextKey: StandardCalculationKey) => {
    const data = readSlotForEdit(targetLic, nextKey);
    setRawPreview(data.rawPreview);
    setLocked(data.locked);
    setSnapshot(data.snapshot);
    setBasement(data.basement);
    setSnapshotJsonText(JSON.stringify(data.snapshot, null, 2));
    setBasementJsonText(JSON.stringify(data.basement, null, 2));
    setErrorMsg(null);
  };

  useEffect(() => {
    const nextKey = resolveInitialSlotKey(license);
    setSelectedCalcKey(nextKey);
    loadSlotState(license, nextKey);
  }, [license]);

  const handleSelectSlot = (nextKey: StandardCalculationKey) => {
    setSelectedCalcKey(nextKey);
    loadSlotState(license, nextKey);
  };

  const handleToggleJsonMode = (nextJsonMode: boolean) => {
    setErrorMsg(null);
    if (nextJsonMode) {
      setSnapshotJsonText(JSON.stringify(snapshot, null, 2));
      setBasementJsonText(JSON.stringify(basement, null, 2));
      setJsonMode(true);
      return;
    }

    try {
      const parsedSnap = snapshotJsonText.trim()
        ? (JSON.parse(snapshotJsonText) as unknown)
        : {};
      const parsedBase = basementJsonText.trim()
        ? (JSON.parse(basementJsonText) as unknown)
        : {};
      if (!isPlainObject(parsedSnap) || !isPlainObject(parsedBase)) {
        setErrorMsg('JSON должен представлять собой объект вида { ... }.');
        return;
      }
      setSnapshot(parsedSnap);
      setBasement(parsedBase);
      setJsonMode(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Ошибка синтаксиса JSON: ${err.message}`
          : 'Проверьте корректность JSON.'
      );
    }
  };

  const parseTypedValue = (raw: string, type: NewFieldType): unknown => {
    if (type === 'boolean') {
      return raw === 'true' || raw === '1' || raw === 'да';
    }
    if (type === 'number') {
      const n = Number(raw.replace(',', '.'));
      return Number.isFinite(n) ? n : 0;
    }
    return raw;
  };

  const handleAddSnapshotField = () => {
    const k = newSnapKey.trim();
    if (!k) return;
    setSnapshot((prev) => ({
      ...prev,
      [k]: parseTypedValue(newSnapValue, newSnapType),
    }));
    if (newSnapPresetKey === '__custom__') {
      setNewSnapKey('');
    }
    setNewSnapValue('');
  };

  const handleAddBasementField = () => {
    const k = newBaseKey.trim();
    if (!k) return;
    setBasement((prev) => ({
      ...prev,
      [k]: parseTypedValue(newBaseValue, newBaseType),
    }));
    if (newBasePresetKey === '__custom__') {
      setNewBaseKey('');
    }
    setNewBaseValue('');
  };

  const handleSubmit = async () => {
    setErrorMsg(null);
    let finalSnapshotObj = snapshot;
    let finalBasementObj = basement;

    if (jsonMode) {
      try {
        const parsedSnap = snapshotJsonText.trim()
          ? (JSON.parse(snapshotJsonText) as unknown)
          : {};
        const parsedBase = basementJsonText.trim()
          ? (JSON.parse(basementJsonText) as unknown)
          : {};
        if (!isPlainObject(parsedSnap) || !isPlainObject(parsedBase)) {
          setErrorMsg('JSON для параметров должен быть объектом { ... }.');
          return;
        }
        finalSnapshotObj = parsedSnap;
        finalBasementObj = parsedBase;
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? `Ошибка JSON: ${err.message}`
            : 'Не удалось разобрать JSON.'
        );
        return;
      }
    }

    const nextSnapshot =
      Object.keys(finalSnapshotObj).length > 0 ? finalSnapshotObj : null;
    const nextBasement =
      Object.keys(finalBasementObj).length > 0 ? finalBasementObj : null;

    const isSecondary = isSecondarySlotKey(selectedCalcKey);
    const slotSnapshot = isSecondary ? nextBasement : nextSnapshot;
    const prevSlots = getNormalizedSlots(license);
    const prevSlot = prevSlots[selectedCalcKey];
    const nowIso = new Date().toISOString();

    const updatedSlot: CalculationSlotState = {
      locked,
      lockedAt: locked ? prevSlot?.lockedAt || nowIso : null,
      rawCipherPreview: rawPreview.trim(),
      snapshot: slotSnapshot,
      updatedAt: nowIso,
      revision: (prevSlot?.revision || 0) + 1,
    };

    const nextStates: CalculationStatesMap = {
      ...prevSlots,
      [selectedCalcKey]: updatedSlot,
    };
    const slotLabel = CALCULATION_DEFINITIONS[selectedCalcKey]?.shortLabel || selectedCalcKey;

    setSaving(true);
    try {
      await onSave(license, {
        calcKey: selectedCalcKey,
        slotSnapshot,
        calculationStates: nextStates,
        rawCipherPreview: rawPreview.trim(),
        ...(isSecondary ? { basementOverrides: nextBasement } : { cipherSnapshot: nextSnapshot }),
        locked,
        actionLabel: `Изменение параметров слота «${slotLabel}» администратором`,
        details: `Слот: ${slotLabel}; превью: ${rawPreview.trim() || '—'}; полей: ${
          slotSnapshot ? Object.keys(slotSnapshot).length : 0
        }; фиксация: ${locked ? 'да' : 'нет'}`,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось сохранить параметры.');
    } finally {
      setSaving(false);
    }
  };

  const renderFieldInput = (
    key: string,
    val: unknown,
    onChangeVal: (nextVal: unknown) => void,
    onRemove: () => void
  ) => {
    const ruLabel = PARAM_LABELS_RU[key];

    if (isPlainObject(val)) {
      const subEntries = Object.entries(val);
      return (
        <div
          key={key}
          className="col-span-1 md:col-span-2 bg-slate-900/90 border border-slate-700/80 rounded-lg p-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="font-mono text-[11px] font-bold text-indigo-300">{key}</span>
              {ruLabel && <span className="ml-2 text-[10px] text-slate-400">({ruLabel})</span>}
            </div>
            <button
              type="button"
              onClick={onRemove}
              title={`Удалить объект ${key}`}
              className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {subEntries.map(([subK, subV]) => (
              <div
                key={subK}
                className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-lg px-2 py-1.5"
              >
                <span className="text-[10px] font-mono text-slate-400 truncate max-w-[130px]" title={subK}>
                  {subK}:
                </span>
                {typeof subV === 'boolean' ? (
                  <input
                    type="checkbox"
                    checked={subV}
                    onChange={(e) =>
                      onChangeVal({ ...val, [subK]: e.target.checked })
                    }
                    className="rounded border-slate-700 bg-slate-900 text-sky-500 ml-auto"
                  />
                ) : typeof subV === 'number' ? (
                  <input
                    type="number"
                    step="any"
                    value={Number.isFinite(subV) ? subV : ''}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const parsed = raw === '' ? 0 : Number(raw);
                      onChangeVal({
                        ...val,
                        [subK]: Number.isFinite(parsed) ? parsed : 0,
                      });
                    }}
                    className="flex-1 min-w-0 bg-transparent text-white text-[11px] font-mono focus:outline-none"
                  />
                ) : (
                  <input
                    type="text"
                    value={typeof subV === 'string' ? subV : JSON.stringify(subV ?? '')}
                    onChange={(e) => onChangeVal({ ...val, [subK]: e.target.value })}
                    className="flex-1 min-w-0 bg-transparent text-white text-[11px] focus:outline-none"
                  />
                )}
                <button
                  type="button"
                  onClick={() => {
                    const nextSub = { ...val };
                    delete nextSub[subK];
                    onChangeVal(nextSub);
                  }}
                  className="text-slate-600 hover:text-rose-400 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <input
              type="text"
              value={newNestedKey[key] || ''}
              onChange={(e) => setNewNestedKey((p) => ({ ...p, [key]: e.target.value }))}
              placeholder="Новый подпараметр..."
              className="flex-1 min-w-[120px] bg-slate-950 border border-slate-800 rounded px-2 py-1 text-[10px] text-white font-mono"
            />
            <input
              type="text"
              value={newNestedVal[key] || ''}
              onChange={(e) => setNewNestedVal((p) => ({ ...p, [key]: e.target.value }))}
              placeholder="Значение..."
              className="flex-1 min-w-[120px] bg-slate-950 border border-slate-800 rounded px-2 py-1 text-[10px] text-white"
            />
            <button
              type="button"
              onClick={() => {
                const nk = (newNestedKey[key] || '').trim();
                if (!nk) return;
                const nvRaw = newNestedVal[key] ?? '';
                const maybeNum = nvRaw !== '' && !Number.isNaN(Number(nvRaw)) ? Number(nvRaw) : nvRaw;
                onChangeVal({ ...val, [nk]: maybeNum });
                setNewNestedKey((p) => ({ ...p, [key]: '' }));
                setNewNestedVal((p) => ({ ...p, [key]: '' }));
              }}
              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 text-[10px] font-semibold cursor-pointer"
            >
              + Поле
            </button>
          </div>
        </div>
      );
    }

    return (
      <div
        key={key}
        className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 space-y-1.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-slate-200 truncate">
              {ruLabel || key}
            </div>
            {ruLabel && (
              <div className="text-[9px] font-mono text-slate-500 truncate">{key}</div>
            )}
          </div>
          <button
            type="button"
            onClick={onRemove}
            title={`Удалить параметр ${key}`}
            className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>

        {(() => {
          const presetOptions = FIELD_VALUE_OPTIONS[key];
          if (presetOptions && presetOptions.length > 0) {
            const currentStr = val === null || val === undefined ? '' : String(val);
            const matchesPreset = presetOptions.some((o) => o.value === currentStr);
            const coerceVal = (raw: string) => {
              if (typeof val === 'number') {
                const n = Number(raw.replace(',', '.'));
                return raw !== '' && Number.isFinite(n) ? n : raw;
              }
              return raw;
            };
            return (
              <div className="space-y-1.5">
                <select
                  value={matchesPreset ? currentStr : '__custom__'}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (next !== '__custom__') {
                      onChangeVal(coerceVal(next));
                    }
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-sky-500 cursor-pointer"
                >
                  {presetOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                  <option value="__custom__">Своё значение...</option>
                </select>
                {!matchesPreset && (
                  <input
                    type="text"
                    value={currentStr}
                    onChange={(e) => onChangeVal(coerceVal(e.target.value))}
                    placeholder="Введите своё значение..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-sky-500"
                  />
                )}
              </div>
            );
          }

          if (typeof val === 'boolean') {
            return (
              <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={val}
                  onChange={(e) => onChangeVal(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950 text-sky-500"
                />
                <span>{val ? 'Включено (true)' : 'Выключено (false)'}</span>
              </label>
            );
          }

          if (typeof val === 'number') {
            return (
              <input
                type="number"
                step="any"
                value={Number.isFinite(val) ? val : ''}
                onChange={(e) => {
                  const raw = e.target.value;
                  const n = raw === '' ? 0 : Number(raw);
                  onChangeVal(Number.isFinite(n) ? n : 0);
                }}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-sky-500"
              />
            );
          }

          if (Array.isArray(val)) {
            return (
              <input
                type="text"
                value={JSON.stringify(val)}
                onChange={(e) => {
                  try {
                    onChangeVal(JSON.parse(e.target.value));
                  } catch {
                    onChangeVal(e.target.value);
                  }
                }}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-sky-200 font-mono focus:outline-none focus:border-sky-500"
              />
            );
          }

          return (
            <input
              type="text"
              value={val === null || val === undefined ? '' : String(val)}
              onChange={(e) => onChangeVal(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-sky-500"
            />
          );
        })()}
      </div>
    );
  };

  const snapEntries = Object.entries(snapshot);
  const baseEntries = Object.entries(basement);

  return (
    <div
      data-testid={`params-editor-${license.keyHash}`}
      className="bg-slate-900/90 border border-indigo-500/40 rounded-xl p-4 space-y-4 text-xs"
    >
      {/* Шапка редактора + переключатель режима Форма / JSON */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div className="flex items-center gap-2 font-bold text-white">
          <SlidersHorizontal className="w-4 h-4 text-indigo-400" />
          <span>Редактор параметров расчёта пользователя ({license.ownerName})</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleToggleJsonMode(false)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition ${
              !jsonMode
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>Поля</span>
          </button>
          <button
            type="button"
            onClick={() => handleToggleJsonMode(true)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition ${
              jsonMode
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            <Code2 className="w-3 h-3" />
            <span>JSON</span>
          </button>
        </div>
      </div>

      {/* Выбор редактируемого слота из 5 расчётов (не влияет на остальные 4) */}
      {(() => {
        const allSlots = getNormalizedSlots(license);
        return (
          <div className="space-y-1.5">
            <span className="text-[11px] font-semibold text-slate-300 block">
              Целевой расчёт (изменения сохраняются изолированно только в выбранный слот):
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
              {STANDARD_CALCULATION_KEYS.map((k) => {
                const def = CALCULATION_DEFINITIONS[k];
                const slot = allSlots[k];
                const active = selectedCalcKey === k;
                const hasData = Boolean(slot?.snapshot || slot?.rawCipherPreview);
                return (
                  <button
                    key={k}
                    type="button"
                    data-testid={`editor-slot-${k}-${license.keyHash}`}
                    onClick={() => handleSelectSlot(k)}
                    className={`flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-lg border text-left transition cursor-pointer ${
                      active
                        ? 'bg-indigo-600/35 border-indigo-400 text-white shadow'
                        : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <span className="text-[11px] font-semibold truncate">{def.shortLabel}</span>
                    <span className="flex items-center gap-1 shrink-0">
                      {slot?.locked && <Lock className="w-3 h-3 text-amber-400" />}
                      {hasData && !slot?.locked && (
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Превью шифра + статус фиксации */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
        <div className="md:col-span-2 space-y-1">
          <label className="text-[11px] font-semibold text-sky-300 block">
            Превью шифра / варианта для слота «{CALCULATION_DEFINITIONS[selectedCalcKey].shortLabel}»
          </label>
          <input
            type="text"
            value={rawPreview}
            onChange={(e) => setRawPreview(e.target.value)}
            placeholder="Например: Шифр 42, ДЕ-25-14 ГМ (β=1, θух=140°C)"
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-sky-500"
          />
        </div>

        <label
          className={`flex items-center gap-2 px-3 py-2 rounded-lg border cursor-pointer select-none ${
            locked
              ? 'bg-amber-950/30 border-amber-500/40 text-amber-200'
              : 'bg-slate-950 border-slate-800 text-slate-300'
          }`}
        >
          <input
            type="checkbox"
            checked={locked}
            onChange={(e) => setLocked(e.target.checked)}
            className="rounded border-slate-700 bg-slate-900 text-amber-500"
          />
          {locked ? (
            <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          ) : (
            <Unlock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          )}
          <span className="text-[11px] font-semibold">
            {locked ? 'Вариант зафиксирован' : 'Фиксация снята'}
          </span>
        </label>
      </div>

      {jsonMode ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-indigo-300 block">
              Снапшот расчёта (cipherSnapshot JSON)
            </label>
            <textarea
              rows={10}
              value={snapshotJsonText}
              onChange={(e) => setSnapshotJsonText(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 font-mono text-[11px] text-sky-200 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-emerald-300 block">
              Переопределения подвала / экономики (basementOverrides JSON)
            </label>
            <textarea
              rows={10}
              value={basementJsonText}
              onChange={(e) => setBasementJsonText(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 font-mono text-[11px] text-emerald-200 focus:outline-none focus:border-emerald-500"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Секция 1: cipherSnapshot */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-indigo-300">
                Параметры основного расчёта ({snapEntries.length})
              </span>
              {snapEntries.length === 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] text-slate-400">Создать по шаблону:</span>
                  {(['tgu', 'thermophysics', 'ecology'] as const).map((tpl) => (
                    <button
                      key={tpl}
                      type="button"
                      onClick={() => setSnapshot(cloneRecord(SNAPSHOT_TEMPLATES[tpl]))}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 text-[10px] cursor-pointer"
                    >
                      <Sparkles className="w-2.5 h-2.5" />
                      <span>
                        {tpl === 'tgu' ? 'ТГУ' : tpl === 'thermophysics' ? 'Теплофизика' : 'Экология'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {snapEntries.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {snapEntries.map(([k, v]) =>
                  renderFieldInput(
                    k,
                    v,
                    (nv) => setSnapshot((prev) => ({ ...prev, [k]: nv })),
                    () =>
                      setSnapshot((prev) => {
                        const copy = { ...prev };
                        delete copy[k];
                        return copy;
                      })
                  )
                )}
              </div>
            ) : (
              <p className="text-[11px] text-slate-500 italic">
                Параметры ещё не сохранены. Добавьте произвольный параметр ниже или выберите шаблон приложения.
              </p>
            )}

            {/* Добавить параметр в cipherSnapshot (выпадающий список + своё поле) */}
            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-1.5">
              <select
                value={newSnapPresetKey}
                onChange={(e) => {
                  const chosen = e.target.value;
                  setNewSnapPresetKey(chosen);
                  if (chosen === '__custom__') {
                    setNewSnapKey('');
                    setNewSnapValue('');
                  } else {
                    const meta = KNOWN_SNAPSHOT_FIELDS.find((f) => f.key === chosen);
                    setNewSnapKey(chosen);
                    setNewSnapType(meta?.defaultType || 'string');
                    setNewSnapValue(meta?.options?.[0]?.value || '');
                  }
                }}
                className="flex-1 min-w-[170px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-white cursor-pointer"
              >
                {KNOWN_SNAPSHOT_FIELDS.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label} ({f.key})
                  </option>
                ))}
                <option value="__custom__">Своё поле...</option>
              </select>

              {newSnapPresetKey === '__custom__' && (
                <input
                  type="text"
                  value={newSnapKey}
                  onChange={(e) => setNewSnapKey(e.target.value)}
                  placeholder="Ключ параметра (напр. customField)"
                  className="flex-1 min-w-[140px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-white font-mono"
                />
              )}

              <select
                value={newSnapType}
                onChange={(e) => setNewSnapType(e.target.value as NewFieldType)}
                className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-[11px] text-slate-200"
              >
                <option value="string">Строка</option>
                <option value="number">Число</option>
                <option value="boolean">Логич. (true/false)</option>
              </select>

              {FIELD_VALUE_OPTIONS[newSnapKey] ? (
                <select
                  value={
                    FIELD_VALUE_OPTIONS[newSnapKey].some((o) => o.value === newSnapValue)
                      ? newSnapValue
                      : '__custom_val__'
                  }
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === '__custom_val__') setNewSnapValue('');
                    else setNewSnapValue(v);
                  }}
                  className="flex-1 min-w-[150px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-white cursor-pointer"
                >
                  {FIELD_VALUE_OPTIONS[newSnapKey].map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                  <option value="__custom_val__">Своё значение...</option>
                </select>
              ) : null}

              {(!FIELD_VALUE_OPTIONS[newSnapKey] ||
                !FIELD_VALUE_OPTIONS[newSnapKey].some((o) => o.value === newSnapValue)) && (
                <input
                  type="text"
                  value={newSnapValue}
                  onChange={(e) => setNewSnapValue(e.target.value)}
                  placeholder="Значение..."
                  className="flex-1 min-w-[120px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-white"
                />
              )}

              <button
                type="button"
                disabled={!newSnapKey.trim()}
                onClick={handleAddSnapshotField}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600/30 hover:bg-indigo-600/50 border border-indigo-500/40 text-indigo-200 text-[11px] font-semibold cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3 h-3" />
                <span>Добавить параметр</span>
              </button>
            </div>
          </div>

          {/* Секция 2: basementOverrides */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2.5">
            <div className="text-[11px] font-bold text-emerald-300">
              Переопределения подвала / экономики ({baseEntries.length})
            </div>

            {baseEntries.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {baseEntries.map(([k, v]) =>
                  renderFieldInput(
                    k,
                    v,
                    (nv) => setBasement((prev) => ({ ...prev, [k]: nv })),
                    () =>
                      setBasement((prev) => {
                        const copy = { ...prev };
                        delete copy[k];
                        return copy;
                      })
                  )
                )}
              </div>
            ) : (
              <p className="text-[11px] text-slate-500 italic">
                Дополнительных переопределений нет.
              </p>
            )}

            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-1.5">
              <select
                value={newBasePresetKey}
                onChange={(e) => {
                  const chosen = e.target.value;
                  setNewBasePresetKey(chosen);
                  if (chosen === '__custom__') {
                    setNewBaseKey('');
                    setNewBaseValue('');
                  } else {
                    const meta = KNOWN_BASEMENT_FIELDS.find((f) => f.key === chosen);
                    setNewBaseKey(chosen);
                    setNewBaseType(meta?.defaultType || 'string');
                    setNewBaseValue(meta?.options?.[0]?.value || '');
                  }
                }}
                className="flex-1 min-w-[170px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-white cursor-pointer"
              >
                {KNOWN_BASEMENT_FIELDS.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label} ({f.key})
                  </option>
                ))}
                <option value="__custom__">Своё поле...</option>
              </select>

              {newBasePresetKey === '__custom__' && (
                <input
                  type="text"
                  value={newBaseKey}
                  onChange={(e) => setNewBaseKey(e.target.value)}
                  placeholder="Ключ (напр. basementTemp)"
                  className="flex-1 min-w-[140px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-white font-mono"
                />
              )}

              <select
                value={newBaseType}
                onChange={(e) => setNewBaseType(e.target.value as NewFieldType)}
                className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-[11px] text-slate-200"
              >
                <option value="string">Строка</option>
                <option value="number">Число</option>
                <option value="boolean">Логич.</option>
              </select>

              {FIELD_VALUE_OPTIONS[newBaseKey] ? (
                <select
                  value={
                    FIELD_VALUE_OPTIONS[newBaseKey].some((o) => o.value === newBaseValue)
                      ? newBaseValue
                      : '__custom_val__'
                  }
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === '__custom_val__') setNewBaseValue('');
                    else setNewBaseValue(v);
                  }}
                  className="flex-1 min-w-[150px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-white cursor-pointer"
                >
                  {FIELD_VALUE_OPTIONS[newBaseKey].map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                  <option value="__custom_val__">Своё значение...</option>
                </select>
              ) : null}

              {(!FIELD_VALUE_OPTIONS[newBaseKey] ||
                !FIELD_VALUE_OPTIONS[newBaseKey].some((o) => o.value === newBaseValue)) && (
                <input
                  type="text"
                  value={newBaseValue}
                  onChange={(e) => setNewBaseValue(e.target.value)}
                  placeholder="Значение..."
                  className="flex-1 min-w-[120px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-white"
                />
              )}

              <button
                type="button"
                disabled={!newBaseKey.trim()}
                onClick={handleAddBasementField}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/45 border border-emerald-500/40 text-emerald-200 text-[11px] font-semibold cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3 h-3" />
                <span>Добавить</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-start gap-2 bg-rose-950/60 border border-rose-700 px-3 py-2 rounded-lg text-rose-200 text-xs">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
        {onCancel && (
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          >
            Свернуть редактор
          </button>
        )}
        <button
          type="button"
          disabled={saving}
          data-testid={`save-params-btn-${license.keyHash}`}
          onClick={() => void handleSubmit()}
          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-gradient-to-r from-emerald-600 to-sky-600 hover:from-emerald-500 hover:to-sky-500 text-white font-bold shadow cursor-pointer disabled:opacity-50"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Сохраняем...' : 'Сохранить параметры'}</span>
        </button>
      </div>
    </div>
  );
};
