/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Выгрузка реестра лицензий в Excel (.xlsx) с помощью exceljs
 */

import ExcelJS from 'exceljs';
import { ManagedLicenseRecord } from '../types/licensing';
import {
  CALCULATION_DEFINITIONS,
  STANDARD_CALCULATION_KEYS,
  formatCalculationsSummary,
  getAppsCoveredByLicense,
} from '../logic/appRegistry';

export async function exportLicensesToExcel(
  records: ManagedLicenseRecord[],
  filenamePrefix = 'Реестр_Лицензий'
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Единый Центр Управления Лицензиями';
  workbook.lastModifiedBy = 'Администратор';
  workbook.created = new Date();
  workbook.modified = new Date();

  const worksheet = workbook.addWorksheet('Лицензии', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  worksheet.columns = [
    { header: '№', key: 'index', width: 6 },
    { header: 'Ключ активации', key: 'keyCode', width: 22 },
    { header: 'Хеш ключа (SHA-256)', key: 'keyHash', width: 28 },
    { header: 'Владелец / Организация', key: 'ownerName', width: 26 },
    { header: 'Telegram', key: 'telegram', width: 18 },
    { header: 'Телефон', key: 'phone', width: 18 },
    { header: 'Статус', key: 'status', width: 14 },
    { header: 'Мастер-статус', key: 'masterApps', width: 20 },
    { header: 'Доступные приложения', key: 'apps', width: 24 },
    { header: 'Открытые расчёты (из 5)', key: 'calculationsSummary', width: 36 },
    { header: 'ТФ: Ограждения', key: 'calc_tf1', width: 14 },
    { header: 'ТФ: Подвал/Полы', key: 'calc_tf2', width: 14 },
    { header: 'ЭКО: Выбросы', key: 'calc_eco1', width: 14 },
    { header: 'ЭКО: Рассеивание', key: 'calc_eco2', width: 14 },
    { header: 'ТГУ: Котлоагрегат', key: 'calc_tgu1', width: 14 },
    { header: 'Активирован', key: 'activated', width: 14 },
    { header: 'Зафиксирован', key: 'locked', width: 14 },
    { header: 'Ревизия', key: 'adminRevision', width: 10 },
    { header: 'Создан', key: 'createdAt', width: 18 },
    { header: 'Заметки', key: 'notes', width: 30 },
  ];

  // Стилизация заголовка
  const headerRow = worksheet.getRow(1);
  headerRow.height = 28;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F172A' }, // slate-900
    };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      bottom: { style: 'medium', color: { argb: 'FF38BDF8' } },
    };
  });

  records.forEach((rec, idx) => {
    const isMasterAny = rec.masterApps && rec.masterApps.length > 0;
    const masterLabel = isMasterAny ? `Мастер (${rec.masterApps.join(', ')})` : 'Обычный';
    const coveredApps = getAppsCoveredByLicense(rec.enabledCalculations, rec.masterApps).join(', ');
    const calcsSummary = formatCalculationsSummary(rec.enabledCalculations);

    const row = worksheet.addRow({
      index: idx + 1,
      keyCode: rec.keyCode,
      keyHash: rec.keyHash,
      ownerName: rec.ownerName,
      telegram: rec.telegram || '—',
      phone: rec.phone || '—',
      status: rec.archived ? 'В архиве' : rec.active ? 'Активен' : 'Отключён',
      masterApps: masterLabel,
      apps: coveredApps || '—',
      calculationsSummary: calcsSummary,
      calc_tf1: rec.enabledCalculations?.thermophysics_1 ? 'ДА' : 'нет',
      calc_tf2: rec.enabledCalculations?.thermophysics_2 ? 'ДА' : 'нет',
      calc_eco1: rec.enabledCalculations?.ecology_1 ? 'ДА' : 'нет',
      calc_eco2: rec.enabledCalculations?.ecology_2 ? 'ДА' : 'нет',
      calc_tgu1: rec.enabledCalculations?.tgu_1 ? 'ДА' : 'нет',
      activated: rec.activated ? 'Да' : 'Нет',
      locked: rec.locked ? 'Зафиксирован' : 'Свободен',
      adminRevision: rec.adminRevision ?? 0,
      createdAt: rec.createdAt ? new Date(rec.createdAt).toLocaleDateString('ru-RU') : '—',
      notes: rec.notes || '',
    });

    row.height = 22;
    row.eachCell((cell, colNum) => {
      cell.font = { name: 'Segoe UI', size: 9 };
      cell.alignment = { vertical: 'middle' };
      if (idx % 2 === 1) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF8FAFC' },
        };
      }
      if ([1, 7, 8, 11, 12, 13, 14, 15, 16, 17, 18, 19].includes(colNum)) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      }
      if ([11, 12, 13, 14, 15].includes(colNum)) {
        if (cell.value === 'ДА') {
          cell.font = { bold: true, color: { argb: 'FF047857' } }; // emerald-700
        } else {
          cell.font = { color: { argb: 'FF94A3B8' } };
        }
      }
    });
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const dateStr = new Date().toISOString().slice(0, 10);
  const downloadUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = downloadUrl;
  anchor.download = `${filenamePrefix}_${dateStr}.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(downloadUrl);
}
