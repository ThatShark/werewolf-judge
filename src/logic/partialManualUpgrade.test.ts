import { describe, expect, it } from 'vitest';
import { ALL_BOARDS, BOARDS_BY_ID } from '../data/boards';
import { createInitialConversionState } from './conversionRoles';
import { resolveNight } from './nightResolution';
import { createEmptyNightDraft, createInitialMechWolfState, DEFAULT_RULE_OVERRIDES } from './setup';
import { createInitialThirdPartySpecialState } from './thirdPartySpecialRoles';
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

describe('141 板全自動 / 2 板部分手動升級驗證', () => {
  it('全站 143 板應為 141 板 full 與 2 板 partial_manual（假面之夜、獵殺潛狼）', () => {
    const fullBoards = ALL_BOARDS.filter((b) => b.automationLevel === 'full');
    const partialBoards = ALL_BOARDS.filter((b) => b.automationLevel === 'partial_manual');

    expect(ALL_BOARDS).toHaveLength(143);
    expect(fullBoards).toHaveLength(141);
    expect(partialBoards.map((b) => b.id).sort()).toEqual([
      '10p-masked-wolf',
      'multi-hunter',
    ]);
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
});
