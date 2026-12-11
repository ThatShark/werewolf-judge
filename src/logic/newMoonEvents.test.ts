import { describe, expect, it } from 'vitest';
import { BOARDS_BY_ID } from '../data/boards';
import {
  NEW_MOON_ADVENT_BOARD_ID,
  NEW_MOON_ADVENT_EVENTS,
  SHAITU_NEW_MOON_BOARD_ID,
  SHAITU_NEW_MOON_EVENTS,
  applyNewMoonDrawForRound,
  buildNewMoonAnnouncementSpeech,
  computeNewMoonDayInsights,
  createInitialNewMoonState,
  createInitialSeats,
  drawNewMoonEvents,
  getAllTriggeredNewMoonEvents,
  getEffectiveSheriffVoteWeightWithNewMoon,
  getNewMoonEventPool,
  isNewMoonBoard,
  normalizeNewMoonState,
  rollShortSpeakSeatsForRound,
  setManualNewMoonEventsForRound,
  shouldTriggerNewMoonOnNight,
} from './index';
import type { NightHistoryEntry } from './types';

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('新月事件純邏輯引擎與兩大新板子驗證', () => {
  it('兩大新月板子皆存在於 boards.ts 且事件池完整無重複（41 個與 15 個）', () => {
    expect(BOARDS_BY_ID[NEW_MOON_ADVENT_BOARD_ID]).toBeDefined();
    expect(BOARDS_BY_ID[SHAITU_NEW_MOON_BOARD_ID]).toBeDefined();
    expect(isNewMoonBoard(NEW_MOON_ADVENT_BOARD_ID)).toBe(true);
    expect(isNewMoonBoard(SHAITU_NEW_MOON_BOARD_ID)).toBe(true);
    expect(isNewMoonBoard('12p-classic')).toBe(false);

    const adventPool = getNewMoonEventPool(NEW_MOON_ADVENT_BOARD_ID);
    const shaituPool = getNewMoonEventPool(SHAITU_NEW_MOON_BOARD_ID);
    expect(adventPool).toHaveLength(41);
    expect(shaituPool).toHaveLength(15);

    for (const pool of [NEW_MOON_ADVENT_EVENTS, SHAITU_NEW_MOON_EVENTS]) {
      const ids = new Set<string>();
      const names = new Set<string>();
      for (const ev of pool) {
        expect(ev.id.trim().length).toBeGreaterThan(0);
        expect(ev.name.trim().length).toBeGreaterThan(0);
        expect(ev.description.trim().length).toBeGreaterThan(0);
        expect(ids.has(ev.id)).toBe(false);
        expect(names.has(ev.name)).toBe(false);
        ids.add(ev.id);
        names.add(ev.name);
      }
    }
  });

  it('觸發節奏判定：設定 1 個僅第 1 晚觸發；設定 2 個為第 1 晚與第 2 晚各觸發 1 次', () => {
    expect(shouldTriggerNewMoonOnNight(NEW_MOON_ADVENT_BOARD_ID, 1, 1)).toBe(true);
    expect(shouldTriggerNewMoonOnNight(NEW_MOON_ADVENT_BOARD_ID, 2, 1)).toBe(false);
    expect(shouldTriggerNewMoonOnNight(NEW_MOON_ADVENT_BOARD_ID, 3, 1)).toBe(false);

    expect(shouldTriggerNewMoonOnNight(SHAITU_NEW_MOON_BOARD_ID, 1, 2)).toBe(true);
    expect(shouldTriggerNewMoonOnNight(SHAITU_NEW_MOON_BOARD_ID, 2, 2)).toBe(true);
    expect(shouldTriggerNewMoonOnNight(SHAITU_NEW_MOON_BOARD_ID, 3, 2)).toBe(false);

    expect(shouldTriggerNewMoonOnNight('12p-classic', 1, 2)).toBe(false);
  });

  it('隨機抽取：單次抽取 1 個或 2 個皆不重複，且跨輪連續抽取嚴格排除已抽事件', () => {
    const rng = createSeededRng(20261211);

    const single = drawNewMoonEvents({
      boardId: NEW_MOON_ADVENT_BOARD_ID,
      count: 1,
      round: 1,
      rng,
    });
    expect(single).toHaveLength(1);
    expect(single[0].triggeredRound).toBe(1);

    const pair = drawNewMoonEvents({
      boardId: SHAITU_NEW_MOON_BOARD_ID,
      count: 2,
      round: 1,
      rng,
    });
    expect(pair).toHaveLength(2);
    expect(pair[0].eventId).not.toBe(pair[1].eventId);

    // 模擬第一晚抽 1 個 ＋ 第二晚抽 1 個（連續多次迭代驗證絕對不重複）
    for (let trial = 0; trial < 30; trial += 1) {
      const trialRng = createSeededRng(1000 + trial);
      const r1 = applyNewMoonDrawForRound(createInitialNewMoonState(), {
        boardId: SHAITU_NEW_MOON_BOARD_ID,
        round: 1,
        count: 1,
        rng: trialRng,
      });
      const r2 = applyNewMoonDrawForRound(r1.state, {
        boardId: SHAITU_NEW_MOON_BOARD_ID,
        round: 2,
        count: 1,
        rng: trialRng,
      });
      expect(r1.drawnEvents).toHaveLength(1);
      expect(r2.drawnEvents).toHaveLength(1);
      expect(r1.drawnEvents[0].eventId).not.toBe(r2.drawnEvents[0].eventId);
      expect(r2.state.usedEventIds).toHaveLength(2);
      expect(getAllTriggeredNewMoonEvents(r2.state)).toHaveLength(2);
    }
  });

  it('重抽與手動指定事件會正確同步 recordsByRound 與 usedEventIds，且重抽必定換新事件', () => {
    const rng = createSeededRng(42);
    const first = applyNewMoonDrawForRound(createInitialNewMoonState(), {
      boardId: NEW_MOON_ADVENT_BOARD_ID,
      round: 1,
      count: 1,
      rng,
    });
    const rerolled = applyNewMoonDrawForRound(first.state, {
      boardId: NEW_MOON_ADVENT_BOARD_ID,
      round: 1,
      count: 1,
      excludeCurrentRoundOnReroll: true,
      rng,
    });
    expect(rerolled.drawnEvents).toHaveLength(1);
    expect(rerolled.drawnEvents[0].eventId).not.toBe(first.drawnEvents[0].eventId);

    const manual = setManualNewMoonEventsForRound(rerolled.state, {
      boardId: NEW_MOON_ADVENT_BOARD_ID,
      round: 1,
      eventIds: ['nm_adv_equal_power', 'nm_adv_star_track'],
    });
    expect(manual.selectedEvents).toHaveLength(2);
    expect(manual.selectedEvents.every((e) => e.isManual)).toBe(true);
    expect(manual.state.usedEventIds).toEqual(['nm_adv_equal_power', 'nm_adv_star_track']);
    // 權責對等啟用時警長投票權重自動升為 2.5 票
    expect(getEffectiveSheriffVoteWeightWithNewMoon(1.5, manual.state)).toBe(2.5);
    expect(getEffectiveSheriffVoteWeightWithNewMoon(1.5, createInitialNewMoonState())).toBe(1.5);
  });

  it('訊息事件與特殊事件輔助情報計算正確（星軌存續、三日普查、誠實筆仙、隆中對、三氣周瑜）', () => {
    const seats = createInitialSeats(12).map((seat, idx) => {
      const roles = [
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
      return {
        ...seat,
        roleId: roles[idx],
        isAlive: idx !== 0 && idx !== 4, // 1 號狼與 5 號平民出局 -> 剩 3 狼、3 民、4 神
      };
    });

    const manualAdvent = setManualNewMoonEventsForRound(createInitialNewMoonState(), {
      boardId: NEW_MOON_ADVENT_BOARD_ID,
      round: 1,
      eventIds: ['nm_adv_star_track', 'nm_adv_honest_ouija'],
    }).state;
    const manualDay3 = setManualNewMoonEventsForRound(manualAdvent, {
      boardId: NEW_MOON_ADVENT_BOARD_ID,
      round: 2,
      eventIds: ['nm_adv_wolf_count', 'nm_adv_villager_count', 'nm_adv_god_count'],
    }).state;

    const fakeNight = {
      round: 2,
      deaths: [],
      seerResult: { targetSeat: 2, faction: 'wolf' as const },
    } as unknown as NightHistoryEntry;

    const day2Insights = computeNewMoonDayInsights({
      round: 2,
      seats,
      newMoonState: manualDay3,
      latestNight: fakeNight,
    });
    expect(day2Insights.some((i) => i.text.includes('預言家目前存活'))).toBe(true);
    expect(day2Insights.some((i) => i.text.includes('預言家昨夜查驗到狼人'))).toBe(true);

    const day3Insights = computeNewMoonDayInsights({
      round: 3,
      seats,
      newMoonState: manualDay3,
      latestNight: fakeNight,
    });
    expect(day3Insights.some((i) => i.text.includes('剩餘狼人陣營 3 人'))).toBe(true);
    expect(day3Insights.some((i) => i.text.includes('剩餘平民 3 人'))).toBe(true);
    expect(day3Insights.some((i) => i.text.includes('剩餘神職 4 人'))).toBe(true);

    // 率土新月：隆中對隔日公布 ＋ 三氣周瑜隨機 3 人 21 秒發言
    const shaituState = setManualNewMoonEventsForRound(createInitialNewMoonState(), {
      boardId: SHAITU_NEW_MOON_BOARD_ID,
      round: 1,
      eventIds: ['nm_sha_longzhong', 'nm_sha_three_angers'],
    }).state;
    const shortSeats = rollShortSpeakSeatsForRound(seats, createSeededRng(7));
    expect(shortSeats).toHaveLength(3);
    expect(new Set(shortSeats).size).toBe(3);
    shaituState.shortSpeakSeatsByRound = { 2: shortSeats };

    const shaituDay2 = computeNewMoonDayInsights({
      round: 2,
      seats,
      newMoonState: shaituState,
    });
    expect(shaituDay2.some((i) => i.text.includes('剩餘狼人 3 人、神職 4 人、平民 3 人'))).toBe(true);
    expect(shaituDay2.some((i) => i.text.includes('本日限時 21 秒發言'))).toBe(true);
  });

  it('TTS 播報語音稿與狀態清洗 normalizeNewMoonState 防禦性正確', () => {
    const manual = setManualNewMoonEventsForRound(createInitialNewMoonState(), {
      boardId: NEW_MOON_ADVENT_BOARD_ID,
      round: 1,
      eventIds: ['nm_adv_radiant_legacy'],
    });
    const speech = buildNewMoonAnnouncementSpeech(manual.selectedEvents);
    expect(speech).toContain('今晚的新月事件為：光耀傳承');
    expect(speech).toContain('隨機一名平民變成守衛');

    expect(normalizeNewMoonState(null)).toEqual(createInitialNewMoonState());
    expect(normalizeNewMoonState({ recordsByRound: 'invalid' })).toEqual(createInitialNewMoonState());
    const normalized = normalizeNewMoonState(manual.state);
    expect(normalized.usedEventIds).toEqual(['nm_adv_radiant_legacy']);
  });
});
