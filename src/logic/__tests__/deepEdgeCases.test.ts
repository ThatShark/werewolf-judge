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

import { ALL_BOARDS, getBoardById } from '../../data/boards';
import { useGameStore } from '../../store/gameStore';
import {
  buildGameSummaryMatrix,
  canAwakenedGargoyleConvert,
  canAwakenedIdiotShield,
  canAwakenedWolfBeautyCharm,
  canMechWolfLearn,
  canMechWolfUseLearnedSkill,
  canWitchUseAntidote,
  canWitchUsePoison,
  createEmptyNightDraft,
  createInitialCombatState,
  createInitialMechWolfState,
  createInitialPumpkinGhostState,
  createInitialSeats,
  dealBoardRolesWithBottomCards,
  evaluateBearRoar,
  evaluateNightStepLockState,
  findAliveNeighbors,
  findNearestAliveWolfInDirection,
  generateSpeakingOrder,
  getBoardCompositionForPlayerCount,
  getFoxCheckResult,
  getNightSteps,
  isAdjacentToSeat,
  isAdjacentToWolf,
  isSheriffElectionActive,
  resolveKnightDuel,
  resolveNight,
  resolveWhiteWolfKingExplode,
  validateRoleAssignment,
} from '../index';
import type { BoardDefinition, NightStepScript, PlayerSeat } from '../types';

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function makeSeats(roles: string[]): PlayerSeat[] {
  return roles.map((roleId, idx) => ({
    seatNumber: idx + 1,
    nickname: '',
    roleId,
    isAlive: true,
    statuses: {},
  }));
}

function setupBoardWithRoles(
  boardId: string,
  roles: string[],
  options?: {
    dealMode?: 'physical_deal' | 'online_deal';
    enableSheriff?: boolean;
    badgeSwallowRule?: 'single_explode' | 'double_explode';
    witchSelfSave?: 'first_night_only' | 'never' | 'always';
  },
) {
  const store = useGameStore.getState();
  store.selectBoard(boardId);
  if (roles.length !== useGameStore.getState().seats.length) {
    useGameStore.getState().setBoardPlayerCount(roles.length);
  }
  if (options?.dealMode) {
    useGameStore.getState().updateHostMode({ dealMode: options.dealMode });
  }
  useGameStore.getState().updateRuleOverrides({
    ...(options?.enableSheriff !== undefined ? { enableSheriff: options.enableSheriff } : {}),
    ...(options?.badgeSwallowRule ? { badgeSwallowRule: options.badgeSwallowRule } : {}),
    ...(options?.witchSelfSave ? { witchSelfSave: options.witchSelfSave } : {}),
  });
  roles.forEach((roleId, idx) => {
    useGameStore.getState().assignRole(idx + 1, roleId);
  });
  const res = useGameStore.getState().startGame();
  expect(res.ok, `板子 ${boardId} 開局失敗: ${res.errors.join('; ')}`).toBe(true);
}

function advanceToActionType(actionType: string): number {
  const state = useGameStore.getState();
  const board = getBoardById(state.selectedBoardId);
  expect(board).toBeDefined();
  const steps = getNightSteps(
    board!,
    state.round,
    state.hostMode.dealMode,
    state.seats.length,
    state.hostMode.judgeMode,
  );
  const targetIdx = steps.findIndex((s) => s.actionType === actionType);
  expect(targetIdx, `第 ${state.round} 晚找不到步驟 ${actionType}`).toBeGreaterThanOrEqual(0);
  while (useGameStore.getState().currentStepIndex < targetIdx) {
    useGameStore.getState().nextNightStep();
  }
  return targetIdx;
}

function backtrackToActionType(actionType: string): number {
  const state = useGameStore.getState();
  const board = getBoardById(state.selectedBoardId);
  expect(board).toBeDefined();
  const steps = getNightSteps(
    board!,
    state.round,
    state.hostMode.dealMode,
    state.seats.length,
    state.hostMode.judgeMode,
  );
  const targetIdx = steps.findIndex((s) => s.actionType === actionType);
  expect(targetIdx, `第 ${state.round} 晚找不到步驟 ${actionType}`).toBeGreaterThanOrEqual(0);
  while (useGameStore.getState().currentStepIndex > targetIdx) {
    useGameStore.getState().prevNightStep();
  }
  return targetIdx;
}

function countCompositionTotal(comp: BoardDefinition['composition']): number {
  return [
    ...comp.wolf,
    ...comp.good,
    ...(comp.thirdParty ?? []),
  ].reduce((sum, slot) => sum + slot.count, 0);
}

function makeDummyStep(
  actionType: NightStepScript['actionType'],
  actorRoleIds: string[],
): NightStepScript {
  return {
    stepId: actionType,
    actorLabel: actionType,
    actorRoleIds,
    actionType,
    openPrompt: '',
    actionPrompt: '',
    closePrompt: '',
  };
}

describe('深水區邏輯邊界專屬測試套件（Deep Edge Cases）', () => {
  beforeEach(() => {
    localStorage.clear();
    useGameStore.getState().dissolveRoom();
  });

  // =========================================================================
  // 1. 多組人數與奇數人數板子配置稽核
  // =========================================================================
  describe('1. 多組人數與奇數人數板子配置稽核', () => {
    it('ALL_BOARDS 所有支援多人數切換板子：每個 presetPlayerCounts 的各陣營加總嚴格等於該人數且可正常發牌開局', () => {
      const multiCountBoards = ALL_BOARDS.filter(
        (b) =>
          (b.presetPlayerCounts && b.presetPlayerCounts.length > 0) ||
          Boolean(b.presetCompositions) ||
          Boolean(b.playerCountRange),
      );
      expect(multiCountBoards.length).toBeGreaterThanOrEqual(2);

      const testedCounts = new Set<number>();

      for (const board of multiCountBoards) {
        const selectableCounts =
          board.presetPlayerCounts && board.presetPlayerCounts.length > 0
            ? board.presetPlayerCounts
            : board.presetCompositions
              ? Object.keys(board.presetCompositions).map(Number)
              : [board.playerCount];

        for (const count of selectableCounts) {
          testedCounts.add(count);
          const comp = getBoardCompositionForPlayerCount(board, count);
          const total = countCompositionTotal(comp);

          expect(
            total,
            `多人數板子 ${board.id}（${board.name}）在 ${count} 人配置時，各陣營角色加總為 ${total}，不等於 ${count}`,
          ).toBe(count);

          // 驗證發牌與角色合法性檢核皆通過
          const initialSeats = createInitialSeats(count);
          const dealt = dealBoardRolesWithBottomCards(board, initialSeats, createSeededRng(count * 97));
          expect(dealt.seats).toHaveLength(count);
          expect(dealt.seats.every((s) => Boolean(s.roleId))).toBe(true);
          const validation = validateRoleAssignment(board, dealt.seats);
          expect(
            validation.valid,
            `多人數板子 ${board.id}（${count} 人）驗證失敗：${validation.errors.join('; ')}`,
          ).toBe(true);

          // 透過 Store 切換人數並確認座位數與夜序皆無報錯
          useGameStore.getState().dissolveRoom();
          useGameStore.getState().selectBoard(board.id);
          useGameStore.getState().setBoardPlayerCount(count);
          expect(useGameStore.getState().seats).toHaveLength(count);
          const n1Steps = getNightSteps(board, 1, 'online_deal', count, 'physical_judge');
          expect(n1Steps.length).toBeGreaterThan(0);
        }
      }

      // 確認 11、13、15、16 人皆被涵蓋驗證
      for (const requiredCount of [6, 10, 11, 12, 13, 14, 15, 16]) {
        expect(testedCounts.has(requiredCount), `應涵蓋 ${requiredCount} 人配置稽核`).toBe(true);
      }
    });

    it('ALL_BOARDS 所有奇數人數板子（7 人、9 人）：各陣營角色加總 === 該人數且可正常發牌開局', () => {
      const oddBoards = ALL_BOARDS.filter((b) => b.playerCount % 2 === 1);
      expect(oddBoards.length).toBeGreaterThanOrEqual(7);

      const oddCountsSeen = new Set<number>();
      for (const board of oddBoards) {
        oddCountsSeen.add(board.playerCount);
        const comp = getBoardCompositionForPlayerCount(board, board.playerCount);
        const total = countCompositionTotal(comp);

        if (board.isFlexibleComposition) {
          expect(
            total,
            `奇數彈性板 ${board.id} 角色池總數不得小於 ${board.playerCount}`,
          ).toBeGreaterThanOrEqual(board.playerCount);
        } else {
          expect(
            total,
            `奇數人數板 ${board.id}（${board.name}）角色總和 (${total}) !== ${board.playerCount}`,
          ).toBe(board.playerCount);
        }

        const dealt = dealBoardRolesWithBottomCards(
          board,
          createInitialSeats(board.playerCount),
          createSeededRng(board.playerCount * 131),
        );
        expect(dealt.seats).toHaveLength(board.playerCount);
        const validation = validateRoleAssignment(board, dealt.seats);
        expect(
          validation.valid,
          `奇數人數板 ${board.id} 驗證失敗：${validation.errors.join('; ')}`,
        ).toBe(true);
      }

      expect(oddCountsSeen.has(7)).toBe(true);
      expect(oddCountsSeen.has(9)).toBe(true);
    });

    it('環狀左右相鄰計算（7 / 9 / 11 / 13 / 15 / 16 人）：1 號與最後一號 N 號相鄰且跨越死者無越界錯誤', () => {
      const targetSizes = [7, 9, 11, 13, 15, 16];

      for (const n of targetSizes) {
        // 安排 1 號為熊、2 號為平民、中間為平民、N-1 號為狐狸、N 號為狼人
        const roles = Array.from({ length: n }, (_, idx) => {
          const seatNum = idx + 1;
          if (seatNum === 1) return 'bear';
          if (seatNum === n - 1) return 'fox';
          if (seatNum === n) return 'wolf';
          return 'villager';
        });
        const seats = makeSeats(roles);

        // 1. findAliveNeighbors：1 號左右鄰為 N 號與 2 號；N 號左右鄰為 N-1 號與 1 號
        const n1 = findAliveNeighbors(seats, 1);
        expect(n1.leftNeighbor?.seatNumber, `${n}人局 1 號左鄰應為 ${n} 號`).toBe(n);
        expect(n1.rightNeighbor?.seatNumber, `${n}人局 1 號右鄰應為 2 號`).toBe(2);

        const nLast = findAliveNeighbors(seats, n);
        expect(nLast.leftNeighbor?.seatNumber, `${n}人局 ${n} 號左鄰應為 ${n - 1} 號`).toBe(n - 1);
        expect(nLast.rightNeighbor?.seatNumber, `${n}人局 ${n} 號右鄰應為 1 號`).toBe(1);

        // 2. isAdjacentToSeat / isAdjacentToWolf：1 號與 N 號互相相鄰
        expect(isAdjacentToSeat(seats, 1, n)).toBe(true);
        expect(isAdjacentToSeat(seats, n, 1)).toBe(true);
        expect(isAdjacentToWolf(seats, 1)).toBe(true);

        // 3. 熊咆哮（1 號熊與 N 號狼相鄰 → 必咆哮）
        const bearRes = evaluateBearRoar(seats, createInitialMechWolfState());
        expect(bearRes?.roared).toBe(true);
        expect(bearRes?.leftNeighborSeat).toBe(2);
        expect(bearRes?.rightNeighborSeat).toBe(n);

        // 4. 狐狸查驗 1 號（視窗為 N、1、2 → 含 N 號狼人，必為有狼）
        const foxCheck1 = getFoxCheckResult(seats, 1, false);
        expect(foxCheck1?.hasWolf).toBe(true);
        expect(foxCheck1?.checkedSeats.sort((a, b) => a - b)).toEqual([1, 2, n]);

        // 5. 覺醒獵人／鏽劍騎士環狀方向尋狼：從 1 號往左（遞減）必立刻找到 N 號狼
        const nearestLeft = findNearestAliveWolfInDirection(seats, 1, 'left');
        expect(nearestLeft?.seatNumber).toBe(n);
        // 從 N-1 號往右（遞增）必找到 N 號狼
        const nearestRight = findNearestAliveWolfInDirection(seats, n - 1, 'right');
        expect(nearestRight?.seatNumber).toBe(n);

        // 6. 發言順序環狀跨界：從 N 號順時針死左 → 首位必為 1 號；從 1 號逆時針死右 → 首位必為 N 號
        const deadLeftOrder = generateSpeakingOrder(seats, {
          mode: 'dead_left',
          referenceDeadSeat: n,
        });
        expect(deadLeftOrder.queue[0]).toBe(1);
        expect(deadLeftOrder.queue).toHaveLength(n - 1);

        const deadRightOrder = generateSpeakingOrder(seats, {
          mode: 'dead_right',
          referenceDeadSeat: 1,
        });
        expect(deadRightOrder.queue[0]).toBe(n);
        expect(deadRightOrder.queue).toHaveLength(n - 1);

        // 7. 跨越死人環狀接鄰：當 N 號與 2 號都出局時，1 號應正確跳過死者接上 N-1 號與 3 號
        const seatsWithDead = seats.map((s) =>
          s.seatNumber === n || s.seatNumber === 2 ? { ...s, isAlive: false } : s,
        );
        const skippedNeighbors = findAliveNeighbors(seatsWithDead, 1);
        expect(skippedNeighbors.leftNeighbor?.seatNumber).toBe(n - 1);
        expect(skippedNeighbors.rightNeighbor?.seatNumber).toBe(3);
        const bearAfterWolfDead = evaluateBearRoar(seatsWithDead, createInitialMechWolfState());
        expect(bearAfterWolfDead?.roared).toBe(false);
        expect(bearAfterWolfDead?.leftNeighborSeat).toBe(3);
        expect(bearAfterWolfDead?.rightNeighborSeat).toBe(n - 1);
      }
    });
  });

  // =========================================================================
  // 2. 單局限定一次技能的跨回合防重複鎖定測試（推進至第 4～6 晚）
  // =========================================================================
  describe('2. 單局限定一次技能的跨回合防重複鎖定測試', () => {
    it('女巫解藥／毒藥（6 晚長局）：點選後回退／取消不誤耗次數，實際使用後跨第 3～6 晚徹底鎖死', () => {
      setupBoardWithRoles(
        '12p-classic',
        [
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
        ],
        { enableSheriff: false },
      );

      // N1：狼刀 5 號，女巫先「點選解藥」再改點毒藥，隨後按 ← 回退上一步取消，不應消耗任何藥水
      advanceToActionType('wolf_kill');
      useGameStore.getState().updateNightDraft({ wolfTarget: 5 });
      advanceToActionType('witch_action');
      useGameStore.getState().updateNightDraft({ witchUseAntidote: true, witchPoisonTarget: null });
      useGameStore.getState().updateNightDraft({ witchUseAntidote: false, witchPoisonTarget: 1 });
      advanceToActionType('seer_check');
      // 悔棋退回女巫步驟 → 草稿徹底歸零且未消耗次數
      backtrackToActionType('witch_action');
      expect(useGameStore.getState().currentNightDraft.witchUseAntidote).toBe(false);
      expect(useGameStore.getState().currentNightDraft.witchPoisonTarget).toBeNull();
      // 女巫空過結算 N1（5 號死亡）
      useGameStore.getState().finishNight();
      expect(useGameStore.getState().witchAntidoteUsed).toBe(false);
      expect(useGameStore.getState().witchPoisonUsed).toBe(false);
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 5)?.isAlive).toBe(false);

      // Day 1 平安日 → N2
      useGameStore.getState().proceedToDaySpeaking();
      useGameStore.getState().proceedToDayVote();
      useGameStore.getState().advanceToNextNight();
      expect(useGameStore.getState().round).toBe(2);

      // N2：狼刀 6 號，女巫正式使用解藥救 6 號
      useGameStore.getState().updateNightDraft({ wolfTarget: 6, witchUseAntidote: true });
      useGameStore.getState().finishNight();
      expect(useGameStore.getState().witchAntidoteUsed).toBe(true);
      expect(useGameStore.getState().witchPoisonUsed).toBe(false);
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 6)?.isAlive).toBe(true);

      // Day 2 平安日 → N3
      useGameStore.getState().proceedToDaySpeaking();
      useGameStore.getState().proceedToDayVote();
      useGameStore.getState().advanceToNextNight();
      expect(useGameStore.getState().round).toBe(3);

      // N3：驗證解藥已被鎖定（不可再次使用），但毒藥僅點選後取消不誤消耗
      const n3State = useGameStore.getState();
      expect(
        canWitchUseAntidote(n3State.seats, 3, 6, n3State.witchAntidoteUsed, n3State.ruleOverrides)
          .allowed,
      ).toBe(false);
      advanceToActionType('wolf_kill');
      useGameStore.getState().updateNightDraft({ wolfTarget: 6 });
      advanceToActionType('witch_action');
      useGameStore.getState().updateNightDraft({ witchPoisonTarget: 2 });
      // 點選取消（改為 null）
      useGameStore.getState().updateNightDraft({ witchPoisonTarget: null });
      useGameStore.getState().finishNight();
      expect(useGameStore.getState().witchPoisonUsed).toBe(false);
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 2)?.isAlive).toBe(true);

      // Day 3 平安日 → N4
      useGameStore.getState().proceedToDaySpeaking();
      useGameStore.getState().proceedToDayVote();
      useGameStore.getState().advanceToNextNight();
      expect(useGameStore.getState().round).toBe(4);

      // N4：狼空刀，女巫正式下毒 1 號狼人
      useGameStore.getState().updateNightDraft({ wolfTarget: null, witchPoisonTarget: 1 });
      useGameStore.getState().finishNight();
      expect(useGameStore.getState().witchAntidoteUsed).toBe(true);
      expect(useGameStore.getState().witchPoisonUsed).toBe(true);
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 1)?.isAlive).toBe(false);

      // 推進至第 5 晚與第 6 晚：雙藥皆耗盡，步驟鎖死且任何嘗試再次用藥皆被阻擋
      for (const targetRound of [5, 6]) {
        useGameStore.getState().proceedToDaySpeaking();
        useGameStore.getState().proceedToDayVote();
        useGameStore.getState().advanceToNextNight();
        const st = useGameStore.getState();
        expect(st.round).toBe(targetRound);

        expect(
          canWitchUseAntidote(st.seats, targetRound, 7, st.witchAntidoteUsed, st.ruleOverrides)
            .allowed,
        ).toBe(false);
        expect(canWitchUsePoison(st.seats, false, 2, st.witchPoisonUsed).allowed).toBe(false);

        const lock = evaluateNightStepLockState({
          step: makeDummyStep('witch_action', ['witch']),
          round: targetRound,
          seats: st.seats,
          draft: createEmptyNightDraft(targetRound),
          isClaimStage: false,
          witchAntidoteUsed: st.witchAntidoteUsed,
          witchPoisonUsed: st.witchPoisonUsed,
          foxLostAbility: false,
          pumpkinGhostState: createInitialPumpkinGhostState(),
          combatState: createInitialCombatState(),
        });
        expect(lock.locked).toBe(true);

        // 即使強制呼叫 resolveNight 嘗試再用解藥或毒藥也必須拋錯攔截
        expect(() =>
          resolveNight({
            seats: st.seats,
            round: targetRound,
            draft: { ...createEmptyNightDraft(targetRound), wolfTarget: 7, witchUseAntidote: true },
            ruleOverrides: st.ruleOverrides,
            witchAntidoteUsed: st.witchAntidoteUsed,
            witchPoisonUsed: st.witchPoisonUsed,
            lastGuardedSeat: null,
            mechWolfState: st.mechWolfState,
            pendingSelfExplodeSeat: null,
          }),
        ).toThrow();

        expect(() =>
          resolveNight({
            seats: st.seats,
            round: targetRound,
            draft: { ...createEmptyNightDraft(targetRound), wolfTarget: null, witchPoisonTarget: 2 },
            ruleOverrides: st.ruleOverrides,
            witchAntidoteUsed: st.witchAntidoteUsed,
            witchPoisonUsed: st.witchPoisonUsed,
            lastGuardedSeat: null,
            mechWolfState: st.mechWolfState,
            pendingSelfExplodeSeat: null,
          }),
        ).toThrow();

        // 空刀平安過夜推進至下一晚
        useGameStore.getState().finishNight();
      }
    });

    it('騎士決鬥與白狼王自爆：撤銷不誤消耗次數，實際使用後跨至第 4～5 天絕不可重複觸發', () => {
      // 1) 騎士決鬥（12p-wolf-beauty 含騎士）
      setupBoardWithRoles(
        '12p-wolf-beauty',
        [
          'wolf',
          'wolf',
          'wolf',
          'wolf_beauty',
          'villager',
          'villager',
          'villager',
          'villager',
          'seer',
          'witch',
          'hunter',
          'knight',
        ],
        { enableSheriff: false },
      );

      useGameStore.getState().finishNight();
      useGameStore.getState().proceedToDaySpeaking();

      // 先模擬誤點騎士決鬥並立刻撤銷（undoLastDayAction）→ knightDuelUsed 應回復 false
      const firstTry = useGameStore.getState().knightDuel(12, 1);
      expect(firstTry.allowed).toBe(true);
      expect(useGameStore.getState().knightDuelUsed).toBe(true);
      expect(useGameStore.getState().undoLastDayAction()).toBe(true);
      expect(useGameStore.getState().knightDuelUsed).toBe(false);
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 1)?.isAlive).toBe(true);

      // 正式發動騎士決鬥撞死 1 號狼人 → 直接入第 2 晚
      const confirmedDuel = useGameStore.getState().knightDuel(12, 1);
      expect(confirmedDuel.allowed).toBe(true);
      expect(useGameStore.getState().knightDuelUsed).toBe(true);
      expect(useGameStore.getState().phase).toBe('night');
      expect(useGameStore.getState().round).toBe(2);

      // 推進至第 2、3、4、5 天，反覆嘗試再次發動騎士決鬥皆須被拒絕
      for (const expectedDay of [2, 3, 4, 5]) {
        useGameStore.getState().finishNight();
        expect(useGameStore.getState().round).toBe(expectedDay);
        useGameStore.getState().proceedToDaySpeaking();

        const retry = useGameStore.getState().knightDuel(12, 2);
        expect(retry.allowed).toBe(false);
        expect(useGameStore.getState().seats.find((s) => s.seatNumber === 2)?.isAlive).toBe(true);

        const pureRetry = resolveKnightDuel(
          useGameStore.getState().seats,
          12,
          2,
          useGameStore.getState().knightDuelUsed,
          expectedDay,
          useGameStore.getState().ruleOverrides,
          useGameStore.getState().mechWolfState,
        );
        expect(pureRetry.allowed).toBe(false);

        useGameStore.getState().proceedToDayVote();
        useGameStore.getState().advanceToNextNight();
      }

      // 2) 白狼王自爆（12p-wolf-king-guard-white-wolf-king）
      useGameStore.getState().dissolveRoom();
      setupBoardWithRoles(
        '12p-wolf-king-guard-white-wolf-king',
        [
          'wolf',
          'wolf',
          'wolf',
          'white_wolf_king',
          'villager',
          'villager',
          'villager',
          'villager',
          'seer',
          'witch',
          'hunter',
          'guard',
        ],
        { enableSheriff: false },
      );
      useGameStore.getState().finishNight();
      useGameStore.getState().proceedToDaySpeaking();

      // 先誤觸白狼王自爆並撤銷 → 白狼王與目標恢復存活、未誤消耗
      const wwkTry = useGameStore.getState().whiteWolfKingExplode(4, 9);
      expect(wwkTry.allowed).toBe(true);
      expect(useGameStore.getState().undoLastDayAction()).toBe(true);
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 4)?.isAlive).toBe(true);
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 9)?.isAlive).toBe(true);

      // 正式白狼王自爆帶走 9 號預言家 → 直接入第 2 晚
      const wwkConfirm = useGameStore.getState().whiteWolfKingExplode(4, 9);
      expect(wwkConfirm.allowed).toBe(true);
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 4)?.isAlive).toBe(false);
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 9)?.isAlive).toBe(false);
      expect(useGameStore.getState().phase).toBe('night');

      // 推進至第 2～5 天，白狼王絕不可再次自爆或帶人
      for (const expectedDay of [2, 3, 4, 5]) {
        useGameStore.getState().finishNight();
        expect(useGameStore.getState().round).toBe(expectedDay);
        useGameStore.getState().proceedToDaySpeaking();

        const retryWwk = useGameStore.getState().whiteWolfKingExplode(4, 10);
        expect(retryWwk.allowed).toBe(false);
        expect(useGameStore.getState().seats.find((s) => s.seatNumber === 10)?.isAlive).toBe(true);

        const pureWwk = resolveWhiteWolfKingExplode(
          useGameStore.getState().seats,
          4,
          10,
          expectedDay,
          useGameStore.getState().ruleOverrides,
          useGameStore.getState().mechWolfState,
        );
        expect(pureWwk.allowed).toBe(false);

        useGameStore.getState().proceedToDayVote();
        useGameStore.getState().advanceToNextNight();
      }
    });

    it('機械狼首夜學習與學得的一次性毒藥：點選退回不誤消耗，跨第 2～6 晚不可重學或重複下毒', () => {
      setupBoardWithRoles(
        '10p-mech-wolf-psychic',
        [
          'wolf',
          'wolf',
          'mech_wolf',
          'villager',
          'villager',
          'villager',
          'villager',
          'psychic',
          'witch',
          'guard',
        ],
        { enableSheriff: false },
      );

      // N1：先點選學習 8 號（通靈師），按 ← 退回改學 9 號（女巫）
      advanceToActionType('mech_wolf_learn');
      useGameStore.getState().updateNightDraft({ mechWolfLearnTarget: 8 });
      useGameStore.getState().nextNightStep();
      backtrackToActionType('mech_wolf_learn');
      expect(useGameStore.getState().currentNightDraft.mechWolfLearnTarget).toBeNull();

      useGameStore.getState().updateNightDraft({ mechWolfLearnTarget: 9 });
      useGameStore.getState().finishNight();
      expect(useGameStore.getState().mechWolfState.learnedFromSeat).toBe(9);
      expect(useGameStore.getState().mechWolfState.learnedRoleId).toBe('witch');
      expect(useGameStore.getState().mechWolfState.usedLearnedOneShotSkill).toBe(false);

      // Day 1 平安日 → N2
      useGameStore.getState().proceedToDaySpeaking();
      useGameStore.getState().proceedToDayVote();
      useGameStore.getState().advanceToNextNight();
      expect(useGameStore.getState().round).toBe(2);

      // N2：機械狼（末步）點選毒殺 4 號後按 ← 回退上一步取消 → 不誤消耗一次毒藥
      advanceToActionType('mech_wolf_night_action');
      useGameStore.getState().updateNightDraft({ mechWolfSkillTarget: 4 });
      useGameStore.getState().prevNightStep();
      expect(useGameStore.getState().currentNightDraft.mechWolfSkillTarget).toBeNull();
      // 同時塞入非法 mechWolfLearnTarget（N2 不可重學），結算後 learnedFromSeat 仍維持 9 號
      useGameStore.getState().updateNightDraft({ mechWolfLearnTarget: 10 });
      useGameStore.getState().finishNight();
      expect(useGameStore.getState().mechWolfState.learnedFromSeat).toBe(9);
      expect(useGameStore.getState().mechWolfState.learnedRoleId).toBe('witch');
      expect(useGameStore.getState().mechWolfState.usedLearnedOneShotSkill).toBe(false);
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 4)?.isAlive).toBe(true);

      // Day 2 平安日 → N3：正式使用機械狼毒藥毒死 4 號
      useGameStore.getState().proceedToDaySpeaking();
      useGameStore.getState().proceedToDayVote();
      useGameStore.getState().advanceToNextNight();
      expect(useGameStore.getState().round).toBe(3);

      useGameStore.getState().updateNightDraft({ mechWolfSkillTarget: 4 });
      useGameStore.getState().finishNight();
      expect(useGameStore.getState().mechWolfState.usedLearnedOneShotSkill).toBe(true);
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 4)?.isAlive).toBe(false);

      // 推進至 N4、N5、N6：機械狼不可重學，亦不可再次發動一次毒藥（含步驟鎖定檢查）
      for (const targetRound of [4, 5, 6]) {
        useGameStore.getState().proceedToDaySpeaking();
        useGameStore.getState().proceedToDayVote();
        useGameStore.getState().advanceToNextNight();
        const st = useGameStore.getState();
        expect(st.round).toBe(targetRound);

        expect(canMechWolfLearn(st.seats, 10, st.ruleOverrides, targetRound).allowed).toBe(false);
        expect(
          canMechWolfUseLearnedSkill(st.mechWolfState, st.seats, 5, targetRound).allowed,
        ).toBe(false);

        const learnLock = evaluateNightStepLockState({
          step: makeDummyStep('mech_wolf_learn', ['mech_wolf']),
          round: targetRound,
          seats: st.seats,
          draft: createEmptyNightDraft(targetRound),
          isClaimStage: false,
          witchAntidoteUsed: false,
          witchPoisonUsed: false,
          foxLostAbility: false,
          pumpkinGhostState: createInitialPumpkinGhostState(),
          combatState: createInitialCombatState(),
          mechWolfState: st.mechWolfState,
        });
        expect(learnLock.locked).toBe(true);

        const skillLock = evaluateNightStepLockState({
          step: makeDummyStep('mech_wolf_night_action', ['mech_wolf']),
          round: targetRound,
          seats: st.seats,
          draft: createEmptyNightDraft(targetRound),
          isClaimStage: false,
          witchAntidoteUsed: false,
          witchPoisonUsed: false,
          foxLostAbility: false,
          pumpkinGhostState: createInitialPumpkinGhostState(),
          combatState: createInitialCombatState(),
          mechWolfState: st.mechWolfState,
        });
        expect(skillLock.locked).toBe(true);

        expect(() =>
          resolveNight({
            seats: st.seats,
            round: targetRound,
            draft: { ...createEmptyNightDraft(targetRound), mechWolfSkillTarget: 5 },
            ruleOverrides: st.ruleOverrides,
            witchAntidoteUsed: st.witchAntidoteUsed,
            witchPoisonUsed: st.witchPoisonUsed,
            lastGuardedSeat: st.lastGuardedSeat,
            mechWolfState: st.mechWolfState,
            pendingSelfExplodeSeat: null,
          }),
        ).toThrow();

        useGameStore.getState().finishNight();
      }
    });

    it('覺醒角色一次性技能與變身（覺醒孤獨少女、覺醒石像鬼、覺醒狼美人替死、覺醒白痴）：已觸發後跨第 4～5 晚徹底鎖定', () => {
      // A) 覺醒孤獨少女：首夜點選回退改選 → 榜樣被放逐變狼 → N2～N5 無法再改榜樣或二次變身
      setupBoardWithRoles(
        '10p-awakened-lonely-girl',
        [
          'wolf',
          'wolf',
          'wolf',
          'villager',
          'villager',
          'villager',
          'seer',
          'witch',
          'dream_catcher',
          'awakened_lonely_girl',
        ],
        { enableSheriff: false },
      );

      advanceToActionType('awakened_lonely_girl_choose');
      useGameStore.getState().updateNightDraft({ awakenedLonelyGirlIdolTarget: 5 });
      useGameStore.getState().nextNightStep();
      backtrackToActionType('awakened_lonely_girl_choose');
      expect(useGameStore.getState().currentNightDraft.awakenedLonelyGirlIdolTarget).toBeNull();
      // 改選 4 號為榜樣
      useGameStore.getState().updateNightDraft({ awakenedLonelyGirlIdolTarget: 4 });
      useGameStore.getState().finishNight();
      expect(useGameStore.getState().conversionState?.awakenedLonelyGirlIdolSeat).toBe(4);
      expect(useGameStore.getState().conversionState?.awakenedLonelyGirlStatus).toBe('good');

      // Day 1 放逐 4 號 → 覺醒孤獨少女變身為狼（status === 'wolf'）
      useGameStore.getState().proceedToDaySpeaking();
      useGameStore.getState().proceedToDayVote();
      useGameStore.getState().exilePlayer(4);
      expect(useGameStore.getState().conversionState?.awakenedLonelyGirlStatus).toBe('wolf');

      // 推進至 N2～N5：即使草稿試圖改寫 idolTarget 也不會改變已變身狀態，且步驟鎖定
      for (const targetRound of [2, 3, 4, 5]) {
        useGameStore.getState().advanceToNextNight();
        const st = useGameStore.getState();
        expect(st.round).toBe(targetRound);
        const lock = evaluateNightStepLockState({
          step: makeDummyStep('awakened_lonely_girl_choose', ['awakened_lonely_girl']),
          round: targetRound,
          seats: st.seats,
          draft: createEmptyNightDraft(targetRound),
          isClaimStage: false,
          witchAntidoteUsed: false,
          witchPoisonUsed: false,
          foxLostAbility: false,
          pumpkinGhostState: createInitialPumpkinGhostState(),
          combatState: createInitialCombatState(),
          conversionState: st.conversionState,
        });
        expect(lock.locked).toBe(true);

        useGameStore.getState().updateNightDraft({ awakenedLonelyGirlIdolTarget: 6 });
        useGameStore.getState().finishNight();
        expect(useGameStore.getState().conversionState?.awakenedLonelyGirlIdolSeat).toBe(4);
        expect(useGameStore.getState().conversionState?.awakenedLonelyGirlStatus).toBe('wolf');
        useGameStore.getState().proceedToDaySpeaking();
        useGameStore.getState().proceedToDayVote();
      }

      // B) 覺醒狼美人替死（10p-board-zm108y）：首次白天被放逐由魅惑者替死後，N2～N5 無法再魅惑且二次被放逐直接死亡
      useGameStore.getState().dissolveRoom();
      setupBoardWithRoles(
        '10p-board-zm108y',
        [
          'wolf',
          'wolf',
          'awakened_wolf_beauty',
          'villager',
          'villager',
          'villager',
          'seer',
          'witch',
          'awakened_hunter',
          'guard',
        ],
        { enableSheriff: false },
      );

      // N1：3 號覺醒狼美人魅惑 4 號平民
      useGameStore.getState().updateNightDraft({ awakenedWolfBeautyCharmTarget: 4 });
      useGameStore.getState().finishNight();
      expect(useGameStore.getState().combatState?.awakenedWolfBeautyActiveCharmSeat).toBe(4);
      expect(useGameStore.getState().combatState?.awakenedWolfBeautySubstituteUsed).toBe(false);

      // Day 1 放逐 3 號覺醒狼美人 → 4 號替死出局，3 號存活且替死技能耗盡
      useGameStore.getState().proceedToDaySpeaking();
      useGameStore.getState().proceedToDayVote();
      useGameStore.getState().exilePlayer(3);
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 3)?.isAlive).toBe(true);
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 4)?.isAlive).toBe(false);
      expect(useGameStore.getState().combatState?.awakenedWolfBeautySubstituteUsed).toBe(true);

      // 推進 N2～N4：覺醒狼美人已無法再魅惑，步驟亦鎖定
      for (const targetRound of [2, 3, 4]) {
        useGameStore.getState().advanceToNextNight();
        const st = useGameStore.getState();
        expect(
          canAwakenedWolfBeautyCharm(st.seats, st.combatState!, 5, targetRound).allowed,
        ).toBe(false);
        const lock = evaluateNightStepLockState({
          step: makeDummyStep('awakened_wolf_beauty_charm', ['awakened_wolf_beauty']),
          round: targetRound,
          seats: st.seats,
          draft: createEmptyNightDraft(targetRound),
          isClaimStage: false,
          witchAntidoteUsed: false,
          witchPoisonUsed: false,
          foxLostAbility: false,
          pumpkinGhostState: createInitialPumpkinGhostState(),
          combatState: st.combatState!,
        });
        expect(lock.locked).toBe(true);
        useGameStore.getState().finishNight();
        useGameStore.getState().proceedToDaySpeaking();
        useGameStore.getState().proceedToDayVote();
      }
      // Day 4 再次放逐 3 號覺醒狼美人 → 直接出局（絕不可二次替死）
      useGameStore.getState().exilePlayer(3);
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 3)?.isAlive).toBe(false);

      // C) 覺醒石像鬼（N2+ 鎖定不可再轉化）＆ 覺醒白痴（秘密之身失效後 N2+ 鎖定不可再守護）
      const gargoyleSeats = makeSeats([
        'wolf',
        'villager',
        'awakened_gargoyle',
        'villager',
        'seer',
        'witch',
      ]);
      expect(canAwakenedGargoyleConvert(gargoyleSeats, 2, 2).allowed).toBe(false);
      expect(canAwakenedGargoyleConvert(gargoyleSeats, 2, 4).allowed).toBe(false);
      expect(
        evaluateNightStepLockState({
          step: makeDummyStep('awakened_gargoyle_convert', ['awakened_gargoyle']),
          round: 4,
          seats: gargoyleSeats,
          draft: createEmptyNightDraft(4),
          isClaimStage: false,
          witchAntidoteUsed: false,
          witchPoisonUsed: false,
          foxLostAbility: false,
          pumpkinGhostState: createInitialPumpkinGhostState(),
          combatState: createInitialCombatState(),
        }).locked,
      ).toBe(true);

      const idiotSeats = makeSeats(['wolf', 'villager', 'awakened_idiot', 'seer', 'witch', 'guard']);
      const brokenCombat = { ...createInitialCombatState(), awakenedIdiotSecretActive: false };
      expect(canAwakenedIdiotShield(idiotSeats, brokenCombat, 4).allowed).toBe(false);
      expect(
        evaluateNightStepLockState({
          step: makeDummyStep('awakened_idiot_shield', ['awakened_idiot']),
          round: 4,
          seats: idiotSeats,
          draft: createEmptyNightDraft(4),
          isClaimStage: false,
          witchAntidoteUsed: false,
          witchPoisonUsed: false,
          foxLostAbility: false,
          pumpkinGhostState: createInitialPumpkinGhostState(),
          combatState: brokenCombat,
        }).locked,
      ).toBe(true);
    });
  });

  // =========================================================================
  // 3. 警長競選與放逐投票極端流局分支測試
  // =========================================================================
  describe('3. 警長競選與放逐投票極端流局分支測試', () => {
    const classic12Roles = [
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

    it('分支 A：0 人上警直接流局 → 正常進入死訊公告、釋放延遲死亡與開槍，絕不卡死', () => {
      setupBoardWithRoles('12p-classic', classic12Roles, { enableSheriff: true });

      // 首夜狼刀 11 號獵人
      useGameStore.getState().updateNightDraft({ wolfTarget: 11 });
      useGameStore.getState().finishNight();

      expect(useGameStore.getState().phase).toBe('day_announcement');
      expect(useGameStore.getState().dayStage).toBe('sheriff_election');
      expect(useGameStore.getState().pendingNightAnnouncement).not.toBeNull();

      // 0 人上警！
      useGameStore.getState().startSheriffElection([]);
      const afterZero = useGameStore.getState();
      expect(afterZero.sheriffState.status).toBe('no_sheriff');
      expect(afterZero.sheriffState.badgeStatus).toBe('none');
      expect(afterZero.sheriffState.sheriffSeat).toBeNull();
      expect(isSheriffElectionActive(afterZero.sheriffState)).toBe(false);

      // 推進至死訊公告：11 號獵人正式出局並觸發帶槍
      useGameStore.getState().proceedToDeathAnnouncement();
      const afterAnnounce = useGameStore.getState();
      expect(afterAnnounce.dayStage).toBe('death_announcement');
      expect(afterAnnounce.pendingNightAnnouncement).toBeNull();
      expect(afterAnnounce.seats.find((s) => s.seatNumber === 11)?.isAlive).toBe(false);
      expect(afterAnnounce.pendingShooters.map((p) => p.seatNumber)).toEqual([11]);

      // 壓槍後一路推進至發言 → 投票 → 第 2 晚（無警長，第 2 天直接進死訊）
      useGameStore.getState().skipShoot(11);
      useGameStore.getState().proceedToDaySpeaking();
      expect(useGameStore.getState().dayStage).toBe('speaking');
      useGameStore.getState().proceedToDayVote();
      expect(useGameStore.getState().phase).toBe('day_vote');
      useGameStore.getState().advanceToNextNight();
      expect(useGameStore.getState().phase).toBe('night');
      expect(useGameStore.getState().round).toBe(2);

      useGameStore.getState().finishNight();
      expect(useGameStore.getState().dayStage).toBe('death_announcement');
    });

    it('分支 B：雙爆吞警徽後，隔日（第 3 天起）不再進入警長競選且流程正常推進', () => {
      setupBoardWithRoles('12p-classic', classic12Roles, {
        enableSheriff: true,
        badgeSwallowRule: 'double_explode',
      });

      // N1 平安夜 → Day 1 警長競選
      useGameStore.getState().finishNight();
      expect(useGameStore.getState().dayStage).toBe('sheriff_election');
      useGameStore.getState().startSheriffElection([1, 2, 9, 10]);
      expect(useGameStore.getState().sheriffState.status).toBe('speaking');

      // 第一次自爆（1 號狼人）→ 延後至隔天續選，直接入第 2 晚
      const exp1 = useGameStore.getState().selfExplode(1);
      expect(exp1.allowed).toBe(true);
      expect(exp1.deferredBadge).toBe(true);
      expect(exp1.swallowedBadge).toBe(false);
      expect(useGameStore.getState().phase).toBe('night');
      expect(useGameStore.getState().round).toBe(2);
      expect(useGameStore.getState().sheriffState.status).toBe('deferred_after_first_explode');

      // N2 結算 → Day 2 銜接續選（直接進入 voting，候選人移除 1 號剩 [2, 9, 10]）
      useGameStore.getState().updateNightDraft({ wolfTarget: 5 });
      useGameStore.getState().finishNight();
      expect(useGameStore.getState().phase).toBe('day_announcement');
      expect(useGameStore.getState().dayStage).toBe('sheriff_election');
      expect(useGameStore.getState().sheriffState.status).toBe('voting');
      expect(useGameStore.getState().sheriffState.candidates).toEqual([2, 9, 10]);

      // 第二次自爆（2 號狼人）→ 正式吞警徽，直接入第 3 晚
      const exp2 = useGameStore.getState().selfExplode(2);
      expect(exp2.allowed).toBe(true);
      expect(exp2.swallowedBadge).toBe(true);
      expect(exp2.deferredBadge).toBe(false);
      expect(useGameStore.getState().phase).toBe('night');
      expect(useGameStore.getState().round).toBe(3);
      expect(useGameStore.getState().sheriffState.status).toBe('swallowed');
      expect(useGameStore.getState().sheriffState.badgeStatus).toBe('swallowed');

      // N3 結算 → Day 3 不再選警長，直接進入 death_announcement！
      useGameStore.getState().updateNightDraft({ wolfTarget: 6 });
      useGameStore.getState().finishNight();
      const day3 = useGameStore.getState();
      expect(day3.phase).toBe('day_announcement');
      expect(day3.dayStage).toBe('death_announcement');
      expect(day3.sheriffState.status).toBe('swallowed');
      expect(day3.sheriffState.badgeStatus).toBe('swallowed');
      expect(day3.seats.find((s) => s.seatNumber === 6)?.isAlive).toBe(false);

      // 確認 Day 3 可順利走完發言 → 投票 → 第 4 晚
      useGameStore.getState().proceedToDaySpeaking();
      useGameStore.getState().proceedToDayVote();
      useGameStore.getState().exilePlayer(3);
      useGameStore.getState().advanceToNextNight();
      expect(useGameStore.getState().round).toBe(4);
      expect(useGameStore.getState().phase).toBe('night');
    });

    it('分支 C：放逐投票平票 → PK → 再次平票（平安日直接入夜），絕不卡死在投票階段', () => {
      setupBoardWithRoles('12p-classic', classic12Roles, { enableSheriff: false });

      useGameStore.getState().finishNight();
      useGameStore.getState().proceedToDaySpeaking();
      useGameStore.getState().proceedToDayVote();
      expect(useGameStore.getState().phase).toBe('day_vote');

      // 首輪放逐平票：1 號（2 票）與 5 號（2 票）平票 → 進入 PK 發言
      const round1 = useGameStore.getState().submitExileVotes({
        2: 5,
        3: 5,
        6: 1,
        7: 1,
      });
      expect(round1.outcome).toBe('tie');
      expect(useGameStore.getState().exilePkStage).toBe('pk_speaking');
      expect(useGameStore.getState().exilePkCandidates.sort((a, b) => a - b)).toEqual([1, 5]);
      expect(useGameStore.getState().exileResolvedToday).toBeNull();

      // 推進至 PK 投票
      useGameStore.getState().advanceExilePkToVoting();
      expect(useGameStore.getState().exilePkStage).toBe('pk_voting');

      // PK 輪再次平票：1 號與 5 號各得 2 票 → 平安日無人出局
      const round2 = useGameStore.getState().submitExileVotes({
        2: 5,
        3: 5,
        6: 1,
        7: 1,
      });
      expect(round2.outcome).toBe('no_exile');
      const afterDoubleTie = useGameStore.getState();
      expect(afterDoubleTie.exilePkStage).toBe('none');
      expect(afterDoubleTie.exilePkCandidates).toEqual([]);
      expect(afterDoubleTie.exileResolvedToday?.outcome).toBe('no_exile');
      expect(afterDoubleTie.exileResolvedToday?.seat).toBeNull();
      expect(afterDoubleTie.seats.every((s) => s.isAlive)).toBe(true);

      // 平安日直接入夜 → 第 2 晚且所有投票殘留皆清空
      useGameStore.getState().advanceToNextNight();
      const night2 = useGameStore.getState();
      expect(night2.phase).toBe('night');
      expect(night2.round).toBe(2);
      expect(night2.exileResolvedToday).toBeNull();
      expect(night2.exilePkStage).toBe('none');
      expect(night2.exilePkCandidates).toEqual([]);
    });
  });

  // =========================================================================
  // 4. 複雜多事件對局的復盤矩陣（buildGameSummaryMatrix）完整性驗證
  // =========================================================================
  describe('4. 複雜多事件對局的復盤矩陣（buildGameSummaryMatrix）完整性驗證', () => {
    it('完整多日實戰模擬（夜死開槍 ＋ 警徽移交 ＋ 放逐殉情 ＋ 白天自爆）：每日 6 列完整收錄且零 undefined 字串', () => {
      const board = getBoardById('12p-wolf-beauty')!;
      setupBoardWithRoles(
        '12p-wolf-beauty',
        [
          'wolf',
          'wolf',
          'wolf',
          'wolf_beauty',
          'villager',
          'villager',
          'villager',
          'villager',
          'seer',
          'witch',
          'hunter',
          'knight',
        ],
        { enableSheriff: true },
      );

      // --- Day 1：夜死開槍 ＋ 警徽移交 ＋ 放逐殉情 ---
      // N1：狼刀 11 號獵人、4 號狼美人魅惑 6 號平民、9 號預言家驗 4 號（狼）
      useGameStore.getState().updateNightDraft({
        wolfTarget: 11,
        wolfBeautyCharmTarget: 6,
        seerCheckTarget: 4,
      });
      useGameStore.getState().finishNight();

      // Day 1 警長競選：11 號與 9 號上警，11 號當選警長
      useGameStore.getState().startSheriffElection([9, 11]);
      useGameStore.getState().advanceSheriffToVoting();
      const sheriffRes = useGameStore.getState().submitSheriffVotes({
        5: 11,
        6: 11,
        7: 11,
        8: 9,
      });
      expect(sheriffRes.outcome).toBe('elected');
      expect(useGameStore.getState().sheriffState.sheriffSeat).toBe(11);

      // 公布昨晚死訊：11 號獵人夜死 → 觸發「夜死開槍」帶走 1 號小狼 ＋ 「警徽移交」給 9 號預言家
      useGameStore.getState().proceedToDeathAnnouncement();
      expect(useGameStore.getState().pendingShooters.map((p) => p.seatNumber)).toEqual([11]);
      expect(useGameStore.getState().sheriffState.pendingBadgeTransferFrom).toBe(11);

      useGameStore.getState().triggerShoot(11, 1);
      useGameStore.getState().transferSheriffBadge(9);
      expect(useGameStore.getState().sheriffState.sheriffSeat).toBe(9);

      // Day 1 放逐投票：公投 4 號狼美人 → 觸發「放逐殉情」6 號平民跟隨出局
      useGameStore.getState().proceedToDaySpeaking();
      useGameStore.getState().proceedToDayVote();
      const d1Exile = useGameStore.getState().submitExileVotes({
        5: 4,
        6: 4,
        7: 4,
        8: 4,
        9: 4,
        2: 5,
        3: 5,
      });
      expect(d1Exile.outcome).toBe('exile');
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 4)?.isAlive).toBe(false);
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 6)?.isAlive).toBe(false);

      // --- Day 2：警長夜死移交警徽 ＋ 白天自爆 ---
      useGameStore.getState().advanceToNextNight();
      useGameStore.getState().updateNightDraft({
        wolfTarget: 9,
        seerCheckTarget: 2,
      });
      useGameStore.getState().finishNight();

      // Day 2 公布死訊：9 號警長夜死 → 移交警徽給 10 號女巫
      expect(useGameStore.getState().sheriffState.pendingBadgeTransferFrom).toBe(9);
      useGameStore.getState().transferSheriffBadge(10);
      expect(useGameStore.getState().sheriffState.sheriffSeat).toBe(10);

      // Day 2 白天發言階段：2 號小狼白天自爆 → 直接入第 3 晚
      useGameStore.getState().proceedToDaySpeaking();
      const d2Explode = useGameStore.getState().selfExplode(2);
      expect(d2Explode.allowed).toBe(true);
      expect(useGameStore.getState().round).toBe(3);

      // --- Day 3：狼刀 5 號、白天放逐最後一狼 3 號 → 好人獲勝 ---
      useGameStore.getState().updateNightDraft({ wolfTarget: 5 });
      useGameStore.getState().finishNight();
      useGameStore.getState().proceedToDaySpeaking();
      useGameStore.getState().proceedToDayVote();
      useGameStore.getState().exilePlayer(3);

      const finalState = useGameStore.getState();
      expect(finalState.phase).toBe('game_over');
      expect(finalState.winner).toBe('good');

      // 產出復盤矩陣並逐欄驗證每日 6 列完整性
      const matrix = buildGameSummaryMatrix(finalState, board, new Date(2026, 11, 4, 16, 0));

      // 全矩陣序列化不可出現 undefined / NaN 字串
      const serialized = JSON.stringify(matrix);
      expect(serialized).not.toContain('undefined');
      expect(serialized).not.toContain('NaN');

      expect(matrix.daySummaryColumns).toHaveLength(3);

      // Day 1 驗證：天亮死訊(11) / 夜死連鎖(11帶1、11交徽9) / 主動(X) / 放逐(4) / 放逐連鎖(6殉情) / 總覽(1、4、6、11)
      const col1 = matrix.daySummaryColumns[0];
      expect(col1.dawnDeathsText).toBe('11');
      expect(col1.nightChainSkillsText).toContain('11帶1');
      expect(col1.nightChainSkillsText).toContain('11交徽9');
      expect(col1.dayActiveSkillsText).toBe('X');
      expect(col1.exileText).toBe('4');
      expect(col1.exileChainSkillsText).toContain('6殉情');
      expect(col1.eliminatedText).toBe('1、4、6、11');

      // Day 2 驗證：天亮死訊(9) / 夜死連鎖(9交徽10) / 主動(2自爆) / 放逐(X) / 放逐連鎖(X) / 總覽(2、9)
      const col2 = matrix.daySummaryColumns[1];
      expect(col2.dawnDeathsText).toBe('9');
      expect(col2.nightChainSkillsText).toContain('9交徽10');
      expect(col2.dayActiveSkillsText).toContain('2自爆');
      expect(col2.exileText).toBe('X');
      expect(col2.exileChainSkillsText).toBe('X');
      expect(col2.eliminatedText).toBe('2、9');

      // Day 3 驗證：天亮死訊(5) / 放逐(3) / 總覽(3、5)
      const col3 = matrix.daySummaryColumns[2];
      expect(col3.dawnDeathsText).toBe('5');
      expect(col3.nightChainSkillsText).toBe('X');
      expect(col3.dayActiveSkillsText).toBe('X');
      expect(col3.exileText).toBe('3');
      expect(col3.exileChainSkillsText).toBe('X');
      expect(col3.eliminatedText).toBe('3、5');

      // 確認 6 列欄位全部為非空字串
      for (const col of matrix.daySummaryColumns) {
        for (const field of [
          col.dawnDeathsText,
          col.nightChainSkillsText,
          col.dayActiveSkillsText,
          col.exileText,
          col.exileChainSkillsText,
          col.eliminatedText,
        ]) {
          expect(typeof field).toBe('string');
          expect(field.trim().length).toBeGreaterThan(0);
          expect(field).not.toContain('undefined');
          expect(field).not.toContain('null');
        }
      }
    });

    it('邱比特情侶放逐殉情＋警長被放逐移交警徽：exileChainSkillsText 同時收錄殉情與交徽事件', () => {
      const board = getBoardById('12p-cupid')!;
      setupBoardWithRoles(
        '12p-cupid',
        [
          'wolf_king',
          'nightmare',
          'wolf_witch',
          'time_eclipse_consort',
          'seer',
          'witch',
          'hunter',
          'dream_catcher',
          'idiot',
          'crow',
          'cupid',
          'hybrid',
        ],
        { enableSheriff: true },
      );

      // N1：邱比特連 5 號預言家與 6 號女巫，混血兒選 5 號，狼空刀
      useGameStore.getState().updateNightDraft({
        hybridIdolTarget: 5,
        cupidLoversPair: [5, 6],
        dreamCatcherTarget: 7,
        wolfTarget: null,
      });
      useGameStore.getState().finishNight();

      // Day 1：5 號單人上警自動當選警長
      useGameStore.getState().startSheriffElection([5]);
      useGameStore.getState().proceedToDeathAnnouncement();
      useGameStore.getState().proceedToDaySpeaking();
      useGameStore.getState().proceedToDayVote();

      // Day 1 放逐 5 號警長 → 6 號情侶殉情，5 號移交警徽給 7 號獵人
      useGameStore.getState().exilePlayer(5);
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 5)?.isAlive).toBe(false);
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 6)?.isAlive).toBe(false);
      expect(useGameStore.getState().sheriffState.pendingBadgeTransferFrom).toBe(5);

      useGameStore.getState().transferSheriffBadge(7);

      const matrix = buildGameSummaryMatrix(useGameStore.getState(), board);
      const serialized = JSON.stringify(matrix);
      expect(serialized).not.toContain('undefined');
      expect(serialized).not.toContain('NaN');

      expect(matrix.daySummaryColumns).toHaveLength(1);
      const col1 = matrix.daySummaryColumns[0];
      expect(col1.dawnDeathsText).toBe('平安夜');
      expect(col1.exileText).toBe('5');
      expect(col1.exileChainSkillsText).toContain('5交徽7');
      expect(col1.exileChainSkillsText).toContain('6殉情');
      expect(col1.eliminatedText).toBe('5、6');
    });
  });
});
