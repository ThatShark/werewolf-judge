import { useEffect, useMemo, useRef, useState } from 'react';
import { ambientAudioEngine } from './audio/ambientAudioEngine';
import { getBoardById } from './data/boards';
import { getNightSteps } from './logic';
import { useGameStore } from './store/gameStore';
import { useWakeLock } from './utils/wakeLock';
import { HistoryDrawer } from './components/common/HistoryDrawer';
import { QADrawer } from './components/common/QADrawer';
import { RestartModal } from './components/common/RestartModal';
import { TopBar } from './components/common/TopBar';
import { AboutScreen } from './components/screens/AboutScreen';
import { BoardSelectScreen } from './components/screens/BoardSelectScreen';
import { DayAnnouncementScreen } from './components/screens/DayAnnouncementScreen';
import { DayVoteScreen } from './components/screens/DayVoteScreen';
import { GameOverScreen } from './components/screens/GameOverScreen';
import { HomeScreen } from './components/screens/HomeScreen';
import { HostPreSetupScreen } from './components/screens/HostPreSetupScreen';
import { JoinRoomScreen } from './components/screens/JoinRoomScreen';
import { NightConsoleScreen } from './components/screens/NightConsoleScreen';
import { PassAndRevealScreen } from './components/screens/PassAndRevealScreen';
import { RulesAtlasScreen } from './components/screens/RulesAtlasScreen';
import { SeatSetupScreen } from './components/screens/SeatSetupScreen';

function App() {
  const activeView = useGameStore((s) => s.activeView);
  const setActiveView = useGameStore((s) => s.setActiveView);
  const phase = useGameStore((s) => s.phase);
  const round = useGameStore((s) => s.round);
  const selectedBoardId = useGameStore((s) => s.selectedBoardId);
  const currentStepIndex = useGameStore((s) => s.currentStepIndex);
  const currentNightDraft = useGameStore((s) => s.currentNightDraft);
  const pendingSelfExplodeSeat = useGameStore((s) => s.pendingSelfExplodeSeat);
  const hostMode = useGameStore((s) => s.hostMode);
  const nightHistory = useGameStore((s) => s.nightHistory);
  const dayHistory = useGameStore((s) => s.dayHistory);
  const ambientAudio = useGameStore((s) => s.ambientAudio);
  const ruleOverrides = useGameStore((s) => s.ruleOverrides);
  const seatCount = useGameStore((s) => s.seats.length);
  const canUndoDayAction = useGameStore((s) => s.lastDayActionSnapshot !== null);
  const undoLastDayAction = useGameStore((s) => s.undoLastDayAction);
  const restartGame = useGameStore((s) => s.restartGame);

  const [qaOpen, setQaOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [restartOpen, setRestartOpen] = useState(false);
  const wasNightAutoPlayingRef = useRef(false);

  const shouldKeepAwake =
    activeView === 'game' &&
    (phase === 'night' || phase === 'pass_and_reveal' || phase === 'day_vote');
  useWakeLock(shouldKeepAwake);

  const board = getBoardById(selectedBoardId);
  const hasActiveGame =
    Boolean(selectedBoardId) || (phase !== 'host_setup' && phase !== 'board_select');

  useEffect(() => {
    const shouldAutoPlay =
      activeView === 'game' &&
      phase === 'night' &&
      ambientAudio.autoPlayAtNight &&
      ambientAudio.presetId !== 'none';

    if (shouldAutoPlay) {
      ambientAudioEngine.play(ambientAudio.presetId, ambientAudio.volume);
      wasNightAutoPlayingRef.current = true;
    } else if (wasNightAutoPlayingRef.current) {
      ambientAudioEngine.stop();
      wasNightAutoPlayingRef.current = false;
    }
    // 音量調整由下方獨立 effect 透過 setVolume 即時更新，避免重播重建音訊節點
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeView, phase, ambientAudio.autoPlayAtNight, ambientAudio.presetId]);

  useEffect(() => {
    ambientAudioEngine.setVolume(ambientAudio.volume);
  }, [ambientAudio.volume]);

  const highlightRoleIds = useMemo(() => {
    if (!board || phase !== 'night') return [];
    const steps = getNightSteps(board, round, hostMode.dealMode, undefined, hostMode.judgeMode);
    return steps[currentStepIndex]?.actorRoleIds ?? [];
  }, [board, phase, round, hostMode.dealMode, hostMode.judgeMode, currentStepIndex]);

  const renderPhaseScreen = () => {
    switch (phase) {
      case 'host_setup':
        return <HostPreSetupScreen />;
      case 'board_select':
        return <BoardSelectScreen />;
      case 'seat_setup':
        return <SeatSetupScreen onOpenQA={() => setQaOpen(true)} />;
      case 'pass_and_reveal':
        return <PassAndRevealScreen />;
      case 'night':
        return <NightConsoleScreen />;
      case 'day_announcement':
        return <DayAnnouncementScreen />;
      case 'day_vote':
        return <DayVoteScreen />;
      case 'game_over':
        return <GameOverScreen />;
    }
  };

  const isZeroScrollPhase =
    phase === 'host_setup' ||
    phase === 'board_select' ||
    phase === 'seat_setup' ||
    phase === 'pass_and_reveal' ||
    phase === 'night' ||
    phase === 'day_announcement' ||
    phase === 'day_vote' ||
    phase === 'game_over';

  const renderMainContent = () => {
    switch (activeView) {
      case 'join_room':
        return (
          <JoinRoomScreen
            onBackHome={() => setActiveView('home')}
            onGoHost={() => setActiveView('game')}
          />
        );
      case 'rules_atlas':
        return <RulesAtlasScreen />;
      case 'about':
        return <AboutScreen onBackHome={() => setActiveView('home')} />;
      case 'game':
      default:
        return isZeroScrollPhase ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{renderPhaseScreen()}</div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">{renderPhaseScreen()}</div>
        );
    }
  };

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-canvas text-primary">
      {activeView === 'home' ? (
        <HomeScreen
          hasActiveGame={hasActiveGame}
          currentPhase={phase}
          selectedBoardName={board?.name}
          onHost={() => setActiveView('game')}
          onJoin={() => setActiveView('join_room')}
          onRules={() => setActiveView('rules_atlas')}
          onAbout={() => setActiveView('about')}
        />
      ) : (
        <>
          <TopBar
            activeView={activeView}
            phase={phase}
            round={round}
            board={board}
            canUndoDayAction={canUndoDayAction}
            onUndoDayAction={() => {
              undoLastDayAction();
            }}
            onGoHome={() => setActiveView('home')}
            onOpenQA={() => setQaOpen(true)}
            onOpenHistory={() => setHistoryOpen(true)}
            onOpenRestart={() => setRestartOpen(true)}
          />

          <main className="safe-pb mx-auto flex min-h-0 w-full max-w-lg flex-1 flex-col overflow-hidden px-3 py-2 md:max-w-2xl">
            {renderMainContent()}
          </main>
        </>
      )}

      <QADrawer
        open={qaOpen}
        board={board}
        ruleOverrides={ruleOverrides}
        highlightRoleIds={highlightRoleIds}
        activePlayerCount={seatCount > 0 ? seatCount : undefined}
        onClose={() => setQaOpen(false)}
      />

      <HistoryDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        nightHistory={nightHistory}
        dayHistory={dayHistory}
        inProgressNight={
          phase === 'night' && hostMode.judgeMode === 'physical_judge'
            ? {
                round,
                draft: currentNightDraft,
                pendingSelfExplodeSeat,
              }
            : null
        }
      />

      <RestartModal
        open={restartOpen}
        hasSelectedBoard={Boolean(board)}
        onRestartKeepNicknames={() => {
          restartGame({ keepNicknames: true });
          setRestartOpen(false);
          setQaOpen(false);
        }}
        onRestartClearAll={() => {
          restartGame({ keepNicknames: false });
          setRestartOpen(false);
          setQaOpen(false);
        }}
        onCancel={() => setRestartOpen(false)}
      />
    </div>
  );
}

export default App;
