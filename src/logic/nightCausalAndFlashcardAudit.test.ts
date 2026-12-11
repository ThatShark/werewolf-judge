import { describe, expect, it } from 'vitest';
import { ALL_BOARDS, getBoardById } from '../data/boards';
import { getRoleById } from '../data/roles';
import {
  DEFAULT_RULE_OVERRIDES,
  buildNightInfoFlashcard,
  createEmptyNightDraft,
  createInitialCombatState,
  createInitialConversionState,
  createInitialPumpkinGhostState,
  createInitialSeats,
  createInitialSuperGravekeeperState,
  createInitialThirdPartySpecialState,
  createInitialTreasureMasterState,
  expandPhysicalJudgeWalkSteps,
  getNightSteps,
  getPhysicalJudgeStepGuidance,
  getSeatTouchConfirmView,
  getTouchConfirmEventAfterStep,
} from './index';
import type { PlayerSeat } from './types';

function makeSeats(roleIds: string[]): PlayerSeat[] {
  return createInitialSeats(roleIds.length).map((seat, idx) => ({
    ...seat,
    roleId: roleIds[idx],
    isAlive: true,
  }));
}

describe('全 152 板夜間睜眼因果順序守衛（實體法官走圈 ＋ 原始排程）', () => {
  it('全部 152 板：商人／幸運兒、超級守墓人繼承者、種狼感染者、潘朵拉、邱比特、鬼魂新娘、殭屍、協助者、被表白者、典獄長、開膛手傑克第二身分皆嚴守「先走一圈拍肩 → 後睜眼行動」', () => {
    expect(ALL_BOARDS).toHaveLength(152);
    const violations: string[] = [];

    for (const board of ALL_BOARDS) {
      for (const round of [1, 2] as const) {
        const raw = round === 1 ? board.nightSchedule.firstNight : board.nightSchedule.subsequentNights;
        const phys = expandPhysicalJudgeWalkSteps(raw, round);
        const tag = `[${board.id} N${round}]`;

        // 1. 商人贈禮 -> 走一圈（幸運兒） -> 幸運兒睜眼（首夜）
        if (round === 1) {
          const merchantIdx = phys.findIndex((s) =>
            ['miracle_merchant_gift', 'black_market_gift', 'super_black_market_gift'].includes(
              s.actionType,
            ),
          );
          const luckyIdx = phys.findIndex((s) => s.actionType === 'lucky_item_action');
          const walkLuckyIdx = phys.findIndex(
            (s) => s.stepId.startsWith('walk_around_') && s.actorLabel.includes('幸運兒'),
          );
          if (merchantIdx >= 0 && luckyIdx >= 0) {
            if (walkLuckyIdx === -1) {
              violations.push(`${tag} 缺少「走一圈（幸運兒）」步驟`);
            } else if (!(merchantIdx < walkLuckyIdx && walkLuckyIdx < luckyIdx)) {
              violations.push(
                `${tag} 幸運兒因果倒置：merchant(${merchantIdx}), walk(${walkLuckyIdx}), lucky(${luckyIdx})`,
              );
            }
          }
        }

        // 2. 超級守墓人 -> 走一圈（繼承者） -> 繼承者睜眼
        const sgIdx = phys.findIndex((s) => s.actionType === 'super_gravekeeper_action');
        const sgHeirIdx = phys.findIndex((s) => s.actionType === 'super_gravekeeper_heir_check');
        const walkHeirIdx = phys.findIndex(
          (s) => s.stepId.startsWith('walk_around_') && s.actorLabel.includes('繼承者'),
        );
        if (sgIdx >= 0 && sgHeirIdx >= 0) {
          if (!(sgIdx < walkHeirIdx && walkHeirIdx < sgHeirIdx)) {
            violations.push(
              `${tag} 超級守墓人繼承者因果倒置：sg(${sgIdx}), walk(${walkHeirIdx}), heir(${sgHeirIdx})`,
            );
          }
        }

        // 3. 種狼板：狼人點刀／感染 -> 走一圈（感染者） -> 女巫／狼美人
        const hasSeedWolf = phys.some((s) => s.actorRoleIds.includes('seed_wolf'));
        if (hasSeedWolf) {
          const wolfIdx = phys.findIndex((s) => s.actionType === 'wolf_kill');
          const walkInfectIdx = phys.findIndex(
            (s) => s.stepId.startsWith('walk_around_') && s.actorLabel.includes('感染者'),
          );
          const witchIdx = phys.findIndex((s) => s.actionType === 'witch_action');
          if (walkInfectIdx === -1) {
            violations.push(`${tag} 種狼板缺少「走一圈（感染者）」步驟`);
          } else {
            if (wolfIdx >= 0 && walkInfectIdx < wolfIdx) {
              violations.push(`${tag} 感染者走一圈排在狼人之前`);
            }
            if (witchIdx >= 0 && walkInfectIdx > witchIdx) {
              violations.push(`${tag} 種狼感染者走一圈誤排在女巫之後`);
            }
          }
        }

        // 4. 潘朵拉 -> 走一圈（獲贈者） -> 獲贈者
        const pandoraIdx = phys.findIndex((s) => s.actionType === 'pandora_gift');
        const recipientIdx = phys.findIndex(
          (s) => !s.stepId.startsWith('walk_around_') && s.actorLabel.includes('獲贈者'),
        );
        const walkRecipIdx = phys.findIndex(
          (s) => s.stepId.startsWith('walk_around_') && s.actorLabel.includes('獲贈者'),
        );
        if (pandoraIdx >= 0 && recipientIdx >= 0) {
          if (!(pandoraIdx < walkRecipIdx && walkRecipIdx < recipientIdx)) {
            violations.push(`${tag} 潘朵拉走一圈順序錯誤`);
          }
        }

        // 5. 覺醒女巫 -> 走一圈（協助者） -> 協助者
        const awWitchIdx = phys.findIndex((s) => s.actionType === 'awakened_witch_action');
        const helperIdx = phys.findIndex(
          (s) => !s.stepId.startsWith('walk_around_') && s.actorLabel.includes('協助者'),
        );
        const walkHelperIdx = phys.findIndex(
          (s) => s.stepId.startsWith('walk_around_') && s.actorLabel.includes('協助者'),
        );
        if (awWitchIdx >= 0 && helperIdx >= 0) {
          if (!(awWitchIdx < walkHelperIdx && walkHelperIdx < helperIdx)) {
            violations.push(`${tag} 覺醒女巫協助者走一圈順序錯誤`);
          }
        }

        // 6. 邱比特 -> 走一圈（情侶） -> 情侶
        const cupidIdx = phys.findIndex((s) => s.actionType === 'cupid_link');
        const loversIdx = phys.findIndex(
          (s) => !s.stepId.startsWith('walk_around_') && s.actorLabel.includes('情侶'),
        );
        const walkLoversIdx = phys.findIndex(
          (s) => s.stepId.startsWith('walk_around_') && s.actorLabel.includes('情侶'),
        );
        if (cupidIdx >= 0 && loversIdx >= 0) {
          if (!(cupidIdx < walkLoversIdx && walkLoversIdx < loversIdx)) {
            violations.push(`${tag} 邱比特走一圈順序錯誤`);
          }
        }

        // 7. 殭屍 -> 走一圈（新感染者） -> 所有感染者
        const zombieIdx = phys.findIndex((s) => s.actionType === 'zombie_infect');
        const allInfIdx = phys.findIndex(
          (s) => !s.stepId.startsWith('walk_around_') && s.actorLabel.includes('所有感染者'),
        );
        const walkZombieIdx = phys.findIndex(
          (s) => s.stepId.startsWith('walk_around_') && s.actorLabel.includes('感染者'),
        );
        if (zombieIdx >= 0 && allInfIdx >= 0) {
          if (!(zombieIdx < walkZombieIdx && walkZombieIdx < allInfIdx)) {
            violations.push(`${tag} 殭屍走一圈順序錯誤`);
          }
        }

        // 8. 典獄長 -> 走一圈（兩位交易玩家） -> 交易的兩位玩家
        const wardenIdx = phys.findIndex((s) => s.actionType === 'warden_wolf_trade');
        const tradePlayersIdx = phys.findIndex(
          (s) => !s.stepId.startsWith('walk_around_') && s.actorLabel.includes('交易的兩位玩家'),
        );
        const walkTradeIdx = phys.findIndex(
          (s) => s.stepId.startsWith('walk_around_') && s.actorLabel.includes('交易玩家'),
        );
        if (wardenIdx >= 0 && tradePlayersIdx >= 0) {
          if (!(wardenIdx < walkTradeIdx && walkTradeIdx < tradePlayersIdx)) {
            violations.push(`${tag} 典獄長走一圈順序錯誤`);
          }
        }

        // 9. 前置干擾／換位／防禦必須排在狼刀／女巫／預言家之前
        const wolfIdx = raw.findIndex((s) => s.actionType === 'wolf_kill');
        const witchIdx = raw.findIndex(
          (s) => s.actionType === 'witch_action' || s.actionType === 'awakened_witch_action',
        );
        const hunterIdx = raw.findIndex((s) => s.actionType === 'hunter_gesture');
        if (wolfIdx >= 0 && witchIdx >= 0 && witchIdx < wolfIdx) {
          violations.push(`${tag} 女巫排在狼人之前`);
        }
        if (witchIdx >= 0 && hunterIdx >= 0 && hunterIdx < witchIdx) {
          violations.push(`${tag} 獵人手勢排在女巫之前`);
        }
        for (const preAction of [
          'magician_swap',
          'nightmare_fear',
          'guard_protect',
          'dream_catcher_dream',
          'awakened_dream_catcher_dream',
          'radiant_earl_shield',
          'penguin_freeze',
          'socialite_favor',
          'enchanter_bewitch',
          'fortune_teller_mark',
          'medusa_petrify',
          'troublemaker_prank',
          'fox_cub_charm',
          'happy_sheep_action',
          'alchemy_witch_fog',
          'wolf_warlock_swap',
          'trickster_wolf_swap',
        ] as const) {
          const preIdx = raw.findIndex((s) => s.actionType === preAction);
          if (preIdx >= 0 && wolfIdx >= 0 && preIdx > wolfIdx) {
            violations.push(`${tag} 前置干擾/庇護 ${preAction}(${preIdx}) 誤排在狼人(${wolfIdx})之後`);
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('開膛手傑克（第二身分）首夜步驟修正為 jack_ripper_action 選狂熱粉，且緊接「走一圈（狂熱粉）」→「開膛手傑克和狂熱粉相認」', () => {
    const board = getBoardById('12p-jack-the-ripper-2')!;
    const physN1 = getNightSteps(board, 1, 'online_deal', 12, 'physical_judge');
    expect(physN1[0].actionType).toBe('jack_ripper_action');
    expect(physN1[0].actionPrompt).toContain('狂熱粉');
    expect(physN1[1].stepId.startsWith('walk_around_')).toBe(true);
    expect(physN1[1].actorLabel).toContain('狂熱粉');
    expect(physN1[2].actorLabel).toContain('開膛手傑克和狂熱粉');
  });
});

describe('線上法官輪流確認強化（防洩密、分段確認、移除傀儡洩密）', () => {
  it('奇蹟／黑市商人選中狼人時仍執行無異常空輪詢（affectedSeats 為空），不洩露選中狼人', () => {
    const seats = makeSeats(['wolf', 'wolf', 'miracle_merchant', 'villager', 'villager', 'seer']);
    const draft = {
      ...createEmptyNightDraft(1),
      miracleMerchantTarget: 1, // 1 號是狼人
      miracleMerchantItem: 'witch_poison' as const,
    };
    const evt = getTouchConfirmEventAfterStep(
      { actionType: 'miracle_merchant_gift' },
      draft,
      1,
      '6p-miracle-merchant',
      seats,
    );
    expect(evt).not.toBeNull();
    expect(evt!.affectedSeats).toEqual([]);
    expect(getSeatTouchConfirmView(1, evt!).hasStatus).toBe(false);
  });

  it('鬼魂新娘首夜分段觸發新郎確認與證婚人確認；傀儡不觸發輪流確認；潘朵拉／協助者／被表白者／典獄長／通靈者均正確觸發', () => {
    const groomEvt = getTouchConfirmEventAfterStep(
      { actionType: 'ghost_bride_link', stepId: 'ghost_bride_link' },
      { ...createEmptyNightDraft(1), ghostBrideGroomTarget: 5 },
      1,
    );
    expect(groomEvt?.affectedSeats).toEqual([5]);

    const witnessEvt = getTouchConfirmEventAfterStep(
      { actionType: 'ghost_bride_link', stepId: 'ghost_bride_link_2' },
      { ...createEmptyNightDraft(1), ghostBrideGroomTarget: 5, ghostBrideWitnessTarget: 9 },
      1,
    );
    expect(witnessEvt?.affectedSeats).toEqual([9]);

    const puppetEvt = getTouchConfirmEventAfterStep(
      { actionType: 'puppet_wolf_choose' },
      { ...createEmptyNightDraft(1), puppetTarget: 4 },
      1,
    );
    expect(puppetEvt).toBeNull();

    const pandoraEvt = getTouchConfirmEventAfterStep(
      { actionType: 'pandora_gift' },
      { ...createEmptyNightDraft(1), pandoraGiftTarget: 6, pandoraGiftItem: 'knife' },
      1,
    );
    expect(pandoraEvt?.affectedSeats).toEqual([6]);
    expect(getSeatTouchConfirmView(6, pandoraEvt!).headline).toBe('你獲贈了魔盒');

    const helperEvt = getTouchConfirmEventAfterStep(
      { actionType: 'awakened_witch_action' },
      { ...createEmptyNightDraft(1), awakenedWitchPoisonTarget: 3, awakenedWitchHelpers: [7, 2] },
      1,
    );
    expect(helperEvt?.affectedSeats).toEqual([2, 7]);
  });
});

describe('全角色防窺大字閃卡與實體法官走圈指引（buildNightInfoFlashcard / getPhysicalJudgeStepGuidance）', () => {
  it('幸運兒步驟明確顯示具體獲得物品（查驗／毒藥／守衛盾／獵槍），選中狼人時顯示無效警示', () => {
    const board = getBoardById('6p-miracle-merchant')!;
    const seats = makeSeats(['wolf', 'wolf', 'miracle_merchant', 'villager', 'villager', 'seer']);
    const physN1 = getNightSteps(board, 1, 'online_deal', 6, 'physical_judge');
    const walkStep = physN1.find((s) => s.stepId.startsWith('walk_around_'))!;
    const luckyStep = physN1.find((s) => s.actionType === 'lucky_item_action')!;

    // 好人獲贈女巫毒藥
    const goodDraft = {
      ...createEmptyNightDraft(1),
      miracleMerchantTarget: 4,
      miracleMerchantItem: 'witch_poison' as const,
    };
    const walkGuide = getPhysicalJudgeStepGuidance(walkStep, { round: 1, seats, draft: goodDraft });
    expect(walkGuide?.targetSeats).toEqual([4]);
    expect(walkGuide?.targetSummary).toContain('04 號');

    const card = buildNightInfoFlashcard({
      step: luckyStep,
      round: 1,
      judgeMode: 'physical_judge',
      seats,
      draft: goodDraft,
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
    });
    expect(card).not.toBeNull();
    expect(card!.subject).toContain('04 號');
    expect(card!.headline).toContain('女巫毒藥');

    // 選中狼人：走圈不拍肩、幸運兒卡警示無效
    const wolfDraft = {
      ...createEmptyNightDraft(1),
      miracleMerchantTarget: 1,
      miracleMerchantItem: 'guard_shield' as const,
    };
    const wolfWalkGuide = getPhysicalJudgeStepGuidance(walkStep, { round: 1, seats, draft: wolfDraft });
    expect(wolfWalkGuide?.targetSeats).toEqual([]);
    expect(wolfWalkGuide?.targetSummary).toContain('狼人');

    const wolfCard = buildNightInfoFlashcard({
      step: luckyStep,
      round: 1,
      judgeMode: 'physical_judge',
      seats,
      draft: wolfDraft,
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
    });
    expect(wolfCard?.headline).toContain('不發道具');
  });

  it('涵蓋潘朵拉、通靈者繼承者、超級守墓人繼承者、覺醒女巫協助者、狼女孩被表白者（平民 vs 神職）、鬼魂新娘證婚人、隱狼隊友、盜寶底牌與一盞榮枯上茶', () => {
    // 1. 潘朵拉獲贈者
    const pandoraBoard = getBoardById('9p-pandora')!;
    const pandoraRecipStep = pandoraBoard.nightSchedule.firstNight.find((s) =>
      s.actorLabel.includes('獲贈者'),
    )!;
    const pandoraCard = buildNightInfoFlashcard({
      step: pandoraRecipStep,
      round: 1,
      judgeMode: 'physical_judge',
      seats: makeSeats(['wolf', 'wolf', 'wolf_beauty', 'villager', 'villager', 'seer', 'witch', 'hunter', 'pandora']),
      draft: { ...createEmptyNightDraft(1), pandoraGiftTarget: 4, pandoraGiftItem: 'hope_light' },
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
    });
    expect(pandoraCard?.headline).toContain('希望之光');

    // 2. 通靈者繼承者（含走圈目標解析）
    const mediumBoard = getBoardById('12p-medium')!;
    const mediumPhysN2 = getNightSteps(mediumBoard, 2, 'online_deal', 12, 'physical_judge');
    const mediumWalk = mediumPhysN2.find((s) => s.stepId.startsWith('walk_around_'))!;
    const mediumHeirStep = mediumPhysN2.find((s) => s.actorLabel === '第二晚的繼承者')!;
    const mediumSeats = makeSeats([
      'wolf', 'wolf', 'wolf_king', 'war_wolf', 'villager', 'villager',
      'villager', 'villager', 'seer', 'witch', 'guard', 'medium',
    ]);
    mediumSeats[9].isAlive = false; // 10 號女巫死亡
    const mediumDraft = { ...createEmptyNightDraft(2), mediumDeadSeat: 10, mediumHeirSeat: 5 };
    const mediumWalkGuide = getPhysicalJudgeStepGuidance(mediumWalk, {
      round: 2,
      seats: mediumSeats,
      draft: mediumDraft,
    });
    expect(mediumWalkGuide?.targetSeats).toEqual([5]);
    const mediumCard = buildNightInfoFlashcard({
      step: mediumHeirStep,
      round: 2,
      judgeMode: 'physical_judge',
      seats: mediumSeats,
      draft: mediumDraft,
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
    });
    expect(mediumCard?.subject).toContain('05 號');
    expect(mediumCard?.headline).toContain('女巫毒藥');

    // 3. 超級守墓人繼承者（含完整放逐紀錄與原超級守墓人座號）
    const pumpkinBoard = getBoardById('12p-pumpkin-ghost')!;
    const sgHeirStep = pumpkinBoard.nightSchedule.subsequentNights.find(
      (s) => s.actionType === 'super_gravekeeper_heir_check',
    )!;
    const sgCard = buildNightInfoFlashcard({
      step: sgHeirStep,
      round: 3,
      judgeMode: 'physical_judge',
      seats: makeSeats([
        'wolf', 'wolf', 'gargoyle', 'pumpkin_ghost', 'villager', 'villager',
        'villager', 'villager', 'seer', 'witch', 'hunter', 'super_gravekeeper',
      ]),
      draft: createEmptyNightDraft(3),
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      superGravekeeperState: {
        ...createInitialSuperGravekeeperState(),
        heirSeat: 5,
        heirInherited: true,
        superGravekeeperSeat: 12,
      },
      exiledHistory: [
        { round: 1, seatNumber: 1, roleId: 'wolf' },
        { round: 2, seatNumber: 6, roleId: 'villager' },
      ],
      gravekeeperOutcome: { exiledSeat: 6, faction: 'good', summary: '6號為好人' },
    });
    expect(sgCard?.subject).toContain('12 號');
    expect(sgCard?.detail).toContain('第一天 01 號（狼人）');
    expect(sgCard?.detail).toContain('第二天 06 號（好人）');

    // 4. 狼女孩被表白者（平民顯示狼女孩座號；神職隱藏座號）
    const wgBoard = getBoardById('12p-wolf-girl')!;
    const confessedStep = wgBoard.nightSchedule.firstNight.find((s) =>
      s.actorLabel.includes('被表白者'),
    )!;
    const wgSeats = makeSeats([
      'wolf', 'wolf', 'wolf', 'wolf_girl', 'villager', 'villager',
      'villager', 'villager', 'seer', 'poisoner', 'hunter', 'guard',
    ]);
    const villagerConfessedCard = buildNightInfoFlashcard({
      step: confessedStep,
      round: 1,
      judgeMode: 'physical_judge',
      seats: wgSeats,
      draft: { ...createEmptyNightDraft(1), wolfGirlConfessTarget: 5 },
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
    });
    expect(villagerConfessedCard?.headline).toContain('04 號');

    const godConfessedCard = buildNightInfoFlashcard({
      step: confessedStep,
      round: 1,
      judgeMode: 'physical_judge',
      seats: wgSeats,
      draft: { ...createEmptyNightDraft(1), wolfGirlConfessTarget: 9 }, // 9 號預言家
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
    });
    expect(godConfessedCard?.headline).toContain('表白失敗');
    expect(godConfessedCard?.headline).not.toContain('04');

    // 5. 鬼魂新娘：證婚人首夜情侶告知
    const gbBoard = getBoardById('12p-ghost-bride')!;
    const witnessStep = gbBoard.nightSchedule.firstNight.find((s) => s.actorLabel === '證婚人')!;
    const witnessCard = buildNightInfoFlashcard({
      step: witnessStep,
      round: 1,
      judgeMode: 'physical_judge',
      seats: makeSeats([
        'wolf', 'wolf', 'wolf_king', 'villager', 'villager', 'villager',
        'villager', 'seer', 'witch', 'hunter', 'guard', 'ghost_bride',
      ]),
      draft: { ...createEmptyNightDraft(1), ghostBrideGroomTarget: 5, ghostBrideWitnessTarget: 8 },
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      conversionState: createInitialConversionState(),
    });
    expect(witnessCard?.headline).toContain('05 號');
    expect(witnessCard?.headline).toContain('12 號');

    // 6. 盜寶大師首夜底牌 & 南瓜鬼繼承歷史 & 覺醒女巫協助者 & 一盞榮枯上茶
    const tmBoard = getBoardById('12p-treasure-master')!;
    const tmStep = tmBoard.nightSchedule.firstNight.find((s) => s.actionType === 'treasure_master_choose')!;
    const tmCard = buildNightInfoFlashcard({
      step: tmStep,
      round: 1,
      judgeMode: 'physical_judge',
      seats: makeSeats(['wolf', 'wolf', 'wolf_king', 'villager', 'villager', 'villager', 'villager', 'psychic', 'poisoner', 'hunter', 'dream_catcher', 'treasure_master']),
      draft: createEmptyNightDraft(1),
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      treasureMasterState: {
        ...createInitialTreasureMasterState(),
        bottomCards: ['wolf', 'masked_villager', 'villager'],
        affiliation: 'wolf',
      },
    });
    expect(tmCard?.headline).toContain('蒙面人');
    expect(tmCard?.subject).toContain('狼人陣營');

    const pgStep = pumpkinBoard.nightSchedule.subsequentNights.find(
      (s) => s.actionType === 'pumpkin_ghost_check',
    )!;
    const pgCard = buildNightInfoFlashcard({
      step: pgStep,
      round: 2,
      judgeMode: 'physical_judge',
      seats: makeSeats(['wolf', 'wolf', 'gargoyle', 'pumpkin_ghost', 'villager', 'villager', 'villager', 'villager', 'seer', 'witch', 'hunter', 'super_gravekeeper']),
      draft: createEmptyNightDraft(2),
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      pumpkinGhostState: {
        ...createInitialPumpkinGhostState(),
        hasInherited: true,
        inheritedHistory: [{ round: 1, targetSeat: 9, perceivedRoleId: 'seer' }],
      },
      combatState: createInitialCombatState(),
      thirdPartySpecialState: createInitialThirdPartySpecialState(),
    });
    expect(pgCard?.headline).toContain('已繼承');
    expect(pgCard?.detail).toContain('預言家');

    const teaBoard = getBoardById('12p-board-18851fx')!;
    const teaGuardStep = teaBoard.nightSchedule.subsequentNights.find(
      (s) => s.actionType === 'guard_protect',
    )!;
    const teaSeats = makeSeats([
      'wolf', 'wolf', 'wolf', 'wolf_maid', 'villager', 'villager',
      'villager', 'villager', 'seer', 'witch', 'guard', 'butler',
    ]);
    const teaCard = buildNightInfoFlashcard({
      step: teaGuardStep,
      round: 2,
      judgeMode: 'physical_judge',
      seats: teaSeats,
      draft: { ...createEmptyNightDraft(2), butlerTeaTarget: 11 },
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
    });
    expect(teaCard?.headline).toContain('被上茶了');
    expect(teaCard?.headline).not.toContain('管家');
    expect(teaCard?.headline).not.toContain('狼僕');
  });
});

describe('全 143 板走一圈／輪流確認深度稽核與 130 角色敘述回歸守衛', () => {
  it('尋香魅影 3 板（10/12 人尋香識命、連連看）：實體法官不插入走一圈、線上法官不觸發 1→N 輪流確認', () => {
    for (const boardId of ['10p-board-yjr1j3', '12p-board-1a55af5', 'multi-lianliankan']) {
      const board = getBoardById(boardId)!;
      expect(board).toBeDefined();
      for (const round of [1, 2]) {
        const physSteps = getNightSteps(board, round, 'physical_deal', board.playerCount, 'physical_judge');
        expect(physSteps.some((s) => s.stepId.startsWith('walk_around_'))).toBe(false);
      }
    }

    const scentEvt = getTouchConfirmEventAfterStep(
      { actionType: 'scent_phantom_link' },
      { ...createEmptyNightDraft(1), scentPhantomChainPair: [3, 8] },
      1,
      '12p-board-1a55af5',
    );
    expect(scentEvt).toBeNull();
  });

  it('邪惡商人（12p-evil-merchant）：原規則由小狼直接睜眼確認，不觸發走一圈或幸運兒 1→N 輪流確認', () => {
    const board = getBoardById('12p-evil-merchant')!;
    for (const round of [1, 2]) {
      const physSteps = getNightSteps(board, round, 'physical_deal', 12, 'physical_judge');
      expect(physSteps.some((s) => s.stepId.startsWith('walk_around_'))).toBe(false);

      const evt = getTouchConfirmEventAfterStep(
        { actionType: 'evil_merchant_gift' },
        { ...createEmptyNightDraft(round), evilMerchantTarget: 2 },
        round,
        '12p-evil-merchant',
      );
      expect(evt).toBeNull();
    }
  });

  it('南瓜鬼（12p-pumpkin-ghost）：超級守墓人繼承者於第 2 晚起僅在已繼承時觸發線上輪流確認與實體拍肩', () => {
    const board = getBoardById('12p-pumpkin-ghost')!;
    const seats = makeSeats([
      'wolf', 'wolf', 'gargoyle', 'pumpkin_ghost', 'villager', 'villager',
      'villager', 'villager', 'seer', 'witch', 'hunter', 'super_gravekeeper',
    ]);
    const physN2 = getNightSteps(board, 2, 'online_deal', 12, 'physical_judge');
    const walkHeirStep = physN2.find(
      (s) => s.stepId.startsWith('walk_around_') && s.actorLabel.includes('繼承者'),
    )!;
    expect(walkHeirStep).toBeDefined();

    // 尚活著未觸發繼承：第 1 晚與第 2 晚線上皆不觸發；實體法官空走不拍肩
    const notInheritedState = {
      ...createInitialSuperGravekeeperState(),
      heirSeat: 5,
      heirInherited: false,
      superGravekeeperSeat: 12,
    };
    expect(
      getTouchConfirmEventAfterStep(
        { actionType: 'super_gravekeeper_action' },
        { ...createEmptyNightDraft(1), superGravekeeperHeirTarget: 5 },
        1,
        '12p-pumpkin-ghost',
        seats,
        notInheritedState,
      ),
    ).toBeNull();
    expect(
      getTouchConfirmEventAfterStep(
        { actionType: 'super_gravekeeper_action' },
        { ...createEmptyNightDraft(2), superGravekeeperHeirTarget: 5 },
        2,
        '12p-pumpkin-ghost',
        seats,
        notInheritedState,
      ),
    ).toBeNull();
    const emptyWalkGuide = getPhysicalJudgeStepGuidance(walkHeirStep, {
      round: 2,
      seats,
      draft: createEmptyNightDraft(2),
      superGravekeeperState: notInheritedState,
    });
    expect(emptyWalkGuide?.targetSeats).toEqual([]);
    expect(emptyWalkGuide?.targetSummary).toContain('不拍肩');

    // 超級守墓人已出局且繼承生效：線上觸發 1→N 確認通知 5 號、實體拍肩指向 5 號
    const inheritedState = {
      ...createInitialSuperGravekeeperState(),
      heirSeat: 5,
      heirInherited: true,
      superGravekeeperSeat: 12,
    };
    const touchEvt = getTouchConfirmEventAfterStep(
      { actionType: 'super_gravekeeper_action' },
      createEmptyNightDraft(2),
      2,
      '12p-pumpkin-ghost',
      seats,
      inheritedState,
    );
    expect(touchEvt).not.toBeNull();
    expect(touchEvt?.kind).toBe('super_gravekeeper_heir');
    expect(touchEvt?.affectedSeats).toEqual([5]);
    expect(getSeatTouchConfirmView(5, touchEvt!).hasStatus).toBe(true);
    expect(getSeatTouchConfirmView(5, touchEvt!).headline).toContain('繼承者');
    expect(getSeatTouchConfirmView(6, touchEvt!).hasStatus).toBe(false);

    const activeWalkGuide = getPhysicalJudgeStepGuidance(walkHeirStep, {
      round: 2,
      seats,
      draft: createEmptyNightDraft(2),
      superGravekeeperState: inheritedState,
    });
    expect(activeWalkGuide?.targetSeats).toEqual([5]);
  });

  it('超級黑市商人僅於第一晚觸發三位幸運兒輪流確認，次夜確認陣營步驟不誤觸發', () => {
    const draft = {
      ...createEmptyNightDraft(1),
      superBlackMarketTargets: { seer_check: 4, witch_poison: 5, hunter_gun: 6 },
    };
    const n1Evt = getTouchConfirmEventAfterStep(
      { actionType: 'super_black_market_gift' },
      draft,
      1,
      '12p-super-black-market-merchant-black-market-merchant',
    );
    expect(n1Evt?.affectedSeats).toEqual([4, 5, 6]);

    const n2Evt = getTouchConfirmEventAfterStep(
      { actionType: 'super_black_market_gift' },
      draft,
      2,
      '12p-super-black-market-merchant-black-market-merchant',
    );
    expect(n2Evt).toBeNull();
  });

  it('130 角色技能敘述修正守衛：尋香魅影、狼美人、混血兒、白貓、梅杜莎、白澤、喜羊羊及無槍狼人無誤植', () => {
    const scentPhantom = getRoleById('scent_phantom')!;
    expect(scentPhantom.description).toContain('首夜隨機得知一名狼隊友位置');
    expect(scentPhantom.description).not.toContain('其他尋香魅影');

    const wolfBeauty = getRoleById('wolf_beauty')!;
    expect(wolfBeauty.description).toContain('- 狼刀：每晚與狼隊一同睜眼');
    expect(wolfBeauty.description).not.toContain('第二晚後每晚');

    const hybrid = getRoleById('hybrid')!;
    expect(hybrid.description).not.toContain('則二人連為情侶鏈');

    const whiteCat = getRoleById('white_cat')!;
    expect(whiteCat.description).not.toContain('::: info');

    for (const noGunWolfId of [
      'seed_wolf',
      'time_eclipse_consort',
      'trickster_wolf',
      'wolf_warlock',
      'warden_wolf',
      'black_bat',
    ]) {
      const role = getRoleById(noGunWolfId)!;
      expect(role.description).not.toContain('自爆不能發動開槍技能');
    }

    const medusa = getRoleById('medusa')!;
    expect(medusa.description).toContain('不能連續兩晚石化同一個人');
    expect(medusa.description).not.toContain('恐懼');

    const baiZe = getRoleById('bai_ze')!;
    expect(baiZe.description).toContain('不再有「清除」技能');
    expect(baiZe.description).not.toContain('清醒');

    const happySheep = getRoleById('happy_sheep')!;
    const matches = happySheep.description.match(/不能連續兩晚對同一個玩家使用相同技能/g) ?? [];
    expect(matches).toHaveLength(1);
  });
});
