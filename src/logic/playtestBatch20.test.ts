import { describe, expect, it } from 'vitest';
import { getBoardById } from '../data/boards';
import { useGameStore } from '../store/gameStore';
import {
  DEFAULT_RULE_OVERRIDES,
  DEFAULT_SPEAK_DURATION_SEC,
  SHERIFF_SPEAK_DURATION_SEC,
  checkVictory,
  createEmptyNightDraft,
  createInitialMechWolfState,
  createInitialSeats,
  getNightSteps,
  getPhysicalJudgeStepGuidance,
  isSeatEffectiveWolf,
  mergeRuleOverrides,
  resolveNight,
  shouldShowActorDeadBadge,
} from './index';
import type { PlayerSeat } from './types';

function makeSeats(roleIds: string[]): PlayerSeat[] {
  return createInitialSeats(roleIds.length).map((seat, idx) => ({
    ...seat,
    roleId: roleIds[idx],
    isAlive: true,
  }));
}

describe('實戰回饋 Batch 20 修正測試（認領不誤報出局／熊咆哮時機／轉化者與傀儡同勝／投票預設／走圈雙階段）', () => {
  it('1. 實體發牌首夜認領階段或尚未認領該角色時，絕不顯示「已出局」紅色徽章', () => {
    // 尚未認領（matchingActorSeats 為空）且正在認領階段
    expect(
      shouldShowActorDeadBadge({
        isClaimStage: true,
        isPhysicalDealFirstNight: true,
        actorRoleIds: ['seer'],
        matchingActorSeats: [],
      }),
    ).toBe(false);

    // 實體發牌首夜尚未認領該角色（即使非 isClaimStage）
    expect(
      shouldShowActorDeadBadge({
        isClaimStage: false,
        isPhysicalDealFirstNight: true,
        actorRoleIds: ['witch'],
        matchingActorSeats: [],
      }),
    ).toBe(false);

    // 已認領且存活 → 不顯示
    expect(
      shouldShowActorDeadBadge({
        isClaimStage: false,
        isPhysicalDealFirstNight: false,
        actorRoleIds: ['seer'],
        matchingActorSeats: [{ isAlive: true }],
      }),
    ).toBe(false);

    // 已認領且全數已出局（次夜）→ 顯示已出局
    expect(
      shouldShowActorDeadBadge({
        isClaimStage: false,
        isPhysicalDealFirstNight: false,
        actorRoleIds: ['seer'],
        matchingActorSeats: [{ isAlive: false }],
      }),
    ).toBe(true);
  });

  it('2. 熊咆哮公布時機預設為「跟著夜晚死訊公布」，並支援切換「警前公布」與舊版持久化合併', () => {
    expect(DEFAULT_RULE_OVERRIDES.bearRoarTiming).toBe('with_death_announcement');

    const mergedDefault = mergeRuleOverrides(DEFAULT_RULE_OVERRIDES, {});
    expect(mergedDefault.bearRoarTiming).toBe('with_death_announcement');

    const mergedBeforeSheriff = mergeRuleOverrides(DEFAULT_RULE_OVERRIDES, {
      bearRoarTiming: 'before_sheriff_election',
    });
    expect(mergedBeforeSheriff.bearRoarTiming).toBe('before_sheriff_election');
  });

  it('3. 預設發言倒數統一為 90 秒（僅警長 120 秒）', () => {
    expect(DEFAULT_SPEAK_DURATION_SEC).toBe(90);
    expect(SHERIFF_SPEAK_DURATION_SEC).toBe(120);
  });

  it('4. 投票系統預設為「依候選人點票（by_candidate）」', () => {
    useGameStore.getState().dissolveRoom();
    expect(useGameStore.getState().voteInputMode).toBe('by_candidate');
  });

  it('5. 覺醒石像鬼轉化者與傀儡第一晚結束即計入狼人陣營，狼隊獲勝時一併判定為狼陣營勝方', () => {
    // 5a. 覺醒石像鬼轉化平民 → 成為狼陣營；當所有其餘平民出局時，狼隊屠民獲勝且轉化者屬於狼人陣營
    const gargoyleSeats = makeSeats([
      'awakened_gargoyle',
      'villager', // 2 號：被轉化者
      'villager', // 3 號：唯一剩餘真平民
      'seer',
      'witch',
    ]);
    const gNight1 = resolveNight({
      seats: gargoyleSeats,
      round: 1,
      draft: {
        ...createEmptyNightDraft(1),
        awakenedGargoyleConvertTarget: 2,
        wolfTarget: 3, // 殺死唯一未轉化平民 3 號 → 屠民
      },
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
    });
    expect(gNight1.seats[1].statuses.convertedByAwakenedGargoyle).toBe(true);
    expect(isSeatEffectiveWolf(gNight1.seats[1])).toBe(true);
    expect(gNight1.victory.winner).toBe('wolf');

    // 5b. 傀儡第一晚結束即歸屬狼人陣營，隨狼隊同勝
    const puppetSeats = makeSeats([
      'puppet_wolf',
      'villager', // 2 號：成為傀儡
      'villager', // 3 號：唯一剩餘真平民
      'seer',
      'witch',
    ]);
    const pNight1 = resolveNight({
      seats: puppetSeats,
      round: 1,
      draft: {
        ...createEmptyNightDraft(1),
        puppetTarget: 2,
        wolfTarget: 3,
      },
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
    });
    expect(pNight1.seats[1].statuses.isPuppetized).toBe(true);
    expect(isSeatEffectiveWolf(pNight1.seats[1])).toBe(true);
    expect(pNight1.victory.winner).toBe('wolf');

    // 額外確認 checkVictory 直接驗證：只剩 1 狼 + 1 傀儡 + 2 神（平民全滅）→ 狼勝
    const postCheck = checkVictory(pNight1.seats, DEFAULT_RULE_OVERRIDES);
    expect(postCheck.winner).toBe('wolf');
  });

  it('6. 實體法官模式自動展開「🚶 法官走一圈」與「👁️ 睜眼確認／互認」雙階段並解析拍肩目標，線上法官維持原步驟', () => {
    // 6a. 覺醒石像鬼板（首夜展開走圈告知轉化者，次夜轉化者步驟為睜眼確認）
    const gargoyleBoard = getBoardById('12p-awakened-gargoyle') ??
      getBoardById('12p-awakened-gargoyle-dream');
    if (gargoyleBoard) {
      const onlineN1 = getNightSteps(gargoyleBoard, 1, 'online_deal', 12, 'online_judge');
      const physicalN1 = getNightSteps(gargoyleBoard, 1, 'physical_deal', 12, 'physical_judge');
      const walkStep = physicalN1.find((s) => s.stepId.startsWith('walk_around_'));
      expect(walkStep).toBeDefined();
      expect(onlineN1.some((s) => s.stepId.startsWith('walk_around_'))).toBe(false);

      const guidance = getPhysicalJudgeStepGuidance(walkStep!, {
        round: 1,
        seats: createInitialSeats(12),
        draft: { ...createEmptyNightDraft(1), awakenedGargoyleConvertTarget: 4 },
      });
      expect(guidance?.stageKind).toBe('walk_around');
      expect(guidance?.badgeLabel).toBe('🚶 法官走一圈階段');
      expect(guidance?.targetSeats).toEqual([4]);
      expect(guidance?.targetSummary).toContain('04 號');

      const physicalN2 = getNightSteps(gargoyleBoard, 2, 'physical_deal', 12, 'physical_judge');
      const converterStep = physicalN2.find((s) => s.actorLabel.includes('轉化者'));
      expect(converterStep).toBeDefined();
      const eyeGuidance = getPhysicalJudgeStepGuidance(converterStep!, {
        round: 2,
        seats: createInitialSeats(12).map((s) =>
          s.seatNumber === 4
            ? { ...s, statuses: { ...s.statuses, convertedByAwakenedGargoyle: true } }
            : s,
        ),
        draft: createEmptyNightDraft(2),
      });
      expect(eyeGuidance?.stageKind).toBe('eye_confirm');
      expect(eyeGuidance?.targetSeats).toEqual([4]);
    }

    // 6b. 邱比特板（走圈告知情侶步驟必須緊鄰於情侶睜眼相認步驟之前）
    const cupidBoard = getBoardById('12p-cupid-nightmare') ?? getBoardById('12p-cupid');
    if (cupidBoard) {
      const physicalN1 = getNightSteps(cupidBoard, 1, 'physical_deal', 12, 'physical_judge');
      const walkIdx = physicalN1.findIndex((s) => s.stepId.startsWith('walk_around_'));
      const loversIdx = physicalN1.findIndex(
        (s) => !s.stepId.startsWith('walk_around_') && s.actorLabel.includes('情侶'),
      );
      expect(walkIdx).toBeGreaterThan(-1);
      expect(loversIdx).toBe(walkIdx + 1);

      const walkGuide = getPhysicalJudgeStepGuidance(physicalN1[walkIdx], {
        round: 1,
        seats: createInitialSeats(12),
        draft: { ...createEmptyNightDraft(1), cupidLoversPair: [2, 7] },
      });
      expect(walkGuide?.stageKind).toBe('walk_around');
      expect(walkGuide?.targetSeats).toEqual([2, 7]);

      const loversGuide = getPhysicalJudgeStepGuidance(physicalN1[loversIdx], {
        round: 1,
        seats: createInitialSeats(12),
        draft: { ...createEmptyNightDraft(1), cupidLoversPair: [2, 7] },
      });
      expect(loversGuide?.stageKind).toBe('eye_confirm');
      expect(loversGuide?.badgeLabel).toBe('👁️ 睜眼互認階段');
      expect(loversGuide?.targetSeats).toEqual([2, 7]);
    }
  });
});
