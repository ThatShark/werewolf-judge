import { createInitialSheriffState } from './setup';
import type {
  BadgeSwallowRule,
  PlayerSeat,
  SheriffLossReason,
  SheriffState,
  VoteRoundRecord,
} from './types';

const ACTIVE_ELECTION_STATUSES: ReadonlySet<SheriffState['status']> = new Set([
  'sign_up',
  'speaking',
  'voting',
  'pk_speaking',
  'pk_voting',
]);

export function isSheriffElectionActive(state: SheriffState): boolean {
  return ACTIVE_ELECTION_STATUSES.has(state.status);
}

/**
 * 開啟警長競選並記錄上警名單：
 * - 0 人上警：本局無警長（no_sheriff）
 * - 1 人上警：直接自動當選警長（elected）
 * - 2 人以上：進入警上發言階段（speaking）
 */
export function startSheriffElection(
  seats: PlayerSeat[],
  candidateSeats: number[],
): SheriffState {
  const uniqueCandidates = Array.from(new Set(candidateSeats)).sort((a, b) => a - b);

  for (const seatNumber of uniqueCandidates) {
    const seat = seats.find((s) => s.seatNumber === seatNumber);
    if (!seat || !seat.isAlive) {
      throw new Error(`上警座位 ${seatNumber} 號不存在或已出局`);
    }
  }

  const base = createInitialSheriffState();

  if (uniqueCandidates.length === 0) {
    return {
      ...base,
      status: 'no_sheriff',
      badgeStatus: 'none',
      initialCandidates: [],
      initialElectedSeat: null,
      lossReason: 'no_candidates',
    };
  }

  if (uniqueCandidates.length === 1) {
    return {
      ...base,
      status: 'elected',
      sheriffSeat: uniqueCandidates[0],
      badgeStatus: 'active',
      candidates: uniqueCandidates,
      initialCandidates: uniqueCandidates,
      initialElectedSeat: uniqueCandidates[0],
    };
  }

  return {
    ...base,
    status: 'speaking',
    candidates: uniqueCandidates,
    initialCandidates: uniqueCandidates,
    initialElectedSeat: null,
  };
}

/**
 * 記錄上警候選人退水：
 * - 退水者移入 withdrawnSeats，失去警下投票權。
 * - 若退水後僅餘 1 名候選人，自動當選警長；若 0 名候選人，進入無警長狀態。
 */
export function withdrawSheriffCandidate(
  state: SheriffState,
  seatNumber: number,
): SheriffState {
  if (!isSheriffElectionActive(state)) {
    throw new Error('目前不在警長競選階段，無法退水');
  }
  if (!state.candidates.includes(seatNumber)) {
    throw new Error(`${seatNumber} 號目前不在上警候選名單中`);
  }

  const remainingCandidates = state.candidates.filter((s) => s !== seatNumber);
  const nextWithdrawn = Array.from(new Set([...state.withdrawnSeats, seatNumber])).sort(
    (a, b) => a - b,
  );
  const nextPkCandidates = state.pkCandidates.filter((s) => s !== seatNumber);

  if (remainingCandidates.length === 0) {
    return {
      ...state,
      status: 'no_sheriff',
      sheriffSeat: null,
      badgeStatus: 'none',
      candidates: [],
      withdrawnSeats: nextWithdrawn,
      pkCandidates: [],
      lossReason: 'all_withdrawn',
    };
  }

  if (remainingCandidates.length === 1) {
    return {
      ...state,
      status: 'elected',
      sheriffSeat: remainingCandidates[0],
      initialElectedSeat: remainingCandidates[0],
      badgeStatus: 'active',
      candidates: remainingCandidates,
      withdrawnSeats: nextWithdrawn,
      pkCandidates: [],
    };
  }

  return {
    ...state,
    candidates: remainingCandidates,
    withdrawnSeats: nextWithdrawn,
    pkCandidates: nextPkCandidates,
  };
}

/**
 * 取得具警下投票權之座位清單：
 * - 首輪警下投票：存活且未曾上警（排除目前候選人與已退水玩家）。
 * - 平票 PK 輪：退水玩家與非 PK 玩家恢復投票權，僅平票 PK 候選人本人不可投票。
 */
export function getEligibleSheriffVoters(
  state: SheriffState,
  seats: PlayerSeat[],
): number[] {
  const isPkRound =
    state.status === 'pk_speaking' ||
    state.status === 'pk_voting' ||
    state.pkCandidates.length > 0;
  const excluded = isPkRound
    ? new Set(state.pkCandidates)
    : new Set([...state.candidates, ...state.withdrawnSeats]);
  return seats
    .filter((seat) => seat.isAlive && !excluded.has(seat.seatNumber))
    .map((seat) => seat.seatNumber)
    .sort((a, b) => a - b);
}

export interface SheriffVoteResolution {
  sheriffState: SheriffState;
  record: VoteRoundRecord;
  outcome: 'elected' | 'pk' | 'no_sheriff';
}

/**
 * 結算一輪警下投票（含首次投票與平票 PK 投票）。
 */
export function resolveSheriffVoteRound(
  state: SheriffState,
  seats: PlayerSeat[],
  votes: Record<number, number | null>,
): SheriffVoteResolution {
  if (!isSheriffElectionActive(state)) {
    throw new Error('目前不在警長競選階段，無法進行警下投票');
  }

  const eligibleVoters = new Set(getEligibleSheriffVoters(state, seats));
  const isPkRound = state.pkCandidates.length > 0;
  const validTargets = isPkRound ? state.pkCandidates : state.candidates;
  const validTargetSet = new Set(validTargets);

  const totals: Record<number, number> = {};
  const votersByTarget: Record<number, number[]> = {};
  for (const target of validTargets) {
    totals[target] = 0;
    votersByTarget[target] = [];
  }
  const abstainers: number[] = [];

  for (const [voterKey, targetSeat] of Object.entries(votes)) {
    const voterSeat = Number(voterKey);
    if (!eligibleVoters.has(voterSeat)) {
      throw new Error(`${voterSeat} 號不具警下投票權（可能已出局、為上警候選人或已退水）`);
    }
    if (targetSeat === null) {
      abstainers.push(voterSeat);
      continue;
    }
    if (!validTargetSet.has(targetSeat)) {
      throw new Error(`投票目標 ${targetSeat} 號不是本輪有效警長候選人`);
    }
    totals[targetSeat] = (totals[targetSeat] ?? 0) + 1;
    votersByTarget[targetSeat] = [...(votersByTarget[targetSeat] ?? []), voterSeat];
  }

  abstainers.sort((a, b) => a - b);
  for (const key of Object.keys(votersByTarget)) {
    votersByTarget[Number(key)].sort((a, b) => a - b);
  }

  const maxVotes = Object.values(totals).reduce((max, count) => Math.max(max, count), 0);
  const topSeats =
    maxVotes > 0
      ? Object.entries(totals)
          .filter(([, count]) => count === maxVotes)
          .map(([seat]) => Number(seat))
          .sort((a, b) => a - b)
      : [];

  const roundIndex = state.voteRounds.length + 1;
  const record: VoteRoundRecord = {
    roundIndex,
    votes: { ...votes },
    eligibleVoters: Array.from(eligibleVoters).sort((a, b) => a - b),
    totals,
    votersByTarget,
    abstainers,
    tiedSeats: topSeats.length > 1 ? topSeats : [],
    electedSeat: topSeats.length === 1 ? topSeats[0] : null,
  };

  const nextVoteRounds = [...state.voteRounds, record];

  if (maxVotes === 0) {
    return {
      outcome: 'no_sheriff',
      record,
      sheriffState: {
        ...state,
        status: 'no_sheriff',
        sheriffSeat: null,
        badgeStatus: 'none',
        pkCandidates: [],
        voteRounds: nextVoteRounds,
        lossReason: 'all_zero_votes',
      },
    };
  }

  if (topSeats.length === 1) {
    return {
      outcome: 'elected',
      record,
      sheriffState: {
        ...state,
        status: 'elected',
        sheriffSeat: topSeats[0],
        initialElectedSeat: topSeats[0],
        badgeStatus: 'active',
        pkCandidates: [],
        voteRounds: nextVoteRounds,
      },
    };
  }

  // 平票：若已在 PK 輪再次平票，則警徽流失（本局無警長）；否則進入 PK
  if (isPkRound) {
    return {
      outcome: 'no_sheriff',
      record,
      sheriffState: {
        ...state,
        status: 'no_sheriff',
        sheriffSeat: null,
        badgeStatus: 'none',
        pkCandidates: [],
        voteRounds: nextVoteRounds,
        lossReason: 'pk_tie',
      },
    };
  }

  return {
    outcome: 'pk',
    record,
    sheriffState: {
      ...state,
      status: 'pk_speaking',
      pkCandidates: topSeats,
      voteRounds: nextVoteRounds,
    },
  };
}

/**
 * 警上階段發生狼人自爆：直接判定吞警徽（本局無警長）。
 */
export function swallowSheriffBadge(state: SheriffState): SheriffState {
  return {
    ...state,
    status: 'swallowed',
    sheriffSeat: null,
    badgeStatus: 'swallowed',
    pkCandidates: [],
    pendingBadgeTransferFrom: null,
    explodeCountDuringElection: state.explodeCountDuringElection + 1,
  };
}

export interface SheriffExplodeResult {
  sheriffState: SheriffState;
  swallowed: boolean;
  deferred: boolean;
}

/**
 * 警上競選階段發生狼人自爆（含白狼王自爆）：
 * - single_explode：首次自爆直接吞警徽（status = 'swallowed'）。
 * - double_explode：
 *   • 第 1 次自爆：標記 deferred_after_first_explode（explodeCountDuringElection = 1），保留上警與退水名單，入夜；
 *   • 第 2 次自爆：正式吞警徽（status = 'swallowed', explodeCountDuringElection = 2）。
 */
export function handleSheriffElectionExplode(
  state: SheriffState,
  badgeSwallowRule: BadgeSwallowRule,
): SheriffExplodeResult {
  if (!isSheriffElectionActive(state)) {
    return {
      sheriffState: state,
      swallowed: false,
      deferred: false,
    };
  }

  const nextExplodeCount = state.explodeCountDuringElection + 1;

  if (badgeSwallowRule === 'single_explode' || nextExplodeCount >= 2) {
    return {
      sheriffState: {
        ...state,
        status: 'swallowed',
        sheriffSeat: null,
        badgeStatus: 'swallowed',
        pkCandidates: [],
        pendingBadgeTransferFrom: null,
        explodeCountDuringElection: nextExplodeCount,
      },
      swallowed: true,
      deferred: false,
    };
  }

  return {
    sheriffState: {
      ...state,
      status: 'deferred_after_first_explode',
      pkCandidates: [],
      explodeCountDuringElection: nextExplodeCount,
    },
    swallowed: false,
    deferred: true,
  };
}

export interface ResumeDeferredElectionResult {
  sheriffState: SheriffState;
  resumed: boolean;
  outcome: 'none' | 'voting' | 'elected' | 'no_sheriff';
}

/**
 * 雙爆吞警徽：首爆入夜後，隔天天亮自動銜接警長競選：
 * - 自動移除已出局（含首爆狼與夜死）之候選人。
 * - 剩餘 >= 2 人：跳過上警報名與警上發言，直接進入退水與警下投票（status = 'voting'）。
 * - 剩餘 1 人：自動當選警長（status = 'elected'）。
 * - 剩餘 0 人：本局無警長（status = 'no_sheriff'）。
 */
export function resumeDeferredSheriffElection(
  state: SheriffState,
  seats: PlayerSeat[],
): ResumeDeferredElectionResult {
  if (state.status !== 'deferred_after_first_explode') {
    return { sheriffState: state, resumed: false, outcome: 'none' };
  }

  const aliveSet = new Set(seats.filter((s) => s.isAlive).map((s) => s.seatNumber));
  const aliveCandidates = state.candidates.filter((seatNum) => aliveSet.has(seatNum));

  if (aliveCandidates.length === 0) {
    return {
      resumed: true,
      outcome: 'no_sheriff',
      sheriffState: {
        ...state,
        status: 'no_sheriff',
        sheriffSeat: null,
        badgeStatus: 'none',
        candidates: [],
        pkCandidates: [],
        lossReason: 'no_alive_candidates',
      },
    };
  }

  if (aliveCandidates.length === 1) {
    return {
      resumed: true,
      outcome: 'elected',
      sheriffState: {
        ...state,
        status: 'elected',
        sheriffSeat: aliveCandidates[0],
        initialElectedSeat: aliveCandidates[0],
        badgeStatus: 'active',
        candidates: aliveCandidates,
        pkCandidates: [],
      },
    };
  }

  return {
    resumed: true,
    outcome: 'voting',
    sheriffState: {
      ...state,
      status: 'voting',
      candidates: aliveCandidates,
      pkCandidates: [],
    },
  };
}

/**
 * 檢查現任警長是否已出局；若出局且警徽仍有效，標記待移交／撕毀狀態。
 */
export function syncSheriffBadgeOnDeaths(
  state: SheriffState,
  seats: PlayerSeat[],
): SheriffState {
  if (state.badgeStatus !== 'active' || state.sheriffSeat === null) {
    return state;
  }
  const sheriff = seats.find((seat) => seat.seatNumber === state.sheriffSeat);
  if (sheriff && !sheriff.isAlive && state.pendingBadgeTransferFrom === null) {
    return {
      ...state,
      pendingBadgeTransferFrom: state.sheriffSeat,
    };
  }
  if (sheriff && sheriff.isAlive && state.pendingBadgeTransferFrom === state.sheriffSeat) {
    return {
      ...state,
      pendingBadgeTransferFrom: null,
    };
  }
  return state;
}

/**
 * 警長出局後移交警徽給指定存活玩家。
 */
export function transferSheriffBadge(
  state: SheriffState,
  seats: PlayerSeat[],
  targetSeat: number,
): SheriffState {
  if (state.badgeStatus !== 'active' || state.sheriffSeat === null) {
    throw new Error('目前場上沒有有效警徽可移交');
  }
  if (targetSeat === state.sheriffSeat) {
    throw new Error('不可將警徽移交給原警長自己');
  }
  const target = seats.find((seat) => seat.seatNumber === targetSeat);
  if (!target || !target.isAlive) {
    throw new Error(`移交目標 ${targetSeat} 號不存在或已出局`);
  }

  return {
    ...state,
    status: 'elected',
    sheriffSeat: targetSeat,
    badgeStatus: 'active',
    pendingBadgeTransferFrom: null,
  };
}

/**
 * 警長出局後撕毀警徽。
 */
export function destroySheriffBadge(state: SheriffState): SheriffState {
  if (state.badgeStatus !== 'active') {
    throw new Error('目前場上沒有有效警徽可撕毀');
  }

  return {
    ...state,
    sheriffSeat: null,
    badgeStatus: 'destroyed',
    pendingBadgeTransferFrom: null,
  };
}

/**
 * 記錄上警競選發言的原始順序（供平票 PK 依逆序發言使用）。
 */
export function setSheriffInitialSpeakingOrder(
  state: SheriffState,
  order: number[],
): SheriffState {
  return {
    ...state,
    initialSpeakingOrder: [...order],
  };
}

/**
 * 計算警長平票 PK 發言順序：
 * 嚴格依「上警發言順序的逆序」排列平票候選人；
 * 若尚未記錄原始順序，則依平票座號降序作為安全後備。
 */
export function getSheriffPkSpeakingOrder(
  initialSpeakingOrder: number[] | undefined,
  pkCandidates: number[],
): number[] {
  if (pkCandidates.length === 0) return [];
  const pkSet = new Set(pkCandidates);
  if (initialSpeakingOrder && initialSpeakingOrder.length > 0) {
    const filtered = initialSpeakingOrder.filter((seat) => pkSet.has(seat));
    const missing = pkCandidates.filter((seat) => !filtered.includes(seat)).sort((a, b) => a - b);
    return [...filtered, ...missing].reverse();
  }
  return [...pkCandidates].sort((a, b) => b - a);
}

/**
 * 從警上競選發言（speaking）推進至警下投票（voting）。
 */
export function advanceSheriffToVoting(state: SheriffState): SheriffState {
  if (state.status !== 'speaking') return state;
  return {
    ...state,
    status: 'voting',
  };
}

/**
 * 從平票 PK 逆序發言（pk_speaking）推進至 PK 投票（pk_voting）。
 */
export function advanceSheriffPkToVoting(state: SheriffState): SheriffState {
  if (state.status !== 'pk_speaking') return state;
  return {
    ...state,
    status: 'pk_voting',
  };
}

/**
 * 取得警徽流失原因（支援直接讀取 lossReason，並對舊版持久化資料做安全推斷）：
 * - 真正無人競選（無候選人且無投票紀錄）→ 'no_candidates'
 * - 有人上警但最後一輪投票全數為 0 票 → 'all_zero_votes'
 * - PK 輪再次平票 → 'pk_tie'
 * - 上警候選人全數退水 → 'all_withdrawn'
 * - 雙爆續選後候選人皆出局 → 'no_alive_candidates'
 */
export function getSheriffLossReason(state: SheriffState): SheriffLossReason | null {
  if (state.status !== 'no_sheriff') return null;
  if (state.lossReason) return state.lossReason;

  const lastRound =
    state.voteRounds.length > 0 ? state.voteRounds[state.voteRounds.length - 1] : null;
  if (lastRound) {
    const maxVotes = Object.values(lastRound.totals).reduce((max, count) => Math.max(max, count), 0);
    if (maxVotes === 0) return 'all_zero_votes';
    if (lastRound.tiedSeats.length > 1) return 'pk_tie';
  }

  const initialCount = state.initialCandidates?.length ?? 0;
  if (state.withdrawnSeats.length > 0 && state.candidates.length === 0) {
    return 'all_withdrawn';
  }
  if (initialCount > 0 && state.candidates.length === 0) {
    return 'no_alive_candidates';
  }
  return 'no_candidates';
}

/**
 * 取得警徽流失之明確中文原因文案，明確區分「無人上警，警徽流失」與「全員零票，警徽流失」。
 */
export function getSheriffLossReasonLabel(state: SheriffState): string {
  const reason = getSheriffLossReason(state);
  switch (reason) {
    case 'no_candidates':
      return '無人上警，警徽流失';
    case 'all_zero_votes':
      return '全員零票，警徽流失';
    case 'all_withdrawn':
      return '全員退水，警徽流失';
    case 'pk_tie':
      return 'PK 平票，警徽流失';
    case 'no_alive_candidates':
      return '候選人皆出局，警徽流失';
    default:
      return '警徽流失（本局無警長）';
  }
}
