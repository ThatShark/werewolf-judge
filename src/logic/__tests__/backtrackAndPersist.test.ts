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
import { getNightSteps } from '../index';
import { GAME_STORAGE_KEY, useGameStore } from '../../store/gameStore';

/** 依目前模式推進到指定 actionType 的步驟索引，確保涵蓋實體法官走圈插入步驟 */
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
  expect(targetIdx, `找不到步驟 ${actionType}`).toBeGreaterThanOrEqual(0);
  while (useGameStore.getState().currentStepIndex < targetIdx) {
    useGameStore.getState().nextNightStep();
  }
  return targetIdx;
}

/** 連續按 ← 回退到指定 actionType（或 stepId）步驟 */
function backtrackToStep(matcher: { actionType?: string; stepId?: string }): number {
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
  const targetIdx = steps.findIndex((s) =>
    matcher.stepId ? s.stepId === matcher.stepId : s.actionType === matcher.actionType,
  );
  expect(targetIdx).toBeGreaterThanOrEqual(0);
  while (useGameStore.getState().currentStepIndex > targetIdx) {
    useGameStore.getState().prevNightStep();
  }
  return targetIdx;
}

function setupBoardWithRoles(
  boardId: string,
  roles: string[],
  options?: { dealMode?: 'physical_deal' | 'online_deal'; enableSheriff?: boolean },
) {
  const store = useGameStore.getState();
  store.selectBoard(boardId);
  if (options?.dealMode) {
    useGameStore.getState().updateHostMode({ dealMode: options.dealMode });
  }
  if (options?.enableSheriff !== undefined) {
    useGameStore.getState().updateRuleOverrides({ enableSheriff: options.enableSheriff });
  }
  roles.forEach((roleId, idx) => {
    useGameStore.getState().assignRole(idx + 1, roleId);
  });
  const res = useGameStore.getState().startGame();
  expect(res.ok, `板子 ${boardId} 開局失敗: ${res.errors.join('; ')}`).toBe(true);
}

/** 模擬瀏覽器完整重整：抓出 localStorage 存檔 → 徹底重置記憶體狀態 → 寫回並 rehydrate */
async function simulatePageReload(): Promise<void> {
  const raw = localStorage.getItem(GAME_STORAGE_KEY);
  expect(raw, '重整前 localStorage 應有存檔').not.toBeNull();
  const savedPayload = raw!;

  // 清空記憶體中的 Zustand 狀態（模擬瀏覽器分頁關閉再開啟）
  useGameStore.getState().dissolveRoom();
  expect(useGameStore.getState().selectedBoardId).toBeNull();

  // 寫回先前存檔並執行 rehydrate
  localStorage.setItem(GAME_STORAGE_KEY, savedPayload);
  await useGameStore.persist.rehydrate();
}

describe('夜間悔棋回退（←）與重整還原（Persist Rehydrate）壓力測試', () => {
  beforeEach(() => {
    localStorage.clear();
    useGameStore.getState().dissolveRoom();
  });

  describe('1. 夜間中途按 ← 回退（prevNightStep）清除草稿與零幽靈效果驗證', () => {
    it('魔術師換位＋狼刀＋女巫用藥＋預言家：第 4 步連退回第 1 步改選，舊換位與女巫解藥/毒藥零殘留', () => {
      // 12p-wolf-king-magician N1:
      // 0: magician_swap -> 1: wolf_kill -> 2: witch_action -> 3: seer_check -> 4: hunter_gesture
      setupBoardWithRoles(
        '12p-wolf-king-magician',
        [
          'wolf',
          'wolf',
          'wolf',
          'wolf_king',
          'villager',
          'villager',
          'villager',
          'villager',
          'seer',
          'witch',
          'hunter',
          'magician',
        ],
        { enableSheriff: false },
      );

      // Step 0: 魔術師原選換 5 <-> 6
      useGameStore.getState().updateNightDraft({ magicianSwapPair: [5, 6] });
      useGameStore.getState().nextNightStep();

      // Step 1: 狼人原選刀 5（受換位影響實際落 6）
      useGameStore.getState().updateNightDraft({ wolfTarget: 5 });
      useGameStore.getState().nextNightStep();

      // Step 2: 女巫原選毒 7（同時模擬先誤點解藥或毒藥）
      useGameStore.getState().updateNightDraft({ witchUseAntidote: false, witchPoisonTarget: 7 });
      useGameStore.getState().nextNightStep();

      // Step 3: 預言家原選查驗 1 號
      expect(useGameStore.getState().currentStepIndex).toBe(3);
      useGameStore.getState().updateNightDraft({ seerCheckTarget: 1 });

      // 連續按 ← 從 Step 3 退回 Step 2 -> Step 1 -> Step 0
      useGameStore.getState().prevNightStep(); // 3 -> 2
      expect(useGameStore.getState().currentStepIndex).toBe(2);
      expect(useGameStore.getState().currentNightDraft.seerCheckTarget).toBeNull();
      expect(useGameStore.getState().currentNightDraft.witchPoisonTarget).toBeNull();
      expect(useGameStore.getState().currentNightDraft.witchUseAntidote).toBe(false);

      useGameStore.getState().prevNightStep(); // 2 -> 1
      expect(useGameStore.getState().currentStepIndex).toBe(1);
      expect(useGameStore.getState().currentNightDraft.wolfTarget).toBeNull();

      useGameStore.getState().prevNightStep(); // 1 -> 0
      expect(useGameStore.getState().currentStepIndex).toBe(0);
      expect(useGameStore.getState().currentNightDraft.magicianSwapPair).toEqual([null, null]);

      // 改選全新目標：魔術師換 7 <-> 8，狼人刀 7（換位落 8），女巫完全不用藥，預言家改驗 2
      useGameStore.getState().updateNightDraft({ magicianSwapPair: [7, 8] });
      useGameStore.getState().nextNightStep();
      useGameStore.getState().updateNightDraft({ wolfTarget: 7 });
      useGameStore.getState().nextNightStep();
      // 女巫空過不用藥
      useGameStore.getState().nextNightStep();
      useGameStore.getState().updateNightDraft({ seerCheckTarget: 2 });
      useGameStore.getState().nextNightStep();
      useGameStore.getState().finishNight();

      const after = useGameStore.getState();
      // 驗證天亮結算：只有 8 號（因 7<->8 換位）倒牌，原目標 5、6、7 皆存活、女巫兩藥皆未消耗
      expect(after.seats.find((s) => s.seatNumber === 8)?.isAlive).toBe(false);
      expect(after.seats.find((s) => s.seatNumber === 5)?.isAlive).toBe(true);
      expect(after.seats.find((s) => s.seatNumber === 6)?.isAlive).toBe(true);
      expect(after.seats.find((s) => s.seatNumber === 7)?.isAlive).toBe(true);
      expect(after.witchAntidoteUsed).toBe(false);
      expect(after.witchPoisonUsed).toBe(false);
      // 魔術師曾換位名單應只含 7、8，不含被悔棋撤銷的 5、6
      expect(
        [...(after.interferenceState?.magicianSwappedSeats ?? [])].sort((a, b) => a - b),
      ).toEqual([7, 8]);
      // 預言家查驗結果應為 2 號，而非被回退的 1 號
      expect(after.nightHistory[0]?.seerResult?.targetSeat).toBe(2);
    });

    it('守衛＋種狼感染／狼刀＋女巫解藥：從第 3 步退回第 1 步改為普通狼刀且女巫不救，無幽靈感染或奶穿', () => {
      // 12p-seed-wolf N1: 0: wolf_kill -> 1: witch_action -> 2: fox_check
      setupBoardWithRoles(
        '12p-seed-wolf',
        [
          'wolf',
          'wolf',
          'seed_wolf',
          'villager',
          'villager',
          'villager',
          'villager',
          'senior_villager',
          'bear',
          'witch',
          'fox',
          'rusty_sword_knight',
        ],
        { enableSheriff: false },
      );

      // Step 0: 種狼原選感染 5 號
      useGameStore.getState().updateNightDraft({ wolfTarget: null, seedWolfInfectTarget: 5 });

      // 實體法官在種狼與女巫之間會插入走圈步驟，推進到女巫並下毒 6 號
      advanceToActionType('witch_action');
      useGameStore.getState().updateNightDraft({ witchPoisonTarget: 6 });

      // 推進到狐狸並查驗 2 號
      advanceToActionType('fox_check');
      useGameStore.getState().updateNightDraft({ foxCheckTarget: 2 });

      // 連按 ← 退回女巫（應清空狐狸與女巫草稿）
      backtrackToStep({ actionType: 'witch_action' });
      expect(useGameStore.getState().currentNightDraft.foxCheckTarget).toBeNull();
      expect(useGameStore.getState().currentNightDraft.witchPoisonTarget).toBeNull();

      // 再跨過走圈步驟一路退回狼人（應清空種狼感染與狼刀草稿）
      backtrackToStep({ actionType: 'wolf_kill' });
      expect(useGameStore.getState().currentNightDraft.seedWolfInfectTarget).toBeNull();
      expect(useGameStore.getState().currentNightDraft.wolfTarget).toBeNull();

      // 改為普通狼刀 4 號、女巫不開藥、狐狸不查驗
      useGameStore.getState().updateNightDraft({ wolfTarget: 4 });
      useGameStore.getState().finishNight();

      const after = useGameStore.getState();
      expect(after.seats.find((s) => s.seatNumber === 4)?.isAlive).toBe(false);
      expect(after.seats.find((s) => s.seatNumber === 5)?.isAlive).toBe(true);
      expect(after.seats.find((s) => s.seatNumber === 6)?.isAlive).toBe(true);
      expect(after.seedWolfState?.infectUsed).toBe(false);
      expect(after.seedWolfState?.infectedSeat).toBeNull();
      expect(after.witchPoisonUsed).toBe(false);
    });

    it('覺醒石像鬼單／雙轉化回退：退回覺醒石像鬼 B 只清 B 保留 A，退回 A 才全清且無幽靈轉化', () => {
      // 10p-wind-espionage N1:
      // 0: dream_catcher_dream -> 1: wolf_kill -> 2: awakened_gargoyle_convert (A) -> 3: awakened_gargoyle_convert_2 (B) -> 4: witch_action
      // 安排 1 號覺醒石像鬼 A（鄰居 10、2）與 5 號覺醒石像鬼 B（鄰居 4、6）
      setupBoardWithRoles(
        '10p-wind-espionage',
        [
          'awakened_gargoyle',
          'seer',
          'psychic',
          'bear',
          'awakened_gargoyle',
          'witch',
          'hunter',
          'pufferfish',
          'dream_catcher',
          'white_cat',
        ],
        { enableSheriff: false },
      );

      // Step 0: 攝夢 3 號
      useGameStore.getState().updateNightDraft({ dreamCatcherTarget: 3 });
      useGameStore.getState().nextNightStep();
      // Step 1: 狼刀 8 號
      useGameStore.getState().updateNightDraft({ wolfTarget: 8 });
      useGameStore.getState().nextNightStep();
      // Step 2: 覺醒石像鬼 A (1 號) 轉化鄰居 2 號
      useGameStore.getState().updateNightDraft({
        awakenedGargoyleConvertTarget: 2,
        awakenedGargoyleConvertTargets: [2],
      });
      useGameStore.getState().nextNightStep();
      // Step 3: 覺醒石像鬼 B (5 號) 原選轉化鄰居 4 號
      useGameStore.getState().updateNightDraft({
        awakenedGargoyleConvertTarget: 4,
        awakenedGargoyleConvertTargets: [2, 4],
      });
      useGameStore.getState().nextNightStep();
      // Step 4: 女巫原選毒 7 號
      expect(useGameStore.getState().currentStepIndex).toBe(4);
      useGameStore.getState().updateNightDraft({ witchPoisonTarget: 7 });

      // 情境 1：從 Step 4 (女巫) 按 ← 退回 Step 3 (覺醒石像鬼 B)
      useGameStore.getState().prevNightStep();
      expect(useGameStore.getState().currentStepIndex).toBe(3);
      expect(useGameStore.getState().currentNightDraft.witchPoisonTarget).toBeNull();
      // 關鍵斷言：只退回覺醒石像鬼 B，絕不可抹除覺醒石像鬼 A 的 2 號轉化！
      expect(useGameStore.getState().currentNightDraft.awakenedGargoyleConvertTargets).toEqual([2]);

      // B 改選鄰居 6 號，直接結算驗證 2 號與 6 號皆轉化，原本的 4 號與女巫毒殺的 7 號毫無幽靈效果
      useGameStore.getState().updateNightDraft({
        awakenedGargoyleConvertTarget: 6,
        awakenedGargoyleConvertTargets: [2, 6],
      });
      useGameStore.getState().finishNight();

      const afterFirst = useGameStore.getState();
      expect(afterFirst.seats.find((s) => s.seatNumber === 7)?.isAlive).toBe(true);
      expect(afterFirst.witchPoisonUsed).toBe(false);
      expect(
        [...(afterFirst.conversionState?.awakenedGargoyleConvertedSeats ?? [])].sort(
          (a, b) => a - b,
        ),
      ).toEqual([2, 6]);
      expect(afterFirst.conversionState?.awakenedGargoyleConvertedSeats ?? []).not.toContain(4);
    });

    it('覺醒石像鬼單席板（12p-board-1frn80a）：從第 4 步退回第 3 步改轉化目標，舊目標徹底清空', () => {
      // 0: awakened_dream_catcher_dream -> 1: wolf_kill -> 2: awakened_gargoyle_convert -> 3: witch_action
      // 1 號小狼（隔壁 12、2）、4 號狼王（隔壁 3、5）、6 號覺醒石像鬼，方便測試從 2 改轉化 5
      setupBoardWithRoles(
        '12p-board-1frn80a',
        [
          'wolf',
          'villager',
          'villager',
          'wolf_king',
          'villager',
          'awakened_gargoyle',
          'villager',
          'seer',
          'witch',
          'hunter',
          'awakened_dream_catcher',
          'gravekeeper',
        ],
        { enableSheriff: false },
      );

      useGameStore.getState().updateNightDraft({ awakenedDreamTarget: 7 });
      useGameStore.getState().nextNightStep();
      useGameStore.getState().updateNightDraft({ wolfTarget: 3 });
      useGameStore.getState().nextNightStep();
      useGameStore.getState().updateNightDraft({
        awakenedGargoyleConvertTarget: 2,
        awakenedGargoyleConvertTargets: [2],
      });
      useGameStore.getState().nextNightStep();
      useGameStore.getState().updateNightDraft({ witchUseAntidote: true });

      // 從 Step 3 (女巫) 退回 Step 2 (覺醒石像鬼)
      useGameStore.getState().prevNightStep();
      expect(useGameStore.getState().currentStepIndex).toBe(2);
      expect(useGameStore.getState().currentNightDraft.witchUseAntidote).toBe(false);
      expect(useGameStore.getState().currentNightDraft.awakenedGargoyleConvertTarget).toBeNull();
      expect(useGameStore.getState().currentNightDraft.awakenedGargoyleConvertTargets).toEqual([]);

      // 改轉化 5 號（4 號狼王隔壁）、女巫改不救
      useGameStore.getState().updateNightDraft({
        awakenedGargoyleConvertTarget: 5,
        awakenedGargoyleConvertTargets: [5],
      });
      useGameStore.getState().finishNight();

      const after = useGameStore.getState();
      expect(after.conversionState?.awakenedGargoyleConvertedSeats).toEqual([5]);
      expect(after.seats.find((s) => s.seatNumber === 3)?.isAlive).toBe(false);
      expect(after.witchAntidoteUsed).toBe(false);
    });

    it('商人贈禮與典獄長交易：從第 5 步退回商人步驟改選對象與道具，舊幸運兒／交易對象零幽靈效果', () => {
      // 1) 10p-miracle-merchant N1:
      // 0: wolf_kill -> 1: witch_action -> 2: seer_check -> 3: miracle_merchant_gift -> 4: lucky_item_action
      setupBoardWithRoles(
        '10p-miracle-merchant',
        ['wolf', 'wolf', 'wolf', 'villager', 'villager', 'villager', 'villager', 'seer', 'witch', 'miracle_merchant'],
        { enableSheriff: false },
      );

      useGameStore.getState().updateNightDraft({ wolfTarget: 4 });
      advanceToActionType('witch_action');
      useGameStore.getState().updateNightDraft({ witchUseAntidote: false, witchPoisonTarget: 5 });
      advanceToActionType('seer_check');
      useGameStore.getState().updateNightDraft({ seerCheckTarget: 1 });
      advanceToActionType('miracle_merchant_gift');
      useGameStore.getState().updateNightDraft({
        miracleMerchantTarget: 6,
        miracleMerchantItem: 'witch_poison',
      });
      advanceToActionType('lucky_item_action');
      useGameStore.getState().updateNightDraft({
        luckyItemActorSeat: 6,
        luckyItemTargetSeat: 7,
      });

      // 從幸運兒步驟跨過走圈步驟連按 ← 退回奇蹟商人步驟
      backtrackToStep({ actionType: 'miracle_merchant_gift' });
      expect(useGameStore.getState().currentNightDraft.luckyItemActorSeat).toBeNull();
      expect(useGameStore.getState().currentNightDraft.luckyItemTargetSeat).toBeNull();
      expect(useGameStore.getState().currentNightDraft.miracleMerchantTarget).toBeNull();
      expect(useGameStore.getState().currentNightDraft.miracleMerchantItem).toBeNull();

      // 改贈 7 號「查驗」，並跳過首夜幸運兒用技能
      useGameStore.getState().updateNightDraft({
        miracleMerchantTarget: 7,
        miracleMerchantItem: 'seer_check',
      });
      useGameStore.getState().finishNight();

      const afterMiracle = useGameStore.getState();
      expect(afterMiracle.thirdPartySpecialState?.miracleLuckySeat).toBe(7);
      expect(afterMiracle.thirdPartySpecialState?.miracleLuckyItem).toBe('seer_check');
      // 7 號沒被原本悔棋的 6 號幸運兒毒死
      expect(afterMiracle.seats.find((s) => s.seatNumber === 7)?.isAlive).toBe(true);

      // 2) 12p-board-19vcnl0（孤注一擲 — 典獄長第二晚交易回退測試）
      useGameStore.getState().dissolveRoom();
      setupBoardWithRoles(
        '12p-board-19vcnl0',
        [
          'wolf',
          'wolf',
          'wolf',
          'warden_wolf',
          'villager',
          'villager',
          'villager',
          'villager',
          'seer',
          'witch',
          'hunter',
          'dream_catcher',
        ],
        { enableSheriff: false },
      );
      // 先快速過完第一晚與第一天進入第二晚
      useGameStore.getState().updateNightDraft({ wolfTarget: 5 });
      useGameStore.getState().finishNight();
      useGameStore.getState().proceedToDaySpeaking();
      useGameStore.getState().proceedToDayVote();
      useGameStore.getState().advanceToNextNight();
      expect(useGameStore.getState().round).toBe(2);

      // N2: warden_wolf_trade -> (walk) -> step_3 -> step_4 -> step_5 -> dream_catcher_dream
      useGameStore.getState().updateNightDraft({
        wardenTradePair: [6, 7],
        wardenTradeChoices: ['betray', 'betray'],
      });
      advanceToActionType('dream_catcher_dream');
      useGameStore.getState().updateNightDraft({ dreamCatcherTarget: 8 });

      // 一路連按 ← 退回典獄長交易步驟
      backtrackToStep({ actionType: 'warden_wolf_trade' });
      expect(useGameStore.getState().currentStepIndex).toBe(0);
      expect(useGameStore.getState().currentNightDraft.dreamCatcherTarget).toBeNull();
      expect(useGameStore.getState().currentNightDraft.wardenTradePair).toEqual([null, null]);
      expect(useGameStore.getState().currentNightDraft.wardenTradeChoices).toBeUndefined();

      // 改選 [8, 9] 雙雙合作交易（無人因雙背叛死亡）
      useGameStore.getState().updateNightDraft({
        wardenTradePair: [8, 9],
        wardenTradeChoices: ['trade', 'trade'],
      });
      useGameStore.getState().finishNight();

      const afterWarden = useGameStore.getState();
      expect(afterWarden.seats.find((s) => s.seatNumber === 6)?.isAlive).toBe(true);
      expect(afterWarden.seats.find((s) => s.seatNumber === 7)?.isAlive).toBe(true);
    });
  });

  describe('2. 中途序列化存檔並重整（Persist Rehydrate）壓力測試', () => {
    it('【檢查點 1：首夜認領中】實體發牌認領至一半重整還原，已認領與未認領座位及草稿完整無損，可順利打完該局', async () => {
      const store = useGameStore.getState();
      store.selectBoard('12p-classic');
      store.updateHostMode({ dealMode: 'physical_deal', judgeMode: 'physical_judge' });
      store.updateRuleOverrides({ enableSheriff: false });
      // 不預填身分直接開局，進入首夜動態認領
      expect(useGameStore.getState().startGame().ok).toBe(true);
      expect(useGameStore.getState().phase).toBe('night');
      expect(useGameStore.getState().round).toBe(1);

      // Step 0 狼人步驟：認領 1~4 號為小狼並點刀 5 號
      for (const s of [1, 2, 3, 4]) {
        expect(useGameStore.getState().claimSeatRole(s, 'wolf').ok).toBe(true);
      }
      useGameStore.getState().updateNightDraft({ wolfTarget: 5 });
      useGameStore.getState().nextNightStep();

      // Step 1 女巫步驟：僅認領 10 號為女巫，其餘 5~9、11、12 仍未認領（null）
      expect(useGameStore.getState().claimSeatRole(10, 'witch').ok).toBe(true);
      expect(useGameStore.getState().currentStepIndex).toBe(1);

      // 重整頁面！
      await simulatePageReload();

      const restored = useGameStore.getState();
      expect(restored.phase).toBe('night');
      expect(restored.round).toBe(1);
      expect(restored.currentStepIndex).toBe(1);
      expect(restored.currentNightDraft.wolfTarget).toBe(5);
      expect(restored.seats.find((s) => s.seatNumber === 1)?.roleId).toBe('wolf');
      expect(restored.seats.find((s) => s.seatNumber === 10)?.roleId).toBe('witch');
      expect(restored.seats.find((s) => s.seatNumber === 9)?.roleId).toBeNull();

      // 續打：認領剩餘神職（9 預言家、11 獵人、12 白痴），其餘首夜結束自動補為平民
      expect(useGameStore.getState().claimSeatRole(9, 'seer').ok).toBe(true);
      expect(useGameStore.getState().claimSeatRole(11, 'hunter').ok).toBe(true);
      expect(useGameStore.getState().claimSeatRole(12, 'idiot').ok).toBe(true);
      useGameStore.getState().finishNight();

      // 驗證未認領座位自動補齊平民且 5 號首夜倒牌
      const day1 = useGameStore.getState();
      expect(day1.phase).toBe('day_announcement');
      expect(day1.seats.find((s) => s.seatNumber === 5)?.roleId).toBe('villager');
      expect(day1.seats.find((s) => s.seatNumber === 5)?.isAlive).toBe(false);

      // 透過正常流程一路打完到狼人屠民勝
      for (const target of [6, 7, 8]) {
        useGameStore.getState().proceedToDaySpeaking();
        useGameStore.getState().proceedToDayVote();
        useGameStore.getState().exilePlayer(target);
        if (useGameStore.getState().phase === 'game_over') break;
        useGameStore.getState().advanceToNextNight();
        useGameStore.getState().finishNight();
      }
      expect(useGameStore.getState().phase).toBe('game_over');
      expect(useGameStore.getState().winner).toBe('wolf');
    });

    it('【檢查點 2：夜間第 3 步】重整還原後 currentStepIndex、currentNightDraft 與白夜使者 nightStartSnapshot 完整不遺失', async () => {
      // 12p-board-1iex5ls（黑白使者，含白夜使者 nightStartSnapshot）
      // N1: 0: dream_catcher_dream -> 1: wolf_kill -> 2: dark_night_envoy_shield -> 3: witch_action -> 4: seer_check -> 5: white_night_envoy
      setupBoardWithRoles(
        '12p-board-1iex5ls',
        [
          'wolf',
          'wolf',
          'wolf_king',
          'dark_night_envoy',
          'villager',
          'villager',
          'villager',
          'villager',
          'seer',
          'witch',
          'dream_catcher',
          'white_night_envoy',
        ],
        { enableSheriff: false },
      );

      // 先過完第 1 晚進入第 2 晚（白夜使者回溯快照在入夜時建立）
      useGameStore.getState().updateNightDraft({ wolfTarget: 5 });
      useGameStore.getState().finishNight();
      useGameStore.getState().proceedToDaySpeaking();
      useGameStore.getState().proceedToDayVote();
      useGameStore.getState().advanceToNextNight();
      expect(useGameStore.getState().round).toBe(2);
      expect(useGameStore.getState().nightStartSnapshot).not.toBeNull();

      // 推進到第 2 晚第 3 步（index 2: dark_night_envoy_shield）
      useGameStore.getState().updateNightDraft({ dreamCatcherTarget: 9 });
      useGameStore.getState().nextNightStep(); // -> 1 wolf_kill
      useGameStore.getState().updateNightDraft({ wolfTarget: 6 });
      useGameStore.getState().nextNightStep(); // -> 2 dark_night_envoy_shield
      useGameStore.getState().updateNightDraft({ darkNightEnvoyTarget: 1 });
      expect(useGameStore.getState().currentStepIndex).toBe(2);

      // 重整頁面！
      await simulatePageReload();

      const restored = useGameStore.getState();
      expect(restored.phase).toBe('night');
      expect(restored.round).toBe(2);
      expect(restored.currentStepIndex).toBe(2);
      expect(restored.currentNightDraft.dreamCatcherTarget).toBe(9);
      expect(restored.currentNightDraft.wolfTarget).toBe(6);
      expect(restored.currentNightDraft.darkNightEnvoyTarget).toBe(1);
      // 快照不得遺失
      expect(restored.nightStartSnapshot).not.toBeNull();

      // 完成第 2 晚，天亮驗證 6 號倒牌，並實際驗證白夜使者可利用還原後的快照發動時光回溯！
      useGameStore.getState().finishNight();
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 6)?.isAlive).toBe(false);

      const rewindRes = useGameStore.getState().triggerWhiteNightRewind();
      expect(rewindRes.allowed).toBe(true);
      expect(useGameStore.getState().phase).toBe('night');
      expect(useGameStore.getState().round).toBe(2);
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 6)?.isAlive).toBe(true);
      expect(useGameStore.getState().finalBatchState?.whiteNightEnvoyUsed).toBe(true);

      // 打完剩餘對局直到分出勝負
      useGameStore.getState().updateNightDraft({ wolfTarget: 6 });
      useGameStore.getState().finishNight();
      useGameStore.getState().proceedToDaySpeaking();
      useGameStore.getState().proceedToDayVote();
      useGameStore.getState().exilePlayer(7);
      useGameStore.getState().advanceToNextNight();
      useGameStore.getState().updateNightDraft({ wolfTarget: 8 });
      useGameStore.getState().finishNight();
      expect(useGameStore.getState().phase).toBe('game_over');
      expect(useGameStore.getState().winner).toBe('wolf');
    });

    it('【檢查點 3：警長 PK 中】重整還原後警長 PK 狀態與延遲死訊（pendingNightAnnouncement）完整保留，可順利選警長並打完該局', async () => {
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
        { enableSheriff: true },
      );

      // 首夜狼刀 11 號獵人（帶槍），進入警長競選階段（死訊延遲公布）
      useGameStore.getState().updateNightDraft({ wolfTarget: 11 });
      useGameStore.getState().finishNight();
      expect(useGameStore.getState().dayStage).toBe('sheriff_election');
      expect(useGameStore.getState().pendingNightAnnouncement).not.toBeNull();
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 11)?.isAlive).toBe(true);

      // 1 號與 9 號上警，首輪投票平票進入警長 PK！
      useGameStore.getState().startSheriffElection([1, 9]);
      useGameStore.getState().advanceSheriffToVoting();
      const firstVote = useGameStore.getState().submitSheriffVotes({
        2: 1,
        3: 1,
        5: 9,
        6: 9,
      });
      expect(firstVote.outcome).toBe('pk');
      expect(useGameStore.getState().sheriffState.status).toBe('pk_speaking');
      expect(useGameStore.getState().sheriffState.pkCandidates.sort((a, b) => a - b)).toEqual([1, 9]);

      // 在「警長 PK 發言中」重整頁面！
      await simulatePageReload();

      const restored = useGameStore.getState();
      expect(restored.phase).toBe('day_announcement');
      expect(restored.dayStage).toBe('sheriff_election');
      expect(restored.sheriffState.status).toBe('pk_speaking');
      expect(restored.sheriffState.pkCandidates.sort((a, b) => a - b)).toEqual([1, 9]);
      expect(restored.speakingQueue).toHaveLength(2);
      // 延遲死訊與待開槍獵人清單絕對不可遺失
      expect(restored.pendingNightAnnouncement).not.toBeNull();
      expect(restored.pendingNightAnnouncement?.pendingShooters.map((p) => p.seatNumber)).toEqual([11]);

      // 進入 PK 投票並選出 9 號為警長
      useGameStore.getState().advanceSheriffPkToVoting();
      const pkVote = useGameStore.getState().submitSheriffVotes({
        2: 9,
        3: 9,
        5: 1,
      });
      expect(pkVote.outcome).toBe('elected');
      expect(useGameStore.getState().sheriffState.sheriffSeat).toBe(9);

      // 公布死訊：11 號獵人出局且開槍帶走 1 號狼人
      useGameStore.getState().proceedToDeathAnnouncement();
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 11)?.isAlive).toBe(false);
      expect(useGameStore.getState().pendingShooters.map((p) => p.seatNumber)).toEqual([11]);
      useGameStore.getState().triggerShoot(11, 1);
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 1)?.isAlive).toBe(false);

      // 順利放逐剩餘三狼結束對局（好人勝）
      for (const wolfSeat of [2, 3, 4]) {
        useGameStore.getState().proceedToDaySpeaking();
        useGameStore.getState().proceedToDayVote();
        useGameStore.getState().exilePlayer(wolfSeat);
        if (useGameStore.getState().phase === 'game_over') break;
        useGameStore.getState().advanceToNextNight();
        useGameStore.getState().finishNight();
      }
      expect(useGameStore.getState().phase).toBe('game_over');
      expect(useGameStore.getState().winner).toBe('good');
    });

    it('【檢查點 4：放逐投票中】重整還原後放逐 PK 狀態與定序王子 preExileSnapshot 不遺失，可撤銷重投並打完該局', async () => {
      // 12p-board-1bxo1ms（永序之輪，含定序王子 sequence_prince）
      setupBoardWithRoles(
        '12p-board-1bxo1ms',
        [
          'wolf',
          'wolf',
          'wolf',
          'time_eclipse_consort',
          'villager',
          'villager',
          'villager',
          'villager',
          'seer',
          'witch',
          'guard',
          'sequence_prince',
        ],
        { enableSheriff: false },
      );

      // 首夜空刀，直接進入白天放逐投票
      useGameStore.getState().finishNight();
      useGameStore.getState().proceedToDaySpeaking();
      useGameStore.getState().proceedToDayVote();
      expect(useGameStore.getState().phase).toBe('day_vote');
      expect(useGameStore.getState().dayStage).toBe('exile_vote');

      // 首輪放逐平票（1 號與 5 號各 2 票）進入放逐 PK
      const tieTally = useGameStore.getState().submitExileVotes({
        2: 5,
        3: 5,
        6: 1,
        7: 1,
      });
      expect(tieTally.outcome).toBe('tie');
      expect(useGameStore.getState().exilePkStage).toBe('pk_speaking');
      expect(useGameStore.getState().exilePkCandidates.sort((a, b) => a - b)).toEqual([1, 5]);

      // 重整 #1：在「放逐投票 PK 中」重整頁面！
      await simulatePageReload();

      const afterReload1 = useGameStore.getState();
      expect(afterReload1.phase).toBe('day_vote');
      expect(afterReload1.dayStage).toBe('exile_vote');
      expect(afterReload1.exilePkStage).toBe('pk_speaking');
      expect(afterReload1.exilePkCandidates.sort((a, b) => a - b)).toEqual([1, 5]);
      expect(afterReload1.exilePkSpeakingOrder).toHaveLength(2);

      // PK 投票放逐 5 號平民（此時建立定序王子 preExileSnapshot）
      useGameStore.getState().advanceExilePkToVoting();
      const pkTally = useGameStore.getState().submitExileVotes({
        2: 5,
        3: 5,
        4: 5,
        6: 1,
      });
      expect(pkTally.outcome).toBe('exile');
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 5)?.isAlive).toBe(false);
      expect(useGameStore.getState().preExileSnapshot).not.toBeNull();

      // 重整 #2：剛放逐完立即重整，驗證定序王子 preExileSnapshot 仍完整保存！
      await simulatePageReload();
      expect(useGameStore.getState().preExileSnapshot).not.toBeNull();

      // 重整後定序王子仍可正常翻牌撤銷放逐並重投改出 1 號狼人！
      const revoteRes = useGameStore.getState().triggerSequencePrinceRevote();
      expect(revoteRes.allowed).toBe(true);
      expect(useGameStore.getState().seats.find((s) => s.seatNumber === 5)?.isAlive).toBe(true);
      expect(useGameStore.getState().phase).toBe('day_vote');

      // 重新放逐 1 號狼人並打完剩餘狼人至好人勝
      for (const wolfSeat of [1, 2, 3, 4]) {
        if (useGameStore.getState().phase !== 'day_vote') {
          useGameStore.getState().proceedToDaySpeaking();
          useGameStore.getState().proceedToDayVote();
        }
        useGameStore.getState().exilePlayer(wolfSeat);
        if (useGameStore.getState().phase === 'game_over') break;
        useGameStore.getState().advanceToNextNight();
        useGameStore.getState().finishNight();
      }
      expect(useGameStore.getState().phase).toBe('game_over');
      expect(useGameStore.getState().winner).toBe('good');
    });
  });
});
