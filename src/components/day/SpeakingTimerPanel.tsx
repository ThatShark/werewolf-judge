import { useEffect, useMemo, useRef, useState } from 'react';
import { unlockSharedAudioContext } from '../../audio/sharedAudioContext';
import { playSoftTimerChime } from '../../audio/timerChime';
import {
  SHERIFF_SPEAK_DURATION_SEC,
  formatChineseDay,
  isSheriffElectionActive,
  resolveDaySpeakingRule,
} from '../../logic';
import type { SpeakingDirection, SpeakingOrderMode } from '../../logic/types';
import { useGameStore } from '../../store/gameStore';
import { computeRemainingSeconds, shiftDeadlineMs } from '../../utils/countdownMath';
import { formatSeatNum } from '../common/displayHelpers';

const TIMER_PRESETS = [60, 90, 120, 150] as const;

const MODE_LABELS: Record<SpeakingOrderMode, string> = {
  random: '隨機',
  sheriff_left: '警左',
  sheriff_right: '警右',
  dead_left: '死左',
  dead_right: '死右',
};

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function SpeakingTimerPanel() {
  const round = useGameStore((s) => s.round);
  const seats = useGameStore((s) => s.seats);
  const ruleOverrides = useGameStore((s) => s.ruleOverrides);
  const nightHistory = useGameStore((s) => s.nightHistory);
  const sheriffState = useGameStore((s) => s.sheriffState);
  const dailyRandomDirection = useGameStore((s) => s.dailyRandomDirection);
  const speakingQueue = useGameStore((s) => s.speakingQueue);
  const currentSpeakerIndex = useGameStore((s) => s.currentSpeakerIndex);
  const speakingMeta = useGameStore((s) => s.speakingMeta);
  const defaultSpeakDurationSec = useGameStore((s) => s.defaultSpeakDurationSec);
  const remainingSeconds = useGameStore((s) => s.remainingSeconds);

  const setDefaultSpeakDuration = useGameStore((s) => s.setDefaultSpeakDuration);
  const generateSpeakingOrder = useGameStore((s) => s.generateSpeakingOrder);
  const nextSpeaker = useGameStore((s) => s.nextSpeaker);
  const prevSpeaker = useGameStore((s) => s.prevSpeaker);
  const adjustSpeakerTime = useGameStore((s) => s.adjustSpeakerTime);
  const resetSpeakingOrder = useGameStore((s) => s.resetSpeakingOrder);

  const [timerRunning, setTimerRunning] = useState(false);
  const [selectedDeadAnchor, setSelectedDeadAnchor] = useState<number | null>(null);
  const [manualStartSeat, setManualStartSeat] = useState<number | null>(null);
  const [manualDirection, setManualDirection] = useState<SpeakingDirection>('clockwise');
  const [manualPresetSec, setManualPresetSec] = useState<number | null>(null);
  const deadlineMsRef = useRef<number | null>(null);
  const chimedRef = useRef(false);

  useEffect(() => {
    if (!timerRunning) {
      deadlineMsRef.current = null;
      return;
    }

    if (deadlineMsRef.current === null) {
      deadlineMsRef.current = Date.now() + useGameStore.getState().remainingSeconds * 1000;
    }

    const syncFromClock = () => {
      const deadline = deadlineMsRef.current;
      if (deadline === null) return;
      const nextRemaining = computeRemainingSeconds(deadline, Date.now());
      const currentRemaining = useGameStore.getState().remainingSeconds;
      if (nextRemaining !== currentRemaining) {
        adjustSpeakerTime(nextRemaining - currentRemaining);
      }
      if (nextRemaining <= 0) {
        deadlineMsRef.current = null;
        setTimerRunning(false);
        if (!chimedRef.current) {
          chimedRef.current = true;
          playSoftTimerChime();
        }
      }
    };

    const id = window.setInterval(syncFromClock, 250);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncFromClock();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [timerRunning, adjustSpeakerTime]);

  const latestNight = useMemo(
    () => nightHistory.find((entry) => entry.round === round) ?? nightHistory[nightHistory.length - 1],
    [nightHistory, round],
  );

  const nightDeadSeats = useMemo(
    () => Array.from(new Set(latestNight?.deaths.map((d) => d.seat) ?? [])).sort((a, b) => a - b),
    [latestNight],
  );

  const deadAnchorChoices = useMemo(() => {
    if (nightDeadSeats.length > 0) return nightDeadSeats;
    return seats.filter((s) => !s.isAlive).map((s) => s.seatNumber);
  }, [nightDeadSeats, seats]);

  const activeSheriffSeat = useMemo(() => {
    if (sheriffState.badgeStatus !== 'active' || sheriffState.sheriffSeat === null) return null;
    const sheriffObj = seats.find((s) => s.seatNumber === sheriffState.sheriffSeat);
    return sheriffObj?.isAlive ? sheriffObj.seatNumber : null;
  }, [sheriffState, seats]);

  const ruleRecommendation = useMemo(
    () =>
      resolveDaySpeakingRule({
        seats,
        nightDeadSeats,
        sheriffSeat: activeSheriffSeat,
        ruleOverrides,
        dailyRandomDirection,
      }),
    [seats, nightDeadSeats, activeSheriffSeat, ruleOverrides, dailyRandomDirection],
  );

  const effectiveDeadAnchor = useMemo(() => {
    if (selectedDeadAnchor !== null && deadAnchorChoices.includes(selectedDeadAnchor)) {
      return selectedDeadAnchor;
    }
    return ruleRecommendation.defaultDeadAnchor ?? deadAnchorChoices[0] ?? null;
  }, [selectedDeadAnchor, deadAnchorChoices, ruleRecommendation.defaultDeadAnchor]);

  const electionActive = isSheriffElectionActive(sheriffState);

  // 無警長／警徽流失時：進入白天發言自動生成預設發言順序（有死者從死者身邊起，平安夜隨機存活者＋隨機方向）
  useEffect(() => {
    if (electionActive || activeSheriffSeat !== null || speakingQueue.length > 0) return;
    if (nightDeadSeats.length > 0 && effectiveDeadAnchor !== null) {
      const autoMode: SpeakingOrderMode =
        dailyRandomDirection === 'clockwise' ? 'dead_left' : 'dead_right';
      generateSpeakingOrder({ mode: autoMode, referenceDeadSeat: effectiveDeadAnchor });
    } else if (seats.some((s) => s.isAlive)) {
      generateSpeakingOrder({ mode: 'random' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [electionActive, activeSheriffSeat]);

  const aliveSeatNumbers = useMemo(
    () => seats.filter((s) => s.isAlive).map((s) => s.seatNumber),
    [seats],
  );
  const allowSheriffDeadSide =
    activeSheriffSeat !== null &&
    nightDeadSeats.length > 0 &&
    Boolean(ruleOverrides.sheriffUseDeadSideOnDeath);
  const showDeadSideButtons = activeSheriffSeat === null || allowSheriffDeadSide;
  const currentSpeakerSeat =
    currentSpeakerIndex < speakingQueue.length ? speakingQueue[currentSpeakerIndex] : null;
  const currentSpeakerObj =
    currentSpeakerSeat !== null ? seats.find((s) => s.seatNumber === currentSpeakerSeat) : undefined;
  const isSpeakingFinished =
    speakingQueue.length > 0 && currentSpeakerIndex >= speakingQueue.length;
  const isCurrentSpeakerSheriff =
    activeSheriffSeat !== null && currentSpeakerSeat === activeSheriffSeat;

  // 切換發言者時重設手動秒數覆蓋，讓警長發言自動高亮 120 秒、一般玩家高亮預設秒數
  useEffect(() => {
    setManualPresetSec(null);
  }, [currentSpeakerSeat]);

  const activePresetSec =
    manualPresetSec ?? (isCurrentSpeakerSheriff ? SHERIFF_SPEAK_DURATION_SEC : defaultSpeakDurationSec);

  const activeManualDirection: SpeakingDirection = speakingMeta?.direction ?? manualDirection;

  const applyManualOrder = (startSeat: number, direction: SpeakingDirection) => {
    if (aliveSeatNumbers.length === 0) return;
    const idx = aliveSeatNumbers.indexOf(startSeat);
    if (idx === -1) return;
    setTimerRunning(false);
    setManualStartSeat(startSeat);
    setManualDirection(direction);
    if (direction === 'clockwise') {
      const prevSeat =
        aliveSeatNumbers[(idx - 1 + aliveSeatNumbers.length) % aliveSeatNumbers.length];
      generateSpeakingOrder({ mode: 'dead_left', referenceDeadSeat: prevSeat });
    } else {
      const nextSeat = aliveSeatNumbers[(idx + 1) % aliveSeatNumbers.length];
      generateSpeakingOrder({ mode: 'dead_right', referenceDeadSeat: nextSeat });
    }
  };

  const handleGenerate = (mode: SpeakingOrderMode) => {
    setTimerRunning(false);
    if (mode === 'random') {
      if (electionActive) {
        const candidateSeats =
          sheriffState.pkCandidates.length > 0
            ? sheriffState.pkCandidates
            : sheriffState.candidates;
        generateSpeakingOrder({ mode: 'random', candidateSeats });
      } else {
        generateSpeakingOrder({ mode: 'random' });
      }
      return;
    }

    if (mode === 'dead_left' || mode === 'dead_right') {
      if (effectiveDeadAnchor === null) return;
      generateSpeakingOrder({ mode, referenceDeadSeat: effectiveDeadAnchor });
      return;
    }

    if (activeSheriffSeat === null) return;
    generateSpeakingOrder({ mode });
  };

  const handleAdjustSpeakerTime = (delta: number) => {
    unlockSharedAudioContext();
    const next = Math.max(0, remainingSeconds + delta);
    if (next > 0) {
      chimedRef.current = false;
    }
    if (timerRunning && deadlineMsRef.current !== null) {
      deadlineMsRef.current = shiftDeadlineMs(deadlineMsRef.current, delta, Date.now());
    }
    adjustSpeakerTime(delta);
  };

  const handleToggleStartPause = () => {
    if (!timerRunning) {
      unlockSharedAudioContext();
      chimedRef.current = false;
      let startSec = remainingSeconds;
      if (remainingSeconds === 0) {
        const resetDuration =
          activeSheriffSeat !== null && currentSpeakerSeat === activeSheriffSeat
            ? SHERIFF_SPEAK_DURATION_SEC
            : defaultSpeakDurationSec;
        adjustSpeakerTime(resetDuration);
        startSec = resetDuration;
      }
      deadlineMsRef.current = Date.now() + startSec * 1000;
      setTimerRunning(true);
    } else {
      deadlineMsRef.current = null;
      setTimerRunning(false);
    }
  };

  return (
    <section className="space-y-3">
      {/* 專業計時器主面盤 */}
      <div className="rounded-lg border border-subtle bg-surface p-4">
        <div className="flex items-center justify-between gap-2 text-[12px] font-semibold tabular-nums text-secondary">
          <span>
            {currentSpeakerSeat !== null
              ? `發言中 ${currentSpeakerIndex + 1} / ${speakingQueue.length}`
              : isSpeakingFinished
                ? `發言完畢 ${speakingQueue.length} / ${speakingQueue.length}`
                : `${formatChineseDay(round)} 發言計時`}
          </span>
          {currentSpeakerSeat !== null &&
            speakingQueue.length > 0 &&
            currentSpeakerIndex === speakingQueue.length - 1 && (
              <span className="shrink-0 rounded-md border border-sheriff-border bg-sheriff-tint px-2 py-0.5 text-[12px] font-semibold leading-4 text-sheriff">
                歸票位
              </span>
            )}
        </div>

        <div className="mt-2 flex items-center gap-3">
          <div
            className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-md border text-[18px] font-semibold tabular-nums transition-colors ${
              currentSpeakerSeat === null
                ? 'border-subtle bg-canvas text-muted'
                : isCurrentSpeakerSheriff
                  ? 'border-selected-sheriff bg-sheriff-tint text-sheriff'
                  : speakingQueue.length > 0 && currentSpeakerIndex === speakingQueue.length - 1
                    ? 'border-sheriff-border bg-sheriff-tint text-sheriff'
                    : 'border-strong bg-elevated text-primary'
            }`}
          >
            {currentSpeakerSeat !== null ? formatSeatNum(currentSpeakerSeat) : '--'}
            {isCurrentSpeakerSheriff && (
              <span className="absolute -right-1 -top-1 rounded-md bg-sheriff px-1 text-[12px] font-semibold leading-4 text-inverse">
                警
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px] font-semibold text-primary">
              {currentSpeakerSeat !== null
                ? currentSpeakerObj?.nickname.trim() || `${formatSeatNum(currentSpeakerSeat)} 號`
                : isSpeakingFinished
                  ? '所有人發言完畢'
                  : '尚未抽取順序'}
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-secondary">
              <span
                className={`inline-block h-1.5 w-1.5 rounded-full ${
                  remainingSeconds === 0 ? 'bg-wolf' : timerRunning ? 'bg-good' : 'bg-muted'
                }`}
              />
              <span>{remainingSeconds === 0 ? '時間到' : timerRunning ? '計時中' : '已暫停'}</span>
            </div>
          </div>

          <div
            className={`shrink-0 font-mono text-[48px] font-bold leading-none tracking-tight tabular-nums transition-colors ${
              remainingSeconds === 0
                ? 'text-wolf'
                : remainingSeconds <= 10
                  ? 'text-sheriff'
                  : timerRunning
                    ? 'text-primary'
                    : 'text-secondary'
            }`}
          >
            {formatTimer(remainingSeconds)}
          </div>
        </div>

        <div className="mt-3 h-0.5 w-full overflow-hidden rounded-sm bg-elevated">
          <div
            className={`h-full transition-[width] duration-1000 ease-linear ${
              remainingSeconds === 0
                ? 'bg-wolf'
                : remainingSeconds <= 10
                  ? 'bg-sheriff'
                  : 'bg-secondary'
            }`}
            style={{
              width: `${activePresetSec > 0 ? Math.min(100, (remainingSeconds / activePresetSec) * 100) : 0}%`,
            }}
          />
        </div>

        {/* 主控制列：-10s / 開始暫停 / +10s */}
        <div className="mt-3 grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => handleAdjustSpeakerTime(-10)}
            aria-label="減少 10 秒"
            className="tap min-h-14 rounded-md border border-subtle bg-canvas text-[14px] font-semibold tabular-nums text-secondary hover:border-strong hover:text-primary"
          >
            -10s
          </button>
          <button
            type="button"
            onClick={handleToggleStartPause}
            className={`tap col-span-2 min-h-14 rounded-md px-2 text-[14px] font-semibold ${
              timerRunning
                ? 'border border-sheriff-border bg-sheriff-tint text-sheriff'
                : 'bg-sheriff text-inverse hover:opacity-90'
            }`}
          >
            {timerRunning ? '暫停' : remainingSeconds === 0 ? '重計' : '開始計時'}
          </button>
          <button
            type="button"
            onClick={() => handleAdjustSpeakerTime(10)}
            aria-label="增加 10 秒"
            className="tap min-h-14 rounded-md border border-subtle bg-canvas text-[14px] font-semibold tabular-nums text-good hover:border-strong"
          >
            +10s
          </button>
        </div>

        <div className="mt-2 grid grid-cols-4 gap-1 rounded-md border border-subtle bg-canvas p-1">
          {TIMER_PRESETS.map((sec) => (
            <button
              key={sec}
              type="button"
              onClick={() => {
                unlockSharedAudioContext();
                setTimerRunning(false);
                setManualPresetSec(sec);
                setDefaultSpeakDuration(sec);
              }}
              className={`tap-cell min-h-11 rounded-md text-[12px] font-semibold tabular-nums ${
                activePresetSec === sec
                  ? 'bg-elevated text-sheriff'
                  : 'text-secondary hover:text-primary'
              }`}
            >
              {sec}秒
            </button>
          ))}
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={speakingQueue.length === 0 || currentSpeakerIndex <= 0}
            onClick={() => {
              unlockSharedAudioContext();
              setTimerRunning(false);
              prevSpeaker();
            }}
            className="tap min-h-12 rounded-md border border-subtle bg-elevated px-3 text-[12px] font-semibold text-secondary hover:border-strong hover:text-primary disabled:cursor-not-allowed disabled:border-subtle disabled:bg-canvas disabled:text-muted disabled:opacity-40"
          >
            ← 上一位
          </button>
          <button
            type="button"
            disabled={
              speakingQueue.length === 0 || currentSpeakerIndex >= speakingQueue.length
            }
            onClick={() => {
              unlockSharedAudioContext();
              setTimerRunning(false);
              nextSpeaker();
            }}
            className={`tap min-h-12 rounded-md border px-3 text-[12px] font-semibold hover:opacity-90 disabled:cursor-not-allowed disabled:border-subtle disabled:bg-canvas disabled:text-muted disabled:opacity-40 ${
              speakingQueue.length > 0 && currentSpeakerIndex === speakingQueue.length - 1
                ? 'border-good-border bg-good-tint text-good'
                : 'border-strong bg-elevated text-primary'
            }`}
          >
            {speakingQueue.length > 0 && currentSpeakerIndex === speakingQueue.length - 1
              ? '完成本輪發言 ✓'
              : '下一位 →'}
          </button>
        </div>
      </div>

      {/* 發言順序抽取 */}
      <div className="space-y-2 border-t border-subtle pt-3">
        <div className="text-[12px] font-semibold text-secondary">發言順序</div>
        {showDeadSideButtons && deadAnchorChoices.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
            <span className="text-secondary">基準死者</span>
            {deadAnchorChoices.map((seatNum) => (
              <button
                key={seatNum}
                type="button"
                onClick={() => setSelectedDeadAnchor(seatNum)}
                className={`tap-cell min-h-11 min-w-11 rounded-md px-2.5 font-semibold tabular-nums ${
                  effectiveDeadAnchor === seatNum
                    ? 'border-selected-sheriff bg-sheriff-tint text-sheriff'
                    : 'border border-subtle bg-surface text-secondary'
                }`}
              >
                {formatSeatNum(seatNum)}
              </button>
            ))}
          </div>
        )}

        {/* 有警長時顯示警左／警右（單死且房規允許時同步顯示死左／死右）；僅目前被選取按鈕亮起高亮鑲框，未選取保持無框極簡樣式 */}
        <div
          className={`grid gap-1.5 ${
            activeSheriffSeat !== null
              ? showDeadSideButtons
                ? 'grid-cols-4'
                : 'grid-cols-2'
              : 'grid-cols-3'
          }`}
        >
          {activeSheriffSeat === null && (
            <button
              type="button"
              onClick={() => handleGenerate('random')}
              className={`tap min-h-11 rounded-md px-1 text-[12px] font-semibold ${
                speakingMeta?.mode === 'random'
                  ? 'border-selected-sheriff bg-sheriff-tint text-sheriff'
                  : 'border border-transparent bg-surface text-secondary hover:bg-elevated hover:text-primary'
              }`}
            >
              隨機抽序
            </button>
          )}
          {activeSheriffSeat !== null && (
            <>
              <button
                type="button"
                onClick={() => handleGenerate('sheriff_left')}
                className={`tap min-h-11 rounded-md px-1 text-[12px] font-semibold ${
                  speakingMeta?.mode === 'sheriff_left'
                    ? 'border-selected-sheriff bg-sheriff-tint text-sheriff'
                    : 'border border-transparent bg-surface text-secondary hover:bg-elevated hover:text-primary'
                }`}
              >
                警左（順時針）
              </button>
              <button
                type="button"
                onClick={() => handleGenerate('sheriff_right')}
                className={`tap min-h-11 rounded-md px-1 text-[12px] font-semibold ${
                  speakingMeta?.mode === 'sheriff_right'
                    ? 'border-selected-sheriff bg-sheriff-tint text-sheriff'
                    : 'border border-transparent bg-surface text-secondary hover:bg-elevated hover:text-primary'
                }`}
              >
                警右（逆時針）
              </button>
            </>
          )}
          {showDeadSideButtons && (
            <>
              <button
                type="button"
                disabled={effectiveDeadAnchor === null}
                onClick={() => handleGenerate('dead_left')}
                className={`tap min-h-11 rounded-md px-1 text-[12px] font-semibold ${
                  effectiveDeadAnchor === null
                    ? 'cursor-not-allowed border border-transparent bg-canvas text-muted opacity-45'
                    : speakingMeta?.mode === 'dead_left'
                      ? 'border-selected-wolf bg-wolf-tint text-wolf'
                      : 'border border-transparent bg-surface text-secondary hover:bg-elevated hover:text-primary'
                }`}
              >
                死左
              </button>
              <button
                type="button"
                disabled={effectiveDeadAnchor === null}
                onClick={() => handleGenerate('dead_right')}
                className={`tap min-h-11 rounded-md px-1 text-[12px] font-semibold ${
                  effectiveDeadAnchor === null
                    ? 'cursor-not-allowed border border-transparent bg-canvas text-muted opacity-45'
                    : speakingMeta?.mode === 'dead_right'
                      ? 'border-selected-wolf bg-wolf-tint text-wolf'
                      : 'border border-transparent bg-surface text-secondary hover:bg-elevated hover:text-primary'
                }`}
              >
                死右
              </button>
            </>
          )}
        </div>

        {/* 無警長時允許法官手動指定起點與方向 */}
        {activeSheriffSeat === null && aliveSeatNumbers.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-subtle bg-surface px-2.5 py-2 text-[12px]">
            <span className="text-secondary">手動起點</span>
            <select
              aria-label="手動指定發言起點座位"
              value={
                manualStartSeat !== null && aliveSeatNumbers.includes(manualStartSeat)
                  ? manualStartSeat
                  : aliveSeatNumbers[0]
              }
              onChange={(e) => {
                const nextStart = Number(e.target.value);
                applyManualOrder(nextStart, activeManualDirection);
              }}
              className="min-h-11 rounded-md border border-subtle bg-canvas px-2 text-base font-semibold tabular-nums text-primary"
            >
              {aliveSeatNumbers.map((sn) => (
                <option key={sn} value={sn}>
                  {formatSeatNum(sn)} 號
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                const start =
                  manualStartSeat !== null && aliveSeatNumbers.includes(manualStartSeat)
                    ? manualStartSeat
                    : aliveSeatNumbers[0];
                applyManualOrder(start, 'clockwise');
              }}
              className={`tap min-h-11 rounded-md px-2.5 font-semibold ${
                activeManualDirection === 'clockwise'
                  ? 'border-selected-sheriff bg-sheriff-tint text-sheriff'
                  : 'border border-transparent bg-canvas text-secondary hover:bg-elevated hover:text-primary'
              }`}
            >
              順時針
            </button>
            <button
              type="button"
              onClick={() => {
                const start =
                  manualStartSeat !== null && aliveSeatNumbers.includes(manualStartSeat)
                    ? manualStartSeat
                    : aliveSeatNumbers[0];
                applyManualOrder(start, 'counterclockwise');
              }}
              className={`tap min-h-11 rounded-md px-2.5 font-semibold ${
                activeManualDirection === 'counterclockwise'
                  ? 'border-selected-sheriff bg-sheriff-tint text-sheriff'
                  : 'border border-transparent bg-canvas text-secondary hover:bg-elevated hover:text-primary'
              }`}
            >
              逆時針
            </button>
          </div>
        )}
      </div>

      {/* 發言佇列 */}
      {speakingQueue.length > 0 && (
        <div className="space-y-1.5 border-t border-subtle pt-2">
          <div className="flex items-center justify-between text-[12px]">
            <span className="font-semibold text-secondary">
              {speakingMeta
                ? `${MODE_LABELS[speakingMeta.mode]} · ${
                    speakingMeta.direction === 'clockwise' ? '順時針' : '逆時針'
                  }`
                : '發言順序'}
            </span>
            <button
              type="button"
              onClick={() => {
                setTimerRunning(false);
                resetSpeakingOrder();
              }}
              className="tap -mr-2 min-h-9 rounded-md px-2 text-[12px] text-muted hover:text-wolf"
            >
              清除
            </button>
          </div>
          <div className="flex flex-wrap gap-1">
            {speakingQueue.map((seatNum, idx) => {
              const isDone = idx < currentSpeakerIndex;
              const isCurrent = idx === currentSpeakerIndex;
              const isLastSpeaker = idx === speakingQueue.length - 1;
              return (
                <span
                  key={`${seatNum}-${idx}`}
                  className={`inline-flex h-8 min-w-9 items-center justify-center gap-1 rounded-md px-2 text-[12px] font-semibold tabular-nums transition-colors ${
                    isCurrent
                      ? 'bg-sheriff text-inverse'
                      : isDone
                        ? 'border border-subtle bg-canvas text-muted line-through'
                        : isLastSpeaker
                          ? 'border border-sheriff-border bg-sheriff-tint text-sheriff'
                          : 'border border-subtle bg-surface text-primary'
                  }`}
                >
                  <span>{formatSeatNum(seatNum)}</span>
                  {isLastSpeaker && (
                    <span
                      className={`text-[12px] font-semibold ${
                        isCurrent ? 'text-inverse' : 'text-sheriff'
                      }`}
                    >
                      歸票位
                    </span>
                  )}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
