import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { ambientAudioEngine } from './audio/ambientAudioEngine';
import { ALL_BOARDS, getBoardById } from './data/boards';
import { getNightSteps } from './logic';
import { useGameStore } from './store/gameStore';
import { useWakeLock } from './utils/wakeLock';
import { HistoryDrawer } from './components/common/HistoryDrawer';
import { QADrawer } from './components/common/QADrawer';
import { RestartModal } from './components/common/RestartModal';
import { TopBar } from './components/common/TopBar';
import { HomeScreen } from './components/screens/HomeScreen';

const AboutScreen = lazy(() =>
  import('./components/screens/AboutScreen').then((m) => ({ default: m.AboutScreen })),
);
const BoardSelectScreen = lazy(() =>
  import('./components/screens/BoardSelectScreen').then((m) => ({ default: m.BoardSelectScreen })),
);
const DayAnnouncementScreen = lazy(() =>
  import('./components/screens/DayAnnouncementScreen').then((m) => ({
    default: m.DayAnnouncementScreen,
  })),
);
const DayVoteScreen = lazy(() =>
  import('./components/screens/DayVoteScreen').then((m) => ({ default: m.DayVoteScreen })),
);
const GameOverScreen = lazy(() =>
  import('./components/screens/GameOverScreen').then((m) => ({ default: m.GameOverScreen })),
);
const HostPreSetupScreen = lazy(() =>
  import('./components/screens/HostPreSetupScreen').then((m) => ({
    default: m.HostPreSetupScreen,
  })),
);
const NightConsoleScreen = lazy(() =>
  import('./components/screens/NightConsoleScreen').then((m) => ({
    default: m.NightConsoleScreen,
  })),
);
const PassAndRevealScreen = lazy(() =>
  import('./components/screens/PassAndRevealScreen').then((m) => ({
    default: m.PassAndRevealScreen,
  })),
);
const RulesAtlasScreen = lazy(() =>
  import('./components/screens/RulesAtlasScreen').then((m) => ({ default: m.RulesAtlasScreen })),
);
const SeatSetupScreen = lazy(() =>
  import('./components/screens/SeatSetupScreen').then((m) => ({ default: m.SeatSetupScreen })),
);

function ScreenLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex h-full min-h-0 flex-1 flex-col items-center justify-center bg-canvas px-4"
    >
      <div className="flex items-center gap-2.5 rounded-lg border border-subtle bg-surface px-4 py-3">
        <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-sm bg-sheriff" />
        <span className="text-[14px] font-medium text-secondary">載入畫面中…</span>
      </div>
    </div>
  );
}

function App() {
  const activeView = useGameStore((s) => s.activeView);
  const setActiveView = useGameStore((s) => s.setActiveView);
  const phase = useGameStore((s) => s.phase);
  const round = useGameStore((s) => s.round);
  const selectedBoardId = useGameStore((s) => s.selectedBoardId);
  const currentStepIndex = useGameStore((s) => s.currentStepIndex);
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
  const [boardPreviewId, setBoardPreviewId] = useState<string | null>(null);
  const wasNightAutoPlayingRef = useRef(false);

  useEffect(() => {
    if (activeView === 'join_room') {
      setActiveView('home');
    }
  }, [activeView, setActiveView]);

  const shouldKeepAwake =
    activeView === 'game' &&
    (phase === 'night' ||
      phase === 'pass_and_reveal' ||
      phase === 'day_announcement' ||
      phase === 'day_vote');
  useWakeLock(shouldKeepAwake);

  const board = getBoardById(selectedBoardId);
  const qaBoard =
    phase === 'board_select'
      ? (getBoardById(boardPreviewId ?? selectedBoardId) ?? ALL_BOARDS[0])
      : board;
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
        return <BoardSelectScreen onPreviewBoardChange={setBoardPreviewId} />;
      case 'seat_setup':
        return <SeatSetupScreen />;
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

  const renderMainContent = () => {
    switch (activeView) {
      case 'rules_atlas':
        return <RulesAtlasScreen />;
      case 'about':
        return <AboutScreen onBackHome={() => setActiveView('home')} />;
      case 'game':
      default:
        return (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{renderPhaseScreen()}</div>
        );
    }
  };

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-canvas text-primary">
      {activeView === 'home' || activeView === 'join_room' ? (
        <HomeScreen
          hasActiveGame={hasActiveGame}
          currentPhase={phase}
          selectedBoardName={board?.name}
          onHost={() => setActiveView('game')}
          onJoin={() => setActiveView('home')}
          onRules={() => setActiveView('rules_atlas')}
          onAbout={() => setActiveView('about')}
        />
      ) : (
        <>
          <TopBar
            activeView={activeView}
            phase={phase}
            round={round}
            board={qaBoard}
            canUndoDayAction={canUndoDayAction}
            onUndoDayAction={() => {
              undoLastDayAction();
            }}
            onGoHome={() => setActiveView('home')}
            onOpenQA={() => setQaOpen(true)}
            onOpenHistory={() => setHistoryOpen(true)}
            onOpenRestart={() => setRestartOpen(true)}
          />

          <main className="safe-pb mx-auto flex min-h-0 w-full max-w-lg flex-1 flex-col overflow-hidden px-3 py-2 [--safe-pad-b:0.5rem] md:max-w-2xl">
            <Suspense fallback={<ScreenLoadingFallback />}>{renderMainContent()}</Suspense>
          </main>
        </>
      )}

      <QADrawer
        open={qaOpen}
        board={qaBoard}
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
