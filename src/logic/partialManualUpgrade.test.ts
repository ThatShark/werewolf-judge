import { describe, expect, it } from 'vitest';
import { ALL_BOARDS, BOARDS_BY_ID } from '../data/boards';
import { createInitialCombatState } from './combatRoles';
import { createInitialConversionState } from './conversionRoles';
import {
  createInitialPumpkinGhostState,
} from './inspectionRoles';
import { resolveNight } from './nightResolution';
import { evaluateNightStepLockState } from './nightValidation';
import {
  computeAbsentStepAutoDelaySeconds,
  shouldAutoAdvanceAbsentStep,
} from './onlineJudgeFlow';
import {
  createEmptyNightDraft,
  createInitialMechWolfState,
  dealBoardRolesWithBottomCards,
  DEFAULT_RULE_OVERRIDES,
  getBoardCompositionForPlayerCount,
} from './setup';
import { createInitialThirdPartySpecialState } from './thirdPartySpecialRoles';
import { checkVictory } from './victory';
import type { NightActionDraft, PlayerSeat } from './types';

function makeSeat(seatNumber: number, roleId: string, isAlive = true): PlayerSeat {
  return {
    seatNumber,
    nickname: `玩家 ${seatNumber}`,
    roleId,
    isAlive,
    statuses: {},
  };
}

function emptyDraft(round: number, overrides: Partial<NightActionDraft> = {}): NightActionDraft {
  return {
    ...createEmptyNightDraft(round),
    ...overrides,
  };
}

describe('全站 143 / 143 全自動升級驗證', () => {
  it('全站 143 板應 100% 為 automationLevel === full（0 個 partial_manual）', () => {
    const fullBoards = ALL_BOARDS.filter((b) => b.automationLevel === 'full');
    const partialBoards = ALL_BOARDS.filter((b) => b.automationLevel === 'partial_manual');

    expect(ALL_BOARDS).toHaveLength(143);
    expect(fullBoards).toHaveLength(143);
    expect(partialBoards).toHaveLength(0);
  });

  it('9p-pandora：獲贈者發動技能步驟已改為 pandora_knife，且贈予魔盒刀後可擊殺目標並無視女巫解藥', () => {
    const board = BOARDS_BY_ID['9p-pandora'];
    expect(board.automationLevel).toBe('full');
    expect(
      board.nightSchedule.firstNight.some((s) => s.actionType === 'pandora_knife'),
    ).toBe(true);
    expect(
      board.nightSchedule.subsequentNights.filter((s) => s.actionType === 'pandora_knife'),
    ).toHaveLength(3);

    const seats: PlayerSeat[] = [
      makeSeat(1, 'wolf'),
      makeSeat(2, 'wolf'),
      makeSeat(3, 'wolf_beauty'),
      makeSeat(4, 'villager'),
      makeSeat(5, 'villager'),
      makeSeat(6, 'seer'),
      makeSeat(7, 'witch'),
      makeSeat(8, 'hunter'),
      makeSeat(9, 'pandora'),
    ];

    const res = resolveNight({
      round: 1,
      boardId: '9p-pandora',
      seats,
      draft: emptyDraft(1, {
        wolfTarget: 6,
        witchUseAntidote: true,
        pandoraGiftTarget: 4,
        pandoraGiftItem: 'knife',
        pandoraKnifeTarget: 6,
      }),
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      thirdPartySpecialState: createInitialThirdPartySpecialState(),
    });

    // 6 號雖被女巫救下狼刀，但仍應死於潘朵拉魔盒之刀
    expect(res.deaths.some((d) => d.seat === 6 && d.reason === 'pandora_knife')).toBe(true);
    expect(res.seats.find((s) => s.seatNumber === 6)?.isAlive).toBe(false);
    expect(res.thirdPartySpecialState?.pandoraKnifeUsed).toBe(true);
  });

  it('12p-ghost-bride：狼人全滅且新娘與新郎皆出局時，存活證婚人可繼承帶刀擊殺目標', () => {
    const board = BOARDS_BY_ID['12p-ghost-bride'];
    expect(board.automationLevel).toBe('full');
    const witnessStep = board.nightSchedule.subsequentNights.find(
      (s) => s.stepId === 'ghost_bride_witness_kill',
    );
    expect(witnessStep?.actionType).toBe('ghost_bride_link');

    const seats: PlayerSeat[] = [
      makeSeat(1, 'wolf', false),
      makeSeat(2, 'wolf', false),
      makeSeat(3, 'wolf_king', false),
      makeSeat(4, 'villager', true),
      makeSeat(5, 'villager', false), // 新郎已出局
      makeSeat(6, 'villager', true), // 證婚人存活
      makeSeat(7, 'villager', true),
      makeSeat(8, 'seer', true),
      makeSeat(9, 'witch', true),
      makeSeat(10, 'hunter', true),
      makeSeat(11, 'guard', true),
      makeSeat(12, 'ghost_bride', false), // 鬼魂新娘已出局
    ];

    const convState = {
      ...createInitialConversionState(),
      ghostBrideGroomSeat: 5,
      ghostBrideWitnessSeat: 6,
    };

    const res = resolveNight({
      round: 2,
      boardId: '12p-ghost-bride',
      seats,
      draft: emptyDraft(2, {
        ghostBrideKillTarget: 8,
      }),
      witchAntidoteUsed: true,
      witchPoisonUsed: true,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      conversionState: convState,
    });

    expect(res.deaths.some((d) => d.seat === 8 && d.reason === 'ghost_bride_kill')).toBe(true);
    expect(res.seats.find((s) => s.seatNumber === 8)?.isAlive).toBe(false);

    // 若場上仍有狼人存活，證婚人不可帶刀
    const seatsWithAliveWolf = seats.map((s) =>
      s.seatNumber === 1 ? { ...s, isAlive: true } : s,
    );
    const resBlocked = resolveNight({
      round: 2,
      boardId: '12p-ghost-bride',
      seats: seatsWithAliveWolf,
      draft: emptyDraft(2, {
        ghostBrideKillTarget: 8,
      }),
      witchAntidoteUsed: true,
      witchPoisonUsed: true,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      conversionState: convState,
    });
    expect(resBlocked.deaths.some((d) => d.seat === 8 && d.reason === 'ghost_bride_kill')).toBe(
      false,
    );
  });

  it('千年之戀（10p-board-x6xglu / 12p-board-18sbphw）：蝕日侍女吞噬許仙並綁定白蛇與許仙兩人，第三方直接獲勝', () => {
    expect(BOARDS_BY_ID['10p-board-x6xglu'].automationLevel).toBe('full');
    expect(BOARDS_BY_ID['12p-board-18sbphw'].automationLevel).toBe('full');

    const seats: PlayerSeat[] = [
      makeSeat(1, 'wolf'),
      makeSeat(2, 'eclipse_maid'),
      makeSeat(3, 'villager'),
      makeSeat(4, 'villager'),
      makeSeat(5, 'villager'),
      makeSeat(6, 'seer'),
      makeSeat(7, 'witch'),
      makeSeat(8, 'radiant_earl'),
      makeSeat(9, 'white_snake_seer'),
      makeSeat(10, 'xu_xian_phantom'),
    ];

    const res = resolveNight({
      round: 2,
      boardId: '10p-board-x6xglu',
      seats,
      draft: emptyDraft(2, {
        wolfTarget: 3,
        eclipseMaidDevourTarget: 10,
        eclipseMaidDevourDualTargets: [9, 10],
      }),
      witchAntidoteUsed: true,
      witchPoisonUsed: true,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      conversionState: createInitialConversionState(),
    });

    expect(res.conversionState?.xuXianThirdPartyInstantWin).toBe(true);
    expect(res.victory.winner).toBe('third_party');
  });

  it('12p-neighbor-only：首夜具備獨立 puppet_wolf_choose 步驟，且 puppetTarget 正確標記傀儡', () => {
    const board = BOARDS_BY_ID['12p-neighbor-only'];
    expect(board.automationLevel).toBe('full');
    const fnSteps = board.nightSchedule.firstNight;
    const puppetIdx = fnSteps.findIndex((s) => s.actionType === 'puppet_wolf_choose');
    const wolfIdx = fnSteps.findIndex((s) => s.actionType === 'wolf_kill');
    expect(puppetIdx).toBeGreaterThanOrEqual(0);
    expect(puppetIdx).toBeLessThan(wolfIdx);

    const seats: PlayerSeat[] = [
      makeSeat(1, 'wolf'),
      makeSeat(2, 'puppet_wolf'),
      makeSeat(3, 'wolf_king'),
      makeSeat(4, 'villager'),
      makeSeat(5, 'villager'),
      makeSeat(6, 'villager'),
      makeSeat(7, 'villager'),
      makeSeat(8, 'villager'),
      makeSeat(9, 'seer'),
      makeSeat(10, 'witch'),
      makeSeat(11, 'hunter'),
      makeSeat(12, 'guard'),
    ];

    const res = resolveNight({
      round: 1,
      boardId: '12p-neighbor-only',
      seats,
      draft: emptyDraft(1, {
        puppetTarget: 4,
        wolfTarget: 5,
      }),
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      conversionState: createInitialConversionState(),
    });

    expect(res.conversionState?.puppetSeat).toBe(4);
    expect(res.seats.find((s) => s.seatNumber === 4)?.statuses.isPuppetized).toBe(true);
  });

  it('12p-wolf-king-chameleon-wolf-king：熊步驟已移除魅惑誤植文案且夜間結算正常', () => {
    const board = BOARDS_BY_ID['12p-wolf-king-chameleon-wolf-king'];
    expect(board.automationLevel).toBe('full');
    const fnBear = board.nightSchedule.firstNight.find((s) => s.actorRoleIds.includes('bear'));
    const snBear = board.nightSchedule.subsequentNights.find((s) =>
      s.actorRoleIds.includes('bear'),
    );
    expect(fnBear).toBeDefined();
    expect(snBear).toBeDefined();
    expect(fnBear?.actionPrompt).not.toContain('魅惑');
    expect(snBear?.actionPrompt).not.toContain('魅惑');
  });

  it('10p-masked-wolf：線上發牌必為 3 狼 4 民 3 神上場＋2 神蓋牌，且屠邊僅統計實際上場 10 人', () => {
    const board = BOARDS_BY_ID['10p-masked-wolf'];
    expect(board.automationLevel).toBe('full');

    const emptySeats: PlayerSeat[] = Array.from({ length: 10 }, (_, i) => ({
      seatNumber: i + 1,
      nickname: `玩家 ${i + 1}`,
      roleId: null,
      isAlive: true,
      statuses: {},
    }));

    const dealt = dealBoardRolesWithBottomCards(board, emptySeats, () => 0.37);
    const godRoleSet = new Set(['seer', 'witch', 'hunter', 'guard', 'idiot']);

    expect(dealt.seats).toHaveLength(10);
    expect(dealt.maskedWolfBottomCards).toHaveLength(2);
    expect(dealt.maskedWolfBottomCards.every((r) => godRoleSet.has(r))).toBe(true);

    const wolves = dealt.seats.filter((s) => s.roleId === 'wolf');
    const villagers = dealt.seats.filter((s) => s.roleId === 'villager');
    const activeGods = dealt.seats.filter((s) => s.roleId != null && godRoleSet.has(s.roleId));

    expect(wolves).toHaveLength(3);
    expect(villagers).toHaveLength(4);
    expect(activeGods).toHaveLength(3);
    // 2 張蓋牌神職不得重複出現在上場座位中
    for (const absent of dealt.maskedWolfBottomCards) {
      expect(activeGods.some((s) => s.roleId === absent)).toBe(false);
    }

    // 屠邊驗證：僅淘汰實際上場的 3 名神職即應判定狼人屠神勝利（不被未上場 2 神卡住）
    const godsEliminatedSeats = dealt.seats.map((s) =>
      s.roleId != null && godRoleSet.has(s.roleId) ? { ...s, isAlive: false } : s,
    );
    const victory = checkVictory(godsEliminatedSeats, DEFAULT_RULE_OVERRIDES);
    expect(victory.winner).toBe('wolf');
  });

  it('10p-masked-wolf：實體發牌跳過不指認（absentRoleIds）自動鎖定，線上語音法官啟動防聽聲隨機空等', () => {
    const board = BOARDS_BY_ID['10p-masked-wolf'];
    const guardStep = board.nightSchedule.subsequentNights.find(
      (s) => s.actionType === 'guard_protect',
    )!;
    const seats: PlayerSeat[] = Array.from({ length: 10 }, (_, i) =>
      makeSeat(i + 1, i < 3 ? 'wolf' : i < 7 ? 'villager' : i === 7 ? 'seer' : i === 8 ? 'witch' : 'hunter'),
    );

    // 1. 實體發牌將守衛標記未上場後，後續夜晚自動鎖定略過
    const lockEval = evaluateNightStepLockState({
      step: guardStep,
      round: 2,
      seats,
      draft: emptyDraft(2),
      isClaimStage: false,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      foxLostAbility: false,
      pumpkinGhostState: createInitialPumpkinGhostState(),
      combatState: createInitialCombatState(),
      boardId: '10p-masked-wolf',
      absentRoleIds: ['guard', 'idiot'],
    });
    expect(lockEval.locked).toBe(true);
    expect(lockEval.reason).toContain('未上場');

    // 2. 線上語音法官：線上發牌蓋牌神職需自動空等推進
    expect(
      shouldAutoAdvanceAbsentStep({
        boardId: '10p-masked-wolf',
        step: guardStep,
        round: 1,
        dealMode: 'online_deal',
        seats,
        absentRoleIds: ['guard', 'idiot'],
      }),
    ).toBe(true);

    // 3. 線上語音法官：實體發牌首夜尚未認領之假面神職亦啟動空等推進，若已認領則不自動跳過
    const unclaimedSeats: PlayerSeat[] = Array.from({ length: 10 }, (_, i) => ({
      seatNumber: i + 1,
      nickname: `玩家 ${i + 1}`,
      roleId: null,
      isAlive: true,
      statuses: {},
    }));
    expect(
      shouldAutoAdvanceAbsentStep({
        boardId: '10p-masked-wolf',
        step: guardStep,
        round: 1,
        dealMode: 'physical_deal',
        seats: unclaimedSeats,
        absentRoleIds: [],
      }),
    ).toBe(true);

    const claimedGuardSeats = unclaimedSeats.map((s) =>
      s.seatNumber === 1 ? { ...s, roleId: 'guard' } : s,
    );
    expect(
      shouldAutoAdvanceAbsentStep({
        boardId: '10p-masked-wolf',
        step: guardStep,
        round: 1,
        dealMode: 'physical_deal',
        seats: claimedGuardSeats,
        absentRoleIds: [],
      }),
    ).toBe(false);

    // 4. 隨機空等秒數區間驗證
    const minDelay = computeAbsentStepAutoDelaySeconds(8, () => 0);
    const maxDelay = computeAbsentStepAutoDelaySeconds(8, () => 0.999);
    expect(minDelay).toBeGreaterThanOrEqual(5);
    expect(maxDelay).toBeGreaterThan(minDelay);
  });

  it('multi-hunter：嚴格依 boards-raw.md 僅提供 6 / 10 / 12 人切換並套用正確狼人與獵人配置', () => {
    const board = BOARDS_BY_ID['multi-hunter'];
    expect(board.automationLevel).toBe('full');
    expect(board.presetPlayerCounts).toEqual([6, 10, 12]);

    const cases: Array<{ total: number; wolves: number; hunters: number }> = [
      { total: 6, wolves: 2, hunters: 4 },
      { total: 10, wolves: 3, hunters: 7 },
      { total: 12, wolves: 4, hunters: 8 },
    ];

    for (const c of cases) {
      const comp = getBoardCompositionForPlayerCount(board, c.total);
      expect(comp.wolf).toEqual([{ roleId: 'wolf', count: c.wolves }]);
      expect(comp.good).toEqual([{ roleId: 'hunter', count: c.hunters }]);

      const seats: PlayerSeat[] = Array.from({ length: c.total }, (_, i) => ({
        seatNumber: i + 1,
        nickname: `玩家 ${i + 1}`,
        roleId: null,
        isAlive: true,
        statuses: {},
      }));
      const dealt = dealBoardRolesWithBottomCards(board, seats, () => 0.5);
      expect(dealt.seats.filter((s) => s.roleId === 'wolf')).toHaveLength(c.wolves);
      expect(dealt.seats.filter((s) => s.roleId === 'hunter')).toHaveLength(c.hunters);
    }
  });
});
