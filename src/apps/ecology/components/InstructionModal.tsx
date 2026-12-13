/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Интерактивное руководство пользователя («Инструкция по работе с приложением»)
 * для курсовой работы по дисциплине «Инженерная экология» (БНТУ, ФЭС).
 */

import React, { useState, useEffect } from 'react';
import {
  X,
  BookOpen,
  Sparkles,
  Wind,
  Layers,
  FolderOpen,
  LineChart,
  FileSpreadsheet,
  Sliders,
  HelpCircle,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  MapPin,
  Flame,
  Save,
  HardDrive,
  FileText,
  Download,
} from 'lucide-react';
import {
  CreatorContactInfo,
  getSafeTelegramUrl,
  sanitizeCreatorContact,
} from '../../../logic/creatorSettings';

const FALLBACK_CREATOR_CONTACT: CreatorContactInfo = {
  fullName: 'Синькевич Владислав Андреевич',
  shortName: 'Синькевич В. А.',
  groupName: '11004224',
  telegram: '@w_e_r_t_y_1',
  university: 'Белорусский национальный технический университет',
};

interface InstructionModalProps {
  isOpen: boolean;
  onClose: () => void;
  creatorInfo?: CreatorContactInfo;
}

type GuideSectionId =
  | 'start'
  | 'climate'
  | 'sections'
  | 'projects'
  | 'diagrams'
  | 'export'
  | 'overrides'
  | 'faq';

interface GuideSection {
  id: GuideSectionId;
  title: string;
  shortTitle: string;
  icon: React.ElementType;
  badge?: string;
}

const SECTIONS: GuideSection[] = [
  { id: 'start', title: 'Быстрый старт за 3 шага', shortTitle: 'Быстрый старт', icon: Sparkles, badge: 'Начало' },
  { id: 'climate', title: 'Климатология, стратификация и роза ветров', shortTitle: 'Климат и роза ветров', icon: Wind, badge: 'Важно' },
  { id: 'sections', title: 'Разделы 3–7 курсовой работы (Хрусталёв / ОНД-86)', shortTitle: 'Разделы 3–7', icon: Layers },
  { id: 'projects', title: 'Локальная база проектов (IndexedDB)', shortTitle: 'Сохранение проектов', icon: FolderOpen, badge: 'IndexedDB' },
  { id: 'diagrams', title: 'Графики, схемы СЗЗ и выгрузка PNG / SVG', shortTitle: 'Графики и схемы', icon: LineChart, badge: 'SVG/PNG' },
  { id: 'export', title: 'Экспорт в Excel, Word (OMML) и PDF (ГОСТ)', shortTitle: 'Экспорт и отчёты', icon: FileSpreadsheet, badge: 'Отчёты' },
  { id: 'overrides', title: 'Редактор «Параметры» (тонкая настройка)', shortTitle: 'Параметры', icon: Sliders },
  { id: 'faq', title: 'Частые вопросы к защите курсовой', shortTitle: 'Вопросы и ответы', icon: HelpCircle },
];

export const InstructionModal: React.FC<InstructionModalProps> = ({
  isOpen,
  onClose,
  creatorInfo,
}) => {
  const contact = creatorInfo ? sanitizeCreatorContact(creatorInfo) : FALLBACK_CREATOR_CONTACT;
  const telegramUrl = getSafeTelegramUrl(contact.telegram);
  const [activeSection, setActiveSection] = useState<GuideSectionId>('start');
  const contentRef = React.useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (contentRef.current) {
      contentRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [activeSection]);

  const [dontShowAgain, setDontShowAgain] = useState<boolean>(() => {
    try {
      return localStorage.getItem('eco_hide_instructions_on_startup') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const handleToggleDontShow = (checked: boolean) => {
    setDontShowAgain(checked);
    try {
      if (checked) {
        localStorage.setItem('eco_hide_instructions_on_startup', 'true');
      } else {
        localStorage.removeItem('eco_hide_instructions_on_startup');
      }
    } catch {
      // ignore
    }
  };

  const sectionOrder: GuideSectionId[] = [
    'start',
    'climate',
    'sections',
    'projects',
    'diagrams',
    'export',
    'overrides',
    'faq',
  ];

  const goToNextSection = () => {
    const idx = sectionOrder.indexOf(activeSection);
    if (idx >= 0 && idx < sectionOrder.length - 1) {
      setActiveSection(sectionOrder[idx + 1]);
    }
  };

  const NextButton: React.FC = () => {
    const idx = sectionOrder.indexOf(activeSection);
    if (idx >= sectionOrder.length - 1) return null;
    const nextSec = SECTIONS.find((s) => s.id === sectionOrder[idx + 1]);
    if (!nextSec) return null;
    return (
      <div className="pt-6 pb-2 border-t border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-3 mt-8">
        <span className="text-xs text-slate-400">
          Следующий раздел: <b className="text-slate-200">{nextSec.title}</b>
        </span>
        <button
          type="button"
          onClick={goToNextSection}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-md transition cursor-pointer"
        >
          <span>Далее</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="instruction-modal-title"
      data-testid="instruction-modal"
    >
      <div
        className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-5xl h-[92vh] max-h-[880px] bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-slate-950/70">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center text-white shadow-md shadow-emerald-500/20 shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="instruction-modal-title"
                  className="text-base sm:text-lg font-bold text-white tracking-tight"
                >
                  Руководство пользователя
                </h2>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800/60">
                  Инженерная экология • ОНД-86 / Глава VI
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Пошаговая инструкция по расчёту выбросов котельной, СЗЗ, рассеиванию ОНД-86, экономике и экспорту отчётов
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            data-testid="instruction-modal-close"
            aria-label="Закрыть инструкцию"
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
          <aside className="w-full md:w-64 border-b md:border-b-0 md:border-r border-slate-800 bg-slate-950/50 p-3 flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto shrink-0 scrollbar-none">
            <div className="hidden md:block px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Содержание
            </div>
            {SECTIONS.map((sec) => {
              const Icon = sec.icon;
              const isActive = activeSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveSection(sec.id)}
                  data-testid={`instruction-nav-${sec.id}`}
                  className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition cursor-pointer shrink-0 md:w-full text-left ${
                    isActive
                      ? 'bg-emerald-600 text-white shadow-md'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-emerald-400'}`} />
                    <span className="truncate">{sec.shortTitle}</span>
                  </span>
                  {sec.badge && (
                    <span
                      className={`hidden lg:inline-block text-[10px] px-1.5 py-0.5 rounded font-mono ${
                        isActive
                          ? 'bg-emerald-800/80 text-emerald-100'
                          : 'bg-slate-800 text-slate-400 border border-slate-700'
                      }`}
                    >
                      {sec.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </aside>

          <main ref={contentRef} className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-6 text-sm leading-relaxed">
            {activeSection === 'start' && (
              <div className="space-y-6" data-testid="instruction-content-start">
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-amber-400" />
                    <span>Быстрый старт: расчёт курсовой работы за 3 шага</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Комплекс автоматизирует все 7 разделов курсовой работы по дисциплине «Инженерная экология» (БНТУ, ФЭС, кафедра «Теплогазоснабжение и вентиляция», по учебному пособию Б. М. Хрусталёва и методике ОНД-86).
                  </p>
                </div>

                {/* Предупреждение о фиксации */}
                <div
                  data-testid="instruction-precalc-warning"
                  className="bg-amber-950/50 border-2 border-amber-500/70 rounded-xl p-4 space-y-1.5 shadow-lg"
                >
                  <div className="flex items-center gap-2 text-amber-300 font-bold text-sm uppercase tracking-wide">
                    <AlertCircle className="w-5 h-5 text-amber-400 shrink-0" />
                    <span>ВНИМАНИЕ! Перед нажатием «Рассчитать» проверьте все исходные данные</span>
                  </div>
                  <p className="text-xs text-amber-100/95 leading-relaxed">
                    Перед фиксацией расчёта обязательно сверьте с заданием <b>город, вид топлива, тип топки, золоуловитель, годовой расход топлива Bт, число часов работы τ, высоту дымовой трубы H, скорость газов w₀ и температуру tд</b>.
                  </p>
                  <p className="text-[11px] text-amber-200/85 leading-relaxed">
                    После нажатия <b>«Рассчитать»</b> все исходные параметры варианта задания (ключ «Вариант») и все параметры экономического блока (ключ «Экономика») полностью фиксируются за вашим ключом и блокируются для редактирования.
                  </p>
                  <div className="pt-1.5 mt-1 border-t border-amber-500/30 flex flex-wrap items-center gap-2 text-[11px] text-amber-100">
                    <span>
                      При ошибке после фиксации обратитесь к администратору ({contact.fullName}):
                    </span>
                    <a
                      href={telegramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-600/25 hover:bg-sky-600/40 text-sky-200 border border-sky-400/40 font-mono transition"
                    >
                      <span>Telegram: {contact.telegram}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => setActiveSection('faq')}
                      className="text-amber-300 hover:text-amber-200 underline underline-offset-2 font-medium cursor-pointer"
                    >
                      Контакты в «Вопросы и ответы»
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2">
                    <div className="w-7 h-7 rounded-lg bg-emerald-600/30 text-emerald-400 font-bold flex items-center justify-center text-xs border border-emerald-500/40">
                      1
                    </div>
                    <h4 className="font-bold text-white text-sm">Задайте шифр и котельную</h4>
                    <p className="text-xs text-slate-400">
                      На вкладке «1. Исходные и шифр» выберите город (например, Хабаровск, Калининград, Минск), марку топлива, топочное устройство и золоуловитель, введите Bт, τ, H, w₀ и tд.
                    </p>
                  </div>
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2">
                    <div className="w-7 h-7 rounded-lg bg-sky-600/30 text-sky-400 font-bold flex items-center justify-center text-xs border border-sky-500/40">
                      2
                    </div>
                    <h4 className="font-bold text-white text-sm">Проверьте разделы 3–7</h4>
                    <p className="text-xs text-slate-400">
                      Просмотрите выбросы ЗВ, группу суммации №7 и НДВ, КОП и розу СЗЗ, рассеивание по ОНД-86 в контрольной точке, экономический ущерб и экономический эффект Эх.
                    </p>
                  </div>
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2">
                    <div className="w-7 h-7 rounded-lg bg-indigo-600/30 text-indigo-400 font-bold flex items-center justify-center text-xs border border-indigo-500/40">
                      3
                    </div>
                    <h4 className="font-bold text-white text-sm">Сохраните и выгрузите</h4>
                    <p className="text-xs text-slate-400">
                      Сохраните проект локально, скачайте графики SVG/PNG и сформируйте пояснительную записку в Word (.docx с OMML-формулами), PDF (ГОСТ 2.105-95) и книгу Excel (.xlsx).
                    </p>
                  </div>
                </div>

                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-2">
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <Flame className="w-4 h-4 text-amber-400" />
                    <span>Формат шифра котельной:</span>
                  </h4>
                  <code className="block text-xs text-emerald-300 bg-slate-900 p-2.5 rounded-lg border border-slate-800 font-mono">
                    Котельная – ХАБ – ДМ – ТПР – ЦН15 – B1540 – T1600-H27
                  </code>
                  <p className="text-xs text-slate-400">
                    Где ХАБ — город, ДМ — топливо, ТПР — топка, ЦН15 — золоуловитель, B1540 — расход топлива (т/год или тыс. м³/год), T1600 — часов работы в год, H27 — высота трубы (м).
                  </p>
                </div>

                <NextButton />
              </div>
            )}

            {activeSection === 'climate' && (
              <div className="space-y-5" data-testid="instruction-content-climate">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Wind className="w-5 h-5 text-sky-400" />
                  <span>Климатология, стратификация A и роза ветров</span>
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="bg-slate-950/70 p-3.5 rounded-xl border border-slate-800 space-y-1">
                    <div className="font-bold text-white flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-emerald-400" />
                      <span>Коэффициент стратификации A</span>
                    </div>
                    <p className="text-slate-300">
                      Для Дальнего Востока (Хабаровск) A = 200, для Беларуси и Калининграда A = 160, для Поволжья и Урала A = 160–200. Применяется во всех формулах ОНД-86 и при расчёте НДВ.
                    </p>
                  </div>
                  <div className="bg-slate-950/70 p-3.5 rounded-xl border border-slate-800 space-y-1">
                    <div className="font-bold text-white">Температура самого жаркого месяца tв и Δt</div>
                    <p className="text-slate-300">
                      Разность температур Δt = tд − tв определяет тепловой подъём факела и параметр f. При Δt &lt; 0 или малом перегреве применяются формулы для холодных выбросов.
                    </p>
                  </div>
                  <div className="bg-slate-950/70 p-3.5 rounded-xl border border-slate-800 space-y-1">
                    <div className="font-bold text-white">Роза ветров по 8 румбам</div>
                    <p className="text-slate-300">
                      Сумма повторяемостей P_i по 8 направлениям должна составлять 100%, среднее круговое значение P₀ = 12,5%. Размер СЗЗ по каждому румбу вычисляется как l_p = l₀ · (P_i / P₀), но не менее l₀.
                    </p>
                  </div>
                  <div className="bg-slate-950/70 p-3.5 rounded-xl border border-slate-800 space-y-1">
                    <div className="font-bold text-white">Редактирование через «Параметры»</div>
                    <p className="text-slate-300">
                      Любой из 8 румбов, коэффициент A, температуру tв, uср и ηр можно уточнить в окне «Параметры» (вкладка «2. Климат и роза ветров»).
                    </p>
                  </div>
                </div>
                <NextButton />
              </div>
            )}

            {activeSection === 'sections' && (
              <div className="space-y-4" data-testid="instruction-content-sections">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Layers className="w-5 h-5 text-emerald-400" />
                  <span>Разделы 3–7 курсовой работы</span>
                </h3>
                {[
                  ['Раздел 3. Выбросы вредных веществ', 'Расчёт массовых (г/с) и валовых (т/год) выбросов летучей золы, диоксида серы SO₂, оксида углерода CO, диоксида азота NO₂ (с интерполяцией K_NO2 по рис. 6.2) и пятиокиси ванадия V₂O₅ (для мазута с S ≥ 0,4%).'],
                  ['Раздел 4. Дымовые газы и НДВ', 'Объёмный расход дымовых газов Lд, диаметр устья трубы D, параметры f, vм, m, n, объединение NO₂ и SO₂ в группу суммации №7, критерий Ri, комплексный показатель Пi и предельно допустимые выбросы НДВ.'],
                  ['Раздел 5. КОП, СЗЗ и ОНД-86', 'Расчёт категории опасности предприятия (КОП), построение 8-лучевой розы СЗЗ, опасной скорости ветра uм, расстояния максимума Xм, Cм и приземной концентрации в контрольной точке (X, Y) по кривым S₁ и S₂.'],
                  ['Раздел 6. Экономический ущерб', 'Определение приведённой массы Mприв = M · Ai, базового ущерба У = γ · δ · f · Mприв, экологического налога и 15-кратных штрафов за сверхлимитный выброс (> НДВ), а также предотвращённого ущерба Упред.'],
                  ['Раздел 7. Экономическая эффективность', 'Расчёт мощности тягодутьевого оборудования Nу, годовых эксплуатационных затрат Зтек = Зэ + За + Зр, общего (Эо) и хозрасчётного (Эх) эффекта и срока окупаемости капитальных вложений Ток.'],
                ].map(([t, desc]) => (
                  <div key={t} className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-1">
                    <h4 className="font-bold text-white text-sm">{t}</h4>
                    <p className="text-xs text-slate-300">{desc}</p>
                  </div>
                ))}
                <NextButton />
              </div>
            )}

            {activeSection === 'projects' && (
              <div className="space-y-4" data-testid="instruction-content-projects">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <FolderOpen className="w-5 h-5 text-amber-400" />
                  <span>Локальная база проектов (IndexedDB)</span>
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-1.5">
                    <div className="font-bold text-white flex items-center gap-1.5">
                      <Save className="w-4 h-4 text-emerald-400" />
                      <span>Быстрое сохранение</span>
                    </div>
                    <p className="text-slate-300">
                      Кнопка «Сохранить» в шапке сохраняет текущий вариант со всеми переопределениями и параметрами экономики в локальную базу IndexedDB.
                    </p>
                  </div>
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-1.5">
                    <div className="font-bold text-white flex items-center gap-1.5">
                      <HardDrive className="w-4 h-4 text-sky-400" />
                      <span>Резервные копии JSON и пресеты</span>
                    </div>
                    <p className="text-slate-300">
                      В окне «Проекты» доступны готовые эталонные варианты (Хабаровск ДМ, Калининград ПАРШ, Минск газ, Гомель мазут), а также экспорт/импорт файлов JSON.
                    </p>
                  </div>
                </div>
                <NextButton />
              </div>
            )}

            {activeSection === 'diagrams' && (
              <div className="space-y-4" data-testid="instruction-content-diagrams">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <LineChart className="w-5 h-5 text-sky-400" />
                  <span>Графики и схемы (SVG / PNG)</span>
                </h3>
                <p className="text-xs text-slate-300">
                  На вкладке «6. Графики и схемы» автоматически строятся 7 инженерных чертежей: роза ветров, 8-румбовая роза СЗЗ, технологическая схема котельной и трубы, график K_NO2(Qр) (рис. 6.2), кривая осевого рассеивания Cx(x), поперечный профиль Cy(y) и экономическая диаграмма показателей проекта. Каждый чертёж можно скачать в векторном формате SVG или в растровом PNG (2x) для вставки в презентацию или AutoCAD.
                </p>
                <NextButton />
              </div>
            )}

            {activeSection === 'export' && (
              <div className="space-y-4" data-testid="instruction-content-export">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
                  <span>Экспорт в Excel, Word и PDF (ГОСТ 2.105-95)</span>
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-1.5">
                    <div className="font-bold text-emerald-300 flex items-center gap-1.5">
                      <FileSpreadsheet className="w-4 h-4" />
                      <span>Excel (.xlsx)</span>
                    </div>
                    <p className="text-slate-300">
                      9-листная книга с живыми формулами по всем 7 разделам, расчётом 8 румбов СЗЗ, таблицами ОНД-86, экономикой и встроенными справочниками городов, топлив и ПДК.
                    </p>
                  </div>
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-1.5">
                    <div className="font-bold text-sky-300 flex items-center gap-1.5">
                      <FileText className="w-4 h-4" />
                      <span>Word (.docx)</span>
                    </div>
                    <p className="text-slate-300">
                      Полноценная пояснительная записка по ГОСТ 2.105-95 (Times New Roman, 1,5 интервала, формулы OMML с подстановкой чисел, таблицы и встроенные рисунки). Доступна сразу при активации обоих ключей («Вариант» + «Экономика»).
                    </p>
                  </div>
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-1.5">
                    <div className="font-bold text-rose-300 flex items-center gap-1.5">
                      <Download className="w-4 h-4" />
                      <span>PDF (ГОСТ)</span>
                    </div>
                    <p className="text-slate-300">
                      Готовый PDF-отчёт с рамками ЕСКД и основной надписью, идентичный предпросмотру на вкладке «7. Отчёт (ГОСТ)».
                    </p>
                  </div>
                </div>
                <NextButton />
              </div>
            )}

            {activeSection === 'overrides' && (
              <div className="space-y-4" data-testid="instruction-content-overrides">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Sliders className="w-5 h-5 text-indigo-400" />
                  <span>Редактор «Параметры»</span>
                </h3>
                <p className="text-xs text-slate-300">
                  Кнопка «Параметры» в верхней панели открывает доступ к ручной настройке всех справочных коэффициентов: A, tв, uср, ηр, 8 румбов розы ветров, состава топлива (Wp, Ap, Sp, Qнp, Lг0), параметров топки (f, α, q₃, q₄, R, η′, β), K_NO2, ПДКмр, ПДКсс, фона Cф, коэффициента F и экономических коэффициентов (γ, δ, fтв, fгаз, тариф Сэ, αа, αр, kн, кратность штрафа).
                </p>
                <NextButton />
              </div>
            )}

            {activeSection === 'faq' && (
              <div className="space-y-4" data-testid="instruction-content-faq">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <HelpCircle className="w-5 h-5 text-sky-400" />
                  <span>Частые вопросы и контакты</span>
                </h3>
                <div className="space-y-3 text-xs">
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-1">
                    <div className="font-bold text-white">Почему в расчёте появляются предупреждения о превышении НДВ или ПДК?</div>
                    <p className="text-slate-300">
                      Превышение НДВ по золе или SO₂ либо Cм + Cф &gt; ПДКмр — стандартная ситуация для базовых вариантов заданий (например, Калининград или Хабаровск с малой высотой трубы). В разделе 6 начисляются 15-кратные штрафы за сверхлимитный выброс, а в разделе 7 оценивается эффективность более совершенной очистки (например, электрофильтр или скруббер).
                    </p>
                  </div>
                  <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-1">
                    <div className="font-bold text-white">Что делать, если я ошибся в шифре после нажатия «Рассчитать»?</div>
                    <p className="text-slate-300">
                      Напишите администратору ({contact.fullName}) в Telegram:{' '}
                      <a
                        href={telegramUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sky-400 hover:underline font-mono"
                      >
                        {contact.telegram}
                      </a>
                      . Администратор может удалённо обновить параметры вашего варианта или снять фиксацию.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </main>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/80 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <label className="inline-flex items-center gap-2 text-slate-400 hover:text-slate-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(e) => handleToggleDontShow(e.target.checked)}
              className="accent-emerald-500 cursor-pointer"
            />
            <span>Больше не показывать автоматически при запуске</span>
          </label>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition cursor-pointer"
          >
            Понятно, приступить к расчёту
          </button>
        </div>
      </div>
    </div>
  );
};
