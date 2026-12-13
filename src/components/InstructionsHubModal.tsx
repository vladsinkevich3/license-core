/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Единый справочник сохранённых инструкций для всех трёх расчётных модулей (Теплофизика, Экология, ТГУ)
 */

import React, { useEffect, useState } from 'react';
import { BookOpen, Building2, Flame, Leaf, X, ArrowRight } from 'lucide-react';
import { BuiltInAppId } from '../types/licensing';
import { CreatorContactInfo } from '../logic/creatorSettings';
import { InstructionModal as ThermophysicsInstructionModal } from '../apps/thermophysics/components/InstructionModal';
import { InstructionModal as EcologyInstructionModal } from '../apps/ecology/components/InstructionModal';
import { InstructionModal as TguInstructionModal } from '../apps/tgu/components/InstructionModal';

interface InstructionsHubModalProps {
  isOpen: boolean;
  initialAppId?: BuiltInAppId | null;
  onClose: () => void;
  creatorInfo: CreatorContactInfo;
}

const GUIDE_CARDS: Array<{
  id: BuiltInAppId;
  title: string;
  subtitle: string;
  icon: React.ElementType;
  accentBg: string;
  accentText: string;
  accentBorder: string;
}> = [
  {
    id: 'thermophysics',
    title: 'Теплофизика зданий',
    subtitle: 'Шифр задания, расчёт стен, перекрытий, ПТП, подвала, окон, DWG и Word-отчёт',
    icon: Building2,
    accentBg: 'bg-sky-500/15',
    accentText: 'text-sky-300',
    accentBorder: 'border-sky-500/35 hover:border-sky-400/60',
  },
  {
    id: 'ecology',
    title: 'Инженерная экология',
    subtitle: 'Вредные выбросы котельной, НДВ, СЗЗ и рассеивание, экономика и сметы',
    icon: Leaf,
    accentBg: 'bg-emerald-500/15',
    accentText: 'text-emerald-300',
    accentBorder: 'border-emerald-500/35 hover:border-emerald-400/60',
  },
  {
    id: 'tgu',
    title: 'ТГУ-Калькулятор',
    subtitle: 'Тепловой и аэродинамический расчёт котлов (47 топлив), ВЭ ВТИ, ВПУ и ТЭП',
    icon: Flame,
    accentBg: 'bg-orange-500/15',
    accentText: 'text-orange-300',
    accentBorder: 'border-orange-500/35 hover:border-orange-400/60',
  },
];

export const InstructionsHubModal: React.FC<InstructionsHubModalProps> = ({
  isOpen,
  initialAppId = null,
  onClose,
  creatorInfo,
}) => {
  const [selectedGuideApp, setSelectedGuideApp] = useState<BuiltInAppId | null>(initialAppId);

  useEffect(() => {
    if (isOpen) {
      setSelectedGuideApp(initialAppId);
    }
  }, [isOpen, initialAppId]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  if (selectedGuideApp === 'thermophysics') {
    return (
      <ThermophysicsInstructionModal
        isOpen={true}
        onClose={onClose}
        creatorInfo={creatorInfo}
      />
    );
  }

  if (selectedGuideApp === 'ecology') {
    return (
      <EcologyInstructionModal
        isOpen={true}
        onClose={onClose}
        creatorInfo={creatorInfo}
      />
    );
  }

  if (selectedGuideApp === 'tgu') {
    return (
      <TguInstructionModal
        isOpen={true}
        onClose={onClose}
        creatorInfo={creatorInfo}
      />
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Справочник инструкций по расчётам"
      data-testid="instructions-hub-modal"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-2xl bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden text-slate-100">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-600/20 border border-sky-500/35 flex items-center justify-center text-sky-400 shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white leading-tight">
                Инструкции к расчётным модулям
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Выберите дисциплину, чтобы открыть подробное руководство
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть справочник"
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          {GUIDE_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                data-testid={`open-guide-${card.id}`}
                onClick={() => setSelectedGuideApp(card.id)}
                className={`w-full text-left flex items-center justify-between gap-4 p-4 rounded-xl bg-slate-950/75 border transition cursor-pointer ${card.accentBorder}`}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${card.accentBg} ${card.accentText}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white">{card.title}</div>
                    <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{card.subtitle}</p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
