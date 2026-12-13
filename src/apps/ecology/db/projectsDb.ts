/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модуль локальной базы данных проектов (IndexedDB через localforage)
 */

import localforage from 'localforage';
import { DecodedCipher, KHABAROVSK_DM_CIPHER } from '../logic/decodeCipher';

export interface SavedProject {
  id: string;
  name: string;
  cipher: DecodedCipher;
  createdAt: number;
  updatedAt: number;
  notes?: string;
}

const projectsStorage = localforage.createInstance({
  name: 'eco_projects_db',
  storeName: 'saved_projects',
  description: 'Локальное хранилище вариантов курсовой работы по дисциплине «Инженерная экология»',
});

export const PRESET_PROJECTS: SavedProject[] = [
  {
    id: 'preset-khabarovsk-dm',
    name: 'Эталон 1: г. Хабаровск — Уголь ДМ (Горловский, ЦН-15)',
    cipher: KHABAROVSK_DM_CIPHER,
    createdAt: 1710000000000,
    updatedAt: 1710000000000,
    notes: 'Эталонный вариант БНТУ: Bт=1540 т/г, τ=1600 ч/г, H=27 м, w₀=5.7 м/с, tд=480°C',
  },
  {
    id: 'preset-kaliningrad-parsh',
    name: 'Эталон 2: г. Калининград — Уголь ПАРШ (Донецкий, Скруббер)',
    cipher: {
      rawCipher: 'Котельная – КЛГ – ПАРШ – ТПР – СКР – η0.9 – B2100 – T2400-H25',
      buildingType: 'Котельная',
      cityCode: 'КЛГ',
      floorsCount: 25,
      wallCode: 'donetsk_parsh',
      roofCode: 'pneumo_grate',
      basementCode: 'scrubber_wet',
      insulationCode: 'B2100',
      windowCode: 'T2400-H25',
      gradebookLastDigit: 2,
      studentName: 'Иванов И. И.',
      groupName: '11004224',
      reviewerName: 'Хрусталёв Б. М.',
      academicYear: '2025/2026',
      taskCipherCode: 'БНТУ.ФЭС.ИЭ.2026.02',
      overrides: {
        fuelAnnual: 2100,
        operatingHours: 2400,
        stackHeight: 25,
        gasVelocity: 6.5,
        flueGasTemp: 190,
        controlPointX: 900,
        controlPointY: 180,
        controlPointDirection: 'E',
        windSpeedMode: 'u_m',
        backgroundFraction: 0.10,
        economicsOverrides: {
          gamma: 2.4,
          delta: 1.0,
          zoneId: 'industrial',
          fSolid: 10,
          fGas: 3.78,
          electricityPrice: 0.08,
          kFanReserve: 1.2,
          amortizationRate: 0.027,
          repairRate: 0.0333,
          normEfficiency: 0.12,
          penaltyMultiplier: 15,
        },
      },
    },
    createdAt: 1710000001000,
    updatedAt: 1710000001000,
    notes: 'Высокозольный и высокосернистый уголь ПАРШ в г. Калининград со скруббером (возможен штраф при нехватке H)',
  },
  {
    id: 'preset-minsk-gas',
    name: 'Вариант 3: г. Минск — Природный газ (Котельная РБ)',
    cipher: {
      rawCipher: 'Котельная – МНСК – ГАЗ – ГМГ – БО – η0 – B1850 – T4200-H32',
      buildingType: 'Котельная',
      cityCode: 'МНСК',
      floorsCount: 32,
      wallCode: 'natural_gas',
      roofCode: 'gas_mazut_burner',
      basementCode: 'none',
      insulationCode: 'B1850',
      windowCode: 'T4200-H32',
      gradebookLastDigit: 5,
      studentName: 'Петров А. В.',
      groupName: '11004124',
      reviewerName: 'Хрусталёв Б. М.',
      academicYear: '2025/2026',
      taskCipherCode: 'БНТУ.ФЭС.ИЭ.2026.03',
      overrides: {
        fuelAnnual: 1850,
        operatingHours: 4200,
        stackHeight: 32,
        gasVelocity: 9.0,
        flueGasTemp: 150,
        controlPointX: 800,
        controlPointY: 120,
        controlPointDirection: 'E',
        windSpeedMode: 'u_m',
        backgroundFraction: 0.10,
        economicsOverrides: {
          gamma: 2.4,
          delta: 1.2,
          zoneId: 'residential',
          fSolid: 10,
          fGas: 3.78,
          electricityPrice: 0.08,
          kFanReserve: 1.2,
          amortizationRate: 0.027,
          repairRate: 0.0333,
          normEfficiency: 0.12,
          penaltyMultiplier: 15,
        },
      },
    },
    createdAt: 1710000002000,
    updatedAt: 1710000002000,
    notes: 'Газифицированная районная котельная в г. Минск (отсутствие выбросов золы)',
  },
  {
    id: 'preset-brest-mazut',
    name: 'Вариант 4: г. Брест — Мазут М100 (с расчётом V₂O₅)',
    cipher: {
      rawCipher: 'Промкотельная – БРСТ – М100-В – ГМГ – БО – η0 – B1400 – T3000-H38',
      buildingType: 'Промкотельная',
      cityCode: 'БРСТ',
      floorsCount: 38,
      wallCode: 'mazut_high',
      roofCode: 'gas_mazut_burner',
      basementCode: 'none',
      insulationCode: 'B1400',
      windowCode: 'T3000-H38',
      gradebookLastDigit: 7,
      studentName: 'Ковалёв Д. С.',
      groupName: '11004324',
      reviewerName: 'Хрусталёв Б. М.',
      academicYear: '2025/2026',
      taskCipherCode: 'БНТУ.ФЭС.ИЭ.2026.04',
      overrides: {
        fuelAnnual: 1400,
        operatingHours: 3000,
        stackHeight: 38,
        gasVelocity: 8.5,
        flueGasTemp: 210,
        controlPointX: 1100,
        controlPointY: 200,
        controlPointDirection: 'NE',
        windSpeedMode: 'u_m',
        backgroundFraction: 0.10,
        economicsOverrides: {
          gamma: 2.4,
          delta: 1.0,
          zoneId: 'industrial',
          fSolid: 10,
          fGas: 3.78,
          electricityPrice: 0.08,
          kFanReserve: 1.2,
          amortizationRate: 0.027,
          repairRate: 0.0333,
          normEfficiency: 0.12,
          penaltyMultiplier: 15,
        },
      },
    },
    createdAt: 1710000003000,
    updatedAt: 1710000003000,
    notes: 'Мазутная котельная с учётом выброса пятиокиси ванадия V₂O₅',
  },
];

export async function getAllProjects(): Promise<SavedProject[]> {
  const projects: SavedProject[] = [];
  try {
    await projectsStorage.iterate<SavedProject, void>((value) => {
      projects.push(value);
    });
    if (projects.length === 0) {
      for (const p of PRESET_PROJECTS) {
        await projectsStorage.setItem(p.id, p);
        projects.push(p);
      }
    }
  } catch (err) {
    console.error('Ошибка доступа к IndexedDB:', err);
    return PRESET_PROJECTS;
  }
  return projects.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveProject(
  project: Omit<SavedProject, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<SavedProject> {
  const id = project.id || `proj-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const now = Date.now();
  const existing = await projectsStorage.getItem<SavedProject>(id);

  const saved: SavedProject = {
    ...project,
    id,
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
  };

  await projectsStorage.setItem(id, saved);
  return saved;
}

export async function getProjectById(id: string): Promise<SavedProject | null> {
  return await projectsStorage.getItem<SavedProject>(id);
}

export async function deleteProject(id: string): Promise<void> {
  await projectsStorage.removeItem(id);
}

export async function exportProjectsToJson(): Promise<string> {
  const list = await getAllProjects();
  return JSON.stringify(list, null, 2);
}

export async function importProjectsFromJson(jsonText: string): Promise<number> {
  const items = JSON.parse(jsonText) as SavedProject[];
  if (!Array.isArray(items)) throw new Error('Некорректный формат JSON');

  let count = 0;
  for (const item of items) {
    if (item.id && item.cipher) {
      await projectsStorage.setItem(item.id, item);
      count++;
    }
  }
  return count;
}
