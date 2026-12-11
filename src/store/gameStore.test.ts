import { beforeEach, describe, expect, it, vi } from 'vitest';

// 在 Node 測試環境透過 vi.hoisted 提前注入記憶體版 localStorage 供 Zustand persist 使用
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

import { ALL_BOARDS } from '../data/boards';
import {
  GAME_STORAGE_KEY,
  GAME_STORAGE_VERSION,
  migratePersistedGameState,
  useGameStore,
} from './gameStore';
import {
  buildGameReplayText,
  splitSeatsIntoSymmetricColumns,
} from '../components/common/displayHelpers';

const CLASSIC_ROLES = [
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

describe('Zustand GameStore 與 Persist 持久化', () => {
  beforeEach(() => {
    localStorage.clear();
    useGameStore.getState().restartGame({ keepNicknames: false });
  });

  it('支援完整開局、夜間結算、持久化寫入 localStorage 與 rehydrate 還原', async () => {
    const store = useGameStore.getState();
    store.selectBoard('12p-classic');
    store.setSeatNickname(1, '阿明');
    store.setSeatNickname(5, '小美');

    // 預設實體發牌模式允許未預填身分直接開局；但若預填非法角色仍會攔截
    useGameStore.getState().assignRole(1, 'guard');
    expect(useGameStore.getState().startGame().ok).toBe(false);
    useGameStore.getState().assignRole(1, null);

    // 分配全部 12 名角色
    CLASSIC_ROLES.forEach((roleId, idx) => {
      useGameStore.getState().assignRole(idx + 1, roleId);
    });
    expect(useGameStore.getState().startGame().ok).toBe(true);
    expect(useGameStore.getState().phase).toBe('night');

    // 第一晚狼刀 5 號，女巫不救
    useGameStore.getState().updateNightDraft({ wolfTarget: 5 });
    useGameStore.getState().finishNight();
    // 警長競選期間 5 號尚未公布死亡；進入死訊公告後正式出局
    expect(useGameStore.getState().phase).toBe('day_announcement');
    expect(useGameStore.getState().dayStage).toBe('sheriff_election');
    expect(useGameStore.getState().seats[4].isAlive).toBe(true);
    useGameStore.getState().proceedToDeathAnnouncement();

    expect(useGameStore.getState().phase).toBe('day_announcement');
    expect(useGameStore.getState().seats[4].isAlive).toBe(false);
    expect(useGameStore.getState().nightHistory).toHaveLength(1);

    // 驗證已同步寫入 localStorage
    const raw = localStorage.getItem(GAME_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!);
    expect(parsed.state.savedNicknames['1']).toBe('阿明');
    expect(parsed.state.savedNicknames['5']).toBe('小美');
    expect(parsed.state.phase).toBe('day_announcement');

    // 模擬頁面重整：保存目前持久化快照、清空記憶體狀態後寫回快照並呼叫 rehydrate
    const snapshot = raw!;
    useGameStore.getState().restartGame({ keepNicknames: false });
    expect(useGameStore.getState().phase).toBe('host_setup');

    localStorage.setItem(GAME_STORAGE_KEY, snapshot);
    await useGameStore.persist.rehydrate();
    expect(useGameStore.getState().phase).toBe('day_announcement');
    expect(useGameStore.getState().round).toBe(1);
    expect(useGameStore.getState().seats[0].nickname).toBe('阿明');
  });

  it('支援「保留暱稱重開」與「全部清空重開」', () => {
    const store = useGameStore.getState();
    store.selectBoard('12p-classic');
    store.setSeatNickname(1, '阿明');
    store.setSeatNickname(2, '小美');
    CLASSIC_ROLES.forEach((roleId, idx) => {
      useGameStore.getState().assignRole(idx + 1, roleId);
    });
    useGameStore.getState().startGame();
    useGameStore.getState().updateNightDraft({ wolfTarget: 5 });
    useGameStore.getState().finishNight();

    // 1. 保留暱稱重開
    useGameStore.getState().restartGame({ keepNicknames: true });
    const keptState = useGameStore.getState();
    expect(keptState.phase).toBe('seat_setup');
    expect(keptState.selectedBoardId).toBe('12p-classic');
    expect(keptState.savedNicknames[1]).toBe('阿明');
    expect(keptState.savedNicknames[2]).toBe('小美');
    expect(keptState.seats[0].nickname).toBe('阿明');
    expect(keptState.seats[0].roleId).toBeNull();
    expect(keptState.seats[4].isAlive).toBe(true);
    expect(keptState.nightHistory).toEqual([]);

    // 2. 全部清空重開
    useGameStore.getState().restartGame({ keepNicknames: false });
    const clearedState = useGameStore.getState();
    expect(clearedState.phase).toBe('host_setup');
    expect(clearedState.selectedBoardId).toBeNull();
    expect(clearedState.savedNicknames).toEqual({});
    expect(clearedState.seats).toEqual([]);
  });

  it('Store 層支援狼人自爆即刻死亡並直接進入下一晚，且不可成為後續技能目標', () => {
    const store = useGameStore.getState();
    store.selectBoard('12p-classic');
    CLASSIC_ROLES.forEach((roleId, idx) => {
      useGameStore.getState().assignRole(idx + 1, roleId);
    });
    useGameStore.getState().startGame();
    useGameStore.getState().updateNightDraft({ wolfTarget: 5 });
    useGameStore.getState().finishNight();
    useGameStore.getState().proceedToDaySpeaking();

    // 1 號狼人白天發言階段自爆 -> 即刻標記死亡並直接進入第 2 晚
    const explode = useGameStore.getState().selfExplode(1);
    expect(explode.allowed).toBe(true);
    expect(useGameStore.getState().phase).toBe('night');
    expect(useGameStore.getState().round).toBe(2);
    expect(useGameStore.getState().pendingSelfExplodeSeat).toBeNull();
    expect(useGameStore.getState().seats[0].isAlive).toBe(false);
    expect(useGameStore.getState().seats[0].deathReason).toBe('self_explode');

    // 第 2 晚點刀 6 號後，6 號死亡、1 號維持自爆死亡狀態
    useGameStore.getState().updateNightDraft({ wolfTarget: 6 });
    useGameStore.getState().finishNight();
    expect(useGameStore.getState().seats[0].isAlive).toBe(false);
    expect(useGameStore.getState().seats[0].deathReason).toBe('self_explode');
    expect(useGameStore.getState().seats[5].isAlive).toBe(false);
    expect(useGameStore.getState().pendingSelfExplodeSeat).toBeNull();
  });

  it('支援進階 confirm_only 板子與彈性人數調整及法官手動切換存活狀態', () => {
    const lianliankan = ALL_BOARDS.find((b) => b.name.includes('連連看'))!;
    expect(lianliankan).toBeDefined();

    useGameStore.getState().selectBoard(lianliankan.id);
    const roles = [
      'scent_phantom',
      'scent_phantom',
      'scent_phantom',
      'scent_phantom',
      'scent_phantom',
      'scent_phantom',
      'demon_hunter',
      'demon_hunter',
      'demon_hunter',
      'demon_hunter',
    ];
    roles.forEach((roleId, idx) => {
      useGameStore.getState().assignRole(idx + 1, roleId);
    });
    expect(useGameStore.getState().startGame().ok).toBe(true);

    // 跑完第一晚所有 confirm_only 步驟並結算
    for (let i = 0; i < lianliankan.nightSchedule.firstNight.length - 1; i += 1) {
      useGameStore.getState().nextNightStep();
    }
    useGameStore.getState().finishNight();
    expect(useGameStore.getState().phase).toBe('day_announcement');

    // 法官手動標記 7 號出局再還原
    useGameStore.getState().toggleSeatAlive(7);
    expect(useGameStore.getState().seats[6].isAlive).toBe(false);
    expect(useGameStore.getState().seats[6].deathReason).toBe('manual_judge');

    useGameStore.getState().toggleSeatAlive(7);
    expect(useGameStore.getState().seats[6].isAlive).toBe(true);

    // 彈性人數板子（獵殺潛狼 6 -> 10 人）切換
    const huntBoard = ALL_BOARDS.find((b) => b.name.includes('獵殺潛狼'))!;
    useGameStore.getState().selectBoard(huntBoard.id);
    expect(useGameStore.getState().seats).toHaveLength(6);
    useGameStore.getState().setBoardPlayerCount(10);
    expect(useGameStore.getState().seats).toHaveLength(10);

    // 手動宣告第三方勝利
    useGameStore.getState().declareWinner('third_party', '特殊勝利條件達成');
    expect(useGameStore.getState().phase).toBe('game_over');
    expect(useGameStore.getState().winner).toBe('third_party');
  });

  it('Store 層支援發言順序抽取、下一位發言、即時加減秒數（+10s/-10s）與持久化', async () => {
    const store = useGameStore.getState();
    store.selectBoard('12p-classic');
    CLASSIC_ROLES.forEach((roleId, idx) => {
      useGameStore.getState().assignRole(idx + 1, roleId);
    });
    useGameStore.getState().startGame();
    useGameStore.getState().updateNightDraft({ wolfTarget: 5 });
    useGameStore.getState().finishNight();

    // 調整預設發言時間為 120 秒
    useGameStore.getState().setDefaultSpeakDuration(120);
    expect(useGameStore.getState().defaultSpeakDurationSec).toBe(120);
    expect(useGameStore.getState().remainingSeconds).toBe(120);

    // 警長競選：9 號當選警長
    useGameStore.getState().startSheriffElection([9]);
    expect(useGameStore.getState().sheriffState.sheriffSeat).toBe(9);

    // 生成「死左（基準死者 5 號）」發言佇列，警長 9 號應排在最後一位
    const order = useGameStore.getState().generateSpeakingOrder({
      mode: 'dead_left',
      referenceDeadSeat: 5,
    });
    expect(order.queue[0]).toBe(6);
    expect(order.queue[order.queue.length - 1]).toBe(9);
    expect(order.queue).not.toContain(5);
    expect(useGameStore.getState().currentSpeakerIndex).toBe(0);

    // 倒數與即時加減秒數（+10s / -10s）
    useGameStore.getState().tickSpeakerTimer();
    expect(useGameStore.getState().remainingSeconds).toBe(119);
    useGameStore.getState().adjustSpeakerTime(10);
    expect(useGameStore.getState().remainingSeconds).toBe(129);
    useGameStore.getState().adjustSpeakerTime(-10);
    expect(useGameStore.getState().remainingSeconds).toBe(119);

    // 切換下一位發言 -> 重置為 120 秒
    useGameStore.getState().nextSpeaker();
    expect(useGameStore.getState().currentSpeakerIndex).toBe(1);
    expect(useGameStore.getState().remainingSeconds).toBe(120);

    // 確認發言順序不再寫入當日復盤紀錄，但佇列狀態仍持久化至 localStorage
    const day1 = useGameStore.getState().dayHistory.find((d) => d.round === 1);
    expect(day1?.events.some((evt) => evt.includes('發言順序')) ?? false).toBe(false);

    const raw = localStorage.getItem(GAME_STORAGE_KEY);
    const parsed = JSON.parse(raw!);
    expect(parsed.state.speakingQueue).toEqual(order.queue);
    expect(parsed.state.currentSpeakerIndex).toBe(1);
    expect(parsed.state.defaultSpeakDurationSec).toBe(120);
  });

  it('Store 層支援警上自爆吞警徽、放逐投票明細（烏鴉+1票接口）與白痴翻牌寫入復盤時間軸', () => {
    const store = useGameStore.getState();
    store.selectBoard('12p-classic');
    CLASSIC_ROLES.forEach((roleId, idx) => {
      useGameStore.getState().assignRole(idx + 1, roleId);
    });
    useGameStore.getState().startGame();
    useGameStore.getState().updateNightDraft({ wolfTarget: null });
    useGameStore.getState().finishNight();

    // 設定單爆吞警徽：1、9 號上警 -> 1 號狼人於警上自爆 -> 自動吞警徽並強制進入第 2 晚
    useGameStore.getState().updateRuleOverrides({ badgeSwallowRule: 'single_explode' });
    useGameStore.getState().startSheriffElection([1, 9]);
    const explode = useGameStore.getState().selfExplode(1);
    expect(explode.allowed).toBe(true);
    expect(explode.swallowedBadge).toBe(true);
    expect(useGameStore.getState().sheriffState.status).toBe('swallowed');
    expect(useGameStore.getState().sheriffState.badgeStatus).toBe('swallowed');
    expect(useGameStore.getState().phase).toBe('night');
    expect(useGameStore.getState().round).toBe(2);

    // 第 2 晚平安夜（1 號自爆狼死亡）
    useGameStore.getState().updateNightDraft({ wolfTarget: null });
    useGameStore.getState().finishNight();
    useGameStore.getState().proceedToDayVote();

    // 白天放逐投票：12 號（白痴）靠烏鴉 +1 票成為最高票 -> 觸發翻牌免死並記錄於結構化事件
    const voteRes = useGameStore.getState().submitExileVotes(
      { 2: 12, 3: 12, 5: 2, 6: 2 },
      { extraVotes: { 12: 1 } },
    );
    expect(voteRes.outcome).toBe('exile');
    expect(voteRes.record.electedSeat).toBe(12);
    expect(useGameStore.getState().seats[11].isAlive).toBe(true);
    expect(useGameStore.getState().seats[11].statuses.idiotRevealed).toBe(true);

    const day2 = useGameStore.getState().dayHistory.find((d) => d.round === 2);
    expect(day2?.structuredEvents?.some((e) => e.type === 'idiot_reveal')).toBe(true);

    // 驗證一鍵複製戰報包含吞警徽與逐票明細
    const replay = buildGameReplayText(useGameStore.getState());
    expect(replay).toContain('警上自爆吞警徽');
    expect(replay).toContain('12 號：3 票（2 號、3 號；額外 +1 票）');
  });

  it('實體發牌模式（模式 1 & 5）：空身分直接進入第一晚，首夜認領並於首夜結束自動補平民', () => {
    const store = useGameStore.getState();
    store.selectBoard('12p-classic');

    // 預設為模式 (1) 實體法官 / 實體發牌 / 中央操作
    expect(useGameStore.getState().hostMode).toEqual({
      judgeMode: 'physical_judge',
      dealMode: 'physical_deal',
      controlMode: 'central_control',
    });

    // 全空身分直接開局進入第一晚
    expect(useGameStore.getState().seats.every((s) => s.roleId === null)).toBe(true);
    expect(useGameStore.getState().startGame().ok).toBe(true);
    expect(useGameStore.getState().phase).toBe('night');

    // 首夜各角色睜眼認領座號
    expect(useGameStore.getState().claimSeatRole(1, 'wolf').ok).toBe(true);
    expect(useGameStore.getState().claimSeatRole(2, 'wolf').ok).toBe(true);
    expect(useGameStore.getState().claimSeatRole(3, 'wolf').ok).toBe(true);
    expect(useGameStore.getState().claimSeatRole(4, 'wolf').ok).toBe(true);
    expect(useGameStore.getState().claimSeatRole(5, 'wolf').ok).toBe(false); // 狼人人數超額攔截
    expect(useGameStore.getState().claimSeatRole(9, 'seer').ok).toBe(true);
    expect(useGameStore.getState().claimSeatRole(10, 'witch').ok).toBe(true);
    expect(useGameStore.getState().claimSeatRole(11, 'hunter').ok).toBe(true);
    expect(useGameStore.getState().claimSeatRole(12, 'idiot').ok).toBe(true);

    // 5~8 號尚未認領，第一晚狼刀 5 號後結算 -> 5~8 號自動補為平民，公布死訊後 5 號出局
    useGameStore.getState().updateNightDraft({ wolfTarget: 5 });
    useGameStore.getState().finishNight();
    useGameStore.getState().proceedToDeathAnnouncement();

    const afterNight = useGameStore.getState();
    expect(afterNight.phase).toBe('day_announcement');
    expect(afterNight.seats.slice(4, 8).every((s) => s.roleId === 'villager')).toBe(true);
    expect(afterNight.seats[4].isAlive).toBe(false);
    expect(afterNight.seats[4].deathReason).toBe('wolf_kill');
  });

  it('線上發牌 × 中央操作（模式 2 & 6）：隨機洗牌、傳閱確認、指定重看、重新發牌與解鎖第一晚', () => {
    const store = useGameStore.getState();
    store.selectBoard('12p-classic');
    store.updateHostMode({ judgeMode: 'online_judge', dealMode: 'online_deal' });

    // 開局自動隨機洗牌並進入 pass_and_reveal 階段
    const startRes = useGameStore.getState().startGame();
    expect(startRes.ok).toBe(true);
    expect(useGameStore.getState().phase).toBe('pass_and_reveal');
    expect(useGameStore.getState().seats.every((s) => s.roleId !== null)).toBe(true);

    // 尚未全部確認時不可進入第一晚
    expect(useGameStore.getState().completePassAndReveal().ok).toBe(false);

    // 依序確認 1~12 號
    for (let seat = 1; seat <= 12; seat += 1) {
      useGameStore.getState().confirmPassRevealSeat(seat);
    }
    expect(useGameStore.getState().passRevealConfirmedSeats).toHaveLength(12);

    // 指定 3 號重新查看 -> 3 號移出已確認清單，此時不可開局
    useGameStore.getState().resetPassRevealSeat(3);
    expect(useGameStore.getState().passRevealConfirmedSeats).not.toContain(3);
    expect(useGameStore.getState().completePassAndReveal().ok).toBe(false);

    // 重新隨機發牌 -> 清空所有已確認進度
    expect(useGameStore.getState().dealOnlineRoles().ok).toBe(true);
    expect(useGameStore.getState().passRevealConfirmedSeats).toEqual([]);

    // 再次全體確認後解鎖進入第一晚
    for (let seat = 1; seat <= 12; seat += 1) {
      useGameStore.getState().confirmPassRevealSeat(seat);
    }
    expect(useGameStore.getState().completePassAndReveal().ok).toBe(true);
    expect(useGameStore.getState().phase).toBe('night');
    expect(useGameStore.getState().round).toBe(1);
  });

  it('操作裝置鎖定單機中央操作（含舊 localStorage 自動校正）、清空暱稱與白噪音／新房規持久化', async () => {
    const store = useGameStore.getState();
    store.selectBoard('12p-classic');
    store.setSeatNickname(1, '阿明');
    store.updateHostMode({ controlMode: 'multi_device' });
    store.updateAmbientAudio({ presetId: 'rain', volume: 0.6, autoPlayAtNight: true });
    store.updateRuleOverrides({
      enableSheriff: false,
      badgeSwallowRule: 'double_explode',
      noSheriffDeadDirection: 'counterclockwise',
      sheriffUseDeadSideOnDeath: true,
    });

    // Milestone A 鎖定為單機中央操作：嘗試切換至 multi_device 會自動維持 central_control
    expect(useGameStore.getState().hostMode.controlMode).toBe('central_control');

    // 清空暱稱
    useGameStore.getState().clearSavedNicknames();
    expect(useGameStore.getState().savedNicknames).toEqual({});
    expect(useGameStore.getState().seats[0].nickname).toBe('');

    // 驗證新設定已寫入 localStorage，且 controlMode 維持 central_control
    const raw = localStorage.getItem(GAME_STORAGE_KEY);
    const parsed = JSON.parse(raw!);
    expect(parsed.state.hostMode.controlMode).toBe('central_control');
    expect(parsed.state.ambientAudio.presetId).toBe('rain');
    expect(parsed.state.ruleOverrides.badgeSwallowRule).toBe('double_explode');
    expect(parsed.state.ruleOverrides.noSheriffDeadDirection).toBe('counterclockwise');

    // 模擬舊版 localStorage 存有 controlMode: 'multi_device'，rehydrate 後會自動校正回 central_control
    parsed.state.hostMode.controlMode = 'multi_device';
    localStorage.setItem(GAME_STORAGE_KEY, JSON.stringify(parsed));
    await useGameStore.persist.rehydrate();
    expect(useGameStore.getState().hostMode.controlMode).toBe('central_control');
  });

  it('線上法官設定持久化與實體發牌首夜動態認領＋未認領自動補平民完整打通（模式 5）', async () => {
    const store = useGameStore.getState();
    store.selectBoard('12p-classic');
    store.updateHostMode({
      judgeMode: 'online_judge',
      dealMode: 'physical_deal',
      controlMode: 'central_control',
    });
    store.updateOnlineJudgeSettings({
      ttsEnabled: false,
      ttsRate: 1.3,
      stepBufferSeconds: 6,
    });

    // 確認設定已持久化並可於 rehydrate 還原
    const raw = localStorage.getItem(GAME_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!);
    expect(parsed.state.onlineJudgeSettings).toEqual({
      ttsEnabled: false,
      ttsRate: 1.3,
      stepBufferSeconds: 6,
      closeToOpenDelaySeconds: 3,
    });

    // 開局進入第一晚（所有座位 roleId 為 null）
    expect(useGameStore.getState().startGame().ok).toBe(true);
    expect(useGameStore.getState().phase).toBe('night');
    expect(useGameStore.getState().seats.every((s) => s.roleId === null)).toBe(true);

    // 第一晚各角色步驟依序動態認領座號（1~4 狼、9 預言家、10 女巫、11 獵人、12 白痴）
    for (const seat of [1, 2, 3, 4]) {
      expect(useGameStore.getState().claimSeatRole(seat, 'wolf').ok).toBe(true);
    }
    expect(useGameStore.getState().claimSeatRole(9, 'seer').ok).toBe(true);
    expect(useGameStore.getState().claimSeatRole(10, 'witch').ok).toBe(true);
    expect(useGameStore.getState().claimSeatRole(11, 'hunter').ok).toBe(true);
    expect(useGameStore.getState().claimSeatRole(12, 'idiot').ok).toBe(true);

    // 夜間行動：狼刀 5 號、女巫不救、預言家驗 1 號
    useGameStore.getState().updateNightDraft({ wolfTarget: 5, seerCheckTarget: 1 });
    useGameStore.getState().finishNight();
    useGameStore.getState().proceedToDeathAnnouncement();

    // 結算後 5~8 號自動判定為平民，且 5 號出局
    const afterNight = useGameStore.getState();
    expect(afterNight.phase).toBe('day_announcement');
    expect(afterNight.seats.slice(4, 8).every((s) => s.roleId === 'villager')).toBe(true);
    expect(afterNight.seats[4].isAlive).toBe(false);
    expect(afterNight.seats[4].deathReason).toBe('wolf_kill');

    // 保留暱稱重開時保留 onlineJudgeSettings
    useGameStore.getState().restartGame({ keepNicknames: true });
    expect(useGameStore.getState().onlineJudgeSettings).toEqual({
      ttsEnabled: false,
      ttsRate: 1.3,
      stepBufferSeconds: 6,
      closeToOpenDelaySeconds: 3,
    });
  });

  it('Phase A4：雙爆吞警徽跨日流程（首爆跳過發言直進退水與投票、二爆正式吞警徽）與 voteInputMode 切換', () => {
    const store = useGameStore.getState();
    store.selectBoard('12p-classic');
    store.updateRuleOverrides({ badgeSwallowRule: 'double_explode' });
    CLASSIC_ROLES.forEach((roleId, idx) => {
      useGameStore.getState().assignRole(idx + 1, roleId);
    });
    useGameStore.getState().startGame();
    useGameStore.getState().updateNightDraft({ wolfTarget: null });
    useGameStore.getState().finishNight();
    expect(useGameStore.getState().dayStage).toBe('sheriff_election');

    // 切換投票模式為依候選人唱票並驗證持久化
    useGameStore.getState().setVoteInputMode('by_candidate');
    expect(useGameStore.getState().voteInputMode).toBe('by_candidate');

    // 第一天階段一警上：[1, 2, 9, 10] -> 1 號首次自爆入夜（不吞警徽，延後至隔天）
    useGameStore.getState().startSheriffElection([1, 2, 9, 10]);
    const explode1 = useGameStore.getState().selfExplode(1);
    expect(explode1.allowed).toBe(true);
    expect(explode1.swallowedBadge).toBe(false);
    expect(explode1.deferredBadge).toBe(true);
    expect(useGameStore.getState().sheriffState.status).toBe('deferred_after_first_explode');
    expect(useGameStore.getState().sheriffState.explodeCountDuringElection).toBe(1);
    expect(useGameStore.getState().phase).toBe('night');
    expect(useGameStore.getState().round).toBe(2);

    // 第 2 晚結算（1 號自爆狼死亡）：自動進入階段一續選（跳過警上報名與發言，直接 voting，候選人剩 2, 9, 10）
    useGameStore.getState().updateNightDraft({ wolfTarget: null });
    useGameStore.getState().finishNight();
    expect(useGameStore.getState().phase).toBe('day_announcement');
    expect(useGameStore.getState().dayStage).toBe('sheriff_election');
    expect(useGameStore.getState().sheriffState.status).toBe('voting');
    expect(useGameStore.getState().sheriffState.candidates).toEqual([2, 9, 10]);

    // 第 2 天階段一警上續選：2 號狼人於退水／投票前發動第二次自爆 -> 正式吞警徽
    const explode2 = useGameStore.getState().selfExplode(2);
    expect(explode2.allowed).toBe(true);
    expect(explode2.swallowedBadge).toBe(true);
    expect(explode2.deferredBadge).toBe(false);
    expect(useGameStore.getState().sheriffState.status).toBe('swallowed');
    expect(useGameStore.getState().sheriffState.badgeStatus).toBe('swallowed');
    expect(useGameStore.getState().sheriffState.explodeCountDuringElection).toBe(2);

    // 驗證進入階段四（放逐投票）後一般狼人不可自爆
    useGameStore.getState().updateNightDraft({ wolfTarget: null });
    useGameStore.getState().finishNight();
    useGameStore.getState().proceedToDayVote();
    const blockedExplode = useGameStore.getState().selfExplode(3);
    expect(blockedExplode.allowed).toBe(false);
  });

  it('Phase A4：法官手動勝負覆蓋（強制繼續解除結束鎖定、好人交牌、狼人交牌、強制結束平局）', () => {
    const store = useGameStore.getState();
    store.selectBoard('12p-classic');
    CLASSIC_ROLES.forEach((roleId, idx) => {
      useGameStore.getState().assignRole(idx + 1, roleId);
    });
    useGameStore.getState().startGame();

    // 讓所有平民（5, 6, 7 號）先出局，第 1 晚狼刀 8 號達成屠民 -> 自動進入 game_over
    useGameStore.getState().toggleSeatAlive(5);
    useGameStore.getState().toggleSeatAlive(6);
    useGameStore.getState().toggleSeatAlive(7);
    useGameStore.getState().updateNightDraft({ wolfTarget: 8 });
    useGameStore.getState().finishNight();

    expect(useGameStore.getState().phase).toBe('game_over');
    expect(useGameStore.getState().winner).toBe('wolf');

    // 法官強制繼續：解除結束鎖定並返回 day_announcement
    useGameStore.getState().forceContinueGame();
    expect(useGameStore.getState().forceContinueAfterVictory).toBe(true);
    expect(useGameStore.getState().winner).toBeNull();
    expect(useGameStore.getState().phase).toBe('day_announcement');

    // 進入白天後放逐 9 號，因已強制繼續，不會再自動跳轉 game_over
    useGameStore.getState().proceedToDayVote();
    useGameStore.getState().exilePlayer(9);
    expect(useGameStore.getState().phase).toBe('day_vote');
    expect(useGameStore.getState().winner).toBeNull();

    // 法官手動覆蓋：強制結束平局
    useGameStore.getState().overrideVictory('force_draw');
    expect(useGameStore.getState().phase).toBe('game_over');
    expect(useGameStore.getState().winner).toBe('draw');
    expect(useGameStore.getState().winReason).toContain('平局');

    // 法官手動覆蓋：狼人交牌（好人勝）
    useGameStore.getState().overrideVictory('wolf_surrender');
    expect(useGameStore.getState().winner).toBe('good');
    expect(useGameStore.getState().winReason).toContain('狼人陣營交牌');

    // 法官手動覆蓋：好人交牌（狼勝）
    useGameStore.getState().overrideVictory('good_surrender');
    expect(useGameStore.getState().winner).toBe('wolf');
    expect(useGameStore.getState().winReason).toContain('好人陣營交牌');
  });

  it('重開保留暱稱與模式、解散房間清空狀態、戰報匯出與左右對稱座位拆分', () => {
    const store = useGameStore.getState();
    store.setActiveView('game');
    store.selectBoard('12p-classic');
    store.updateHostMode({ judgeMode: 'online_judge', dealMode: 'online_deal' });
    store.setSeatNickname(1, '阿明');
    store.setSeatNickname(9, '小美');

    const replayText = buildGameReplayText(
      useGameStore.getState(),
      ALL_BOARDS.find((b) => b.id === '12p-classic'),
    );
    expect(replayText).toContain('【狼人殺對局復盤】');
    expect(replayText).toContain('阿明');

    // 重新開始（保留板子、主持模式與暱稱）
    useGameStore.getState().restartGame({ keepNicknames: true });
    const restarted = useGameStore.getState();
    expect(restarted.selectedBoardId).toBe('12p-classic');
    expect(restarted.hostMode.judgeMode).toBe('online_judge');
    expect(restarted.hostMode.dealMode).toBe('online_deal');
    expect(restarted.savedNicknames[1]).toBe('阿明');

    // 解散房間：清空所有狀態並返回主頁
    useGameStore.getState().dissolveRoom();
    const dissolved = useGameStore.getState();
    expect(dissolved.activeView).toBe('home');
    expect(dissolved.phase).toBe('host_setup');
    expect(dissolved.selectedBoardId).toBeNull();
    expect(dissolved.savedNicknames).toEqual({});

    // 驗證左右對稱雙欄座位拆分（12 人局 1~6 / 7~12；9 人局 1~5 / 6~9）
    const split12 = splitSeatsIntoSymmetricColumns([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(split12.left).toEqual([1, 2, 3, 4, 5, 6]);
    expect(split12.right).toEqual([7, 8, 9, 10, 11, 12]);

    const split9 = splitSeatsIntoSymmetricColumns([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(split9.left).toEqual([1, 2, 3, 4, 5]);
    expect(split9.right).toEqual([6, 7, 8, 9]);
  });

  it('localStorage 讀取舊版扁平 PlayerSeat 欄位時自動正規化至 seat.statuses', async () => {
    localStorage.setItem(
      GAME_STORAGE_KEY,
      JSON.stringify({
        state: {
          phase: 'day_vote',
          dayStage: 'exile_vote',
          round: 2,
          selectedBoardId: '12p-classic',
          seats: [
            {
              seatNumber: 1,
              nickname: '舊版白痴',
              roleId: 'idiot',
              isAlive: true,
              idiotRevealed: true,
              petrified: true,
              muted: true,
            },
            {
              seatNumber: 2,
              nickname: '舊版感染者',
              roleId: 'villager',
              isAlive: true,
              infectedBySeedWolf: true,
              baiZeDualFaction: true,
            },
          ],
        },
        version: 0,
      }),
    );

    await useGameStore.persist.rehydrate();
    const rehydratedSeats = useGameStore.getState().seats;
    expect(rehydratedSeats).toHaveLength(2);
    expect(rehydratedSeats[0].statuses.idiotRevealed).toBe(true);
    expect(rehydratedSeats[0].statuses.petrified).toBe(true);
    expect(rehydratedSeats[0].statuses.muted).toBe(true);
    expect('idiotRevealed' in rehydratedSeats[0]).toBe(false);
    expect(rehydratedSeats[1].statuses.infectedBySeedWolf).toBe(true);
    expect(rehydratedSeats[1].statuses.baiZeDualFaction).toBe(true);
    expect('infectedBySeedWolf' in rehydratedSeats[1]).toBe(false);
  });

  it('持久化寫入明確版本號 version: 1，且 v0 舊版缺少新欄位的存檔可平滑 migrate 補齊', async () => {
    useGameStore.getState().selectBoard('12p-classic');
    const savedRaw = localStorage.getItem(GAME_STORAGE_KEY);
    expect(savedRaw).not.toBeNull();
    const savedParsed = JSON.parse(savedRaw!);
    expect(savedParsed.version).toBe(GAME_STORAGE_VERSION);
    expect(GAME_STORAGE_VERSION).toBe(1);

    // 模擬極簡 v0 舊存檔：缺少大量新版欄位（各陣營 runtime 狀態、exilePkSpeakingOrder、onlineJudgeSettings 等）
    localStorage.setItem(
      GAME_STORAGE_KEY,
      JSON.stringify({
        version: 0,
        state: {
          activeView: 'join_room',
          phase: 'night',
          round: 2,
          selectedBoardId: '12p-classic',
          currentStepIndex: 99,
          hostMode: { dealMode: 'online_deal', judgeMode: 'online_judge', controlMode: 'multi_device' },
          seats: [
            { seatNumber: 1, nickname: '老玩家', roleId: 'wolf', isAlive: true },
          ],
        },
      }),
    );

    await useGameStore.persist.rehydrate();
    const migrated = useGameStore.getState();
    expect(migrated.activeView).toBe('home');
    expect(migrated.phase).toBe('night');
    expect(migrated.round).toBe(2);
    expect(migrated.hostMode.controlMode).toBe('central_control');
    expect(migrated.seats[0].nickname).toBe('老玩家');
    expect(migrated.seats[0].statuses).toBeDefined();
    // 確認超界步驟索引已被安全夾緊，且缺少的陣列／巢狀物件欄位皆已平滑補齊
    expect(migrated.currentStepIndex).toBeLessThan(99);
    expect(Array.isArray(migrated.exilePkSpeakingOrder)).toBe(true);
    expect(Array.isArray(migrated.passRevealConfirmedSeats)).toBe(true);
    expect(Array.isArray(migrated.nightHistory)).toBe(true);
    expect(Array.isArray(migrated.dayHistory)).toBe(true);
    expect(migrated.sheriffState).toBeDefined();
    expect(migrated.interferenceState).toBeDefined();
    expect(migrated.combatState).toBeDefined();
    expect(migrated.conversionState).toBeDefined();
    expect(migrated.thirdPartySpecialState).toBeDefined();
    expect(migrated.finalBatchState).toBeDefined();
    expect(migrated.onlineJudgeSettings.stepBufferSeconds).toBeGreaterThanOrEqual(0);
    expect(migrated.ruleOverrides.witchSelfSave).toBeDefined();
  });

  it('面對殘缺、損毀或欄位型別異常的 JSON 存檔時，rehydrate 與 migrate 皆不拋錯崩潰', async () => {
    const malformedPayloads = [
      '{truncated-json',
      '',
      'null',
      '[]',
      '"plain-string"',
      JSON.stringify({ version: 0, state: null }),
      JSON.stringify({ version: 1 }),
      JSON.stringify({
        version: 1,
        state: {
          activeView: 'invalid_view',
          phase: 'corrupted_phase',
          round: -99,
          defaultSpeakDurationSec: -10,
          seats: 'not-an-array',
          nightHistory: { broken: true },
          dayHistory: 12345,
          hostMode: 'invalid',
          ruleOverrides: null,
          sheriffState: [],
        },
      }),
    ];

    for (const payload of malformedPayloads) {
      localStorage.setItem(GAME_STORAGE_KEY, payload);
      await expect(useGameStore.persist.rehydrate()).resolves.toBeUndefined();
      const state = useGameStore.getState();
      expect(Array.isArray(state.seats)).toBe(true);
      expect(Array.isArray(state.nightHistory)).toBe(true);
      expect(Array.isArray(state.dayHistory)).toBe(true);
      expect(state.round).toBeGreaterThanOrEqual(1);
      expect(state.defaultSpeakDurationSec).toBeGreaterThan(0);
      expect(state.hostMode.controlMode).toBe('central_control');
    }

    // 直接測試 migratePersistedGameState 收到非物件輸入也能安全回傳初始狀態
    const fallback = migratePersistedGameState(null, 0);
    expect(fallback.phase).toBe('host_setup');
    expect(fallback.round).toBe(1);
    expect(fallback.seats).toEqual([]);
  });

  it('對局進行中修改座位暱稱會即時同步 seats、savedNicknames 並寫入 localStorage 持久化', () => {
    const store = useGameStore.getState();
    store.selectBoard('6p-classic');
    ['wolf', 'wolf', 'villager', 'villager', 'seer', 'hunter'].forEach((roleId, idx) => {
      useGameStore.getState().assignRole(idx + 1, roleId);
    });
    expect(useGameStore.getState().startGame().ok).toBe(true);
    expect(useGameStore.getState().phase).toBe('night');

    // 對局中修改 2 號玩家暱稱
    useGameStore.getState().setSeatNickname(2, '阿華');
    expect(useGameStore.getState().seats.find((s) => s.seatNumber === 2)?.nickname).toBe('阿華');
    expect(useGameStore.getState().savedNicknames[2]).toBe('阿華');

    // 確認已寫入 localStorage 持久化
    const persistedRaw = localStorage.getItem(GAME_STORAGE_KEY);
    expect(persistedRaw).not.toBeNull();
    const persisted = JSON.parse(persistedRaw!);
    expect(persisted.state.seats.find((s: { seatNumber: number }) => s.seatNumber === 2).nickname).toBe('阿華');
    expect(persisted.state.savedNicknames['2']).toBe('阿華');
  });

  it('新月事件引擎（gameStore）：預設 1 個（僅首晚）、切換 2 個（首二晚各抽 1 個不重複）與持久化還原', async () => {
    const adventRoles = [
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

    // 1. 預設 newMoonEventCount === 1：第一晚抽 1 個，第二晚不再抽新事件
    useGameStore.getState().selectBoard('12p-new-moon-advent');
    expect(useGameStore.getState().ruleOverrides.newMoonEventCount).toBe(1);
    adventRoles.forEach((roleId, idx) => useGameStore.getState().assignRole(idx + 1, roleId));
    expect(useGameStore.getState().startGame().ok).toBe(true);

    useGameStore.getState().finishNight();
    const day1EventsDefault = useGameStore.getState().newMoonState?.recordsByRound?.[1] ?? [];
    expect(day1EventsDefault).toHaveLength(1);
    expect(useGameStore.getState().nightHistory[0].newMoonEvents).toHaveLength(1);

    useGameStore.getState().proceedToDeathAnnouncement();
    useGameStore.getState().proceedToDayVote();
    useGameStore.getState().advanceToNextNight();
    useGameStore.getState().finishNight();
    expect(useGameStore.getState().newMoonState?.recordsByRound?.[2] ?? []).toHaveLength(0);
    expect(useGameStore.getState().newMoonState?.usedEventIds).toHaveLength(1);

    // 2. 切換為 2 個（率土新月 / 西遊新月）：第一晚抽 1 個 ＋ 第二晚再抽 1 個且絕對不重複
    localStorage.clear();
    useGameStore.getState().dissolveRoom();
    useGameStore.getState().selectBoard('12p-shaitu-new-moon');
    useGameStore.getState().updateRuleOverrides({ newMoonEventCount: 2 });
    const shaituRoles = [
      'wolf',
      'wolf',
      'wolf_beauty',
      'awakened_wolf_king',
      'villager',
      'villager',
      'villager',
      'villager',
      'seer',
      'witch',
      'dream_catcher',
      'knight',
    ];
    shaituRoles.forEach((roleId, idx) => useGameStore.getState().assignRole(idx + 1, roleId));
    expect(useGameStore.getState().startGame().ok).toBe(true);

    useGameStore.getState().finishNight();
    const r1Events = useGameStore.getState().newMoonState?.recordsByRound?.[1] ?? [];
    expect(r1Events).toHaveLength(1);

    useGameStore.getState().proceedToDeathAnnouncement();
    useGameStore.getState().proceedToDayVote();
    useGameStore.getState().advanceToNextNight();
    useGameStore.getState().finishNight();

    const r2Events = useGameStore.getState().newMoonState?.recordsByRound?.[2] ?? [];
    expect(r2Events).toHaveLength(1);
    expect(r2Events[0].eventId).not.toBe(r1Events[0].eventId);
    expect(useGameStore.getState().newMoonState?.usedEventIds).toHaveLength(2);
    expect(useGameStore.getState().nightHistory[0].newMoonEvents?.[0].eventId).toBe(
      r1Events[0].eventId,
    );
    expect(useGameStore.getState().nightHistory[1].newMoonEvents?.[0].eventId).toBe(
      r2Events[0].eventId,
    );

    // 3. 驗證持久化：模擬頁面重整 rehydrate 後事件紀錄與設定完全保留
    const savedBeforeReload = localStorage.getItem(GAME_STORAGE_KEY);
    expect(savedBeforeReload).not.toBeNull();
    useGameStore.setState({ newMoonState: undefined });
    localStorage.setItem(GAME_STORAGE_KEY, savedBeforeReload!);
    await useGameStore.persist.rehydrate();

    const restored = useGameStore.getState();
    expect(restored.ruleOverrides.newMoonEventCount).toBe(2);
    expect(restored.newMoonState?.recordsByRound?.[1]?.[0].eventId).toBe(r1Events[0].eventId);
    expect(restored.newMoonState?.recordsByRound?.[2]?.[0].eventId).toBe(r2Events[0].eventId);
    expect(restored.newMoonState?.usedEventIds).toHaveLength(2);

    // 4. 舊存檔遷移相容：缺少 newMoonState 與 newMoonEventCount 時平滑回填預設值
    const migrated = migratePersistedGameState(
      {
        selectedBoardId: '12p-new-moon-advent',
        ruleOverrides: { enableSheriff: true },
      },
      0,
    );
    expect(migrated.ruleOverrides.newMoonEventCount).toBe(1);
    expect(migrated.newMoonState).toEqual({
      recordsByRound: {},
      usedEventIds: [],
      shortSpeakSeatsByRound: {},
    });
  });
});
