import { isSeatEffectiveWolf } from './factionHelpers';
import type {
  CombatRuntimeState,
  ConversionRuntimeState,
  NightActionDraft,
  NightStepScript,
  PlayerSeat,
  SuperGravekeeperRuntimeState,
  ThirdPartySpecialRuntimeState,
  WolfGirlRuntimeState,
} from './types';

export type PhysicalJudgeStageKind = 'walk_around' | 'eye_confirm';

export interface PhysicalJudgeStepGuidance {
  stageKind: PhysicalJudgeStageKind;
  badgeLabel: string;
  instruction: string;
  targetSeats: number[];
  targetSummary: string | null;
}

const WALK_TIP_PATTERN = /法官走若干圈|走一圈|拍肩/;

function formatSeat2(seatNumber: number): string {
  return String(seatNumber).padStart(2, '0');
}

function uniqueSortedSeats(raw: Array<number | null | undefined>): number[] {
  return Array.from(new Set(raw.filter((n): n is number => typeof n === 'number'))).sort(
    (a, b) => a - b,
  );
}

function extractWalkTargetLabel(tip: string): string {
  const cleaned = tip.replace(/^[（(]+|[）)]+$/g, '').trim();
  const match = cleaned.match(/告知(.+?)(?:分別)?(?:是誰|有誰)/);
  if (match && match[1]) {
    return match[1].trim();
  }
  return '目標玩家';
}

/**
 * 判斷附掛於步驟 `judgeTips` 的「法官走一圈」提示應排於該步驟「之前」或「之後」：
 * - 接收者／確認型步驟（confirm_only、幸運兒行動、超級守墓人繼承者、鬼魂新娘與新郎相認）：
 *   必先走一圈拍肩通知，再叫該接收者睜眼。
 * - 種狼感染通知（掛於緊接在狼刀後的女巫／狼美人步驟前）：
 *   必先走一圈拍肩告知感染者（使其立即得知當晚失去原技能），再輪到女巫／狼美人睜眼。
 * - 賦予者步驟（超級黑市商人、典獄長）或首夜最末段轉化通知（覺醒石像鬼）：
 *   維持於該步驟之後執行走一圈。
 */
function isPreStepWalkTarget(step: NightStepScript, walkTip: string): boolean {
  if (
    step.actionType === 'confirm_only' ||
    step.actionType === 'lucky_item_action' ||
    step.actionType === 'pandora_knife' ||
    step.actionType === 'super_gravekeeper_heir_check' ||
    step.actionType === 'lunar_illusion_guess' ||
    step.stepId === 'ghost_bride_link_2'
  ) {
    return true;
  }
  if (
    walkTip.includes('感染者') &&
    (step.actionType === 'witch_action' || step.actionType === 'wolf_beauty_charm')
  ) {
    return true;
  }
  return false;
}

function buildWalkAroundStep(
  sourceStep: NightStepScript,
  walkTip: string,
  tipIndex: number,
): NightStepScript {
  const targetLabel = extractWalkTargetLabel(walkTip);
  const cleanedTip = walkTip.replace(/^[（(]+|[）)]+$/g, '').trim();
  return {
    stepId: `walk_around_${sourceStep.stepId}_${tipIndex}`,
    actorLabel: `走一圈（${targetLabel}）`,
    actorRoleIds: [],
    actionType: 'confirm_only',
    openPrompt: '全員保持閉眼，法官繞場走一圈',
    actionPrompt: `${cleanedTip}（輕拍目標肩膀通知）`,
    closePrompt: '走圈拍肩完成後，點擊下一步進入確認階段',
    judgeTips: [walkTip],
  };
}

/**
 * 實體法官專用：將板子夜間流程中附掛於 `judgeTips` 的「(法官走若干圈告知...)」
 * 自動拆分為獨立的「🚶 法官走一圈」步驟，與緊接在後的「👁️ 睜眼確認／互認」步驟明確分離。
 * 僅於實體法官模式（physical_judge）呼叫，不影響線上法官與原始板子語料。
 */
export function expandPhysicalJudgeWalkSteps(
  steps: NightStepScript[],
  _round?: number,
): NightStepScript[] {
  const expanded: NightStepScript[] = [];

  for (const step of steps) {
    // 既有步驟本身即為走圈提示（例如典獄狼的「(法官走若干圈告知兩位交易玩家是誰)」）
    if (WALK_TIP_PATTERN.test(step.actorLabel)) {
      const targetLabel = extractWalkTargetLabel(step.actorLabel);
      const cleanedLabel = step.actorLabel.replace(/^[（(]+|[）)]+$/g, '').trim();
      expanded.push({
        ...step,
        stepId: `walk_around_${step.stepId}`,
        actorLabel: `走一圈（${targetLabel}）`,
        openPrompt: '全員保持閉眼，法官繞場走一圈',
        actionPrompt: `${cleanedLabel}（輕拍目標肩膀通知）`,
        closePrompt: '走圈拍肩完成後，點擊下一步繼續流程',
      });
      continue;
    }

    const tips = step.judgeTips ?? [];
    const walkTips = tips.filter((t) => WALK_TIP_PATTERN.test(t));
    const otherTips = tips.filter((t) => !WALK_TIP_PATTERN.test(t));

    const cleanedStep: NightStepScript =
      walkTips.length > 0
        ? {
            ...step,
            judgeTips: otherTips.length > 0 ? otherTips : undefined,
          }
        : step;

    const preWalkTips = walkTips.filter((tip) => isPreStepWalkTarget(step, tip));
    const postWalkTips = walkTips.filter((tip) => !isPreStepWalkTarget(step, tip));

    preWalkTips.forEach((tip, idx) => {
      expanded.push(buildWalkAroundStep(step, tip, idx));
    });

    expanded.push(cleanedStep);

    if (postWalkTips.length > 0) {
      postWalkTips.forEach((tip, idx) => {
        expanded.push(buildWalkAroundStep(step, tip, preWalkTips.length + idx));
      });
    }
  }

  return expanded;
}

export interface PhysicalJudgeGuidanceContext {
  round: number;
  seats: PlayerSeat[];
  draft: NightActionDraft;
  conversionState?: ConversionRuntimeState;
  thirdPartySpecialState?: ThirdPartySpecialRuntimeState;
  superGravekeeperState?: SuperGravekeeperRuntimeState;
  wolfGirlState?: WolfGirlRuntimeState;
  combatState?: CombatRuntimeState;
}

interface WalkTargetResolution {
  targetSeats: number[];
  overrideSummary?: string;
}

function resolveWalkTargets(
  text: string,
  ctx: PhysicalJudgeGuidanceContext,
): WalkTargetResolution {
  const {
    draft,
    seats,
    conversionState,
    thirdPartySpecialState,
    superGravekeeperState,
    wolfGirlState,
  } = ctx;

  if (text.includes('轉化者')) {
    const fromDraft = uniqueSortedSeats([
      ...(draft.awakenedGargoyleConvertTargets ?? []),
      draft.awakenedGargoyleConvertTarget,
    ]);
    if (fromDraft.length > 0) return { targetSeats: fromDraft };
    const fromState = uniqueSortedSeats([
      ...(conversionState?.awakenedGargoyleConvertedSeats ?? []),
      conversionState?.awakenedGargoyleConvertedSeat,
    ]);
    if (fromState.length > 0) return { targetSeats: fromState };
    return {
      targetSeats: uniqueSortedSeats(
        seats.filter((s) => s.statuses.convertedByAwakenedGargoyle).map((s) => s.seatNumber),
      ),
    };
  }

  if (text.includes('情侶')) {
    return {
      targetSeats: uniqueSortedSeats([
        draft.cupidLoversPair?.[0],
        draft.cupidLoversPair?.[1],
        conversionState?.cupidLovers?.[0],
        conversionState?.cupidLovers?.[1],
      ]),
    };
  }

  if (text.includes('新郎')) {
    return {
      targetSeats: uniqueSortedSeats([
        draft.ghostBrideGroomTarget,
        conversionState?.ghostBrideGroomSeat,
      ]),
    };
  }

  if (text.includes('證婚人')) {
    return {
      targetSeats: uniqueSortedSeats([
        draft.ghostBrideWitnessTarget,
        conversionState?.ghostBrideWitnessSeat,
      ]),
    };
  }

  if (text.includes('感染者')) {
    const zombieNew = uniqueSortedSeats(draft.zombieInfectTargets ?? []);
    if (zombieNew.length > 0) return { targetSeats: zombieNew };
    return { targetSeats: uniqueSortedSeats([draft.seedWolfInfectTarget]) };
  }

  if (text.includes('幻境')) {
    if (ctx.round >= 2 && draft.lunarSeerCheckTarget != null) {
      const checkedSeat = seats.find(
        (s) => s.seatNumber === draft.lunarSeerCheckTarget && s.isAlive,
      );
      if (checkedSeat && isSeatEffectiveWolf(checkedSeat, { conversionState, thirdPartySpecialState })) {
        return { targetSeats: [checkedSeat.seatNumber] };
      }
    }
    return {
      targetSeats: [],
      overrideSummary: '今晚月神預言家未查驗到狼人：照常走圈即可（無需拍肩）',
    };
  }

  if (text.includes('獲贈者')) {
    return {
      targetSeats: uniqueSortedSeats([draft.pandoraGiftTarget]),
    };
  }

  if (text.includes('幸運兒')) {
    // 奇蹟商人／黑市商人：若選中狼人，依規則不拍肩、不告知、不發道具（商人次日死亡）
    const singleMerchantTarget = draft.miracleMerchantTarget ?? draft.blackMarketTarget ?? null;
    if (singleMerchantTarget != null) {
      const targetSeatObj = seats.find((s) => s.seatNumber === singleMerchantTarget);
      if (targetSeatObj && isSeatEffectiveWolf(targetSeatObj, { conversionState, thirdPartySpecialState })) {
        return {
          targetSeats: [],
          overrideSummary: `目標 ${formatSeat2(singleMerchantTarget)} 號為狼人：照常走圈但不拍肩、不發道具（商人次日死亡）`,
        };
      }
      return { targetSeats: [singleMerchantTarget] };
    }

    const sbm = draft.superBlackMarketTargets;
    return {
      targetSeats: uniqueSortedSeats([
        sbm?.seer_check,
        sbm?.witch_poison,
        sbm?.hunter_gun,
        thirdPartySpecialState?.miracleLuckySeat,
        thirdPartySpecialState?.blackMarketLuckySeat,
        ...(thirdPartySpecialState?.superBlackMarketGifts.map((g) => g.seat) ?? []),
      ]),
    };
  }

  if (text.includes('協助者')) {
    return { targetSeats: uniqueSortedSeats(draft.awakenedWitchHelpers ?? []) };
  }

  if (text.includes('狂熱粉')) {
    return {
      targetSeats: uniqueSortedSeats([
        draft.jackRipperFanaticTarget,
        conversionState?.jackRipperFanaticSeat,
      ]),
    };
  }

  if (text.includes('交易玩家')) {
    return {
      targetSeats: uniqueSortedSeats([
        draft.wardenTradePair?.[0],
        draft.wardenTradePair?.[1],
      ]),
    };
  }

  if (text.includes('被表白者')) {
    return {
      targetSeats: uniqueSortedSeats([
        draft.wolfGirlConfessTarget,
        wolfGirlState?.confessedSeat,
      ]),
    };
  }

  if (text.includes('繼承者')) {
    // 同時支援「通靈者繼承者（draft.mediumHeirSeat）」與「超級守墓人繼承者（draft.superGravekeeperHeirTarget）」
    if (draft.mediumHeirSeat != null) {
      return { targetSeats: [draft.mediumHeirSeat] };
    }
    const latestMediumHeir = thirdPartySpecialState?.mediumInheritedHeirs.find(
      (h) => h.receivedRound === ctx.round,
    );
    if (latestMediumHeir) {
      return { targetSeats: [latestMediumHeir.heirSeat] };
    }
    if (superGravekeeperState?.heirInherited && superGravekeeperState.heirSeat != null) {
      return { targetSeats: [superGravekeeperState.heirSeat] };
    }
    if (superGravekeeperState && !superGravekeeperState.heirInherited) {
      return {
        targetSeats: [],
        overrideSummary: '超級守墓人尚未出局（尚未觸發繼承），空走一圈不拍肩即可',
      };
    }
    return {
      targetSeats: uniqueSortedSeats([
        draft.superGravekeeperHeirTarget,
      ]),
    };
  }

  return { targetSeats: [] };
}

function resolveEyeConfirmTargets(
  step: NightStepScript,
  ctx: PhysicalJudgeGuidanceContext,
): number[] {
  const {
    draft,
    seats,
    conversionState,
    thirdPartySpecialState,
    superGravekeeperState,
    wolfGirlState,
  } = ctx;
  const label = step.actorLabel;

  if (label.includes('轉化者')) {
    const list = uniqueSortedSeats([
      ...(conversionState?.awakenedGargoyleConvertedSeats ?? []),
      conversionState?.awakenedGargoyleConvertedSeat,
      ...(draft.awakenedGargoyleConvertTargets ?? []),
      draft.awakenedGargoyleConvertTarget,
      ...seats.filter((s) => s.statuses.convertedByAwakenedGargoyle).map((s) => s.seatNumber),
    ]);
    if (label.includes('A')) return list[0] != null ? [list[0]] : [];
    if (label.includes('B')) return list[1] != null ? [list[1]] : [];
    return list;
  }

  if (label.includes('情侶')) {
    return uniqueSortedSeats([
      draft.cupidLoversPair?.[0],
      draft.cupidLoversPair?.[1],
      conversionState?.cupidLovers?.[0],
      conversionState?.cupidLovers?.[1],
    ]);
  }

  if (label.includes('所有感染者')) {
    return uniqueSortedSeats([
      ...(conversionState?.zombieInfectedSeats ?? []),
      ...(draft.zombieInfectTargets ?? []),
      ...seats.filter((s) => s.statuses.infectedByZombie).map((s) => s.seatNumber),
    ]);
  }

  if (label.includes('證婚人')) {
    return uniqueSortedSeats([
      draft.ghostBrideWitnessTarget,
      conversionState?.ghostBrideWitnessSeat,
    ]);
  }

  if (label.includes('鬼魂新娘和新郎')) {
    const brideSeat = seats.find((s) => s.roleId === 'ghost_bride')?.seatNumber;
    return uniqueSortedSeats([
      brideSeat,
      draft.ghostBrideGroomTarget,
      conversionState?.ghostBrideGroomSeat,
    ]);
  }

  if (label.includes('狂熱粉')) {
    const jackSeat = seats.find(
      (s) => s.secondRoleId === 'jack_the_ripper' || s.roleId === 'jack_the_ripper',
    )?.seatNumber;
    return uniqueSortedSeats([
      jackSeat,
      draft.jackRipperFanaticTarget,
      conversionState?.jackRipperFanaticSeat,
    ]);
  }

  if (label.includes('交易的兩位玩家')) {
    return uniqueSortedSeats([draft.wardenTradePair?.[0], draft.wardenTradePair?.[1]]);
  }

  if (label.includes('第一位交易玩家')) {
    return draft.wardenTradePair?.[0] != null ? [draft.wardenTradePair[0]] : [];
  }

  if (label.includes('第二位交易玩家')) {
    return draft.wardenTradePair?.[1] != null ? [draft.wardenTradePair[1]] : [];
  }

  if (label.includes('協助者')) {
    return uniqueSortedSeats(draft.awakenedWitchHelpers ?? []);
  }

  if (label.includes('被表白者')) {
    return uniqueSortedSeats([draft.wolfGirlConfessTarget, wolfGirlState?.confessedSeat]);
  }

  if (label.includes('獲贈者')) {
    if (draft.pandoraGiftTarget != null) {
      return [draft.pandoraGiftTarget];
    }
    const lastEntry =
      thirdPartySpecialState?.pandoraGiftHistory[
        thirdPartySpecialState.pandoraGiftHistory.length - 1
      ];
    return lastEntry ? [lastEntry.seat] : [];
  }

  if (label.includes('幸運兒')) {
    if (label.includes('查驗')) {
      const seat =
        thirdPartySpecialState?.superBlackMarketGifts.find((g) => g.item === 'seer_check')?.seat ??
        draft.superBlackMarketTargets?.seer_check;
      return seat != null ? [seat] : [];
    }
    if (label.includes('毒藥')) {
      const seat =
        thirdPartySpecialState?.superBlackMarketGifts.find((g) => g.item === 'witch_poison')?.seat ??
        draft.superBlackMarketTargets?.witch_poison;
      return seat != null ? [seat] : [];
    }
    if (label.includes('獵槍')) {
      const seat =
        thirdPartySpecialState?.superBlackMarketGifts.find((g) => g.item === 'hunter_gun')?.seat ??
        draft.superBlackMarketTargets?.hunter_gun;
      return seat != null ? [seat] : [];
    }
    const miracleTarget =
      thirdPartySpecialState?.miracleLuckySeat ?? draft.miracleMerchantTarget ?? null;
    const blackMarketTarget =
      thirdPartySpecialState?.blackMarketLuckySeat ?? draft.blackMarketTarget ?? null;
    const target = miracleTarget ?? blackMarketTarget;
    if (target != null) {
      const seatObj = seats.find((s) => s.seatNumber === target);
      if (seatObj && isSeatEffectiveWolf(seatObj, { conversionState, thirdPartySpecialState })) {
        return [];
      }
      return [target];
    }
    return [];
  }

  if (label.includes('繼承者')) {
    if (step.actionType === 'super_gravekeeper_heir_check') {
      return uniqueSortedSeats([
        superGravekeeperState?.heirSeat,
        draft.superGravekeeperHeirTarget,
      ]);
    }
    if (draft.mediumHeirSeat != null) {
      return [draft.mediumHeirSeat];
    }
    return uniqueSortedSeats(
      (thirdPartySpecialState?.mediumInheritedHeirs ?? []).map((h) => h.heirSeat),
    );
  }

  if (step.actionPrompt.includes('狼兄、狼弟') || label.includes('狼兄')) {
    return uniqueSortedSeats(
      seats
        .filter((s) => s.roleId === 'wolf_brother' || s.roleId === 'wolf_younger_brother')
        .map((s) => s.seatNumber),
    );
  }

  if (step.actionPrompt.includes('雙子') || label.includes('雙子')) {
    return uniqueSortedSeats(
      seats.filter((s) => s.roleId === 'twins').map((s) => s.seatNumber),
    );
  }

  return [];
}

/**
 * 實體法官模式：回傳當前步驟屬於「🚶 法官走一圈階段」或「👁️ 睜眼確認／互認階段」之指引與目標座號。
 */
export function getPhysicalJudgeStepGuidance(
  step: NightStepScript,
  ctx: PhysicalJudgeGuidanceContext,
): PhysicalJudgeStepGuidance | null {
  const isWalkStep =
    step.stepId.startsWith('walk_around_') ||
    WALK_TIP_PATTERN.test(step.actorLabel) ||
    step.openPrompt.includes('法官繞場走一圈');

  if (isWalkStep) {
    const combinedText = `${step.actorLabel} ${step.actionPrompt} ${(step.judgeTips ?? []).join(' ')}`;
    const resolved = resolveWalkTargets(combinedText, ctx);
    const targetSeats = resolved.targetSeats;
    const targetSummary =
      resolved.overrideSummary ??
      (targetSeats.length > 0
        ? `請走一圈拍肩告知：${targetSeats.map((n) => `${formatSeat2(n)} 號`).join('、')}`
        : '本晚未指定走圈目標（或無新增對象），可直接進入下一步');
    return {
      stageKind: 'walk_around',
      badgeLabel: '🚶 法官走一圈階段',
      instruction: step.actionPrompt,
      targetSeats,
      targetSummary,
    };
  }

  const isMutualRecognition =
    step.actionPrompt.includes('請相認') ||
    step.actionPrompt.includes('請確認彼此') ||
    step.actorLabel.includes('情侶') ||
    step.actorLabel.includes('雙子') ||
    step.actorLabel.includes('狼兄') ||
    step.actorLabel.includes('狂熱粉') ||
    step.actorLabel.includes('鬼魂新娘和新郎') ||
    step.actorLabel.includes('交易的兩位玩家');

  const isEyeConfirm =
    isMutualRecognition ||
    step.actorLabel.includes('轉化者') ||
    step.actorLabel.includes('所有感染者') ||
    step.actorLabel.includes('證婚人') ||
    step.actorLabel.includes('協助者') ||
    step.actorLabel.includes('被表白者') ||
    step.actorLabel.includes('獲贈者') ||
    step.actorLabel.includes('繼承者') ||
    step.actorLabel.includes('交易玩家') ||
    step.actorLabel.includes('幸運兒') ||
    step.stepId === 'awakened_gargoyle_team_confirm';

  if (isEyeConfirm) {
    const targetSeats = resolveEyeConfirmTargets(step, ctx);
    const badgeLabel = isMutualRecognition ? '👁️ 睜眼互認階段' : '👁️ 睜眼確認階段';
    const targetSummary =
      targetSeats.length > 0
        ? `睜眼對象：${targetSeats.map((n) => `${formatSeat2(n)} 號`).join('、')}`
        : null;
    return {
      stageKind: 'eye_confirm',
      badgeLabel,
      instruction: step.actionPrompt,
      targetSeats,
      targetSummary,
    };
  }

  return null;
}
