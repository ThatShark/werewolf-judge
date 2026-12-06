import { useEffect, useRef, useState } from 'react';
import { unlockSharedAudioContext } from '../../audio/sharedAudioContext';
import { playSoftTimerChime } from '../../audio/timerChime';
import { computeRemainingSeconds, shiftDeadlineMs } from '../../utils/countdownMath';

interface InlineCountdownTimerProps {
  title: string;
  initialSeconds?: number;
  presets?: readonly number[];
  /** 當前發言者標示（選填，例如「04 號（第 1 / 3 位）」） */
  currentSpeakerLabel?: string;
  canPrev?: boolean;
  canNext?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
}

function formatSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function InlineCountdownTimer({
  title,
  initialSeconds = 90,
  presets = [60, 90, 120, 150],
  currentSpeakerLabel,
  canPrev = false,
  canNext = false,
  onPrev,
  onNext,
}: InlineCountdownTimerProps) {
  const [duration, setDuration] = useState(initialSeconds);
  const [remaining, setRemaining] = useState(initialSeconds);
  const [running, setRunning] = useState(false);
  const chimedRef = useRef(false);
  const deadlineMsRef = useRef<number | null>(null);

  useEffect(() => {
    if (!running) {
      deadlineMsRef.current = null;
      return;
    }

    if (deadlineMsRef.current === null) {
      deadlineMsRef.current = Date.now() + remaining * 1000;
    }

    const syncFromClock = () => {
      const deadline = deadlineMsRef.current;
      if (deadline === null) return;
      const nextRemaining = computeRemainingSeconds(deadline, Date.now());
      setRemaining(nextRemaining);
      if (nextRemaining <= 0) {
        deadlineMsRef.current = null;
        setRunning(false);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  const handleToggle = () => {
    if (!running) {
      unlockSharedAudioContext();
      chimedRef.current = false;
      const startSec = remaining === 0 ? duration : remaining;
      if (remaining === 0) {
        setRemaining(duration);
      }
      deadlineMsRef.current = Date.now() + startSec * 1000;
      setRunning(true);
    } else {
      deadlineMsRef.current = null;
      setRunning(false);
    }
  };

  const handleAdjust = (delta: number) => {
    unlockSharedAudioContext();
    if (running && deadlineMsRef.current !== null) {
      deadlineMsRef.current = shiftDeadlineMs(deadlineMsRef.current, delta, Date.now());
    }
    setRemaining((prev) => {
      const next = Math.max(0, prev + delta);
      if (next > 0) chimedRef.current = false;
      return next;
    });
  };

  const handleSelectPreset = (sec: number) => {
    unlockSharedAudioContext();
    deadlineMsRef.current = null;
    setRunning(false);
    setDuration(sec);
    setRemaining(sec);
    chimedRef.current = false;
  };

  const resetTimer = () => {
    unlockSharedAudioContext();
    deadlineMsRef.current = null;
    setRunning(false);
    setRemaining(duration);
    chimedRef.current = false;
  };

  return (
    <div className="rounded-lg border border-subtle bg-surface p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[12px] font-semibold text-secondary">{title}</div>
          {currentSpeakerLabel && (
            <div className="mt-0.5 truncate text-[14px] font-semibold tabular-nums text-primary">
              {currentSpeakerLabel}
            </div>
          )}
          <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-secondary">
            <span
              className={`inline-block h-1.5 w-1.5 rounded-full ${
                remaining === 0 ? 'bg-wolf' : running ? 'bg-good' : 'bg-muted'
              }`}
            />
            <span>{remaining === 0 ? '時間到' : running ? '計時中' : '已暫停'}</span>
          </div>
        </div>
        <div
          className={`shrink-0 font-mono text-[48px] font-bold leading-none tracking-tight tabular-nums transition-colors ${
            remaining === 0
              ? 'text-wolf'
              : remaining <= 10
                ? 'text-sheriff'
                : running
                  ? 'text-primary'
                  : 'text-secondary'
          }`}
        >
          {formatSec(remaining)}
        </div>
      </div>

      <div className="h-0.5 w-full overflow-hidden rounded-sm bg-elevated">
        <div
          className={`h-full transition-[width] duration-1000 ease-linear ${remaining === 0 ? 'bg-wolf' : remaining <= 10 ? 'bg-sheriff' : 'bg-secondary'}`}
          style={{ width: `${duration > 0 ? Math.min(100, (remaining / duration) * 100) : 0}%` }}
        />
      </div>

      <div className="grid grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => handleAdjust(-10)}
          className="tap min-h-14 rounded-md border border-subtle bg-canvas text-[14px] font-semibold tabular-nums text-secondary hover:border-strong hover:text-primary"
        >
          -10s
        </button>
        <button
          type="button"
          onClick={handleToggle}
          className={`tap col-span-2 min-h-14 rounded-md px-2 text-[14px] font-semibold ${
            running
              ? 'border border-sheriff-border bg-sheriff-tint text-sheriff'
              : 'bg-sheriff text-inverse hover:opacity-90'
          }`}
        >
          {running ? '暫停' : remaining === 0 ? '重計' : '開始計時'}
        </button>
        <button
          type="button"
          onClick={() => handleAdjust(10)}
          className="tap min-h-14 rounded-md border border-subtle bg-canvas text-[14px] font-semibold tabular-nums text-good hover:border-strong"
        >
          +10s
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        <div className="flex flex-1 gap-1 rounded-md border border-subtle bg-canvas p-1">
          {presets.map((sec) => (
            <button
              key={sec}
              type="button"
              onClick={() => handleSelectPreset(sec)}
              className={`tap-cell min-h-11 flex-1 rounded-md text-[12px] font-semibold tabular-nums ${
                duration === sec
                  ? 'bg-elevated text-sheriff'
                  : 'text-secondary hover:text-primary'
              }`}
            >
              {sec}秒
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={resetTimer}
          className="tap min-h-11 shrink-0 rounded-md border border-subtle bg-canvas px-3 text-[12px] font-medium text-secondary hover:border-strong hover:text-primary"
        >
          重設
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 border-t border-subtle pt-2">
        <button
          type="button"
          disabled={!onPrev || !canPrev}
          onClick={() => {
            if (!onPrev) return;
            resetTimer();
            onPrev();
          }}
          className="tap min-h-12 rounded-md border border-subtle bg-elevated px-3 text-[12px] font-semibold text-secondary hover:border-strong hover:text-primary disabled:cursor-not-allowed disabled:border-subtle disabled:bg-canvas disabled:text-muted disabled:opacity-40"
        >
          ← 上一位
        </button>
        <button
          type="button"
          disabled={!onNext || !canNext}
          onClick={() => {
            if (!onNext) return;
            resetTimer();
            onNext();
          }}
          className="tap min-h-12 rounded-md border border-strong bg-elevated px-3 text-[12px] font-semibold text-primary hover:opacity-90 disabled:cursor-not-allowed disabled:border-subtle disabled:bg-canvas disabled:text-muted disabled:opacity-40"
        >
          下一位 →
        </button>
      </div>
    </div>
  );
}
