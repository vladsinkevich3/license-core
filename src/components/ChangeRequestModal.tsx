/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модальное окно подачи заявки на изменение доступа, параметров расчёта или сброса фиксации.
 * Пользователь указывает конкретные параметры («Что изменить → Текущее значение → На какое значение»),
 * контакты (Telegram, телефон) и комментарий — всё привязывается к активному ключу и отправляется админу.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Send,
  X,
  CheckCircle2,
  AlertTriangle,
  MessageSquarePlus,
  Phone,
  AtSign,
  User,
  Plus,
  Trash2,
  ArrowRight,
  ExternalLink,
} from 'lucide-react';
import {
  ALL_CALCULATION_KEYS,
  AppId,
  CALCULATION_DEFINITIONS,
  CHANGEABLE_FIELD_PRESETS,
  ChangeRequestItem,
  ChangeRequestRecord,
  CalculationKey,
  CURRENT_APP_ID,
  StandardCalculationKey,
  formatChangeRequestSummaryText,
  getAppById,
  refreshUnifiedLicenseFromCloud,
  submitChangeRequest,
} from '../logic/license';
import { resolveTargetCalculationKeyForChangeRequest } from '../logic/applyChangeRequest';
import { normalizeTelegramHandle } from '../logic/creatorSettings';

export interface TguFuelOption {
  code: string;
  name: string;
}

export interface TguBoilerOption {
  id: string;
  name: string;
  nominalCapacity?: number | string;
  capacityUnit?: string;
}

export interface ChangeRequestTguInputPreview {
  studentName?: string;
  groupName?: string;
  fuelCode?: string;
  boilerId?: string;
  loadRatio?: number | string;
  exitGasTempC?: number | string;
  hotAirTempC?: number | string;
  feedWaterTempC?: number | string;
  economizerPipeLengthMm?: number | string;
  economizerPipesPerRow?: number | string;
}

interface ChangeRequestModalProps {
  isOpen: boolean;
  appId?: AppId;
  scope?: 'cipher' | 'basement';
  activeKeyHash?: string | null;
  activeKeyPreview?: string | null;
  currentSnapshot?: Record<string, unknown> | null;
  currentTguInput?: ChangeRequestTguInputPreview;
  fuelOptions?: TguFuelOption[];
  boilerOptions?: TguBoilerOption[];
  adminTelegram?: string;
  onClose: () => void;
  onSubmitted?: (message: string, record?: ChangeRequestRecord) => void;
}

function getCurrentTguValueForField(
  fieldKey: string,
  inp?: ChangeRequestTguInputPreview,
  fuelOptions?: TguFuelOption[],
  boilerOptions?: TguBoilerOption[]
): string {
  if (!inp) return '';
  switch (fieldKey) {
    case 'fuelCode': {
      const code = inp.fuelCode || '';
      const fuel = fuelOptions?.find((f) => f.code === code);
      return fuel ? `${fuel.code} — ${fuel.name}` : code;
    }
    case 'boilerId': {
      const id = inp.boilerId || '';
      const boiler = boilerOptions?.find((b) => b.id === id);
      return boiler ? `${boiler.name} (${boiler.id})` : id;
    }
    case 'loadRatio':
      return inp.loadRatio !== undefined ? String(inp.loadRatio) : '';
    case 'exitGasTempC':
      return inp.exitGasTempC !== undefined ? `${inp.exitGasTempC} °C` : '';
    case 'hotAirTempC':
      return inp.hotAirTempC !== undefined ? `${inp.hotAirTempC} °C` : '';
    case 'feedWaterTempC':
      return inp.feedWaterTempC !== undefined ? `${inp.feedWaterTempC} °C` : '';
    case 'economizerPipeLengthMm':
      return inp.economizerPipeLengthMm !== undefined ? `${inp.economizerPipeLengthMm} мм` : '';
    case 'economizerPipesPerRow':
      return inp.economizerPipesPerRow !== undefined ? String(inp.economizerPipesPerRow) : '';
    case 'unlock':
      return 'Вариант зафиксирован';
    case 'permissions':
      return 'Текущие права ключа';
    default:
      return '';
  }
}

const CUSTOM_VARIANT_SENTINEL = '__CUSTOM__';

interface VariantOption {
  value: string;
  label: string;
}

function buildNumberedOptions(prefix: string, max: number, labelPrefix?: string): VariantOption[] {
  const list: VariantOption[] = [];
  for (let i = 1; i <= max; i++) {
    const code = `${prefix}${i}`;
    list.push({
      value: code,
      label: labelPrefix ? `${code} (${labelPrefix} №${i})` : code,
    });
  }
  return list;
}

const STATIC_FIELD_VARIANT_OPTIONS: Record<string, VariantOption[]> = {
  // Теплофизика
  buildingTypeId: [
    { value: 'Жилое', label: 'Жилое (жилое здание, общежитие, гостиница)' },
    { value: 'Административное', label: 'Административное (бытовое, офисный центр)' },
    { value: 'Общественное', label: 'Общественное (учебный корпус, торговое)' },
    { value: 'Школа', label: 'Школа / Поликлиника' },
    { value: 'Детский сад', label: 'Детский сад / Ясли' },
    { value: 'Больница', label: 'Больница / Лечебно-профилактическое' },
    { value: 'Производственное', label: 'Производственное (сухой / нормальный режим)' },
    { value: 'Бассейн', label: 'Влажное / Бассейн / Баня' },
    { value: 'Складское', label: 'Складское / С-х отапливаемое' },
  ],
  cityCode: [
    { value: 'Г1 (Минск)', label: 'Г1 — Минск' },
    { value: 'Г2 (Брест)', label: 'Г2 — Брест' },
    { value: 'Г3 (Витебск)', label: 'Г3 — Витебск' },
    { value: 'Г4 (Гомель)', label: 'Г4 — Гомель' },
    { value: 'Г5 (Гродно)', label: 'Г5 — Гродно' },
    { value: 'Г6 (Могилёв)', label: 'Г6 — Могилёв' },
    { value: 'Г7 (Барановичи)', label: 'Г7 — Барановичи' },
    { value: 'Г8 (Бобруйск)', label: 'Г8 — Бобруйск' },
    { value: 'Г9 (Борисов)', label: 'Г9 — Борисов' },
    { value: 'Г10 (Лида)', label: 'Г10 — Лида' },
    { value: 'Г11 (Мозырь)', label: 'Г11 — Мозырь' },
    { value: 'Г12 (Новополоцк)', label: 'Г12 — Новополоцк' },
    { value: 'Г13 (Орша)', label: 'Г13 — Орша' },
    { value: 'Г14 (Пинск)', label: 'Г14 — Пинск' },
    { value: 'Г15 (Полоцк)', label: 'Г15 — Полоцк' },
    { value: 'Г16 (Солигорск)', label: 'Г16 — Солигорск' },
    ...Array.from({ length: 113 }, (_, idx) => {
      const code = `Г${idx + 17}`;
      return { value: code, label: `${code} (город по СП 2.04.04-2026)` };
    }),
  ],
  floorsCount: Array.from({ length: 24 }, (_, idx) => ({
    value: String(idx + 1),
    label: `${idx + 1} эт.`,
  })),
  wallCode: buildNumberedOptions('С', 30, 'вариант стены'),
  roofCode: buildNumberedOptions('П', 30, 'вариант покрытия'),
  basementCode: buildNumberedOptions('ПТП', 20, 'перекрытие над техподпольем'),
  insulationCode: buildNumberedOptions('У', 50, 'утеплитель'),
  windowCode: buildNumberedOptions('О', 44, 'оконный блок'),

  // Экология
  cityId: [
    { value: 'МНСК (Минск)', label: 'МНСК — Минск' },
    { value: 'ГМЛ (Гомель)', label: 'ГМЛ — Гомель' },
    { value: 'БРСТ (Брест)', label: 'БРСТ — Брест' },
    { value: 'ВТБ (Витебск)', label: 'ВТБ — Витебск' },
    { value: 'ГРД (Гродно)', label: 'ГРД — Гродно' },
    { value: 'МГЛ (Могилёв)', label: 'МГЛ — Могилёв' },
    { value: 'ХАБ (Хабаровск)', label: 'ХАБ — Хабаровск' },
    { value: 'МСК (Москва)', label: 'МСК — Москва' },
    { value: 'СПБ (Санкт-Петербург)', label: 'СПБ — Санкт-Петербург' },
    { value: 'БРН (Барановичи)', label: 'БРН — Барановичи' },
    { value: 'ББР (Бобруйск)', label: 'ББР — Бобруйск' },
    { value: 'МЗР (Мозырь)', label: 'МЗР — Мозырь' },
    { value: 'НВП (Новополоцк)', label: 'НВП — Новополоцк' },
    { value: 'ПЛЦ (Полоцк)', label: 'ПЛЦ — Полоцк' },
  ],
  fuelId: [
    { value: 'gorlovsky_dm — Уголь каменный ДМ (Горловский)', label: 'Уголь каменный ДМ (Горловский)' },
    { value: 'gorlovsky_ar — Антрацит АР (Горловский)', label: 'Антрацит АР (Горловский)' },
    { value: 'donetsk_dr — Уголь длиннопламенный ДР (Донецкий)', label: 'Уголь ДР (Донецкий)' },
    { value: 'donetsk_ash — Антрацитовый штыб АШ (Донецкий)', label: 'Антрацитовый штыб АШ (Донецкий)' },
    { value: 'kuznetsk_dr — Уголь каменный ДР (Кузнецкий)', label: 'Уголь каменный ДР (Кузнецкий)' },
    { value: 'karaganda_kr — Уголь каменный КР (Карагандинский)', label: 'Уголь каменный КР (Карагандинский)' },
    { value: 'chelyabinsk_bz — Бурый уголь БЗ (Челябинский)', label: 'Бурый уголь БЗ (Челябинский)' },
    { value: 'peat_brick — Торфобрикет (БТ)', label: 'Торфобрикет (БТ, Беларусь)' },
    { value: 'wood_dry — Древесное топливо (щепа / дрова)', label: 'Древесное топливо (щепа / дрова)' },
    { value: 'mazut_low — Мазут малосернистый М100', label: 'Мазут малосернистый М100' },
    { value: 'mazut_high — Мазут сернистый М100', label: 'Мазут сернистый М100' },
    { value: 'natural_gas — Природный газ', label: 'Природный газ (магистральный)' },
  ],
  furnaceId: [
    { value: 'ТПР — Пневмомеханическая + неподвижная решётка', label: 'ТПР — Пневмомеханическая + неподвижная решётка' },
    { value: 'СТР — Слоевая ручная решётка', label: 'СТР — Слоевая ручная решётка' },
    { value: 'ТЦР — Цепная решётка прямого/обратного хода', label: 'ТЦР — Цепная решётка' },
    { value: 'КТС — Камерная пылеугольная (сухое шлакоудаление)', label: 'КТС — Камерная пылеугольная (сухая)' },
    { value: 'КТЖ — Камерная пылеугольная (жидкое шлакоудаление)', label: 'КТЖ — Камерная пылеугольная (жидкая)' },
    { value: 'ГМГ — Газомазутная горелочная топка', label: 'ГМГ — Газомазутная горелочная' },
  ],
  collectorId: [
    { value: 'БО — Без газоочистки (прямой выброс)', label: 'БО — Без газоочистки' },
    { value: 'ЦН15 — Сухой циклон ЦН-15 / БЦУ', label: 'ЦН15 — Сухой циклон ЦН-15 (78%)' },
    { value: 'БЦ — Батарейный циклон БЦ-2 / БЦ-512', label: 'БЦ — Батарейный циклон (85%)' },
    { value: 'ЦН11 — Групповой циклон ЦН-11', label: 'ЦН11 — Групповой циклон ЦН-11' },
    { value: 'МВ — Мокрый золоуловитель / Скруббер', label: 'МВ — Мокрый золоуловитель' },
    { value: 'ЭГА — Электрофильтр (ЭГА / УГ)', label: 'ЭГА — Электрофильтр' },
  ],
  zoneId: [
    { value: 'Селитебная зона (δ = 0.40)', label: 'Селитебная зона / жилая (δ = 0.40)' },
    { value: 'Промышленная зона (δ = 0.15)', label: 'Промышленная зона (δ = 0.15)' },
    { value: 'Природоохранная / курортная зона (δ = 1.00)', label: 'Природоохранная / курортная (δ = 1.00)' },
  ],
  currencyUnit: [
    { value: 'BYN (белорусские рубли)', label: 'BYN (белорусские рубли)' },
    { value: 'у.е. (условные единицы)', label: 'у.е. (условные единицы)' },
  ],

  // ТГУ
  loadRatio: [
    { value: '0.7', label: '0.70 (70% нагрузки)' },
    { value: '0.75', label: '0.75 (75% нагрузки)' },
    { value: '0.8', label: '0.80 (80% нагрузки)' },
    { value: '0.85', label: '0.85 (85% нагрузки)' },
    { value: '0.9', label: '0.90 (90% нагрузки)' },
    { value: '0.95', label: '0.95 (95% нагрузки)' },
    { value: '1.0', label: '1.00 (100% номинал)' },
  ],
  economizerPipeLengthMm: [
    { value: '1500', label: '1500 мм' },
    { value: '2000', label: '2000 мм' },
    { value: '2500', label: '2500 мм' },
    { value: '3000', label: '3000 мм' },
  ],
  economizerPipesPerRow: [
    { value: '4', label: '4 трубы в ряду' },
    { value: '6', label: '6 труб в ряду' },
    { value: '8', label: '8 труб в ряду' },
    { value: '10', label: '10 труб в ряду' },
    { value: '12', label: '12 труб в ряду' },
  ],

  // Общие системные действия
  unlock: [
    { value: 'Снять фиксацию (разблокировать)', label: 'Снять фиксацию (разблокировать)' },
    { value: 'Сбросить только основной шифр', label: 'Сбросить только основной шифр' },
    { value: 'Сбросить только дополнительный расчёт', label: 'Сбросить только дополнительный расчёт' },
  ],
  permissions: [
    { value: 'Открыть все 5 расчётов', label: 'Открыть все 5 расчётов' },
    { value: 'Открыть Теплофизику (Шифр + Подвал)', label: 'Открыть Теплофизику (Шифр + Подвал)' },
    { value: 'Открыть Экологию (Выбросы + Рассеивание)', label: 'Открыть Экологию (Выбросы + Рассеивание)' },
    { value: 'Открыть расчёт ТГУ', label: 'Открыть расчёт ТГУ' },
  ],
};

export const ChangeRequestModal: React.FC<ChangeRequestModalProps> = ({
  isOpen,
  appId = CURRENT_APP_ID,
  scope: scopeProp,
  activeKeyHash,
  activeKeyPreview,
  currentSnapshot,
  currentTguInput,
  fuelOptions,
  boilerOptions,
  adminTelegram,
  onClose,
  onSubmitted,
}) => {
  const appDef = getAppById(appId);
  const fieldPresets = useMemo(
    () => CHANGEABLE_FIELD_PRESETS[appId] ?? CHANGEABLE_FIELD_PRESETS.thermophysics,
    [appId]
  );

  const [requesterName, setRequesterName] = useState('');
  const [telegram, setTelegram] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [showAllCalcs, setShowAllCalcs] = useState(false);
  const [selectedCalcs, setSelectedCalcs] = useState<CalculationKey[]>([...appDef.calculationKeys]);

  // Конструктор списка изменений
  const [changeRows, setChangeRows] = useState<ChangeRequestItem[]>([]);
  const [draftFieldKey, setDraftFieldKey] = useState<string>(fieldPresets[0]?.key || 'custom');
  const [draftCustomLabel, setDraftCustomLabel] = useState('');
  const [draftCurrentValue, setDraftCurrentValue] = useState('');
  const [draftTargetValue, setDraftTargetValue] = useState('');
  const [isCustomTargetMode, setIsCustomTargetMode] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedRecord, setSubmittedRecord] = useState<ChangeRequestRecord | null>(null);

  const initDraftForField = useCallback(
    (key: string) => {
      setDraftFieldKey(key);
      setIsCustomTargetMode(false);
      if (appId === 'tgu') {
        setDraftCurrentValue(
          getCurrentTguValueForField(key, currentTguInput, fuelOptions, boilerOptions)
        );
      } else if (currentSnapshot && typeof currentSnapshot === 'object') {
        const aliasMap: Record<string, string[]> = {
          buildingTypeId: ['buildingTypeId', 'buildingType'],
          cityCode: ['cityCode', 'city'],
          floorsCount: ['floorsCount', 'floors'],
          wallCode: ['wallCode'],
          roofCode: ['roofCode'],
          basementCode: ['basementCode', 'basementType'],
          insulationCode: ['insulationCode'],
          windowCode: ['windowCode'],
          rawCipher: ['rawCipher'],
          floorArea: ['floorArea', 'floorAreaM2'],
          basementHeight: ['basementHeight', 'basementHeightM'],
          R_plinth: ['R_plinth'],
          airExchangeRate: ['airExchangeRate'],
          cityId: ['cityId', 'city'],
          fuelId: ['fuelId', 'fuel'],
          furnaceId: ['furnaceId', 'furnace'],
          collectorId: ['collectorId', 'collector'],
          zoneId: ['zoneId', 'zone'],
          currencyUnit: ['currencyUnit'],
        };
        const planSrc =
          currentSnapshot.basementPlan && typeof currentSnapshot.basementPlan === 'object'
            ? (currentSnapshot.basementPlan as Record<string, unknown>)
            : null;
        const econSrc =
          currentSnapshot.economicsOverrides && typeof currentSnapshot.economicsOverrides === 'object'
            ? (currentSnapshot.economicsOverrides as Record<string, unknown>)
            : null;
        const candidates = aliasMap[key] || [key];
        let found = '';
        for (const c of candidates) {
          const v = currentSnapshot[c] ?? planSrc?.[c] ?? econSrc?.[c];
          if (v !== undefined && v !== null && String(v).trim() !== '') {
            found = String(v).trim();
            break;
          }
        }
        setDraftCurrentValue(found);
      } else {
        setDraftCurrentValue('');
      }
      if (key === 'unlock' || key === 'unlockEconomics') {
        setDraftTargetValue('Снять фиксацию (разблокировать)');
      } else {
        setDraftTargetValue('');
      }
      if (key !== 'custom') {
        setDraftCustomLabel('');
      }
    },
    [appId, currentSnapshot, currentTguInput, fuelOptions, boilerOptions]
  );

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setSubmittedRecord(null);
    const appCalcs = getAppById(appId).calculationKeys;
    if (scopeProp === 'basement' && appCalcs.length > 1) {
      setSelectedCalcs([appCalcs[1]]);
    } else if (scopeProp === 'cipher' && appCalcs.length > 0) {
      setSelectedCalcs([appCalcs[0]]);
    } else {
      setSelectedCalcs([...appCalcs]);
    }
    setChangeRows([]);
    const presetsForApp = CHANGEABLE_FIELD_PRESETS[appId] ?? CHANGEABLE_FIELD_PRESETS.thermophysics;
    const preferredSecondaryKey =
      scopeProp === 'basement'
        ? appId === 'ecology'
          ? 'zoneId'
          : appId === 'thermophysics'
          ? 'floorArea'
          : ''
        : '';
    const defaultField =
      (preferredSecondaryKey &&
        presetsForApp.find((p) => p.key === preferredSecondaryKey)?.key) ||
      presetsForApp[0]?.key ||
      'custom';
    initDraftForField(defaultField);
    if (currentTguInput?.studentName && !requesterName) {
      const fullLabel = currentTguInput.groupName
        ? `${currentTguInput.studentName} (${currentTguInput.groupName})`
        : currentTguInput.studentName;
      setRequesterName(fullLabel);
    }
  }, [isOpen, appId, scopeProp, currentTguInput, initDraftForField, requesterName]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const activePreset =
    fieldPresets.find((p) => p.key === draftFieldKey) ?? fieldPresets[fieldPresets.length - 1];

  const toggleCalc = (key: CalculationKey) => {
    setSelectedCalcs((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const buildPendingRow = (): ChangeRequestItem | null => {
    const targetVal = draftTargetValue.trim();
    if (!targetVal) return null;
    const label =
      draftFieldKey === 'custom'
        ? draftCustomLabel.trim() || 'Своё предложение'
        : activePreset?.label || draftFieldKey;
    const isCustomProposal = isCustomTargetMode || draftFieldKey === 'custom';
    return {
      fieldKey: draftFieldKey || 'custom',
      fieldLabel: label.slice(0, 120),
      currentValue: draftCurrentValue.trim().slice(0, 240),
      targetValue: targetVal.slice(0, 240),
      ...(isCustomProposal ? { isCustomProposal: true } : {}),
    };
  };

  const handleAddChangeRow = () => {
    setErrorMsg(null);
    const nextRow = buildPendingRow();
    if (!nextRow) {
      setErrorMsg('Укажите, на какое значение нужно изменить выбранный параметр.');
      return;
    }
    if (changeRows.length >= 10) {
      setErrorMsg('Максимум 10 изменений в одном запросе.');
      return;
    }
    setChangeRows((prev) => [...prev, nextRow]);
    setDraftTargetValue('');
    setDraftCustomLabel('');
    setIsCustomTargetMode(false);
  };

  const handleRemoveRow = (index: number) => {
    setChangeRows((prev) => prev.filter((_, idx) => idx !== index));
  };

  const visibleCalculations = showAllCalcs
    ? ALL_CALCULATION_KEYS
    : appDef.calculationKeys;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg(null);

    const pendingRow = buildPendingRow();
    const combinedChanges = pendingRow
      ? [...changeRows, pendingRow].slice(0, 10)
      : changeRows;

    if (combinedChanges.length === 0 && message.trim().length < 5) {
      setErrorMsg(
        'Укажите, что нужно изменить: заполните поле «На какое значение» или напишите комментарий (минимум 5 символов).'
      );
      return;
    }

    const resolvedTargetSlot = resolveTargetCalculationKeyForChangeRequest(
      appId,
      scopeProp,
      combinedChanges
    );
    const effectiveScope: 'cipher' | 'basement' =
      resolvedTargetSlot === 'thermophysics_2' || resolvedTargetSlot === 'ecology_2'
        ? 'basement'
        : 'cipher';

    setIsSubmitting(true);
    try {
      const created = await submitChangeRequest({
        appId,
        scope: effectiveScope,
        requesterName,
        telegram,
        phone,
        keyHash: activeKeyHash,
        keyPreview: activeKeyPreview,
        message,
        requestedCalculations: selectedCalcs,
        requestedChanges: combinedChanges,
      });
      if (created.status === 'approved') {
        await refreshUnifiedLicenseFromCloud();
      }
      setSubmittedRecord(created);
      setMessage('');
      setChangeRows([]);
      setDraftTargetValue('');
      onSubmitted?.(
        created.status === 'approved'
          ? 'Заявка одобрена автоматически! Расчёт обновлён и зафиксирован.'
          : 'Заявка на изменение отправлена администратору.',
        created
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось отправить заявку.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const safeAdminTgHandle = normalizeTelegramHandle(adminTelegram || '@w_e_r_t_y_1');
  const telegramShareUrl =
    submittedRecord && safeAdminTgHandle
      ? `https://t.me/${encodeURIComponent(
          safeAdminTgHandle.slice(1)
        )}?text=${encodeURIComponent(formatChangeRequestSummaryText(submittedRecord))}`
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm print:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-request-title"
      data-testid="change-request-modal"
    >
      <div
        className="fixed inset-0"
        onClick={() => {
          if (!isSubmitting) onClose();
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-2xl bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-900/95">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-sky-600/20 border border-sky-500/40 flex items-center justify-center text-sky-400 shrink-0">
              <MessageSquarePlus className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="change-request-title"
                className="text-sm sm:text-base font-bold text-white leading-tight"
              >
                Запрос на изменение у администратора
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Приложение: <span className="text-sky-300 font-semibold">{appDef.title}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Закрыть окно заявки"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {submittedRecord ? (
            <div className="bg-emerald-950/50 border border-emerald-500/40 rounded-xl p-4 space-y-3 text-emerald-100">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="font-bold text-sm">
                    {submittedRecord.status === 'approved'
                      ? 'Заявка одобрена автоматически!'
                      : 'Запрос отправлен администратору!'}
                  </div>
                  <p className="text-emerald-200/85 leading-relaxed">
                    {submittedRecord.status === 'approved'
                      ? 'Изменения применены к вашему расчёту, пересчитаны и снова зафиксированы.'
                      : 'Уведомление направлено администратору, а ваша лицензия в реестре подсвечена с точным списком правок. Как только администратор применит изменения, они автоматически подтянутся в вашем приложении.'}
                  </p>

                  {submittedRecord.requestedChanges && submittedRecord.requestedChanges.length > 0 && (
                    <div className="bg-slate-950/70 border border-emerald-500/25 rounded-lg p-2.5 space-y-1">
                      <div className="text-[11px] font-semibold text-emerald-300">
                        Указанные изменения:
                      </div>
                      {submittedRecord.requestedChanges.map((item, idx) => (
                        <div
                          key={`${item.fieldKey}_${idx}`}
                          className="text-[11px] text-slate-200 flex flex-wrap items-center gap-1.5"
                        >
                          <span className="font-semibold text-white">{item.fieldLabel}:</span>
                          {item.currentValue && (
                            <>
                              <span className="text-slate-400">{item.currentValue}</span>
                              <ArrowRight className="w-3 h-3 text-emerald-400" />
                            </>
                          )}
                          <span className="text-emerald-300 font-semibold">{item.targetValue}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="text-[11px] font-mono text-emerald-300/80 pt-0.5">
                    ID заявки: {submittedRecord.id}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-500/20">
                {telegramShareUrl ? (
                  <a
                    href={telegramShareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600/25 hover:bg-sky-600/40 text-sky-200 border border-sky-500/40 font-semibold transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Написать в Telegram админу ({safeAdminTgHandle})</span>
                  </a>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSubmittedRecord(null)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-medium cursor-pointer"
                  >
                    Отправить ещё
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                  >
                    Готово
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-1 space-y-1.5">
                  <label className="text-slate-300 font-medium flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-slate-400" />
                    <span>Имя / ФИО и группа *</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={requesterName}
                    onChange={(e) => setRequesterName(e.target.value)}
                    placeholder="Иванов И. И., 11004224"
                    data-testid="change-request-name"
                    className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white placeholder-slate-600 outline-none focus:border-sky-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-slate-300 font-medium flex items-center gap-1.5">
                    <AtSign className="w-3.5 h-3.5 text-sky-400" />
                    <span>Telegram (для ответа)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={65}
                    value={telegram}
                    onChange={(e) => setTelegram(e.target.value)}
                    placeholder="@username"
                    data-testid="change-request-telegram"
                    className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white placeholder-slate-600 outline-none focus:border-sky-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-slate-300 font-medium flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Телефон</span>
                  </label>
                  <input
                    type="tel"
                    maxLength={32}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+375 29 123-45-67"
                    data-testid="change-request-phone"
                    className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white placeholder-slate-600 outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              {/* Конструктор: что изменить -> на какое значение */}
              <div className="bg-slate-950/75 border border-sky-500/30 rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-sky-200">
                      Укажите, что нужно изменить и на какое значение
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Администратор увидит этот список прямо на карточке вашего ключа и сможет применить изменения.
                    </p>
                  </div>
                  {changeRows.length > 0 && (
                    <span className="text-[11px] font-mono text-sky-300 bg-sky-950/60 border border-sky-500/30 px-2 py-0.5 rounded">
                      Позиций: {changeRows.length}
                    </span>
                  )}
                </div>

                {changeRows.length > 0 && (
                  <div className="space-y-1.5" data-testid="change-request-items-list">
                    {changeRows.map((item, idx) => (
                      <div
                        key={`${item.fieldKey}_${idx}`}
                        className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-2"
                      >
                        <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-semibold text-white">{item.fieldLabel}:</span>
                          {item.currentValue && (
                            <>
                              <span className="text-slate-400 line-through">{item.currentValue}</span>
                              <ArrowRight className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                            </>
                          )}
                          <span className="text-emerald-300 font-semibold">{item.targetValue}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(idx)}
                          className="p-1 rounded text-slate-400 hover:text-rose-300 hover:bg-slate-800 cursor-pointer"
                          title="Удалить позицию"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div className="sm:col-span-4 space-y-1">
                    <label className="text-[11px] text-slate-400 block">
                      Параметр / что изменить
                    </label>
                    <select
                      value={draftFieldKey}
                      onChange={(e) => initDraftForField(e.target.value)}
                      data-testid="change-request-field-select"
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-white outline-none focus:border-sky-500"
                    >
                      {fieldPresets.map((preset) => (
                        <option key={preset.key} value={preset.key}>
                          {preset.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {draftFieldKey === 'custom' && (
                    <div className="sm:col-span-4 space-y-1">
                      <label className="text-[11px] text-slate-400 block">
                        Название параметра
                      </label>
                      <input
                        type="text"
                        maxLength={120}
                        value={draftCustomLabel}
                        onChange={(e) => setDraftCustomLabel(e.target.value)}
                        placeholder="Например: Вариант / температура"
                        className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-white placeholder-slate-600 outline-none focus:border-sky-500"
                      />
                    </div>
                  )}

                  <div className={`${draftFieldKey === 'custom' ? 'sm:col-span-4' : 'sm:col-span-3'} space-y-1`}>
                    <label className="text-[11px] text-slate-400 block">
                      Текущее значение
                    </label>
                    <input
                      type="text"
                      maxLength={240}
                      value={draftCurrentValue}
                      onChange={(e) => setDraftCurrentValue(e.target.value)}
                      placeholder="Было (если известно)"
                      data-testid="change-request-current-value"
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-slate-200 placeholder-slate-600 outline-none focus:border-sky-500"
                    />
                  </div>

                  <div className={`${draftFieldKey === 'custom' ? 'sm:col-span-9' : 'sm:col-span-5'} space-y-1.5`}>
                    <label className="text-[11px] text-slate-400 block">
                      На какое значение изменить *
                    </label>
                    {(() => {
                      let dropdownOptions: VariantOption[] | null = null;
                      if (appId === 'tgu' && draftFieldKey === 'fuelCode' && fuelOptions && fuelOptions.length > 0) {
                        dropdownOptions = fuelOptions.map((f) => ({
                          value: `${f.code} — ${f.name}`,
                          label: `${f.code} — ${f.name}`,
                        }));
                      } else if (appId === 'tgu' && draftFieldKey === 'boilerId' && boilerOptions && boilerOptions.length > 0) {
                        dropdownOptions = boilerOptions.map((b) => ({
                          value: `${b.id} (${b.name})`,
                          label: `${b.name}${b.nominalCapacity ? ` (${b.nominalCapacity} ${b.capacityUnit || ''})` : ''}`,
                        }));
                      } else if (STATIC_FIELD_VARIANT_OPTIONS[draftFieldKey]) {
                        dropdownOptions = STATIC_FIELD_VARIANT_OPTIONS[draftFieldKey];
                      }

                      if (dropdownOptions && dropdownOptions.length > 0) {
                        const selectValue = isCustomTargetMode
                          ? CUSTOM_VARIANT_SENTINEL
                          : dropdownOptions.some((o) => o.value === draftTargetValue)
                          ? draftTargetValue
                          : '';

                        return (
                          <div className="space-y-1.5">
                            <select
                              value={selectValue}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === CUSTOM_VARIANT_SENTINEL) {
                                  setIsCustomTargetMode(true);
                                  setDraftTargetValue('');
                                } else {
                                  setIsCustomTargetMode(false);
                                  setDraftTargetValue(val);
                                }
                              }}
                              data-testid="change-request-target-value"
                              className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-white outline-none focus:border-sky-500"
                            >
                              <option value="">Выберите вариант из списка...</option>
                              {dropdownOptions.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                              <option value={CUSTOM_VARIANT_SENTINEL}>
                                Предложить своё изменение...
                              </option>
                            </select>

                            {isCustomTargetMode && (
                              <input
                                type="text"
                                maxLength={240}
                                value={draftTargetValue}
                                onChange={(e) => setDraftTargetValue(e.target.value)}
                                placeholder="Введите свой вариант изменения..."
                                data-testid="change-request-target-custom-input"
                                className="w-full rounded-lg bg-slate-950 border border-sky-500/60 px-2.5 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-sky-400"
                              />
                            )}
                          </div>
                        );
                      }

                      return (
                        <input
                          type="text"
                          maxLength={240}
                          value={draftTargetValue}
                          onChange={(e) => setDraftTargetValue(e.target.value)}
                          placeholder={activePreset?.placeholder || 'Желаемое значение или своё предложение'}
                          data-testid="change-request-target-value"
                          className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-2 text-xs text-white placeholder-slate-600 outline-none focus:border-sky-500"
                        />
                      );
                    })()}
                  </div>

                  {draftFieldKey === 'custom' && <div className="hidden sm:block sm:col-span-3" />}
                </div>

                {(isCustomTargetMode || draftFieldKey === 'custom') && (
                  <p className="text-[11px] text-amber-300/90 bg-amber-950/35 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                    Своё предложение всегда направляется на ручную проверку администратору, даже если для ключа включён авто-ответ.
                  </p>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleAddChangeRow}
                    data-testid="change-request-add-item-btn"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 text-sky-200 border border-sky-500/40 text-[11px] font-semibold cursor-pointer transition"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Добавить ещё изменение в список</span>
                  </button>
                </div>
              </div>

              {/* Затронутые расчёты */}
              <div className="space-y-2 bg-slate-950/60 border border-slate-800 rounded-xl p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-300">
                    Какие расчёты затронуты в запросе:
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllCalcs((v) => !v)}
                    className="text-[11px] text-sky-400 hover:underline cursor-pointer"
                  >
                    {showAllCalcs ? 'Только текущее приложение' : 'Показать все 5 расчётов'}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {visibleCalculations.map((calcKey) => {
                    const def = CALCULATION_DEFINITIONS[calcKey as StandardCalculationKey];
                    const checked = selectedCalcs.includes(calcKey);
                    return (
                      <label
                        key={calcKey}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border cursor-pointer transition ${
                          checked
                            ? 'bg-sky-950/40 border-sky-500/50 text-white'
                            : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCalc(calcKey)}
                        />
                        <span className="font-medium text-[11px]">{def ? def.label : calcKey}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-slate-300 font-medium block">
                  Дополнительный комментарий {changeRows.length === 0 && !draftTargetValue.trim() ? '*' : '(необязательно)'}
                </label>
                <textarea
                  maxLength={1000}
                  rows={2}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Уточните причину изменения или дополнительные пожелания..."
                  data-testid="change-request-message"
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2 text-xs text-white placeholder-slate-600 outline-none focus:border-sky-500 resize-y"
                />
              </div>

              {activeKeyPreview && (
                <div className="text-[11px] text-slate-400 bg-slate-950/50 border border-slate-800 rounded-lg px-3 py-2 flex items-center justify-between">
                  <span>Активный ключ в этом приложении:</span>
                  <span className="font-mono text-slate-200">{activeKeyPreview}</span>
                </div>
              )}

              {errorMsg && (
                <div
                  className="flex items-start gap-2 rounded-xl bg-rose-950/60 border border-rose-700/60 px-3 py-2 text-rose-200"
                  role="alert"
                >
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-medium cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  data-testid="change-request-submit"
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? 'Отправка...' : 'Отправить запрос админу'}</span>
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
};
