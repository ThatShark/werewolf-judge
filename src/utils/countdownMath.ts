/**
 * 以時間戳差值計算倒數剩餘秒數，避免手機切換背景或瀏覽器降頻造成 setInterval 漂移。
 */
export function computeRemainingSeconds(deadlineMs: number, nowMs: number = Date.now()): number {
  const diffMs = deadlineMs - nowMs;
  if (diffMs <= 0) return 0;
  return Math.ceil(diffMs / 1000);
}

/**
 * 在倒數進行中增減秒數時，同步平移目標截止時間戳（不低於當前時間）。
 */
export function shiftDeadlineMs(
  deadlineMs: number,
  deltaSeconds: number,
  nowMs: number = Date.now(),
): number {
  return Math.max(nowMs, deadlineMs + deltaSeconds * 1000);
}
