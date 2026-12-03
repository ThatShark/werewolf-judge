import { getRoleById } from '../data/roles';
import type {
  CombatRuntimeState,
  ConversionRuntimeState,
  FinalBatchRuntimeState,
  GargoyleRuntimeState,
  HiddenWolfRuntimeState,
  MechWolfRuntimeState,
  PlayerSeat,
  ThirdPartySpecialRuntimeState,
  TreasureMasterRuntimeState,
} from './types';

/**
 * 開局不與狼隊見面的孤狼角色清單：
 * - 首夜實體發牌認人時，嚴禁在 `wolf_kill` 步驟與小狼一起錄入，必須於各自專屬步驟獨立認領。
 * - 未滿足入隊條件前，不計入「首夜狼人睜眼隊友」。
 */
export const LONE_WOLF_ROLE_IDS: ReadonlySet<string> = new Set([
  'eclipse_maid',
  'mech_wolf',
  'hidden_wolf',
  'gargoyle',
  'masked_wolf',
  'nine_tails_wolf',
  'grey_wolf_boss',
  'chameleon_wolf_king',
  'scent_phantom',
  'wolf_younger_brother',
  'pumpkin_ghost',
  'scarlet_wolf_king',
  'treasure_master',
]);

export function isLoneWolfRole(roleId: string | null | undefined): boolean {
  return Boolean(roleId && LONE_WOLF_ROLE_IDS.has(roleId));
}

export interface WolfTeamRuntimeContext {
  mechWolfState?: MechWolfRuntimeState;
  hiddenWolfState?: HiddenWolfRuntimeState;
  gargoyleState?: GargoyleRuntimeState;
  treasureMasterState?: TreasureMasterRuntimeState;
  combatState?: CombatRuntimeState;
  conversionState?: ConversionRuntimeState;
  thirdPartySpecialState?: ThirdPartySpecialRuntimeState;
  finalBatchState?: FinalBatchRuntimeState;
}

/** 判斷孤狼是否已滿足入狼隊條件（可與狼隊見面或接手刀人） */
export function isLoneWolfJoinedTeam(
  roleId: string | null | undefined,
  ctx: WolfTeamRuntimeContext = {},
): boolean {
  if (!roleId) return false;
  switch (roleId) {
    case 'mech_wolf':
      return Boolean(ctx.mechWolfState?.hasJoinedWolfTeam);
    case 'hidden_wolf':
      return Boolean(ctx.hiddenWolfState?.hasJoinedWolfTeam);
    case 'gargoyle':
      return Boolean(ctx.gargoyleState?.hasJoinedWolfTeam);
    case 'eclipse_maid':
      return Boolean(ctx.finalBatchState?.eclipseMaidJoinedTeam);
    case 'grey_wolf_boss':
      return Boolean(ctx.finalBatchState?.greyWolfBossJoinedTeam);
    case 'masked_wolf':
      return Boolean(ctx.thirdPartySpecialState?.maskedWolfJoinedTeam);
    case 'nine_tails_wolf':
      return Boolean(ctx.thirdPartySpecialState?.nineTailsJoinedTeam);
    case 'chameleon_wolf_king':
      return Boolean(ctx.conversionState?.chameleonJoinedTeam);
    case 'scent_phantom':
      return Boolean(ctx.conversionState?.scentPhantomJoinedTeam);
    case 'scarlet_wolf_king':
      return Boolean(ctx.combatState?.scarletWolfKingJoinedTeam);
    case 'treasure_master':
      return Boolean(ctx.treasureMasterState?.hasJoinedWolfTeam);
    case 'wolf_younger_brother':
      return Boolean(ctx.combatState?.wolfYoungerBrotherJoinedTeam);
    default:
      return false;
  }
}

/** 判斷座位是否為「第一晚狼人階段睜眼的團隊狼」（排除所有開局不見面的孤狼） */
export function isFirstNightWakingWolf(seat: PlayerSeat | undefined): boolean {
  if (!seat || !seat.roleId) return false;
  if (isLoneWolfRole(seat.roleId)) return false;
  return getRoleById(seat.roleId)?.faction === 'wolf';
}

/**
 * 取得「當晚於狼人階段共同睜眼／已入狼隊」的狼隊友座位清單：
 * - 預設包含所有非孤狼的原生狼人
 * - 已入隊的孤狼
 * - 透過種狼感染、野孩子變狼、覺醒孤獨少女變狼、影子繼承狼人、超級黑市商人變狼、或原狼全滅後入隊的覺醒石像鬼轉化者
 */
export function getWakingWolfTeammateSeats(
  seats: PlayerSeat[],
  ctx: WolfTeamRuntimeContext = {},
  options: { aliveOnly?: boolean } = {},
): PlayerSeat[] {
  const { aliveOnly = false } = options;
  const hasAliveNativeWolf = seats.some(
    (s) => s.isAlive && s.roleId !== null && !isLoneWolfRole(s.roleId) && getRoleById(s.roleId)?.faction === 'wolf',
  );
  return seats
    .filter((seat) => {
      if (aliveOnly && !seat.isAlive) return false;
      if (!seat.roleId) return false;
      if (seat.statuses.infectedBySeedWolf) return true;
      if (seat.statuses.convertedByAwakenedGargoyle) return !hasAliveNativeWolf;
      if (
        seat.roleId === 'super_black_market_merchant' &&
        ctx.thirdPartySpecialState?.superBlackMarketTurnedWolf
      ) {
        return true;
      }
      if (seat.roleId === 'wild_child' && ctx.conversionState?.wildChildTurnedWolf) {
        return true;
      }
      if (
        seat.roleId === 'awakened_lonely_girl' &&
        (ctx.conversionState?.awakenedLonelyGirlStatus === 'wolf' ||
          (ctx.conversionState?.awakenedLonelyGirlStatus === 'inherited' &&
            getRoleById(ctx.conversionState.awakenedLonelyGirlInheritedRoleId)?.faction === 'wolf'))
      ) {
        return true;
      }
      if (
        seat.roleId === 'shadow' &&
        ctx.conversionState?.shadowInheritedRoleId &&
        getRoleById(ctx.conversionState.shadowInheritedRoleId)?.faction === 'wolf'
      ) {
        return true;
      }
      if (
        ctx.conversionState?.chameleonWolfSeat === seat.seatNumber &&
        ctx.conversionState.chameleonOriginalRoleId === 'chameleon_wolf_king'
      ) {
        return Boolean(ctx.conversionState.chameleonJoinedTeam);
      }
      if (isLoneWolfRole(seat.roleId)) {
        return isLoneWolfJoinedTeam(seat.roleId, ctx);
      }
      return getRoleById(seat.roleId)?.faction === 'wolf';
    })
    .sort((a, b) => a.seatNumber - b.seatNumber);
}

/**
 * 單一真相來源：判斷座位目前是否屬於狼人陣營
 * （統一考量種狼感染、覺醒石像鬼轉化、野孩子變狼、覺醒孤獨少女變狼、超級黑市商人變狼與原始狼人身分）
 */
export function isSeatEffectiveWolf(
  seat: PlayerSeat | undefined,
  options: {
    conversionState?: ConversionRuntimeState;
    thirdPartySpecialState?: ThirdPartySpecialRuntimeState;
  } = {},
): boolean {
  if (!seat || !seat.roleId) return false;
  if (
    seat.statuses.infectedBySeedWolf ||
    seat.statuses.convertedByAwakenedGargoyle ||
    seat.statuses.isPuppetized
  ) {
    return true;
  }
  if (
    seat.roleId === 'super_black_market_merchant' &&
    options.thirdPartySpecialState?.superBlackMarketTurnedWolf
  ) {
    return true;
  }
  if (seat.roleId === 'wild_child' && options.conversionState?.wildChildTurnedWolf) {
    return true;
  }
  if (
    seat.roleId === 'awakened_lonely_girl' &&
    options.conversionState?.awakenedLonelyGirlStatus === 'wolf'
  ) {
    return true;
  }
  if (
    seat.roleId === 'awakened_lonely_girl' &&
    options.conversionState?.awakenedLonelyGirlStatus === 'inherited' &&
    options.conversionState.awakenedLonelyGirlInheritedRoleId
  ) {
    return getRoleById(options.conversionState.awakenedLonelyGirlInheritedRoleId)?.faction === 'wolf';
  }
  if (
    seat.roleId === 'avenger' &&
    options.conversionState?.avengerAlignedFaction === 'wolf'
  ) {
    return true;
  }
  if (
    seat.roleId === 'shadow' &&
    options.conversionState?.shadowInheritedRoleId
  ) {
    return getRoleById(options.conversionState.shadowInheritedRoleId)?.faction === 'wolf';
  }
  if (
    options.conversionState?.chameleonWolfSeat === seat.seatNumber &&
    options.conversionState.chameleonOriginalRoleId === 'chameleon_wolf_king'
  ) {
    return true;
  }
  return getRoleById(seat.roleId)?.faction === 'wolf';
}

/** 判斷場上除了指定孤狼角色外，是否已無任何其他存活狼人（供孤狼入隊判定共用） */
export function hasNoOtherAliveWolves(
  seats: PlayerSeat[],
  excludedRoleId: string,
  options: {
    conversionState?: ConversionRuntimeState;
    thirdPartySpecialState?: ThirdPartySpecialRuntimeState;
  } = {},
): boolean {
  return !seats.some(
    (s) => s.isAlive && s.roleId !== excludedRoleId && isSeatEffectiveWolf(s, options),
  );
}
