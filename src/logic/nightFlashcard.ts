import { getRoleById } from '../data/roles';
import { isLoneWolfRole, isSeatEffectiveWolf } from './factionHelpers';
import { formatChineseDay, formatChineseNight } from './formatters';
import { getGravekeeperFactionForRecord } from './inspectionRoles';
import {
  getChannelableSkillForRole,
  isLuckySkillAllowedOnRound,
  resolveActiveLuckyActorForNight,
} from './thirdPartySpecialRoles';
import type {
  AwakenedDreamCheckOutcome,
  CombatRuntimeState,
  ConversionRuntimeState,
  ExiledRecord,
  ExpansionBatchRuntimeState,
  GravekeeperExileOutcome,
  JudgeMode,
  MediumSkillType,
  MerchantGiftItem,
  NightActionDraft,
  NightStepScript,
  NineTailedFoxResult,
  PandoraBoxItem,
  PlayerSeat,
  PumpkinGhostRuntimeState,
  RuleOverrides,
  SuperGravekeeperRuntimeState,
  ThirdPartySpecialRuntimeState,
  TreasureMasterRuntimeState,
  WolfGirlRuntimeState,
} from './types';

export type NightFlashcardTone = 'good' | 'wolf' | 'sheriff' | 'third' | 'neutral';

export interface NightInfoFlashcard {
  eyebrow: string;
  /** 第一行主體（例如座號 `04 號`），與下方結果強制分行排版 */
  subject?: string;
  headline: string;
  detail?: string;
  tone?: NightFlashcardTone;
}

export interface GiftDisplayInfo {
  name: string;
  shortName: string;
  description: string;
}

function formatSeat2(seatNumber: number): string {
  return String(seatNumber).padStart(2, '0');
}

export function getMerchantGiftDisplay(item: MerchantGiftItem): GiftDisplayInfo {
  switch (item) {
    case 'seer_check':
      return {
        name: '預言家查驗',
        shortName: '預言家查驗',
        description: '可查驗一名存活玩家的陣營（一次性）',
      };
    case 'witch_poison':
      return {
        name: '女巫毒藥',
        shortName: '女巫毒藥',
        description: '可毒殺一名存活玩家，被毒者無法發動技能（一次性）',
      };
    case 'guard_shield':
      return {
        name: '守衛守護（盾牌）',
        shortName: '守衛守護',
        description: '可守護一名玩家免受狼刀襲擊（一次性）',
      };
    case 'hunter_gun':
      return {
        name: '獵人獵槍',
        shortName: '獵人獵槍',
        description: '被狼刀或放逐出局可開槍帶走一人，被毒不可開槍',
      };
  }
}

export function getPandoraBoxDisplay(item: PandoraBoxItem): GiftDisplayInfo {
  switch (item) {
    case 'knife':
      return {
        name: '魔盒之刀',
        shortName: '魔盒之刀',
        description: '夜間單獨襲擊一人，無視女巫解藥（潘朵拉自開須 5 盒全送出後使用）',
      };
    case 'poison':
      return {
        name: '魔盒毒藥',
        shortName: '魔盒毒藥',
        description: '開啟者立即出局且無技能（潘朵拉免疫此毒傷害）',
      };
    case 'hope_light':
      return {
        name: '希望之光',
        shortName: '希望之光',
        description: '若為場上最後一民／神／狼／第三方，發動後所屬陣營立即獲勝',
      };
    case 'day_gun':
      return {
        name: '日槍',
        shortName: '日槍',
        description: '白天被放逐投票出局時，可額外開槍帶走一名存活玩家',
      };
  }
}

export function getMediumSkillDisplay(skill: MediumSkillType | null): GiftDisplayInfo {
  switch (skill) {
    case 'wolf_kill':
      return {
        name: '狼刀',
        shortName: '狼刀',
        description: '下晚起可於夜間單獨擊殺一名存活玩家（一次性）',
      };
    case 'seer_check':
      return {
        name: '預言家查驗',
        shortName: '預言家查驗',
        description: '下晚起可查驗一名自己以外存活玩家的陣營（一次性）',
      };
    case 'witch_poison':
      return {
        name: '女巫毒藥',
        shortName: '女巫毒藥',
        description: '下晚起可毒殺一名存活玩家，被毒者無法發動技能（一次性）',
      };
    case 'guard_shield':
      return {
        name: '守衛守護',
        shortName: '守衛守護',
        description: '下晚起可守護一名玩家免受狼刀（一次性，同救會奶穿）',
      };
    case null:
      return {
        name: '無可通靈技能',
        shortName: '無技能',
        description: '該亡者無可通靈技能（僅狼刀／預言家／女巫毒藥／守衛可通靈）',
      };
  }
}

export interface NightFlashcardContext {
  step: NightStepScript;
  round: number;
  judgeMode: JudgeMode;
  seats: PlayerSeat[];
  draft: NightActionDraft;
  ruleOverrides: RuleOverrides;
  boardId?: string | null;
  thirdPartySpecialState?: ThirdPartySpecialRuntimeState;
  superGravekeeperState?: SuperGravekeeperRuntimeState;
  pumpkinGhostState?: PumpkinGhostRuntimeState;
  combatState?: CombatRuntimeState;
  conversionState?: ConversionRuntimeState;
  expansionBatchState?: ExpansionBatchRuntimeState;
  wolfGirlState?: WolfGirlRuntimeState;
  treasureMasterState?: TreasureMasterRuntimeState;
  exiledHistory?: ExiledRecord[];
  gravekeeperOutcome?: GravekeeperExileOutcome | null;
  nineTailedFoxOutcome?: NineTailedFoxResult | null;
  awakenedDreamJudgeOutcome?: AwakenedDreamCheckOutcome | null;
  exoticPrinceCheckResult?: { targetSeat: number; foundSleepingBeauty: boolean } | null;
}

function buildLuckyPlayerFlashcard(ctx: NightFlashcardContext): NightInfoFlashcard | null {
  const {
    step,
    round,
    judgeMode,
    seats,
    draft,
    ruleOverrides,
    thirdPartySpecialState,
    conversionState,
  } = ctx;

  const isSuperSpecificStep =
    step.actorLabel.includes('拿到查驗的幸運兒') ||
    step.actorLabel.includes('拿到毒藥的幸運兒') ||
    step.actorLabel.includes('拿到獵槍的幸運兒');

  // 1. 超級黑市商人特定道具幸運兒步驟（首夜拿到獵槍，或次夜查驗／毒藥／獵槍三位幸運兒）
  if (isSuperSpecificStep) {
    const expectedItem: MerchantGiftItem = step.actorLabel.includes('查驗')
      ? 'seer_check'
      : step.actorLabel.includes('毒藥')
        ? 'witch_poison'
        : 'hunter_gun';
    const stateGift = thirdPartySpecialState?.superBlackMarketGifts.find(
      (g) => g.item === expectedItem,
    );
    const seatNum =
      stateGift?.seat ??
      (expectedItem === 'seer_check'
        ? draft.superBlackMarketTargets?.seer_check
        : expectedItem === 'witch_poison'
          ? draft.superBlackMarketTargets?.witch_poison
          : draft.superBlackMarketTargets?.hunter_gun) ??
      null;

    if (seatNum == null) {
      return {
        eyebrow: `${step.actorLabel} · 獲得物品`,
        headline: '本局尚未指定此幸運兒',
        detail: '可直接進入下一步',
        tone: 'neutral',
      };
    }

    const display = getMerchantGiftDisplay(expectedItem);
    const isUsed = Boolean(stateGift?.used);
    const allowedThisRound = isLuckySkillAllowedOnRound(
      'superBlackMarket',
      expectedItem,
      round,
      ruleOverrides,
    );
    const seatObj = seats.find((s) => s.seatNumber === seatNum);
    const isWolfLucky =
      seatObj != null && isSeatEffectiveWolf(seatObj, { conversionState, thirdPartySpecialState });
    const seerExtra =
      expectedItem === 'seer_check'
        ? isWolfLucky
          ? '（你為狼陣營，查驗將顯示真實身分）'
          : '（你為好人陣營，查驗顯示陣營）'
        : '';

    const statusLine = isUsed
      ? '此道具已使用完畢'
      : round === 1
        ? allowedThisRound
          ? '首夜即可使用／生效'
          : '依房規次夜起方可使用'
        : '今晚可使用（一次性）';

    return {
      eyebrow: '超級黑市幸運兒 · 獲得物品',
      subject: `${formatSeat2(seatNum)} 號（幸運兒）`,
      headline: `獲得：${display.name}`,
      detail: `${display.description}${seerExtra} · ${statusLine}`,
      tone: isUsed ? 'neutral' : 'sheriff',
    };
  }

  // 2. 一般幸運兒步驟（奇蹟商人／黑市商人／超級黑市通用）
  const singleMerchantTarget = draft.miracleMerchantTarget ?? draft.blackMarketTarget ?? null;
  if (round === 1 && singleMerchantTarget != null) {
    const targetObj = seats.find((s) => s.seatNumber === singleMerchantTarget);
    const hitWolf =
      targetObj != null &&
      isSeatEffectiveWolf(targetObj, { conversionState, thirdPartySpecialState });
    if (hitWolf) {
      if (judgeMode === 'online_judge') {
        return {
          eyebrow: '幸運兒 · 獲得物品',
          headline: '本晚無獲得技能道具',
          detail: '請直接關閉畫面並閉眼',
          tone: 'neutral',
        };
      }
      return {
        eyebrow: '幸運兒 · 贈禮無效（目標為狼人）',
        subject: `${formatSeat2(singleMerchantTarget)} 號（狼人陣營）`,
        headline: '不發道具 · 不告知幸運兒',
        detail: '奇蹟／黑市商人選中狼人不會產生幸運兒，且商人次日天亮出局',
        tone: 'wolf',
      };
    }
  }

  const activeLucky = resolveActiveLuckyActorForNight(
    draft,
    thirdPartySpecialState,
    round,
    ruleOverrides,
  );
  if (!activeLucky) {
    return {
      eyebrow: '幸運兒 · 獲得物品',
      headline: '目前無未使用之幸運兒道具',
      detail: '尚未贈禮、贈禮給狼人或道具已使用，可直接跳過',
      tone: 'neutral',
    };
  }

  const display = getMerchantGiftDisplay(activeLucky.item);
  const timingNote =
    round === 1
      ? activeLucky.allowedThisRound
        ? '首夜即可使用此技能'
        : '依本局房規首夜禁用（次夜起生效）'
      : '今晚可使用此技能（一次性）';

  return {
    eyebrow: '幸運兒 · 獲得物品',
    subject: `${formatSeat2(activeLucky.actorSeat)} 號（幸運兒）`,
    headline: `獲得：${display.name}`,
    detail: `${display.description} · ${timingNote}`,
    tone: activeLucky.allowedThisRound ? 'sheriff' : 'neutral',
  };
}

/**
 * 純邏輯夜間防窺大字閃卡產生器：
 * 涵蓋幸運兒獲得物品、潘朵拉魔盒獲贈者、通靈者／超級守墓人繼承者、覺醒女巫協助者、
 * 狼女孩被表白者、分槍／給毒小狼、鬼魂新娘證婚人、隱狼／蝕日侍女狼隊友、
 * 超級黑市商人次夜變身、盜寶大師底牌、覺醒攝夢人夢語判定、九尾狐尾巴、異族王子查驗、
 * 南瓜鬼繼承紀錄、典獄長交易、殭屍感染者與一盞榮枯上茶通知。
 */
export function buildNightInfoFlashcard(ctx: NightFlashcardContext): NightInfoFlashcard | null {
  const {
    step,
    round,
    judgeMode,
    seats,
    draft,
    thirdPartySpecialState,
    superGravekeeperState,
    pumpkinGhostState,
    combatState,
    conversionState,
    wolfGirlState,
    treasureMasterState,
    exiledHistory = [],
    gravekeeperOutcome,
    nineTailedFoxOutcome,
    awakenedDreamJudgeOutcome,
    exoticPrinceCheckResult,
  } = ctx;

  // 走一圈階段全員閉眼，不產生展示給玩家看的閃卡
  if (step.stepId.startsWith('walk_around_') || step.openPrompt.includes('法官繞場走一圈')) {
    return null;
  }

  // 1. 幸運兒步驟（含奇蹟商人、黑市商人、超級黑市商人首夜與次夜）
  if (
    step.actionType === 'lucky_item_action' ||
    (step.actionType === 'confirm_only' && step.actorLabel.includes('幸運兒'))
  ) {
    return buildLuckyPlayerFlashcard(ctx);
  }

  // 2. 潘朵拉魔盒獲贈者（首夜與次夜）
  if (
    (step.actionType === 'confirm_only' || step.actionType === 'pandora_knife') &&
    step.actorLabel.includes('獲贈者')
  ) {
    const isTonightRecipient =
      step.actorLabel === '獲贈者' || step.actorLabel.includes('今晚的獲贈者');
    if (isTonightRecipient && draft.pandoraGiftTarget != null && draft.pandoraGiftItem) {
      const box = getPandoraBoxDisplay(draft.pandoraGiftItem);
      return {
        eyebrow: '潘朵拉魔盒 · 開啟結果',
        subject: `${formatSeat2(draft.pandoraGiftTarget)} 號（獲贈者）`,
        headline: `開出：${box.name}`,
        detail: box.description,
        tone: draft.pandoraGiftItem === 'poison' ? 'wolf' : 'third',
      };
    }
    const history = thirdPartySpecialState?.pandoraGiftHistory ?? [];
    if (history.length > 0) {
      const summary = history
        .map((g) => {
          const itemName = getPandoraBoxDisplay(g.item).shortName;
          return `${formatSeat2(g.seat)} 號（${itemName}${g.used ? '·已用' : ''}）`;
        })
        .join('、');
      return {
        eyebrow: `潘朵拉 · ${step.actorLabel}`,
        headline: '請確認是否發動魔盒技能',
        detail: `歷次獲贈紀錄：${summary}`,
        tone: 'third',
      };
    }
    return null;
  }

  // 3. 通靈者繼承者（12p-medium 次夜）
  if (
    step.actionType === 'confirm_only' &&
    step.actorLabel.includes('繼承者')
  ) {
    if (draft.mediumHeirSeat != null && draft.mediumDeadSeat != null) {
      const deadSeatObj = seats.find((s) => s.seatNumber === draft.mediumDeadSeat);
      const skill = getChannelableSkillForRole(deadSeatObj?.roleId ?? null);
      const info = getMediumSkillDisplay(skill);
      return {
        eyebrow: '通靈者 · 繼承技能告知',
        subject: `${formatSeat2(draft.mediumHeirSeat)} 號（繼承者）`,
        headline: `繼承技能：${info.name}`,
        detail: `來自 ${formatSeat2(draft.mediumDeadSeat)} 號亡者 · ${info.description}`,
        tone: skill === 'wolf_kill' || skill === 'witch_poison' ? 'wolf' : skill ? 'good' : 'neutral',
      };
    }
    const heirs = thirdPartySpecialState?.mediumInheritedHeirs ?? [];
    if (heirs.length > 0) {
      const latest = heirs[heirs.length - 1];
      const info = getMediumSkillDisplay(latest.skill);
      return {
        eyebrow: `${step.actorLabel} · 繼承技能`,
        subject: `${formatSeat2(latest.heirSeat)} 號（繼承者）`,
        headline: `持有技能：${info.name}${latest.used ? '（已使用）' : ''}`,
        detail: info.description,
        tone: latest.used ? 'neutral' : 'sheriff',
      };
    }
    return null;
  }

  // 4. 超級守墓人繼承者（含原超級守墓人座號與歷次放逐完整紀錄）
  if (step.actionType === 'super_gravekeeper_heir_check') {
    if (!superGravekeeperState?.heirInherited || superGravekeeperState.heirSeat == null) {
      return {
        eyebrow: '超級守墓人繼承者',
        headline: '超級守墓人仍存活（尚未繼承）',
        detail: '尚未觸發繼承條件，可直接進入下一步',
        tone: 'neutral',
      };
    }
    const sgSeatText =
      superGravekeeperState.superGravekeeperSeat != null
        ? `原超級守墓人：${formatSeat2(superGravekeeperState.superGravekeeperSeat)} 號`
        : '已接手守墓人能力';
    const historySummary =
      exiledHistory.length > 0
        ? exiledHistory
            .map(
              (r) =>
                `${formatChineseDay(r.round)} ${formatSeat2(r.seatNumber)} 號（${
                  getGravekeeperFactionForRecord(r) === 'wolf' ? '狼人' : '好人'
                }）`,
            )
            .join('、')
        : '尚無歷史放逐紀錄';
    return {
      eyebrow: '超級守墓人繼承者 · 墓地紀錄',
      subject: `繼承者：${formatSeat2(superGravekeeperState.heirSeat)} 號 · ${sgSeatText}`,
      headline:
        gravekeeperOutcome && gravekeeperOutcome.exiledSeat != null
          ? `昨日放逐：${formatSeat2(gravekeeperOutcome.exiledSeat)} 號（${
              gravekeeperOutcome.faction === 'wolf' ? '狼人陣營' : '好人陣營'
            }）`
          : '昨日無放逐紀錄',
      detail: `歷次放逐：${historySummary}`,
      tone: gravekeeperOutcome?.faction === 'wolf' ? 'wolf' : 'good',
    };
  }

  // 5. 覺醒女巫協助者
  if (step.actionType === 'confirm_only' && step.actorLabel.includes('協助者')) {
    const poisonTarget = draft.awakenedWitchPoisonTarget;
    const helpers = draft.awakenedWitchHelpers ?? [];
    if (poisonTarget != null) {
      const helperStr =
        helpers.length > 0 ? helpers.map((n) => `${formatSeat2(n)} 號`).join('、') : '未指定';
      return {
        eyebrow: '覺醒女巫 · 協助者投毒表決',
        subject: `被投毒目標：${formatSeat2(poisonTarget)} 號`,
        headline: '是否同意投毒？',
        detail: `協助者：${helperStr}（只要有一人反對即投毒失敗）`,
        tone: 'third',
      };
    }
    return {
      eyebrow: '覺醒女巫 · 協助者',
      headline: '今晚未發動毒藥',
      detail: '無須協助者表決，唸詞完畢可直接下一步',
      tone: 'neutral',
    };
  }

  // 6. 狼女孩被表白者（平民顯示狼女孩座號；神職嚴格隱藏座號）
  if (step.actionType === 'confirm_only' && step.actorLabel.includes('被表白者')) {
    const targetSeat = draft.wolfGirlConfessTarget ?? wolfGirlState?.confessedSeat ?? null;
    if (targetSeat == null) return null;
    const targetObj = seats.find((s) => s.seatNumber === targetSeat);
    const targetRole = getRoleById(targetObj?.roleId ?? null);
    const isVillager = targetRole?.category === 'villager';
    const wolfGirlSeat = seats.find((s) => s.roleId === 'wolf_girl')?.seatNumber ?? null;

    if (isVillager) {
      return {
        eyebrow: '狼女孩 · 表白成功',
        subject: `${formatSeat2(targetSeat)} 號（平民）`,
        headline:
          wolfGirlSeat != null
            ? `狼女孩為 ${formatSeat2(wolfGirlSeat)} 號`
            : '表白成功（隨狼隊同勝）',
        detail: '你維持平民身分、不參與狼刀，但勝利條件與狼人陣營相同',
        tone: 'wolf',
      };
    }
    return {
      eyebrow: '狼女孩 · 表白失敗',
      subject: `${formatSeat2(targetSeat)} 號`,
      headline: '你被狼女孩表白（表白失敗）',
      detail: '你的技能、陣營與勝利條件維持不變（不告知狼女孩座號）',
      tone: 'good',
    };
  }

  // 7. 覺醒狼王分槍小狼／邪惡商人分槍與給毒小狼
  if (
    step.actionType === 'confirm_only' &&
    (step.actorLabel === '小狼' || step.actorLabel === '持毒的小狼') &&
    (step.actionPrompt.includes('分到了槍') ||
      step.actionPrompt.includes('分到了毒藥') ||
      step.actorLabel === '持毒的小狼')
  ) {
    if (draft.awakenedWolfKingGiveGunTarget != null) {
      return {
        eyebrow: '覺醒狼王 · 分槍告知',
        subject: `${formatSeat2(draft.awakenedWolfKingGiveGunTarget)} 號`,
        headline: '獲得一把獵槍',
        detail: '出局（非毒殺、非自爆、非最後一狼）時可開槍帶走一人',
        tone: 'wolf',
      };
    }
    if (step.actorLabel === '持毒的小狼') {
      const poisonHolder =
        draft.evilMerchantTarget ?? thirdPartySpecialState?.evilMerchantPoisonHolderSeat ?? null;
      return {
        eyebrow: '邪惡商人 · 持毒小狼',
        subject: poisonHolder != null ? `${formatSeat2(poisonHolder)} 號` : undefined,
        headline: poisonHolder != null ? '持有毒藥（今晚可下毒）' : '目前無小狼持有毒藥',
        detail:
          poisonHolder != null ? '選擇一名玩家毒殺，使用後邪惡商人永久失去技能' : '直接進入下一步',
        tone: poisonHolder != null ? 'wolf' : 'neutral',
      };
    }
    if (step.actionPrompt.includes('分到了毒藥')) {
      const target = draft.evilMerchantTarget;
      const poisonHolder = thirdPartySpecialState?.evilMerchantPoisonHolderSeat ?? null;
      const gunHolder = thirdPartySpecialState?.evilMerchantGunHolderSeat ?? null;
      if (target != null) {
        return {
          eyebrow: '邪惡商人 · 回收獵槍並給毒',
          subject: `${formatSeat2(target)} 號`,
          headline: '原獵槍已回收 · 獲得毒藥',
          detail: '下一階段由持毒小狼睜眼選擇毒殺目標',
          tone: 'wolf',
        };
      }
      return {
        eyebrow: '邪惡商人 · 道具狀態',
        headline:
          poisonHolder != null
            ? `${formatSeat2(poisonHolder)} 號持有毒藥`
            : gunHolder != null
              ? `獵槍未回收（仍由 ${formatSeat2(gunHolder)} 號持有）`
              : '今晚無回收／無新發放道具',
        tone: 'sheriff',
      };
    }
    const evilGunTarget =
      draft.evilMerchantTarget ?? thirdPartySpecialState?.evilMerchantGunHolderSeat ?? null;
    if (evilGunTarget != null) {
      return {
        eyebrow: '分槍告知',
        subject: `${formatSeat2(evilGunTarget)} 號`,
        headline: '被分到了獵槍',
        detail: '請小狼確認獲槍座號後閉眼',
        tone: 'wolf',
      };
    }
    return {
      eyebrow: '分槍告知',
      headline: '今晚未分槍',
      detail: '無小狼獲得新獵槍',
      tone: 'neutral',
    };
  }

  // 8. 鬼魂新娘：證婚人首夜得知情侶座號 ＋ 次夜新娘新郎／證婚人精準帶刀手勢
  if (step.actorLabel.includes('證婚人') && step.actionPrompt.includes('情侶分別為')) {
    const brideSeat = seats.find((s) => s.roleId === 'ghost_bride')?.seatNumber ?? null;
    const groomSeat = draft.ghostBrideGroomTarget ?? conversionState?.ghostBrideGroomSeat ?? null;
    const coupleSeats = [brideSeat, groomSeat].filter((n): n is number => n != null).sort((a, b) => a - b);
    return {
      eyebrow: '證婚人 · 情侶告知',
      headline:
        coupleSeats.length > 0
          ? `情侶：${coupleSeats.map((n) => `${formatSeat2(n)} 號`).join('、')}`
          : '尚未指定新郎',
      detail: '你與情侶同屬第三方陣營（屠城勝利），互不溝通且維持原身分技能',
      tone: 'third',
    };
  }
  if (
    round >= 2 &&
    (step.actionType === 'ghost_bride_link' || step.actorLabel.includes('證婚人')) &&
    step.actionPrompt.includes('帶刀手勢')
  ) {
    const aliveWolves = seats.filter(
      (s) =>
        s.isAlive &&
        s.roleId != null &&
        getRoleById(s.roleId)?.faction === 'wolf',
    );
    const brideSeat = seats.find((s) => s.roleId === 'ghost_bride');
    const groomSeat =
      conversionState?.ghostBrideGroomSeat != null
        ? seats.find((s) => s.seatNumber === conversionState.ghostBrideGroomSeat)
        : undefined;
    const coupleAlive = Boolean(brideSeat?.isAlive || groomSeat?.isAlive);
    const isWitnessStep = step.actorLabel.includes('證婚人');
    const canCarryKnife = isWitnessStep
      ? aliveWolves.length === 0 && !coupleAlive
      : aliveWolves.length === 0 && coupleAlive;
    return {
      eyebrow: `${step.actorLabel} · 今晚帶刀手勢`,
      subject: canCarryKnife ? '帶刀權已解鎖' : '暫不可帶刀',
      headline: canCarryKnife ? '今晚可以帶刀' : '今晚不可帶刀',
      detail: isWitnessStep
        ? canCarryKnife
          ? '狼人與鬼魂新娘情侶皆已出局，今晚改由證婚人帶刀'
          : '須待狼人與情侶全數出局後方由證婚人帶刀'
        : canCarryKnife
          ? '場上狼人已全數出局，鬼魂新娘情侶今晚可以帶刀'
          : '場上仍有存活狼人，今晚僅溝通不可帶刀',
      tone: canCarryKnife ? 'third' : 'neutral',
    };
  }

  // 9. 隱狼／蝕日侍女首夜狼隊友告知（以及首夜狼人知曉狼鴉之爪／狼女僕位置）
  if (round === 1 && step.actionPrompt.includes('你的狼隊友為')) {
    const selfRoleId = step.actorRoleIds[0] ?? null;
    const teammates = seats
      .filter(
        (s) =>
          s.roleId != null &&
          s.roleId !== selfRoleId &&
          getRoleById(s.roleId)?.faction === 'wolf',
      )
      .sort((a, b) => a.seatNumber - b.seatNumber);
    const listText =
      teammates.length > 0
        ? teammates
            .map((s) => {
              const rName = getRoleById(s.roleId)?.name ?? s.roleId;
              return `${formatSeat2(s.seatNumber)} 號（${rName}）`;
            })
            .join('、')
        : '場上尚未認領或無其他狼隊友';
    return {
      eyebrow: `${step.actorLabel} · 首夜狼隊友告知`,
      headline: listText,
      detail: '請記住狼隊友位置後閉眼（原狼全滅後將入狼隊帶刀）',
      tone: 'wolf',
    };
  }
  if (
    round === 1 &&
    step.actionType === 'wolf_kill' &&
    judgeMode === 'physical_judge' &&
    (step.actionPrompt.includes('狼鴉之爪是') || step.actionPrompt.includes('狼女僕是'))
  ) {
    const targetRoleId = step.actionPrompt.includes('狼鴉之爪是') ? 'wolf_raven_claw' : 'wolf_maid';
    const targetName = targetRoleId === 'wolf_raven_claw' ? '狼鴉之爪' : '狼女僕';
    const targetSeat = seats.find((s) => s.roleId === targetRoleId);
    if (targetSeat) {
      return {
        eyebrow: `狼隊告知 · ${targetName}位置`,
        subject: `${targetName}：${formatSeat2(targetSeat.seatNumber)} 號`,
        headline: `${formatSeat2(targetSeat.seatNumber)} 號為${targetName}`,
        detail: '首夜狼隊可得知孤狼位置，但彼此分開睜眼',
        tone: 'wolf',
      };
    }
  }

  // 10. 超級黑市商人次夜確認陣營與入隊手勢
  if (round >= 2 && step.actionType === 'super_black_market_gift') {
    const turnedWolf = Boolean(thirdPartySpecialState?.superBlackMarketTurnedWolf);
    const joinedTeam = Boolean(thirdPartySpecialState?.superBlackMarketJoinedTeam);
    return {
      eyebrow: '超級黑市商人 · 陣營與入隊狀態',
      subject: turnedWolf ? '已變身為狼人陣營（不見面）' : '維持好人陣營（神職）',
      headline: !turnedWolf
        ? '好人陣營（無入隊刀）'
        : joinedTeam
          ? '已入狼隊 · 今晚可以帶刀'
          : '狼人陣營 · 今晚不可帶刀',
      detail: turnedWolf
        ? joinedTeam
          ? '三名幸運兒皆為好人且原狼隊已全滅，今晚可單獨帶刀'
          : '三名幸運兒皆為好人，你已失去神職加入狼陣營（原狼全滅後方能帶刀）'
        : '三名幸運兒中含有狼人，維持好人陣營神職身分',
      tone: turnedWolf ? 'wolf' : 'good',
    };
  }

  // 11. 盜寶大師首夜剩餘三張底牌與陣營歸屬
  if (round === 1 && step.actionType === 'treasure_master_choose') {
    const cards = treasureMasterState?.bottomCards ?? [];
    if (cards.length > 0) {
      const cardNames = cards.map((id) => getRoleById(id)?.name ?? id).join('、');
      const aff = treasureMasterState?.affiliation;
      const affLabel =
        aff === 'wolf'
          ? '狼人陣營（不入隊，原狼全滅後帶刀）'
          : aff === 'god'
            ? '好人陣營（神職邊）'
            : aff === 'villager'
              ? '好人陣營（平民邊）'
              : '依底牌陣營判定';
      return {
        eyebrow: '盜寶大師 · 首夜剩餘三張底牌',
        subject: `陣營：${affLabel}`,
        headline: cardNames,
        detail: '每晚可從中擇一身分發動技能，連續兩晚不可選同一張牌',
        tone: aff === 'wolf' ? 'wolf' : 'sheriff',
      };
    }
  }

  // 12. 覺醒攝夢人夢語判定
  if (step.actionType === 'awakened_dream_catcher_judge' && awakenedDreamJudgeOutcome) {
    return {
      eyebrow: '覺醒攝夢人 · 夢語者判定',
      subject: `夢語者：${formatSeat2(awakenedDreamJudgeOutcome.targetSeat)} 號`,
      headline: awakenedDreamJudgeOutcome.didActTonight ? '今晚有行動' : '今晚無行動',
      detail: round >= 2 ? '可決定是否將該夢語者夢語出局（無法發動技能）' : '首夜僅得知是否行動',
      tone: awakenedDreamJudgeOutcome.didActTonight ? 'wolf' : 'good',
    };
  }

  // 13. 九尾狐剩餘尾巴
  if (step.actionType === 'nine_tailed_fox_check' && nineTailedFoxOutcome) {
    return {
      eyebrow: '九尾狐 · 剩餘尾巴數量',
      headline: nineTailedFoxOutcome.diedFromNoTails
        ? '0 條尾巴（今晚出局）'
        : `剩餘 ${nineTailedFoxOutcome.tailsRemaining} / 9 條尾巴`,
      detail: nineTailedFoxOutcome.reason,
      tone: nineTailedFoxOutcome.diedFromNoTails ? 'wolf' : 'sheriff',
    };
  }

  // 14. 異族王子查驗睡美人結果
  if (step.actionType === 'exotic_prince_check' && exoticPrinceCheckResult) {
    return {
      eyebrow: '異族王子 · 查驗睡美人',
      subject: `${formatSeat2(exoticPrinceCheckResult.targetSeat)} 號`,
      headline: exoticPrinceCheckResult.foundSleepingBeauty
        ? '是睡美人（已喚醒並清除睡眠）'
        : '不是睡美人',
      tone: exoticPrinceCheckResult.foundSleepingBeauty ? 'good' : 'neutral',
    };
  }

  // 15. 南瓜鬼繼承狀態與石像鬼歷史查驗（未揭曉本次新查驗前供法官展示）
  if (step.actionType === 'pumpkin_ghost_check' && pumpkinGhostState) {
    const historyStr =
      pumpkinGhostState.inheritedHistory.length > 0
        ? pumpkinGhostState.inheritedHistory
            .map(
              (h) =>
                `${formatChineseNight(h.round)} ${formatSeat2(h.targetSeat)} 號（${
                  getRoleById(h.perceivedRoleId)?.name ?? h.perceivedRoleId
                }）`,
            )
            .join('、')
        : '石像鬼無歷史查驗紀錄';
    return {
      eyebrow: '南瓜鬼 · 繼承狀態',
      headline: pumpkinGhostState.hasInherited ? '已繼承石像鬼查驗能力' : '尚未繼承（石像鬼仍存活）',
      detail: pumpkinGhostState.hasInherited ? `石像鬼歷夜紀錄：${historyStr}` : '今晚無須查驗，可直接下一步',
      tone: pumpkinGhostState.hasInherited ? 'wolf' : 'neutral',
    };
  }

  // 16. 狼弟覺醒復仇刀／入隊手勢
  if (round >= 2 && step.actionType === 'wolf_younger_brother_kill' && combatState) {
    const isAwakeningNight =
      combatState.wolfBrotherDiedRound !== null &&
      !combatState.wolfYoungerBrotherAwakenedKillUsed &&
      !combatState.wolfYoungerBrotherJoinedTeam;
    const joined = combatState.wolfYoungerBrotherJoinedTeam;
    return {
      eyebrow: '狼弟 · 復仇刀與入隊手勢',
      subject: joined ? '已入狼隊' : isAwakeningNight ? '狼兄已出局 · 今晚覺醒' : '狼兄仍存活',
      headline: isAwakeningNight
        ? '今晚擁有無敵復仇刀'
        : joined
          ? '已入狼隊（隨狼隊刀人）'
          : '尚未覺醒（不可刀人）',
      detail: isAwakeningNight
        ? '狼兄出局後首夜獲得一次無法被守衛守住的覺醒刀，次晚加入狼隊'
        : joined
          ? '可與狼隊共同睜眼刀人'
          : '狼兄死亡前被查驗恆為金水且不可單獨刀人',
      tone: isAwakeningNight || joined ? 'wolf' : 'sheriff',
    };
  }

  // 17. 典獄長交易玩家步驟
  if (
    step.actionType === 'confirm_only' &&
    (step.actorLabel.includes('交易的兩位玩家') ||
      step.actorLabel.includes('第一位交易玩家') ||
      step.actorLabel.includes('第二位交易玩家'))
  ) {
    const pair = draft.wardenTradePair;
    if (pair && pair[0] != null && pair[1] != null) {
      if (step.actorLabel.includes('交易的兩位玩家')) {
        return {
          eyebrow: '典獄長 · 交易對象互認',
          headline: `${formatSeat2(pair[0])} 號、${formatSeat2(pair[1])} 號`,
          detail: '雙方可確認彼此座號（不可交流身分），隨後分開選擇交易或背叛',
          tone: 'third',
        };
      }
      const seatNum = step.actorLabel.includes('第一位') ? pair[0] : pair[1];
      return {
        eyebrow: `${step.actorLabel} · 抉擇`,
        subject: `${formatSeat2(seatNum)} 號`,
        headline: '請選擇「交易」或「背叛」',
        detail: '雙交易皆免傷；雙背叛互換技能目標；一交易一背叛則交易者出局',
        tone: 'third',
      };
    }
  }

  // 18. 殭屍所有感染者確認
  if (step.actionType === 'confirm_only' && step.actorLabel.includes('所有感染者')) {
    const allInfected = Array.from(
      new Set(
        [
          ...(conversionState?.zombieInfectedSeats ?? []),
          ...(draft.zombieInfectTargets ?? []),
          ...seats.filter((s) => s.statuses.infectedByZombie).map((s) => s.seatNumber),
        ].filter((n): n is number => typeof n === 'number'),
      ),
    ).sort((a, b) => a - b);
    if (allInfected.length > 0) {
      return {
        eyebrow: '殭屍 · 所有感染者確認',
        headline: allInfected.map((n) => `${formatSeat2(n)} 號`).join('、'),
        detail: `目前共 ${allInfected.length} 位玩家已被感染`,
        tone: 'third',
      };
    }
  }

  // 19. 一盞榮枯受茶通知（管家／狼僕互上茶顯示對方座號；神職／狼隊嚴格隱藏上茶者身分）
  if (round >= 2 && step.actionPrompt.includes('是否被上茶')) {
    const wolfMaidTarget = draft.wolfMaidTeaTarget ?? null;
    const butlerTarget = draft.butlerTeaTarget ?? null;
    const actorSeats = seats.filter(
      (s) => s.roleId != null && step.actorRoleIds.includes(s.roleId) && !isLoneWolfRole(s.roleId),
    );
    const butlerSeat = seats.find((s) => s.roleId === 'butler')?.seatNumber ?? null;
    const wolfMaidSeat = seats.find((s) => s.roleId === 'wolf_maid')?.seatNumber ?? null;

    if (step.actorRoleIds.includes('butler')) {
      const received = butlerSeat != null && wolfMaidTarget === butlerSeat;
      return {
        eyebrow: '一盞榮枯 · 管家受茶告知',
        headline: received
          ? wolfMaidSeat != null
            ? `被狼僕上茶 · 狼僕為 ${formatSeat2(wolfMaidSeat)} 號`
            : '今晚被狼僕上茶（無法拒絕）'
          : '今晚未被上茶',
        detail: received ? '管家被狼僕上茶無法拒絕，並直接得知狼僕位置' : undefined,
        tone: received ? 'wolf' : 'neutral',
      };
    }

    if (step.actorRoleIds.includes('wolf_maid')) {
      const received = wolfMaidSeat != null && butlerTarget === wolfMaidSeat;
      return {
        eyebrow: '一盞榮枯 · 狼僕受茶告知',
        headline: received
          ? butlerSeat != null
            ? `被管家上茶 · 管家為 ${formatSeat2(butlerSeat)} 號`
            : '今晚被管家上茶（無法拒絕）'
          : '今晚未被上茶',
        detail: received ? '狼僕被管家上茶無法拒絕，並直接得知管家位置' : undefined,
        tone: received ? 'good' : 'neutral',
      };
    }

    const targeted = actorSeats.some(
      (s) => s.seatNumber === wolfMaidTarget || s.seatNumber === butlerTarget,
    );
    return {
      eyebrow: `${step.actorLabel} · 上茶告知`,
      headline: targeted ? '今晚你被上茶了 · 是否接受？' : '今晚未被上茶',
      detail: targeted ? '不告知上茶者是管家或狼僕，請表態接受或拒絕' : undefined,
      tone: targeted ? 'sheriff' : 'neutral',
    };
  }

  // 20. 刺客白狼王（第二晚起顯示技能有效／已失效狀態卡）
  if (step.actionType === 'assassin_white_wolf_king_assassinate' && round >= 2) {
    const lost = Boolean(ctx.expansionBatchState?.assassinWhiteWolfKingLostSkill);
    return {
      eyebrow: '刺客白狼王 · 技能狀態',
      headline: lost ? '刺殺技能已失效' : '刺殺技能有效',
      detail: lost ? '先前猜錯身分，已永久失去刺殺技能' : '可選擇目標與身分刺殺，亦可選擇略過',
      tone: lost ? 'neutral' : 'wolf',
    };
  }

  // 21. 百步獵人（第二晚起展示隨機 4 位狙擊候選名單，不洩漏目標狼人）
  if (step.actionType === 'sniper_hunter_snipe' && round >= 2) {
    const candidates =
      draft.sniperHunterCandidateSeats && draft.sniperHunterCandidateSeats.length > 0
        ? draft.sniperHunterCandidateSeats
        : ctx.expansionBatchState?.sniperHunterCurrentRoll?.round === round
          ? ctx.expansionBatchState.sniperHunterCurrentRoll.candidateSeats
          : [];
    if (candidates.length > 0) {
      return {
        eyebrow: '百步獵人 · 架狙候選名單',
        headline: candidates.map((n) => `${formatSeat2(n)} 號`).join(' · '),
        detail: '名單內必含目標狼人，請選擇其中一位狙擊或放棄',
        tone: 'good',
      };
    }
  }

  // 22. 月神預言家查驗結果防窺大字卡
  if (step.actionType === 'lunar_seer_check' && draft.lunarSeerCheckTarget != null) {
    const targetObj = seats.find((s) => s.seatNumber === draft.lunarSeerCheckTarget);
    if (targetObj) {
      const isWolf = isSeatEffectiveWolf(targetObj, { conversionState, thirdPartySpecialState });
      return {
        eyebrow: '月神預言家 · 查驗結果',
        subject: `${formatSeat2(targetObj.seatNumber)} 號`,
        headline: isWolf ? '狼人（查殺）' : '好人（金水）',
        detail:
          round >= 2 && isWolf
            ? '對方將於今晚進入月神幻境（不揭露猜測結果）'
            : undefined,
        tone: isWolf ? 'wolf' : 'good',
      };
    }
  }

  // 23. 月神幻境狼人猜數防窺大字卡
  if (step.actionType === 'lunar_illusion_guess') {
    const checkedSeat =
      round >= 2 && draft.lunarSeerCheckTarget != null
        ? seats.find((s) => s.seatNumber === draft.lunarSeerCheckTarget && s.isAlive)
        : undefined;
    const entered = Boolean(
      checkedSeat && isSeatEffectiveWolf(checkedSeat, { conversionState, thirdPartySpecialState }),
    );
    return {
      eyebrow: '月神幻境 · 狼人猜測',
      subject: entered && checkedSeat ? `${formatSeat2(checkedSeat.seatNumber)} 號` : undefined,
      headline: entered ? '你已進入月神幻境' : '今晚無人進入幻境',
      detail: entered
        ? '請比出今晚所有出局玩家的準確人數（不含幻境本身出局與連帶殉情）'
        : '無須猜測，請直接進入下一步',
      tone: entered ? 'wolf' : 'neutral',
    };
  }

  return null;
}
