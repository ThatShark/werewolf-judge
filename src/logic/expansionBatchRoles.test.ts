import { describe, expect, it } from 'vitest';
import { getBoardById } from '../data/boards';
import {
  DEFAULT_RULE_OVERRIDES,
  applyVortexVoteOverride,
  canAwakenedGuardProtectDay,
  canAwakenedGuardProtectNight,
  createEmptyNightDraft,
  createInitialCombatState,
  createInitialExpansionBatchState,
  createInitialMechWolfState,
  expandPhysicalJudgeWalkSteps,
  resolveAwakenedKnightDuel,
  resolveAwakenedWhiteWolfKingInduce,
  resolveDayExile,
  resolveNight,
  resolveSelfExplode,
  rollSniperHunterCandidates,
  tallyExileVotes,
} from './index';
import type { PlayerSeat } from './types';

function makeSeat(seatNumber: number, roleId: string, isAlive = true): PlayerSeat {
  return {
    seatNumber,
    nickname: `${seatNumber}號`,
    roleId,
    isAlive,
    statuses: {},
  };
}

describe('第 7 批：7 新板子 10 新角色核心規則與跨角色互動測試', () => {
  it('覺醒守衛：夜間守護免疫狼刀與奶穿、不可連守、且免疫隔天白天放逐並顯示平安日', () => {
    const seats: PlayerSeat[] = [
      makeSeat(1, 'wolf'),
      makeSeat(2, 'awakened_white_wolf_king'),
      makeSeat(3, 'awakened_guard'),
      makeSeat(4, 'witch'),
      makeSeat(5, 'seer'),
      makeSeat(6, 'villager'),
    ];

    // 第 1 晚：覺醒守衛守 6 號 + 狼刀 6 號 + 女巫解藥救 6 號 → 免疫奶穿存活
    const n1 = resolveNight({
      seats,
      round: 1,
      draft: {
        ...createEmptyNightDraft(1),
        awakenedGuardTarget: 6,
        wolfTarget: 6,
        witchUseAntidote: true,
      },
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
    });
    expect(n1.deaths).toHaveLength(0);
    expect(n1.seats[5].isAlive).toBe(true);
    expect(n1.expansionBatchState.awakenedGuardActiveProtectedSeat).toBe(6);

    // 同日白天放逐 6 號 → 覺醒守衛守護持續至隔天白天結束，直接免疫放逐（平安日）
    const exile = resolveDayExile(
      n1.seats,
      6,
      1,
      DEFAULT_RULE_OVERRIDES,
      n1.mechWolfState,
      null,
      undefined,
      undefined,
      undefined,
      { expansionBatchState: n1.expansionBatchState },
    );
    expect(exile.awakenedGuardProtected).toBe(true);
    expect(exile.seats[5].isAlive).toBe(true);

    // 同日不可再用白天守護；隔晚不可連續守護 6 號
    expect(canAwakenedGuardProtectDay(n1.seats, n1.expansionBatchState, 1, 5).ok).toBe(false);
    const repeatCheck = canAwakenedGuardProtectNight(n1.seats, n1.expansionBatchState, 6);
    expect(repeatCheck.ok).toBe(false);
    expect(repeatCheck.reason).toBe('不可連守');
  });

  it('覺醒白狼王：白天誘導自爆可選狼隊／自己並由被誘導者帶走一人，受覺醒守衛守護者免疫', () => {
    const seats: PlayerSeat[] = [
      makeSeat(1, 'wolf'),
      makeSeat(2, 'awakened_white_wolf_king'),
      makeSeat(3, 'awakened_guard'),
      makeSeat(4, 'seer'),
      makeSeat(5, 'villager'),
      makeSeat(6, 'villager'),
    ];
    const expState = {
      ...createInitialExpansionBatchState(),
      awakenedGuardActiveProtectedSeat: 4,
    };

    // 誘導自己（2 號）並指定帶走 4 號（受覺醒守衛盾）→ 2 號出局，4 號免死
    const res = resolveAwakenedWhiteWolfKingInduce(seats, expState, 2, 4);
    expect(res.eliminatedSeats).toEqual([2]);
    expect(res.seats[1].isAlive).toBe(false);
    expect(res.seats[1].deathReason).toBe('awakened_white_wolf_king_induce');
    expect(res.seats[3].isAlive).toBe(true);
    expect(res.expansionBatchState.awakenedWhiteWolfKingUsed).toBe(true);
  });

  it('覺醒騎士連決與 Q&A 1/2/3：盾騎士決好人、盾狼、盾覺醒狼美人及無盾覺醒狼美人替死', () => {
    const baseSeats: PlayerSeat[] = [
      makeSeat(1, 'wolf'),
      makeSeat(2, 'awakened_wolf_beauty'),
      makeSeat(3, 'awakened_guard'),
      makeSeat(4, 'awakened_knight'),
      makeSeat(5, 'villager'),
      makeSeat(6, 'villager'),
    ];

    // Q&A 3：覺醒守衛盾覺醒狼美人（2 號），騎士決鬥 2 號 → 狼美人不出局且不觸發魅惑，騎士可繼續決鬥
    const combatWithCharm = {
      ...createInitialCombatState(),
      awakenedWolfBeautyActiveCharmSeat: 6,
    };
    const qa3 = resolveAwakenedKnightDuel(
      baseSeats,
      { ...createInitialExpansionBatchState(), awakenedGuardActiveProtectedSeat: 2 },
      2,
      combatWithCharm,
    );
    expect(qa3.targetIsWolf).toBe(true);
    expect(qa3.canContinueDuel).toBe(true);
    expect(qa3.eliminatedSeats).toEqual([]);
    expect(qa3.combatState?.awakenedWolfBeautySubstituteUsed).toBe(false);

    // 無盾決鬥覺醒狼美人（2 號）→ 由魅惑對象 6 號代替出局，騎士可繼續決鬥
    const subRes = resolveAwakenedKnightDuel(
      baseSeats,
      createInitialExpansionBatchState(),
      2,
      combatWithCharm,
    );
    expect(subRes.targetIsWolf).toBe(true);
    expect(subRes.canContinueDuel).toBe(true);
    expect(subRes.eliminatedSeats).toEqual([6]);
    expect(subRes.seats[5].isAlive).toBe(false);
    expect(subRes.seats[5].deathReason).toBe('awakened_wolf_beauty_substitute');
    expect(subRes.combatState?.awakenedWolfBeautySubstituteUsed).toBe(true);

    // Q&A 1：覺醒守衛盾覺醒騎士（4 號），騎士決鬥好人 5 號 → 騎士不出局但失去機會，5 號出局並入夜
    const qa1 = resolveAwakenedKnightDuel(
      baseSeats,
      { ...createInitialExpansionBatchState(), awakenedGuardActiveProtectedSeat: 4 },
      5,
    );
    expect(qa1.targetIsWolf).toBe(false);
    expect(qa1.canContinueDuel).toBe(false);
    expect(qa1.shouldEnterNightImmediately).toBe(true);
    expect(qa1.eliminatedSeats).toEqual([5]);
    expect(qa1.seats[3].isAlive).toBe(true);
    expect(qa1.seats[4].isAlive).toBe(false);
  });

  it('刺客白狼王：猜中身分刺殺出局；猜錯永久失去刺殺技能', () => {
    const seats: PlayerSeat[] = [
      makeSeat(1, 'assassin_white_wolf_king'),
      makeSeat(2, 'wolf'),
      makeSeat(3, 'lunar_seer'),
      makeSeat(4, 'venom_mark_witch'),
      makeSeat(5, 'villager'),
      makeSeat(6, 'villager'),
    ];

    // 猜中 3 號為 lunar_seer → 3 號出局且技能維持有效
    const hit = resolveNight({
      seats,
      round: 1,
      draft: {
        ...createEmptyNightDraft(1),
        assassinWhiteWolfKingTarget: 3,
        assassinWhiteWolfKingGuessedRoleId: 'lunar_seer',
      },
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
    });
    expect(hit.deaths.some((d) => d.seat === 3 && d.reason === 'assassin_white_wolf_king_kill')).toBe(
      true,
    );
    expect(hit.expansionBatchState.assassinWhiteWolfKingLostSkill).toBe(false);

    // 猜錯 4 號為 villager → 無人出局且永久失效
    const miss = resolveNight({
      seats,
      round: 1,
      draft: {
        ...createEmptyNightDraft(1),
        assassinWhiteWolfKingTarget: 4,
        assassinWhiteWolfKingGuessedRoleId: 'villager',
      },
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
    });
    expect(miss.deaths).toHaveLength(0);
    expect(miss.expansionBatchState.assassinWhiteWolfKingLostSkill).toBe(true);
  });

  it('漩渦平民：漩渦投票使所有好人統一跟票、狼人不受影響，且結算隱藏票型', () => {
    const seats: PlayerSeat[] = [
      makeSeat(1, 'wolf'),
      makeSeat(2, 'wolf'),
      makeSeat(3, 'vortex_villager'),
      makeSeat(4, 'villager'),
      makeSeat(5, 'lunar_seer'),
    ];
    const overridden = applyVortexVoteOverride(
      seats,
      { 1: 3, 2: 3, 3: 1, 4: 2, 5: null },
      1,
    );
    expect(overridden).toEqual({ 1: 3, 2: 3, 3: 1, 4: 1, 5: 1 });

    const tally = tallyExileVotes({
      seats,
      votes: { 1: 3, 2: 3, 3: 1, 4: 2, 5: null },
      vortexVoteTarget: 1,
    });
    expect(tally.outcome).toBe('exile');
    expect(tally.record.electedSeat).toBe(1);
    expect(tally.record.totals[1]).toBe(3);
    expect(tally.record.totals[3]).toBe(2);
    expect(tally.record.hideBallotDetails).toBe(true);
  });

  it('月神預言家＋月神幻境：次夜驗到狼人進入幻境，走圈先於睜眼；猜錯狼死、猜對預言家死', () => {
    const board = getBoardById('12p-wolf-king-plan')!;
    const expanded = expandPhysicalJudgeWalkSteps(board.nightSchedule.subsequentNights, 2);
    const walkIdx = expanded.findIndex((s) => s.actorLabel.includes('走一圈') && s.actorLabel.includes('幻境'));
    const guessIdx = expanded.findIndex((s) => s.actionType === 'lunar_illusion_guess');
    expect(walkIdx).toBeGreaterThan(-1);
    expect(guessIdx).toBe(walkIdx + 1);

    const seats: PlayerSeat[] = [
      makeSeat(1, 'wolf'),
      makeSeat(2, 'wolf_beauty'),
      makeSeat(3, 'lunar_seer'),
      makeSeat(4, 'villager'),
      makeSeat(5, 'villager'),
      makeSeat(6, 'villager'),
    ];

    // 狼刀 4 號（非幻境死亡數 = 1），月神預言家驗到 2 號（狼美人）進入幻境
    // 情境 A：猜對 1 人 → 月神預言家出局
    const correctGuess = resolveNight({
      seats,
      round: 2,
      draft: {
        ...createEmptyNightDraft(2),
        lunarSeerCheckTarget: 2,
        lunarIllusionGuessCount: 1,
        wolfTarget: 4,
      },
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
    });
    expect(correctGuess.deaths.some((d) => d.seat === 3 && d.reason === 'lunar_illusion_backfire')).toBe(true);
    expect(correctGuess.seats[1].isAlive).toBe(true);

    // 情境 B：猜錯 0 人 → 狼美人（2 號）出局並連帶殉情被魅惑的 5 號
    const wrongGuess = resolveNight({
      seats,
      round: 2,
      draft: {
        ...createEmptyNightDraft(2),
        lunarSeerCheckTarget: 2,
        lunarIllusionGuessCount: 0,
        wolfTarget: 4,
        wolfBeautyCharmTarget: 5,
      },
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
    });
    expect(wrongGuess.deaths.some((d) => d.seat === 2 && d.reason === 'lunar_illusion_kill')).toBe(true);
    expect(wrongGuess.deaths.some((d) => d.seat === 5 && d.reason === 'wolf_beauty_charm')).toBe(true);
  });

  it('毒印女巫：累積毒印，當晚對自己施加毒印立即引爆全場所有毒印', () => {
    const seats: PlayerSeat[] = [
      makeSeat(1, 'wolf'),
      makeSeat(2, 'wolf'),
      makeSeat(3, 'venom_mark_witch'),
      makeSeat(4, 'villager'),
      makeSeat(5, 'villager'),
      makeSeat(6, 'villager'),
    ];

    const n1 = resolveNight({
      seats,
      round: 1,
      draft: { ...createEmptyNightDraft(1), venomMarkWitchMarkTarget: 1 },
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
    });
    expect(n1.expansionBatchState.venomMarkedSeats).toEqual([1]);

    // 第 2 晚對自己（3 號）施加毒印 → 立即引爆 1 號與 3 號
    const n2 = resolveNight({
      seats: n1.seats,
      round: 2,
      draft: { ...createEmptyNightDraft(2), venomMarkWitchMarkTarget: 3 },
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
      expansionBatchState: n1.expansionBatchState,
    });
    expect(n2.deaths.some((d) => d.seat === 1 && d.reason === 'venom_mark_detonate')).toBe(true);
    expect(n2.deaths.some((d) => d.seat === 3 && d.reason === 'venom_mark_detonate')).toBe(true);
    expect(n2.expansionBatchState.venomMarkedSeats).toEqual([]);
  });

  it('百步獵人：次夜起隨機鎖定目標狼人與 4 人名單（不含自己），狙中殺目標狼、偏離或放棄波及鄰居', () => {
    const seats: PlayerSeat[] = [
      makeSeat(1, 'wolf'),
      makeSeat(2, 'wolf'),
      makeSeat(3, 'sniper_hunter'),
      makeSeat(4, 'villager'),
      makeSeat(5, 'villager'),
      makeSeat(6, 'villager'),
    ];
    const roll = rollSniperHunterCandidates(seats, 2, () => 0);
    expect(roll).not.toBeNull();
    expect(roll!.candidateSeats).toHaveLength(4);
    expect(roll!.candidateSeats).toContain(roll!.targetWolfSeat);
    expect(roll!.candidateSeats).not.toContain(3);

    // 命中目標狼人（1 號）
    const hit = resolveNight({
      seats,
      round: 2,
      draft: {
        ...createEmptyNightDraft(2),
        sniperHunterTargetWolfSeat: 1,
        sniperHunterCandidateSeats: [1, 2, 4, 5],
        sniperHunterSnipeTarget: 1,
      },
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
    });
    expect(hit.deaths.some((d) => d.seat === 1 && d.reason === 'sniper_hunter_kill')).toBe(true);

    // 狙擊名單內另一名非目標狼人（2 號）→ 視為狙擊偏離，波及 1 號相鄰存活玩家（6 或 2）
    const stray = resolveNight({
      seats,
      round: 2,
      draft: {
        ...createEmptyNightDraft(2),
        sniperHunterTargetWolfSeat: 1,
        sniperHunterCandidateSeats: [1, 2, 4, 5],
        sniperHunterSnipeTarget: 2,
      },
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
      rng: () => 0,
    });
    const strayDeath = stray.deaths.find((d) => d.reason === 'sniper_hunter_stray');
    expect(strayDeath).toBeDefined();
    expect([2, 6]).toContain(strayDeath!.seat);
  });

  it('海妖與船長：順風技能偏移、上船免偏移並溺死撞船鄰居（海妖／船長免疫溺死）、無風免疫狼刀、海妖不可自爆', () => {
    const seats: PlayerSeat[] = [
      makeSeat(1, 'siren'),
      makeSeat(2, 'wolf'),
      makeSeat(3, 'captain'),
      makeSeat(4, 'seer'),
      makeSeat(5, 'witch'),
      makeSeat(6, 'villager'),
    ];

    // 海妖不可自爆
    const explode = resolveSelfExplode(seats, 1);
    expect(explode.allowed).toBe(false);

    // 第 2 晚：海妖選順風，船長選 5 號上船，狼刀指向 5 號（因上船不偏移仍中 5 號），
    // 且順風時 4 號會被視為船上玩家 5 號 → 4 號溺死！
    const n2 = resolveNight({
      seats,
      round: 2,
      draft: {
        ...createEmptyNightDraft(2),
        sirenWindDirection: 'clockwise',
        captainBoardTarget: 5,
        wolfTarget: 6, // 順風偏移：6 → 1 號（海妖）
        seerCheckTarget: 1, // 順風偏移：1 → 2 號（狼）
      },
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
    });
    expect(n2.deaths.some((d) => d.seat === 4 && d.reason === 'captain_drown')).toBe(true);
    expect(n2.deaths.some((d) => d.seat === 1 && d.reason === 'wolf_kill')).toBe(true);
    expect(n2.seerResult?.targetSeat).toBe(2);
    expect(n2.seerResult?.faction).toBe('wolf');
    expect(n2.sirenWindAnnouncement).toBe('clockwise');

    // 無風時船上玩家免疫狼刀且不奶穿
    const calmRes = resolveNight({
      seats,
      round: 2,
      draft: {
        ...createEmptyNightDraft(2),
        sirenWindDirection: 'calm',
        captainBoardTarget: 6,
        wolfTarget: 6,
        witchUseAntidote: true,
      },
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
    });
    expect(calmRes.deaths).toHaveLength(0);
    expect(calmRes.seats[5].isAlive).toBe(true);
  });
});
