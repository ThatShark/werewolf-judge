import { getRoleById } from '../data/roles';
import type {
  NewMoonEventCategory,
  NewMoonEventCount,
  NewMoonEventDefinition,
  NewMoonRuntimeState,
  NewMoonTriggeredEvent,
  NightHistoryEntry,
  PlayerSeat,
} from './types';

export const NEW_MOON_ADVENT_BOARD_ID = '12p-new-moon-advent' as const;
export const SHAITU_NEW_MOON_BOARD_ID = '12p-shaitu-new-moon' as const;

export type NewMoonBoardId = typeof NEW_MOON_ADVENT_BOARD_ID | typeof SHAITU_NEW_MOON_BOARD_ID;

export const NEW_MOON_BOARD_IDS: readonly NewMoonBoardId[] = [
  NEW_MOON_ADVENT_BOARD_ID,
  SHAITU_NEW_MOON_BOARD_ID,
];

export const NEW_MOON_CATEGORY_LABELS: Record<NewMoonEventCategory, string> = {
  role_change: '改變身分',
  victory_change: '獲勝條件',
  skill: '技能事件',
  info: '訊息事件',
  night_chat: '夜晚交流',
  other: '特殊事件',
};

export const NEW_MOON_CATEGORY_ORDER: readonly NewMoonEventCategory[] = [
  'role_change',
  'victory_change',
  'skill',
  'info',
  'night_chat',
  'other',
];

/** 12 人局 - 新月降臨 / 雙月奇境：完整 41 個新月事件池 */
export const NEW_MOON_ADVENT_EVENTS: readonly NewMoonEventDefinition[] = [
  // 一、改變角色身分事件（9）
  {
    id: 'nm_adv_radiant_legacy',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '光耀傳承',
    category: 'role_change',
    description: '公布該事件後，隨機一名平民變成守衛。',
    timingTag: '立即生效',
  },
  {
    id: 'nm_adv_divine_seer',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '神示先知',
    category: 'role_change',
    description: '公布該事件後，隨機一名平民變成預言家。',
    timingTag: '立即生效',
  },
  {
    id: 'nm_adv_grave_whisper',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '墓中低語',
    category: 'role_change',
    description: '公布該事件後，隨機一名平民變成守墓人。',
    timingTag: '立即生效',
  },
  {
    id: 'nm_adv_voodoo_blessing',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '巫毒加身',
    category: 'role_change',
    description: '公布該事件後，隨機一名狼人變成狼巫。',
    timingTag: '立即生效',
  },
  {
    id: 'nm_adv_winter_king',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '冬王晉升',
    category: 'role_change',
    description: '公布該事件後，隨機一名狼人變成狼王。',
    timingTag: '立即生效',
  },
  {
    id: 'nm_adv_astral_shift',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '星體轉移',
    category: 'role_change',
    description: '公布該事件後，隨機兩名玩家互相交換身分，互換玩家不會知道彼此號碼。',
    timingTag: '立即生效',
  },
  {
    id: 'nm_adv_male_swap',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '陽性錯亂',
    category: 'role_change',
    description: '公布該事件後，隨機兩名男性玩家互相交換身分，互換玩家不會知道彼此號碼。',
    timingTag: '立即生效',
  },
  {
    id: 'nm_adv_female_swap',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '陰性錯亂',
    category: 'role_change',
    description: '公布該事件後，隨機兩名女性玩家互相交換身分，互換玩家不會知道彼此號碼。',
    timingTag: '立即生效',
  },
  {
    id: 'nm_adv_cross_gender_swap',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '異性自我',
    category: 'role_change',
    description: '公布該事件後，隨機一名女性玩家和一名男性玩家互相交換身分，互換玩家不會知道彼此號碼。',
    timingTag: '立即生效',
  },

  // 二、改變獲勝條件事件（8）
  {
    id: 'nm_adv_shaved_wolf',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '剃毛了',
    category: 'victory_change',
    description: '公布該事件後，隨機一名狼人的勝利條件與好人陣營相同。',
    timingTag: '常駐生效',
  },
  {
    id: 'nm_adv_furry_villager',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '長毛了',
    category: 'victory_change',
    description: '公布該事件後，隨機一名平民的勝利條件與狼人陣營相同。',
    timingTag: '常駐生效',
  },
  {
    id: 'nm_adv_off_work',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '到點下班',
    category: 'victory_change',
    description: '只要有好人陣營玩家存活到第三天結束後，好人陣營直接獲勝。',
    timingTag: '第3天結算',
  },
  {
    id: 'nm_adv_into_night',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '掩光入夜',
    category: 'victory_change',
    description: '只要有好人陣營玩家存活到第三天結束後，好人陣營直接獲勝。',
    timingTag: '第3天結算',
  },
  {
    id: 'nm_adv_blind_eye',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '盲目之眼',
    category: 'victory_change',
    description: '只要預言家出局，狼人陣營直接獲勝。',
    timingTag: '常駐生效',
  },
  {
    id: 'nm_adv_anti_magic',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '禁魔領域',
    category: 'victory_change',
    description: '只要女巫出局，狼人陣營直接獲勝。',
    timingTag: '常駐生效',
  },
  {
    id: 'nm_adv_inhuman_hunt',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '非人獵場',
    category: 'victory_change',
    description: '只要獵人出局，狼人陣營直接獲勝。',
    timingTag: '常駐生效',
  },
  {
    id: 'nm_adv_great_wisdom',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '大智非愚',
    category: 'victory_change',
    description: '只要白痴出局，狼人陣營直接獲勝。',
    timingTag: '常駐生效',
  },

  // 三、技能事件（6）
  {
    id: 'nm_adv_equal_power',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '權責對等',
    category: 'skill',
    description: '警長的放逐票為 2.5 票，但是警長會在下一晚出局。',
    timingTag: '常駐／下夜',
  },
  {
    id: 'nm_adv_double_vote',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '連環指控',
    category: 'skill',
    description: '白天放逐發言階段結束後，進行 2 輪放逐投票。',
    timingTag: '當日生效',
  },
  {
    id: 'nm_adv_adjacent_only',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '咫尺天涯',
    category: 'skill',
    description: '公布該事件後，所有技能目標（包括狼人刀口）只能選擇自己相鄰的玩家，女巫的解藥除外。',
    timingTag: '常駐生效',
  },
  {
    id: 'nm_adv_happy_planet',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '快樂星球',
    category: 'skill',
    description:
      '公布該事件後的下一晚開始，所有角色獲得增益：狼人每晚能刀兩人；預言家每晚可查驗兩人；女巫每晚獲得一瓶毒藥；獵人出局時可開兩次槍；白痴和平民的放逐投票數視為兩票。',
    timingTag: '下夜起常駐',
  },
  {
    id: 'nm_adv_guns_for_all',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '開火普及',
    category: 'skill',
    description: '所有好人玩家都有一把槍。（獵人還是只有一把。）',
    timingTag: '常駐生效',
  },
  {
    id: 'nm_adv_witchcraft_boom',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '巫術盛行',
    category: 'skill',
    description:
      '公布該事件後的下一晚開始，每晚隨機一名存活玩家獲得毒藥技能，每位玩家只能額外獲得一瓶毒藥，獲得的毒藥只能當晚使用。',
    timingTag: '下夜起常駐',
  },

  // 四、訊息事件（6）
  {
    id: 'nm_adv_star_track',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '星軌存續',
    category: 'info',
    description: '只有第二天公布夜晚結果時，公布預言家是否存活。',
    timingTag: '第2天公布',
  },
  {
    id: 'nm_adv_wolf_count',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '狼軍報數',
    category: 'info',
    description: '只有第三天公布夜晚結果時，公布場上剩餘狼人陣營玩家的數量。',
    timingTag: '第3天公布',
  },
  {
    id: 'nm_adv_villager_count',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '人口普查',
    category: 'info',
    description: '只有第三天公布夜晚結果時，公布場上剩餘平民玩家的數量。',
    timingTag: '第3天公布',
  },
  {
    id: 'nm_adv_god_count',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '清點神譜',
    category: 'info',
    description: '只有第三天公布夜晚結果時，公布場上剩餘神職玩家的數量。',
    timingTag: '第3天公布',
  },
  {
    id: 'nm_adv_honest_ouija',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '誠實筆仙',
    category: 'info',
    description: '從第二天開始，每天天亮時公布預言家是否查驗到狼人。',
    timingTag: '第2天起',
  },
  {
    id: 'nm_adv_all_reveal',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '眾生皆愚',
    category: 'info',
    description: '所有出局玩家都要翻牌顯示真實身分。',
    timingTag: '常駐生效',
  },

  // 五、夜晚交流事件（12）
  {
    id: 'nm_adv_unexpected_meet',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '意外碰面',
    category: 'night_chat',
    description: '只發生在第二晚最後階段，隨機一名存活的狼人陣營玩家與一名存活的好人陣營玩家見面交流。',
    timingTag: '第2晚最後',
  },
  {
    id: 'nm_adv_spirit_glimpse',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '靈界一瞥',
    category: 'night_chat',
    description: '只發生在第二晚最後階段，隨機兩名存活的神職玩家見面交流。',
    timingTag: '第2晚最後',
  },
  {
    id: 'nm_adv_quiet_meeting',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '悄聲密會',
    category: 'night_chat',
    description: '只發生在第二晚最後階段，隨機兩名存活的平民玩家見面交流。',
    timingTag: '第2晚最後',
  },
  {
    id: 'nm_adv_light_dark_clash',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '光暗相激',
    category: 'night_chat',
    description: '只發生在第二晚最後階段，隨機一名存活的狼人陣營玩家與一名存活的神職玩家見面交流。',
    timingTag: '第2晚最後',
  },
  {
    id: 'nm_adv_midnight_soul',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '夜半激魂',
    category: 'night_chat',
    description: '只發生在第二晚最後階段，隨機一名存活的狼人陣營玩家與一名存活的平民玩家見面交流。',
    timingTag: '第2晚最後',
  },
  {
    id: 'nm_adv_honest_light',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '坦承之光',
    category: 'night_chat',
    description: '公布該事件後，隨機兩名玩家知道彼此具體身分。',
    timingTag: '立即生效',
  },
  {
    id: 'nm_adv_male_bond',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '與子同袍',
    category: 'night_chat',
    description: '公布該事件後，隨機兩名男性玩家知道彼此具體身分。',
    timingTag: '立即生效',
  },
  {
    id: 'nm_adv_female_telepathy',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '心有靈犀',
    category: 'night_chat',
    description: '公布該事件後，隨機兩名女性玩家知道彼此具體身分。',
    timingTag: '立即生效',
  },
  {
    id: 'nm_adv_grow_old_together',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '與子偕老',
    category: 'night_chat',
    description: '公布該事件後，隨機一名女性玩家和一名男性玩家知道彼此具體身分。',
    timingTag: '立即生效',
  },
  {
    id: 'nm_adv_brotherhood',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '兄弟情誼',
    category: 'night_chat',
    description: '公布該事件後，隨機兩名男性玩家見面交流。',
    timingTag: '立即生效',
  },
  {
    id: 'nm_adv_boudoir_chat',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '閨房密話',
    category: 'night_chat',
    description: '公布該事件後，隨機兩名女性玩家見面交流。',
    timingTag: '立即生效',
  },
  {
    id: 'nm_adv_under_mistletoe',
    boardId: NEW_MOON_ADVENT_BOARD_ID,
    name: '槲寄生下',
    category: 'night_chat',
    description: '公布該事件後，隨機一名女性玩家和一名男性玩家見面交流。',
    timingTag: '立即生效',
  },
];

/** 12 人局 - 率土新月 / 西遊新月：完整 15 個新月事件池 */
export const SHAITU_NEW_MOON_EVENTS: readonly NewMoonEventDefinition[] = [
  // 一、改變角色身分事件（2）
  {
    id: 'nm_sha_lone_savior',
    boardId: SHAITU_NEW_MOON_BOARD_ID,
    name: '單騎救主 / 俺老孫來也',
    category: 'role_change',
    description: '公布該事件後，隨機一名平民玩家變成覺醒獵人。',
    timingTag: '立即生效',
  },
  {
    id: 'nm_sha_warlord',
    boardId: SHAITU_NEW_MOON_BOARD_ID,
    name: '梟雄 / 大聖鬧天宮',
    category: 'role_change',
    description:
      '公布該事件後，隨機一名狼人變成第三方陣營，被查驗為金水。在下一晚開始，每晚最後階段單獨睜眼並獲得額外狼刀。勝利條件改為「所有其他玩家出局」。',
    timingTag: '下夜起常駐',
  },

  // 二、改變獲勝條件事件（2）
  {
    id: 'nm_sha_huarong',
    boardId: SHAITU_NEW_MOON_BOARD_ID,
    name: '華容道 / 真經在手直接贏',
    category: 'victory_change',
    description: '在第三天公布夜晚出局訊息後，只要預言家還存活，則好人陣營直接獲勝。',
    timingTag: '第3天結算',
  },
  {
    id: 'nm_sha_sima_zhao',
    boardId: SHAITU_NEW_MOON_BOARD_ID,
    name: '司馬昭之心 / 照妖反噬',
    category: 'victory_change',
    description: '公布該事件後，隨機一名存活狼人翻牌顯示其真實身分。如果該狼人白天被放逐出局，則狼人陣營獲勝。',
    timingTag: '常駐生效',
  },

  // 三、技能事件（4）
  {
    id: 'nm_sha_borrow_arrows',
    boardId: SHAITU_NEW_MOON_BOARD_ID,
    name: '草船借箭 / 吃俺老孫一棒',
    category: 'skill',
    description: '公布該事件後，每晚被狼刀出局的好人能獲得一把槍。',
    timingTag: '常駐生效',
  },
  {
    id: 'nm_sha_sharp_blade',
    boardId: SHAITU_NEW_MOON_BOARD_ID,
    name: '寶刀未老 / 這一棒你躲不了',
    category: 'skill',
    description: '公布該事件的下一個夜晚，狼隊攻擊的目標必定出局。',
    timingTag: '下夜生效',
  },
  {
    id: 'nm_sha_bitter_ploy',
    boardId: SHAITU_NEW_MOON_BOARD_ID,
    name: '苦肉計 / 緊箍咒',
    category: 'skill',
    description:
      '公布該事件後，若在放逐投票階段將自己放逐出局，可以獲得一把槍。帶有狼槍的狼人、覺醒獵人和昨天晚上有魅惑目標的狼美人除外。',
    timingTag: '常駐生效',
  },
  {
    id: 'nm_sha_dream_murder',
    boardId: SHAITU_NEW_MOON_BOARD_ID,
    name: '夢中殺人 / 黃風怪妖風附體',
    category: 'skill',
    description:
      '公布該事件後，每晚隨機有一名存活玩家獲得狼刀，當晚必須發動。無法被女巫看到刀口，但是攝夢人可以攝住，可以刀狼美人。每位玩家只能獲得一次。若遇到偷渡陰平 / 夜渡通天河，是先見面後刀人。',
    timingTag: '常駐生效',
  },

  // 四、訊息事件（2）
  {
    id: 'nm_sha_longzhong',
    boardId: SHAITU_NEW_MOON_BOARD_ID,
    name: '隆中對 / 火眼金睛',
    category: 'info',
    description: '公布該事件的下一個白天，公布狼人、神職、平民各剩餘數量。',
    timingTag: '隔日公布',
  },
  {
    id: 'nm_sha_baidi_entrust',
    boardId: SHAITU_NEW_MOON_BOARD_ID,
    name: '白帝託孤 / 傳袈裟',
    category: 'info',
    description: '公布該事件後，取得警徽的玩家翻牌顯示真實身分，同時警徽只能交給鄰近的存活玩家。',
    timingTag: '常駐生效',
  },

  // 五、夜晚交流事件（1）
  {
    id: 'nm_sha_secret_crossing',
    boardId: SHAITU_NEW_MOON_BOARD_ID,
    name: '偷渡陰平 / 夜渡通天河',
    category: 'night_chat',
    description: '公布該事件的下一個夜晚最後階段，隨機一名存活的狼人陣營玩家與一名存活的好人陣營玩家見面交流。',
    timingTag: '下夜最後',
  },

  // 六、其他事件（4）
  {
    id: 'nm_sha_yuanmen_shot',
    boardId: SHAITU_NEW_MOON_BOARD_ID,
    name: '轅門射戟 / 天雷連坐',
    category: 'other',
    description: '公布該事件後，只要當天神職被放逐，隨機一名狼人一同出局。',
    timingTag: '當日生效',
  },
  {
    id: 'nm_sha_phoenix_pavilion',
    boardId: SHAITU_NEW_MOON_BOARD_ID,
    name: '鳳儀亭 / 盤絲洞點名',
    category: 'other',
    description: '公布該事件的當天，只能選擇狼美人相鄰的存活玩家放逐。',
    timingTag: '當日生效',
  },
  {
    id: 'nm_sha_puppet_emperor',
    boardId: SHAITU_NEW_MOON_BOARD_ID,
    name: '挾天子以令諸侯 / 天庭亂封官',
    category: 'other',
    description:
      '公布該事件後，每天天亮公布出局訊息後，強制警長將警徽移交給隨機一名存活玩家，若場上沒有警徽會自動生成警徽。',
    timingTag: '每日天亮',
  },
  {
    id: 'nm_sha_three_angers',
    boardId: SHAITU_NEW_MOON_BOARD_ID,
    name: '三氣周瑜 / 唐僧念經',
    category: 'other',
    description: '公布該事件後，每天天亮公布出局訊息後，隨機三名玩家的白天發言時間改為僅 21 秒。',
    timingTag: '每日天亮',
  },
];

const POOLS_BY_BOARD_ID: Record<NewMoonBoardId, readonly NewMoonEventDefinition[]> = {
  [NEW_MOON_ADVENT_BOARD_ID]: NEW_MOON_ADVENT_EVENTS,
  [SHAITU_NEW_MOON_BOARD_ID]: SHAITU_NEW_MOON_EVENTS,
};

export function isNewMoonBoard(boardId: string | null | undefined): boardId is NewMoonBoardId {
  return boardId === NEW_MOON_ADVENT_BOARD_ID || boardId === SHAITU_NEW_MOON_BOARD_ID;
}

export function getNewMoonEventPool(boardId: string | null | undefined): NewMoonEventDefinition[] {
  if (!isNewMoonBoard(boardId)) return [];
  return [...POOLS_BY_BOARD_ID[boardId]];
}

export function getNewMoonEventById(
  boardId: string | null | undefined,
  eventId: string,
): NewMoonEventDefinition | undefined {
  if (!isNewMoonBoard(boardId)) return undefined;
  return POOLS_BY_BOARD_ID[boardId].find((e) => e.id === eventId);
}

export function createInitialNewMoonState(): NewMoonRuntimeState {
  return {
    recordsByRound: {},
    usedEventIds: [],
    shortSpeakSeatsByRound: {},
  };
}

export function normalizeNewMoonState(raw: unknown): NewMoonRuntimeState {
  const base = createInitialNewMoonState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const obj = raw as Record<string, unknown>;

  const recordsByRound: Record<number, NewMoonTriggeredEvent[]> = {};
  if (obj.recordsByRound && typeof obj.recordsByRound === 'object' && !Array.isArray(obj.recordsByRound)) {
    for (const [key, val] of Object.entries(obj.recordsByRound as Record<string, unknown>)) {
      const roundNum = Number(key);
      if (!Number.isInteger(roundNum) || roundNum < 1 || !Array.isArray(val)) continue;
      const validItems = val.filter(
        (item): item is NewMoonTriggeredEvent =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof (item as NewMoonTriggeredEvent).eventId === 'string' &&
              typeof (item as NewMoonTriggeredEvent).name === 'string' &&
              typeof (item as NewMoonTriggeredEvent).description === 'string',
          ),
      );
      if (validItems.length > 0) {
        recordsByRound[roundNum] = validItems.map((item) => ({
          ...item,
          triggeredRound:
            typeof item.triggeredRound === 'number' && Number.isFinite(item.triggeredRound)
              ? item.triggeredRound
              : roundNum,
        }));
      }
    }
  }

  const derivedUsed = new Set<string>();
  for (const events of Object.values(recordsByRound)) {
    for (const ev of events) {
      derivedUsed.add(ev.eventId);
    }
  }
  if (Array.isArray(obj.usedEventIds)) {
    for (const id of obj.usedEventIds) {
      if (typeof id === 'string' && id.trim().length > 0) {
        derivedUsed.add(id);
      }
    }
  }

  const shortSpeakSeatsByRound: Record<number, number[]> = {};
  if (
    obj.shortSpeakSeatsByRound &&
    typeof obj.shortSpeakSeatsByRound === 'object' &&
    !Array.isArray(obj.shortSpeakSeatsByRound)
  ) {
    for (const [key, val] of Object.entries(obj.shortSpeakSeatsByRound as Record<string, unknown>)) {
      const roundNum = Number(key);
      if (!Number.isInteger(roundNum) || roundNum < 1 || !Array.isArray(val)) continue;
      const nums = val.filter((n): n is number => typeof n === 'number' && Number.isInteger(n));
      if (nums.length > 0) {
        shortSpeakSeatsByRound[roundNum] = nums;
      }
    }
  }

  return {
    recordsByRound,
    usedEventIds: Array.from(derivedUsed),
    shortSpeakSeatsByRound,
  };
}

/**
 * 判斷指定回合天亮時是否應自動抽取新月事件：
 * - newMoonEventCount === 1（預設）：僅第一晚天亮觸發 1 個
 * - newMoonEventCount === 2：第一晚抽 1 個 ＋ 第二晚再抽 1 個不重複事件
 */
export function shouldTriggerNewMoonOnNight(
  boardId: string | null | undefined,
  round: number,
  eventCount: NewMoonEventCount = 1,
): boolean {
  if (!isNewMoonBoard(boardId)) return false;
  if (round < 1) return false;
  return round <= eventCount;
}

function shuffleWithRng<T>(items: readonly T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function toTriggeredEvent(
  def: NewMoonEventDefinition,
  round: number,
  isManual = false,
): NewMoonTriggeredEvent {
  return {
    eventId: def.id,
    name: def.name,
    category: def.category,
    description: def.description,
    timingTag: def.timingTag,
    triggeredRound: round,
    ...(isManual ? { isManual: true } : {}),
  };
}

export interface DrawNewMoonEventsOptions {
  boardId: string | null | undefined;
  count: number;
  round: number;
  usedEventIds?: readonly string[];
  rng?: () => number;
}

/**
 * 從指定新月板事件池中隨機抽取 count 個不重複事件，並優先排除 usedEventIds 確保單局不重複抽取。
 */
export function drawNewMoonEvents(options: DrawNewMoonEventsOptions): NewMoonTriggeredEvent[] {
  const { boardId, round, usedEventIds = [], rng = Math.random } = options;
  const pool = getNewMoonEventPool(boardId);
  const targetCount = Math.max(0, Math.floor(options.count));
  if (pool.length === 0 || targetCount === 0) return [];

  const usedSet = new Set(usedEventIds);
  const freshPool = pool.filter((ev) => !usedSet.has(ev.id));
  const picked: NewMoonEventDefinition[] = [];

  for (const ev of shuffleWithRng(freshPool, rng)) {
    if (picked.length >= targetCount) break;
    picked.push(ev);
  }

  // 極端情境下若未抽池不足，再從其他池補齊且保證本次回傳內絕不重複
  if (picked.length < targetCount) {
    const pickedIds = new Set(picked.map((e) => e.id));
    const fallbackPool = pool.filter((ev) => !pickedIds.has(ev.id));
    for (const ev of shuffleWithRng(fallbackPool, rng)) {
      if (picked.length >= targetCount) break;
      picked.push(ev);
    }
  }

  return picked.map((def) => toTriggeredEvent(def, round, false));
}

function rebuildUsedEventIds(recordsByRound: Record<number, NewMoonTriggeredEvent[]>): string[] {
  const ids = new Set<string>();
  const rounds = Object.keys(recordsByRound)
    .map(Number)
    .sort((a, b) => a - b);
  for (const r of rounds) {
    for (const ev of recordsByRound[r] ?? []) {
      ids.add(ev.eventId);
    }
  }
  return Array.from(ids);
}

/**
 * 針對指定輪次執行隨機抽取（或重抽），自動排除其他輪次已抽過的事件，維持單局不重複。
 */
export function applyNewMoonDrawForRound(
  currentState: NewMoonRuntimeState | null | undefined,
  options: {
    boardId: string | null | undefined;
    round: number;
    count?: number;
    excludeCurrentRoundOnReroll?: boolean;
    rng?: () => number;
  },
): { state: NewMoonRuntimeState; drawnEvents: NewMoonTriggeredEvent[] } {
  const base = normalizeNewMoonState(currentState);
  const {
    boardId,
    round,
    count = 1,
    excludeCurrentRoundOnReroll = true,
    rng = Math.random,
  } = options;

  if (!isNewMoonBoard(boardId)) {
    return { state: base, drawnEvents: [] };
  }

  // 收集其他輪次已用過的事件 ID；重抽時預設也暫時避開本輪原本事件，讓法官按下「重抽」必然換新卡
  const otherRoundsUsed = new Set<string>();
  for (const [rKey, events] of Object.entries(base.recordsByRound)) {
    const rNum = Number(rKey);
    if (rNum !== round) {
      for (const ev of events) otherRoundsUsed.add(ev.eventId);
    }
  }

  const excludeSet = new Set<string>(otherRoundsUsed);
  if (excludeCurrentRoundOnReroll) {
    for (const ev of base.recordsByRound[round] ?? []) {
      excludeSet.add(ev.eventId);
    }
  }

  let drawnEvents = drawNewMoonEvents({
    boardId,
    count,
    round,
    usedEventIds: Array.from(excludeSet),
    rng,
  });

  // 確保不與其他輪次衝突（僅在其他輪次以外無卡可抽時才降級）
  const pool = getNewMoonEventPool(boardId);
  if (
    drawnEvents.some((ev) => otherRoundsUsed.has(ev.eventId)) &&
    pool.length - otherRoundsUsed.size >= count
  ) {
    drawnEvents = drawNewMoonEvents({
      boardId,
      count,
      round,
      usedEventIds: Array.from(otherRoundsUsed),
      rng,
    });
  }

  const nextRecords: Record<number, NewMoonTriggeredEvent[]> = {
    ...base.recordsByRound,
    [round]: drawnEvents,
  };

  return {
    state: {
      ...base,
      recordsByRound: nextRecords,
      usedEventIds: rebuildUsedEventIds(nextRecords),
    },
    drawnEvents,
  };
}

/**
 * 法官手動指定該輪新月事件（同步線下實體抽卡）。
 */
export function setManualNewMoonEventsForRound(
  currentState: NewMoonRuntimeState | null | undefined,
  options: {
    boardId: string | null | undefined;
    round: number;
    eventIds: readonly string[];
  },
): { state: NewMoonRuntimeState; selectedEvents: NewMoonTriggeredEvent[] } {
  const base = normalizeNewMoonState(currentState);
  const { boardId, round, eventIds } = options;
  if (!isNewMoonBoard(boardId)) {
    return { state: base, selectedEvents: [] };
  }

  const seen = new Set<string>();
  const selectedEvents: NewMoonTriggeredEvent[] = [];
  for (const id of eventIds) {
    if (seen.has(id)) continue;
    const def = getNewMoonEventById(boardId, id);
    if (!def) continue;
    seen.add(id);
    selectedEvents.push(toTriggeredEvent(def, round, true));
  }

  const nextRecords: Record<number, NewMoonTriggeredEvent[]> = {
    ...base.recordsByRound,
  };
  if (selectedEvents.length > 0) {
    nextRecords[round] = selectedEvents;
  } else {
    delete nextRecords[round];
  }

  return {
    state: {
      ...base,
      recordsByRound: nextRecords,
      usedEventIds: rebuildUsedEventIds(nextRecords),
    },
    selectedEvents,
  };
}

export function getAllTriggeredNewMoonEvents(
  state: NewMoonRuntimeState | null | undefined,
): NewMoonTriggeredEvent[] {
  if (!state?.recordsByRound) return [];
  const rounds = Object.keys(state.recordsByRound)
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 1)
    .sort((a, b) => a - b);
  const all: NewMoonTriggeredEvent[] = [];
  for (const r of rounds) {
    all.push(...(state.recordsByRound[r] ?? []));
  }
  return all;
}

export function getNewMoonEventsForRound(
  state: NewMoonRuntimeState | null | undefined,
  round: number,
): NewMoonTriggeredEvent[] {
  return state?.recordsByRound?.[round] ?? [];
}

export function hasActiveNewMoonEvent(
  state: NewMoonRuntimeState | null | undefined,
  eventId: string,
): boolean {
  return getAllTriggeredNewMoonEvents(state).some((ev) => ev.eventId === eventId);
}

/**
 * 若「權責對等」已觸發，警長放逐票自動調整為 2.5 票。
 */
export function getEffectiveSheriffVoteWeightWithNewMoon(
  baseWeight: number,
  newMoonState?: NewMoonRuntimeState | null,
): number {
  if (hasActiveNewMoonEvent(newMoonState, 'nm_adv_equal_power')) {
    return 2.5;
  }
  return baseWeight;
}

/**
 * 三氣周瑜 / 唐僧念經：從存活座位中隨機抽出最多 3 名 21 秒發言玩家。
 */
export function rollShortSpeakSeatsForRound(
  seats: readonly PlayerSeat[],
  rng: () => number = Math.random,
): number[] {
  const aliveSeats = seats.filter((s) => s.isAlive).map((s) => s.seatNumber);
  return shuffleWithRng(aliveSeats, rng)
    .slice(0, Math.min(3, aliveSeats.length))
    .sort((a, b) => a - b);
}

export interface NewMoonDayInsight {
  eventId: string;
  eventName: string;
  tone: 'info' | 'warning' | 'good' | 'wolf';
  text: string;
}

/**
 * 依據本局已觸發的新月事件，於指定白天計算應向全場公布的即時輔助情報。
 * 所有回傳內容皆為依官方規則應公開宣布之資訊（不外洩任何未公開底牌）。
 */
export function computeNewMoonDayInsights(input: {
  round: number;
  seats: readonly PlayerSeat[];
  newMoonState?: NewMoonRuntimeState | null;
  latestNight?: NightHistoryEntry | null;
}): NewMoonDayInsight[] {
  const { round, seats, newMoonState, latestNight } = input;
  const activeEvents = getAllTriggeredNewMoonEvents(newMoonState);
  if (activeEvents.length === 0) return [];

  const aliveSeats = seats.filter((s) => s.isAlive);
  let aliveWolves = 0;
  let aliveGods = 0;
  let aliveVillagers = 0;
  for (const seat of aliveSeats) {
    const role = getRoleById(seat.roleId);
    if (!role) continue;
    if (role.faction === 'wolf') aliveWolves += 1;
    else if (role.category === 'villager') aliveVillagers += 1;
    else if (role.category === 'god') aliveGods += 1;
  }

  const seerAlive = aliveSeats.some((s) => s.roleId === 'seer');
  const insights: NewMoonDayInsight[] = [];

  for (const ev of activeEvents) {
    switch (ev.eventId) {
      case 'nm_adv_star_track':
        if (round === 2) {
          insights.push({
            eventId: ev.eventId,
            eventName: ev.name,
            tone: seerAlive ? 'good' : 'wolf',
            text: seerAlive ? '第 2 天公布：預言家目前存活' : '第 2 天公布：預言家已出局',
          });
        }
        break;
      case 'nm_adv_wolf_count':
        if (round === 3) {
          insights.push({
            eventId: ev.eventId,
            eventName: ev.name,
            tone: 'wolf',
            text: `第 3 天公布：場上剩餘狼人陣營 ${aliveWolves} 人`,
          });
        }
        break;
      case 'nm_adv_villager_count':
        if (round === 3) {
          insights.push({
            eventId: ev.eventId,
            eventName: ev.name,
            tone: 'info',
            text: `第 3 天公布：場上剩餘平民 ${aliveVillagers} 人`,
          });
        }
        break;
      case 'nm_adv_god_count':
        if (round === 3) {
          insights.push({
            eventId: ev.eventId,
            eventName: ev.name,
            tone: 'good',
            text: `第 3 天公布：場上剩餘神職 ${aliveGods} 人`,
          });
        }
        break;
      case 'nm_adv_honest_ouija':
        if (round >= 2 && latestNight?.seerResult) {
          const hitWolf = latestNight.seerResult.faction === 'wolf';
          insights.push({
            eventId: ev.eventId,
            eventName: ev.name,
            tone: hitWolf ? 'wolf' : 'good',
            text: hitWolf ? '今日公布：預言家昨夜查驗到狼人' : '今日公布：預言家昨夜未查驗到狼人',
          });
        }
        break;
      case 'nm_sha_longzhong':
        if (round === ev.triggeredRound + 1) {
          insights.push({
            eventId: ev.eventId,
            eventName: ev.name,
            tone: 'info',
            text: `隔日公布：剩餘狼人 ${aliveWolves} 人、神職 ${aliveGods} 人、平民 ${aliveVillagers} 人`,
          });
        }
        break;
      case 'nm_sha_huarong':
        if (round === 3) {
          insights.push({
            eventId: ev.eventId,
            eventName: ev.name,
            tone: seerAlive ? 'good' : 'warning',
            text: seerAlive
              ? '第 3 天條件達成：預言家仍存活，好人陣營直接獲勝'
              : '第 3 天條件未達成：預言家已出局，對局繼續',
          });
        }
        break;
      case 'nm_adv_off_work':
      case 'nm_adv_into_night':
        if (round === 3) {
          insights.push({
            eventId: ev.eventId,
            eventName: ev.name,
            tone: 'good',
            text: '第 3 天結束後若仍有好人存活，好人陣營直接獲勝',
          });
        }
        break;
      case 'nm_adv_equal_power':
        insights.push({
          eventId: ev.eventId,
          eventName: ev.name,
          tone: 'warning',
          text: '警長放逐票已自動調整為 2.5 票（警長將於下一晚出局）',
        });
        break;
      case 'nm_adv_double_vote':
        if (round === ev.triggeredRound) {
          insights.push({
            eventId: ev.eventId,
            eventName: ev.name,
            tone: 'warning',
            text: '本日放逐發言結束後需進行 2 輪放逐投票',
          });
        }
        break;
      case 'nm_sha_phoenix_pavilion':
        if (round === ev.triggeredRound) {
          insights.push({
            eventId: ev.eventId,
            eventName: ev.name,
            tone: 'warning',
            text: '本日放逐僅能選擇狼美人相鄰的存活玩家',
          });
        }
        break;
      case 'nm_sha_three_angers': {
        const shortSeats = newMoonState?.shortSpeakSeatsByRound?.[round] ?? [];
        if (shortSeats.length > 0) {
          insights.push({
            eventId: ev.eventId,
            eventName: ev.name,
            tone: 'warning',
            text: `本日限時 21 秒發言：${shortSeats.map((n) => `${n} 號`).join('、')}`,
          });
        }
        break;
      }
      default:
        break;
    }
  }

  return insights;
}

/**
 * 產生線上語音法官（TTS）播報本輪新月事件之自然語音稿。
 */
export function buildNewMoonAnnouncementSpeech(events: readonly NewMoonTriggeredEvent[]): string {
  if (events.length === 0) return '';
  if (events.length === 1) {
    const ev = events[0];
    return `今晚的新月事件為：${ev.name}。${ev.description}`;
  }
  const parts = events.map((ev, idx) => `第 ${idx + 1} 個事件：${ev.name}。${ev.description}`);
  return `今晚的新月事件共有 ${events.length} 個。${parts.join(' ')}`;
}
