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
} from 'lucide-react';
import { ManagedLicenseRecord } from '../types/licensing';
import {
  CALCULATION_DEFINITIONS,
  STANDARD_CALCULATION_KEYS,
  detectPresetFromCalculations,
  formatCalculationsSummary,
  getAllRegisteredApps,
  getPresetCalculations,
  hasAnyAccessForApp,
} from '../logic/appRegistry';
import { getSafeLicenseTelegramUrl, getSafeTelHref } from '../logic/contacts';
import { exportLicensesToExcel } from '../export/excelExport';

interface LicensesViewProps {
  licenses: ManagedLicenseRecord[];
  isCloudAdmin: boolean;
  onOpenCreateModal: () => void;
  onOpenEditModal: (license: ManagedLicenseRecord) => void;
  onToggleActive: (license: ManagedLicenseRecord) => void;
  onToggleArchive: (license: ManagedLicenseRecord) => void;
  onDeleteLicense: (license: ManagedLicenseRecord) => void;
  onUpdateCalculations: (
    keyHash: string,
    nextCalculations: Record<string, boolean>
  ) => void;
  onSeedDemoKeys: () => void;
}

export const LicensesView: React.FC<LicensesViewProps> = ({
  licenses,
  isCloudAdmin,
  onOpenCreateModal,
  onOpenEditModal,
  onToggleActive,
  onToggleArchive,
  onDeleteLicense,
  onUpdateCalculations,
  onSeedDemoKeys,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAppFilter, setSelectedAppFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'disabled' | 'archived'>('all');
  const [masterOnly, setMasterOnly] = useState(false);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [expandedCipherHash, setExpandedCipherHash] = useState<string | null>(null);

  const registeredApps = useMemo(() => getAllRegisteredApps(), []);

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

      return true;
    });
  }, [licenses, searchQuery, selectedAppFilter, statusFilter, masterOnly]);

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

                {/* Быстрые переходы и кнопка раскрытия панели активированного шифра */}
                <div className="pt-2.5 pb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-slate-800/80">
                  <button
                    type="button"
                    onClick={() => setExpandedCipherHash((prev) => (prev === rec.keyHash ? null : rec.keyHash))}
                    className="inline-flex items-center gap-1.5 text-xs text-sky-400 hover:text-sky-300 font-semibold cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-sky-400" />
                    <span>
                      {expandedCipherHash === rec.keyHash
                        ? 'Скрыть активированный шифр и параметры ▲'
                        : 'Показать активированный шифр и параметры ▼'}
                    </span>
                  </button>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] text-slate-400">Быстрый переход к расчётам:</span>
                    <a
                      href={`https://vladsinkevich3.github.io/teplofiz-lock/?autoKey=${encodeURIComponent(rec.keyCode)}&adminMode=true`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Перейти в Теплофизику с автоматической активацией ключа этого пользователя"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600/20 hover:bg-sky-600/40 border border-sky-500/30 text-sky-300 text-[10px] font-bold"
                    >
                      <span>Теплофизика</span>
                      <ExternalLink className="w-2.5 h-2.5 opacity-70" />
                    </a>
                    <a
                      href={`https://vladsinkevich3.github.io/E-c-o-l-o-g-y-lock/?autoKey=${encodeURIComponent(rec.keyCode)}&adminMode=true`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Перейти в Экологию с автоматической активацией ключа этого пользователя"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/40 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold"
                    >
                      <span>Экология</span>
                      <ExternalLink className="w-2.5 h-2.5 opacity-70" />
                    </a>
                    <a
                      href={`https://vladsinkevich3.github.io/TGU-lock/?autoKey=${encodeURIComponent(rec.keyCode)}&adminMode=true`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Перейти в ТГУ с автоматической активацией ключа этого пользователя"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/40 border border-indigo-500/30 text-indigo-300 text-[10px] font-bold"
                    >
                      <span>ТГУ</span>
                      <ExternalLink className="w-2.5 h-2.5 opacity-70" />
                    </a>
                  </div>
                </div>

                {/* Раскрывающаяся панель с активированным шифром, изменением параметров и учётом изменений (аудит) */}
                {expandedCipherHash === rec.keyHash && (
                  <div className="bg-slate-950 border border-sky-500/40 rounded-xl p-4 space-y-3 text-xs mb-3 animate-fadeIn">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                      <div className="font-bold text-white flex items-center gap-1.5">
                        <KeyRound className="w-4 h-4 text-sky-400" />
                        <span>Расчёты и параметры пользователя: {rec.ownerName} (ключ: {rec.keyCode})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenEditModal(rec)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold transition cursor-pointer shadow"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Изменить параметры и шифр</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 space-y-1">
                        <div className="text-[11px] font-semibold text-sky-300">Превью активного шифра:</div>
                        <div className="font-mono text-white text-xs bg-slate-950 p-2.5 rounded border border-slate-800 break-all">
                          {rec.rawCipherPreview || 'Шифр ещё не зафиксирован в облаке'}
                        </div>
                      </div>

                      <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 space-y-1">
                        <div className="text-[11px] font-semibold text-emerald-300">Переопределения подвала / объекта:</div>
                        <div className="font-mono text-slate-300 text-xs bg-slate-950 p-2.5 rounded border border-slate-800">
                          {rec.basementOverrides ? JSON.stringify(rec.basementOverrides, null, 2) : 'Параметры подвала по умолчанию'}
                        </div>
                      </div>
                    </div>

                    {rec.cipherSnapshot && (
                      <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 space-y-1">
                        <div className="text-[11px] font-semibold text-indigo-300">Снапшот расчёта пользователя:</div>
                        <pre className="text-[10px] text-sky-200 font-mono bg-slate-950 p-2.5 rounded border border-slate-800 overflow-x-auto max-h-40">
                          {JSON.stringify(rec.cipherSnapshot, null, 2)}
                        </pre>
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
                            <div key={idx} className="bg-slate-950 p-2 rounded border border-slate-800 text-[11px] flex items-start justify-between gap-2">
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
                          История изменений пуста. Все правки и переключения прав фиксируются автоматически.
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
