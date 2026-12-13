/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Раздел «Лицензии и доступы»:
 * - Управление едиными ключами с гранулярными правами на 5 расчётов
 * - Интерактивные переключатели 5 расчётов и пресеты в один клик
 * - Поиск, фильтры по приложениям, статусам, архиву и мастер-лицензиям
 * - Экспорт в Excel (.xlsx), активация/деактивация, редактирование контактов
 */

import React, { useMemo, useState } from 'react';
import {
  Search,
  Filter,
  Plus,
  Download,
  Copy,
  Check,
  Power,
  Archive,
  ArchiveRestore,
  Trash2,
  Edit3,
  ExternalLink,
  Crown,
  KeyRound,
  Sparkles,
  Phone,
  MessageCircle,
  Clock,
  Shield,
  Layers,
  CheckSquare,
  Square,
  ChevronDown,
  RotateCcw,
  SlidersHorizontal,
  Lock,
  Unlock,
  Zap,
} from 'lucide-react';
import {
  BuiltInAppId,
  CalculationKey,
  CalculationStatesMap,
  ManagedLicenseRecord,
  RegisteredApp,
  StandardCalculationKey,
} from '../types/licensing';
import {
  CALCULATION_DEFINITIONS,
  STANDARD_CALCULATION_KEYS,
  detectPresetFromCalculations,
  formatCalculationsSummary,
  getAllRegisteredApps,
  getPresetCalculations,
  hasAnyAccessForApp,
  normalizeCalculationStates,
} from '../logic/appRegistry';
import { getSafeLicenseTelegramUrl, getSafeTelHref } from '../logic/contacts';
import { exportLicensesToExcel } from '../export/excelExport';
import { UserCalculationParamsEditor } from './UserCalculationParamsEditor';
import { getCloudflareAdminToken } from '../logic/cloudflareApi';

export interface LicenseInspectTarget {
  appId: BuiltInAppId;
  section?: 'cipher' | 'basement' | 'economics';
  license: ManagedLicenseRecord;
}

function buildAppLaunchUrl(
  baseUrl: string,
  keyCode: string,
  scope?: 'cipher' | 'basement'
): string {
  const cleanBase = (baseUrl || '').trim();
  if (!cleanBase) return '#';
  const sep = cleanBase.includes('?') ? '&' : '?';
  const scopePart = scope === 'basement' ? '&scope=basement' : '';
  const token = getCloudflareAdminToken();
  const tokenPart = token ? `&adminToken=${encodeURIComponent(token)}` : '';
  return `${cleanBase}${sep}autoKey=${encodeURIComponent(keyCode)}&adminMode=true${scopePart}${tokenPart}`;
}

function formatCipherSummaryFromSnapshot(rec: ManagedLicenseRecord): string {
  if (rec.rawCipherPreview && rec.rawCipherPreview.trim()) {
    return rec.rawCipherPreview.trim();
  }
  const snap = rec.cipherSnapshot;
  if (!snap || typeof snap !== 'object') return '';
  if (typeof snap.rawCipher === 'string' && snap.rawCipher.trim()) {
    return snap.rawCipher.trim();
  }
  if (typeof snap.fuelCode === 'string' || typeof snap.boilerId === 'string') {
    const parts = [
      snap.fuelCode ? `Топливо: ${String(snap.fuelCode)}` : '',
      snap.boilerId ? `Котёл: ${String(snap.boilerId)}` : '',
      snap.loadRatio !== undefined ? `β=${String(snap.loadRatio)}` : '',
    ].filter(Boolean);
    if (parts.length > 0) return parts.join(' · ');
  }
  if (typeof snap.cityCode === 'string') {
    const parts = [
      snap.buildingType ? String(snap.buildingType) : '',
      String(snap.cityCode),
      snap.floorsCount !== undefined ? String(snap.floorsCount) : '',
      snap.wallCode ? String(snap.wallCode) : '',
      snap.roofCode ? String(snap.roofCode) : '',
      snap.basementCode ? String(snap.basementCode) : '',
      snap.insulationCode ? String(snap.insulationCode) : '',
      snap.windowCode ? String(snap.windowCode) : '',
    ].filter(Boolean);
    if (parts.length > 0) return parts.join(' – ');
  }
  return 'Параметры расчёта сохранены';
}

function formatBasementSummaryFromOverrides(ov?: Record<string, unknown> | null): string {
  if (!ov || typeof ov !== 'object') return '';
  const bp = (ov.basementPlan && typeof ov.basementPlan === 'object'
    ? ov.basementPlan
    : ov) as Record<string, unknown>;
  const parts: string[] = [];
  if (bp.floorArea !== undefined) parts.push(`Fпол=${bp.floorArea} м²`);
  if (bp.longSide !== undefined) parts.push(`L=${bp.longSide} м`);
  if (bp.shortSide !== undefined) parts.push(`B=${bp.shortSide} м`);
  if (bp.basementHeight !== undefined) parts.push(`Hпод=${bp.basementHeight} м`);
  if (bp.zoneId !== undefined) parts.push(`Зона=${bp.zoneId}`);
  if (bp.currencyUnit !== undefined) parts.push(`Валюта=${bp.currencyUnit}`);
  if (parts.length > 0) return parts.join(', ');
  const keys = Object.keys(ov);
  return keys.length > 0 ? `Доп. параметры (${keys.slice(0, 4).join(', ')})` : '';
}

function detectAppWithSavedData(
  rec: ManagedLicenseRecord,
  launchApps: RegisteredApp[]
): RegisteredApp | null {
  if (launchApps.length === 0) return null;

  if (rec.lastAppId) {
    const byLast = launchApps.find((a) => a.id === rec.lastAppId);
    if (byLast) return byLast;
  }

  const snap = rec.cipherSnapshot;
  if (snap && typeof snap === 'object') {
    if (
      snap.fuelCode !== undefined ||
      snap.boilerId !== undefined ||
      snap.exitGasTempC !== undefined ||
      snap.loadRatio !== undefined
    ) {
      const tguApp = launchApps.find((a) => a.id === 'tgu');
      if (tguApp) return tguApp;
    }
    if (
      snap.fuelId !== undefined ||
      snap.furnaceId !== undefined ||
      snap.collectorId !== undefined ||
      snap.cityId !== undefined
    ) {
      const ecoApp = launchApps.find((a) => a.id === 'ecology');
      if (ecoApp) return ecoApp;
    }
    if (
      snap.cityCode !== undefined ||
      snap.buildingType !== undefined ||
      snap.buildingTypeId !== undefined ||
      snap.wallCode !== undefined ||
      snap.roofCode !== undefined ||
      snap.basementCode !== undefined
    ) {
      const tfApp = launchApps.find((a) => a.id === 'thermophysics');
      if (tfApp) return tfApp;
    }
  }

  const ov = rec.basementOverrides;
  if (ov && typeof ov === 'object') {
    if (
      ov.zoneId !== undefined ||
      ov.currencyUnit !== undefined ||
      ov.economicsOverrides !== undefined
    ) {
      const ecoApp = launchApps.find((a) => a.id === 'ecology');
      if (ecoApp) return ecoApp;
    }
    if (
      ov.basementPlan !== undefined ||
      ov.floorArea !== undefined ||
      ov.basementHeight !== undefined
    ) {
      const tfApp = launchApps.find((a) => a.id === 'thermophysics');
      if (tfApp) return tfApp;
    }
  }

  const preview = (rec.rawCipherPreview || '').trim();
  if (preview) {
    if (/кот[её]л|дквр|топливо|β\s*=/i.test(preview)) {
      const tguApp = launchApps.find((a) => a.id === 'tgu');
      if (tguApp) return tguApp;
    }
    if (/топка|тпр|стр|цн|эко|выброс|зона/i.test(preview)) {
      const ecoApp = launchApps.find((a) => a.id === 'ecology');
      if (ecoApp) return ecoApp;
    }
    if (/С\d+.*П\d+|ПТП\d+|Г\d+/i.test(preview)) {
      const tfApp = launchApps.find((a) => a.id === 'thermophysics');
      if (tfApp) return tfApp;
    }
  }

  return null;
}

function buildStructuredValueChips(rec: ManagedLicenseRecord): Array<{ label: string; value: string }> {
  const chips: Array<{ label: string; value: string }> = [];
  const snap = rec.cipherSnapshot;
  if (snap && typeof snap === 'object') {
    if (snap.buildingType || snap.buildingTypeId) {
      chips.push({ label: 'Тип', value: String(snap.buildingType || snap.buildingTypeId) });
    }
    if (snap.cityCode || snap.cityId) {
      chips.push({ label: 'Город', value: String(snap.cityCode || snap.cityId) });
    }
    if (snap.floorsCount !== undefined) {
      chips.push({ label: 'Этажей', value: String(snap.floorsCount) });
    }
    if (snap.wallCode) chips.push({ label: 'Стена', value: String(snap.wallCode) });
    if (snap.roofCode) chips.push({ label: 'Кровля', value: String(snap.roofCode) });
    if (snap.basementCode) chips.push({ label: 'ПТП', value: String(snap.basementCode) });
    if (snap.insulationCode) chips.push({ label: 'Утепл.', value: String(snap.insulationCode) });
    if (snap.windowCode) chips.push({ label: 'Окна', value: String(snap.windowCode) });
    if (snap.fuelCode) chips.push({ label: 'Топливо', value: String(snap.fuelCode) });
    if (snap.boilerId) chips.push({ label: 'Котёл', value: String(snap.boilerId) });
    if (snap.loadRatio !== undefined) chips.push({ label: 'β', value: String(snap.loadRatio) });
    if (snap.exitGasTempC !== undefined) {
      chips.push({ label: 'ϑух', value: `${String(snap.exitGasTempC)} °C` });
    }
    if (snap.fuelId) chips.push({ label: 'Топливо', value: String(snap.fuelId) });
    if (snap.furnaceId) chips.push({ label: 'Топка', value: String(snap.furnaceId) });
    if (snap.collectorId) chips.push({ label: 'Очистка', value: String(snap.collectorId) });
  }
  const ov = rec.basementOverrides;
  if (ov && typeof ov === 'object') {
    const bp = (ov.basementPlan && typeof ov.basementPlan === 'object'
      ? ov.basementPlan
      : ov) as Record<string, unknown>;
    if (bp.floorArea !== undefined) chips.push({ label: 'Fпол', value: `${bp.floorArea} м²` });
    if (bp.basementHeight !== undefined) chips.push({ label: 'Hпод', value: `${bp.basementHeight} м` });
    if (bp.zoneId !== undefined) chips.push({ label: 'Зона', value: String(bp.zoneId) });
    if (bp.currencyUnit !== undefined) chips.push({ label: 'Валюта', value: String(bp.currencyUnit) });
  }
  return chips.slice(0, 10);
}

interface LicensesViewProps {
  licenses: ManagedLicenseRecord[];
  isCloudAdmin: boolean;
  registeredApps?: RegisteredApp[];
  onOpenCreateModal: () => void;
  onOpenEditModal: (license: ManagedLicenseRecord) => void;
  onToggleActive: (license: ManagedLicenseRecord) => void;
  onToggleArchive: (license: ManagedLicenseRecord) => void;
  onToggleAutoApprove: (license: ManagedLicenseRecord) => void;
  onDeleteLicense: (license: ManagedLicenseRecord) => void;
  onUpdateCalculations: (
    keyHash: string,
    nextCalculations: Record<string, boolean>
  ) => void;
  onSaveCalculationParams: (
    license: ManagedLicenseRecord,
    params: {
      calcKey?: CalculationKey;
      rawCipherPreview?: string;
      cipherSnapshot?: Record<string, unknown> | null;
      basementOverrides?: Record<string, unknown> | null;
      calculationStates?: CalculationStatesMap;
      slotSnapshot?: Record<string, unknown> | null;
      locked: boolean;
      actionLabel?: string;
      details?: string;
    }
  ) => Promise<void>;
  onSeedDemoKeys: () => void;
  onLoadUserCalculation?: (target: LicenseInspectTarget) => void;
}

export const LicensesView: React.FC<LicensesViewProps> = ({
  licenses,
  isCloudAdmin,
  registeredApps: propsRegisteredApps,
  onOpenCreateModal,
  onOpenEditModal,
  onToggleActive,
  onToggleArchive,
  onToggleAutoApprove,
  onDeleteLicense,
  onUpdateCalculations,
  onSaveCalculationParams,
  onSeedDemoKeys,
  onLoadUserCalculation,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAppFilter, setSelectedAppFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'disabled' | 'archived'>('all');
  const [masterOnly, setMasterOnly] = useState(false);
  const [autoApproveOnly, setAutoApproveOnly] = useState(false);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [expandedCipherHash, setExpandedCipherHash] = useState<string | null>(null);
  const [editingParamsHash, setEditingParamsHash] = useState<string | null>(null);
  const [unlockingHash, setUnlockingHash] = useState<string | null>(null);
  const [openPickerHash, setOpenPickerHash] = useState<string | null>(null);

  const registeredApps = useMemo(
    () => (propsRegisteredApps && propsRegisteredApps.length > 0 ? propsRegisteredApps : getAllRegisteredApps()),
    [propsRegisteredApps]
  );

  // Копирование ключа в буфер
  const handleCopyKey = (key: string, hash: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(key).then(() => {
        setCopiedHash(hash);
        setTimeout(() => setCopiedHash(null), 2000);
      });
    }
  };

  // Фильтрация списка лицензий
  const filteredLicenses = useMemo(() => {
    return licenses.filter((rec) => {
      // Поиск
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const matchName = rec.ownerName.toLowerCase().includes(query);
        const matchKey = rec.keyCode.toLowerCase().includes(query);
        const matchHash = rec.keyHash.toLowerCase().includes(query);
        const matchTg = (rec.telegram || '').toLowerCase().includes(query);
        const matchPhone = (rec.phone || '').toLowerCase().includes(query);
        const matchNotes = (rec.notes || '').toLowerCase().includes(query);
        if (!matchName && !matchKey && !matchHash && !matchTg && !matchPhone && !matchNotes) {
          return false;
        }
      }

      // Фильтр по приложению
      if (selectedAppFilter !== 'all') {
        const hasAccess = hasAnyAccessForApp(
          rec.enabledCalculations,
          rec.masterApps,
          selectedAppFilter
        );
        if (!hasAccess) return false;
      }

      // Фильтр по статусу
      if (statusFilter === 'active' && (!rec.active || rec.archived)) return false;
      if (statusFilter === 'disabled' && (rec.active || rec.archived)) return false;
      if (statusFilter === 'archived' && !rec.archived) return false;
      if (statusFilter === 'all' && rec.archived) return false; // По умолчанию скрываем архив в 'all'

      // Фильтр только мастер-лицензии
      if (masterOnly && (!rec.masterApps || rec.masterApps.length === 0)) return false;

      // Фильтр только авто-одобрение заявок
      if (autoApproveOnly && !rec.autoApproveChangeRequests) return false;

      return true;
    });
  }, [licenses, searchQuery, selectedAppFilter, statusFilter, masterOnly, autoApproveOnly]);

  // Быстрое переключение одного расчёта из 5
  const handleToggleSingleCalculation = (
    rec: ManagedLicenseRecord,
    calcKey: string
  ) => {
    const current = Boolean(rec.enabledCalculations?.[calcKey]);
    const nextCalcs = {
      ...(rec.enabledCalculations || {}),
      [calcKey]: !current,
    };
    onUpdateCalculations(rec.keyHash, nextCalcs);
  };

  // Быстрое применение пресета
  const handleApplyPreset = (rec: ManagedLicenseRecord, presetId: string) => {
    const nextCalcs = getPresetCalculations(presetId);
    onUpdateCalculations(rec.keyHash, nextCalcs);
  };

  // Экспорт
  const handleExport = async () => {
    setIsExporting(true);
    try {
      await exportLicensesToExcel(filteredLicenses, 'Реестр_Лицензий');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Верхний блок: Поиск, Фильтры и Главные Действия */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Поиск */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск по ключу, владельцу, Telegram, телефону..."
              className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
            />
          </div>

          {/* Кнопки действий: Создать и Экспорт */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenCreateModal}
              data-testid="create-unified-license-btn"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white text-xs font-bold shadow-md shadow-sky-600/20 transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Выдать единый ключ</span>
            </button>

            <button
              type="button"
              onClick={handleExport}
              disabled={isExporting || filteredLicenses.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5 text-sky-400" />
              <span>{isExporting ? 'Экспорт...' : 'Экспорт в Excel'}</span>
            </button>

            {licenses.length === 0 && (
              <button
                type="button"
                onClick={onSeedDemoKeys}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 text-xs font-medium transition cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Загрузить демо-ключи</span>
              </button>
            )}
          </div>
        </div>

        {/* Строка фильтров */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80 text-xs">
          <span className="text-slate-400 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider">
            <Filter className="w-3 h-3 text-slate-500" />
            Фильтры:
          </span>

          {/* Фильтр по приложению */}
          <select
            value={selectedAppFilter}
            onChange={(e) => setSelectedAppFilter(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-sky-500"
          >
            <option value="all">Все приложения ({licenses.length})</option>
            {registeredApps.map((app) => (
              <option key={app.id} value={app.id}>
                {app.shortTitle}
              </option>
            ))}
          </select>

          {/* Фильтр по статусу */}
          <div className="flex items-center bg-slate-950 border border-slate-800 rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-2.5 py-1 rounded text-xs transition cursor-pointer ${
                statusFilter === 'all'
                  ? 'bg-sky-600/30 text-sky-200 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Все
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('active')}
              className={`px-2.5 py-1 rounded text-xs transition cursor-pointer ${
                statusFilter === 'active'
                  ? 'bg-emerald-600/30 text-emerald-200 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Активные
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('disabled')}
              className={`px-2.5 py-1 rounded text-xs transition cursor-pointer ${
                statusFilter === 'disabled'
                  ? 'bg-rose-600/30 text-rose-200 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Отключённые
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('archived')}
              className={`px-2.5 py-1 rounded text-xs transition cursor-pointer ${
                statusFilter === 'archived'
                  ? 'bg-amber-600/30 text-amber-200 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Архив
            </button>
          </div>

          {/* Фильтр мастер-ключей */}
          <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 hover:text-white cursor-pointer select-none">
            <input
              type="checkbox"
              checked={masterOnly}
              onChange={(e) => setMasterOnly(e.target.checked)}
              className="rounded border-slate-700 bg-slate-900 text-amber-500 focus:ring-0"
            />
            <Crown className="w-3.5 h-3.5 text-amber-400" />
            <span className="text-[11px]">Только мастер-лицензии</span>
          </label>

          <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 hover:text-white cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoApproveOnly}
              onChange={(e) => setAutoApproveOnly(e.target.checked)}
              className="rounded border-slate-700 bg-slate-900 text-emerald-500 focus:ring-0"
            />
            <Zap className="w-3.5 h-3.5 text-emerald-400" />
            <span className="text-[11px]">Авто-одобрение заявок</span>
          </label>

          <div className="ml-auto text-slate-400 text-[11px]">
            Найдено записей:{' '}
            <span className="font-semibold text-white">{filteredLicenses.length}</span>
          </div>
        </div>
      </div>

      {/* Список карточек лицензий */}
      {filteredLicenses.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-800 flex items-center justify-center text-slate-500 mx-auto">
            <KeyRound className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-white">Лицензии не найдены</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {searchQuery || selectedAppFilter !== 'all' || statusFilter !== 'all' || masterOnly
              ? 'Попробуйте изменить условия поиска или сбросить активные фильтры.'
              : 'В реестре ещё нет лицензий. Нажмите «Выдать единый ключ» или загрузите демо-ключи.'}
          </p>
          <div className="pt-2 flex justify-center gap-2">
            <button
              type="button"
              onClick={onOpenCreateModal}
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition cursor-pointer"
            >
              + Выдать первый ключ
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredLicenses.map((rec) => {
            const isCopied = copiedHash === rec.keyHash;
            const currentPreset = detectPresetFromCalculations(rec.enabledCalculations);
            const tgUrl = getSafeLicenseTelegramUrl(rec.telegram);
            const telHref = getSafeTelHref(rec.phone);
            const isMasterAny = rec.masterApps && rec.masterApps.length > 0;

            return (
              <div
                key={rec.keyHash}
                data-testid={`license-card-${rec.keyHash}`}
                className={`bg-slate-900 border rounded-2xl p-4 transition-all shadow-sm ${
                  rec.archived
                    ? 'border-slate-800 opacity-60 bg-slate-950/60'
                    : !rec.active
                    ? 'border-rose-900/50 bg-rose-950/10'
                    : isMasterAny
                    ? 'border-amber-500/40 bg-gradient-to-r from-slate-900 via-amber-950/10 to-slate-900'
                    : 'border-slate-800 hover:border-slate-700'
                }`}
              >
                {/* Верхняя строка карточки: Ключ, Статус, Мастер и Действия */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Ключ и кнопка копирования */}
                    <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-700/80 rounded-xl px-2.5 py-1">
                      <KeyRound className="w-3.5 h-3.5 text-sky-400" />
                      <span className="font-mono text-xs sm:text-sm font-bold text-white tracking-wider">
                        {rec.keyCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyKey(rec.keyCode, rec.keyHash)}
                        title="Скопировать ключ активации"
                        className="p-1 rounded text-slate-400 hover:text-white transition cursor-pointer"
                      >
                        {isCopied ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    {/* Статус активности */}
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                        rec.archived
                          ? 'bg-slate-800 text-slate-400 border-slate-700'
                          : rec.active
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                      }`}
                    >
                      {rec.archived ? 'В архиве' : rec.active ? 'Активен' : 'Отключён'}
                    </span>

                    {/* Мастер-бейджи по каждому приложению */}
                    {isMasterAny && (
                      <div className="flex items-center gap-1">
                        {rec.masterApps.map((appId) => (
                          <span
                            key={appId}
                            className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35"
                          >
                            <Crown className="w-3 h-3 text-amber-400" />
                            <span>Мастер: {appId}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Бейдж автоматического ответа на заявки */}
                    {rec.autoApproveChangeRequests && (
                      <span
                        title="Включено автоматическое одобрение заявок на изменение"
                        className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-teal-500/15 text-teal-300 border border-teal-500/35"
                      >
                        <Zap className="w-3 h-3 text-teal-400" />
                        <span>Авто-ответ: ВКЛ</span>
                      </span>
                    )}

                    {/* Хеш ключа (сокращённый) */}
                    <span
                      title={rec.keyHash}
                      className="font-mono text-[10px] text-slate-400 bg-slate-950 px-2 py-0.5 rounded border border-slate-800 hidden md:inline"
                    >
                      хеш: {rec.keyHash.slice(0, 10)}...
                    </span>

                    {rec.adminRevision > 0 && (
                      <span className="text-[10px] text-slate-400 font-mono">
                        rev.{rec.adminRevision}
                      </span>
                    )}
                  </div>

                  {/* Кнопки управления */}
                  <div className="flex items-center gap-1 self-end sm:self-center">
                    <button
                      type="button"
                      data-testid={`toggle-auto-approve-${rec.keyHash}`}
                      onClick={() => onToggleAutoApprove(rec)}
                      title={
                        rec.autoApproveChangeRequests
                          ? 'Отключить автоматическое одобрение заявок на изменение для этого пользователя'
                          : 'Включить автоматическое одобрение заявок на изменение для этого пользователя'
                      }
                      className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
                        rec.autoApproveChangeRequests
                          ? 'bg-teal-950/70 hover:bg-teal-900/70 text-teal-300 border-teal-500/50'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 border-slate-700'
                      }`}
                    >
                      <Zap className={`w-3.5 h-3.5 ${rec.autoApproveChangeRequests ? 'text-teal-400' : ''}`} />
                      <span className="hidden sm:inline">
                        {rec.autoApproveChangeRequests ? 'Авто-ответ: ВКЛ' : 'Авто-ответ'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenEditModal(rec)}
                      title="Редактировать контакты и детали"
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleActive(rec)}
                      title={rec.active ? 'Деактивировать ключ' : 'Активировать ключ'}
                      className={`p-1.5 rounded-lg border transition cursor-pointer ${
                        rec.active
                          ? 'bg-slate-800 hover:bg-rose-950/60 text-slate-300 hover:text-rose-300 border-slate-700'
                          : 'bg-emerald-950 hover:bg-emerald-900 text-emerald-300 border-emerald-700'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleArchive(rec)}
                      title={rec.archived ? 'Восстановить из архива' : 'Перенести в архив'}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition cursor-pointer"
                    >
                      {rec.archived ? (
                        <ArchiveRestore className="w-3.5 h-3.5 text-amber-400" />
                      ) : (
                        <Archive className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteLicense(rec)}
                      title="Удалить лицензию навсегда"
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950/70 text-slate-400 hover:text-rose-400 border border-slate-700 transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Средний блок: Владелец, контакты и заметки */}
                <div className="py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-white text-sm">{rec.ownerName}</span>
                      {rec.isBuiltIn && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20 font-semibold">
                          Встроенный демо
                        </span>
                      )}
                      {rec.activated && (
                        <span className="text-[10px] text-emerald-400 font-medium">
                          ✓ Активирован пользователем
                        </span>
                      )}
                    </div>

                    {/* Контакты: Telegram и телефон */}
                    <div className="flex flex-wrap items-center gap-3 text-slate-400 text-xs">
                      {rec.telegram ? (
                        <a
                          href={tgUrl || '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 hover:underline font-mono"
                        >
                          <MessageCircle className="w-3 h-3" />
                          <span>{rec.telegram}</span>
                          <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                        </a>
                      ) : (
                        <span className="text-slate-600">Telegram: не указан</span>
                      )}

                      {rec.phone ? (
                        <a
                          href={telHref || '#'}
                          className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 hover:underline font-mono"
                        >
                          <Phone className="w-3 h-3" />
                          <span>{rec.phone}</span>
                        </a>
                      ) : null}

                      {rec.notes ? (
                        <span className="text-slate-400 truncate max-w-xs">
                          «{rec.notes}»
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-400 shrink-0">
                    {rec.createdAt ? `Создан: ${new Date(rec.createdAt).toLocaleDateString('ru-RU')}` : ''}
                  </div>
                </div>

                {/* Постоянно видимый блок: Фиксация лицензии, введённый шифр/значения и кнопка «Загрузить себе» */}
                {(() => {
                  const cipherSummary = formatCipherSummaryFromSnapshot(rec);
                  const basementSummary = formatBasementSummaryFromOverrides(rec.basementOverrides);
                  const valueChips = buildStructuredValueChips(rec);
                  const hasEnteredValues = Boolean(cipherSummary || basementSummary || valueChips.length > 0);
                  const isExpanded = expandedCipherHash === rec.keyHash;
                  const enabledAppsForCard = registeredApps.filter((app) =>
                    hasAnyAccessForApp(rec.enabledCalculations, rec.masterApps, app.id)
                  );
                  const launchApps = enabledAppsForCard.length > 0 ? enabledAppsForCard : registeredApps;
                  const matchedApp = detectAppWithSavedData(rec, launchApps);
                  const directApp =
                    matchedApp ||
                    (launchApps.length === 1 ? launchApps[0] : undefined) ||
                    (selectedAppFilter !== 'all'
                      ? launchApps.find((a) => a.id === selectedAppFilter)
                      : undefined);
                  const getScopeForApp = (app: RegisteredApp): 'cipher' | 'basement' =>
                    app.id === 'thermophysics' &&
                    !rec.enabledCalculations?.thermophysics_1 &&
                    Boolean(rec.enabledCalculations?.thermophysics_2)
                      ? 'basement'
                      : app.id === 'ecology' &&
                        !rec.enabledCalculations?.ecology_1 &&
                        Boolean(rec.enabledCalculations?.ecology_2)
                      ? 'basement'
                      : 'cipher';
                  const slotStates = normalizeCalculationStates(rec.calculationStates, {
                    locked: rec.locked,
                    lockedAt: rec.lockedAt,
                    rawCipherPreview: rec.rawCipherPreview,
                    cipherSnapshot: rec.cipherSnapshot,
                    basementOverrides: rec.basementOverrides,
                    subject: rec.subject,
                    lastAppId: rec.lastAppId,
                    scope: rec.scope,
                  });
                  const lockedSlotKeys = STANDARD_CALCULATION_KEYS.filter((k) =>
                    Boolean(slotStates[k]?.locked)
                  );
                  const isAnyLocked = lockedSlotKeys.length > 0 || rec.locked;
                  const isPickerOpen = openPickerHash === rec.keyHash;

                  return (
                    <div className="pt-2.5 pb-2 space-y-2.5 border-t border-slate-800/80">
                      <div
                        data-testid={`license-fixation-box-${rec.keyHash}`}
                        className={`rounded-xl p-3 border space-y-2 ${
                          isAnyLocked
                            ? 'bg-amber-950/20 border-amber-500/35'
                            : 'bg-slate-950/80 border-slate-800'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                            {isAnyLocked ? (
                              <span className="inline-flex items-center gap-1.5 text-amber-300">
                                <Lock className="w-3.5 h-3.5 text-amber-400" />
                                <span>
                                  {lockedSlotKeys.length > 0
                                    ? `Зафиксировано расчётов: ${lockedSlotKeys.length} из 5`
                                    : 'Расчёт зафиксирован (кнопка «Рассчитать» нажата)'}
                                </span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-emerald-300">
                                <Unlock className="w-3.5 h-3.5 text-emerald-400" />
                                <span>Не зафиксирован (можно вводить параметры)</span>
                              </span>
                            )}
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded border font-semibold ${
                                rec.activated
                                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                                  : isAnyLocked
                                  ? 'bg-sky-500/10 text-sky-300 border-sky-500/30'
                                  : 'bg-slate-800 text-slate-400 border-slate-700'
                              }`}
                            >
                              {rec.activated
                                ? 'Активирован'
                                : isAnyLocked
                                ? 'Предзаполнен (ожидает ввода)'
                                : 'Не вводился'}
                            </span>
                            {matchedApp && (
                              <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-300 border border-indigo-500/30 font-semibold">
                                Данные: {matchedApp.shortTitle}
                              </span>
                            )}
                          </div>

                          <span className="text-[10px] text-slate-400 font-mono tabular-nums">
                            {rec.lockedAt
                              ? `Зафиксирован: ${new Date(rec.lockedAt).toLocaleString('ru-RU')}`
                              : rec.updatedAt
                              ? `Обновлено: ${new Date(rec.updatedAt).toLocaleString('ru-RU')}`
                              : ''}
                          </span>
                        </div>

                        {/* Независимый статус и фиксация по каждому из 5 расчётов */}
                        <div
                          data-testid={`license-slots-status-${rec.keyHash}`}
                          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-1.5"
                        >
                          {STANDARD_CALCULATION_KEYS.map((slotKey: StandardCalculationKey) => {
                            const def = CALCULATION_DEFINITIONS[slotKey];
                            const slot = slotStates[slotKey];
                            const slotLocked = Boolean(slot?.locked);
                            const slotPreview = (slot?.rawCipherPreview || '').trim();
                            const hasSlotData = Boolean(slotPreview || slot?.snapshot);
                            const slotSection: 'cipher' | 'basement' | 'economics' =
                              slotKey === 'thermophysics_2'
                                ? 'basement'
                                : slotKey === 'ecology_2'
                                ? 'economics'
                                : 'cipher';

                            return (
                              <div
                                key={slotKey}
                                className={`rounded-lg border px-2 py-1.5 text-[10px] space-y-1 ${
                                  slotLocked
                                    ? 'bg-amber-950/35 border-amber-500/40'
                                    : hasSlotData
                                    ? 'bg-slate-900/90 border-emerald-500/30'
                                    : 'bg-slate-900/50 border-slate-800/80'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-semibold text-slate-200 truncate">
                                    {def.shortLabel}
                                  </span>
                                  {slotLocked ? (
                                    <Lock className="w-3 h-3 text-amber-400 shrink-0" />
                                  ) : (
                                    <Unlock className="w-3 h-3 text-slate-500 shrink-0" />
                                  )}
                                </div>
                                <div className="font-mono text-[10px] text-slate-300 truncate" title={slotPreview}>
                                  {slotPreview || (slot?.snapshot ? 'Данные сохранены' : 'Не задан')}
                                </div>
                                <div className="flex items-center justify-between gap-1 pt-0.5">
                                  {onLoadUserCalculation && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onLoadUserCalculation({
                                          appId: def.appId as BuiltInAppId,
                                          section: slotSection,
                                          license: rec,
                                        })
                                      }
                                      className="text-[10px] text-sky-400 hover:text-sky-300 hover:underline cursor-pointer"
                                    >
                                      Открыть
                                    </button>
                                  )}
                                  {slotLocked && (
                                    <button
                                      type="button"
                                      disabled={unlockingHash === rec.keyHash}
                                      data-testid={`unlock-slot-${slotKey}-${rec.keyHash}`}
                                      onClick={async () => {
                                        setUnlockingHash(rec.keyHash);
                                        try {
                                          await onSaveCalculationParams(rec, {
                                            calcKey: slotKey,
                                            rawCipherPreview: slotPreview,
                                            locked: false,
                                            actionLabel: `Снятие фиксации: ${def.shortLabel}`,
                                            details: `Снята фиксация слота «${def.shortLabel}» (${slotPreview || 'без превью'})`,
                                          });
                                        } finally {
                                          setUnlockingHash(null);
                                        }
                                      }}
                                      className="ml-auto px-1.5 py-0.5 rounded bg-amber-600/25 hover:bg-amber-600/45 text-amber-200 border border-amber-500/40 text-[9px] font-semibold cursor-pointer disabled:opacity-50"
                                    >
                                      Снять фикс.
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        <div className="space-y-1.5 text-xs">
                          <div className="font-mono text-white break-all">
                            {cipherSummary ? (
                              cipherSummary
                            ) : (
                              <span className="text-slate-500 font-sans italic">
                                Шифр / значения ещё не введены пользователем
                              </span>
                            )}
                          </div>
                          {valueChips.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-0.5">
                              {valueChips.map((chip, idx) => (
                                <span
                                  key={`${chip.label}_${idx}`}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-300"
                                >
                                  <span className="text-slate-500">{chip.label}:</span>
                                  <span className="font-mono text-sky-200 tabular-nums">{chip.value}</span>
                                </span>
                              ))}
                            </div>
                          )}
                          {basementSummary && (
                            <div className="font-mono text-[11px] text-emerald-300 break-all">
                              Доп. расчёт: {basementSummary}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {directApp ? (
                            onLoadUserCalculation ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const sc = getScopeForApp(directApp);
                                  onLoadUserCalculation({
                                    appId: directApp.id as BuiltInAppId,
                                    section:
                                      directApp.id === 'ecology' && sc === 'basement'
                                        ? 'economics'
                                        : sc,
                                    license: rec,
                                  });
                                }}
                                data-testid={`quick-load-self-${rec.keyHash}`}
                                title={`Открыть «${directApp.shortTitle}» с расчётом пользователя (${rec.ownerName})`}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600/25 hover:bg-sky-600/40 text-sky-200 border border-sky-500/45 text-xs font-bold transition cursor-pointer"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Загрузить себе ({directApp.shortTitle})</span>
                              </button>
                            ) : (
                              <a
                                href={buildAppLaunchUrl(
                                  directApp.githubUrl,
                                  rec.keyCode,
                                  getScopeForApp(directApp)
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                data-testid={`quick-load-self-${rec.keyHash}`}
                                title={`Открыть «${directApp.shortTitle}» с расчётом пользователя (${rec.ownerName})`}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600/25 hover:bg-sky-600/40 text-sky-200 border border-sky-500/45 text-xs font-bold transition"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Загрузить себе ({directApp.shortTitle})</span>
                              </a>
                            )
                          ) : launchApps.length > 1 ? (
                            <div className="relative">
                              <button
                                type="button"
                                data-testid={`quick-load-self-${rec.keyHash}`}
                                onClick={() =>
                                  setOpenPickerHash((prev) =>
                                    prev === rec.keyHash ? null : rec.keyHash
                                  )
                                }
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600/25 hover:bg-sky-600/40 text-sky-200 border border-sky-500/45 text-xs font-bold transition cursor-pointer"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Загрузить себе (выбрать приложение)</span>
                                <ChevronDown
                                  className={`w-3.5 h-3.5 transition-transform ${
                                    isPickerOpen ? 'rotate-180' : ''
                                  }`}
                                />
                              </button>
                              {isPickerOpen && (
                                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 bg-slate-900 border border-sky-500/40 rounded-lg p-2">
                                  <span className="text-[10px] text-slate-400 mr-1">
                                    Куда перейти:
                                  </span>
                                  {launchApps.map((app) =>
                                    onLoadUserCalculation ? (
                                      <button
                                        key={app.id}
                                        type="button"
                                        onClick={() => {
                                          setOpenPickerHash(null);
                                          const sc = getScopeForApp(app);
                                          onLoadUserCalculation({
                                            appId: app.id as BuiltInAppId,
                                            section:
                                              app.id === 'ecology' && sc === 'basement'
                                                ? 'economics'
                                                : sc,
                                            license: rec,
                                          });
                                        }}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-sky-600/20 hover:bg-sky-600/35 text-sky-200 border border-sky-500/35 text-[11px] font-semibold transition cursor-pointer"
                                      >
                                        <ExternalLink className="w-3 h-3" />
                                        <span>{app.shortTitle}</span>
                                      </button>
                                    ) : (
                                      <a
                                        key={app.id}
                                        href={buildAppLaunchUrl(
                                          app.githubUrl,
                                          rec.keyCode,
                                          getScopeForApp(app)
                                        )}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={() => setOpenPickerHash(null)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-sky-600/20 hover:bg-sky-600/35 text-sky-200 border border-sky-500/35 text-[11px] font-semibold transition"
                                      >
                                        <ExternalLink className="w-3 h-3" />
                                        <span>{app.shortTitle}</span>
                                      </a>
                                    )
                                  )}
                                </div>
                              )}
                            </div>
                          ) : null}

                          {directApp &&
                            launchApps.length > 1 &&
                            launchApps
                              .filter((app) => app.id !== directApp.id)
                              .map((app) =>
                                onLoadUserCalculation ? (
                                  <button
                                    key={app.id}
                                    type="button"
                                    onClick={() => {
                                      const sc = getScopeForApp(app);
                                      onLoadUserCalculation({
                                        appId: app.id as BuiltInAppId,
                                        section:
                                          app.id === 'ecology' && sc === 'basement'
                                            ? 'economics'
                                            : sc,
                                        license: rec,
                                      });
                                    }}
                                    title={`Открыть расчёт пользователя в «${app.shortTitle}»`}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 text-[11px] font-semibold transition cursor-pointer"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                    <span>{app.shortTitle}</span>
                                  </button>
                                ) : (
                                  <a
                                    key={app.id}
                                    href={buildAppLaunchUrl(
                                      app.githubUrl,
                                      rec.keyCode,
                                      getScopeForApp(app)
                                    )}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title={`Открыть расчёт пользователя в «${app.shortTitle}»`}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 text-[11px] font-semibold transition"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                    <span>{app.shortTitle}</span>
                                  </a>
                                )
                              )}

                          <button
                            type="button"
                            data-testid={`toggle-user-panel-${rec.keyHash}`}
                            onClick={() => {
                              const nextExpanded = isExpanded ? null : rec.keyHash;
                              setExpandedCipherHash(nextExpanded);
                              if (!nextExpanded && editingParamsHash === rec.keyHash) {
                                setEditingParamsHash(null);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-200 border border-indigo-500/35 text-[11px] font-semibold cursor-pointer transition"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span>{isExpanded ? 'Скрыть параметры' : 'Параметры и аудит'}</span>
                            <ChevronDown
                              className={`w-3.5 h-3.5 transition-transform ${
                                isExpanded ? 'rotate-180' : ''
                              }`}
                            />
                          </button>

                          {isAnyLocked && (
                            <button
                              type="button"
                              disabled={unlockingHash === rec.keyHash}
                              data-testid={`quick-unlock-btn-${rec.keyHash}`}
                              onClick={async () => {
                                setUnlockingHash(rec.keyHash);
                                try {
                                  await onSaveCalculationParams(rec, {
                                    rawCipherPreview: rec.rawCipherPreview || '',
                                    locked: false,
                                    actionLabel: 'Снятие фиксации',
                                    details: `Снята фиксация варианта (${rec.rawCipherPreview || 'без превью'})`,
                                  });
                                } finally {
                                  setUnlockingHash(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/35 text-amber-300 border border-amber-500/40 text-[11px] font-bold transition cursor-pointer disabled:opacity-50"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>{unlockingHash === rec.keyHash ? 'Снятие...' : 'Снять фиксацию'}</span>
                            </button>
                          )}

                          {hasEnteredValues && !isExpanded && (
                            <span className="ml-auto text-[10px] text-slate-500 hidden sm:inline">
                              Нажмите «Загрузить себе» для правки прямо в приложении
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Раскрывающаяся панель с переходом к расчёту, правкой любых параметров и аудитом */}
                {expandedCipherHash === rec.keyHash && (
                  <div
                    data-testid={`user-expanded-panel-${rec.keyHash}`}
                    className="bg-slate-950 border border-sky-500/40 rounded-xl p-4 space-y-3.5 text-xs mb-3"
                  >
                    {/* Статус зафиксированного шифра / варианта */}
                    <div
                      className={`rounded-xl p-3 border space-y-1 ${
                        rec.locked
                          ? 'bg-amber-950/20 border-amber-500/35'
                          : 'bg-slate-900/80 border-slate-800'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-bold">
                          {rec.locked ? (
                            <>
                              <Lock className="w-3.5 h-3.5 text-amber-400" />
                              <span className="text-amber-300">Шифр / вариант зафиксирован</span>
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3.5 h-3.5 text-emerald-400" />
                              <span className="text-emerald-300">Вариант свободен (фиксация не установлена)</span>
                            </>
                          )}
                        </div>
                        {rec.updatedAt && (
                          <span className="text-[10px] text-slate-400 font-mono">
                            Обновлено: {new Date(rec.updatedAt).toLocaleString('ru-RU')}
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-white text-xs break-all">
                        {rec.rawCipherPreview || 'Превью шифра ещё не задано (нажмите «Параметры», чтобы задать)'}
                      </div>
                    </div>

                    {/* Панель действий: Права, Параметры, Откл., Снять фиксацию */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenEditModal(rec)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/35 text-xs font-bold transition cursor-pointer"
                      >
                        <Shield className="w-3.5 h-3.5" />
                        <span>Права и контакты</span>
                      </button>

                      <button
                        type="button"
                        data-testid={`open-params-editor-${rec.keyHash}`}
                        onClick={() =>
                          setEditingParamsHash((prev) =>
                            prev === rec.keyHash ? null : rec.keyHash
                          )
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition cursor-pointer ${
                          editingParamsHash === rec.keyHash
                            ? 'bg-indigo-600 text-white border-indigo-400 shadow'
                            : 'bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-200 border-indigo-500/40'
                        }`}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span>
                          {editingParamsHash === rec.keyHash
                            ? 'Скрыть редактор параметров'
                            : 'Параметры (изменить и сохранить)'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleActive(rec)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition cursor-pointer ${
                          rec.active
                            ? 'bg-rose-950/50 hover:bg-rose-900/60 text-rose-300 border-rose-500/40'
                            : 'bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-300 border-emerald-500/40'
                        }`}
                      >
                        <Power className="w-3.5 h-3.5" />
                        <span>{rec.active ? 'Откл.' : 'Вкл.'}</span>
                      </button>

                      {rec.locked && (
                        <button
                          type="button"
                          disabled={unlockingHash === rec.keyHash}
                          data-testid={`unlock-calc-btn-${rec.keyHash}`}
                          onClick={async () => {
                            setUnlockingHash(rec.keyHash);
                            try {
                              await onSaveCalculationParams(rec, {
                                rawCipherPreview: rec.rawCipherPreview || '',
                                locked: false,
                                actionLabel: 'Снятие фиксации',
                                details: `Снята фиксация варианта (${rec.rawCipherPreview || 'без превью'})`,
                              });
                            } finally {
                              setUnlockingHash(null);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/35 text-amber-300 border border-amber-500/40 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>
                            {unlockingHash === rec.keyHash ? 'Снятие...' : 'Снять фиксацию'}
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Переход к расчёту пользователя в конкретном приложении */}
                    <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 space-y-2">
                      <div className="text-[11px] font-bold text-sky-300 flex items-center gap-1.5">
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Перейти к расчёту пользователя в приложении (режим редактирования):</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {registeredApps.map((app) => {
                          const hasAccess = hasAnyAccessForApp(
                            rec.enabledCalculations,
                            rec.masterApps,
                            app.id
                          );
                          const isMasterApp = rec.masterApps?.includes(app.id);
                          const isMultiScope = app.id === 'thermophysics' || app.id === 'ecology';
                          const secondScopeLabel =
                            app.id === 'thermophysics' ? 'Подвал' : 'Экономика';

                          return (
                            <div
                              key={app.id}
                              className={`inline-flex items-center rounded-lg border overflow-hidden ${
                                isMasterApp
                                  ? 'border-amber-500/45 bg-amber-950/20'
                                  : hasAccess
                                  ? 'border-sky-500/40 bg-sky-950/25'
                                  : 'border-slate-800 bg-slate-950/70 opacity-75'
                              }`}
                            >
                              {onLoadUserCalculation ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onLoadUserCalculation({
                                      appId: app.id as BuiltInAppId,
                                      section: 'cipher',
                                      license: rec,
                                    })
                                  }
                                  data-testid={`launch-app-${app.id}-${rec.keyHash}`}
                                  title={`Открыть «${app.title}» с загрузкой расчёта пользователя`}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-white/10 transition cursor-pointer"
                                >
                                  {isMasterApp && <Crown className="w-3 h-3 text-amber-400" />}
                                  <span>{app.shortTitle}</span>
                                  <ExternalLink className="w-3 h-3 opacity-70" />
                                </button>
                              ) : (
                                <a
                                  href={buildAppLaunchUrl(app.githubUrl, rec.keyCode, 'cipher')}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  data-testid={`launch-app-${app.id}-${rec.keyHash}`}
                                  title={`Открыть «${app.title}» с автоактивацией ключа ${rec.keyCode} и загрузкой расчёта пользователя`}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-white/10 transition"
                                >
                                  {isMasterApp && <Crown className="w-3 h-3 text-amber-400" />}
                                  <span>{app.shortTitle}</span>
                                  <ExternalLink className="w-3 h-3 opacity-70" />
                                </a>
                              )}
                              {isMultiScope && (
                                onLoadUserCalculation ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onLoadUserCalculation({
                                        appId: app.id as BuiltInAppId,
                                        section: app.id === 'ecology' ? 'economics' : 'basement',
                                        license: rec,
                                      })
                                    }
                                    title={`Открыть раздел «${secondScopeLabel}» в приложении «${app.shortTitle}»`}
                                    className="px-2 py-1.5 text-[10px] font-semibold text-sky-300 border-l border-slate-700/80 hover:bg-white/10 transition cursor-pointer"
                                  >
                                    {secondScopeLabel}
                                  </button>
                                ) : (
                                  <a
                                    href={buildAppLaunchUrl(app.githubUrl, rec.keyCode, 'basement')}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title={`Открыть раздел «${secondScopeLabel}» в приложении «${app.shortTitle}»`}
                                    className="px-2 py-1.5 text-[10px] font-semibold text-sky-300 border-l border-slate-700/80 hover:bg-white/10 transition"
                                  >
                                    {secondScopeLabel}
                                  </a>
                                )
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Инлайн-редактор любых параметров или превью */}
                    {editingParamsHash === rec.keyHash ? (
                      <UserCalculationParamsEditor
                        license={rec}
                        onSave={async (targetRec, params) => {
                          await onSaveCalculationParams(targetRec, params);
                          setEditingParamsHash(null);
                        }}
                        onCancel={() => setEditingParamsHash(null)}
                      />
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-indigo-300">
                              Снапшот основного расчёта:
                            </span>
                            <button
                              type="button"
                              onClick={() => setEditingParamsHash(rec.keyHash)}
                              className="text-[10px] text-sky-400 hover:underline cursor-pointer"
                            >
                              Редактировать
                            </button>
                          </div>
                          {rec.cipherSnapshot ? (
                            <pre className="text-[10px] text-sky-200 font-mono bg-slate-950 p-2.5 rounded border border-slate-800 overflow-x-auto max-h-40">
                              {JSON.stringify(rec.cipherSnapshot, null, 2)}
                            </pre>
                          ) : (
                            <div className="text-[11px] text-slate-500 italic bg-slate-950 p-2.5 rounded border border-slate-800">
                              Параметры основного расчёта ещё не сохранены
                            </div>
                          )}
                        </div>

                        <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-emerald-300">
                              Переопределения подвала / объекта:
                            </span>
                            <button
                              type="button"
                              onClick={() => setEditingParamsHash(rec.keyHash)}
                              className="text-[10px] text-sky-400 hover:underline cursor-pointer"
                            >
                              Редактировать
                            </button>
                          </div>
                          <pre className="text-[10px] text-slate-300 font-mono bg-slate-950 p-2.5 rounded border border-slate-800 overflow-x-auto max-h-40">
                            {rec.basementOverrides
                              ? JSON.stringify(rec.basementOverrides, null, 2)
                              : 'Параметры по умолчанию'}
                          </pre>
                        </div>
                      </div>
                    )}

                    {/* Учет изменений и история аудита */}
                    <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Учет изменений и аудит параметров ({rec.auditLog?.length || 0}):</span>
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          Ревизия админа: rev.{rec.adminRevision}
                        </span>
                      </div>
                      {rec.auditLog && rec.auditLog.length > 0 ? (
                        <div className="space-y-1.5 max-h-36 overflow-y-auto">
                          {rec.auditLog.map((logItem, idx) => (
                            <div
                              key={idx}
                              className="bg-slate-950 p-2 rounded border border-slate-800 text-[11px] flex items-start justify-between gap-2"
                            >
                              <div>
                                <span className="font-bold text-white">{logItem.action}:</span>{' '}
                                <span className="text-slate-300">{logItem.details}</span>
                              </div>
                              <span className="text-[10px] text-slate-500 font-mono shrink-0">
                                {new Date(logItem.timestamp).toLocaleString('ru-RU')}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-500 italic">
                          История изменений пуста. Все правки параметров и переключения прав фиксируются автоматически.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Нижний блок: Интерактивное управление 5 расчётами + пресеты */}
                <div className="bg-slate-950/70 border border-slate-800/80 rounded-xl p-3 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
                      <Layers className="w-3.5 h-3.5 text-sky-400" />
                      <span>Разрешённые расчёты для ключа:</span>
                    </div>

                    {/* Пресеты в один клик */}
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[10px] text-slate-400 mr-1">Пресеты:</span>
                      <button
                        type="button"
                        onClick={() => handleApplyPreset(rec, 'all')}
                        className={`text-[10px] px-2 py-0.5 rounded transition cursor-pointer ${
                          currentPreset === 'all'
                            ? 'bg-sky-600 text-white font-bold'
                            : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                        }`}
                      >
                        Все 5
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyPreset(rec, 'thermophysics')}
                        className={`text-[10px] px-2 py-0.5 rounded transition cursor-pointer ${
                          currentPreset === 'thermophysics'
                            ? 'bg-sky-600 text-white font-bold'
                            : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                        }`}
                      >
                        Теплофизика
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyPreset(rec, 'ecology')}
                        className={`text-[10px] px-2 py-0.5 rounded transition cursor-pointer ${
                          currentPreset === 'ecology'
                            ? 'bg-sky-600 text-white font-bold'
                            : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                        }`}
                      >
                        Экология
                      </button>
                      <button
                        type="button"
                        onClick={() => handleApplyPreset(rec, 'tgu')}
                        className={`text-[10px] px-2 py-0.5 rounded transition cursor-pointer ${
                          currentPreset === 'tgu'
                            ? 'bg-sky-600 text-white font-bold'
                            : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                        }`}
                      >
                        ТГУ
                      </button>
                    </div>
                  </div>

                  {/* Сетка тумблеров по каждому из 5 расчётов */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 pt-1">
                    {STANDARD_CALCULATION_KEYS.map((calcKey) => {
                      const def = CALCULATION_DEFINITIONS[calcKey];
                      const isEnabled = Boolean(rec.enabledCalculations?.[calcKey]);

                      return (
                        <button
                          key={calcKey}
                          type="button"
                          onClick={() => handleToggleSingleCalculation(rec, calcKey)}
                          title={`${def.label} — нажмите, чтобы переключить доступ`}
                          className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border text-left transition cursor-pointer ${
                            isEnabled
                              ? 'bg-emerald-950/40 border-emerald-500/50 text-emerald-200'
                              : 'bg-slate-900/80 border-slate-800 text-slate-500 hover:border-slate-700'
                          }`}
                        >
                          <div className="truncate">
                            <div className="text-[11px] font-semibold truncate leading-tight">
                              {def.shortLabel}
                            </div>
                            <div className="text-[9px] text-slate-400 uppercase tracking-wider">
                              {def.appId}
                            </div>
                          </div>
                          <span
                            className={`w-3.5 h-3.5 rounded flex items-center justify-center shrink-0 ${
                              isEnabled ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-600'
                            }`}
                          >
                            {isEnabled ? <Check className="w-2.5 h-2.5 stroke-[3]" /> : null}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
