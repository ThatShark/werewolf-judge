import { getBoardById } from '../data/boards';
import { getRoleById } from '../data/roles';
import { isLoneWolfRole } from './factionHelpers';
import { expandPhysicalJudgeWalkSteps } from './physicalJudgeFlow';
import type {
  AmbientAudioSettings,
  BoardDefinition,
  ClaimSeatRoleResult,
  DeathReason,
  HostModeConfig,
  HostModeDescriptor,
  LuckyFirstNightSkillsConfig,
  MechWolfRuntimeState,
  NightActionDraft,
  NightActionType,
  NightStepScript,
  OnlineJudgeSettings,
  PlayerSeat,
  RoleAssignmentValidation,
  RoleSlot,
  RuleOverrides,
  SeatRoleStatuses,
  SheriffState,
  StepClaimRoleStatus,
  StepClaimSummary,
} from './types';

export const DEFAULT_LUCKY_FIRST_NIGHT_SKILLS: LuckyFirstNightSkillsConfig = {
  blackMarket: {
    seer_check: false,
    witch_poison: false,
    hunter_gun: false,
  },
  miracle: {
    seer_check: true,
    witch_poison: true,
    guard_shield: true,
  },
  superBlackMarket: {
    seer_check: false,
    witch_poison: false,
    hunter_gun: true,
  },
};

export function cloneLuckyFirstNightSkills(
  config?: Partial<LuckyFirstNightSkillsConfig>,
): LuckyFirstNightSkillsConfig {
  return {
    blackMarket: {
      ...DEFAULT_LUCKY_FIRST_NIGHT_SKILLS.blackMarket,
      ...(config?.blackMarket ?? {}),
    },
    miracle: {
      ...DEFAULT_LUCKY_FIRST_NIGHT_SKILLS.miracle,
      ...(config?.miracle ?? {}),
    },
    superBlackMarket: {
      ...DEFAULT_LUCKY_FIRST_NIGHT_SKILLS.superBlackMarket,
      ...(config?.superBlackMarket ?? {}),
    },
  };
}

export const DEFAULT_RULE_OVERRIDES: RuleOverrides = {
  witchSelfSave: 'never',
  enableSheriff: true,
  badgeSwallowRule: 'double_explode',
  sheriffVoteWeight: 1.5,
  victoryMode: 'slaughter_side',
  mechWolfForceLearnNight1: true,
  luckyFirstNightSkills: cloneLuckyFirstNightSkills(),
  bearRoarTiming: 'with_death_announcement',
  newMoonEventCount: 1,
  idiotNeedsExtraKill: false,
  wolfKillPriority: true,
  sheriffUseDeadSideOnDeath: false,
  hybridCountsAsVillager: false,
};

export function mergeRuleOverrides(
  base: RuleOverrides,
  partial?: Partial<RuleOverrides>,
): RuleOverrides {
  return {
    ...DEFAULT_RULE_OVERRIDES,
    ...base,
    ...(partial ?? {}),
    luckyFirstNightSkills: cloneLuckyFirstNightSkills({
      blackMarket: {
        ...base.luckyFirstNightSkills?.blackMarket,
        ...(partial?.luckyFirstNightSkills?.blackMarket ?? {}),
      },
      miracle: {
        ...base.luckyFirstNightSkills?.miracle,
        ...(partial?.luckyFirstNightSkills?.miracle ?? {}),
      },
      superBlackMarket: {
        ...base.luckyFirstNightSkills?.superBlackMarket,
        ...(partial?.luckyFirstNightSkills?.superBlackMarket ?? {}),
      },
    }),
  };
}

/** 依板子規則特徵自動套用對應的預設 RuleOverrides（混血兒計邊／白痴追刀／屠城／女巫自救／吞警徽） */
export function getDefaultRuleOverridesForBoard(boardId?: string | null): RuleOverrides {
  const base: RuleOverrides = {
    ...DEFAULT_RULE_OVERRIDES,
    luckyFirstNightSkills: cloneLuckyFirstNightSkills(),
  };
  if (!boardId) return base;
  if (
    boardId === '12p-hybrid' ||
    boardId === '12p-socialite' ||
    boardId === '12p-wind-espionage' ||
    boardId === '10p-board-15uqrqo' ||
    boardId === '12p-board-1hfx9f2'
  ) {
    base.hybridCountsAsVillager = true;
  }
  if (boardId === 'multi-avenger-shadow') {
    base.idiotNeedsExtraKill = true;
  }
  if (boardId === '10p-cupid' || boardId === '12p-cupid' || boardId === '12p-cupid-thief') {
    base.victoryMode = 'slaughter_all';
  }
  if (boardId === '12p-board-1hlxijo') {
    base.witchSelfSave = 'always';
  }
  const board = getBoardById(boardId);
  const totalWolfCount = board
    ? board.composition.wolf.reduce((sum, slot) => sum + slot.count, 0)
    : 0;
  if (totalWolfCount === 2 || boardId === '12p-fool-seer') {
    base.badgeSwallowRule = 'single_explode';
  }
  return base;
}

/** 判斷板子是否於第一晚禁用狼人刀人（依顯式設定或首夜排程無 wolf_kill 步驟） */
export function isFirstNightNoWolfKillBoard(board?: BoardDefinition | null): boolean {
  if (!board) return false;
  if (board.firstNightNoWolfKill) return true;
  return !board.nightSchedule.firstNight.some((step) => step.actionType === 'wolf_kill');
}

export const DEFAULT_HOST_MODE: HostModeConfig = {
  judgeMode: 'physical_judge',
  dealMode: 'physical_deal',
  controlMode: 'central_control',
};

export const DEFAULT_ONLINE_JUDGE_SETTINGS: OnlineJudgeSettings = {
  ttsEnabled: true,
  ttsRate: 1.0,
  stepBufferSeconds: 5,
  closeToOpenDelaySeconds: 3,
};

export function clampOnlineJudgeSettings(
  current: OnlineJudgeSettings,
  partial: Partial<OnlineJudgeSettings>,
): OnlineJudgeSettings {
  const rawRate = partial.ttsRate !== undefined ? partial.ttsRate : current.ttsRate;
  const clampedRate = Number.isFinite(rawRate)
    ? Math.round(Math.min(2.0, Math.max(0.5, rawRate)) * 10) / 10
    : DEFAULT_ONLINE_JUDGE_SETTINGS.ttsRate;

  const rawBuffer =
    partial.stepBufferSeconds !== undefined ? partial.stepBufferSeconds : current.stepBufferSeconds;
  const clampedBuffer = Number.isFinite(rawBuffer)
    ? Math.round(Math.min(30, Math.max(0, rawBuffer)))
    : DEFAULT_ONLINE_JUDGE_SETTINGS.stepBufferSeconds;

  const rawCloseToOpen =
    partial.closeToOpenDelaySeconds !== undefined
      ? partial.closeToOpenDelaySeconds
      : (current.closeToOpenDelaySeconds ?? DEFAULT_ONLINE_JUDGE_SETTINGS.closeToOpenDelaySeconds);
  const clampedCloseToOpen = Number.isFinite(rawCloseToOpen)
    ? Math.round(Math.min(15, Math.max(0, rawCloseToOpen)))
    : DEFAULT_ONLINE_JUDGE_SETTINGS.closeToOpenDelaySeconds;

  return {
    ttsEnabled: partial.ttsEnabled !== undefined ? partial.ttsEnabled : current.ttsEnabled,
    ttsRate: clampedRate,
    stepBufferSeconds: clampedBuffer,
    closeToOpenDelaySeconds: clampedCloseToOpen,
  };
}

export const DEFAULT_AMBIENT_AUDIO_SETTINGS: AmbientAudioSettings = {
  presetId: 'none',
  customFileName: null,
  volume: 0.4,
  autoPlayAtNight: true,
};

export function getHostModeDescriptor(hostMode: HostModeConfig): HostModeDescriptor {
  const { judgeMode, dealMode, controlMode } = hostMode;

  if (judgeMode === 'physical_judge') {
    if (dealMode === 'physical_deal' && controlMode === 'central_control') {
      return {
        modeNumber: 1,
        milestone: 'A',
        availableInStandalone: true,
        shortTitle: '實體法官 · 實體發牌 · 中央操作',
        description:
          '由遊戲外法官操作裝置，第一晚各角色睜眼時即時認領座號，首夜結束未認領者自動判為平民。',
      };
    }
    if (dealMode === 'online_deal' && controlMode === 'central_control') {
      return {
        modeNumber: 2,
        milestone: 'A',
        availableInStandalone: true,
        shortTitle: '實體法官 · 線上發牌 · 中央操作',
        description:
          '系統隨機發牌，開局前依序由 1 號至 N 號傳閱裝置確認並隱藏身分，夜間與白天由法官操作主持。',
      };
    }
    if (dealMode === 'physical_deal' && controlMode === 'multi_device') {
      return {
        modeNumber: 3,
        milestone: 'B',
        availableInStandalone: false,
        shortTitle: '實體法官 · 實體發牌 · 多點操作',
        description:
          '第一晚各角色睜眼時由玩家在各自手機認領座號並操作技能；法官保有上帝視角並負責口頭主持（Milestone B 開放）。',
      };
    }
    return {
      modeNumber: 4,
      milestone: 'B',
      availableInStandalone: false,
      shortTitle: '實體法官 · 線上發牌 · 多點操作',
      description:
        '系統發牌至各玩家手機，夜晚由玩家在各自裝置操作技能與接收資訊；法官保有上帝視角並口頭主持（Milestone B 開放）。',
    };
  }

  if (dealMode === 'physical_deal' && controlMode === 'central_control') {
    return {
      modeNumber: 5,
      milestone: 'A',
      availableInStandalone: true,
      shortTitle: '線上法官 · 實體發牌 · 中央操作',
      description:
        '全員下場遊玩，裝置語音引導流程；第一晚各角色睜眼時至中央裝置認領座號與操作技能，未認領者自動補平民。',
    };
  }
  if (dealMode === 'online_deal' && controlMode === 'central_control') {
    return {
      modeNumber: 6,
      milestone: 'A',
      availableInStandalone: true,
      shortTitle: '線上法官 · 線上發牌 · 中央操作',
      description:
        '開局前裝置傳閱一輪讓 1～N 號確認並隱藏身分；夜晚由裝置語音主持，玩家依序睜眼在中央裝置操作技能。',
    };
  }
  if (dealMode === 'physical_deal' && controlMode === 'multi_device') {
    return {
      modeNumber: 7,
      milestone: 'B',
      availableInStandalone: false,
      shortTitle: '線上法官 · 實體發牌 · 多點操作',
      description:
        '中央裝置負責語音提醒與公開資訊展示，第一晚由玩家在各自手機認領座號、操作技能與投票（Milestone B 開放）。',
    };
  }
  return {
    modeNumber: 8,
    milestone: 'B',
    availableInStandalone: false,
    shortTitle: '線上法官 · 線上發牌 · 多點操作',
    description:
      '系統發牌至各玩家手機，中央裝置負責語音引導與流程推進，所有玩家在各自手機操作技能與投票（Milestone B 開放）。',
  };
}

export const DEFAULT_SPEAK_DURATION_SEC = 90;
export const SHERIFF_SPEAK_DURATION_SEC = 120;

export function createInitialMechWolfState(): MechWolfRuntimeState {
  return {
    learnedFromSeat: null,
    learnedRoleId: null,
    hasJoinedWolfTeam: false,
    usedLearnedOneShotSkill: false,
    lastGuardedSeat: null,
  };
}

export function createInitialSheriffState(): SheriffState {
  return {
    status: 'not_started',
    sheriffSeat: null,
    badgeStatus: 'none',
    candidates: [],
    withdrawnSeats: [],
    pkCandidates: [],
    initialSpeakingOrder: [],
    voteRounds: [],
    pendingBadgeTransferFrom: null,
    explodeCountDuringElection: 0,
  };
}

export function createEmptyNightDraft(round: number): NightActionDraft {
  return {
    round,
    guardTarget: null,
    wolfTarget: null,
    witchUseAntidote: false,
    witchPoisonTarget: null,
    poisonerTarget: null,
    seerCheckTarget: null,
    psychicCheckTarget: null,
    mechWolfLearnTarget: null,
    mechWolfSkillTarget: null,
    wolfBeautyCharmTarget: null,
    dreamCatcherTarget: null,
    wolfGirlConfessTarget: null,
    treasureMasterCardRoleId: null,
    nightmareFearTarget: null,
    hybridIdolTarget: null,
    seedWolfInfectTarget: null,
  };
}

const SEAT_STATUS_KEYS: ReadonlyArray<keyof SeatRoleStatuses> = [
  'idiotRevealed',
  'maskedDelayedDeath',
  'maskedDelayedDeathReason',
  'treasureMasterMaskedExileSurvived',
  'infectedBySeedWolf',
  'whiteCatRevealed',
  'petrified',
  'muted',
  'oldRascalDelayedDeath',
  'bloodMoonExileSurvived',
  'convertedByAwakenedGargoyle',
  'isPuppetized',
  'infectedByZombie',
  'baiZeDualFaction',
  'baiZeDelayedDeath',
];

export function createDefaultSeatStatuses(
  overrides: Partial<SeatRoleStatuses> = {},
): SeatRoleStatuses {
  return {
    ...overrides,
  };
}

/**
 * 將任意座位物件（含舊版扁平頂層角色旗標之 localStorage 資料）正規化為新版 PlayerSeat 結構。
 */
export function normalizePlayerSeat(raw: unknown): PlayerSeat {
  const record = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const existingStatuses =
    record.statuses && typeof record.statuses === 'object'
      ? (record.statuses as Partial<SeatRoleStatuses>)
      : {};

  const statuses: SeatRoleStatuses = createDefaultSeatStatuses(existingStatuses);
  for (const key of SEAT_STATUS_KEYS) {
    if (statuses[key] === undefined && record[key] !== undefined) {
      (statuses as Record<string, unknown>)[key] = record[key];
    }
  }

  const seat: PlayerSeat = {
    seatNumber: typeof record.seatNumber === 'number' ? record.seatNumber : 0,
    nickname: typeof record.nickname === 'string' ? record.nickname : '',
    roleId: typeof record.roleId === 'string' ? record.roleId : null,
    isAlive: typeof record.isAlive === 'boolean' ? record.isAlive : true,
    statuses,
  };

  if (record.secondRoleId !== undefined) {
    seat.secondRoleId = record.secondRoleId as PlayerSeat['secondRoleId'];
  }
  if (record.gender === 'male' || record.gender === 'female') {
    seat.gender = record.gender;
  }
  if (typeof record.deathReason === 'string') {
    seat.deathReason = record.deathReason as DeathReason;
  }
  if (typeof record.deathRound === 'number') {
    seat.deathRound = record.deathRound;
  }

  return seat;
}

export function normalizePlayerSeats(rawSeats: unknown): PlayerSeat[] {
  if (!Array.isArray(rawSeats)) return [];
  return rawSeats.map((seat) => normalizePlayerSeat(seat));
}

export function createInitialSeats(
  playerCount: number,
  savedNicknames: Record<number, string> = {},
): PlayerSeat[] {
  return Array.from({ length: playerCount }, (_, index) => {
    const seatNumber = index + 1;
    return {
      seatNumber,
      nickname: savedNicknames[seatNumber] ?? '',
      roleId: null,
      isAlive: true,
      statuses: createDefaultSeatStatuses(),
    };
  });
}

/** 依目前人數取得對應之官方角色配置（若板子有 presetCompositions 則優先取用） */
export function getBoardCompositionForPlayerCount(
  board: BoardDefinition,
  playerCount?: number,
): BoardDefinition['composition'] {
  if (playerCount != null && board.presetCompositions?.[playerCount]) {
    return board.presetCompositions[playerCount];
  }
  return board.composition;
}

export function getBoardExpectedRoleCounts(
  board: BoardDefinition,
  playerCount?: number,
): Record<string, number> {
  const comp = getBoardCompositionForPlayerCount(board, playerCount);
  const expected: Record<string, number> = {};
  const allSlots: RoleSlot[] = [
    ...comp.wolf,
    ...comp.good,
    ...(comp.thirdParty ?? []),
  ];
  for (const slot of allSlots) {
    expected[slot.roleId] = (expected[slot.roleId] ?? 0) + slot.count;
  }
  return expected;
}

/** 取得板子所有配置角色 ID 集合（供動態條件式房規判定使用） */
export function getBoardRoleIdSet(
  board: BoardDefinition | null | undefined,
  playerCount?: number,
): Set<string> {
  if (!board) return new Set();
  const comp = getBoardCompositionForPlayerCount(board, playerCount);
  const ids = new Set<string>();
  for (const slot of [
    ...comp.wolf,
    ...comp.good,
    ...(comp.thirdParty ?? []),
  ]) {
    if (slot.count > 0) {
      ids.add(slot.roleId);
    }
  }
  return ids;
}

export function isValidPlayerCountForBoard(board: BoardDefinition, count: number): boolean {
  if (board.presetPlayerCounts && board.presetPlayerCounts.length > 0) {
    return board.presetPlayerCounts.includes(count);
  }
  if (board.playerCountRange) {
    return count >= board.playerCountRange[0] && count <= board.playerCountRange[1];
  }
  return count === board.playerCount;
}

export function validateRoleAssignment(
  board: BoardDefinition,
  seats: PlayerSeat[],
): RoleAssignmentValidation {
  const errors: string[] = [];
  const missingRoles: Record<string, number> = {};
  const extraRoles: Record<string, number> = {};

  if (!isValidPlayerCountForBoard(board, seats.length)) {
    errors.push(`座位數量不符：需要 ${board.playerCount} 人，目前為 ${seats.length} 人。`);
  }

  const expectedCounts = getBoardExpectedRoleCounts(board, seats.length);
  const actualCounts: Record<string, number> = {};
  const unassignedSeats: number[] = [];

  for (const seat of seats) {
    if (!seat.roleId) {
      unassignedSeats.push(seat.seatNumber);
      continue;
    }
    actualCounts[seat.roleId] = (actualCounts[seat.roleId] ?? 0) + 1;
  }

  if (unassignedSeats.length > 0) {
    errors.push(`尚有未分配身分的座位：${unassignedSeats.join('、')} 號。`);
  }

  const allRoleIds = new Set([...Object.keys(expectedCounts), ...Object.keys(actualCounts)]);
  const hasExactPreset = Boolean(board.presetCompositions?.[seats.length]);
  const allowScalingCounts =
    !hasExactPreset &&
    Boolean(board.presetPlayerCounts?.length || board.playerCountRange);

  for (const roleId of allRoleIds) {
    const expected = expectedCounts[roleId] ?? 0;
    const actual = actualCounts[roleId] ?? 0;
    const roleName = getRoleById(roleId)?.name ?? roleId;

    if (board.isFlexibleComposition) {
      if (expected === 0 && actual > 0) {
        extraRoles[roleId] = actual;
        errors.push(`${roleName} 不屬於本板子可選角色。`);
      } else if (!allowScalingCounts && actual > expected) {
        extraRoles[roleId] = actual - expected;
        errors.push(`${roleName} 人數超出：最多 ${expected} 名，目前 ${actual} 名。`);
      }
      continue;
    }

    if (actual < expected) {
      missingRoles[roleId] = expected - actual;
      errors.push(`${roleName} 人數不足：需 ${expected} 名，目前 ${actual} 名。`);
    } else if (actual > expected) {
      extraRoles[roleId] = actual - expected;
      errors.push(`${roleName} 人數超出：需 ${expected} 名，目前 ${actual} 名。`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    missingRoles,
    extraRoles,
  };
}

/**
 * 判斷是否為「單純確認單一角色身分」的 confirm_only 步驟：
 * 線上發牌（online_deal）模式下可安全跳過，但保留多人互認／被動得知關係步驟（情侶、狼兄狼弟、雙子、感染者、狼隊互認、被表白者、證婚人、隱狼得知隊友等）。
 */
export function isSoloIdentityConfirmStep(step: NightStepScript): boolean {
  if (step.actionType !== 'confirm_only') return false;
  const prompt = step.actionPrompt.trim();
  if (!/^\(確認.+是誰\)$/.test(prompt)) return false;
  if (step.actorRoleIds.length !== 1) return false;
  const roleId = step.actorRoleIds[0];
  if (roleId === 'wolf' || roleId === 'twins') return false;
  if (/相認|彼此|隊友|感染者|狼人/.test(prompt)) return false;
  return true;
}

/**
 * 動態取得板子對應的基礎平民陣營角色 ID：
 * - 若板子配置含標準平民（'villager'），回傳 'villager'；
 * - 若板子使用主題平民（如《動物夢境》／《青青草原》的羊駝 'alpaca'、《動物園》的兔兔 'bunny'），回傳該角色 ID；
 * - 全神板無平民陣營角色時，預設退回 'villager'。
 */
export function getBoardBaseVillagerRoleId(
  board: BoardDefinition | null | undefined,
  playerCount?: number,
): string {
  if (!board) return 'villager';
  const comp = getBoardCompositionForPlayerCount(board, playerCount);
  const villagerSlots = comp.good.filter(
    (slot) => slot.count > 0 && getRoleById(slot.roleId)?.category === 'villager',
  );
  if (villagerSlots.some((slot) => slot.roleId === 'villager')) {
    return 'villager';
  }
  if (villagerSlots.length > 0) {
    const primary = [...villagerSlots].sort((a, b) => b.count - a.count)[0];
    return primary.roleId;
  }
  return 'villager';
}

/**
 * 實體發牌首夜進行具體身分查驗或結算補齊時，推斷未認領座位（roleId === null）應對應的預設身分：
 * - 優先使用板子配置的平民陣營基礎角色（標準平民 'villager' 或主題平民如羊駝 'alpaca'、兔兔 'bunny'）；
 * - 無平民陣營之全神板（如雲端追蹤）若場上僅剩唯一一種未認領角色，直接推斷為該角色（如 'pure_white_maiden'）。
 */
export function resolveUnclaimedRoleFallback(
  board: BoardDefinition | undefined,
  seats: PlayerSeat[],
): string {
  if (!board) return 'villager';
  const comp = getBoardCompositionForPlayerCount(board, seats.length);
  const expected = getBoardExpectedRoleCounts(board, seats.length);
  if ((expected.villager ?? 0) > 0) {
    return 'villager';
  }
  const thematicVillager = comp.good
    .filter((slot) => slot.count > 0 && getRoleById(slot.roleId)?.category === 'villager')
    .sort((a, b) => b.count - a.count)[0];
  if (thematicVillager) {
    return thematicVillager.roleId;
  }
  const claimedCounts: Record<string, number> = {};
  for (const seat of seats) {
    if (seat.roleId) {
      claimedCounts[seat.roleId] = (claimedCounts[seat.roleId] ?? 0) + 1;
    }
  }
  const remainingRoleIds = Object.entries(expected)
    .filter(([roleId, count]) => (claimedCounts[roleId] ?? 0) < count)
    .map(([roleId]) => roleId);
  if (remainingRoleIds.length === 1) {
    return remainingRoleIds[0];
  }
  return 'villager';
}

/**
 * 判斷指定步驟在實體發牌流程中是否為冗餘的「(確認...是誰)」步驟：
 * 1. 第二夜起（round >= 2）一律不應再出現單人身分確認步驟（例如部分板子後續夜誤留的確認騎士）。
 * 2. 第一夜若該單一角色為非孤狼、且同晚已有包含該角色的正常行動步驟（非 confirm_only），
 *    且在該正常行動步驟之前沒有任何依賴該角色身分的查驗／告知步驟，則無須多此一舉先單獨確認。
 */
export function isRedundantIdentityConfirmStep(
  step: NightStepScript,
  allSteps: NightStepScript[],
  round: number,
): boolean {
  if (!isSoloIdentityConfirmStep(step)) return false;
  if (round >= 2) return true;

  const roleId = step.actorRoleIds[0];
  if (!roleId || isLoneWolfRole(roleId)) return false;

  const stepIdx = allSteps.indexOf(step);
  const realActionIdx = allSteps.findIndex(
    (other) =>
      other !== step &&
      other.actionType !== 'confirm_only' &&
      other.actorRoleIds.includes(roleId),
  );
  if (realActionIdx === -1) return false;

  // 若 confirm 步驟排在正常行動步驟之後，百分之百冗餘
  if (stepIdx > realActionIdx) return true;

  // 若 confirm 步驟與正常行動步驟之間沒有其他查驗／告知類步驟依賴該角色，則直接於正常行動步驟認領即可
  const betweenSteps = allSteps.slice(stepIdx + 1, realActionIdx);
  const hasDependentCheckBetween = betweenSteps.some(
    (s) =>
      s.actionType === 'seer_check' ||
      s.actionType === 'awakened_seer_check' ||
      s.actionType === 'psychic_check' ||
      s.actionType === 'pure_white_check' ||
      s.actionType === 'gargoyle_check' ||
      s.actionType === 'wolf_witch_check' ||
      s.actionType === 'demon_wolf_check' ||
      s.actionType === 'fox_check' ||
      (s.actionType === 'confirm_only' && /隊友|是\.\.\./.test(s.actionPrompt)),
  );
  return !hasDependentCheckBetween;
}

export function getNightSteps(
  board: BoardDefinition,
  round: number,
  dealMode?: HostModeConfig['dealMode'],
  playerCount?: number,
  judgeMode?: HostModeConfig['judgeMode'],
): NightStepScript[] {
  const rawSteps =
    round <= 1 ? board.nightSchedule.firstNight : board.nightSchedule.subsequentNights;
  const activeRoleIds =
    playerCount != null && board.presetCompositions?.[playerCount]
      ? getBoardRoleIdSet(board, playerCount)
      : null;
  const filteredByComp = activeRoleIds
    ? rawSteps.filter(
        (step) =>
          step.actorRoleIds.length === 0 ||
          step.actorRoleIds.some((roleId) => activeRoleIds.has(roleId)),
      )
    : rawSteps;
  const dealFiltered =
    dealMode === 'online_deal'
      ? filteredByComp.filter((step) => !isSoloIdentityConfirmStep(step))
      : filteredByComp.filter((step) => !isRedundantIdentityConfirmStep(step, filteredByComp, round));
  if (judgeMode === 'physical_judge') {
    return expandPhysicalJudgeWalkSteps(dealFiltered, round);
  }
  return dealFiltered;
}

/**
 * 實體發牌開局檢核：
 * 允許所有或部分座位 roleId 為 null（將於第一晚動態認領並在首夜結束自動補平民），
 * 僅攔截人數不符、非法角色或人數超額。
 */
export function validatePhysicalDealSetup(
  board: BoardDefinition,
  seats: PlayerSeat[],
): RoleAssignmentValidation {
  const errors: string[] = [];
  const missingRoles: Record<string, number> = {};
  const extraRoles: Record<string, number> = {};

  if (!isValidPlayerCountForBoard(board, seats.length)) {
    errors.push(`座位數量不符：需要 ${board.playerCount} 人，目前為 ${seats.length} 人。`);
  }

  const expectedCounts = getBoardExpectedRoleCounts(board, seats.length);
  const actualCounts: Record<string, number> = {};
  for (const seat of seats) {
    if (seat.roleId) {
      actualCounts[seat.roleId] = (actualCounts[seat.roleId] ?? 0) + 1;
    }
  }

  const hasExactPreset = Boolean(board.presetCompositions?.[seats.length]);
  const allowScalingCounts =
    !hasExactPreset &&
    Boolean(board.presetPlayerCounts?.length || board.playerCountRange);

  for (const [roleId, actual] of Object.entries(actualCounts)) {
    const expected = expectedCounts[roleId] ?? 0;
    const roleName = getRoleById(roleId)?.name ?? roleId;

    if (expected === 0) {
      extraRoles[roleId] = actual;
      errors.push(`${roleName} 不屬於本板子配置角色。`);
    } else if (!allowScalingCounts && actual > expected) {
      extraRoles[roleId] = actual - expected;
      errors.push(`${roleName} 人數超出：最多 ${expected} 名，目前 ${actual} 名。`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    missingRoles,
    extraRoles,
  };
}

/**
 * 實體發牌模式：第一晚角色睜眼時動態認領座號（防重複指派與人數超額）。
 * 若 roleId 為 null，則解除該座位的認領狀態。
 */
export function claimSeatRole(
  board: BoardDefinition,
  seats: PlayerSeat[],
  seatNumber: number,
  roleId: string | null,
): ClaimSeatRoleResult {
  const targetSeat = seats.find((seat) => seat.seatNumber === seatNumber);
  if (!targetSeat) {
    return { ok: false, reason: `找不到 ${seatNumber} 號座位。`, seats };
  }

  if (roleId === null) {
    return {
      ok: true,
      seats: seats.map((seat) =>
        seat.seatNumber === seatNumber ? { ...seat, roleId: null } : seat,
      ),
    };
  }

  if (targetSeat.roleId === roleId) {
    return { ok: true, seats };
  }

  if (targetSeat.roleId !== null) {
    const existingRoleName = getRoleById(targetSeat.roleId)?.name ?? targetSeat.roleId;
    return {
      ok: false,
      reason: `${seatNumber} 號已認領為「${existingRoleName}」，請先解除原身分再重新指派。`,
      seats,
    };
  }

  const expectedCounts = getBoardExpectedRoleCounts(board, seats.length);
  const expected = expectedCounts[roleId] ?? 0;
  const roleName = getRoleById(roleId)?.name ?? roleId;
  const hasExactPreset = Boolean(board.presetCompositions?.[seats.length]);
  const allowScalingCounts =
    !hasExactPreset &&
    Boolean(board.presetPlayerCounts?.length || board.playerCountRange);

  if (expected === 0) {
    return {
      ok: false,
      reason: `「${roleName}」不屬於本板子配置角色。`,
      seats,
    };
  }

  const currentCount = seats.filter((seat) => seat.roleId === roleId).length;
  if (!allowScalingCounts && currentCount >= expected) {
    return {
      ok: false,
      reason: `「${roleName}」人數已達上限（${expected} 名），無法再認領。`,
      seats,
    };
  }

  return {
    ok: true,
    seats: seats.map((seat) =>
      seat.seatNumber === seatNumber ? { ...seat, roleId } : seat,
    ),
  };
}

/**
 * 實體發牌模式：計算第一晚指定步驟中各角色的應配人數、已認領座號與完成狀態。
 */
export function getStepClaimSummary(
  board: BoardDefinition,
  seats: PlayerSeat[],
  actorRoleIds: string[],
  actionType?: NightActionType,
): StepClaimSummary {
  const expectedCounts = getBoardExpectedRoleCounts(board, seats.length);
  const hasExactPreset = Boolean(board.presetCompositions?.[seats.length]);
  const allowScalingCounts =
    !hasExactPreset &&
    Boolean(board.presetPlayerCounts?.length || board.playerCountRange);
  const uniqueRoleIds = Array.from(new Set(actorRoleIds)).filter((roleId) =>
    // 孤狼嚴禁與團隊狼在 wolf_kill 步驟一起錄入，必須於各自專屬步驟才進行認領
    actionType === 'wolf_kill' ? !isLoneWolfRole(roleId) : true,
  );

  const roles: StepClaimRoleStatus[] = [];
  for (const roleId of uniqueRoleIds) {
    const expectedCount = expectedCounts[roleId] ?? 0;
    if (expectedCount <= 0) continue;
    const claimedSeats = seats
      .filter((seat) => seat.roleId === roleId)
      .map((seat) => seat.seatNumber)
      .sort((a, b) => a - b);
    const remainingCount = Math.max(0, expectedCount - claimedSeats.length);
    roles.push({
      roleId,
      expectedCount,
      claimedSeats,
      remainingCount,
    });
  }

  const totalExpected = roles.reduce((sum, r) => sum + r.expectedCount, 0);
  const totalClaimed = roles.reduce((sum, r) => sum + r.claimedSeats.length, 0);
  const requiresClaiming = roles.length > 0;
  const isComplete = !requiresClaiming
    ? true
    : (!hasExactPreset && (board.isFlexibleComposition || allowScalingCounts))
      ? totalClaimed > 0
      : roles.every((r) => r.remainingCount === 0);

  return {
    roles,
    requiresClaiming,
    isComplete,
    totalExpected,
    totalClaimed,
  };
}

/**
 * 實體發牌模式：取得目前尚未認領身分（roleId === null）的座號清單。
 */
export function getUnclaimedSeatNumbers(seats: PlayerSeat[]): number[] {
  return seats
    .filter((seat) => seat.roleId === null)
    .map((seat) => seat.seatNumber)
    .sort((a, b) => a - b);
}

/**
 * 實體發牌模式：第一晚結束結算時，自動將所有尚未認領身分（roleId === null）的座位
 * 補齊為當前板子對應的平民陣營基礎角色（如羊駝 alpaca、兔兔 bunny、或標準平民 villager）。
 */
export function finalizePhysicalDealVillagers(
  seats: PlayerSeat[],
  board?: BoardDefinition | null,
): PlayerSeat[] {
  const fallbackRoleId = board ? resolveUnclaimedRoleFallback(board, seats) : 'villager';
  return seats.map((seat) =>
    seat.roleId === null ? { ...seat, roleId: fallbackRoleId } : seat,
  );
}

/**
 * 線上發牌模式：依板子配置隨機洗牌並分配身分至所有座位（同時產出盜賊／盜寶大師底牌）。
 */
export function dealBoardRolesWithBottomCards(
  board: BoardDefinition,
  seats: PlayerSeat[],
  rng: () => number = Math.random,
): {
  seats: PlayerSeat[];
  thiefBottomCards: string[];
  treasureMasterBottomCards: string[];
  maskedWolfBottomCards: string[];
} {
  const activeComp = getBoardCompositionForPlayerCount(board, seats.length);
  const wolfPool: string[] = [];
  for (const slot of activeComp.wolf) {
    for (let i = 0; i < slot.count; i += 1) {
      wolfPool.push(slot.roleId);
    }
  }

  const otherPool: string[] = [];
  for (const slot of [...activeComp.good, ...(activeComp.thirdParty ?? [])]) {
    for (let i = 0; i < slot.count; i += 1) {
      otherPool.push(slot.roleId);
    }
  }

  const shuffle = (arr: string[]) => {
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
  };

  let pool: string[] = [];
  let thiefBottomCards: string[] = [];
  let treasureMasterBottomCards: string[] = [];
  let maskedWolfBottomCards: string[] = [];

  if (board.name.includes('獵殺潛狼')) {
    const wolfCount = seats.length === 12 ? 4 : seats.length === 10 ? 3 : 2;
    const hunterCount = Math.max(0, seats.length - wolfCount);
    pool = [
      ...Array<string>(wolfCount).fill('wolf'),
      ...Array<string>(hunterCount).fill('hunter'),
    ];
  } else if (board.id === '12p-cupid-thief') {
    const remaining = [...wolfPool, ...otherPool];
    const thiefIdx = remaining.indexOf('thief');
    if (thiefIdx !== -1) {
      remaining.splice(thiefIdx, 1);
    }
    const wolfRoleIds = new Set(board.composition.wolf.map((w) => w.roleId));
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const candidate = [...remaining];
      shuffle(candidate);
      const bottom = candidate.slice(seats.length - 1);
      if (bottom.length === 2 && bottom.every((id) => wolfRoleIds.has(id))) {
        continue;
      }
      thiefBottomCards = bottom;
      pool = ['thief', ...candidate.slice(0, seats.length - 1)];
      break;
    }
    if (pool.length === 0) {
      shuffle(remaining);
      thiefBottomCards = remaining.slice(seats.length - 1);
      pool = ['thief', ...remaining.slice(0, seats.length - 1)];
    }
  } else if (board.id === '10p-masked-wolf') {
    // 假面之夜（10 人局）：固定 3 狼 + 4 平民，從 5 張神職隨機抽出 2 張移入未上場蓋牌池，其餘 3 神上場
    const villagers = otherPool.filter((id) => id === 'villager');
    const gods = otherPool.filter((id) => id !== 'villager');
    shuffle(gods);
    const activeGodCount = Math.max(0, seats.length - wolfPool.length - villagers.length);
    const activeGods = gods.slice(0, activeGodCount);
    maskedWolfBottomCards = gods.slice(activeGodCount);
    pool = [...wolfPool, ...villagers, ...activeGods];
  } else if (board.id === '12p-treasure-master') {
    const remaining = [...wolfPool, ...otherPool];
    const tmIdx = remaining.indexOf('treasure_master');
    if (tmIdx !== -1) {
      remaining.splice(tmIdx, 1);
    }
    shuffle(remaining);
    treasureMasterBottomCards = remaining.slice(seats.length - 1);
    pool = ['treasure_master', ...remaining.slice(0, seats.length - 1)];
  } else if (wolfPool.length + otherPool.length >= seats.length) {
    shuffle(otherPool);
    const neededOthers = Math.max(0, seats.length - wolfPool.length);
    pool = [...wolfPool, ...otherPool.slice(0, neededOthers)].slice(0, seats.length);
  } else {
    pool = [...wolfPool, ...otherPool];
    const fillerRole = otherPool[0] ?? 'villager';
    while (pool.length < seats.length) {
      pool.push(fillerRole);
    }
  }

  shuffle(pool);

  return {
    seats: seats.map((seat, idx) => ({
      ...seat,
      roleId: pool[idx] ?? null,
    })),
    thiefBottomCards,
    treasureMasterBottomCards,
    maskedWolfBottomCards,
  };
}

/**
 * 線上發牌模式：依板子配置隨機洗牌並分配身分至所有座位（支援注入 rng 供單元測試驗證）。
 */
export function dealRandomRoles(
  board: BoardDefinition,
  seats: PlayerSeat[],
  rng: () => number = Math.random,
): PlayerSeat[] {
  return dealBoardRolesWithBottomCards(board, seats, rng).seats;
}
