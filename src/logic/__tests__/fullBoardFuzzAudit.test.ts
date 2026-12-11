import { describe, expect, it, vi } from 'vitest';
import nightConsoleRaw from '../../components/screens/NightConsoleScreen.tsx?raw';
import nightResolutionRaw from '../nightResolution.ts?raw';
import nightStepResetRaw from '../nightStepReset.ts?raw';

const logicSourceRawFiles = import.meta.glob<string>(
  ['../*.ts', '!../*.test.ts', '!../nightStepReset.ts'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
);

// 在 Node 測試環境注入記憶體版 localStorage，供 Zustand persist 中介層使用
vi.hoisted(() => {
  if (typeof globalThis.localStorage === 'undefined') {
    const store = new Map<string, string>();
    const memoryStorage: Storage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (key: string) => store.get(key) ?? null,
      key: (index: number) => Array.from(store.keys())[index] ?? null,
      removeItem: (key: string) => {
        store.delete(key);
      },
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };
    Object.defineProperty(globalThis, 'localStorage', {
      value: memoryStorage,
      configurable: true,
      writable: true,
    });
  }
});

import { ALL_BOARDS } from '../../data/boards';
import { ROLES_BY_ID } from '../../data/roles';
import { useGameStore } from '../../store/gameStore';
import {
  DEFAULT_RULE_OVERRIDES,
  canAnubisScale,
  canAssassinAssassinate,
  canAwakenedDreamCatcherDream,
  canAwakenedGargoyleConvert,
  canAwakenedGuardProtectNight,
  canAwakenedIdiotShield,
  canAwakenedWitchUseAntidote,
  canAwakenedWolfBeautyCharm,
  canAwakenedWolfKingGiveGun,
  canBeeWildHuntSting,
  canBigBadWolfExtraKill,
  canBigGreyWolfKill,
  canBlackBatShield,
  canCaptainBoard,
  canCrowCurse,
  canCupidLink,
  canDancerPickFloor,
  canSirenChooseWind,
  canDarkNightEnvoyShield,
  canDaylightScholarAct,
  canDemonHunterHunt,
  canDemonWolfCheck,
  canDreamCatcherDream,
  canEclipseMaidDevour,
  canEnchanterBewitch,
  canFortuneTellerMark,
  canFoxCubCharm,
  canGhostBrideChoose,
  canGreyWolfBossSteal,
  canGuardTarget,
  canHappySheepAct,
  canHybridChooseIdol,
  canJackRipperKill,
  canJackRipperSelectFanatic,
  canMagicianSwap,
  canMechWolfLearn,
  canMechWolfUseLearnedSkill,
  canMediumChannel,
  canMedusaPetrify,
  canMuteElderMute,
  canNightNobleChooseServant,
  canNightmareFear,
  canPandoraGift,
  canPandoraKnifeHolderAttack,
  canPenguinFreeze,
  canPerseusExecute,
  canPhantomWolfActivateInvincible,
  canPoisonerUsePoison,
  canPoliceDogAct,
  canPuppetChoose,
  canRadiantEarlShield,
  canScarletAttach,
  canScentPhantomLink,
  canSeedWolfInfect,
  canShadowChoose,
  canSilentNightMentorAct,
  canSocialiteFavor,
  canSuperGravekeeperChooseHeir,
  canThiefChooseCard,
  canTimeEclipseLock,
  canTreasureMasterChooseCard,
  canTricksterWolfSwap,
  canTroublemakerPrank,
  canTwinsGuard,
  canWardenTrade,
  canWitchUseAntidote,
  canWitchUsePoison,
  canWolfBeautyCharm,
  canWolfGirlConfess,
  canWolfRavenClawKill,
  canWolfWarlockSwap,
  canWolfYoungerBrotherAwakenedKill,
  canWolvesIdentifyLittleGirl,
  canXuXianBind,
  canZombieInfect,
  checkMandatoryNightTarget,
  checkVictory,
  countAliveFactions,
  createEmptyNightDraft,
  createInitialCombatState,
  createInitialConversionState,
  createInitialFinalBatchState,
  createInitialGargoyleState,
  createInitialHiddenWolfState,
  createInitialInterferenceState,
  createInitialPumpkinGhostState,
  createInitialThirdPartySpecialState,
  createInitialTreasureMasterState,
  dealBoardRolesWithBottomCards,
  evaluateNightStepLockState,
  getFortuneTellerAllowedKillSeats,
  getNightSteps,
  getStepClaimSummary,
  getTouchConfirmEventAfterStep,
  isFirstNightNoWolfKillBoard,
  isJackSecondIdentityBoard,
  isSeatWolfFaction,
  resolveActiveLuckyActorForNight,
  resolveNight,
  resolveShoot,
} from '../index';
import type {
  BoardDefinition,
  HostModeConfig,
  MerchantGiftItem,
  NightActionType,
  NightStepScript,
  PlayerSeat,
} from '../types';

const GAMES_PER_BOARD = 10;
const MAX_ROUNDS = 15;

/** 可重現偽亂數產生器（LCG），確保任何失敗案例皆可 100% 精準復現 */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function pickRandom<T>(items: T[], rng: () => number): T | null {
  if (items.length === 0) return null;
  return items[Math.floor(rng() * items.length)];
}

function pickDistinct<T>(items: T[], count: number, rng: () => number): T[] {
  const pool = [...items];
  const result: T[] = [];
  while (pool.length > 0 && result.length < count) {
    const idx = Math.floor(rng() * pool.length);
    result.push(pool.splice(idx, 1)[0]);
  }
  return result;
}

/** 驗證 5 項核心狀態不變量 */
function assertStateInvariants(
  board: BoardDefinition,
  contextTag: string,
  state: ReturnType<typeof useGameStore.getState>,
  tracker: {
    deadHistorySeats: Set<number>;
    revivedSeats: Set<number>;
    deadBeforeNight: Set<number>;
    lastCheckedNightRound: number;
  },
) {
  const { seats } = state;

  // 不變量 1：存活人數 + 死亡人數 === 總座位數，且座號完整不重複
  const aliveSeats = seats.filter((s) => s.isAlive);
  const deadSeats = seats.filter((s) => !s.isAlive);
  expect(
    aliveSeats.length + deadSeats.length,
    `${contextTag} 存活(${aliveSeats.length}) + 死亡(${deadSeats.length}) !== 總人數(${board.playerCount})`,
  ).toBe(board.playerCount);
  expect(seats.length, `${contextTag} 座位陣列長度不符`).toBe(board.playerCount);
  const uniqueSeatNumbers = new Set(seats.map((s) => s.seatNumber));
  expect(uniqueSeatNumbers.size, `${contextTag} 出現重複座號`).toBe(board.playerCount);
  for (let i = 1; i <= board.playerCount; i += 1) {
    expect(uniqueSeatNumbers.has(i), `${contextTag} 缺少 ${i} 號座位`).toBe(true);
  }

  // 不變量 2：無重複死亡座號（單晚內與跨回合）
  const latestNight = state.nightHistory[state.nightHistory.length - 1];
  if (latestNight && latestNight.round > tracker.lastCheckedNightRound) {
    const seenTonight = new Set<number>();
    for (const d of latestNight.deaths) {
      expect(
        seenTonight.has(d.seat),
        `${contextTag} 第 ${latestNight.round} 晚死亡名單出現重複座號 ${d.seat}（deaths=${JSON.stringify(latestNight.deaths)}）`,
      ).toBe(false);
      seenTonight.add(d.seat);

      expect(
        tracker.deadBeforeNight.has(d.seat) && !tracker.revivedSeats.has(d.seat),
        `${contextTag} 第 ${latestNight.round} 晚對早已死亡的 ${d.seat} 號重複宣告死亡（reason=${d.reason}）`,
      ).toBe(false);
    }

    // 不變量 3：已死亡玩家不再觸發非亡語技能（驗證當晚查驗產出不得來自開夜前已死玩家）
    const wasDeadBeforeNight = (roleId: string): boolean => {
      const roleSeats = seats.filter((s) => s.roleId === roleId);
      return roleSeats.length > 0 && roleSeats.every((s) => tracker.deadBeforeNight.has(s.seatNumber));
    };

    if (wasDeadBeforeNight('seer')) {
      expect(latestNight.seerResult, `${contextTag} 已死亡預言家不應產出 seerResult`).toBeNull();
    }
    if (wasDeadBeforeNight('psychic')) {
      expect(latestNight.psychicResult, `${contextTag} 已死亡通靈師不應產出 psychicResult`).toBeNull();
    }
    if (wasDeadBeforeNight('awakened_seer')) {
      expect(latestNight.awakenedSeerResult, `${contextTag} 已死亡覺醒預言家不應產出結果`).toBeNull();
    }
    if (wasDeadBeforeNight('lantern_seer')) {
      expect(latestNight.lanternSeerResult, `${contextTag} 已死亡燈影預言家不應產出結果`).toBeNull();
    }
    if (wasDeadBeforeNight('drunk_seer')) {
      expect(latestNight.drunkSeerResult, `${contextTag} 已死亡酒鬼預言家不應產出結果`).toBeNull();
    }
    if (wasDeadBeforeNight('fool_seer')) {
      expect(latestNight.foolSeerResult, `${contextTag} 已死亡愚言家不應產出結果`).toBeNull();
    }
    if (wasDeadBeforeNight('fox')) {
      expect(latestNight.foxResult, `${contextTag} 已死亡狐狸不應產出結果`).toBeNull();
    }
    if (wasDeadBeforeNight('gargoyle')) {
      expect(latestNight.gargoyleResult, `${contextTag} 已死亡石像鬼不應產出結果`).toBeNull();
    }
    if (wasDeadBeforeNight('wolf_witch')) {
      expect(latestNight.wolfWitchResult, `${contextTag} 已死亡狼巫不應產出結果`).toBeNull();
    }
    if (wasDeadBeforeNight('pure_white_maiden')) {
      expect(latestNight.pureWhiteResult, `${contextTag} 已死亡純白之女不應產出結果`).toBeNull();
    }
    if (wasDeadBeforeNight('demon_wolf')) {
      expect(latestNight.demonWolfResult, `${contextTag} 已死亡惡魔不應產出結果`).toBeNull();
    }
    if (wasDeadBeforeNight('pumpkin_ghost')) {
      expect(latestNight.pumpkinGhostResult, `${contextTag} 已死亡南瓜鬼不應產出結果`).toBeNull();
    }
    if (wasDeadBeforeNight('bear') && latestNight.bearRoar) {
      expect(
        latestNight.bearRoar.roared,
        `${contextTag} 已死亡的熊不應再咆哮`,
      ).toBe(false);
    }

    tracker.lastCheckedNightRound = latestNight.round;
  }

  // 更新累計死亡集合（若有人復活則移出）
  for (const s of seats) {
    if (!s.isAlive) {
      tracker.deadHistorySeats.add(s.seatNumber);
    } else if (tracker.deadHistorySeats.has(s.seatNumber)) {
      tracker.revivedSeats.add(s.seatNumber);
      tracker.deadHistorySeats.delete(s.seatNumber);
    }
  }

  // 不變量 3b：開槍清單中不可出現開夜前早已死亡的舊死者
  for (const shooter of state.pendingShooters) {
    expect(
      tracker.deadBeforeNight.has(shooter.seatNumber),
      `${contextTag} 已於先前出局的 ${shooter.seatNumber} 號竟再次進入 pendingShooters`,
    ).toBe(false);
  }

  // 不變量 4：勝負狀態合法且符合屠邊／屠城／綁票／第三方條件
  if (state.phase === 'game_over') {
    expect(
      ['good', 'wolf', 'third_party'],
      `${contextTag} 結束時 winner=${String(state.winner)} 不合法`,
    ).toContain(state.winner);
    expect(
      typeof state.winReason === 'string' && state.winReason.trim().length > 0,
      `${contextTag} 結束時缺少 winReason`,
    ).toBe(true);

    // 交叉覆核 checkVictory（包含一般判定與白天綁票判定）
    const baseCheck = checkVictory(seats, state.ruleOverrides, state.treasureMasterState, {
      conversionState: state.conversionState,
      thirdPartySpecialState: state.thirdPartySpecialState,
      wolfGirlState: state.wolfGirlState,
      boardId: state.selectedBoardId ?? undefined,
    });
    const tieLockCheck = checkVictory(seats, state.ruleOverrides, state.treasureMasterState, {
      conversionState: state.conversionState,
      thirdPartySpecialState: state.thirdPartySpecialState,
      wolfGirlState: state.wolfGirlState,
      boardId: state.selectedBoardId ?? undefined,
      checkDayVoteTieLock: true,
      sheriffState: state.sheriffState,
      combatState: state.combatState,
    });

    // 若為咒狐同結算覆蓋勝利，baseCheck.winner 可能是 good/wolf 而實際 winner 是 third_party
    const cursedFox = seats.find((s) => s.roleId === 'cursed_fox');
    const isCursedFoxCover =
      state.winner === 'third_party' &&
      Boolean(cursedFox) &&
      (baseCheck.winner !== null || tieLockCheck.winner !== null);
    const isWolfPriorityTie =
      state.winner === 'wolf' &&
      (baseCheck.winner === 'wolf' ||
        tieLockCheck.winner === 'wolf' ||
        (baseCheck.winner === 'good' && state.ruleOverrides.wolfKillPriority));

    const validWinners = new Set(
      [baseCheck.winner, tieLockCheck.winner].filter((w): w is NonNullable<typeof w> => w !== null),
    );
    if (!isCursedFoxCover && !isWolfPriorityTie) {
      expect(
        validWinners.has(state.winner!),
        `${contextTag} winner=${state.winner} (${state.winReason}) 與規則引擎覆核不符（base=${baseCheck.winner}, tieLock=${tieLockCheck.winner}, counts=${JSON.stringify(
          countAliveFactions(
            seats,
            state.ruleOverrides,
            state.treasureMasterState,
            state.conversionState,
            state.thirdPartySpecialState,
          ),
        )}）`,
      ).toBe(true);
    }

    // 若為狼人屠邊/屠城勝利（非綁票），額外確認存活好人邊確實歸零
    if (state.winner === 'wolf' && state.winReason && !state.winReason.includes('綁票')) {
      const counts = countAliveFactions(
        seats,
        state.ruleOverrides,
        state.treasureMasterState,
        state.conversionState,
        state.thirdPartySpecialState,
      );
      if (state.ruleOverrides.victoryMode === 'slaughter_all') {
        expect(
          counts.villagers === 0 && counts.gods === 0,
          `${contextTag} 屠城狼勝但仍有存活好人：${JSON.stringify(counts)}`,
        ).toBe(true);
      } else {
        expect(
          counts.villagers === 0 || counts.gods === 0,
          `${contextTag} 屠邊狼勝但神職與平民皆未歸零：${JSON.stringify(counts)}`,
        ).toBe(true);
      }
    }
    if (state.winner === 'good') {
      const counts = countAliveFactions(
        seats,
        state.ruleOverrides,
        state.treasureMasterState,
        state.conversionState,
        state.thirdPartySpecialState,
      );
      expect(
        counts.wolves,
        `${contextTag} 好人勝但場上仍有存活狼人：${JSON.stringify(counts)}`,
      ).toBe(0);
    }
  } else {
    expect(state.winner, `${contextTag} 遊戲尚未結束但 winner 不為 null`).toBeNull();
  }

  // 不變量 5：警徽狀態一致性（非延遲死訊階段時，有效警長若出局必觸發 pendingBadgeTransferFrom）
  if (
    state.pendingNightAnnouncement === null &&
    state.sheriffState.badgeStatus === 'active' &&
    state.sheriffState.sheriffSeat !== null
  ) {
    const sheriffSeatObj = seats.find((s) => s.seatNumber === state.sheriffState.sheriffSeat);
    if (sheriffSeatObj && !sheriffSeatObj.isAlive) {
      expect(
        state.sheriffState.pendingBadgeTransferFrom,
        `${contextTag} 警長 ${state.sheriffState.sheriffSeat} 號已出局但 badgeStatus 仍為 active 且未標記 pendingBadgeTransferFrom`,
      ).toBe(state.sheriffState.sheriffSeat);
    }
  }
}

/** 依照步驟 actionType 隨機挑選合法目標並寫入 currentNightDraft */
function applyRandomValidNightAction(
  board: BoardDefinition,
  step: NightStepScript,
  rng: () => number,
  plannedRoleBySeat: Map<number, string>,
) {
  const state = useGameStore.getState();
  const { seats, round, currentNightDraft: draft, ruleOverrides } = state;
  const alive = seats.filter((s) => s.isAlive);
  const aliveNums = alive.map((s) => s.seatNumber);
  const deadNums = seats.filter((s) => !s.isAlive).map((s) => s.seatNumber);

  const combatState = state.combatState ?? createInitialCombatState();
  const conversionState = state.conversionState ?? createInitialConversionState();
  const thirdPartySpecialState =
    state.thirdPartySpecialState ?? createInitialThirdPartySpecialState();
  const interferenceState = state.interferenceState ?? createInitialInterferenceState();
  const finalBatchState = state.finalBatchState ?? createInitialFinalBatchState();
  const treasureMasterState = state.treasureMasterState ?? createInitialTreasureMasterState();
  const hiddenWolfState = state.hiddenWolfState ?? createInitialHiddenWolfState();
  const gargoyleState = state.gargoyleState ?? createInitialGargoyleState();
  const pumpkinGhostState = state.pumpkinGhostState ?? createInitialPumpkinGhostState();

  const lockEval = evaluateNightStepLockState({
    step,
    round,
    seats,
    draft,
    isClaimStage: false,
    witchAntidoteUsed: state.witchAntidoteUsed,
    witchPoisonUsed: state.witchPoisonUsed,
    foxLostAbility: state.foxLostAbility ?? false,
    pumpkinGhostState,
    combatState,
    thirdPartySpecialState,
    firstNightNoWolfKill: isFirstNightNoWolfKillBoard(board),
    conversionState,
    finalBatchState,
    interferenceState,
    hiddenWolfState,
    gargoyleState,
    treasureMasterState,
    boardId: board.id,
  });

  if (lockEval.locked) {
    return;
  }

  let pendingTarget: number | null = null;
  let pendingDualTargets: [number | null, number | null] = [null, null];
  let pendingMultiTargets: number[] = [];

  const update = state.updateNightDraft;

  switch (step.actionType) {
    case 'wolf_kill': {
      // 種狼感染有小機率發動
      const seedWolf = seats.find((s) => s.roleId === 'seed_wolf' && s.isAlive);
      if (seedWolf && !state.seedWolfState?.infectUsed && rng() < 0.35) {
        const infectCandidates = aliveNums.filter(
          (n) => canSeedWolfInfect(seats, state.seedWolfState ?? { infectUsed: false, infectedSeat: null }, n).allowed,
        );
        const target = pickRandom(infectCandidates, rng);
        if (target !== null) {
          pendingTarget = target;
          update({ wolfTarget: null, seedWolfInfectTarget: target });
          break;
        }
      }
      // 狼刀：須遵守煉金魔女「未明之霧」與占卜師限制，且狼美／惡靈騎士／惡魔／梅杜莎／覺醒狼美不可自刀
      let allowedWolfPool = alive.filter(
        (s) =>
          s.roleId !== 'wolf_beauty' &&
          s.roleId !== 'evil_knight' &&
          s.roleId !== 'demon_wolf' &&
          s.roleId !== 'medusa' &&
          s.roleId !== 'awakened_wolf_beauty',
      );
      if (draft.alchemyFogTargets && draft.alchemyFogTargets.length === 3) {
        const fogSet = new Set(draft.alchemyFogTargets);
        allowedWolfPool = allowedWolfPool.filter((s) => fogSet.has(s.seatNumber));
      }
      const fortuneAllowed =
        draft.fortuneTellerMarkTarget != null
          ? getFortuneTellerAllowedKillSeats(seats, draft.fortuneTellerMarkTarget)
          : null;
      if (fortuneAllowed && fortuneAllowed.length > 0) {
        const ftSet = new Set(fortuneAllowed);
        allowedWolfPool = allowedWolfPool.filter((s) => ftSet.has(s.seatNumber));
      }
      const nonWolfAlive = allowedWolfPool.filter((s) => !isSeatWolfFaction(s)).map((s) => s.seatNumber);
      let pool = nonWolfAlive.length > 0 ? nonWolfAlive : allowedWolfPool.map((s) => s.seatNumber);
      // 若本板存在女巫行動後的二次狼刀步驟，且女巫已使用解藥並受自救規則限制，避免二次狼刀覆蓋為女巫本人
      if (draft.witchUseAntidote && ruleOverrides.witchSelfSave !== 'always') {
        const witchSeatNum = seats.find((s) => s.roleId === 'witch' && s.isAlive)?.seatNumber;
        if (witchSeatNum != null && pool.length > 1) {
          pool = pool.filter((n) => n !== witchSeatNum);
        }
      }
      const target = pickRandom(pool, rng);
      pendingTarget = target;
      update({ wolfTarget: target, seedWolfInfectTarget: null });
      break;
    }

    case 'guard_protect': {
      const candidates = aliveNums.filter(
        (n) => canGuardTarget(state.lastGuardedSeat, n, seats).allowed,
      );
      const target = rng() < 0.85 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ guardTarget: target });
      break;
    }

    case 'witch_action': {
      const canSave = canWitchUseAntidote(
        seats,
        round,
        draft.wolfTarget,
        state.witchAntidoteUsed,
        ruleOverrides,
      ).allowed;
      if (canSave && rng() < 0.45) {
        update({ witchUseAntidote: true, witchPoisonTarget: null });
      } else {
        const poisonCandidates = aliveNums.filter(
          (n) => canWitchUsePoison(seats, false, n, state.witchPoisonUsed).allowed,
        );
        const poisonTarget = rng() < 0.4 ? pickRandom(poisonCandidates, rng) : null;
        pendingTarget = poisonTarget;
        update({ witchUseAntidote: false, witchPoisonTarget: poisonTarget });
      }
      break;
    }

    case 'poisoner_poison': {
      const candidates = aliveNums.filter(
        (n) => canPoisonerUsePoison(seats, n, state.poisonerPoisonUsed ?? false).allowed,
      );
      const target = rng() < 0.5 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ poisonerTarget: target });
      break;
    }

    case 'seer_check': {
      const self = seats.find((s) => s.roleId === 'seer')?.seatNumber;
      const target = pickRandom(aliveNums.filter((n) => n !== self), rng);
      pendingTarget = target;
      update({ seerCheckTarget: target });
      break;
    }

    case 'psychic_check': {
      const self = seats.find((s) => s.roleId === 'psychic')?.seatNumber;
      const target = pickRandom(aliveNums.filter((n) => n !== self), rng);
      pendingTarget = target;
      update({ psychicCheckTarget: target });
      break;
    }

    case 'mech_wolf_learn': {
      const candidates = aliveNums.filter(
        (n) => canMechWolfLearn(seats, n, ruleOverrides, round).allowed,
      );
      const target = pickRandom(candidates, rng);
      pendingTarget = target;
      update({ mechWolfLearnTarget: target });
      break;
    }

    case 'mech_wolf_night_action': {
      const candidates = aliveNums.filter(
        (n) => canMechWolfUseLearnedSkill(state.mechWolfState, seats, n, round).allowed,
      );
      const target = rng() < 0.7 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ mechWolfSkillTarget: target });
      break;
    }

    case 'wolf_beauty_charm': {
      const candidates = aliveNums.filter(
        (n) => canWolfBeautyCharm(seats, state.lastCharmedSeat, n).allowed,
      );
      const target = rng() < 0.8 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ wolfBeautyCharmTarget: target });
      break;
    }

    case 'dream_catcher_dream': {
      const candidates = aliveNums.filter((n) => canDreamCatcherDream(seats, n).allowed);
      const target = pickRandom(candidates, rng);
      pendingTarget = target;
      update({ dreamCatcherTarget: target });
      break;
    }

    case 'wolf_girl_confess': {
      // 狼女孩睜眼時所有小狼會舉手，故實戰中狼女孩已知舉手的小狼座號並避開
      const candidates = aliveNums.filter((n) => {
        if (!canWolfGirlConfess(seats, n, round).allowed) return false;
        const plannedRole = plannedRoleBySeat.get(n);
        if (plannedRole && ROLES_BY_ID[plannedRole]?.faction === 'wolf') return false;
        return true;
      });
      const target = pickRandom(candidates, rng);
      pendingTarget = target;
      update({ wolfGirlConfessTarget: target });
      break;
    }

    case 'treasure_master_choose': {
      const validCards = treasureMasterState.bottomCards.filter(
        (roleId) =>
          canTreasureMasterChooseCard(treasureMasterState, seats, roleId, { allowSkip: false })
            .allowed,
      );
      const chosen = pickRandom(validCards, rng);
      update({ treasureMasterCardRoleId: chosen });
      break;
    }

    case 'nightmare_fear': {
      const candidates = aliveNums.filter(
        (n) => canNightmareFear(seats, state.lastFearedSeat ?? null, n, round).allowed,
      );
      const target = rng() < 0.75 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ nightmareFearTarget: target });
      break;
    }

    case 'hybrid_choose': {
      const candidates = aliveNums.filter(
        (n) => canHybridChooseIdol(seats, n, round).allowed,
      );
      const target = pickRandom(candidates, rng);
      pendingTarget = target;
      update({ hybridIdolTarget: target });
      break;
    }

    case 'awakened_seer_check': {
      const pair = pickDistinct(aliveNums, 2, rng);
      if (pair.length === 2) {
        pendingDualTargets = [pair[0], pair[1]];
        update({ awakenedSeerTargets: pendingDualTargets });
      }
      break;
    }

    case 'lantern_seer_check': {
      const self = seats.find((s) => s.roleId === 'lantern_seer')?.seatNumber;
      const target = pickRandom(aliveNums.filter((n) => n !== self), rng);
      pendingTarget = target;
      update({ lanternSeerCheckTarget: target });
      break;
    }

    case 'drunk_seer_check': {
      const self = seats.find((s) => s.roleId === 'drunk_seer')?.seatNumber;
      const target = pickRandom(aliveNums.filter((n) => n !== self), rng);
      pendingTarget = target;
      update({ drunkSeerCheckTarget: target, drunkSeerManualResult: null });
      break;
    }

    case 'fool_seer_check': {
      const self = seats.find((s) => s.roleId === 'fool_seer')?.seatNumber;
      const target = pickRandom(aliveNums.filter((n) => n !== self), rng);
      pendingTarget = target;
      update({ foolSeerCheckTarget: target });
      break;
    }

    case 'fox_check': {
      const target = pickRandom(aliveNums, rng);
      pendingTarget = target;
      update({ foxCheckTarget: target });
      break;
    }

    case 'gargoyle_check': {
      const self = seats.find((s) => s.roleId === 'gargoyle')?.seatNumber;
      const target = pickRandom(aliveNums.filter((n) => n !== self), rng);
      pendingTarget = target;
      update({ gargoyleCheckTarget: target });
      break;
    }

    case 'wolf_witch_check': {
      const nonWolves = alive.filter((s) => !isSeatWolfFaction(s)).map((s) => s.seatNumber);
      const target = pickRandom(nonWolves, rng);
      pendingTarget = target;
      update({ wolfWitchCheckTarget: target });
      break;
    }

    case 'pure_white_check': {
      const self = seats.find((s) => s.roleId === 'pure_white_maiden')?.seatNumber;
      const target = pickRandom(aliveNums.filter((n) => n !== self), rng);
      pendingTarget = target;
      update({ pureWhiteCheckTarget: target });
      break;
    }

    case 'demon_wolf_check': {
      const candidates = aliveNums.filter((n) => canDemonWolfCheck(seats, n).allowed);
      const target = pickRandom(candidates, rng);
      pendingTarget = target;
      update({ demonWolfCheckTarget: target });
      break;
    }

    case 'pumpkin_ghost_check': {
      const self = seats.find((s) => s.roleId === 'pumpkin_ghost')?.seatNumber;
      const target = pickRandom(aliveNums.filter((n) => n !== self), rng);
      pendingTarget = target;
      update({ pumpkinGhostCheckTarget: target });
      break;
    }

    case 'super_gravekeeper_action': {
      const candidates = aliveNums.filter(
        (n) => canSuperGravekeeperChooseHeir(seats, n).allowed,
      );
      const target = pickRandom(candidates, rng);
      pendingTarget = target;
      update({ superGravekeeperHeirTarget: target });
      break;
    }

    case 'awakened_dream_catcher_dream': {
      const candidates = aliveNums.filter(
        (n) =>
          canAwakenedDreamCatcherDream(seats, state.lastAwakenedDreamTarget ?? null, n).allowed,
      );
      const target = pickRandom(candidates, rng);
      pendingTarget = target;
      update({ awakenedDreamTarget: target });
      break;
    }

    case 'awakened_dream_catcher_judge': {
      update({ awakenedDreamKillTarget: round >= 2 && rng() < 0.5 });
      break;
    }

    case 'magician_swap': {
      const pair = pickDistinct(aliveNums, 2, rng);
      if (
        pair.length === 2 &&
        canMagicianSwap(seats, interferenceState, [pair[0], pair[1]]).allowed &&
        rng() < 0.7
      ) {
        pendingDualTargets = [pair[0], pair[1]];
        update({ magicianSwapPair: pendingDualTargets });
      }
      break;
    }

    case 'wolf_warlock_swap': {
      const pair = pickDistinct(aliveNums, 2, rng);
      if (
        pair.length === 2 &&
        canWolfWarlockSwap(seats, interferenceState, [pair[0], pair[1]]).allowed &&
        rng() < 0.7
      ) {
        pendingDualTargets = [pair[0], pair[1]];
        update({ wolfWarlockSwapPair: pendingDualTargets });
      }
      break;
    }

    case 'trickster_wolf_swap': {
      const pair = pickDistinct(aliveNums, 2, rng);
      if (
        pair.length === 2 &&
        canTricksterWolfSwap(seats, interferenceState, [pair[0], pair[1]]).allowed &&
        rng() < 0.7
      ) {
        pendingDualTargets = [pair[0], pair[1]];
        update({ tricksterSwapPair: pendingDualTargets });
      }
      break;
    }

    case 'troublemaker_prank': {
      const candidates = aliveNums.filter(
        (n) => canTroublemakerPrank(seats, interferenceState.lastTroublemakerTarget, n).allowed,
      );
      const target = rng() < 0.7 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ troublemakerTarget: target });
      break;
    }

    case 'time_eclipse_lock': {
      const candidates = aliveNums.filter(
        (n) => canTimeEclipseLock(seats, interferenceState, n).allowed,
      );
      const target = rng() < 0.7 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ timeEclipseTarget: target });
      break;
    }

    case 'penguin_freeze': {
      const candidates = aliveNums.filter(
        (n) => canPenguinFreeze(seats, interferenceState.lastPenguinTarget, n).allowed,
      );
      const target = rng() < 0.7 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ penguinFreezeTarget: target });
      break;
    }

    case 'fox_cub_charm': {
      const candidates = aliveNums.filter(
        (n) => canFoxCubCharm(seats, interferenceState.foxCubUsed, n, round).allowed,
      );
      const target = rng() < 0.7 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ foxCubCharmTarget: target });
      break;
    }

    case 'mute_elder_mute': {
      const candidates = aliveNums.filter(
        (n) => canMuteElderMute(seats, n).allowed,
      );
      const target = rng() < 0.7 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ muteElderTarget: target });
      break;
    }

    case 'medusa_petrify': {
      const candidates = aliveNums.filter(
        (n) => canMedusaPetrify(seats, interferenceState.lastMedusaTarget, n).allowed,
      );
      const target = rng() < 0.7 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ medusaPetrifyTarget: target });
      break;
    }

    case 'silent_night_mentor_action': {
      const mode: 'amplify' | 'weaken' = rng() < 0.5 ? 'amplify' : 'weaken';
      const candidates = aliveNums.filter(
        (n) => canSilentNightMentorAct(seats, interferenceState, mode, n, round).allowed,
      );
      const target = rng() < 0.7 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({
        silentNightMentorMode: target !== null ? mode : null,
        silentNightMentorTarget: target,
      });
      break;
    }

    case 'daylight_scholar_action': {
      const mode: 'amplify' | 'weaken' = rng() < 0.5 ? 'amplify' : 'weaken';
      const candidates = aliveNums.filter(
        (n) => canDaylightScholarAct(seats, interferenceState, mode, n, round).allowed,
      );
      const target = rng() < 0.7 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({
        daylightScholarMode: target !== null ? mode : null,
        daylightScholarTarget: target,
      });
      break;
    }

    case 'fortune_teller_mark': {
      const candidates = aliveNums.filter(
        (n) => canFortuneTellerMark(seats, interferenceState.fortuneTellerUsed, n).allowed,
      );
      const target = rng() < 0.6 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ fortuneTellerMarkTarget: target });
      break;
    }

    case 'radiant_earl_shield': {
      const candidates = aliveNums.filter(
        (n) => canRadiantEarlShield(seats, interferenceState.lastRadiantEarlTarget, n, round).allowed,
      );
      const target = rng() < 0.7 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ radiantEarlTarget: target });
      break;
    }

    case 'socialite_favor': {
      const candidates = aliveNums.filter(
        (n) => canSocialiteFavor(seats, interferenceState.lastSocialiteTarget, n).allowed,
      );
      const target = rng() < 0.7 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ socialiteTarget: target });
      break;
    }

    case 'enchanter_bewitch': {
      const candidates = aliveNums.filter(
        (n) => canEnchanterBewitch(seats, n).allowed,
      );
      const target = rng() < 0.7 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ enchanterTarget: target });
      break;
    }

    case 'black_bat_shield': {
      const candidates = aliveNums.filter(
        (n) => canBlackBatShield(seats, interferenceState, n).allowed,
      );
      const target = rng() < 0.7 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ blackBatTarget: target });
      break;
    }

    case 'dark_night_envoy_shield': {
      const candidates = aliveNums.filter(
        (n) => canDarkNightEnvoyShield(seats, interferenceState.lastDarkNightEnvoyTarget, n).allowed,
      );
      const target = rng() < 0.7 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ darkNightEnvoyTarget: target });
      break;
    }

    case 'alchemy_witch_fog': {
      if (!interferenceState.alchemyFogUsed && aliveNums.length >= 3 && rng() < 0.5) {
        pendingMultiTargets = pickDistinct(aliveNums, 3, rng);
        update({ alchemyFogTargets: pendingMultiTargets });
      }
      break;
    }

    case 'awakened_witch_action': {
      const canAwSave = canAwakenedWitchUseAntidote(
        seats,
        round,
        draft.wolfTarget,
        interferenceState.awakenedWitchAntidoteUsed,
        ruleOverrides,
      ).allowed;
      if (canAwSave && rng() < 0.45) {
        update({
          awakenedWitchUseAntidote: true,
          awakenedWitchPoisonTarget: null,
          awakenedWitchHelpers: [],
          awakenedWitchHelpersApproved: false,
        });
      } else if (interferenceState.awakenedWitchPoisonsUsed < 3 && rng() < 0.4) {
        const needed = interferenceState.awakenedWitchPoisonsUsed + 1;
        const helperPool = aliveNums.filter(
          (n) => !interferenceState.awakenedWitchUsedHelpers.includes(n),
        );
        const target = pickRandom(aliveNums, rng);
        if (target !== null && helperPool.length >= needed) {
          pendingTarget = target;
          pendingMultiTargets = pickDistinct(helperPool, needed, rng);
          update({
            awakenedWitchUseAntidote: false,
            awakenedWitchPoisonTarget: target,
            awakenedWitchHelpers: pendingMultiTargets,
            awakenedWitchHelpersApproved: rng() < 0.8,
          });
        }
      }
      break;
    }

    case 'demon_hunter_hunt': {
      const candidates = aliveNums.filter((n) => canDemonHunterHunt(seats, n, round).allowed);
      const target = rng() < 0.75 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ demonHunterTarget: target });
      break;
    }

    case 'wolf_raven_claw_kill': {
      const candidates = aliveNums.filter(
        (n) => canWolfRavenClawKill(seats, combatState, n).allowed,
      );
      const target = rng() < 0.7 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ wolfRavenClawKillTarget: target });
      break;
    }

    case 'assassin_wolf_assassinate': {
      const rolePool = Array.from(
        new Set(seats.map((s) => s.roleId).filter((r): r is string => Boolean(r))),
      );
      const guessed = pickRandom(rolePool, rng);
      const candidates = aliveNums.filter(
        (n) => canAssassinAssassinate(seats, n, guessed, round).allowed,
      );
      const target = rng() < 0.5 ? pickRandom(candidates, rng) : null;
      if (target !== null && guessed) {
        pendingTarget = target;
        update({
          assassinTarget: target,
          assassinGuessedRoleId: guessed,
        });
      }
      break;
    }

    case 'big_bad_wolf_kill': {
      const candidates = aliveNums.filter(
        (n) => canBigBadWolfExtraKill(seats, n).allowed,
      );
      const target = rng() < 0.7 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ bigBadWolfKillTarget: target });
      break;
    }

    case 'big_grey_wolf_kill': {
      const fortuneAllowed =
        draft.fortuneTellerMarkTarget != null
          ? getFortuneTellerAllowedKillSeats(seats, draft.fortuneTellerMarkTarget)
          : null;
      const candidates = aliveNums.filter(
        (n) => canBigGreyWolfKill(seats, combatState, n, round, fortuneAllowed).allowed,
      );
      const target = rng() < 0.7 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ bigGreyWolfKillTarget: target });
      break;
    }

    case 'wolf_younger_brother_kill': {
      const candidates = aliveNums.filter(
        (n) => canWolfYoungerBrotherAwakenedKill(seats, combatState, n).allowed,
      );
      const target = rng() < 0.7 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ wolfYoungerBrotherKillTarget: target });
      break;
    }

    case 'bee_wild_hunt_sting': {
      if (round >= 2 && !combatState.beeWildHuntLostAbility && aliveNums.length >= 1 && rng() < 0.65) {
        const a = pickRandom(aliveNums, rng);
        const b = pickRandom(aliveNums, rng);
        if (a !== null && b !== null && canBeeWildHuntSting(seats, combatState, [a, b], round).allowed) {
          pendingDualTargets = [a, b];
          update({ beeWildHuntTargets: pendingDualTargets });
        }
      }
      break;
    }

    case 'perseus_execute': {
      const candidates = aliveNums.filter(
        (n) => canPerseusExecute(seats, combatState, n, round).allowed,
      );
      const target = rng() < 0.6 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ perseusExecuteTarget: target });
      break;
    }

    case 'anubis_scale': {
      if (round >= 2 && deadNums.length > 0 && aliveNums.length > 0 && rng() < 0.7) {
        const validDead = deadNums.filter((n) => !combatState.anubisUsedSeats.includes(n));
        const validAlive = aliveNums.filter((n) => !combatState.anubisUsedSeats.includes(n));
        const d = pickRandom(validDead, rng);
        const a = pickRandom(validAlive, rng);
        if (d !== null && a !== null && canAnubisScale(seats, combatState, d, a, round).allowed) {
          pendingDualTargets = [d, a];
          update({ anubisDeadSeat: d, anubisAliveSeat: a });
        }
      }
      break;
    }

    case 'awakened_wolf_king_give_gun': {
      const candidates = aliveNums.filter(
        (n) => canAwakenedWolfKingGiveGun(seats, combatState, n).allowed,
      );
      const target = rng() < 0.6 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ awakenedWolfKingGiveGunTarget: target });
      break;
    }

    case 'awakened_wolf_beauty_charm': {
      const candidates = aliveNums.filter(
        (n) => canAwakenedWolfBeautyCharm(seats, combatState, n, round).allowed,
      );
      const target = rng() < 0.75 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ awakenedWolfBeautyCharmTarget: target });
      break;
    }

    case 'scarlet_wolf_king_attach': {
      const candidates = aliveNums.filter(
        (n) => canScarletAttach(seats, combatState, n).allowed,
      );
      const target = rng() < 0.75 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ scarletAttachTarget: target });
      break;
    }

    case 'night_noble_servant': {
      const candidates = aliveNums.filter(
        (n) => canNightNobleChooseServant(seats, combatState, n, round).allowed,
      );
      const target = rng() < 0.75 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ nightNobleServantTarget: target });
      break;
    }

    case 'awakened_idiot_shield': {
      const candidates = aliveNums.filter(
        (n) => canAwakenedIdiotShield(seats, combatState, n).allowed,
      );
      const target = rng() < 0.75 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ awakenedIdiotShieldTarget: target });
      break;
    }

    case 'warden_wolf_trade': {
      const pool = aliveNums.filter((n) => !combatState.wardenTradedSeats.includes(n));
      const pair = pickDistinct(pool, 2, rng);
      if (
        round >= 2 &&
        pair.length === 2 &&
        canWardenTrade(seats, combatState, [pair[0], pair[1]], round).allowed &&
        rng() < 0.6
      ) {
        pendingDualTargets = [pair[0], pair[1]];
        update({
          wardenTradePair: pendingDualTargets,
          wardenTradeChoices: [rng() < 0.5 ? 'trade' : 'betray', rng() < 0.5 ? 'trade' : 'betray'],
        });
      }
      break;
    }

    case 'cupid_link': {
      const pair = pickDistinct(aliveNums, 2, rng);
      if (round === 1 && pair.length === 2 && canCupidLink(seats, [pair[0], pair[1]], round).allowed) {
        pendingDualTargets = [pair[0], pair[1]];
        update({ cupidLoversPair: pendingDualTargets });
      }
      break;
    }

    case 'ghost_bride_link': {
      if (round === 1) {
        const brideSeat = seats.find((s) => s.roleId === 'ghost_bride')?.seatNumber;
        const pair = pickDistinct(
          aliveNums.filter((n) => n !== brideSeat),
          2,
          rng,
        );
        if (pair.length === 2 && canGhostBrideChoose(seats, pair[0], pair[1], round).allowed) {
          pendingDualTargets = [pair[0], pair[1]];
          update({ ghostBrideGroomTarget: pair[0], ghostBrideWitnessTarget: pair[1] });
        }
      } else {
        const target = pickRandom(aliveNums, rng);
        pendingTarget = target;
        update({ ghostBrideKillTarget: target });
      }
      break;
    }

    case 'scent_phantom_link': {
      if (!conversionState.scentPhantomTriggered) {
        const pair = pickDistinct(aliveNums, 2, rng);
        if (
          pair.length === 2 &&
          canScentPhantomLink(seats, conversionState, [pair[0], pair[1]]).allowed
        ) {
          pendingDualTargets = [pair[0], pair[1]];
          update({ scentPhantomChainPair: pendingDualTargets });
        }
      }
      break;
    }

    case 'twins_guard': {
      const candidates = aliveNums.filter(
        (n) => canTwinsGuard(seats, conversionState, n, round).allowed,
      );
      const target = rng() < 0.7 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ twinsGuardTarget: target });
      break;
    }

    case 'white_snake_action': {
      if (conversionState.whiteSnakeUnlockedAttack) {
        const self = seats.find((s) => s.roleId === 'white_snake_seer')?.seatNumber;
        const target = pickRandom(aliveNums.filter((n) => n !== self), rng);
        pendingTarget = target;
        update({ whiteSnakeTarget: target });
      }
      break;
    }

    case 'xu_xian_action': {
      if (!conversionState.xuXianTriggered) {
        const lastPair: number[] = conversionState.xuXianLastBoundPair ?? [];
        const pool = aliveNums.filter((n) => !lastPair.includes(n));
        const pair = pickDistinct(pool, 2, rng);
        if (pair.length === 2 && canXuXianBind(seats, conversionState, [pair[0], pair[1]]).allowed) {
          pendingDualTargets = [pair[0], pair[1]];
          update({ xuXianBindPair: pendingDualTargets });
        }
      }
      break;
    }

    case 'awakened_gargoyle_convert': {
      const aliveGargoyles = seats
        .filter((s) => s.roleId === 'awakened_gargoyle' && s.isAlive)
        .sort((a, b) => a.seatNumber - b.seatNumber);
      const actorSeatNumber =
        aliveGargoyles.length >= 2
          ? step.stepId === 'awakened_gargoyle_convert_2'
            ? aliveGargoyles[1]?.seatNumber
            : aliveGargoyles[0]?.seatNumber
          : undefined;
      const candidates = aliveNums.filter(
        (n) =>
          canAwakenedGargoyleConvert(seats, n, round, {
            boardId: board.id,
            actorSeatNumber,
          }).allowed,
      );
      const target = pickRandom(candidates, rng);
      if (target !== null) {
        pendingTarget = target;
        if (step.stepId === 'awakened_gargoyle_convert_2') {
          const prevList = draft.awakenedGargoyleConvertTargets ?? [];
          const first = prevList[0] ?? draft.awakenedGargoyleConvertTarget ?? null;
          update({
            awakenedGargoyleConvertTarget: target,
            awakenedGargoyleConvertTargets: [...(first !== null ? [first] : []), target],
          });
        } else {
          update({
            awakenedGargoyleConvertTarget: target,
            awakenedGargoyleConvertTargets: [target],
          });
        }
      }
      break;
    }

    case 'awakened_lonely_girl_choose': {
      if (round === 1) {
        const self = seats.find((s) => s.roleId === 'awakened_lonely_girl')?.seatNumber;
        const target = pickRandom(aliveNums.filter((n) => n !== self), rng);
        pendingTarget = target;
        update({ awakenedLonelyGirlIdolTarget: target });
      }
      break;
    }

    case 'wild_child_choose': {
      if (round === 1) {
        const self = seats.find((s) => s.roleId === 'wild_child')?.seatNumber;
        const target = pickRandom(aliveNums.filter((n) => n !== self), rng);
        pendingTarget = target;
        update({ wildChildIdolTarget: target });
      }
      break;
    }

    case 'shadow_choose': {
      if (round === 1) {
        const candidates = aliveNums.filter((n) => canShadowChoose(seats, n, round).allowed);
        const target = pickRandom(candidates, rng);
        pendingTarget = target;
        update({ shadowMasterTarget: target });
      } else if (conversionState.shadowAvengerThirdParty) {
        const target = pickRandom(aliveNums, rng);
        pendingTarget = target;
        update({ shadowAvengerKillTarget: target });
      }
      break;
    }

    case 'puppet_wolf_choose': {
      const candidates = aliveNums.filter((n) => canPuppetChoose(seats, n, round).allowed);
      const target = pickRandom(candidates, rng);
      pendingTarget = target;
      update({ puppetTarget: target });
      break;
    }

    case 'zombie_infect': {
      const pool = aliveNums.filter((n) => {
        const seat = seats.find((s) => s.seatNumber === n);
        return seat?.roleId !== 'zombie' && !conversionState.zombieInfectedSeats.includes(n);
      });
      const picked = pickDistinct(pool, Math.min(2, pool.length), rng);
      if (picked.length > 0 && canZombieInfect(seats, conversionState, picked).allowed) {
        pendingMultiTargets = picked;
        update({ zombieInfectTargets: picked });
      }
      break;
    }

    case 'chameleon_wolf_choose': {
      if (round === 1) {
        const pool = alive
          .filter((s) => s.roleId !== 'chameleon_wolf_king' && !isSeatWolfFaction(s))
          .map((s) => s.seatNumber);
        const target = pickRandom(pool, rng);
        pendingTarget = target;
        update({ chameleonWolfTarget: target });
      }
      break;
    }

    case 'thief_choose': {
      const bottomCards = state.thiefBottomCards ?? conversionState.thiefBottomCards ?? [];
      const validCards = bottomCards.filter((id) => canThiefChooseCard(bottomCards, id).allowed);
      const chosen = pickRandom(validCards, rng);
      update({ thiefChosenRoleId: chosen });
      break;
    }

    case 'jack_ripper_action': {
      const isSecondId = isJackSecondIdentityBoard(seats, board.id);
      if (isSecondId && round === 1) {
        const candidates = aliveNums.filter(
          (n) => canJackRipperSelectFanatic(seats, n, round, board.id).allowed,
        );
        const target = pickRandom(candidates, rng);
        pendingTarget = target;
        update({ jackRipperFanaticTarget: target });
      } else {
        const candidates = aliveNums.filter(
          (n) => canJackRipperKill(seats, conversionState, n, round, board.id).allowed,
        );
        const target = rng() < 0.8 ? pickRandom(candidates, rng) : null;
        pendingTarget = target;
        update({ jackRipperKillTarget: target });
      }
      break;
    }

    case 'pandora_gift': {
      const item = thirdPartySpecialState.pandoraRemainingBoxes[0];
      if (item) {
        const candidates = aliveNums.filter(
          (n) => canPandoraGift(seats, thirdPartySpecialState, n, item).allowed,
        );
        const target = pickRandom(candidates, rng);
        if (target !== null) {
          pendingTarget = target;
          update({ pandoraGiftTarget: target, pandoraGiftItem: item });
        }
      }
      break;
    }

    case 'pandora_knife': {
      const candidates = aliveNums.filter(
        (n) => canPandoraKnifeHolderAttack(seats, thirdPartySpecialState, n).allowed,
      );
      const target = rng() < 0.7 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ pandoraKnifeTarget: target });
      break;
    }

    case 'sleeping_beauty_pick': {
      const self = seats.find((s) => s.roleId === 'sleeping_beauty')?.seatNumber;
      const pool = aliveNums.filter(
        (n) => n !== self && !thirdPartySpecialState.sleepingSeats.includes(n),
      );
      const target = pickRandom(pool, rng);
      pendingTarget = target;
      update({ sleepingBeautyPickSeat: target });
      break;
    }

    case 'exotic_prince_check': {
      const self = seats.find((s) => s.roleId === 'exotic_prince')?.seatNumber;
      const target = pickRandom(aliveNums.filter((n) => n !== self), rng);
      pendingTarget = target;
      update({ exoticPrinceCheckTarget: target });
      break;
    }

    case 'nine_tails_mark': {
      const self = seats.find((s) => s.roleId === 'nine_tails_wolf')?.seatNumber;
      const pool = aliveNums.filter(
        (n) => n !== self && !thirdPartySpecialState.nineTailsMarkedSeats.includes(n),
      );
      const target = pickRandom(pool, rng);
      pendingTarget = target;
      update({ nineTailsMarkTarget: target });
      break;
    }

    case 'bai_ze_clear': {
      const self = seats.find((s) => s.roleId === 'bai_ze')?.seatNumber;
      const target = pickRandom(aliveNums.filter((n) => n !== self), rng);
      pendingTarget = target;
      update({ baiZeClearTarget: target });
      break;
    }

    case 'dancer_dance': {
      const self = seats.find((s) => s.roleId === 'dancer')?.seatNumber;
      const pool = aliveNums.filter(
        (n) => n !== self && !thirdPartySpecialState.dancerVisitedSeats.includes(n),
      );
      if (pool.length >= 3 && rng() < 0.7) {
        const picked = pickDistinct(pool, 3, rng);
        if (canDancerPickFloor(seats, thirdPartySpecialState, round, picked).allowed) {
          pendingMultiTargets = picked;
          update({ dancerFloorTargets: picked });
        }
      }
      break;
    }

    case 'masked_wolf_action': {
      const self = seats.find((s) => s.roleId === 'masked_wolf')?.seatNumber;
      const pair = pickDistinct(
        aliveNums.filter((n) => n !== self),
        2,
        rng,
      );
      if (pair.length >= 1) {
        pendingDualTargets = [pair[0], pair[1] ?? null];
        update({
          maskedWolfCheckTarget: pair[0],
          maskedWolfAlterTarget: pair[1] ?? null,
        });
      }
      break;
    }

    case 'crow_curse': {
      const candidates = aliveNums.filter(
        (n) => canCrowCurse(seats, thirdPartySpecialState, n).allowed,
      );
      const target = rng() < 0.75 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ crowCurseTarget: target });
      break;
    }

    case 'miracle_merchant_gift': {
      const self = seats.find((s) => s.roleId === 'miracle_merchant')?.seatNumber;
      const target = pickRandom(aliveNums.filter((n) => n !== self), rng);
      const items: MerchantGiftItem[] = ['seer_check', 'witch_poison', 'guard_shield'];
      pendingTarget = target;
      update({ miracleMerchantTarget: target, miracleMerchantItem: pickRandom(items, rng) });
      break;
    }

    case 'black_market_gift': {
      const self = seats.find((s) => s.roleId === 'black_market_merchant')?.seatNumber;
      const target = pickRandom(aliveNums.filter((n) => n !== self), rng);
      const items: MerchantGiftItem[] = ['seer_check', 'witch_poison', 'hunter_gun'];
      pendingTarget = target;
      update({ blackMarketTarget: target, blackMarketItem: pickRandom(items, rng) });
      break;
    }

    case 'super_black_market_gift': {
      const self = seats.find((s) => s.roleId === 'super_black_market_merchant')?.seatNumber;
      const picked = pickDistinct(
        aliveNums.filter((n) => n !== self),
        3,
        rng,
      );
      pendingMultiTargets = picked;
      update({
        superBlackMarketTargets: {
          seer_check: picked[0] ?? null,
          witch_poison: picked[1] ?? null,
          hunter_gun: picked[2] ?? null,
        },
      });
      break;
    }

    case 'evil_merchant_gift': {
      const self = seats.find((s) => s.roleId === 'evil_merchant')?.seatNumber;
      const target = pickRandom(aliveNums.filter((n) => n !== self), rng);
      pendingTarget = target;
      const giftType = round === 1 ? 'hunter_gun' : 'witch_poison';
      update({
        evilMerchantTarget: target,
        evilMerchantGiftType: target !== null ? giftType : null,
      });
      break;
    }

    case 'medium_channel': {
      const self = seats.find((s) => s.roleId === 'medium')?.seatNumber;
      const d = pickRandom(deadNums, rng);
      const h = pickRandom(aliveNums.filter((n) => n !== self), rng);
      if (
        self !== undefined &&
        d !== null &&
        h !== null &&
        canMediumChannel(seats, thirdPartySpecialState, self, d, h).allowed
      ) {
        pendingDualTargets = [d, h];
        update({ mediumDeadSeat: d, mediumHeirSeat: h });
      }
      break;
    }

    case 'butler_tea': {
      const self = seats.find((s) => s.roleId === 'butler')?.seatNumber;
      const pool = aliveNums.filter(
        (n) => n !== self && !thirdPartySpecialState.butlerServedSeats.includes(n),
      );
      const target = pickRandom(pool, rng);
      pendingTarget = target;
      update({ butlerTeaTarget: target, butlerTeaAccepted: true });
      break;
    }

    case 'wolf_maid_tea': {
      const self = seats.find((s) => s.roleId === 'wolf_maid')?.seatNumber;
      const pool = aliveNums.filter(
        (n) => n !== self && !thirdPartySpecialState.wolfMaidServedSeats.includes(n),
      );
      const target = pickRandom(pool, rng);
      pendingTarget = target;
      update({ wolfMaidTeaTarget: target, wolfMaidTeaAccepted: true });
      break;
    }

    case 'lucky_item_action': {
      const activeActor = resolveActiveLuckyActorForNight(
        draft,
        thirdPartySpecialState,
        round,
        ruleOverrides,
      );
      if (activeActor && activeActor.allowedThisRound) {
        const target = pickRandom(aliveNums, rng);
        pendingTarget = target;
        update({
          luckyItemActorSeat: activeActor.actorSeat,
          luckyItemTargetSeat: target,
        });
      }
      break;
    }

    case 'eclipse_maid_devour': {
      const devourCandidates = aliveNums.filter((n) => canEclipseMaidDevour(seats, round, n).allowed);
      const devourSeat = pickRandom(devourCandidates, rng);
      const skillSeat = round >= 2 ? pickRandom(aliveNums, rng) : null;
      pendingDualTargets = [devourSeat, skillSeat];
      update({
        eclipseMaidDevourTarget: devourSeat,
        eclipseMaidUseSkillTarget: skillSeat,
      });
      break;
    }

    case 'grey_wolf_boss_steal': {
      const stealCandidates = aliveNums.filter(
        (n) => canGreyWolfBossSteal(seats, finalBatchState, n).allowed,
      );
      const stealSeat = pickRandom(stealCandidates, rng);
      const skillSeat = pickRandom(aliveNums, rng);
      pendingDualTargets = [stealSeat, skillSeat];
      update({
        greyWolfBossStealTarget: stealSeat,
        greyWolfBossUseSkillTarget: skillSeat,
      });
      break;
    }

    case 'happy_sheep_action': {
      const mode: 'guard' | 'anti_theft' = rng() < 0.5 ? 'guard' : 'anti_theft';
      const candidates = aliveNums.filter(
        (n) => canHappySheepAct(seats, finalBatchState, mode, n).allowed,
      );
      const target = pickRandom(candidates, rng);
      pendingTarget = target;
      update({ happySheepMode: mode, happySheepTarget: target });
      break;
    }

    case 'phantom_wolf_invincible': {
      const canAct = canPhantomWolfActivateInvincible(seats, finalBatchState).allowed;
      update({ phantomWolfActivateInvincible: canAct && rng() < 0.45 });
      break;
    }

    case 'police_dog_action': {
      if (canPoliceDogAct(seats, finalBatchState, round).allowed) {
        const target = pickRandom(aliveNums, rng);
        pendingTarget = target;
        update({ policeDogTarget: target });
      }
      break;
    }

    case 'little_girl_identify': {
      if (canWolvesIdentifyLittleGirl(round, finalBatchState).allowed) {
        const target = pickRandom(aliveNums, rng);
        pendingTarget = target;
        update({ littleGirlIdentifyTarget: target });
      }
      break;
    }

    case 'awakened_guard_protect': {
      const expState = state.expansionBatchState;
      const candidates = aliveNums.filter(
        (n) => !expState || canAwakenedGuardProtectNight(seats, expState, n).ok,
      );
      const target = rng() < 0.75 ? pickRandom(candidates, rng) : null;
      pendingTarget = target;
      update({ awakenedGuardTarget: target });
      break;
    }

    case 'assassin_white_wolf_king_assassinate': {
      const expState = state.expansionBatchState;
      if (!expState?.assassinWhiteWolfKingLostSkill && rng() < 0.5) {
        const target = pickRandom(aliveNums, rng);
        const rolePool = Array.from(
          new Set(seats.map((s) => s.roleId).filter((r): r is string => Boolean(r))),
        );
        const guessedRole = pickRandom(rolePool, rng);
        pendingTarget = target;
        update({
          assassinWhiteWolfKingTarget: target,
          assassinWhiteWolfKingGuessedRoleId: target !== null ? guessedRole : null,
        });
      }
      break;
    }

    case 'lunar_seer_check': {
      const self = seats.find((s) => s.roleId === 'lunar_seer')?.seatNumber;
      const target = pickRandom(aliveNums.filter((n) => n !== self), rng);
      pendingTarget = target;
      update({ lunarSeerCheckTarget: target });
      break;
    }

    case 'lunar_illusion_guess': {
      update({ lunarIllusionGuessCount: Math.floor(rng() * 3) });
      break;
    }

    case 'venom_mark_witch_action': {
      const vmWitch = seats.find((s) => s.roleId === 'venom_mark_witch' && s.isAlive);
      const canSave =
        Boolean(vmWitch) &&
        !state.witchAntidoteUsed &&
        draft.wolfTarget !== null &&
        !(draft.wolfTarget === vmWitch!.seatNumber && ruleOverrides.witchSelfSave === 'never') &&
        !(
          draft.wolfTarget === vmWitch!.seatNumber &&
          ruleOverrides.witchSelfSave === 'first_night_only' &&
          round > 1
        );
      if (canSave && rng() < 0.4) {
        update({ venomMarkWitchUseAntidote: true, venomMarkWitchMarkTarget: null });
      } else {
        const markTarget = rng() < 0.6 ? pickRandom(aliveNums, rng) : null;
        pendingTarget = markTarget;
        update({ venomMarkWitchUseAntidote: false, venomMarkWitchMarkTarget: markTarget });
      }
      break;
    }

    case 'sniper_hunter_snipe': {
      if (round >= 2) {
        useGameStore.getState().ensureSniperHunterNightRoll();
        const latestDraft = useGameStore.getState().currentNightDraft;
        const candidates = latestDraft.sniperHunterCandidateSeats ?? [];
        const target = candidates.length > 0 && rng() < 0.75 ? pickRandom(candidates, rng) : null;
        pendingTarget = target;
        update({ sniperHunterSnipeTarget: target });
      }
      break;
    }

    case 'siren_wind': {
      const expState = state.expansionBatchState;
      const winds = (['clockwise', 'counterclockwise', 'calm'] as const).filter(
        (w) => !expState || canSirenChooseWind(seats, expState, w).ok,
      );
      const chosen = pickRandom(winds, rng) ?? 'calm';
      update({ sirenWindDirection: chosen });
      break;
    }

    case 'captain_board': {
      if (round >= 2) {
        const expState = state.expansionBatchState;
        const candidates = aliveNums.filter(
          (n) => !expState || canCaptainBoard(seats, expState, round, n).ok,
        );
        const target = pickRandom(candidates, rng);
        pendingTarget = target;
        update({ captainBoardTarget: target });
      }
      break;
    }

    // 純確認／資訊揭曉步驟
    case 'confirm_only':
    case 'hunter_gesture':
    case 'mech_wolf_reveal_skill':
    case 'gargoyle_team_status':
    case 'gravekeeper_check':
    case 'super_gravekeeper_heir_check':
    case 'nine_tailed_fox_check':
    case 'alchemy_witch_snake':
      break;
  }

  // 驗證必填目標步驟是否均已合法選滿（僅於有足夠合法候選目標時檢查）
  const mandatoryCheck = checkMandatoryNightTarget({
    actionType: step.actionType,
    round,
    ruleOverrides,
    pendingTarget,
    pendingDualTargets,
    pendingMultiTargets,
  });
  if (!mandatoryCheck.allowed && aliveNums.length >= 3) {
    // 僅於非特殊孤立殘局時斷言，避免只剩 1-2 人無法選滿雙目標
    expect(
      mandatoryCheck.allowed,
      `板子 ${board.id} 第 ${round} 晚步驟 ${step.actionType} 未選滿必填目標：${mandatoryCheck.reason}`,
    ).toBe(true);
  }
}

/** 處理白天所有待決開槍與警徽移交 */
function resolvePendingShootersAndBadge(rng: () => number) {
  let safety = 0;
  while (safety < 20) {
    safety += 1;
    const state = useGameStore.getState();
    if (state.phase === 'game_over') return;

    if (state.pendingShooters.length > 0) {
      const shooter = state.pendingShooters[0];
      const aliveTargets = state.seats
        .filter((s) => s.isAlive && s.seatNumber !== shooter.seatNumber)
        .map((s) => s.seatNumber);

      if (shooter.roleId === 'awakened_hunter') {
        const res = useGameStore
          .getState()
          .awakenedHunterShoot(shooter.seatNumber, rng() < 0.5 ? 'left' : 'right');
        if (!res.allowed) {
          useGameStore.getState().skipShoot(shooter.seatNumber);
        }
      } else if (aliveTargets.length > 0 && rng() < 0.7) {
        const target = pickRandom(aliveTargets, rng)!;
        try {
          useGameStore.getState().triggerShoot(shooter.seatNumber, target);
        } catch {
          useGameStore.getState().skipShoot(shooter.seatNumber);
        }
      } else {
        useGameStore.getState().skipShoot(shooter.seatNumber);
      }
      continue;
    }

    if (state.sheriffState.pendingBadgeTransferFrom !== null) {
      const aliveCandidates = state.seats
        .filter(
          (s) => s.isAlive && s.seatNumber !== state.sheriffState.pendingBadgeTransferFrom,
        )
        .map((s) => s.seatNumber);
      if (aliveCandidates.length > 0 && rng() < 0.75) {
        useGameStore.getState().transferSheriffBadge(pickRandom(aliveCandidates, rng)!);
      } else {
        useGameStore.getState().destroySheriffBadge();
      }
      continue;
    }

    break;
  }
}

/** 模擬單局完整對戰，直到分出勝負或超過 MAX_ROUNDS 判定死循環 */
function simulateFullGame(
  board: BoardDefinition,
  modeConfig: HostModeConfig,
  gameIndex: number,
  seed: number,
) {
  const rng = createSeededRng(seed);
  const modeLabel = `${modeConfig.judgeMode}/${modeConfig.dealMode}`;
  const gameTag = `[${board.id} (${board.name}) | #${gameIndex + 1} | ${modeLabel} | seed=${seed}]`;

  localStorage.clear();
  useGameStore.getState().restartGame({ keepNicknames: false });
  useGameStore.getState().selectBoard(board.id);
  useGameStore.getState().updateHostMode(modeConfig);

  // 先建立預定角色配置（供 online_deal 直接發牌，或供 physical_deal 第一晚模擬動態認領）
  const initialSeats = useGameStore.getState().seats;
  const plannedDeal = dealBoardRolesWithBottomCards(board, initialSeats, rng);
  const plannedRoleBySeat = new Map<number, string>();
  for (const s of plannedDeal.seats) {
    if (s.roleId) plannedRoleBySeat.set(s.seatNumber, s.roleId);
  }

  // 若為開膛手傑克板子，先 deterministic 配置性別與第二身分
  const hasJack =
    board.id === '12p-jack-the-ripper' ||
    board.id === '12p-jack-the-ripper-2' ||
    plannedDeal.seats.some((s) => s.roleId === 'jack_the_ripper');
  if (hasJack) {
    const total = initialSeats.length;
    const jackSeatIdx = Math.floor(rng() * total);
    for (let i = 0; i < total; i += 1) {
      const seatNum = i + 1;
      useGameStore.getState().setSeatGender(seatNum, i < Math.floor(total / 2) ? 'male' : 'female');
      if (board.id === '12p-jack-the-ripper-2') {
        useGameStore
          .getState()
          .setSeatSecondRole(seatNum, i === jackSeatIdx ? 'jack_the_ripper' : 'detective');
      }
    }
  }

  if (modeConfig.dealMode === 'online_deal') {
    const dealResult = useGameStore.getState().dealOnlineRoles(rng);
    expect(dealResult.ok, `${gameTag} dealOnlineRoles 失敗：${dealResult.errors.join(' ')}`).toBe(
      true,
    );
  }

  const startRes = useGameStore.getState().startGame();
  expect(startRes.ok, `${gameTag} startGame 失敗：${startRes.errors.join(' ')}`).toBe(true);

  if (modeConfig.dealMode === 'online_deal') {
    expect(useGameStore.getState().phase, `${gameTag} 應先進入傳閱發牌`).toBe('pass_and_reveal');
    for (const s of useGameStore.getState().seats) {
      useGameStore.getState().confirmPassRevealSeat(s.seatNumber);
    }
    const revealRes = useGameStore.getState().completePassAndReveal();
    expect(revealRes.ok, `${gameTag} completePassAndReveal 失敗`).toBe(true);
  }

  const tracker = {
    deadHistorySeats: new Set<number>(),
    revivedSeats: new Set<number>(),
    deadBeforeNight: new Set<number>(),
    lastCheckedNightRound: 0,
  };

  for (let loopRound = 1; loopRound <= MAX_ROUNDS; loopRound += 1) {
    let state = useGameStore.getState();
    if (state.phase === 'game_over') break;

    expect(state.phase, `${gameTag} 第 ${loopRound} 回合起始應為 night`).toBe('night');
    const round = state.round;
    const roundTag = `${gameTag} R${round}`;

    // 記錄本晚開夜前已死亡座位（供不變量 2、3 檢核）
    tracker.deadBeforeNight = new Set(
      state.seats.filter((s) => !s.isAlive).map((s) => s.seatNumber),
    );

    const steps = getNightSteps(
      board,
      round,
      state.hostMode.dealMode,
      state.seats.length,
      state.hostMode.judgeMode,
    );
    expect(steps.length, `${roundTag} 夜間步驟不得為空`).toBeGreaterThan(0);

    for (let stepIdx = 0; stepIdx < steps.length; stepIdx += 1) {
      state = useGameStore.getState();
      const step = steps[stepIdx];
      expect(state.currentStepIndex, `${roundTag} 步驟索引不同步`).toBe(stepIdx);

      // 實體發牌第一晚：模擬真實法官在每個步驟動態認領角色
      if (modeConfig.dealMode === 'physical_deal' && round === 1) {
        const claimSummary = getStepClaimSummary(board, state.seats, step.actorRoleIds, step.actionType);
        if (claimSummary.requiresClaiming && !claimSummary.isComplete) {
          for (const roleReq of claimSummary.roles) {
            if (roleReq.remainingCount <= 0) continue;
            const targetSeats = Array.from(plannedRoleBySeat.entries())
              .filter(
                ([seatNum, rId]) =>
                  rId === roleReq.roleId &&
                  useGameStore.getState().seats.find((s) => s.seatNumber === seatNum)?.roleId === null,
              )
              .map(([seatNum]) => seatNum)
              .slice(0, roleReq.remainingCount);
            for (const seatNum of targetSeats) {
              const claimRes = useGameStore.getState().claimSeatRole(seatNum, roleReq.roleId);
              expect(
                claimRes.ok,
                `${roundTag} 實體發牌認領 ${seatNum} 號為 ${roleReq.roleId} 失敗：${claimRes.reason}`,
              ).toBe(true);
            }
          }
        }
      }

      // 不變量 3 前置驗證：若該步驟的角色全數在開夜前已死亡，evaluateNightStepLockState 必須鎖死
      state = useGameStore.getState();
      if (
        round >= 2 &&
        step.actorRoleIds.length > 0 &&
        step.actionType !== 'wolf_kill' &&
        step.actionType !== 'confirm_only' &&
        step.actionType !== 'avenger_revenge_kill' &&
        !(step.actionType === 'jack_ripper_action' && board.id === '12p-jack-the-ripper-2')
      ) {
        const matchingSeats = state.seats.filter(
          (s) => Boolean(s.roleId) && step.actorRoleIds.includes(s.roleId!),
        );
        if (
          matchingSeats.length > 0 &&
          matchingSeats.every((s) => tracker.deadBeforeNight.has(s.seatNumber))
        ) {
          const lockCheck = evaluateNightStepLockState({
            step,
            round,
            seats: state.seats,
            draft: state.currentNightDraft,
            isClaimStage: false,
            witchAntidoteUsed: state.witchAntidoteUsed,
            witchPoisonUsed: state.witchPoisonUsed,
            foxLostAbility: state.foxLostAbility ?? false,
            pumpkinGhostState: state.pumpkinGhostState ?? createInitialPumpkinGhostState(),
            combatState: state.combatState ?? createInitialCombatState(),
            thirdPartySpecialState:
              state.thirdPartySpecialState ?? createInitialThirdPartySpecialState(),
            firstNightNoWolfKill: isFirstNightNoWolfKillBoard(board),
            conversionState: state.conversionState ?? createInitialConversionState(),
            finalBatchState: state.finalBatchState ?? createInitialFinalBatchState(),
            interferenceState: state.interferenceState ?? createInitialInterferenceState(),
            hiddenWolfState: state.hiddenWolfState ?? createInitialHiddenWolfState(),
            gargoyleState: state.gargoyleState ?? createInitialGargoyleState(),
            treasureMasterState: state.treasureMasterState ?? createInitialTreasureMasterState(),
            boardId: board.id,
          });
          expect(
            lockCheck.locked,
            `${roundTag} 步驟 ${step.actionType} 所有對應角色皆已死亡，但未鎖定！`,
          ).toBe(true);
        }
      }

      applyRandomValidNightAction(board, step, rng, plannedRoleBySeat);

      // 線上語音法官：順便檢查輪流確認附加身分事件函式不拋錯
      if (modeConfig.judgeMode === 'online_judge') {
        getTouchConfirmEventAfterStep(step, useGameStore.getState().currentNightDraft, round, board.id);
      }

      if (stepIdx < steps.length - 1) {
        useGameStore.getState().nextNightStep();
      }
    }

    // 結算黑夜
    useGameStore.getState().finishNight();
    state = useGameStore.getState();
    assertStateInvariants(board, `${roundTag} [夜結算後]`, state, tracker);
    if (state.phase === 'game_over') break;

    // 階段 1：警長競選（若進入 sheriff_election）
    if (state.dayStage === 'sheriff_election') {
      const aliveForSheriff = state.seats.filter((s) => s.isAlive).map((s) => s.seatNumber);
      if (state.sheriffState.status === 'not_started') {
        const candidateCount = Math.min(aliveForSheriff.length, Math.floor(rng() * 4));
        const candidates = pickDistinct(aliveForSheriff, candidateCount, rng);
        useGameStore.getState().startSheriffElection(candidates);
      }

      state = useGameStore.getState();
      if (state.sheriffState.status === 'speaking') {
        useGameStore.getState().advanceSheriffToVoting();
      }

      // 進行警長投票（含平票 PK）
      for (let voteAttempt = 0; voteAttempt < 3; voteAttempt += 1) {
        state = useGameStore.getState();
        if (state.sheriffState.status === 'pk_speaking') {
          useGameStore.getState().advanceSheriffPkToVoting();
          state = useGameStore.getState();
        }
        if (state.sheriffState.status !== 'voting' && state.sheriffState.status !== 'pk_voting') {
          break;
        }
        const candPool =
          state.sheriffState.status === 'pk_voting'
            ? state.sheriffState.pkCandidates
            : state.sheriffState.candidates;
        const voters = state.seats
          .filter((s) => s.isAlive && !state.sheriffState.candidates.includes(s.seatNumber))
          .map((s) => s.seatNumber);
        const votes: Record<number, number | null> = {};
        const preferred = pickRandom(candPool, rng);
        for (const voter of voters) {
          votes[voter] = rng() < 0.7 ? preferred : pickRandom(candPool, rng);
        }
        useGameStore.getState().submitSheriffVotes(votes);
      }

      // 正式揭曉首夜延遲死訊
      useGameStore.getState().proceedToDeathAnnouncement();
      state = useGameStore.getState();
      assertStateInvariants(board, `${roundTag} [警選與揭曉死訊後]`, state, tracker);
      if (state.phase === 'game_over') break;
    }

    // 階段 2：處理晨間開槍與警徽移交
    resolvePendingShootersAndBadge(rng);
    state = useGameStore.getState();
    assertStateInvariants(board, `${roundTag} [晨間開槍與交徽後]`, state, tracker);
    if (state.phase === 'game_over') break;
    if (state.phase === 'night') continue;

    // 階段 3：白天發言與延遲死亡結算
    useGameStore.getState().proceedToDaySpeaking();
    state = useGameStore.getState();
    if (state.seats.some((s) => s.isAlive && s.statuses.oldRascalDelayedDeath)) {
      useGameStore.getState().triggerOldRascalDelayedDeath();
    }
    state = useGameStore.getState();
    if (state.phase !== 'game_over' && state.seats.some((s) => s.isAlive && s.statuses.whiteCatRevealed)) {
      useGameStore.getState().triggerWhiteCatDelayedDeath();
    }
    state = useGameStore.getState();
    if (state.phase !== 'game_over' && state.seats.some((s) => s.isAlive && s.statuses.baiZeDelayedDeath)) {
      useGameStore.getState().triggerBaiZeDelayedDeath();
    }
    state = useGameStore.getState();
    if (state.phase !== 'game_over') {
      const maskedDelayed = state.seats.filter((s) => s.isAlive && s.statuses.maskedDelayedDeath);
      for (const m of maskedDelayed) {
        if (useGameStore.getState().phase === 'game_over') break;
        useGameStore.getState().triggerMaskedVillagerDelayedDeath(m.seatNumber);
      }
    }
    resolvePendingShootersAndBadge(rng);
    state = useGameStore.getState();
    assertStateInvariants(board, `${roundTag} [延遲死亡結算後]`, state, tracker);
    if (state.phase === 'game_over') break;

    // 階段 4：放逐投票
    useGameStore.getState().proceedToDayVote();
    state = useGameStore.getState();
    if (state.phase === 'game_over') break;

    for (let exileAttempt = 0; exileAttempt < 2; exileAttempt += 1) {
      state = useGameStore.getState();
      if (state.phase === 'game_over' || state.exileResolvedToday !== null) break;
      if (state.exilePkStage === 'pk_speaking') {
        useGameStore.getState().advanceExilePkToVoting();
        state = useGameStore.getState();
      }
      const voters = state.seats
        .filter(
          (s) =>
            s.isAlive &&
            !s.statuses.idiotRevealed &&
            !s.statuses.petrified &&
            !state.exilePkCandidates.includes(s.seatNumber),
        )
        .map((s) => s.seatNumber);
      const targets =
        state.exilePkCandidates.length > 0
          ? state.exilePkCandidates
          : state.seats.filter((s) => s.isAlive).map((s) => s.seatNumber);
      if (voters.length === 0 || targets.length === 0) break;

      // 偏好集中票選一位存活目標，偶爾分散觸發平票 PK，同時避免無止盡平安日
      const primaryTarget = pickRandom(targets, rng)!;
      const votes: Record<number, number | null> = {};
      for (const voter of voters) {
        votes[voter] = rng() < 0.78 ? primaryTarget : pickRandom(targets, rng);
      }
      useGameStore.getState().submitExileVotes(votes);
    }

    resolvePendingShootersAndBadge(rng);
    state = useGameStore.getState();
    assertStateInvariants(board, `${roundTag} [白天放逐與連鎖後]`, state, tracker);
    if (state.phase === 'game_over') break;
    if (state.phase === 'night') continue;

    // 進入下一晚
    useGameStore.getState().advanceToNextNight();
  }

  // 最終斷言：必須在 MAX_ROUNDS 內分出勝負，不可死循環
  const finalState = useGameStore.getState();
  expect(
    finalState.phase,
    `${gameTag} 超過 ${MAX_ROUNDS} 回合仍未結束（潛在死循環）！目前 phase=${finalState.phase}, round=${finalState.round}, 存活座位=${JSON.stringify(
      finalState.seats
        .filter((s) => s.isAlive)
        .map((s) => ({ seat: s.seatNumber, role: s.roleId, statuses: s.statuses })),
    )}`,
  ).toBe('game_over');
  assertStateInvariants(board, `${gameTag} [終局覆核]`, finalState, tracker);
}

describe('全 152 板隨機對戰模擬與規則不變量稽核（Full Board Fuzz & Invariant Audit）', () => {
  it(
    `1. 【全 152 板隨機盲打】：每板至少模擬 ${GAMES_PER_BOARD} 局完整對局（含實體法官／實體發牌／線上語音法官），全程通過 5 項狀態不變量且無死循環`,
    () => {
      expect(ALL_BOARDS).toHaveLength(152);
      expect(Object.keys(ROLES_BY_ID).length).toBeGreaterThanOrEqual(140);

      const modeSchedule: HostModeConfig[] = [
        { judgeMode: 'physical_judge', dealMode: 'online_deal', controlMode: 'central_control' },
        { judgeMode: 'online_judge', dealMode: 'online_deal', controlMode: 'central_control' },
        { judgeMode: 'physical_judge', dealMode: 'physical_deal', controlMode: 'central_control' },
      ];

      const failures: string[] = [];
      for (let boardIdx = 0; boardIdx < ALL_BOARDS.length; boardIdx += 1) {
        const board = ALL_BOARDS[boardIdx];
        let boardFailureCount = 0;
        for (let gameIdx = 0; gameIdx < GAMES_PER_BOARD; gameIdx += 1) {
          const mode = modeSchedule[gameIdx % modeSchedule.length];
          const seed = 20261204 + boardIdx * 1009 + gameIdx * 97;
          try {
            simulateFullGame(board, mode, gameIdx, seed);
          } catch (err) {
            const cur = useGameStore.getState();
            const msg = err instanceof Error ? err.message : String(err);
            failures.push(
              `[${board.id} (${board.name}) | #${gameIdx + 1} | ${mode.judgeMode}/${mode.dealMode} | R${cur.round} phase=${cur.phase} | seed=${seed}] ${msg}`,
            );
            boardFailureCount += 1;
            if (boardFailureCount >= 2) break;
          }
        }
      }

      if (failures.length > 0) {
        console.error(
          `\n========== 全 143 板模擬抓到 ${failures.length} 筆錯誤 ==========\n` +
            failures.map((f, i) => `${i + 1}. ${f}`).join('\n') +
            '\n====================================================\n',
        );
      }
      expect(failures, `全 143 板隨機盲打共抓到 ${failures.length} 筆錯誤`).toEqual([]);
    },
    120_000,
  );

  it('2. 【UI 與邏輯幽靈步驟交叉稽核】：ALL_BOARDS 全量不重複 actionType 皆具備完整 UI 操作面板、草稿寫入、nightResolution 結算與回退清理', () => {
    // 1) 收集全 143 板出現過的所有不重複 actionType
    const boardActionTypes = new Set<NightActionType>();
    for (const board of ALL_BOARDS) {
      for (const step of [...board.nightSchedule.firstNight, ...board.nightSchedule.subsequentNights]) {
        boardActionTypes.add(step.actionType);
      }
    }
    expect(boardActionTypes.size).toBeGreaterThan(80);

    const nightConsoleSrc = nightConsoleRaw;
    const nightResolutionSrc = nightResolutionRaw;
    const nightStepResetSrc = nightStepResetRaw;

    // 合併 src/logic 下所有非測試邏輯檔，供精準檢查 draft.* 欄位是否確實被結算管線讀取
    const logicSourcesCombined = Object.values(logicSourceRawFiles).join('\n');

    // 純確認／被動揭曉步驟（無須寫入 draft 目標或選擇座位）
    const PASSIVE_OR_INFO_ONLY_TYPES = new Set<NightActionType>([
      'confirm_only',
      'hunter_gesture',
      'mech_wolf_reveal_skill',
      'gargoyle_team_status',
      'gravekeeper_check',
      'super_gravekeeper_heir_check',
      'nine_tailed_fox_check',
      'alchemy_witch_snake',
    ]);

    // 不透過點選座位格、而是透過專屬底部控制面板操作的步驟
    const NON_SEAT_GRID_INTERACTION_TYPES = new Set<NightActionType>([
      ...PASSIVE_OR_INFO_ONLY_TYPES,
      'thief_choose',
      'treasure_master_choose',
      'awakened_dream_catcher_judge',
      'phantom_wolf_invincible',
    ]);

    // 擷取 NightConsoleScreen.tsx 中的 commitCurrentStepDraft 與 JSX 面板區段
    const commitStart = nightConsoleSrc.indexOf('const commitCurrentStepDraft = () => {');
    const commitEnd = nightConsoleSrc.indexOf('const advanceAfterCommit = () => {');
    expect(commitStart).toBeGreaterThan(-1);
    expect(commitEnd).toBeGreaterThan(commitStart);
    const commitSection = nightConsoleSrc.slice(commitStart, commitEnd);

    const seatInteractStart = nightConsoleSrc.lastIndexOf(
      'switch (currentStep.actionType)',
      commitStart,
    );
    expect(seatInteractStart).toBeGreaterThan(-1);
    const seatInteractSection = nightConsoleSrc.slice(seatInteractStart, commitStart);

    const jsxStart = nightConsoleSrc.indexOf('return (', commitEnd);
    expect(jsxStart).toBeGreaterThan(commitEnd);
    const jsxSection = nightConsoleSrc.slice(jsxStart);

    const missingCommitCases: string[] = [];
    const missingSeatInteractionCases: string[] = [];
    const missingUiPanels: string[] = [];
    const missingResetCases: string[] = [];
    const missingResolutionDraftFields: string[] = [];
    const missingUiControlsForDraftFields: string[] = [];

    for (const actionType of Array.from(boardActionTypes).sort()) {
      // (A) 除純確認／被動揭曉外，每個 actionType 都必須在 commitCurrentStepDraft 中有 case
      if (!PASSIVE_OR_INFO_ONLY_TYPES.has(actionType)) {
        if (!new RegExp(`case\\s+'${actionType}'\\s*:`).test(commitSection)) {
          missingCommitCases.push(actionType);
        }
        if (!new RegExp(`case\\s+'${actionType}'\\s*:`).test(nightStepResetSrc)) {
          missingResetCases.push(actionType);
        }
      }

      // (B) 需要點選座位的 actionType，必須在 getSeatInteraction 有專屬 case
      if (!NON_SEAT_GRID_INTERACTION_TYPES.has(actionType)) {
        if (!new RegExp(`case\\s+'${actionType}'\\s*:`).test(seatInteractSection)) {
          missingSeatInteractionCases.push(actionType);
        }
      }

      // (C) 除了 confirm_only / hunter_gesture / mech_wolf_reveal_skill 等共用提示列外，每個 actionType 在 JSX 應有對應面板或渲染判斷
      if (
        actionType !== 'confirm_only' &&
        actionType !== 'wolf_kill' &&
        actionType !== 'guard_protect' &&
        actionType !== 'witch_action' &&
        actionType !== 'seer_check' &&
        actionType !== 'psychic_check' &&
        actionType !== 'hunter_gesture' &&
        actionType !== 'mech_wolf_reveal_skill' &&
        actionType !== 'nightmare_fear' &&
        actionType !== 'hybrid_choose'
      ) {
        const hasJsxReference = new RegExp(`actionType\\s*===\\s*'${actionType}'`).test(jsxSection);
        if (!hasJsxReference) {
          missingUiPanels.push(actionType);
        }
      }
    }

    // (D) 檢查 commitCurrentStepDraft 寫入 updateNightDraft 的每一個草稿欄位，是否都在結算管線中被讀取
    const draftUpdateMatches = [
      ...commitSection.matchAll(/updateNightDraft\(\{([\s\S]*?)\}\)/g),
    ];
    const writtenDraftFields = new Set<string>();
    for (const m of draftUpdateMatches) {
      const body = m[1];
      // 僅匹配物件屬性 key（出現在行首、'{' 或 ',' 之後的 identifier:，排除三元運算子 '? expr : expr'）
      for (const fieldMatch of body.matchAll(/(?:^|[,\n{])\s*([a-zA-Z0-9_]+)\s*:(?!:)/gm)) {
        writtenDraftFields.add(fieldMatch[1]);
      }
    }
    expect(writtenDraftFields.size).toBeGreaterThan(70);

    for (const field of Array.from(writtenDraftFields).sort()) {
      const usedInResolution =
        new RegExp(`draft\\.${field}\\b`).test(nightResolutionSrc) ||
        new RegExp(`draft\\.${field}\\b`).test(logicSourcesCombined) ||
        new RegExp(`\\b${field}\\b`).test(nightResolutionSrc);
      if (!usedInResolution) {
        missingResolutionDraftFields.push(field);
      }
    }

    // (E) 檢查特定「帶額外參數／模式／道具／開關」的欄位是否在 NightConsoleScreen.tsx 中確實有 UI 可變更（避免永遠寫入預設值/null）
    const requiredInteractiveDraftFields: Array<{
      actionType: NightActionType;
      field: string;
      checkDescription: string;
      uiMatcher: RegExp;
    }> = [
      {
        actionType: 'phantom_wolf_invincible',
        field: 'phantomWolfActivateInvincible',
        checkDescription: '怪盜狼王無敵開關須有 UI 按鈕可切換 true/false',
        uiMatcher: /setPendingPhantomInvincible|phantomWolfActivateInvincible:\s*!/,
      },
      {
        actionType: 'happy_sheep_action',
        field: 'happySheepMode',
        checkDescription: '喜羊羊須有 UI 切換守護（guard）與防盜（anti_theft）模式',
        uiMatcher: /anti_theft/,
      },
      {
        actionType: 'pandora_gift',
        field: 'pandoraGiftItem',
        checkDescription: '潘朵拉魔盒須寫入並允許選擇贈送道具（pandoraGiftItem）',
        uiMatcher: /pandoraGiftItem\s*:/,
      },
    ];

    for (const item of requiredInteractiveDraftFields) {
      if (boardActionTypes.has(item.actionType) && !item.uiMatcher.test(nightConsoleSrc)) {
        missingUiControlsForDraftFields.push(
          `${item.actionType} -> ${item.field}（${item.checkDescription}）`,
        );
      }
    }

    expect(missingCommitCases, `缺少 commitCurrentStepDraft 處理的 actionType`).toEqual([]);
    expect(missingSeatInteractionCases, `缺少 getSeatInteraction 處理的 actionType`).toEqual([]);
    expect(missingUiPanels, `缺少 NightConsoleScreen JSX 操作面板的 actionType`).toEqual([]);
    expect(missingResetCases, `缺少 nightStepReset 清除處理的 actionType`).toEqual([]);
    expect(
      missingResolutionDraftFields,
      `NightConsoleScreen 寫入 draft 但未在結算管線中處理的幽靈欄位`,
    ).toEqual([]);
    expect(
      missingUiControlsForDraftFields,
      `NightConsoleScreen 缺少實質互動切換／寫入控制項的欄位`,
    ).toEqual([]);
  });

  it('3. 【稽核抓出之高風險規則 Bug 回歸防線】：驗證底牌缺失角色鎖定、換位開槍落空、同晚已死目標不崩潰與女巫換位／空刀保護', () => {
    // 3a. 盜寶大師將攝夢人埋入底牌時，evaluateNightStepLockState 應鎖定該步驟防止死鎖
    const treasureSeats: PlayerSeat[] = [
      { seatNumber: 1, nickname: '', roleId: 'wolf', isAlive: true, statuses: {} },
      { seatNumber: 2, nickname: '', roleId: 'seer', isAlive: true, statuses: {} },
      { seatNumber: 3, nickname: '', roleId: 'treasure_master', isAlive: true, statuses: {} },
      { seatNumber: 4, nickname: '', roleId: 'villager', isAlive: true, statuses: {} },
    ];
    const dreamLock = evaluateNightStepLockState({
      step: {
        stepId: 'dream_catcher_dream',
        actorLabel: '攝夢人',
        actorRoleIds: ['dream_catcher'],
        actionType: 'dream_catcher_dream',
        openPrompt: '',
        actionPrompt: '',
        closePrompt: '',
      },
      round: 1,
      seats: treasureSeats,
      draft: createEmptyNightDraft(1),
      isClaimStage: false,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      foxLostAbility: false,
      pumpkinGhostState: createInitialPumpkinGhostState(),
      combatState: createInitialCombatState(),
      boardId: '12p-treasure-master',
    });
    expect(dreamLock.locked).toBe(true);

    // 3b. 魔術師換位後，夜死獵人開槍目標經交換指向已死亡座位時應安全落空，不拋錯
    const shootSeats: PlayerSeat[] = [
      { seatNumber: 1, nickname: '', roleId: 'hunter', isAlive: false, deathReason: 'wolf_kill', deathRound: 2, statuses: {} },
      { seatNumber: 2, nickname: '', roleId: 'wolf', isAlive: true, statuses: {} },
      { seatNumber: 3, nickname: '', roleId: 'villager', isAlive: false, deathReason: 'witch_poison', deathRound: 2, statuses: {} },
      { seatNumber: 4, nickname: '', roleId: 'villager', isAlive: true, statuses: {} },
      { seatNumber: 5, nickname: '', roleId: 'magician', isAlive: true, statuses: {} },
    ];
    const shootRes = resolveShoot(
      shootSeats,
      1,
      2,
      'wolf_kill',
      2,
      DEFAULT_RULE_OVERRIDES,
      { learnedFromSeat: null, learnedRoleId: null, hasJoinedWolfTeam: false, usedLearnedOneShotSkill: false, lastGuardedSeat: null },
      null,
      undefined,
      undefined,
      {
        interferenceState: {
          ...createInitialInterferenceState(),
          activeNightSwapPairs: [[2, 3]],
        },
      },
    );
    expect(shootRes.targetSeat).toBe(3);
    expect(shootRes.targetSurvived).toBe(true);

    // 3c. 同晚狼刀先殺目標且魔術師將刀口換到女巫身上／名媛阻擋狼刀時，結算不應拋出例外
    const nightSeats: PlayerSeat[] = [
      { seatNumber: 1, nickname: '', roleId: 'wolf', isAlive: true, statuses: {} },
      { seatNumber: 2, nickname: '', roleId: 'witch', isAlive: true, statuses: {} },
      { seatNumber: 3, nickname: '', roleId: 'magician', isAlive: true, statuses: {} },
      { seatNumber: 4, nickname: '', roleId: 'demon_hunter', isAlive: true, statuses: {} },
      { seatNumber: 5, nickname: '', roleId: 'villager', isAlive: true, statuses: {} },
      { seatNumber: 6, nickname: '', roleId: 'wolf', isAlive: true, statuses: {} },
    ];
    const draft = {
      ...createEmptyNightDraft(2),
      magicianSwapPair: [2, 5] as [number, number],
      wolfTarget: 5, // 原始刀口是 5 號，經換位轉到女巫 2 號身上
      witchUseAntidote: true, // 女巫所見為 5 號，非違規自救
      demonHunterTarget: 5, // 獵魔人同晚狩獵 5 號
    };
    const nightRes = resolveNight({
      seats: nightSeats,
      round: 2,
      draft,
      ruleOverrides: { ...DEFAULT_RULE_OVERRIDES, witchSelfSave: 'never' },
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: { learnedFromSeat: null, learnedRoleId: null, hasJoinedWolfTeam: false, usedLearnedOneShotSkill: false, lastGuardedSeat: null },
      pendingSelfExplodeSeat: null,
    });
    expect(nightRes.witchAntidoteUsed).toBe(true);
    expect(nightRes.seats.find((s) => s.seatNumber === 2)?.isAlive).toBe(true);
  });
});
