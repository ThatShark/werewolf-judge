/**
 * 全站共用的單一 Web Audio AudioContext 管理器。
 * 避免 iOS Safari 多組 AudioContext 互搶 AVAudioSession、計時器回呼無手勢靜音，
 * 並自動監聽 statechange / visibilitychange 於 suspended 或 interrupted 狀態下喚醒。
 */

type ExtendedAudioContextState = AudioContextState | 'interrupted';

let sharedCtx: AudioContext | null = null;
let listenersBound = false;

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return ctor ?? null;
}

function tryResume(ctx: AudioContext): void {
  const state = ctx.state as ExtendedAudioContextState;
  if (state === 'suspended' || state === 'interrupted') {
    void ctx.resume().catch(() => {
      // 忽略尚未解鎖自動播放時的異常
    });
  }
}

function bindResumeListeners(ctx: AudioContext): void {
  if (listenersBound || typeof document === 'undefined') return;
  listenersBound = true;

  ctx.addEventListener?.('statechange', () => {
    const state = ctx.state as ExtendedAudioContextState;
    if (state === 'interrupted' && document.visibilityState === 'visible') {
      tryResume(ctx);
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && sharedCtx) {
      tryResume(sharedCtx);
    }
  });
}

export function getSharedAudioContext(): AudioContext | null {
  const AudioCtx = getAudioContextCtor();
  if (!AudioCtx) return null;

  if (!sharedCtx || sharedCtx.state === 'closed') {
    try {
      sharedCtx = new AudioCtx();
      listenersBound = false;
      bindResumeListeners(sharedCtx);
    } catch {
      return null;
    }
  }
  return sharedCtx;
}

export function resumeSharedAudioContext(): AudioContext | null {
  const ctx = getSharedAudioContext();
  if (!ctx) return null;
  tryResume(ctx);
  return ctx;
}

/**
 * 於使用者手勢事件（點擊開始計時、切換發言者、重設等）內同步呼叫：
 * 除呼叫 ctx.resume() 外，亦播放極短（1 sample）靜音緩衝區以喚醒 Android Chrome / iOS Safari 音訊管線。
 */
export function unlockSharedAudioContext(): AudioContext | null {
  const ctx = getSharedAudioContext();
  if (!ctx) return null;
  tryResume(ctx);
  try {
    if (typeof ctx.createBuffer === 'function' && typeof ctx.createBufferSource === 'function') {
      const silentBuffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = silentBuffer;
      source.connect(ctx.destination);
      source.start(0);
    }
  } catch {
    // 測試環境或不支援 BufferSource 時安全降級
  }
  return ctx;
}

/**
 * 播放音效前確保 AudioContext 已從 suspended / interrupted 狀態喚醒（特別針對 Android Chrome 倒數閒置休眠）。
 */
export async function ensureSharedAudioContextRunning(): Promise<AudioContext | null> {
  const ctx = getSharedAudioContext();
  if (!ctx) return null;
  const state = ctx.state as ExtendedAudioContextState;
  if (state === 'suspended' || state === 'interrupted') {
    try {
      await ctx.resume();
    } catch {
      // 忽略自動播放政策拒絕
    }
  }
  return ctx;
}
