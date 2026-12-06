import { ensureSharedAudioContextRunning } from './sharedAudioContext';

/**
 * 使用全站共用 Web Audio API 合成清晰雙音提示音（倒數計時歸零時自動播放）。
 * 播放前先 await 喚醒因閒置休眠之 AudioContext，確保 Android Chrome 倒數數十秒後歸零仍可正常發聲。
 * 零外部音檔依賴，於離線與測試環境中安全降級為靜音。
 */
export function playSoftTimerChime(): void {
  if (typeof window === 'undefined') return;

  void (async () => {
    const ctx = await ensureSharedAudioContextRunning();
    if (!ctx) return;

    try {
      const now = ctx.currentTime + 0.02;

      const playTone = (
        freq: number,
        startOffset: number,
        duration: number,
        peakGain: number,
      ) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        // triangle 波形於手機揚聲器上較純 sine 更具穿透力且不刺耳
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(0.0001, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + duration + 0.03);
      };

      // 清晰雙音提示鐘聲（A5 -> E6），確保手機外放清晰可聞
      playTone(880, 0, 0.4, 0.36);
      playTone(1318.5, 0.24, 0.6, 0.32);
    } catch {
      // 忽略自動播放政策或無音效裝置環境錯誤
    }
  })();
}
