import { beforeEach, describe, expect, it, vi } from 'vitest';

// 在 Node 測試環境預先注入記憶體版 localStorage，供 Zustand persist 中介層使用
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

import { getBoardById } from '../../data/boards';
import {
  DEFAULT_RULE_OVERRIDES,
  buildGameSummaryMatrix,
  checkVictory,
  countAliveFactions,
  createEmptyNightDraft,
  createInitialCombatState,
  createInitialConversionState,
  createInitialMechWolfState,
  createInitialPumpkinGhostState,
  createInitialSeats,
  createInitialThirdPartySpecialState,
  createInitialTreasureMasterState,
  evaluateNightStepLockState,
  getNightSteps,
  resolveBaiZeDelayedDeath,
  resolveDayExile,
  resolveMaskedVillagerDelayedDeath,
  resolveNight,
  resolveOldRascalDelayedDeath,
  resolveSheriffVoteRound,
  resolveWhiteCatDelayedDeath,
  startSheriffElection,
  tallyExileVotes,
  withdrawSheriffCandidate,
} from '../index';
import type { DayHistoryEntry, NightHistoryEntry, PlayerSeat } from '../types';
import { useGameStore } from '../../store/gameStore';
import {
  fitTextEllipsis,
  renderGameSummaryCanvas,
  splitGraphemes,
  wrapTextLines,
} from '../../utils/exportGameSummaryImage';

function setupBoard(
  boardId: string,
  roles: string[],
  options?: {
    enableSheriff?: boolean;
    victoryMode?: 'slaughter_side' | 'slaughter_all';
    badgeSwallowRule?: 'single_explode' | 'double_explode';
  },
) {
  const store = useGameStore.getState();
  store.selectBoard(boardId);
  if (options) {
    useGameStore.getState().updateRuleOverrides({
      ...(options.enableSheriff !== undefined ? { enableSheriff: options.enableSheriff } : {}),
      ...(options.victoryMode !== undefined ? { victoryMode: options.victoryMode } : {}),
      ...(options.badgeSwallowRule !== undefined
        ? { badgeSwallowRule: options.badgeSwallowRule }
        : {}),
    });
  }
  roles.forEach((roleId, idx) => {
    useGameStore.getState().assignRole(idx + 1, roleId);
  });
  const res = useGameStore.getState().startGame();
  expect(res.ok, `板子 ${boardId} 開局失敗: ${res.errors.join('; ')}`).toBe(true);
}

/** 檢查字串是否含有被切爛的孤立 UTF-16 代理字元（lone high/low surrogate） */
function hasLoneSurrogate(str: string): boolean {
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = str.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      i += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

describe('真人失誤補救與極端資料邊界壓力測試（manualOverrideAndChaos）', () => {
  beforeEach(() => {
    localStorage.clear();
    useGameStore.getState().dissolveRoom();
  });

  // =========================================================================
  // 1. 手動調整生死（復活／強制出局）狀態連鎖測試
  // =========================================================================
  describe('1. 手動調整生死（復活／強制出局）狀態連鎖測試', () => {
    const CLASSIC_12 = [
      'wolf',
      'wolf',
      'wolf',
      'wolf',
      'villager',
      'villager',
      'villager',
      'villager',
      'seer',
      'witch',
      'hunter',
      'idiot',
    ];

    it('預言家出局後透過 gameStore 手動復活，當晚夜間排程恢復睜眼解鎖並正常產出查驗結果，勝負與存活數一致', () => {
      setupBoard('12p-classic', CLASSIC_12, {
        enableSheriff: false,
        victoryMode: 'slaughter_side',
      });

      // 第一晚：狼刀 9 號預言家
      useGameStore.getState().updateNightDraft({ wolfTarget: 9, seerCheckTarget: 1 });
      useGameStore.getState().finishNight();
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 9)?.isAlive).toBe(false);

      // 進入第二晚（預言家目前為出局狀態）
      useGameStore.getState().proceedToDaySpeaking();
      useGameStore.getState().proceedToDayVote();
      useGameStore.getState().advanceToNextNight();
      expect(useGameStore.getState().round).toBe(2);

      const board = getBoardById('12p-classic')!;
      const n2Steps = getNightSteps(board, 2, 'physical_deal', 12, 'physical_judge');
      const seerStep = n2Steps.find((s) => s.actionType === 'seer_check');
      expect(seerStep).toBeDefined();

      // 驗證出局狀態下，預言家步驟被鎖定（locked = true）
      const stateBeforeRevive = useGameStore.getState();
      const lockWhenDead = evaluateNightStepLockState({
        step: seerStep!,
        round: stateBeforeRevive.round,
        seats: stateBeforeRevive.seats,
        draft: stateBeforeRevive.currentNightDraft,
        isClaimStage: false,
        witchAntidoteUsed: stateBeforeRevive.witchAntidoteUsed,
        witchPoisonUsed: stateBeforeRevive.witchPoisonUsed,
        foxLostAbility: stateBeforeRevive.foxLostAbility ?? false,
        pumpkinGhostState:
          stateBeforeRevive.pumpkinGhostState ?? createInitialPumpkinGhostState(),
        combatState: stateBeforeRevive.combatState ?? createInitialCombatState(),
      });
      expect(lockWhenDead.locked).toBe(true);
      expect(lockWhenDead.reason).toContain('已出局');

      // 法官透過 gameStore 手動將 9 號預言家改回「存活」
      useGameStore.getState().toggleSeatAlive(9);
      const stateAfterRevive = useGameStore.getState();
      expect(stateAfterRevive.seats.find((s) => s.seatNumber === 9)?.isAlive).toBe(true);
      expect(stateAfterRevive.seats.find((s) => s.seatNumber === 9)?.deathReason).toBeUndefined();

      // 驗證復活後，當晚夜間排程立刻恢復預言家睜眼解鎖（locked = false）
      const lockWhenAlive = evaluateNightStepLockState({
        step: seerStep!,
        round: stateAfterRevive.round,
        seats: stateAfterRevive.seats,
        draft: stateAfterRevive.currentNightDraft,
        isClaimStage: false,
        witchAntidoteUsed: stateAfterRevive.witchAntidoteUsed,
        witchPoisonUsed: stateAfterRevive.witchPoisonUsed,
        foxLostAbility: stateAfterRevive.foxLostAbility ?? false,
        pumpkinGhostState:
          stateAfterRevive.pumpkinGhostState ?? createInitialPumpkinGhostState(),
        combatState: stateAfterRevive.combatState ?? createInitialCombatState(),
      });
      expect(lockWhenAlive.locked).toBe(false);

      // 驗證當晚預言家可正常查驗 2 號狼人並於天亮寫入查驗紀錄
      useGameStore.getState().updateNightDraft({ wolfTarget: 5, seerCheckTarget: 2 });
      useGameStore.getState().finishNight();
      const afterN2 = useGameStore.getState();
      expect(afterN2.nightHistory[1]?.seerResult).toEqual({ targetSeat: 2, faction: 'wolf' });

      // 存活人數與陣營統計完全一致（4 狼、3 民、4 神）
      const counts = countAliveFactions(afterN2.seats, afterN2.ruleOverrides);
      expect(counts).toEqual({ wolves: 4, villagers: 3, gods: 4 });
      expect(checkVictory(afterN2.seats, afterN2.ruleOverrides).winner).toBeNull();
    });

    it('最後一隻狼人出局觸發 game_over 後手動復活：解除 game_over、恢復 wolf_kill 睜眼並與屠邊／屠城勝負一致', () => {
      setupBoard('12p-classic', CLASSIC_12, {
        enableSheriff: false,
        victoryMode: 'slaughter_side',
      });

      // 首夜空刀，先手動標記 1、2、3 號狼出局，再白天放逐最後一隻 4 號狼 → 觸發好人勝 game_over
      useGameStore.getState().finishNight();
      useGameStore.getState().toggleSeatAlive(1);
      useGameStore.getState().toggleSeatAlive(2);
      useGameStore.getState().toggleSeatAlive(3);
      useGameStore.getState().proceedToDaySpeaking();
      useGameStore.getState().proceedToDayVote();
      useGameStore.getState().exilePlayer(4);

      expect(useGameStore.getState().phase).toBe('game_over');
      expect(useGameStore.getState().winner).toBe('good');

      // 法官發現誤判，透過 gameStore 手動將 4 號狼人改回「存活」
      useGameStore.getState().toggleSeatAlive(4);
      const afterRevive = useGameStore.getState();
      expect(afterRevive.seats.find((s) => s.seatNumber === 4)?.isAlive).toBe(true);
      expect(afterRevive.winner).toBeNull();
      expect(afterRevive.winReason).toBeNull();
      // 必須從 game_over 還原回白天，不得卡死在結算畫面
      expect(afterRevive.phase).toBe('day_vote');

      // 順利推進至第二晚並驗證 wolf_kill 步驟恢復解鎖且可正常落刀
      useGameStore.getState().advanceToNextNight();
      const board = getBoardById('12p-classic')!;
      const n2Steps = getNightSteps(board, 2, 'physical_deal', 12, 'physical_judge');
      const wolfStep = n2Steps.find((s) => s.actionType === 'wolf_kill')!;
      const n2State = useGameStore.getState();
      const wolfLock = evaluateNightStepLockState({
        step: wolfStep,
        round: n2State.round,
        seats: n2State.seats,
        draft: n2State.currentNightDraft,
        isClaimStage: false,
        witchAntidoteUsed: n2State.witchAntidoteUsed,
        witchPoisonUsed: n2State.witchPoisonUsed,
        foxLostAbility: n2State.foxLostAbility ?? false,
        pumpkinGhostState: n2State.pumpkinGhostState ?? createInitialPumpkinGhostState(),
        combatState: n2State.combatState ?? createInitialCombatState(),
      });
      expect(wolfLock.locked).toBe(false);

      // 手動把 5、6、7 三民標記出局，再由復活的 4 號狼人刀死最後一民 8 號 → 屠邊模式狼勝
      useGameStore.getState().toggleSeatAlive(5);
      useGameStore.getState().toggleSeatAlive(6);
      useGameStore.getState().toggleSeatAlive(7);
      // 驗證切換為屠城模式（slaughter_all）前：4 神仍存活，屠邊會判狼勝、屠城不判勝
      const simulatedSeatsAfterKill8 = useGameStore
        .getState()
        .seats.map((s) => (s.seatNumber === 8 ? { ...s, isAlive: false } : s));
      expect(
        countAliveFactions(simulatedSeatsAfterKill8, useGameStore.getState().ruleOverrides),
      ).toEqual({ wolves: 1, villagers: 0, gods: 4 });
      expect(
        checkVictory(simulatedSeatsAfterKill8, {
          ...DEFAULT_RULE_OVERRIDES,
          victoryMode: 'slaughter_side',
        }).winner,
      ).toBe('wolf');
      expect(
        checkVictory(simulatedSeatsAfterKill8, {
          ...DEFAULT_RULE_OVERRIDES,
          victoryMode: 'slaughter_all',
        }).winner,
      ).toBeNull();

      // 正式執行狼刀 8 號完成第二晚：屠邊判定狼人獲勝
      useGameStore.getState().updateNightDraft({ wolfTarget: 8 });
      useGameStore.getState().finishNight();
      expect(useGameStore.getState().phase).toBe('game_over');
      expect(useGameStore.getState().winner).toBe('wolf');
    });

    it('警長誤判出局進入待移交狀態後手動復活，自動清除 pendingBadgeTransferFrom 不卡死', () => {
      setupBoard('12p-classic', CLASSIC_12, { enableSheriff: true });
      useGameStore.getState().finishNight();
      useGameStore.getState().startSheriffElection([9]);
      useGameStore.getState().proceedToDeathAnnouncement();
      expect(useGameStore.getState().sheriffState.sheriffSeat).toBe(9);

      // 法官誤點將 9 號警長標記出局 → 觸發待移交警徽
      useGameStore.getState().toggleSeatAlive(9);
      expect(useGameStore.getState().sheriffState.pendingBadgeTransferFrom).toBe(9);

      // 法官立刻將 9 號改回存活 → 自動解除待移交卡點，9 號仍為有效警長
      useGameStore.getState().toggleSeatAlive(9);
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 9)?.isAlive).toBe(true);
      expect(useGameStore.getState().sheriffState.sheriffSeat).toBe(9);
      expect(useGameStore.getState().sheriffState.pendingBadgeTransferFrom).toBeNull();
    });
  });

  // =========================================================================
  // 2. 單日連續自爆與多重連鎖佇列測試
  // =========================================================================
  describe('2. 單日連續自爆與多重連鎖佇列測試', () => {
    const WWK_ROLES = [
      'white_wolf_king',
      'wolf',
      'wolf',
      'wolf',
      'villager',
      'villager',
      'villager',
      'villager',
      'seer',
      'witch',
      'hunter',
      'guard',
    ];

    it('同一白天：夜死獵人待開槍＋警長白狼王自爆帶人 → 消化前另一狼人再自爆 → 警徽移交新警長被獵人射殺 → 再次移交後自動入夜，佇列零覆蓋不卡死', () => {
      setupBoard('12p-wolf-king-guard-white-wolf-king', WWK_ROLES, { enableSheriff: true });
      // 首夜狼刀 11 號獵人（天亮公布死訊後進入 pendingShooters）
      useGameStore.getState().updateNightDraft({ wolfTarget: 11 });
      useGameStore.getState().finishNight();
      // 1 號白狼王當選警長，接著公布首夜死訊（11 號獵人進待開槍佇列）
      useGameStore.getState().startSheriffElection([1]);
      useGameStore.getState().proceedToDeathAnnouncement();
      expect(useGameStore.getState().sheriffState.sheriffSeat).toBe(1);
      expect(useGameStore.getState().pendingShooters.map((p) => p.seatNumber)).toEqual([11]);

      // 第 1 次自爆：11 號尚未開槍前，1 號白狼王自爆並帶走 9 號預言家
      const wwkRes = useGameStore.getState().whiteWolfKingExplode(1, 9);
      expect(wwkRes.allowed).toBe(true);
      const afterBoom1 = useGameStore.getState();
      expect(afterBoom1.phase).toBe('day_announcement');
      expect(afterBoom1.enterNightAfterPendingShooters).toBe(true);
      expect(afterBoom1.sheriffState.pendingBadgeTransferFrom).toBe(1);
      // 關鍵斷言：白狼王自爆帶人時，絕不可覆蓋原本待開槍的 11 號獵人！
      expect(afterBoom1.pendingShooters.map((p) => p.seatNumber)).toEqual([11]);

      // 第 2 次連續自爆（同一白天、佇列尚未消化）：2 號小狼接著自爆！
      const boom2 = useGameStore.getState().selfExplode(2);
      expect(boom2.allowed).toBe(true);
      const afterBoom2 = useGameStore.getState();
      // 關鍵斷言：絕不可清空或覆蓋原本的 11 號開槍資格與 1 號警徽移交，也不可提前強制入夜！
      expect(afterBoom2.phase).toBe('day_announcement');
      expect(afterBoom2.round).toBe(1);
      expect(afterBoom2.enterNightAfterPendingShooters).toBe(true);
      expect(afterBoom2.pendingShooters.map((p) => p.seatNumber)).toEqual([11]);
      expect(afterBoom2.sheriffState.pendingBadgeTransferFrom).toBe(1);
      expect(afterBoom2.seats.find((s) => s.seatNumber === 2)?.isAlive).toBe(false);

      // 依序消化 #1：1 號白狼王移交警徽給 5 號平民（此時 11 號尚未開槍，不可提前入夜）
      useGameStore.getState().transferSheriffBadge(5);
      const afterTransfer1 = useGameStore.getState();
      expect(afterTransfer1.sheriffState.sheriffSeat).toBe(5);
      expect(afterTransfer1.sheriffState.pendingBadgeTransferFrom).toBeNull();
      expect(afterTransfer1.phase).toBe('day_announcement');
      expect(afterTransfer1.pendingShooters.map((p) => p.seatNumber)).toEqual([11]);

      // 依序消化 #2：11 號獵人開槍射殺剛剛接過警徽的 5 號新警長！
      useGameStore.getState().triggerShoot(11, 5);
      const afterShoot = useGameStore.getState();
      expect(afterShoot.seats.find((s) => s.seatNumber === 5)?.isAlive).toBe(false);
      expect(afterShoot.pendingShooters).toEqual([]);
      // 5 號是現任警長，再度觸發警徽移交，仍須留在白天等待 5 號移交／撕徽
      expect(afterShoot.sheriffState.pendingBadgeTransferFrom).toBe(5);
      expect(afterShoot.phase).toBe('day_announcement');
      expect(afterShoot.enterNightAfterPendingShooters).toBe(true);

      // 依序消化 #3：5 號移交警徽給 6 號平民 → 所有連鎖佇列完全消化，自動進入第 2 晚！
      useGameStore.getState().transferSheriffBadge(6);
      const afterFinal = useGameStore.getState();
      expect(afterFinal.sheriffState.sheriffSeat).toBe(6);
      expect(afterFinal.sheriffState.pendingBadgeTransferFrom).toBeNull();
      expect(afterFinal.pendingShooters).toEqual([]);
      expect(afterFinal.enterNightAfterPendingShooters).toBe(false);
      expect(afterFinal.phase).toBe('night');
      expect(afterFinal.round).toBe(2);
    });

    it('同一白天：夜死獵人已在開槍佇列中，白狼王再自爆帶走覺醒獵人＋另一狼人連爆，合併雙開槍佇列依序消化後入夜', () => {
      setupBoard('12p-wolf-king-guard-white-wolf-king', WWK_ROLES, { enableSheriff: false });
      // 首夜狼刀 11 號獵人
      useGameStore.getState().updateNightDraft({ wolfTarget: 11 });
      useGameStore.getState().finishNight();
      expect(useGameStore.getState().pendingShooters.map((p) => p.seatNumber)).toEqual([11]);

      // 模擬場上 9 號為覺醒獵人（被白狼王自爆帶走仍可連鎖開槍）
      useGameStore.setState((s) => ({
        seats: s.seats.map((seat) =>
          seat.seatNumber === 9 ? { ...seat, roleId: 'awakened_hunter' } : seat,
        ),
      }));

      // 11 號尚未開槍前，1 號白狼王先自爆帶走 9 號覺醒獵人！
      const wwkRes = useGameStore.getState().whiteWolfKingExplode(1, 9);
      expect(wwkRes.allowed).toBe(true);
      const afterWwk = useGameStore.getState();
      // 關鍵斷言：佇列必須同時保留 11 號並追加 9 號，絕不可互相覆蓋！
      expect(afterWwk.pendingShooters.map((p) => p.seatNumber)).toEqual([11, 9]);
      expect(afterWwk.enterNightAfterPendingShooters).toBe(true);
      expect(afterWwk.phase).toBe('day_announcement');

      // 接著 2 號狼人再自爆一次
      const boom2 = useGameStore.getState().selfExplode(2);
      expect(boom2.allowed).toBe(true);
      expect(useGameStore.getState().pendingShooters.map((p) => p.seatNumber)).toEqual([11, 9]);
      expect(useGameStore.getState().phase).toBe('day_announcement');

      // 先消化 11 號開槍帶走 5 號 → 剩 9 號未開槍，仍停留在白天
      useGameStore.getState().triggerShoot(11, 5);
      expect(useGameStore.getState().pendingShooters.map((p) => p.seatNumber)).toEqual([9]);
      expect(useGameStore.getState().phase).toBe('day_announcement');

      // 再消化 9 號選擇壓槍不開 → 佇列清空，自動順利進入第 2 晚！
      useGameStore.getState().skipShoot(9);
      expect(useGameStore.getState().pendingShooters).toEqual([]);
      expect(useGameStore.getState().enterNightAfterPendingShooters).toBe(false);
      expect(useGameStore.getState().phase).toBe('night');
      expect(useGameStore.getState().round).toBe(2);
    });
  });

  // =========================================================================
  // 3. 跨夜延遲狀態遇「提前出局／陣營轉化」防呆測試
  // =========================================================================
  describe('3. 跨夜延遲狀態遇「提前出局／陣營轉化」防呆測試', () => {
    function makeSeats(roleIds: string[]): PlayerSeat[] {
      return createInitialSeats(roleIds.length).map((s, idx) => ({
        ...s,
        roleId: roleIds[idx],
      }));
    }

    it('蒙面人／老流氓／白澤神職繼承人／白貓帶著延遲死亡標記卻在觸發前提前出局：清除殘留標記且後續結算不重複觸發死訊或報錯', () => {
      // 1) 蒙面人負傷延遲 + 老流氓毒傷延遲 + 白澤神職繼承人夜死延遲 + 白貓翻牌延遲
      let seats = makeSeats([
        'wolf',
        'wolf',
        'masked_villager',
        'old_rascal',
        'seer',
        'white_cat',
        'villager',
        'villager',
      ]);
      seats = seats.map((s) => {
        if (s.seatNumber === 3) {
          return {
            ...s,
            statuses: {
              ...s.statuses,
              maskedDelayedDeath: true,
              maskedDelayedDeathReason: 'wolf_kill',
            },
          };
        }
        if (s.seatNumber === 4) {
          return { ...s, statuses: { ...s.statuses, oldRascalDelayedDeath: true } };
        }
        if (s.seatNumber === 5) {
          return { ...s, statuses: { ...s.statuses, baiZeDelayedDeath: true } };
        }
        if (s.seatNumber === 6) {
          return { ...s, statuses: { ...s.statuses, whiteCatRevealed: true } };
        }
        return s;
      });

      // 提前白天放逐 3 號蒙面人、4 號老流氓、5 號白澤繼承人（白貓已翻牌免疫放逐，另測手動出局）
      const exile3 = resolveDayExile(
        seats,
        3,
        1,
        DEFAULT_RULE_OVERRIDES,
        createInitialMechWolfState(),
      );
      expect(exile3.seats[2].isAlive).toBe(false);
      expect(exile3.seats[2].deathReason).toBe('exiled');
      expect(exile3.seats[2].statuses.maskedDelayedDeath).toBe(false);

      const exile4 = resolveDayExile(
        exile3.seats,
        4,
        1,
        DEFAULT_RULE_OVERRIDES,
        createInitialMechWolfState(),
      );
      expect(exile4.seats[3].isAlive).toBe(false);
      expect(exile4.seats[3].deathReason).toBe('exiled');
      expect(exile4.seats[3].statuses.oldRascalDelayedDeath).toBe(false);

      const exile5 = resolveDayExile(
        exile4.seats,
        5,
        1,
        DEFAULT_RULE_OVERRIDES,
        createInitialMechWolfState(),
      );
      expect(exile5.seats[4].isAlive).toBe(false);
      expect(exile5.seats[4].deathReason).toBe('exiled');
      expect(exile5.seats[4].statuses.baiZeDelayedDeath).toBe(false);

      // 將白貓設為已手動出局（模擬其他管道提前出局）
      const seatsAllEarlyDead = exile5.seats.map((s) =>
        s.seatNumber === 6
          ? { ...s, isAlive: false, deathReason: 'manual_judge' as const, deathRound: 1 }
          : s,
      );

      // 驗證後續所有延遲死亡結算函式皆安全略過、不重複殺死、不覆寫死因、不拋錯
      const maskedRes = resolveMaskedVillagerDelayedDeath(
        seatsAllEarlyDead,
        3,
        2,
        DEFAULT_RULE_OVERRIDES,
        createInitialMechWolfState(),
      );
      expect(maskedRes.allowed).toBe(false);
      expect(maskedRes.eliminatedSeat).toBeNull();
      expect(maskedRes.seats[2].deathReason).toBe('exiled');

      const rascalRes = resolveOldRascalDelayedDeath(
        seatsAllEarlyDead,
        2,
        DEFAULT_RULE_OVERRIDES,
        createInitialMechWolfState(),
      );
      expect(rascalRes.eliminatedSeat).toBeNull();
      expect(rascalRes.seats[3].deathReason).toBe('exiled');

      const baiZeRes = resolveBaiZeDelayedDeath(
        seatsAllEarlyDead,
        2,
        DEFAULT_RULE_OVERRIDES,
        createInitialMechWolfState(),
      );
      expect(baiZeRes.eliminatedSeat).toBeNull();
      expect(baiZeRes.seats[4].deathReason).toBe('exiled');

      const whiteCatRes = resolveWhiteCatDelayedDeath(
        seatsAllEarlyDead,
        2,
        DEFAULT_RULE_OVERRIDES,
        createInitialMechWolfState(),
      );
      expect(whiteCatRes.eliminatedSeat).toBeNull();
      expect(whiteCatRes.seats[5].deathReason).toBe('manual_judge');
    });

    it('血月使徒／盜寶蒙面狼放逐免死後在隔夜前提前出局，隔夜結算自動清除殘留旗標且絕不重複觸發死訊', () => {
      // 情境 A：血月使徒放逐免死設了 bloodMoonExileSurvived + bloodMoonPendingExileDeathNextNight，但於當日被提前出局
      const bmSeats = makeSeats([
        'blood_moon_apostle',
        'villager',
        'villager',
        'seer',
        'witch',
        'hunter',
      ]).map((s) =>
        s.seatNumber === 1
          ? {
              ...s,
              isAlive: false,
              deathReason: 'knight_duel' as const,
              deathRound: 1,
              statuses: { ...s.statuses, bloodMoonExileSurvived: true },
            }
          : s,
      );
      const bmCombat = {
        ...createInitialCombatState(),
        bloodMoonPendingExileDeathNextNight: true,
      };
      const bmNight = resolveNight({
        seats: bmSeats,
        round: 2,
        draft: createEmptyNightDraft(2),
        ruleOverrides: DEFAULT_RULE_OVERRIDES,
        witchAntidoteUsed: false,
        witchPoisonUsed: false,
        lastGuardedSeat: null,
        mechWolfState: createInitialMechWolfState(),
        pendingSelfExplodeSeat: null,
        combatState: bmCombat,
      });
      // 不得再次出現在 deaths，且殘留旗標必須清零
      expect(bmNight.deaths.some((d) => d.seat === 1)).toBe(false);
      expect(bmNight.seats[0].deathReason).toBe('knight_duel');
      expect(bmNight.seats[0].statuses.bloodMoonExileSurvived).toBe(false);
      expect(bmNight.combatState.bloodMoonPendingExileDeathNextNight).toBe(false);

      // 情境 B：盜寶蒙面狼放逐免死後提前出局，隔夜不重複觸發死訊且清除 pendingExileDeathNextNight
      const tmSeats = makeSeats([
        'treasure_master',
        'villager',
        'villager',
        'seer',
        'witch',
        'hunter',
      ]).map((s) =>
        s.seatNumber === 1
          ? {
              ...s,
              isAlive: false,
              deathReason: 'hunter_shoot' as const,
              deathRound: 1,
              statuses: { ...s.statuses, treasureMasterMaskedExileSurvived: true },
            }
          : s,
      );
      const tmState = {
        ...createInitialTreasureMasterState(),
        affiliation: 'wolf' as const,
        hasJoinedWolfTeam: true,
        pendingExileDeathNextNight: true,
      };
      const tmNight = resolveNight({
        seats: tmSeats,
        round: 2,
        draft: createEmptyNightDraft(2),
        ruleOverrides: DEFAULT_RULE_OVERRIDES,
        witchAntidoteUsed: false,
        witchPoisonUsed: false,
        lastGuardedSeat: null,
        mechWolfState: createInitialMechWolfState(),
        pendingSelfExplodeSeat: null,
        treasureMasterState: tmState,
      });
      expect(tmNight.deaths.some((d) => d.seat === 1)).toBe(false);
      expect(tmNight.seats[0].deathReason).toBe('hunter_shoot');
      expect(tmNight.seats[0].statuses.treasureMasterMaskedExileSurvived).toBe(false);
      expect(tmNight.treasureMasterState.pendingExileDeathNextNight).toBe(false);
    });

    it('邪惡商人贈毒的持毒者於白天提前放逐出局：隔夜不應讓已出局者投毒，並自動清空持毒者狀態', () => {
      const seats = makeSeats([
        'evil_merchant',
        'wolf',
        'villager',
        'villager',
        'seer',
        'witch',
      ]).map((s) =>
        s.seatNumber === 2
          ? { ...s, isAlive: false, deathReason: 'exiled' as const, deathRound: 1 }
          : s,
      );
      const tpState = {
        ...createInitialThirdPartySpecialState(),
        evilMerchantPoisonHolderSeat: 2, // 2 號持毒者已在白天被放逐
      };

      const night = resolveNight({
        seats,
        round: 2,
        draft: { ...createEmptyNightDraft(2), evilMerchantPoisonActionTarget: 5 },
        ruleOverrides: DEFAULT_RULE_OVERRIDES,
        witchAntidoteUsed: false,
        witchPoisonUsed: false,
        lastGuardedSeat: null,
        mechWolfState: createInitialMechWolfState(),
        pendingSelfExplodeSeat: null,
        thirdPartySpecialState: tpState,
      });

      // 5 號預言家不可被已出局的 2 號毒死，且持毒者欄位被清空
      expect(night.seats[4].isAlive).toBe(true);
      expect(night.deaths.some((d) => d.reason === 'evil_merchant_poison')).toBe(false);
      expect(night.thirdPartySpecialState.evilMerchantPoisonHolderSeat).toBeNull();
    });

    it('陣營轉化（覺醒石像鬼轉化／種狼感染）遇延遲狀態防呆：已轉狼的老流氓／白貓／蒙面人／白澤繼承人／鏽劍騎士不再享有好人延遲保護或反殺隊友', () => {
      // 1) 老流氓、白貓、蒙面人已被覺醒石像鬼轉化為狼人 → 夜間吃女巫毒藥／狼刀直接出局，不進入延遲死亡
      const convertedSeats = makeSeats([
        'wolf',
        'awakened_gargoyle',
        'old_rascal',
        'white_cat',
        'masked_villager',
        'witch',
        'seer',
        'villager',
      ]).map((s) =>
        [3, 4, 5].includes(s.seatNumber)
          ? { ...s, statuses: { ...s.statuses, convertedByAwakenedGargoyle: true } }
          : s,
      );

      // 毒死被轉化的老流氓（3 號）+ 狼刀被轉化的蒙面人（5 號）
      const n1 = resolveNight({
        seats: convertedSeats,
        round: 2,
        draft: { ...createEmptyNightDraft(2), wolfTarget: 5, witchPoisonTarget: 3 },
        ruleOverrides: DEFAULT_RULE_OVERRIDES,
        witchAntidoteUsed: false,
        witchPoisonUsed: false,
        lastGuardedSeat: null,
        mechWolfState: createInitialMechWolfState(),
        pendingSelfExplodeSeat: null,
        conversionState: {
          ...createInitialConversionState(),
          awakenedGargoyleConvertedSeats: [3, 4, 5],
        },
      });
      expect(n1.seats[2].isAlive).toBe(false);
      expect(n1.seats[2].statuses.oldRascalDelayedDeath).toBeFalsy();
      expect(n1.seats[4].isAlive).toBe(false);
      expect(n1.seats[4].statuses.maskedDelayedDeath).toBeFalsy();
      expect(n1.maskedDelayedSeats).toEqual([]);

      // 狼刀被轉化的白貓（4 號）→ 不翻牌免死、直接出局
      const n2 = resolveNight({
        seats: n1.seats,
        round: 3,
        draft: { ...createEmptyNightDraft(3), wolfTarget: 4 },
        ruleOverrides: DEFAULT_RULE_OVERRIDES,
        witchAntidoteUsed: false,
        witchPoisonUsed: true,
        lastGuardedSeat: null,
        mechWolfState: createInitialMechWolfState(),
        pendingSelfExplodeSeat: null,
      });
      expect(n2.seats[3].isAlive).toBe(false);
      expect(n2.whiteCatRevealedSeats).toEqual([]);

      // 2) 白澤神職繼承人已被種狼感染轉化為狼人 → 夜死不再觸發白澤好人神職延遲死亡
      const baiZeSeats = makeSeats([
        'seed_wolf',
        'wolf',
        'seer',
        'witch',
        'bai_ze',
        'villager',
      ]).map((s) =>
        s.seatNumber === 3
          ? { ...s, statuses: { ...s.statuses, infectedBySeedWolf: true } }
          : s,
      );
      const baiZeNight = resolveNight({
        seats: baiZeSeats,
        round: 2,
        draft: { ...createEmptyNightDraft(2), wolfTarget: 3 },
        ruleOverrides: DEFAULT_RULE_OVERRIDES,
        witchAntidoteUsed: false,
        witchPoisonUsed: false,
        lastGuardedSeat: null,
        mechWolfState: createInitialMechWolfState(),
        pendingSelfExplodeSeat: null,
        thirdPartySpecialState: {
          ...createInitialThirdPartySpecialState(),
          baiZeHeirSeat: 3,
          baiZeHeirRoleType: 'god',
        },
      });
      expect(baiZeNight.seats[2].isAlive).toBe(false);
      expect(baiZeNight.seats[2].statuses.baiZeDelayedDeath).toBeFalsy();

      // 3) 鏽劍騎士先被種狼感染轉為狼人後再吃狼刀 → 不寫入 rustySwordKilledRound
      const rskInfectedSeats = makeSeats([
        'wolf',
        'rusty_sword_knight',
        'villager',
        'villager',
        'seer',
        'witch',
      ]).map((s) =>
        s.seatNumber === 2
          ? { ...s, statuses: { ...s.statuses, infectedBySeedWolf: true } }
          : s,
      );
      const rskInfectedN1 = resolveNight({
        seats: rskInfectedSeats,
        round: 2,
        draft: { ...createEmptyNightDraft(2), wolfTarget: 2 },
        ruleOverrides: DEFAULT_RULE_OVERRIDES,
        witchAntidoteUsed: false,
        witchPoisonUsed: false,
        lastGuardedSeat: null,
        mechWolfState: createInitialMechWolfState(),
        pendingSelfExplodeSeat: null,
      });
      expect(rskInfectedN1.combatState.rustySwordKilledRound).toBeNull();

      // 4) 正常鏽劍騎士首夜吃刀觸發跨夜延遲，隔天白天左側狼人已提前放逐（全場剩零活狼）→ N2 結算不報錯、不重複殺已死狼人
      const rskDeadAllWolvesDead = makeSeats([
        'wolf',
        'rusty_sword_knight',
        'villager',
        'villager',
        'seer',
        'witch',
      ]).map((s) => {
        if (s.seatNumber === 1) {
          return { ...s, isAlive: false, deathReason: 'exiled' as const, deathRound: 1 };
        }
        if (s.seatNumber === 2) {
          return { ...s, isAlive: false, deathReason: 'wolf_kill' as const, deathRound: 1 };
        }
        return s;
      });
      const rskN2 = resolveNight({
        seats: rskDeadAllWolvesDead,
        round: 2,
        draft: createEmptyNightDraft(2),
        ruleOverrides: DEFAULT_RULE_OVERRIDES,
        witchAntidoteUsed: false,
        witchPoisonUsed: false,
        lastGuardedSeat: null,
        mechWolfState: createInitialMechWolfState(),
        pendingSelfExplodeSeat: null,
        combatState: {
          ...createInitialCombatState(),
          rustySwordKilledRound: 1,
          rustySwordTriggered: false,
        },
      });
      expect(rskN2.combatState.rustySwordTriggered).toBe(true);
      expect(rskN2.deaths).toEqual([]);
      expect(rskN2.seats[0].deathReason).toBe('exiled');
    });
  });

  // =========================================================================
  // 4. Canvas 復盤圖片極端暱稱與長對局渲染測試
  // =========================================================================
  describe('4. Canvas 復盤圖片極端暱稱與長對局渲染測試', () => {
    /** 建立高擬真 Mock Canvas 2D Context，驗證每次繪圖座標、邊界與文字合法性 */
    function createAuditedCanvasMock() {
      const drawnTexts: Array<{ text: string; x: number; y: number }> = [];
      const drawnCoords: Array<{ x: number; y: number }> = [];
      const mockCtx = {
        font: '',
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        textAlign: 'left' as CanvasTextAlign,
        textBaseline: 'alphabetic' as CanvasTextBaseline,
        scale: vi.fn(),
        beginPath: vi.fn(),
        closePath: vi.fn(),
        fill: vi.fn(),
        stroke: vi.fn(),
        moveTo: vi.fn((x: number, y: number) => {
          drawnCoords.push({ x, y });
        }),
        lineTo: vi.fn((x: number, y: number) => {
          drawnCoords.push({ x, y });
        }),
        arcTo: vi.fn((x1: number, y1: number, x2: number, y2: number) => {
          drawnCoords.push({ x: x1, y: y1 }, { x: x2, y: y2 });
        }),
        fillRect: vi.fn((x: number, y: number, w: number, h: number) => {
          drawnCoords.push({ x, y }, { x: x + w, y: y + h });
        }),
        measureText: vi.fn((text: string) => {
          // 依 grapheme 數量估算寬度（寬字元與 Emoji 估 12px，ASCII 估 7px）
          let width = 0;
          for (const g of splitGraphemes(text)) {
            width += g.charCodeAt(0) > 127 ? 12 : 7;
          }
          return { width } as TextMetrics;
        }),
        fillText: vi.fn((text: string, x: number, y: number) => {
          drawnTexts.push({ text, x, y });
          drawnCoords.push({ x, y });
        }),
      } as unknown as CanvasRenderingContext2D;

      const mockCanvas = {
        width: 0,
        height: 0,
        style: { width: '', height: '' },
        getContext: vi.fn(() => mockCtx),
        toDataURL: vi.fn(() => 'data:image/png;base64,MOCK'),
        toBlob: vi.fn((cb: (b: Blob | null) => void) => cb(new Blob(['PNG'], { type: 'image/png' }))),
      } as unknown as HTMLCanvasElement;

      return { mockCanvas, mockCtx, drawnTexts, drawnCoords };
    }

    it('fitTextEllipsis 與 wrapTextLines 面對超長 Emoji／ZWJ 序列與極窄寬度絕不切爛成孤立代理字元或產生空行', () => {
      const { mockCtx } = createAuditedCanvasMock();
      const extremeEmojiNick =
        '🐺🔥👑👨‍👩‍👧‍👦🏳️‍🌈超無敵宇宙終極爆長狼人殺高配玩家暱稱ABCDEFG1234567890⚔️💀🎯';

      for (const maxW of [5, 12, 24, 48, 72, 120]) {
        const fitted = fitTextEllipsis(mockCtx, extremeEmojiNick, maxW);
        expect(hasLoneSurrogate(fitted), `maxW=${maxW} 不可含孤立代理字元: ${fitted}`).toBe(false);
        expect(fitted.length).toBeGreaterThan(0);

        const wrapped = wrapTextLines(mockCtx, extremeEmojiNick, maxW, 2);
        expect(wrapped.length).toBeGreaterThanOrEqual(1);
        expect(wrapped.length).toBeLessThanOrEqual(2);
        for (const line of wrapped) {
          expect(line.length).toBeGreaterThan(0);
          expect(hasLoneSurrogate(line), `wrap maxW=${maxW} 不可含孤立代理字元`).toBe(false);
        }
      }

      // 空字串安全防呆
      expect(fitTextEllipsis(mockCtx, '', 50)).toBe('');
      expect(wrapTextLines(mockCtx, '', 50, 2)).toEqual(['']);
    });

    it('超長暱稱＋Emoji＋打滿 8 回合複雜戰報：buildGameSummaryMatrix 與 renderGameSummaryCanvas 渲染零例外、無越界、無孤立代理字元且符合 iOS Canvas 安全上限', () => {
      const extremeNicknames = [
        '🐺🔥狼王本王超無敵宇宙無敵長暱稱測試ABCDEFGHIJKLMNOPQRSTUVWXYZ',
        '👨‍👩‍👧‍👦🏳️‍🌈家庭彩虹組合Emoji測試🚀✨💎',
        '🔮預言家查殺必中絕不退水神算子大師兄二師兄三師兄',
        '🧪毒藥解藥全都要的超級女巫女王陛下👑👑👑',
        '🏹獵人開槍絕不手軟砰砰砰💥💥💥💥💥💥',
        '🛡️守衛連守神操作天花板選手_VeryLongEnglishHandle_2026',
        '', // 空暱稱邊界
        '   ', // 純空白暱稱邊界
        '🤡白痴翻牌不死之身哈哈哈😂😂😂🤣😂🤣',
        '⚔️騎士決鬥一劍封喉無雙戰神',
        '🎭魔術師換位大師乾坤大挪移🌟',
        '👑極限八回合大戰存活到最後的平民老實人🎖️🏆🥇',
      ];

      const roleIds = [
        'white_wolf_king',
        'wolf',
        'wolf',
        'wolf',
        'seer',
        'witch',
        'hunter',
        'guard',
        'idiot',
        'knight',
        'magician',
        'villager',
      ];

      const seats: PlayerSeat[] = roleIds.map((roleId, idx) => ({
        seatNumber: idx + 1,
        nickname: extremeNicknames[idx],
        roleId,
        isAlive: idx >= 8,
        deathRound: idx < 8 ? (idx % 8) + 1 : undefined,
        deathReason: idx < 8 ? 'wolf_kill' : undefined,
        statuses: {
          ...(idx === 8 ? { idiotRevealed: true } : {}),
          ...(idx === 11 ? { baiZeDualFaction: true } : {}),
        },
      }));

      // 建構警長競選（使用首日全員存活名單進行上警、退水、平票 PK 與當選）
      const day1AliveSeats = seats.map((s) => ({ ...s, isAlive: true }));
      let sheriff = startSheriffElection(day1AliveSeats, [1, 5, 6, 12]);
      sheriff = withdrawSheriffCandidate(sheriff, 6);
      const sR1 = resolveSheriffVoteRound(sheriff, day1AliveSeats, {
        2: 1,
        3: 1,
        7: 5,
        8: 5,
        9: null,
        10: null,
        11: null,
      });
      const sR2 = resolveSheriffVoteRound(sR1.sheriffState, day1AliveSeats, {
        2: 1,
        3: 5,
        6: 5,
        7: 5,
        8: 5,
        9: 1,
      });
      expect(sR2.outcome).toBe('elected');

      // 建構打滿 8 回合的夜間歷史與白天歷史（涵蓋多輪放逐投票、平票 PK、自爆、騎士決鬥、連環開槍）
      const nightHistory: NightHistoryEntry[] = [];
      const dayHistory: DayHistoryEntry[] = [];

      for (let round = 1; round <= 8; round += 1) {
        const draft = createEmptyNightDraft(round);
        draft.guardTarget = ((round + 3) % 12) + 1;
        draft.wolfTarget = round % 2 === 0 ? null : ((round + 4) % 12) + 1;
        draft.seerCheckTarget = (round % 4) + 1;
        draft.magicianSwapPair = [1, 12];
        if (round === 1) draft.witchUseAntidote = true;
        if (round === 4) draft.witchPoisonTarget = 2;

        nightHistory.push({
          round,
          draft,
          deaths:
            round === 1
              ? []
              : round === 4
                ? [
                    { seat: 2, reason: 'witch_poison' },
                    { seat: 7, reason: 'wolf_kill' },
                  ]
                : [{ seat: ((round + 4) % 12) + 1, reason: 'wolf_kill' }],
          seerResult: { targetSeat: (round % 4) + 1, faction: 'wolf' },
        });

        const aliveSubset = seats.map((s) => ({ ...s, isAlive: s.seatNumber >= round }));
        const voteTally = tallyExileVotes({
          seats: aliveSubset,
          votes: {
            12: ((round + 1) % 12) + 1,
            11: ((round + 1) % 12) + 1,
            10: null,
          },
          roundIndex: 1,
        });

        dayHistory.push({
          round,
          events: [
            `第 ${round} 天複雜事件 🐺🔥`,
            round === 3 ? '1 號白狼王自爆帶 7 號獵人，7 號開槍帶 3 號' : `第 ${round} 天放逐投票`,
          ],
          structuredEvents:
            round === 3
              ? [
                  {
                    type: 'white_wolf_king_explode',
                    summary: '1 號（白狼王）自爆帶走 7 號',
                    actorSeat: 1,
                    targetSeat: 7,
                    eliminatedSeats: [1, 7],
                  },
                  {
                    type: 'hunter_shoot',
                    summary: '7 號（獵人）開槍帶走 3 號',
                    actorSeat: 7,
                    targetSeat: 3,
                    eliminatedSeats: [3],
                    outcomeTag: 'shoot_kill',
                  },
                  {
                    type: 'knight_duel',
                    summary: '10 號騎士決鬥 4 號成功',
                    actorSeat: 10,
                    targetSeat: 4,
                    eliminatedSeats: [4],
                  },
                ]
              : [
                  {
                    type: 'exile_pk',
                    summary: `第 ${round} 天平票 PK`,
                    voteRecord: { ...voteTally.record, roundIndex: 1 },
                  },
                  {
                    type: 'exile_vote',
                    summary: `第 ${round} 天放逐投票`,
                    targetSeat: ((round + 1) % 12) + 1,
                    voteRecord: { ...voteTally.record, roundIndex: 2 },
                  },
                  {
                    type: 'exile_result',
                    summary: `第 ${round} 天放逐結果`,
                    targetSeat: ((round + 1) % 12) + 1,
                    eliminatedSeats: [((round + 1) % 12) + 1],
                    outcomeTag: 'exile',
                  },
                ],
        });
      }

      const board = getBoardById('12p-wolf-king-guard-white-wolf-king');
      const matrix = buildGameSummaryMatrix(
        {
          round: 8,
          seats,
          winner: 'good',
          sheriffState: sR2.sheriffState,
          ruleOverrides: { ...DEFAULT_RULE_OVERRIDES, enableSheriff: true },
          nightHistory,
          dayHistory,
        },
        board,
        new Date(2026, 11, 4, 21, 30),
      );

      // 1) 驗證 buildGameSummaryMatrix 結構與維度完全正確
      expect(matrix.players).toHaveLength(12);
      expect(matrix.nightMatrix.rounds).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
      expect(matrix.daySummaryColumns).toHaveLength(8);
      for (const row of matrix.dayVoteRows) {
        expect(row.cells).toHaveLength(12);
      }
      for (const nRow of matrix.nightMatrix.rows) {
        expect(nRow.cells).toHaveLength(8);
      }
      expect(matrix.players[6].nickname).toBe('-');
      expect(matrix.players[7].nickname).toBe('-');

      // 2) 注入 Mock document 呼叫 renderGameSummaryCanvas 驗證實際繪製全過程
      const { mockCanvas, drawnTexts, drawnCoords } = createAuditedCanvasMock();
      const originalDocument = globalThis.document;
      Object.defineProperty(globalThis, 'document', {
        value: {
          createElement: vi.fn((tag: string) => {
            if (tag === 'canvas') return mockCanvas;
            throw new Error(`未預期元素: ${tag}`);
          }),
        },
        configurable: true,
        writable: true,
      });

      try {
        const rendered = renderGameSummaryCanvas(matrix);
        expect(rendered).toBe(mockCanvas);

        // 驗證物理像素尺寸符合 iOS Safari 安全上限
        expect(rendered.width).toBeGreaterThan(0);
        expect(rendered.height).toBeGreaterThan(0);
        expect(rendered.width).toBeLessThanOrEqual(4096);
        expect(rendered.height).toBeLessThanOrEqual(4096);
        expect(rendered.width * rendered.height).toBeLessThanOrEqual(16_000_000);

        const logicalW = Number.parseFloat(rendered.style.width);
        const logicalH = Number.parseFloat(rendered.style.height);
        expect(Number.isFinite(logicalW) && logicalW > 0).toBe(true);
        expect(Number.isFinite(logicalH) && logicalH > 0).toBe(true);

        // 驗證所有繪製座標皆為有限數值且未超出畫布邏輯邊界
        expect(drawnCoords.length).toBeGreaterThan(100);
        for (const pt of drawnCoords) {
          expect(Number.isFinite(pt.x)).toBe(true);
          expect(Number.isFinite(pt.y)).toBe(true);
          expect(pt.x).toBeGreaterThanOrEqual(0);
          expect(pt.y).toBeGreaterThanOrEqual(0);
          expect(pt.x).toBeLessThanOrEqual(logicalW + 0.5);
          expect(pt.y).toBeLessThanOrEqual(logicalH + 0.5);
        }

        // 驗證所有繪製文字皆絕不含孤立 UTF-16 代理字元（Emoji 零切爛）
        expect(drawnTexts.length).toBeGreaterThan(80);
        for (const item of drawnTexts) {
          expect(
            hasLoneSurrogate(item.text),
            `繪製文字含孤立代理字元: ${item.text}`,
          ).toBe(false);
        }
      } finally {
        if (originalDocument === undefined) {
          delete (globalThis as Record<string, unknown>).document;
        } else {
          Object.defineProperty(globalThis, 'document', {
            value: originalDocument,
            configurable: true,
            writable: true,
          });
        }
      }
    });
  });
});
