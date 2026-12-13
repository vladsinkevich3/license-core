/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Раздел «Центр заявок на изменение расчётов»:
 * - Просмотр заявок от пользователей из всех приложений
 * - Обязательная фильтрация по приложению-источнику (appId) и статусам (pending, approved, rejected)
 * - Одобрение/отклонение с комментарием администратора (adminNote)
 * - Удаление и быстрый переход
 */

import React, { useMemo, useState } from 'react';
import {
  Inbox,
  Filter,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowRight,
  ExternalLink,
  MessageCircle,
  Phone,
  Trash2,
  Check,
  X,
  FileText,
  User,
  Shield,
  Tag,
  Zap,
} from 'lucide-react';
import {
  BuiltInAppId,
  ChangeRequestItem,
  ChangeRequestRecord,
  ChangeRequestStatus,
  ManagedLicenseRecord,
} from '../types/licensing';
import { getAllRegisteredApps } from '../logic/appRegistry';
import { getSafeLicenseTelegramUrl, getSafeTelHref } from '../logic/contacts';
import { FIELD_VALUE_OPTIONS, KNOWN_SNAPSHOT_FIELDS } from '../logic/fieldOptions';
import type { LicenseInspectTarget } from './LicensesView';

function resolveInspectTargetFromRequest(
  req: ChangeRequestRecord,
  licenses: ManagedLicenseRecord[]
): LicenseInspectTarget | null {
  const matchedLic =
    (req.keyHash ? licenses.find((l) => l.keyHash === req.keyHash) : undefined) ||
    (req.keyPreview
      ? licenses.find(
          (l) =>
            l.keyCode.toLowerCase() === req.keyPreview!.trim().toLowerCase() ||
            l.keyHash.slice(0, 8).toLowerCase() === req.keyPreview!.trim().toLowerCase()
        )
      : undefined);
  if (!matchedLic) return null;

  const appId: BuiltInAppId =
    req.appId === 'ecology' || req.appId === 'tgu' ? req.appId : 'thermophysics';

  const changes = Array.isArray(req.requestedChanges) ? req.requestedChanges : [];
  const msg = (req.message || '').toLowerCase();

  let section: 'cipher' | 'basement' | 'economics' = 'cipher';
  if (appId === 'thermophysics') {
    const touchesBasement =
      changes.some((c) => c.fieldKey.startsWith('basement')) || msg.includes('подвал');
    section = touchesBasement ? 'basement' : 'cipher';
  } else if (appId === 'ecology') {
    const touchesEcon =
      changes.some((c) => ['zoneId', 'currencyUnit'].includes(c.fieldKey) || c.fieldKey.startsWith('econ')) ||
      msg.includes('экономик');
    section = touchesEcon ? 'economics' : 'cipher';
  }

  return { appId, section, license: matchedLic };
}

interface ChangeRequestsViewProps {
  requests: ChangeRequestRecord[];
  licenses?: ManagedLicenseRecord[];
  onUpdateStatus: (
    requestId: string,
    status: ChangeRequestStatus,
    adminNote: string,
    options?: {
      requestedChanges?: ChangeRequestItem[];
      applyChanges?: boolean;
    }
  ) => void;
  onDeleteRequest: (requestId: string) => void;
  onLoadUserCalculation?: (target: LicenseInspectTarget) => void;
}

export const ChangeRequestsView: React.FC<ChangeRequestsViewProps> = ({
  requests,
  licenses = [],
  onUpdateStatus,
  onDeleteRequest,
  onLoadUserCalculation,
}) => {
  const [selectedAppFilter, setSelectedAppFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [searchQuery, setSearchQuery] = useState('');

  // Состояние модалки / диалога рецензирования
  const [reviewingRequest, setReviewingRequest] = useState<ChangeRequestRecord | null>(null);
  const [reviewAction, setReviewAction] = useState<ChangeRequestStatus>('approved');
  const [adminNoteInput, setAdminNoteInput] = useState('');
  const [editableChanges, setEditableChanges] = useState<ChangeRequestItem[]>([]);
  const [applyToLockedCalc, setApplyToLockedCalc] = useState(true);

  const registeredApps = useMemo(() => getAllRegisteredApps(), []);

  // Фильтрация
  const filteredRequests = useMemo(() => {
    return requests.filter((req) => {
      // Фильтр по приложению-источнику
      if (selectedAppFilter !== 'all' && req.appId !== selectedAppFilter) {
        return false;
      }

      // Фильтр по статусу
      if (statusFilter !== 'all' && req.status !== statusFilter) {
        return false;
      }

      // Поиск
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = req.requesterName.toLowerCase().includes(q);
        const matchTg = (req.telegram || '').toLowerCase().includes(q);
        const matchPhone = (req.phone || '').toLowerCase().includes(q);
        const matchMsg = (req.message || '').toLowerCase().includes(q);
        const matchKey = (req.keyPreview || '').toLowerCase().includes(q);
        if (!matchName && !matchTg && !matchPhone && !matchMsg && !matchKey) {
          return false;
        }
      }

      return true;
    });
  }, [requests, selectedAppFilter, statusFilter, searchQuery]);

  const pendingCount = requests.filter((r) => r.status === 'pending').length;

  const handleOpenReview = (req: ChangeRequestRecord, action: ChangeRequestStatus) => {
    setReviewingRequest(req);
    setReviewAction(action);
    setEditableChanges(
      Array.isArray(req.requestedChanges) ? req.requestedChanges.map((c) => ({ ...c })) : []
    );
    setApplyToLockedCalc(action === 'approved');
    setAdminNoteInput(
      action === 'approved'
        ? 'Изменения одобрены и автоматически применены к зафиксированному расчёту.'
        : 'Запрос отклонён. Пожалуйста, свяжитесь с автором для уточнения.'
    );
  };

  const handleConfirmReview = () => {
    if (!reviewingRequest) return;
    onUpdateStatus(reviewingRequest.id, reviewAction, adminNoteInput, {
      requestedChanges: editableChanges,
      applyChanges: reviewAction === 'approved' && applyToLockedCalc,
    });
    setReviewingRequest(null);
  };

  return (
    <div className="space-y-4">
      {/* Верхний блок: Поиск и фильтры по приложению и статусу */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Поиск */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск по имени, Telegram, сообщению..."
              className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="text-xs text-slate-400 flex items-center gap-2">
            <span>Всего заявок: <b className="text-white">{requests.length}</b></span>
            {pendingCount > 0 && (
              <span className="bg-rose-500/20 text-rose-300 border border-rose-500/30 px-2 py-0.5 rounded-full font-bold">
                {pendingCount} на рассмотрении
              </span>
            )}
          </div>
        </div>

        {/* Строка фильтров по приложениям и статусу */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80 text-xs">
          <span className="text-slate-400 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider">
            <Filter className="w-3 h-3 text-slate-500" />
            Приложение:
          </span>

          {/* Фильтр по приложению-источнику (appId) */}
          <select
            value={selectedAppFilter}
            onChange={(e) => setSelectedAppFilter(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-sky-500 font-medium"
          >
            <option value="all">Все приложения ({requests.length})</option>
            {registeredApps.map((app) => {
              const count = requests.filter((r) => r.appId === app.id).length;
              return (
                <option key={app.id} value={app.id}>
                  {app.shortTitle} ({count})
                </option>
              );
            })}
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
              onClick={() => setStatusFilter('pending')}
              className={`px-2.5 py-1 rounded text-xs transition cursor-pointer flex items-center gap-1.5 ${
                statusFilter === 'pending'
                  ? 'bg-amber-600/30 text-amber-200 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <span>На рассмотрении</span>
              {pendingCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-rose-500 text-white font-bold">
                  {pendingCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('approved')}
              className={`px-2.5 py-1 rounded text-xs transition cursor-pointer ${
                statusFilter === 'approved'
                  ? 'bg-emerald-600/30 text-emerald-200 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Одобренные
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('rejected')}
              className={`px-2.5 py-1 rounded text-xs transition cursor-pointer ${
                statusFilter === 'rejected'
                  ? 'bg-rose-600/30 text-rose-200 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Отклонённые
            </button>
          </div>

          <div className="ml-auto text-slate-400 text-[11px]">
            Найдено: <span className="font-semibold text-white">{filteredRequests.length}</span>
          </div>
        </div>
      </div>

      {/* Список заявок */}
      {filteredRequests.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-800 flex items-center justify-center text-slate-500 mx-auto">
            <Inbox className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-white">Заявки не найдены</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {statusFilter === 'pending'
              ? 'Новых необработанных заявок на изменение расчётов сейчас нет.'
              : 'По заданным фильтрам заявок не обнаружено.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRequests.map((req) => {
            const app = registeredApps.find((a) => a.id === req.appId);
            const appTitle = app ? app.shortTitle : req.appId;
            const tgUrl = getSafeLicenseTelegramUrl(req.telegram);
            const telHref = getSafeTelHref(req.phone);

            return (
              <div
                key={req.id}
                className={`bg-slate-900 border rounded-2xl p-4 sm:p-5 transition shadow-sm space-y-3 ${
                  req.status === 'pending'
                    ? 'border-amber-500/40 bg-gradient-to-r from-slate-900 via-amber-950/10 to-slate-900'
                    : req.status === 'approved'
                    ? 'border-emerald-500/30 bg-slate-900'
                    : 'border-slate-800 opacity-70'
                }`}
              >
                {/* Верхняя строка карточки заявки */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Приложение-источник */}
                    <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-300 border border-sky-500/30">
                      <Tag className="w-3 h-3 text-sky-400" />
                      <span>{appTitle}</span>
                    </span>

                    {/* Статус заявки */}
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                        req.status === 'pending'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : req.status === 'approved'
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                      }`}
                    >
                      {req.status === 'pending'
                        ? 'Ожидает рассмотрения'
                        : req.status === 'approved'
                        ? 'Одобрена'
                        : 'Отклонена'}
                    </span>

                    {(req.autoApproved || req.reviewedBy === 'auto_approve') && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-teal-500/15 text-teal-300 border border-teal-500/35">
                        <Zap className="w-3 h-3 text-teal-400" />
                        <span>Авто-ответ</span>
                      </span>
                    )}

                    <span className="text-[11px] text-slate-400 font-mono">
                      ID: {req.id}
                    </span>
                  </div>

                  <div className="text-[11px] text-slate-400 flex items-center gap-1.5 self-end sm:self-center">
                    <Clock className="w-3.5 h-3.5 text-slate-500" />
                    <span>{new Date(req.createdAt).toLocaleString('ru-RU')}</span>
                  </div>
                </div>

                {/* Пользователь и контакты */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white text-sm">{req.requesterName}</span>
                      {req.keyPreview && (
                        <span className="font-mono text-[11px] text-slate-400 bg-slate-950 px-2 py-0.5 rounded border border-slate-800">
                          Ключ: {req.keyPreview}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-slate-400 text-xs">
                      {req.telegram && (
                        <a
                          href={tgUrl || '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 hover:underline font-mono"
                        >
                          <MessageCircle className="w-3 h-3" />
                          <span>{req.telegram}</span>
                          <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                        </a>
                      )}
                      {req.phone && (
                        <a
                          href={telHref || '#'}
                          className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 hover:underline font-mono"
                        >
                          <Phone className="w-3 h-3" />
                          <span>{req.phone}</span>
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                {/* Запрошенные изменения */}
                {req.requestedChanges && req.requestedChanges.length > 0 && (
                  <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Запрошенные изменения параметров:
                    </div>
                    <div className="space-y-1.5">
                      {req.requestedChanges.map((change, idx) => (
                        <div
                          key={idx}
                          className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs flex flex-wrap items-center gap-2"
                        >
                          <span className="font-semibold text-white">{change.fieldLabel}:</span>
                          {change.currentValue && (
                            <>
                              <span className="text-slate-400 line-through">{change.currentValue}</span>
                              <ArrowRight className="w-3 h-3 text-sky-400 shrink-0" />
                            </>
                          )}
                          <span className="text-emerald-300 font-bold">{change.targetValue}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Дополнительное сообщение */}
                {req.message && (
                  <div className="text-xs text-slate-300 bg-slate-950/50 border border-slate-800/80 rounded-xl p-3">
                    <span className="text-slate-500 font-semibold block text-[10px] uppercase">
                      Комментарий пользователя:
                    </span>
                    <p className="mt-0.5 whitespace-pre-wrap">{req.message}</p>
                  </div>
                )}

                {/* Комментарий администратора (если рассмотрена) */}
                {req.adminNote && (
                  <div className="text-xs bg-slate-950 border border-slate-700 rounded-xl p-3 text-slate-200">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-300">
                      <Shield className="w-3.5 h-3.5 text-sky-400" />
                      <span>Ответ администратора ({req.reviewedBy || 'Admin'}):</span>
                    </div>
                    <p className="mt-1 text-slate-300">{req.adminNote}</p>
                  </div>
                )}

                {/* Кнопки действий: Перейти к расчёту, Одобрить, Отклонить, Удалить */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                  <div className="flex flex-wrap items-center gap-2">
                    {(() => {
                      const inspectTarget = onLoadUserCalculation
                        ? resolveInspectTargetFromRequest(req, licenses)
                        : null;
                      if (!inspectTarget || !onLoadUserCalculation) return null;
                      const sectionHint =
                        inspectTarget.section === 'basement'
                          ? 'Подвал'
                          : inspectTarget.section === 'economics'
                          ? 'Экономика'
                          : 'Исходные данные';
                      return (
                        <button
                          type="button"
                          onClick={() => onLoadUserCalculation(inspectTarget)}
                          data-testid={`request-load-self-${req.id}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600/25 hover:bg-sky-600/40 text-sky-200 border border-sky-500/45 text-xs font-bold transition cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>
                            Загрузить себе ({appTitle} · {sectionHint})
                          </span>
                        </button>
                      );
                    })()}

                    {req.status === 'pending' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleOpenReview(req, 'approved')}
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer shadow-sm"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Одобрить заявку</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenReview(req, 'rejected')}
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition cursor-pointer shadow-sm"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Отклонить</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleOpenReview(req, req.status === 'approved' ? 'rejected' : 'approved')}
                        className="text-xs text-sky-400 hover:text-sky-300 hover:underline cursor-pointer"
                      >
                        Изменить решение / ответ
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeleteRequest(req.id)}
                    title="Удалить заявку из реестра"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Модальное окно подтверждения рецензирования заявки */}
      {reviewingRequest && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                {reviewAction === 'approved' ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>Одобрить заявку ({reviewingRequest.requesterName})</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4 text-rose-400" />
                    <span>Отклонить заявку ({reviewingRequest.requesterName})</span>
                  </>
                )}
              </h3>
              <button
                type="button"
                onClick={() => setReviewingRequest(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {reviewAction === 'approved' && (
              <div className="space-y-3 bg-slate-950/75 border border-slate-800 rounded-xl p-3 text-xs">
                <label className="flex items-start gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={applyToLockedCalc}
                    onChange={(e) => setApplyToLockedCalc(e.target.checked)}
                    className="mt-0.5 rounded border-slate-700 bg-slate-900 text-emerald-500"
                  />
                  <span className="text-slate-200 leading-snug">
                    Применить указанные изменения пользователю с сохранением{' '}
                    <b className="text-amber-300">зафиксированного расчёта</b> (кнопка «Рассчитать» останется нажатой)
                  </span>
                </label>

                {reviewingRequest.keyHash && (() => {
                  const matchedLic = licenses.find((l) => l.keyHash === reviewingRequest.keyHash);
                  if (!matchedLic) return null;
                  return (
                    <div className="text-[11px] text-slate-400 bg-slate-900/90 border border-slate-800 rounded-lg px-2.5 py-2">
                      Лицензия: <b className="text-white">{matchedLic.ownerName}</b> • текущее превью:{' '}
                      <span className="font-mono text-sky-300">{matchedLic.rawCipherPreview || 'не задано'}</span>
                    </div>
                  );
                })()}

                {editableChanges.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold text-sky-300">
                      Проверьте или выберите значения из списка перед применением:
                    </div>
                    {editableChanges.map((ch, idx) => {
                      const opts = FIELD_VALUE_OPTIONS[ch.fieldKey] || [];
                      const knownMatch = opts.some((o) => o.value === ch.targetValue);
                      return (
                        <div key={idx} className="bg-slate-900 border border-slate-800 rounded-lg p-2.5 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <select
                              value={KNOWN_SNAPSHOT_FIELDS.some((f) => f.key === ch.fieldKey) ? ch.fieldKey : ch.fieldKey}
                              onChange={(e) => {
                                const fk = e.target.value;
                                const meta = KNOWN_SNAPSHOT_FIELDS.find((f) => f.key === fk);
                                setEditableChanges((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? { ...row, fieldKey: fk, fieldLabel: meta ? meta.label : row.fieldLabel }
                                      : row
                                  )
                                );
                              }}
                              className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-[11px] text-white"
                            >
                              {!KNOWN_SNAPSHOT_FIELDS.some((f) => f.key === ch.fieldKey) && (
                                <option value={ch.fieldKey}>{ch.fieldLabel || ch.fieldKey}</option>
                              )}
                              {KNOWN_SNAPSHOT_FIELDS.map((f) => (
                                <option key={f.key} value={f.key}>
                                  {f.label}
                                </option>
                              ))}
                            </select>
                            {ch.currentValue && (
                              <span className="text-[10px] text-slate-400 truncate">
                                Было: {ch.currentValue}
                              </span>
                            )}
                          </div>

                          {opts.length > 0 ? (
                            <div className="space-y-1">
                              <select
                                value={knownMatch ? ch.targetValue : '__custom__'}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  if (v !== '__custom__') {
                                    setEditableChanges((prev) =>
                                      prev.map((row, i) => (i === idx ? { ...row, targetValue: v } : row))
                                    );
                                  }
                                }}
                                className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-emerald-300 font-semibold"
                              >
                                {opts.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                                <option value="__custom__">Своё значение...</option>
                              </select>
                              {!knownMatch && (
                                <input
                                  type="text"
                                  value={ch.targetValue}
                                  onChange={(e) => {
                                    const v = e.target.value;
                                    setEditableChanges((prev) =>
                                      prev.map((row, i) => (i === idx ? { ...row, targetValue: v } : row))
                                    );
                                  }}
                                  className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white"
                                />
                              )}
                            </div>
                          ) : (
                            <input
                              type="text"
                              value={ch.targetValue}
                              onChange={(e) => {
                                const v = e.target.value;
                                setEditableChanges((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, targetValue: v } : row))
                                );
                              }}
                              className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-emerald-300"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2 text-xs">
              <label className="text-slate-300 font-medium block">
                Комментарий администратора для пользователя (adminNote):
              </label>
              <textarea
                rows={3}
                value={adminNoteInput}
                onChange={(e) => setAdminNoteInput(e.target.value)}
                placeholder="Укажите пояснение или подтверждение..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-500 resize-y"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setReviewingRequest(null)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={handleConfirmReview}
                className={`px-4 py-1.5 rounded-xl text-white text-xs font-bold cursor-pointer transition ${
                  reviewAction === 'approved'
                    ? 'bg-emerald-600 hover:bg-emerald-500'
                    : 'bg-rose-600 hover:bg-rose-500'
                }`}
              >
                {reviewAction === 'approved' ? 'Одобрить заявку' : 'Отклонить заявку'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
