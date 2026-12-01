import { beforeEach, describe, expect, it } from 'vitest';
import { getBoardById } from '../data/boards';
import {
  canAwakenedGargoyleConvert,
  canEclipseMaidDevour,
  checkVictory,
  createEmptyNightDraft,
  createInitialConversionState,
  createInitialFinalBatchState,
  createInitialMechWolfState,
  createInitialSeats,
  getBoardCompositionForPlayerCount,
  getBoardExpectedRoleCounts,
  getDefaultRuleOverridesForBoard,
  getNightSteps,
  getStepClaimSummary,
  getWakingWolfTeammateSeats,
  resolveAvengerAssassinate,
  resolveNight,
  syncConversionOnDeaths,
} from './index';
import type { PlayerSeat } from './types';
import { useGameStore } from '../store/gameStore';

function makeSeats(roles: string[]): PlayerSeat[] {
  return createInitialSeats(roles.length).map((s, idx) => ({
    ...s,
    roleId: roles[idx],
  }));
}

describe('1. 孤狼分開錄入機制與狼隊友計算', () => {
  it('實體發牌首夜 wolf_kill 步驟不得納入不見面孤狼（蝕日侍女、機械狼等）', () => {
    const mechBoard = getBoardById('10p-mech-wolf-psychic')!;
    const emptySeats = createInitialSeats(10);
    const wolfSummary = getStepClaimSummary(
      mechBoard,
      emptySeats,
      ['wolf', 'mech_wolf'],
      'wolf_kill',
    );
    expect(wolfSummary.roles.map((r) => r.roleId)).toEqual(['wolf']);

    const mechOwnSummary = getStepClaimSummary(
      mechBoard,
      emptySeats,
      ['mech_wolf'],
      'mech_wolf_learn',
    );
    expect(mechOwnSummary.roles.map((r) => r.roleId)).toEqual(['mech_wolf']);
  });

  it('getWakingWolfTeammateSeats 排除未入隊孤狼，入隊後才計入', () => {
    const seats = makeSeats([
      'wolf',
      'wolf',
      'eclipse_maid',
      'seer',
      'witch',
      'villager',
    ]);
    const beforeJoin = getWakingWolfTeammateSeats(seats, {
      finalBatchState: createInitialFinalBatchState(),
    });
    expect(beforeJoin.map((s) => s.seatNumber)).toEqual([1, 2]);

    const afterJoin = getWakingWolfTeammateSeats(seats, {
      finalBatchState: { ...createInitialFinalBatchState(), eclipseMaidJoinedTeam: true },
    });
    expect(afterJoin.map((s) => s.seatNumber)).toEqual([1, 2, 3]);
  });
});

describe('2. 持有警徽的玩家自爆程序（含發言階段與狼女孩自爆）', () => {
  beforeEach(() => {
    useGameStore.getState().selectBoard('12p-classic');
  });

  it('現任警長於白天發言階段自爆時，須先進入警徽移交，交徽後才自動入夜並重置 dayStage', () => {
    const store = useGameStore.getState();
    store.selectBoard('12p-classic');
    const seats = makeSeats([
      'wolf',
      'wolf',
      'wolf',
      'wolf',
      'seer',
      'witch',
      'hunter',
      'idiot',
      'villager',
      'villager',
      'villager',
      'villager',
    ]);
    useGameStore.setState({
      seats,
      phase: 'day_announcement',
      dayStage: 'speaking',
      round: 1,
      sheriffState: {
        ...useGameStore.getState().sheriffState,
        status: 'elected',
        sheriffSeat: 1,
        badgeStatus: 'active',
        pendingBadgeTransferFrom: null,
      },
    });

    const res = useGameStore.getState().selfExplode(1);
    expect(res.allowed).toBe(true);

    const midState = useGameStore.getState();
    expect(midState.phase).toBe('day_announcement');
    expect(midState.sheriffState.pendingBadgeTransferFrom).toBe(1);
    expect(midState.enterNightAfterPendingShooters).toBe(true);

    useGameStore.getState().transferSheriffBadge(2);
    const afterTransfer = useGameStore.getState();
    expect(afterTransfer.phase).toBe('night');
    expect(afterTransfer.round).toBe(2);
    expect(afterTransfer.dayStage).toBe('death_announcement');
    expect(afterTransfer.sheriffState.sheriffSeat).toBe(2);
    expect(afterTransfer.sheriffState.pendingBadgeTransferFrom).toBeNull();
  });

  it('狼女孩身為警長自爆時先等待撕毀／移交警徽，且於首日警長競選期自爆正確觸發吞警徽', () => {
    const store = useGameStore.getState();
    store.selectBoard('12p-classic');
    const seats = makeSeats([
      'wolf_girl',
      'wolf',
      'wolf',
      'wolf',
      'seer',
      'witch',
      'hunter',
      'idiot',
      'villager',
      'villager',
      'villager',
      'villager',
    ]);

    // 情境 A：持有警徽自爆 → 撕毀警徽後入夜
    useGameStore.setState({
      seats,
      phase: 'day_announcement',
      dayStage: 'speaking',
      round: 1,
      sheriffState: {
        ...useGameStore.getState().sheriffState,
        status: 'elected',
        sheriffSeat: 1,
        badgeStatus: 'active',
        pendingBadgeTransferFrom: null,
      },
    });
    const resA = useGameStore.getState().wolfGirlExplode(1);
    expect(resA.allowed).toBe(true);
    expect(useGameStore.getState().phase).toBe('day_announcement');
    expect(useGameStore.getState().sheriffState.pendingBadgeTransferFrom).toBe(1);

    useGameStore.getState().destroySheriffBadge();
    expect(useGameStore.getState().phase).toBe('night');
    expect(useGameStore.getState().round).toBe(2);
    expect(useGameStore.getState().sheriffState.badgeStatus).toBe('destroyed');

    // 情境 B：警長競選期單爆吞警徽
    useGameStore.setState({
      seats,
      phase: 'day_announcement',
      dayStage: 'sheriff_election',
      round: 1,
      ruleOverrides: {
        ...useGameStore.getState().ruleOverrides,
        badgeSwallowRule: 'single_explode',
      },
      sheriffState: {
        ...useGameStore.getState().sheriffState,
        status: 'speaking',
        sheriffSeat: null,
        badgeStatus: 'none',
        candidates: [1, 5],
        pendingBadgeTransferFrom: null,
        explodeCountDuringElection: 0,
      },
    });
    const resB = useGameStore.getState().wolfGirlExplode(1);
    expect(resB.allowed).toBe(true);
    expect(useGameStore.getState().sheriffState.status).toBe('swallowed');
    expect(useGameStore.getState().phase).toBe('night');
  });
});

describe('3. 蝕日侍女選目標防呆', () => {
  it('第 1 晚、自己、狼隊友皆禁止選擇，第 2 晚起僅允許存活非狼目標', () => {
    const seats = makeSeats(['eclipse_maid', 'wolf', 'seer', 'villager']);
    expect(canEclipseMaidDevour(seats, 1, 3).allowed).toBe(false);
    expect(canEclipseMaidDevour(seats, 2, 1).allowed).toBe(false); // 自己
    expect(canEclipseMaidDevour(seats, 2, 2).allowed).toBe(false); // 狼隊友
    expect(canEclipseMaidDevour(seats, 2, 3).allowed).toBe(true);
  });
});

describe('5. 覺醒石像鬼轉化目標相鄰規則（分板區分）', () => {
  it('《風聲諜影》雙覺醒石像鬼：每位僅能轉化自己左右相鄰的存活非狼玩家', () => {
    // 1: 覺石A, 2: 好人, 3: 好人, 4: 好人, 5: 覺石B, 6: 好人
    const seats = makeSeats([
      'awakened_gargoyle',
      'seer',
      'witch',
      'hunter',
      'awakened_gargoyle',
      'villager',
    ]);
    // 覺石 A（1 號）相鄰 2 號與 6 號，不可轉化 4 號（僅與覺石 B 相鄰）
    expect(
      canAwakenedGargoyleConvert(seats, 2, 1, {
        boardId: '10p-wind-espionage',
        actorSeatNumber: 1,
      }).allowed,
    ).toBe(true);
    expect(
      canAwakenedGargoyleConvert(seats, 6, 1, {
        boardId: '10p-wind-espionage',
        actorSeatNumber: 1,
      }).allowed,
    ).toBe(true);
    expect(
      canAwakenedGargoyleConvert(seats, 4, 1, {
        boardId: '10p-wind-espionage',
        actorSeatNumber: 1,
      }).allowed,
    ).toBe(false);

    // 覺石 B（5 號）相鄰 4 號與 6 號，不可轉化 2 號
    expect(
      canAwakenedGargoyleConvert(seats, 4, 1, {
        boardId: '10p-wind-espionage',
        actorSeatNumber: 5,
      }).allowed,
    ).toBe(true);
    expect(
      canAwakenedGargoyleConvert(seats, 2, 1, {
        boardId: '10p-wind-espionage',
        actorSeatNumber: 5,
      }).allowed,
    ).toBe(false);
  });

  it('《覺石覺攝》單覺醒石像鬼：可轉化第一晚睜眼狼隊友（如狼王）左右相鄰玩家，但不可用未見面孤狼相鄰位', () => {
    // 1: 覺石, 2: 平民, 3: 預言家, 4: 狼王(首夜睜眼狼), 5: 女巫, 6: 平民
    const seats = makeSeats([
      'awakened_gargoyle',
      'villager',
      'seer',
      'wolf_king',
      'witch',
      'villager',
    ]);
    // 5 號與狼王（4 號）相鄰 → 允許
    expect(
      canAwakenedGargoyleConvert(seats, 5, 1, { boardId: '10p-board-1468z48' }).allowed,
    ).toBe(true);
    // 3 號與狼王（4 號）相鄰 → 允許
    expect(
      canAwakenedGargoyleConvert(seats, 3, 1, { boardId: '10p-board-1468z48' }).allowed,
    ).toBe(true);
    // 2 號與覺石（1 號）相鄰 → 允許
    expect(
      canAwakenedGargoyleConvert(seats, 2, 1, { boardId: '10p-board-1468z48' }).allowed,
    ).toBe(true);
  });
});

describe('6. 《影子 & 復仇者》11～16 人完整配置與 5 條特殊規則', () => {
  it('11～16 人 6 套配置總人數、特殊角色與夜間步驟篩選完全正確', () => {
    const board = getBoardById('multi-avenger-shadow')!;
    expect(getDefaultRuleOverridesForBoard('multi-avenger-shadow').idiotNeedsExtraKill).toBe(true);

    for (const count of [11, 12, 13, 14, 15, 16]) {
      const comp = getBoardCompositionForPlayerCount(board, count);
      const total = [...comp.wolf, ...comp.good, ...(comp.thirdParty ?? [])].reduce(
        (sum, s) => sum + s.count,
        0,
      );
      expect(total).toBe(count);
    }

    // 11 人不含混血兒／守衛／白痴
    expect(getBoardExpectedRoleCounts(board, 11).hybrid).toBeUndefined();
    expect(getBoardExpectedRoleCounts(board, 11).guard).toBeUndefined();
    expect(getBoardExpectedRoleCounts(board, 11).idiot).toBeUndefined();
    const steps11 = getNightSteps(board, 1, 'physical_deal', 11);
    expect(steps11.some((s) => s.actorRoleIds.includes('hybrid'))).toBe(false);
    expect(steps11.some((s) => s.actorRoleIds.includes('guard'))).toBe(false);

    // 15 人含混血兒與守衛、不含白痴
    expect(getBoardExpectedRoleCounts(board, 15).hybrid).toBe(1);
    expect(getBoardExpectedRoleCounts(board, 15).guard).toBe(1);
    expect(getBoardExpectedRoleCounts(board, 15).idiot).toBeUndefined();

    // 16 人為 5 小狼、含守衛與白痴、不含混血兒
    expect(getBoardExpectedRoleCounts(board, 16).wolf).toBe(5);
    expect(getBoardExpectedRoleCounts(board, 16).guard).toBe(1);
    expect(getBoardExpectedRoleCounts(board, 16).idiot).toBe(1);
    expect(getBoardExpectedRoleCounts(board, 16).hybrid).toBeUndefined();
  });

  it('規則 1：影子選復仇者成為第三方情侶鏈（同生共死、第 2 晚帶刀無視守護、屠城勝且禁刺殺）', () => {
    const seats = makeSeats(['wolf', 'seer', 'guard', 'shadow', 'avenger', 'villager']);
    const baseInput = {
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
    };
    const r1 = resolveNight({
      ...baseInput,
      seats,
      draft: { ...createEmptyNightDraft(1), shadowMasterTarget: 5 },
      ruleOverrides: getDefaultRuleOverridesForBoard('multi-avenger-shadow'),
      round: 1,
      boardId: 'multi-avenger-shadow',
    });
    expect(r1.conversionState?.shadowAvengerThirdParty).toBe(true);
    expect(r1.conversionState?.avengerAlignedFaction).toBe('third_party');

    // 復仇者失去原刺殺技能
    const assas = resolveAvengerAssassinate(r1.seats, r1.conversionState!, 1, 1);
    expect(assas.allowed).toBe(false);

    // 第 2 晚共同睜眼帶刀（守衛守 2 號仍擋不住）
    const r2 = resolveNight({
      ...baseInput,
      seats: r1.seats,
      draft: { ...createEmptyNightDraft(2), guardTarget: 2, shadowAvengerKillTarget: 2 },
      ruleOverrides: getDefaultRuleOverridesForBoard('multi-avenger-shadow'),
      round: 2,
      boardId: 'multi-avenger-shadow',
      conversionState: r1.conversionState,
    });
    expect(r2.seats.find((s) => s.seatNumber === 2)?.isAlive).toBe(false);

    // 影子死亡時復仇者同生共死殉情
    const killedShadow = r2.seats.map((s) =>
      s.seatNumber === 4 ? { ...s, isAlive: false, deathReason: 'exiled' as const } : s,
    );
    const synced = syncConversionOnDeaths(killedShadow, r2.conversionState!, 2);
    expect(synced.seats.find((s) => s.seatNumber === 5)?.isAlive).toBe(false);
    expect(synced.linkedDeaths).toContainEqual({ seat: 5, reason: 'shadow_avenger_link' });

    // 僅餘影子與復仇者存活時第三方屠城勝
    const onlyCoupleAlive = r1.seats.map((s) =>
      s.seatNumber === 4 || s.seatNumber === 5 ? s : { ...s, isAlive: false },
    );
    const v = checkVictory(
      onlyCoupleAlive,
      getDefaultRuleOverridesForBoard('multi-avenger-shadow'),
      undefined,
      { conversionState: r1.conversionState },
    );
    expect(v.winner).toBe('third_party');
  });

  it('規則 4 & 5：影子與混血兒互選（復仇者幫狼）、混血兒選復仇者且影子選混血兒（成第三方）', () => {
    const seats = makeSeats(['wolf', 'seer', 'villager', 'shadow', 'avenger', 'hybrid']);
    const baseInput = {
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
    };

    // 規則 4：互選
    const mutual = resolveNight({
      ...baseInput,
      seats,
      draft: { ...createEmptyNightDraft(1), hybridIdolTarget: 4, shadowMasterTarget: 6 },
      ruleOverrides: getDefaultRuleOverridesForBoard('multi-avenger-shadow'),
      round: 1,
      boardId: 'multi-avenger-shadow',
    });
    expect(mutual.conversionState?.shadowHybridMutualGood).toBe(true);
    expect(mutual.conversionState?.avengerAlignedFaction).toBe('wolf');
    expect(mutual.hybridState.alignedFaction).toBe('good');

    // 規則 5：混血兒選復仇者(5)，影子選混血兒(6)
    const chain = resolveNight({
      ...baseInput,
      seats,
      draft: { ...createEmptyNightDraft(1), hybridIdolTarget: 5, shadowMasterTarget: 6 },
      ruleOverrides: getDefaultRuleOverridesForBoard('multi-avenger-shadow'),
      round: 1,
      boardId: 'multi-avenger-shadow',
    });
    expect(chain.conversionState?.shadowAvengerThirdParty).toBe(true);
    expect(chain.conversionState?.avengerAlignedFaction).toBe('third_party');
    expect(chain.hybridState.alignedFaction).toBe('third_party');
  });

  it('復仇者死亡刺殺未變身影子獨自獲勝，且不可重複觸發', () => {
    const seats = makeSeats(['wolf', 'seer', 'shadow', 'avenger', 'villager']);
    const conv = {
      ...createInitialConversionState(),
      shadowMasterSeat: 2,
      avengerAlignedFaction: 'wolf' as const,
    };
    const res = resolveAvengerAssassinate(seats, conv, 3, 1);
    expect(res.allowed).toBe(true);
    expect(res.instantVictory.winner).toBe('third_party');
    expect(res.state.avengerAssassinateUsed).toBe(true);

    const retry = resolveAvengerAssassinate(res.seats, res.state, 2, 1);
    expect(retry.allowed).toBe(false);
  });
});
