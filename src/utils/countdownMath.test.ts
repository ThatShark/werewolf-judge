import { describe, expect, it } from 'vitest';
import { computeRemainingSeconds, shiftDeadlineMs } from './countdownMath';

describe('countdownMath（時間戳差值防漂移）', () => {
  it('精準計算剩餘秒數並於超過截止時間時歸零', () => {
    const start = 1_000_000;
    const deadline = start + 90_000;

    expect(computeRemainingSeconds(deadline, start)).toBe(90);
    expect(computeRemainingSeconds(deadline, start + 1)).toBe(90);
    expect(computeRemainingSeconds(deadline, start + 1_000)).toBe(89);
    // 模擬手機切背景 45.2 秒後回來：不因 setInterval 降頻而停在 88 秒
    expect(computeRemainingSeconds(deadline, start + 45_200)).toBe(45);
    expect(computeRemainingSeconds(deadline, deadline)).toBe(0);
    expect(computeRemainingSeconds(deadline, deadline + 12_345)).toBe(0);
  });

  it('進行中加減秒數時同步平移截止時間且不低於當前時間', () => {
    const now = 2_000_000;
    const deadline = now + 15_000;

    expect(shiftDeadlineMs(deadline, 10, now)).toBe(now + 25_000);
    expect(shiftDeadlineMs(deadline, -10, now)).toBe(now + 5_000);
    // 扣超過剩餘秒數時應鎖定在 now（對應剩餘 0 秒）
    expect(shiftDeadlineMs(deadline, -30, now)).toBe(now);
    expect(computeRemainingSeconds(shiftDeadlineMs(deadline, -30, now), now)).toBe(0);
  });
});
