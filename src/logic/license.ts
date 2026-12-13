/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Единый модуль клиентского и админского лицензирования:
 * - Единые ключи (UNI-...) с правами на 5 расчётов
 * - Неограниченное количество мастер-лицензий на каждое приложение
 * - Реестр подключаемых приложений с GitHub
 * - Контакты (Telegram, телефон)
 */

export * from '../types/licensing';
export * from './appRegistry';
export * from './contacts';
export * from './licenseCore';
export * from './creatorSettings';
export * from './changeRequestsService';
export * from './cloudflareLicense';
export * from '../export/excelExport';
