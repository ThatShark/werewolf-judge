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

const loadAboutScreen = () =>
  import('./components/screens/AboutScreen').then((m) => ({ default: m.AboutScreen }));
const loadBoardSelectScreen = () =>
  import('./components/screens/BoardSelectScreen').then((m) => ({ default: m.BoardSelectScreen }));
const loadDayAnnouncementScreen = () =>
  import('./components/screens/DayAnnouncementScreen').then((m) => ({
    default: m.DayAnnouncementScreen,
  }));
const loadDayVoteScreen = () =>
  import('./components/screens/DayVoteScreen').then((m) => ({ default: m.DayVoteScreen }));
const loadGameOverScreen = () =>
  import('./components/screens/GameOverScreen').then((m) => ({ default: m.GameOverScreen }));
const loadHostPreSetupScreen = () =>
  import('./components/screens/HostPreSetupScreen').then((m) => ({
    default: m.HostPreSetupScreen,
  }));
const loadNightConsoleScreen = () =>
  import('./components/screens/NightConsoleScreen').then((m) => ({
    default: m.NightConsoleScreen,
  }));
const loadPassAndRevealScreen = () =>
  import('./components/screens/PassAndRevealScreen').then((m) => ({
    default: m.PassAndRevealScreen,
  }));
const loadRulesAtlasScreen = () =>
  import('./components/screens/RulesAtlasScreen').then((m) => ({ default: m.RulesAtlasScreen }));
const loadSeatSetupScreen = () =>
  import('./components/screens/SeatSetupScreen').then((m) => ({ default: m.SeatSetupScreen }));

const AboutScreen = lazy(loadAboutScreen);
const BoardSelectScreen = lazy(loadBoardSelectScreen);
const DayAnnouncementScreen = lazy(loadDayAnnouncementScreen);
const DayVoteScreen = lazy(loadDayVoteScreen);
const GameOverScreen = lazy(loadGameOverScreen);
const HostPreSetupScreen = lazy(loadHostPreSetupScreen);
const NightConsoleScreen = lazy(loadNightConsoleScreen);
const PassAndRevealScreen = lazy(loadPassAndRevealScreen);
const RulesAtlasScreen = lazy(loadRulesAtlasScreen);
const SeatSetupScreen = lazy(loadSeatSetupScreen);

type ScreenLoader = () => Promise<unknown>;
const prefetchedLoaders = new WeakSet<ScreenLoader>();

/**
 * 於瀏覽器閒置時（優先 requestIdleCallback，Safari 退回 setTimeout）依序預載下一步高頻畫面 Chunk，
 * 不拖慢首屏渲染，同時消除切頁時的網路等待與「載入畫面中…」閃爍感。
 */
function scheduleIdlePrefetch(loaders: ScreenLoader[]): () => void {
  const queue = loaders.filter((loader) => !prefetchedLoaders.has(loader));
  if (queue.length === 0) return () => {};

  let cancelled = false;
  let idleHandle: number | null = null;
  let timerHandle: ReturnType<typeof setTimeout> | null = null;

  const runNext = (index: number) => {
    if (cancelled || index >= queue.length) return;
    const loader = queue[index];
    if (!prefetchedLoaders.has(loader)) {
      prefetchedLoaders.add(loader);
      void loader().catch(() => {
        prefetchedLoaders.delete(loader);
      });
    }
    if (index + 1 < queue.length) {
      schedule(() => runNext(index + 1), 250);
    }
  };

  const schedule = (fn: () => void, fallbackDelayMs: number) => {
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      idleHandle = window.requestIdleCallback(fn, { timeout: 2000 });
    } else {
      timerHandle = setTimeout(fn, fallbackDelayMs);
    }
  };

  schedule(() => runNext(0), 500);

  return () => {
    cancelled = true;
    if (
      idleHandle !== null &&
      typeof window !== 'undefined' &&
      typeof window.cancelIdleCallback === 'function'
    ) {
      window.cancelIdleCallback(idleHandle);
    }
    if (timerHandle !== null) {
      clearTimeout(timerHandle);
    }
  };
}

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

  // 閒置背景預載：首頁載入完成後預先抓取高頻開局畫面，對局中依當前階段預載下一步畫面
  useEffect(() => {
    const phaseLoaderMap: Record<typeof phase, ScreenLoader> = {
      host_setup: loadHostPreSetupScreen,
      board_select: loadBoardSelectScreen,
      seat_setup: loadSeatSetupScreen,
      pass_and_reveal: loadPassAndRevealScreen,
      night: loadNightConsoleScreen,
      day_announcement: loadDayAnnouncementScreen,
      day_vote: loadDayVoteScreen,
      game_over: loadGameOverScreen,
    };

    if (activeView === 'home') {
      const loaders: ScreenLoader[] = [
        phaseLoaderMap[phase],
        loadHostPreSetupScreen,
        loadBoardSelectScreen,
        loadSeatSetupScreen,
        loadNightConsoleScreen,
      ];
      return scheduleIdlePrefetch(loaders);
    }

    if (activeView === 'game') {
      const nextLoadersByPhase: Record<typeof phase, ScreenLoader[]> = {
        host_setup: [loadBoardSelectScreen, loadSeatSetupScreen],
        board_select: [loadSeatSetupScreen, loadNightConsoleScreen],
        seat_setup: [loadPassAndRevealScreen, loadNightConsoleScreen],
        pass_and_reveal: [loadNightConsoleScreen],
        night: [loadDayAnnouncementScreen, loadGameOverScreen],
        day_announcement: [loadDayVoteScreen, loadGameOverScreen],
        day_vote: [loadNightConsoleScreen, loadGameOverScreen],
        game_over: [loadHostPreSetupScreen, loadBoardSelectScreen],
      };
      return scheduleIdlePrefetch(nextLoadersByPhase[phase]);
    }

    return undefined;
  }, [activeView, phase]);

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
