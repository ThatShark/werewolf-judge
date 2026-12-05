import { isSeatEffectiveWolf } from './factionHelpers';
import type {
  GamePhase,
  JudgeMode,
  NightActionDraft,
  NightActionType,
  NightStepScript,
  PlayerSeat,
} from './types';

export interface NightEndSpeechPlan {
  /** 開頭主台詞（不含三、二、一） */
  introText: string;
  /** 依序停頓 1 秒播報的倒數字詞 */
  countdown: readonly ['三', '二', '一'];
  /** 完整文字（供無語音或字幕展示） */
  fullText: string;
}

/** 線上法官每晚開頭固定台詞 */
export function buildNightStartSpeech(): string {
  return '天黑請閉眼';
}

/**
 * 線上法官每晚結尾固定台詞：
 * - 第一晚且開啟警長：「要上警的玩家請舉手，三秒後天亮，三、二、一」
 * - 其餘夜晚或無警長局：「三秒後天亮，三、二、一」
 */
export function buildNightEndSpeech(round: number, enableSheriff: boolean): NightEndSpeechPlan {
  const introText =
    round === 1 && enableSheriff ? '要上警的玩家請舉手，三秒後天亮' : '三秒後天亮';
  return {
    introText,
    countdown: ['三', '二', '一'],
    fullText: `${introText}，三、二、一`,
  };
}

/** 線上法官精簡睜眼台詞（不播報中間操作提示） */
export function buildStepOpenSpeech(
  step: Pick<NightStepScript, 'openPrompt' | 'actorLabel'>,
): string {
  const open = step.openPrompt?.trim();
  return open && open.length > 0 ? open : `${step.actorLabel} 請睜眼`;
}

/** 線上法官精簡閉眼台詞 */
export function buildStepCloseSpeech(
  step: Pick<NightStepScript, 'closePrompt' | 'actorLabel'>,
): string {
  const close = step.closePrompt?.trim();
  return close && close.length > 0 ? close : `${step.actorLabel} 請閉眼`;
}

export type TouchConfirmKind =
  | 'lucky_player'
  | 'cupid_lovers'
  | 'ghost_bride_link'
  | 'scent_phantom_link'
  | 'infected_or_converted'
  | 'jack_fanatic'
  | 'pandora_recipient'
  | 'awakened_witch_helper'
  | 'wolf_girl_confessed'
  | 'warden_trade'
  | 'medium_heir';

export interface TouchConfirmEvent {
  kind: TouchConfirmKind;
  /** 流程標題（供防窺頂部標示，絕不洩露座號） */
  title: string;
  /** 獲得此附加身分／狀態的座號（內部比對用，絕不揭露給其他玩家或另一半） */
  affectedSeats: number[];
}

export interface SeatTouchConfirmView {
  hasStatus: boolean;
  /** 大字主狀態（嚴格資訊隔離：只告知是否獲得該身分／狀態，不揭露禮物內容或隊友座號） */
  headline: string;
  /** 極簡輔助提示 */
  subline: string;
}

/**
 * 取得線上法官輪流確認附加身分的座號順序：固定從 1 號到 N 號升冪排序。
 */
export function getTouchConfirmSeatOrder(seats: PlayerSeat[]): number[] {
  return [...seats].map((s) => s.seatNumber).sort((a, b) => a - b);
}

/**
 * 判斷剛完成的夜間步驟是否觸發「線上法官 1 號起輪流睜眼確認附加身分」機制。
 * 僅在該步驟實際指派了需法官碰頭告知的附加身分／狀態時回傳事件物件，否則回傳 null。
 */
export function getTouchConfirmEventAfterStep(
  step: Pick<NightStepScript, 'actionType'> & { stepId?: string },
  draft: NightActionDraft,
  round: number,
  boardId?: string | null,
  seats?: PlayerSeat[],
): TouchConfirmEvent | null {
  const isTargetWolf = (targetSeat: number): boolean => {
    if (!seats) return false;
    const seat = seats.find((s) => s.seatNumber === targetSeat);
    return seat ? isSeatEffectiveWolf(seat) : false;
  };

  switch (step.actionType) {
    case 'miracle_merchant_gift':
      if (draft.miracleMerchantTarget != null) {
        // 若奇蹟商人選中狼人：依規則狼人不會被告知成為幸運兒，但仍執行 1..N 號無異常空輪詢避免洩密
        return {
          kind: 'lucky_player',
          title: '幸運兒身分確認',
          affectedSeats: isTargetWolf(draft.miracleMerchantTarget)
            ? []
            : [draft.miracleMerchantTarget],
        };
      }
      return null;
    case 'black_market_gift':
      if (draft.blackMarketTarget != null) {
        return {
          kind: 'lucky_player',
          title: '幸運兒身分確認',
          affectedSeats: isTargetWolf(draft.blackMarketTarget)
            ? []
            : [draft.blackMarketTarget],
        };
      }
      return null;
    case 'super_black_market_gift': {
      const targets = draft.superBlackMarketTargets;
      if (!targets) return null;
      const luckySeats = Array.from(
        new Set(
          [targets.seer_check, targets.witch_poison, targets.hunter_gun].filter(
            (n): n is number => n != null,
          ),
        ),
      ).sort((a, b) => a - b);
      if (luckySeats.length > 0) {
        return {
          kind: 'lucky_player',
          title: '幸運兒身分確認',
          affectedSeats: luckySeats,
        };
      }
      return null;
    }
    case 'evil_merchant_gift':
      if (draft.evilMerchantTarget != null) {
        return {
          kind: 'lucky_player',
          title: '幸運兒身分確認',
          affectedSeats: [draft.evilMerchantTarget],
        };
      }
      return null;
    case 'pandora_gift':
      if (draft.pandoraGiftTarget != null) {
        return {
          kind: 'pandora_recipient',
          title: '魔盒獲贈確認',
          affectedSeats: [draft.pandoraGiftTarget],
        };
      }
      return null;
    case 'awakened_witch_action':
      if (
        draft.awakenedWitchPoisonTarget != null &&
        draft.awakenedWitchHelpers &&
        draft.awakenedWitchHelpers.length > 0
      ) {
        return {
          kind: 'awakened_witch_helper',
          title: '協助者身分確認',
          affectedSeats: Array.from(new Set(draft.awakenedWitchHelpers)).sort((a, b) => a - b),
        };
      }
      return null;
    case 'wolf_girl_confess':
      if (round === 1 && draft.wolfGirlConfessTarget != null) {
        return {
          kind: 'wolf_girl_confessed',
          title: '表白對象確認',
          affectedSeats: [draft.wolfGirlConfessTarget],
        };
      }
      return null;
    case 'warden_wolf_trade': {
      const pair = draft.wardenTradePair;
      if (pair && pair[0] != null && pair[1] != null) {
        return {
          kind: 'warden_trade',
          title: '交易對象確認',
          affectedSeats: Array.from(new Set([pair[0], pair[1]])).sort((a, b) => a - b),
        };
      }
      return null;
    }
    case 'medium_channel':
      if (draft.mediumHeirSeat != null) {
        return {
          kind: 'medium_heir',
          title: '繼承者身分確認',
          affectedSeats: [draft.mediumHeirSeat],
        };
      }
      return null;
    case 'cupid_link': {
      const pair = draft.cupidLoversPair;
      if (round === 1 && pair && pair[0] != null && pair[1] != null) {
        return {
          kind: 'cupid_lovers',
          title: '情侶身分確認',
          affectedSeats: Array.from(new Set([pair[0], pair[1]])).sort((a, b) => a - b),
        };
      }
      return null;
    }
    case 'ghost_bride_link': {
      if (round !== 1) return null;
      // 分段確認：步驟 1（選新郎）後即通知新郎；步驟 2（選證婚人）後即通知證婚人
      if (step.stepId === 'ghost_bride_link' && draft.ghostBrideGroomTarget != null) {
        return {
          kind: 'ghost_bride_link',
          title: '新郎身分確認',
          affectedSeats: [draft.ghostBrideGroomTarget],
        };
      }
      if (step.stepId === 'ghost_bride_link_2' && draft.ghostBrideWitnessTarget != null) {
        return {
          kind: 'ghost_bride_link',
          title: '證婚人身分確認',
          affectedSeats: [draft.ghostBrideWitnessTarget],
        };
      }
      if (draft.ghostBrideGroomTarget != null && draft.ghostBrideWitnessTarget != null) {
        return {
          kind: 'ghost_bride_link',
          title: '連線身分確認',
          affectedSeats: Array.from(
            new Set([draft.ghostBrideGroomTarget, draft.ghostBrideWitnessTarget]),
          ).sort((a, b) => a - b),
        };
      }
      return null;
    }
    case 'scent_phantom_link': {
      const pair = draft.scentPhantomChainPair;
      if (round === 1 && pair && pair[0] != null && pair[1] != null) {
        return {
          kind: 'scent_phantom_link',
          title: '連線身分確認',
          affectedSeats: Array.from(new Set([pair[0], pair[1]])).sort((a, b) => a - b),
        };
      }
      return null;
    }
    case 'wolf_kill':
      if (draft.seedWolfInfectTarget != null) {
        return {
          kind: 'infected_or_converted',
          title: '附加狀態確認',
          affectedSeats: [draft.seedWolfInfectTarget],
        };
      }
      return null;
    case 'zombie_infect':
      if (draft.zombieInfectTargets && draft.zombieInfectTargets.length > 0) {
        return {
          kind: 'infected_or_converted',
          title: '附加狀態確認',
          affectedSeats: Array.from(new Set(draft.zombieInfectTargets)).sort((a, b) => a - b),
        };
      }
      return null;
    case 'awakened_gargoyle_convert': {
      const converted = Array.from(
        new Set(
          [
            ...(draft.awakenedGargoyleConvertTargets ?? []),
            draft.awakenedGargoyleConvertTarget,
          ].filter((n): n is number => n != null),
        ),
      ).sort((a, b) => a - b);
      if (converted.length > 0) {
        return {
          kind: 'infected_or_converted',
          title: '附加狀態確認',
          affectedSeats: converted,
        };
      }
      return null;
    }
    case 'jack_ripper_action':
      if (
        round === 1 &&
        boardId === '12p-jack-the-ripper-2' &&
        draft.jackRipperFanaticTarget != null
      ) {
        return {
          kind: 'jack_fanatic',
          title: '附加身分確認',
          affectedSeats: [draft.jackRipperFanaticTarget],
        };
      }
      return null;
    default:
      return null;
  }
}

/**
 * 資訊隔離鐵律：
 * 輪流確認環節只告知該玩家「是否獲得該附加身分／狀態」，
 * 絕不揭露禮物內容、另一半座號或轉化來源細節。
 */
export function getSeatTouchConfirmView(
  seatNumber: number,
  event: TouchConfirmEvent,
): SeatTouchConfirmView {
  const hasStatus = event.affectedSeats.includes(seatNumber);
  if (!hasStatus) {
    return {
      hasStatus: false,
      headline: '你沒有獲得附加身分',
      subline: '確認後請閉眼',
    };
  }

  switch (event.kind) {
    case 'lucky_player':
      return {
        hasStatus: true,
        headline: '你是幸運兒',
        subline: '請於後續幸運兒專屬步驟睜眼查看詳情',
      };
    case 'cupid_lovers':
      return {
        hasStatus: true,
        headline: '你成為了情侶',
        subline: '請於後續情侶相認步驟睜眼相認',
      };
    case 'ghost_bride_link':
      return {
        hasStatus: true,
        headline: '你成為了連線對象',
        subline: '請於後續專屬步驟睜眼確認',
      };
    case 'scent_phantom_link':
      return {
        hasStatus: true,
        headline: '你已被連線',
        subline: '請於後續專屬步驟睜眼確認',
      };
    case 'infected_or_converted':
      return {
        hasStatus: true,
        headline: '你已被轉化／感染',
        subline: '請記住你的附加狀態後閉眼',
      };
    case 'jack_fanatic':
      return {
        hasStatus: true,
        headline: '你成為了狂熱粉',
        subline: '請於後續相認步驟睜眼相認',
      };
    case 'pandora_recipient':
      return {
        hasStatus: true,
        headline: '你獲贈了魔盒',
        subline: '請於後續獲贈者專屬步驟睜眼查看道具',
      };
    case 'awakened_witch_helper':
      return {
        hasStatus: true,
        headline: '你被選為協助者',
        subline: '請於後續協助者步驟睜眼決定是否同意投毒',
      };
    case 'wolf_girl_confessed':
      return {
        hasStatus: true,
        headline: '你成為了被表白者',
        subline: '請於後續被表白者專屬步驟睜眼確認',
      };
    case 'warden_trade':
      return {
        hasStatus: true,
        headline: '你被選中進行交易',
        subline: '請於後續交易步驟睜眼確認並做決定',
      };
    case 'medium_heir':
      return {
        hasStatus: true,
        headline: '你成為了通靈繼承者',
        subline: '請於後續繼承者步驟睜眼查看技能',
      };
  }
}

/**
 * 線上語音法官「狼隊名單橫條」顯示判定：
 * 僅於夜間階段、當前步驟為狼隊共同睜眼步驟（wolf_kill）且處於互動操作態（非黑幕過渡）時顯示；
 * 其他非狼人步驟、單獨睜眼狼步驟及整個白天階段一律隱藏，徹底避免公共畫面洩露狼隊底牌。
 */
export function shouldShowOnlineWolfRoster(params: {
  phase: GamePhase;
  judgeMode: JudgeMode;
  actionType?: NightActionType | null;
  isStepActive?: boolean;
}): boolean {
  return (
    params.phase === 'night' &&
    params.judgeMode === 'online_judge' &&
    params.actionType === 'wolf_kill' &&
    (params.isStepActive ?? true)
  );
}

/**
 * 歷史紀錄抽屜底牌與夜間行動隔離判定：
 * 當本局為線上語音法官（且尚未進入復盤 game_over）或正處於傳閱發牌階段時，
 * 必須隱藏座位身分對照表、遮罩所有角色註記與夜間執行者／死因細節，僅保留公開死訊與白天投票事件。
 */
export function shouldMaskHistoryRoles(params: {
  phase: GamePhase;
  judgeMode: JudgeMode;
}): boolean {
  if (params.phase === 'pass_and_reveal') return true;
  return params.judgeMode === 'online_judge' && params.phase !== 'game_over';
}

/**
 * 手動裁決抽屜底牌鎖定判定：
 * 線上語音法官進行期間（非 game_over），強制鎖定 maskRoles=true 且不可切換顯示全場底牌。
 */
export function isSeatDrawerRoleMaskLocked(params: {
  phase: GamePhase;
  judgeMode: JudgeMode;
}): boolean {
  return params.judgeMode === 'online_judge' && params.phase !== 'game_over';
}

/**
 * 投票／技能目標座位按鈕底牌隱藏判定（如開槍、警徽交接）：
 * 線上語音法官模式下僅顯示座號與暱稱，隱藏目標角色名稱。
 */
export function shouldHideActionTargetRoles(params: { judgeMode: JudgeMode }): boolean {
  return params.judgeMode === 'online_judge';
}

const MASKED_WOLF_OPTIONAL_GOD_ROLES = new Set(['seer', 'witch', 'hunter', 'guard', 'idiot']);

/**
 * 判斷指定角色是否屬於《10 人局 - 假面之夜》五選三之選用神職。
 */
export function isMaskedWolfOptionalGodRole(
  boardId: string | undefined,
  roleId: string,
): boolean {
  return boardId === '10p-masked-wolf' && MASKED_WOLF_OPTIONAL_GOD_ROLES.has(roleId);
}

/**
 * 線上語音法官防聽聲辨位：判斷當前夜間步驟於遮罩（blackout）狀態下是否應啟動隨機秒數倒數，
 * 若期間無人點擊操作則自動無聲推進至下一步：
 * 1. 該步驟所有角色皆已標記為本局未上場（absentRoleIds，含線上發牌蓋牌與實體發牌跳過不指認）。
 * 2. 實體發牌首夜於《10 人局 - 假面之夜》，該選用神職步驟尚無人認領（若本局未上場，現場無人會點擊認領）。
 */
export function shouldAutoAdvanceAbsentStep(params: {
  boardId?: string;
  step: NightStepScript;
  round: number;
  dealMode: 'online_deal' | 'physical_deal';
  seats: PlayerSeat[];
  absentRoleIds: string[];
}): boolean {
  const { boardId, step, round, dealMode, seats, absentRoleIds } = params;
  if (step.actorRoleIds.length === 0) return false;

  if (
    absentRoleIds.length > 0 &&
    step.actorRoleIds.every((id) => absentRoleIds.includes(id))
  ) {
    return true;
  }

  if (
    boardId === '10p-masked-wolf' &&
    dealMode === 'physical_deal' &&
    round === 1 &&
    step.actorRoleIds.every((id) => isMaskedWolfOptionalGodRole(boardId, id))
  ) {
    const claimed = seats.some((s) => s.roleId != null && step.actorRoleIds.includes(s.roleId));
    if (!claimed) {
      return true;
    }
  }

  return false;
}

/**
 * 計算未上場神職步驟之防聽聲辨位隨機空等秒數（整數秒）：
 * 以 baseSeconds 為基準於 [max(5, base - 2), max(8, base + 4)] 區間隨機取樣，避免固定秒數暴露蓋牌資訊。
 */
export function computeAbsentStepAutoDelaySeconds(
  baseSeconds = 8,
  rng: () => number = Math.random,
): number {
  const safeBase = Math.max(5, Math.round(baseSeconds));
  const minSec = Math.max(5, safeBase - 2);
  const maxSec = Math.max(minSec + 3, safeBase + 4);
  const span = maxSec - minSec + 1;
  const r = Math.min(0.999999, Math.max(0, rng()));
  return minSec + Math.floor(r * span);
}
