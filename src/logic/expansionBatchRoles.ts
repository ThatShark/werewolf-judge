import { isSeatEffectiveWolf } from './factionHelpers';
import type {
  CombatRuntimeState,
  ExpansionBatchRuntimeState,
  PlayerSeat,
  SirenWindDirection,
  SniperHunterNightRoll,
} from './types';

export function createInitialExpansionBatchState(): ExpansionBatchRuntimeState {
  return {
    awakenedGuardLastProtectedSeat: null,
    awakenedGuardActiveProtectedSeat: null,
    awakenedGuardUsedRound: null,
    awakenedWhiteWolfKingUsed: false,
    awakenedKnightDueledSeats: [],
    awakenedKnightUsed: false,
    awakenedKnightInChain: false,
    assassinWhiteWolfKingLostSkill: false,
    vortexVoteUsed: false,
    venomMarkedSeats: [],
    sniperHunterCurrentRoll: null,
    sirenLastWind: null,
    sirenFrozenWind: null,
    captainLastBoardedSeat: null,
    lastAnnouncedWind: null,
  };
}

// ============================================================================
// 1. 覺醒守衛（awakened_guard）
// ============================================================================

export function canAwakenedGuardProtectNight(
  seats: PlayerSeat[],
  state: ExpansionBatchRuntimeState,
  targetSeat: number | null,
): { ok: boolean; reason?: string } {
  const guard = seats.find((s) => s.roleId === 'awakened_guard' && s.isAlive);
  if (!guard) return { ok: false, reason: '已出局' };
  if (targetSeat === null) return { ok: true };
  const target = seats.find((s) => s.seatNumber === targetSeat);
  if (!target || !target.isAlive) return { ok: false, reason: '目標已死' };
  if (state.awakenedGuardLastProtectedSeat === targetSeat) {
    return { ok: false, reason: '不可連守' };
  }
  return { ok: true };
}

export function canAwakenedGuardProtectDay(
  seats: PlayerSeat[],
  state: ExpansionBatchRuntimeState,
  round: number,
  targetSeat: number,
): { ok: boolean; reason?: string } {
  const guard = seats.find((s) => s.roleId === 'awakened_guard' && s.isAlive);
  if (!guard) return { ok: false, reason: '覺醒守衛已出局' };
  if (state.awakenedGuardUsedRound === round) {
    return { ok: false, reason: '本日已使用過覺醒守護' };
  }
  const target = seats.find((s) => s.seatNumber === targetSeat);
  if (!target || !target.isAlive) return { ok: false, reason: '目標已出局' };
  if (state.awakenedGuardLastProtectedSeat === targetSeat) {
    return { ok: false, reason: '不可連守' };
  }
  return { ok: true };
}

// ============================================================================
// 2. 刺客白狼王（assassin_white_wolf_king）
// ============================================================================

export function canAssassinWhiteWolfKingAct(
  seats: PlayerSeat[],
  state: ExpansionBatchRuntimeState,
  targetSeat: number | null,
  guessedRoleId: string | null,
): { ok: boolean; reason?: string } {
  const assassin = seats.find((s) => s.roleId === 'assassin_white_wolf_king' && s.isAlive);
  if (!assassin) return { ok: false, reason: '已出局' };
  if (state.assassinWhiteWolfKingLostSkill) {
    return { ok: false, reason: '技能已失效' };
  }
  if (targetSeat === null) return { ok: true };
  const target = seats.find((s) => s.seatNumber === targetSeat);
  if (!target || !target.isAlive) return { ok: false, reason: '目標已死' };
  if (!guessedRoleId) return { ok: false, reason: '請選身分' };
  return { ok: true };
}

// ============================================================================
// 3. 百步獵人（sniper_hunter）
// ============================================================================

export function rollSniperHunterCandidates(
  seats: PlayerSeat[],
  round: number,
  rng: () => number = Math.random,
): SniperHunterNightRoll | null {
  if (round < 2) return null;
  const hunter = seats.find((s) => s.roleId === 'sniper_hunter' && s.isAlive);
  if (!hunter) return null;

  const aliveWolves = seats.filter((s) => s.isAlive && isSeatEffectiveWolf(s));
  if (aliveWolves.length === 0) return null;

  const targetWolf = aliveWolves[Math.floor(rng() * aliveWolves.length) % aliveWolves.length];
  const othersPool = seats
    .filter(
      (s) =>
        s.isAlive &&
        s.seatNumber !== hunter.seatNumber &&
        s.seatNumber !== targetWolf.seatNumber,
    )
    .map((s) => s.seatNumber);

  // Fisher-Yates 洗牌選出至多 3 位其他存活玩家
  const shuffled = [...othersPool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1)) % (i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const pickedOthers = shuffled.slice(0, 3);
  const candidateSeats = [targetWolf.seatNumber, ...pickedOthers].sort((a, b) => a - b);

  return {
    round,
    targetWolfSeat: targetWolf.seatNumber,
    candidateSeats,
  };
}

/** 取得目標狼人左右最近存活相鄰玩家（不含目標狼人自己） */
export function getSniperHunterAdjacentVictims(
  seats: PlayerSeat[],
  targetWolfSeat: number,
): number[] {
  const aliveSorted = seats
    .filter((s) => s.isAlive)
    .map((s) => s.seatNumber)
    .sort((a, b) => a - b);
  const idx = aliveSorted.indexOf(targetWolfSeat);
  if (idx === -1 || aliveSorted.length <= 1) return [];
  const left = aliveSorted[(idx - 1 + aliveSorted.length) % aliveSorted.length];
  const right = aliveSorted[(idx + 1) % aliveSorted.length];
  return Array.from(new Set([left, right])).filter((n) => n !== targetWolfSeat);
}

// ============================================================================
// 4. 海妖（siren）與船長（captain）
// ============================================================================

export function getSirenWindLabel(wind: SirenWindDirection | null | undefined): string {
  switch (wind) {
    case 'clockwise':
      return '順風';
    case 'counterclockwise':
      return '逆風';
    case 'calm':
      return '無風';
    default:
      return '未選擇';
  }
}

export function canSirenChooseWind(
  seats: PlayerSeat[],
  state: ExpansionBatchRuntimeState,
  wind: SirenWindDirection | null,
): { ok: boolean; reason?: string } {
  const siren = seats.find((s) => s.roleId === 'siren' && s.isAlive);
  if (!siren) return { ok: false, reason: '海妖已出局' };
  if (!wind) return { ok: false, reason: '必選風向' };
  if (state.sirenLastWind === wind) {
    return { ok: false, reason: '不可選同風' };
  }
  return { ok: true };
}

export function getEffectiveSirenWind(
  seats: PlayerSeat[],
  state: ExpansionBatchRuntimeState,
  draftWind?: SirenWindDirection | null,
): SirenWindDirection | null {
  const hasSiren = seats.some((s) => s.roleId === 'siren');
  if (!hasSiren) return null;
  const aliveSiren = seats.find((s) => s.roleId === 'siren' && s.isAlive);
  if (aliveSiren) {
    return draftWind ?? state.sirenLastWind ?? 'calm';
  }
  return state.sirenFrozenWind ?? state.sirenLastWind ?? 'calm';
}

export function canCaptainBoard(
  seats: PlayerSeat[],
  state: ExpansionBatchRuntimeState,
  round: number,
  targetSeat: number | null,
): { ok: boolean; reason?: string } {
  if (round < 2) return { ok: false, reason: '次夜起啟用' };
  const captain = seats.find((s) => s.roleId === 'captain' && s.isAlive);
  if (!captain) return { ok: false, reason: '已出局' };
  if (targetSeat === null) return { ok: false, reason: '必選上船' };
  const target = seats.find((s) => s.seatNumber === targetSeat);
  if (!target || !target.isAlive) return { ok: false, reason: '目標已死' };
  if (state.captainLastBoardedSeat === targetSeat) {
    return { ok: false, reason: '不可連選' };
  }
  return { ok: true };
}

/** 依存活玩家環狀座位取得順／逆時針相鄰座位 */
export function getAdjacentAliveSeat(
  aliveSortedSeats: number[],
  seatNumber: number,
  direction: 'clockwise' | 'counterclockwise',
): number {
  const idx = aliveSortedSeats.indexOf(seatNumber);
  if (idx === -1 || aliveSortedSeats.length <= 1) return seatNumber;
  if (direction === 'clockwise') {
    return aliveSortedSeats[(idx + 1) % aliveSortedSeats.length];
  }
  return aliveSortedSeats[(idx - 1 + aliveSortedSeats.length) % aliveSortedSeats.length];
}

/**
 * 套用海妖風向偏移：
 * - 無風：不變
 * - 船上玩家（boardedSeat）：不受起風偏移影響，維持自己
 * - 其餘玩家：
 *   - 順風 → 視為順時針相鄰存活玩家
 *   - 逆風 → 視為逆時針相鄰存活玩家
 */
export function shiftSeatBySirenWind(
  seatNumber: number | null,
  wind: SirenWindDirection | null,
  aliveSortedSeats: number[],
  boardedSeat: number | null,
): number | null {
  if (seatNumber === null || !wind || wind === 'calm') return seatNumber;
  if (boardedSeat !== null && seatNumber === boardedSeat) return seatNumber;
  return getAdjacentAliveSeat(aliveSortedSeats, seatNumber, wind);
}

/**
 * 計算因船長上船而在有風夜晚被溺死的玩家：
 * 「若當晚有風，因起風而被視為船上玩家的另一名玩家會被溺死。」
 * （即：順風時，船上玩家的逆時針鄰居會被視為船上玩家 → 該逆時針鄰居溺死；
 *   逆風時，船上玩家的順時針鄰居會被視為船上玩家 → 該順時針鄰居溺死。
 *   海妖與船長免疫溺死。）
 */
export function getDrownedSeatByCaptain(
  seats: PlayerSeat[],
  wind: SirenWindDirection | null,
  boardedSeat: number | null,
): number | null {
  if (!wind || wind === 'calm' || boardedSeat === null) return null;
  const aliveSorted = seats
    .filter((s) => s.isAlive)
    .map((s) => s.seatNumber)
    .sort((a, b) => a - b);
  if (aliveSorted.length <= 1 || !aliveSorted.includes(boardedSeat)) return null;

  // 找哪位玩家經過 wind 偏移後會落到 boardedSeat
  const victimSeat =
    wind === 'clockwise'
      ? getAdjacentAliveSeat(aliveSorted, boardedSeat, 'counterclockwise')
      : getAdjacentAliveSeat(aliveSorted, boardedSeat, 'clockwise');
  if (victimSeat === boardedSeat) return null;

  const victim = seats.find((s) => s.seatNumber === victimSeat);
  if (!victim || !victim.isAlive) return null;
  if (victim.roleId === 'siren' || victim.roleId === 'captain') return null;
  return victimSeat;
}

// ============================================================================
// 5. 覺醒白狼王誘導自爆（awakened_white_wolf_king）
// ============================================================================

export interface AwakenedWhiteWolfKingInduceResult {
  seats: PlayerSeat[];
  eliminatedSeats: number[];
  expansionBatchState: ExpansionBatchRuntimeState;
  summary: string;
}

export function resolveAwakenedWhiteWolfKingInduce(
  seats: PlayerSeat[],
  state: ExpansionBatchRuntimeState,
  inducedSeat: number,
  dragTargetSeat: number | null,
): AwakenedWhiteWolfKingInduceResult {
  const actor = seats.find((s) => s.roleId === 'awakened_white_wolf_king' && s.isAlive);
  if (!actor) throw new Error('覺醒白狼王已出局，無法發動誘導技能');
  if (state.awakenedWhiteWolfKingUsed) throw new Error('覺醒白狼王本局已使用過誘導技能');

  const induced = seats.find((s) => s.seatNumber === inducedSeat && s.isAlive);
  if (!induced) throw new Error('被誘導目標必須為存活玩家');

  if (dragTargetSeat !== null) {
    if (dragTargetSeat === inducedSeat) throw new Error('不可選擇自己作為帶走目標');
    const drag = seats.find((s) => s.seatNumber === dragTargetSeat && s.isAlive);
    if (!drag) throw new Error('帶走目標必須為存活玩家');
  }

  const protectedSeat = state.awakenedGuardActiveProtectedSeat;
  const eliminatedSeats: number[] = [];

  const nextSeats = seats.map((s) => {
    if (s.seatNumber === inducedSeat && protectedSeat !== inducedSeat) {
      eliminatedSeats.push(s.seatNumber);
      return { ...s, isAlive: false, deathReason: 'awakened_white_wolf_king_induce' as const };
    }
    if (
      dragTargetSeat !== null &&
      s.seatNumber === dragTargetSeat &&
      protectedSeat !== dragTargetSeat
    ) {
      eliminatedSeats.push(s.seatNumber);
      return { ...s, isAlive: false, deathReason: 'awakened_white_wolf_king_induce' as const };
    }
    return s;
  });

  const nextState: ExpansionBatchRuntimeState = {
    ...state,
    awakenedWhiteWolfKingUsed: true,
  };

  const parts: string[] = [];
  if (protectedSeat === inducedSeat) {
    parts.push(`${inducedSeat} 號受覺醒守衛守護免於誘導出局`);
  } else {
    parts.push(`${inducedSeat} 號被誘導自爆出局`);
  }
  if (dragTargetSeat !== null) {
    if (protectedSeat === dragTargetSeat) {
      parts.push(`帶走的 ${dragTargetSeat} 號受覺醒守衛守護免死`);
    } else {
      parts.push(`並帶走 ${dragTargetSeat} 號一併出局`);
    }
  }
  const summary = `覺醒白狼王發動誘導：${parts.join('，')}（雙方皆有遺言並入夜）`;

  return {
    seats: nextSeats,
    eliminatedSeats,
    expansionBatchState: nextState,
    summary,
  };
}

// ============================================================================
// 6. 覺醒騎士白天連決（awakened_knight）
// ============================================================================

export interface AwakenedKnightDuelResult {
  seats: PlayerSeat[];
  targetIsWolf: boolean;
  canContinueDuel: boolean;
  shouldEnterNightImmediately: boolean;
  eliminatedSeats: number[];
  expansionBatchState: ExpansionBatchRuntimeState;
  combatState?: CombatRuntimeState;
  summary: string;
}

export function resolveAwakenedKnightDuel(
  seats: PlayerSeat[],
  state: ExpansionBatchRuntimeState,
  targetSeat: number,
  combatState?: CombatRuntimeState,
): AwakenedKnightDuelResult {
  const knight = seats.find((s) => s.roleId === 'awakened_knight' && s.isAlive);
  if (!knight) throw new Error('覺醒騎士已出局，無法決鬥');
  if (state.awakenedKnightUsed && !state.awakenedKnightInChain) {
    throw new Error('覺醒騎士已失去決鬥機會');
  }
  if (targetSeat === knight.seatNumber) throw new Error('覺醒騎士不可決鬥自己');
  if (state.awakenedKnightDueledSeats.includes(targetSeat)) {
    throw new Error('每位玩家只能被決鬥一次');
  }
  const target = seats.find((s) => s.seatNumber === targetSeat && s.isAlive);
  if (!target) throw new Error('目標必須為存活玩家');

  const protectedSeat = state.awakenedGuardActiveProtectedSeat;
  const targetIsWolf = isSeatEffectiveWolf(target);
  const nextDueledSeats = [...state.awakenedKnightDueledSeats, targetSeat];
  const eliminatedSeats: number[] = [];
  let nextCombatState = combatState ? { ...combatState } : undefined;
  let nextSeats = seats.map((s) => ({ ...s }));

  if (targetIsWolf) {
    // 命中狼人
    if (protectedSeat === targetSeat) {
      // Q&A 2 & 3：覺醒守衛盾狼人／覺醒狼美人 → 不出局、不觸發魅惑，騎士可選擇是否繼續決鬥
      const nextState: ExpansionBatchRuntimeState = {
        ...state,
        awakenedKnightDueledSeats: nextDueledSeats,
        awakenedKnightUsed: true,
        awakenedKnightInChain: true,
      };
      return {
        seats: nextSeats,
        targetIsWolf: true,
        canContinueDuel: true,
        shouldEnterNightImmediately: false,
        eliminatedSeats: [],
        expansionBatchState: nextState,
        combatState: nextCombatState,
        summary: `覺醒騎士（${knight.seatNumber} 號）決鬥 ${targetSeat} 號（狼人），但目標受覺醒守衛守護免死，可選擇繼續決鬥或結束入夜`,
      };
    }

    // 覺醒狼美人被決鬥：無需翻牌，由魅惑對象代替死亡
    if (
      target.roleId === 'awakened_wolf_beauty' &&
      nextCombatState &&
      !nextCombatState.awakenedWolfBeautySubstituteUsed &&
      nextCombatState.awakenedWolfBeautyActiveCharmSeat !== null
    ) {
      const subSeat = nextCombatState.awakenedWolfBeautyActiveCharmSeat;
      if (protectedSeat !== subSeat) {
        nextSeats = nextSeats.map((s) =>
          s.seatNumber === subSeat && s.isAlive
            ? { ...s, isAlive: false, deathReason: 'awakened_wolf_beauty_substitute' as const }
            : s,
        );
        if (seats.some((s) => s.seatNumber === subSeat && s.isAlive)) {
          eliminatedSeats.push(subSeat);
        }
      }
      nextCombatState = {
        ...nextCombatState,
        awakenedWolfBeautySubstituteUsed: true,
        awakenedWolfBeautyActiveCharmSeat: null,
      };
      const nextState: ExpansionBatchRuntimeState = {
        ...state,
        awakenedKnightDueledSeats: nextDueledSeats,
        awakenedKnightUsed: true,
        awakenedKnightInChain: true,
      };
      return {
        seats: nextSeats,
        targetIsWolf: true,
        canContinueDuel: true,
        shouldEnterNightImmediately: false,
        eliminatedSeats,
        expansionBatchState: nextState,
        combatState: nextCombatState,
        summary: `覺醒騎士（${knight.seatNumber} 號）決鬥 ${targetSeat} 號命中，觸發覺醒狼美人替死由 ${subSeat} 號代替出局（無需翻牌），可選擇繼續決鬥或結束入夜`,
      };
    }

    // 一般狼人直接出局
    nextSeats = nextSeats.map((s) =>
      s.seatNumber === targetSeat
        ? { ...s, isAlive: false, deathReason: 'awakened_knight_duel' as const }
        : s,
    );
    eliminatedSeats.push(targetSeat);
    const nextState: ExpansionBatchRuntimeState = {
      ...state,
      awakenedKnightDueledSeats: nextDueledSeats,
      awakenedKnightUsed: true,
      awakenedKnightInChain: true,
    };
    return {
      seats: nextSeats,
      targetIsWolf: true,
      canContinueDuel: true,
      shouldEnterNightImmediately: false,
      eliminatedSeats,
      expansionBatchState: nextState,
      combatState: nextCombatState,
      summary: `覺醒騎士（${knight.seatNumber} 號）決鬥 ${targetSeat} 號命中狼人，${targetSeat} 號出局，可選擇繼續決鬥或結束入夜`,
    };
  }

  // 決鬥到好人
  const knightShielded = protectedSeat === knight.seatNumber;
  const targetShielded = protectedSeat === targetSeat;

  nextSeats = nextSeats.map((s) => {
    if (s.seatNumber === knight.seatNumber && !knightShielded) {
      eliminatedSeats.push(s.seatNumber);
      return { ...s, isAlive: false, deathReason: 'awakened_knight_duel_fail' as const };
    }
    if (s.seatNumber === targetSeat && !targetShielded) {
      eliminatedSeats.push(s.seatNumber);
      return { ...s, isAlive: false, deathReason: 'awakened_knight_duel' as const };
    }
    return s;
  });

  const nextState: ExpansionBatchRuntimeState = {
    ...state,
    awakenedKnightDueledSeats: nextDueledSeats,
    awakenedKnightUsed: true,
    awakenedKnightInChain: false,
  };

  if (knightShielded) {
    // Q&A 1：覺醒守衛盾覺醒騎士，決鬥到好人 → 騎士不出局但失去決鬥機會，被決鬥好人發表遺言，然後進入夜晚
    return {
      seats: nextSeats,
      targetIsWolf: false,
      canContinueDuel: false,
      shouldEnterNightImmediately: true,
      eliminatedSeats,
      expansionBatchState: nextState,
      combatState: nextCombatState,
      summary: `覺醒騎士（${knight.seatNumber} 號）決鬥 ${targetSeat} 號（好人），騎士受覺醒守衛守護免死但失去決鬥機會，${targetSeat} 號出局發表遺言並入夜`,
    };
  }

  return {
    seats: nextSeats,
    targetIsWolf: false,
    canContinueDuel: false,
    shouldEnterNightImmediately: false,
    eliminatedSeats,
    expansionBatchState: nextState,
    combatState: nextCombatState,
    summary: `覺醒騎士（${knight.seatNumber} 號）決鬥 ${targetSeat} 號（好人），雙方出局發表遺言並繼續白天發言`,
  };
}

// ============================================================================
// 7. 漩渦平民投票轉換（vortex_villager）
// ============================================================================

/**
 * 開啟漩渦投票時，將所有具投票權的好人投票統一跟隨漩渦平民的選擇；狼人投票不受影響。
 */
export function applyVortexVoteOverride(
  seats: PlayerSeat[],
  rawVotes: Record<number, number | null>,
  vortexTargetSeat: number | null,
): Record<number, number | null> {
  const nextVotes: Record<number, number | null> = { ...rawVotes };
  for (const seat of seats) {
    if (!seat.isAlive) continue;
    if (seat.statuses.idiotRevealed || seat.statuses.petrified) continue;
    if (!isSeatEffectiveWolf(seat)) {
      nextVotes[seat.seatNumber] = vortexTargetSeat;
    }
  }
  return nextVotes;
}
