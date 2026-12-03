import type {
  ConversionRuntimeState,
  NightActionDraft,
  NightStepScript,
  PlayerSeat,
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

function isPreStepWalkTarget(step: NightStepScript): boolean {
  if (step.actionType === 'confirm_only') return true;
  if (step.stepId === 'ghost_bride_link_2') return true;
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
  round: number,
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

    if (walkTips.length > 0 && isPreStepWalkTarget(step)) {
      walkTips.forEach((tip, idx) => {
        expanded.push(buildWalkAroundStep(step, tip, idx));
      });
      expanded.push(cleanedStep);
      continue;
    }

    expanded.push(cleanedStep);

    if (walkTips.length > 0) {
      walkTips.forEach((tip, idx) => {
        expanded.push(buildWalkAroundStep(step, tip, idx));
      });
    } else if (round === 1 && step.actionType === 'scent_phantom_link') {
      expanded.push(
        buildWalkAroundStep(step, '(法官走若干圈告知被連線的兩位玩家是誰)', 0),
      );
    }
  }

  return expanded;
}

export interface PhysicalJudgeGuidanceContext {
  round: number;
  seats: PlayerSeat[];
  draft: NightActionDraft;
  conversionState?: ConversionRuntimeState;
}

function resolveWalkTargets(
  text: string,
  ctx: PhysicalJudgeGuidanceContext,
): number[] {
  const { draft, seats, conversionState } = ctx;

  if (text.includes('轉化者')) {
    const fromDraft = uniqueSortedSeats([
      ...(draft.awakenedGargoyleConvertTargets ?? []),
      draft.awakenedGargoyleConvertTarget,
    ]);
    if (fromDraft.length > 0) return fromDraft;
    const fromState = uniqueSortedSeats([
      ...(conversionState?.awakenedGargoyleConvertedSeats ?? []),
      conversionState?.awakenedGargoyleConvertedSeat,
    ]);
    if (fromState.length > 0) return fromState;
    return uniqueSortedSeats(
      seats.filter((s) => s.statuses.convertedByAwakenedGargoyle).map((s) => s.seatNumber),
    );
  }

  if (text.includes('情侶')) {
    return uniqueSortedSeats([
      draft.cupidLoversPair?.[0],
      draft.cupidLoversPair?.[1],
      conversionState?.cupidLovers?.[0],
      conversionState?.cupidLovers?.[1],
    ]);
  }

  if (text.includes('新郎')) {
    return uniqueSortedSeats([
      draft.ghostBrideGroomTarget,
      conversionState?.ghostBrideGroomSeat,
    ]);
  }

  if (text.includes('證婚人')) {
    return uniqueSortedSeats([
      draft.ghostBrideWitnessTarget,
      conversionState?.ghostBrideWitnessSeat,
    ]);
  }

  if (text.includes('感染者')) {
    const zombieNew = uniqueSortedSeats(draft.zombieInfectTargets ?? []);
    if (zombieNew.length > 0) return zombieNew;
    return uniqueSortedSeats([draft.seedWolfInfectTarget]);
  }

  if (text.includes('幸運兒') || text.includes('獲贈者')) {
    const sbm = draft.superBlackMarketTargets;
    return uniqueSortedSeats([
      draft.miracleMerchantTarget,
      draft.blackMarketTarget,
      draft.evilMerchantTarget,
      sbm?.seer_check,
      sbm?.witch_poison,
      sbm?.hunter_gun,
      draft.pandoraGiftTarget,
    ]);
  }

  if (text.includes('協助者')) {
    return uniqueSortedSeats(draft.awakenedWitchHelpers ?? []);
  }

  if (text.includes('狂熱粉')) {
    return uniqueSortedSeats([
      draft.jackRipperFanaticTarget,
      conversionState?.jackRipperFanaticSeat,
    ]);
  }

  if (text.includes('交易玩家')) {
    return uniqueSortedSeats([
      draft.wardenTradePair?.[0],
      draft.wardenTradePair?.[1],
    ]);
  }

  if (text.includes('被表白者')) {
    return uniqueSortedSeats([draft.wolfGirlConfessTarget]);
  }

  if (text.includes('繼承者')) {
    return uniqueSortedSeats([draft.superGravekeeperHeirTarget]);
  }

  if (text.includes('連線')) {
    return uniqueSortedSeats([
      draft.scentPhantomChainPair?.[0],
      draft.scentPhantomChainPair?.[1],
      conversionState?.scentPhantomChain?.[0],
      conversionState?.scentPhantomChain?.[1],
    ]);
  }

  return [];
}

function resolveEyeConfirmTargets(
  step: NightStepScript,
  ctx: PhysicalJudgeGuidanceContext,
): number[] {
  const { draft, seats, conversionState } = ctx;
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

  if (step.actionPrompt.includes('狼兄、狼弟') || label.includes('狼兄')) {
    return uniqueSortedSeats(
      seats
        .filter((s) => s.roleId === 'wolf_elder_brother' || s.roleId === 'wolf_younger_brother')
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
    const targetSeats = resolveWalkTargets(combinedText, ctx);
    const targetSummary =
      targetSeats.length > 0
        ? `請走一圈拍肩告知：${targetSeats.map((n) => `${formatSeat2(n)} 號`).join('、')}`
        : '本晚未指定走圈目標（或無新增對象），可直接進入下一步';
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
    step.actorLabel.includes('鬼魂新娘和新郎');

  const isEyeConfirm =
    isMutualRecognition ||
    step.actorLabel.includes('轉化者') ||
    step.actorLabel.includes('所有感染者') ||
    step.actorLabel.includes('證婚人') ||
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
