/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Объединённый расчётный комплекс: Теплофизика, Экология, ТГУ + скрытая панель ЕЦУЛ.
 * Единое облачное хранилище лицензий и заявок: Cloudflare Workers + D1.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { BuiltInAppId } from './types/licensing';
import {
  CreatorContactInfo,
  getLocalCreatorContact,
  subscribeCreatorContactAutoRefresh,
  subscribeCreatorContactChanges,
} from './logic/creatorSettings';
import { LauncherView } from './components/LauncherView';
import { UnifiedShell } from './components/UnifiedShell';
import { InstructionsHubModal } from './components/InstructionsHubModal';
import { EculAdminWorkspace } from './components/EculAdminWorkspace';
import { LicenseInspectTarget } from './components/LicensesView';
import {
  ThermophysicsWorkspace,
  ThermophysicsAdminInspectTarget,
} from './apps/thermophysics/ThermophysicsWorkspace';
import {
  EcologyWorkspace,
  EcologyAdminInspectTarget,
} from './apps/ecology/EcologyWorkspace';
import {
  TguWorkspace,
  TguAdminInspectTarget,
} from './apps/tgu/TguWorkspace';

type ShellMode = 'launcher' | 'app' | 'ecul';

function isEculUrlActive(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  const hash = (window.location.hash || '').toLowerCase();
  return (
    params.get('ecul') === '1' ||
    hash === '#/ecul' ||
    hash === '#ecul'
  );
}

export default function App() {
  const [mode, setMode] = useState<ShellMode>(() =>
    isEculUrlActive() ? 'ecul' : 'launcher'
  );
  const [activeAppId, setActiveAppId] = useState<BuiltInAppId>('thermophysics');
  const [creatorInfo, setCreatorInfo] = useState<CreatorContactInfo>(() =>
    getLocalCreatorContact()
  );

  // Сигналы открытия инструкции внутри активного калькулятора или общего справочника
  const [guideSignals, setGuideSignals] = useState<Record<BuiltInAppId, number>>({
    thermophysics: 0,
    ecology: 0,
    tgu: 0,
  });
  const [hubGuideState, setHubGuideState] = useState<{
    isOpen: boolean;
    initialAppId: BuiltInAppId | null;
  }>({ isOpen: false, initialAppId: null });

  // Временное состояние админ-инспекции расчёта пользователя («Загрузить себе» из ЕЦУЛ)
  const [tfInspectTarget, setTfInspectTarget] =
    useState<ThermophysicsAdminInspectTarget | null>(null);
  const [ecoInspectTarget, setEcoInspectTarget] =
    useState<EcologyAdminInspectTarget | null>(null);
  const [tguInspectTarget, setTguInspectTarget] =
    useState<TguAdminInspectTarget | null>(null);

  // Постоянная фоновая авто-синхронизация контактов автора из Cloudflare D1
  useEffect(() => subscribeCreatorContactAutoRefresh(), []);

  useEffect(() => {
    return subscribeCreatorContactChanges((next) => setCreatorInfo(next));
  }, []);

  const openHiddenEcul = useCallback(() => {
    setHubGuideState({ isOpen: false, initialAppId: null });
    setMode('ecul');
  }, []);

  const exitHiddenEcul = useCallback(() => {
    if (typeof window !== 'undefined' && isEculUrlActive()) {
      const url = new URL(window.location.href);
      url.searchParams.delete('ecul');
      if (url.hash.toLowerCase() === '#/ecul' || url.hash.toLowerCase() === '#ecul') {
        url.hash = '';
      }
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
    setMode('launcher');
  }, []);

  // Скрытые способы открытия ЕЦУЛ: Ctrl+Shift+E / Alt+Shift+L (через e.code) и URL (?ecul=1 / #/ecul)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const isCtrlShiftE = (e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'KeyE';
      const isAltShiftL = e.altKey && e.shiftKey && e.code === 'KeyL';
      if (isCtrlShiftE || isAltShiftL) {
        e.preventDefault();
        openHiddenEcul();
      }
    };
    const onUrlChange = () => {
      if (isEculUrlActive()) {
        openHiddenEcul();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('hashchange', onUrlChange);
    window.addEventListener('popstate', onUrlChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('hashchange', onUrlChange);
      window.removeEventListener('popstate', onUrlChange);
    };
  }, [openHiddenEcul]);

  const clearInspectTargets = useCallback(() => {
    setTfInspectTarget(null);
    setEcoInspectTarget(null);
    setTguInspectTarget(null);
  }, []);

  const handleOpenApp = useCallback(
    (appId: BuiltInAppId) => {
      clearInspectTargets();
      setActiveAppId(appId);
      setMode('app');
    },
    [clearInspectTargets]
  );

  // Прямой переход из ЕЦУЛ к расчёту пользователя внутри нужного приложения и раздела
  const handleLoadUserCalculationFromEcul = useCallback(
    (target: LicenseInspectTarget) => {
      clearInspectTargets();
      if (target.appId === 'thermophysics') {
        setTfInspectTarget({
          license: target.license,
          initialSection: target.section === 'basement' ? 'basement' : 'cipher',
          sourceMode: target.license.source === 'local' ? 'local' : 'cloud',
        });
      } else if (target.appId === 'ecology') {
        setEcoInspectTarget({
          license: target.license,
          initialSection:
            target.section === 'economics' || target.section === 'basement'
              ? 'economics'
              : 'cipher',
          sourceMode: target.license.source === 'local' ? 'local' : 'cloud',
        });
      } else {
        setTguInspectTarget({
          license: target.license,
          sourceMode: target.license.source === 'local' ? 'local' : 'cloud',
        });
      }
      setActiveAppId(target.appId);
      setMode('app');
    },
    [clearInspectTargets]
  );

  const handleExitInspectToEcul = useCallback(() => {
    clearInspectTargets();
    setMode('ecul');
  }, [clearInspectTargets]);

  if (mode === 'ecul') {
    return (
      <EculAdminWorkspace
        onOpenUserCalculation={handleLoadUserCalculationFromEcul}
        onExitEcul={exitHiddenEcul}
      />
    );
  }

  return (
    <>
      {mode === 'launcher' ? (
        <LauncherView
          onSelectApp={handleOpenApp}
          onOpenInstructions={(appId) =>
            setHubGuideState({ isOpen: true, initialAppId: appId || null })
          }
          creatorInfo={creatorInfo}
          onSecretAdminTrigger={openHiddenEcul}
        />
      ) : (
        <UnifiedShell
          activeAppId={activeAppId}
          onSelectApp={handleOpenApp}
          onBackToLauncher={() => {
            clearInspectTargets();
            setMode('launcher');
          }}
          onOpenCurrentAppGuide={() =>
            setGuideSignals((prev) => ({
              ...prev,
              [activeAppId]: prev[activeAppId] + 1,
            }))
          }
          onOpenAllGuides={() =>
            setHubGuideState({ isOpen: true, initialAppId: null })
          }
          creatorInfo={creatorInfo}
          onSecretAdminTrigger={openHiddenEcul}
        >
          {activeAppId === 'thermophysics' && (
            <ThermophysicsWorkspace
              adminInspectTarget={tfInspectTarget}
              onExitAdminInspect={handleExitInspectToEcul}
              onAdminInspectSaved={handleExitInspectToEcul}
              instructionOpenSignal={guideSignals.thermophysics}
              onSecretAdminTrigger={openHiddenEcul}
              onBackToLauncher={() => {
                clearInspectTargets();
                setMode('launcher');
              }}
            />
          )}

          {activeAppId === 'ecology' && (
            <EcologyWorkspace
              adminInspectTarget={ecoInspectTarget}
              onExitAdminInspect={handleExitInspectToEcul}
              onAdminInspectSaved={handleExitInspectToEcul}
              instructionOpenSignal={guideSignals.ecology}
              onSecretAdminTrigger={openHiddenEcul}
              onBackToLauncher={() => {
                clearInspectTargets();
                setMode('launcher');
              }}
            />
          )}

          {activeAppId === 'tgu' && (
            <TguWorkspace
              adminInspectTarget={tguInspectTarget}
              onExitAdminInspect={handleExitInspectToEcul}
              onAdminInspectSaved={handleExitInspectToEcul}
              instructionOpenSignal={guideSignals.tgu}
              onSecretAdminTrigger={openHiddenEcul}
              onBackToLauncher={() => {
                clearInspectTargets();
                setMode('launcher');
              }}
            />
          )}
        </UnifiedShell>
      )}

      <InstructionsHubModal
        isOpen={hubGuideState.isOpen}
        initialAppId={hubGuideState.initialAppId}
        onClose={() => setHubGuideState({ isOpen: false, initialAppId: null })}
        creatorInfo={creatorInfo}
      />
    </>
  );
}
