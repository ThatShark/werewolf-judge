import { describe, expect, it } from 'vitest';
import { ALL_BOARDS } from './boards';
import { ROLES_BY_ID } from './roles';
import { buildStepCloseSpeech, buildStepOpenSpeech, getNightSteps } from '../logic';
import type { BoardDefinition, NightStepScript } from '../logic/types';

/** 取得板子所有可能出現的角色 ID（含多預設人數的 presetCompositions） */
function getAllBoardRoleIds(board: BoardDefinition): Set<string> {
  const roleIds = new Set<string>();
  const addComp = (comp: BoardDefinition['composition']) => {
    for (const slot of comp.wolf) roleIds.add(slot.roleId);
    for (const slot of comp.good) roleIds.add(slot.roleId);
    for (const slot of comp.thirdParty ?? []) roleIds.add(slot.roleId);
  };
  addComp(board.composition);
  if (board.presetCompositions) {
    for (const comp of Object.values(board.presetCompositions)) {
      addComp(comp);
    }
  }
  return roleIds;
}

/** 依長度降冪建立所有角色名稱與別名索引，避免子字串誤配（例如先比對「白狼王」再比對「狼王」） */
const ROLE_NAME_TO_IDS = new Map<string, string[]>();
for (const role of Object.values(ROLES_BY_ID)) {
  for (const label of [role.name, ...(role.aliases ?? [])]) {
    if (!label || label.length < 2) continue;
    const list = ROLE_NAME_TO_IDS.get(label) ?? [];
    if (!list.includes(role.id)) list.push(role.id);
    ROLE_NAME_TO_IDS.set(label, list);
  }
}
const SORTED_ROLE_NAMES = [...ROLE_NAME_TO_IDS.keys()].sort((a, b) => b.length - a.length);

/** 泛稱詞彙（狼隊集合統稱「狼人」等）不視為特定幽靈角色 */
const GENERIC_ROLE_TERMS = new Set(['狼人', '平民', '村民', '小狼', '普通狼人']);

/** 明確採用額外「第二身分」機制的板子白名單（第二身分獨立於主配置 slots 之外） */
const SECOND_IDENTITY_BOARD_ALLOWLIST: Record<string, Set<string>> = {
  '12p-jack-the-ripper-2': new Set(['jack_the_ripper', 'fanatic', 'detective']),
};

function extractMentionedRoleNames(text: string): string[] {
  const found: string[] = [];
  let masked = text;
  for (const name of SORTED_ROLE_NAMES) {
    if (masked.includes(name)) {
      found.push(name);
      masked = masked.split(name).join('□'.repeat(name.length));
    }
  }
  return found;
}

function collectBoardSteps(board: BoardDefinition): Array<{ label: string; step: NightStepScript }> {
  return [
    ...board.nightSchedule.firstNight.map((step) => ({ label: `N1:${step.stepId}`, step })),
    ...board.nightSchedule.subsequentNights.map((step) => ({ label: `N2+:${step.stepId}`, step })),
  ];
}

/** 合法的中文疊字詞彙（避免把「喜羊羊」等正常疊字誤判為重複字錯別字） */
const ALLOWED_DUPLICATE_CHARS = new Set([
  '羊羊',
  '兔兔',
  '天天',
  '次次',
  '步步',
  '一一',
  '人人',
  '剛剛',
  '偷偷',
  '默默',
  '明明',
  '慢慢',
  '種種',
  '處處',
]);

/** 技能關鍵詞與合法持有角色對照，防止提詞複製貼上導致幽靈技能台詞 */
const SKILL_KEYWORD_RULES: Array<{
  keyword: string;
  validRoleIds: string[];
  /** 官方規則刻意走流程偽裝之板子白名單 */
  allowBoards?: Set<string>;
}> = [
  {
    keyword: '魅惑',
    validRoleIds: ['wolf_beauty', 'awakened_wolf_beauty', 'fox_cub'],
    // 百變狼王板：熊可能成為百變熊獲得魅惑，法官固定唸詞走流程避免洩密（見官方 Q&A #1）
    allowBoards: new Set(['12p-wolf-king-chameleon-wolf-king']),
  },
  { keyword: '攝夢', validRoleIds: ['dream_catcher', 'awakened_dream_catcher'] },
  { keyword: '夢語', validRoleIds: ['awakened_dream_catcher'] },
  { keyword: '解藥', validRoleIds: ['witch', 'awakened_witch', 'alchemy_witch', 'venom_mark_witch'] },
  {
    keyword: '毒藥',
    validRoleIds: [
      'witch',
      'awakened_witch',
      'evil_merchant',
      'super_black_market_merchant',
      'black_market_merchant',
      'miracle_merchant',
      'mech_wolf',
    ],
  },
  { keyword: '恐懼', validRoleIds: ['nightmare'] },
  { keyword: '封鎖', validRoleIds: ['time_eclipse_consort'] },
  { keyword: '詛咒', validRoleIds: ['crow'] },
  { keyword: '禁言', validRoleIds: ['mute_elder'] },
  { keyword: '石化', validRoleIds: ['medusa'] },
  { keyword: '庇護', validRoleIds: ['radiant_earl', 'dark_night_envoy', 'awakened_idiot', 'black_bat'] },
  { keyword: '狩獵', validRoleIds: ['demon_hunter'] },
  { keyword: '刺殺', validRoleIds: ['assassin_wolf', 'assassin_white_wolf_king'] },
  { keyword: '附著', validRoleIds: ['scarlet_wolf_king'] },
  { keyword: '冰凍', validRoleIds: ['penguin'] },
  { keyword: '寵幸', validRoleIds: ['socialite'] },
  { keyword: '蠱惑', validRoleIds: ['enchanter'] },
  { keyword: '舞池', validRoleIds: ['dancer', 'masked_wolf'] },
  { keyword: '吞噬', validRoleIds: ['eclipse_maid'] },
  { keyword: '偷取', validRoleIds: ['grey_wolf_boss'] },
  { keyword: '上茶', validRoleIds: ['butler', 'wolf_maid'] },
  { keyword: '轉化', validRoleIds: ['awakened_gargoyle'] },
  { keyword: '分槍', validRoleIds: ['awakened_wolf_king', 'evil_merchant'] },
  { keyword: '交換', validRoleIds: ['magician', 'wolf_warlock', 'trickster_wolf'] },
  { keyword: '蜂刺', validRoleIds: ['bee_wild_hunt'] },
  { keyword: '天平', validRoleIds: ['anubis'] },
  { keyword: '魔盒', validRoleIds: ['pandora'] },
  { keyword: '無敵刀', validRoleIds: ['wolf_raven_claw'] },
  { keyword: '未明之霧', validRoleIds: ['alchemy_witch'] },
  { keyword: '耍寶', validRoleIds: ['troublemaker_wolf'] },
  { keyword: '防盜', validRoleIds: ['happy_sheep'] },
  { keyword: '復仇刀', validRoleIds: ['wolf_younger_brother', 'avenger'] },
  { keyword: '表白', validRoleIds: ['wolf_girl'] },
  { keyword: '傀儡', validRoleIds: ['puppet_wolf'] },
  { keyword: '情侶', validRoleIds: ['cupid', 'ghost_bride', 'shadow'] },
  { keyword: '證婚人', validRoleIds: ['ghost_bride'] },
  { keyword: '新郎', validRoleIds: ['ghost_bride'] },
  { keyword: '增幅或削弱', validRoleIds: ['silent_night_mentor', 'daylight_scholar'] },
  {
    keyword: '幸運兒',
    validRoleIds: ['miracle_merchant', 'black_market_merchant', 'super_black_market_merchant'],
  },
  { keyword: '感染', validRoleIds: ['seed_wolf', 'zombie'] },
  { keyword: '夜僕', validRoleIds: ['night_noble'] },
];

describe('全 152 板夜間提詞腳本與實際配置角色一致性掃描', () => {
  it('涵蓋全部 152 個板子，且每個步驟的 actorRoleIds 皆對應板子實際配置角色', () => {
    expect(ALL_BOARDS).toHaveLength(152);
    const violations: string[] = [];

    for (const board of ALL_BOARDS) {
      const boardRoles = getAllBoardRoleIds(board);
      const hasAnyWolf = board.composition.wolf.length > 0;
      for (const { label, step } of collectBoardSteps(board)) {
        for (const roleId of step.actorRoleIds) {
          if (!boardRoles.has(roleId) && !(roleId === 'wolf' && hasAnyWolf)) {
            violations.push(
              `[${board.id}] ${board.name} (${label}) actorRoleIds 包含未配置角色 "${roleId}"`,
            );
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('全部 143 板的標題（actorLabel）、睜眼／閉眼提詞與 TTS 語音腳本絕不點名該板未配置的幽靈角色', () => {
    const violations: string[] = [];

    for (const board of ALL_BOARDS) {
      const boardRoles = getAllBoardRoleIds(board);
      const extraAllowed = SECOND_IDENTITY_BOARD_ALLOWLIST[board.id];

      // 同時掃描靜態定義與執行期 getNightSteps（含線上語音 TTS 輸出）
      const runtimeSteps = [
        ...collectBoardSteps(board),
        ...getNightSteps(board, 1, 'physical_deal', board.playerCount, 'online_judge').map(
          (step) => ({ label: `RT-N1:${step.stepId}`, step }),
        ),
        ...getNightSteps(board, 2, 'online_deal', board.playerCount, 'online_judge').map(
          (step) => ({ label: `RT-N2:${step.stepId}`, step }),
        ),
      ];

      for (const { label, step } of runtimeSteps) {
        const textsToCheck: Array<[string, string]> = [
          ['actorLabel', step.actorLabel],
          ['openPrompt', step.openPrompt],
          ['closePrompt', step.closePrompt],
          ['openTts', buildStepOpenSpeech(step)],
          ['closeTts', buildStepCloseSpeech(step)],
        ];

        for (const [field, text] of textsToCheck) {
          for (const mentionedName of extractMentionedRoleNames(text)) {
            if (GENERIC_ROLE_TERMS.has(mentionedName)) continue;
            const candidateIds = ROLE_NAME_TO_IDS.get(mentionedName) ?? [];
            const existsInBoard = candidateIds.some(
              (id) => boardRoles.has(id) || Boolean(extraAllowed?.has(id)),
            );
            if (!existsInBoard) {
              violations.push(
                `[${board.id}] ${board.name} (${label}) ${field}="${text}" 點名幽靈角色「${mentionedName}」(${candidateIds.join('/')})`,
              );
            }
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('全部 143 板的行動提詞（actionPrompt）不會出現與該板配置角色無關的幽靈技能台詞', () => {
    const violations: string[] = [];

    for (const board of ALL_BOARDS) {
      const boardRoles = getAllBoardRoleIds(board);
      for (const { label, step } of collectBoardSteps(board)) {
        const combined = `${step.openPrompt} ${step.actionPrompt} ${step.closePrompt}`;
        for (const rule of SKILL_KEYWORD_RULES) {
          if (rule.allowBoards?.has(board.id)) continue;
          if (combined.includes(rule.keyword)) {
            const matched = rule.validRoleIds.some((rid) => boardRoles.has(rid));
            if (!matched) {
              violations.push(
                `[${board.id}] ${board.name} (${label}) 提詞出現「${rule.keyword}」，但板子配置未含 [${rule.validRoleIds.join('/')}]`,
              );
            }
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('全部 143 板的提詞文字無錯別字、重複字、漏字、單複數誤植或睜閉眼主詞不一致', () => {
    const violations: string[] = [];

    const TYPO_RULES: Array<{ label: string; pattern: RegExp }> = [
      { label: '錯字「請得到的技能為」應為「你得到的技能為」', pattern: /請得到的技能為/ },
      { label: '錯字「你選擇幸運兒」應為「請選擇幸運兒」', pattern: /你選擇幸運兒/ },
      { label: '重複字「要要」', pattern: /要要/ },
      { label: '錯字／倒字（睜眼請／閉眼請／掙眼／閉演／女烏／毒要／解要／開搶）', pattern: /睜眼請|閉眼請|掙眼|閉演|女烏|毒要|解要|開搶|查演|守戶|身紛/ },
      { label: '重複標點或請字', pattern: /請請|，，|。。/ },
      { label: '「今晚的技能數量為」漏省略號', pattern: /今晚的技能數量為(?:\n|$)/ },
      { label: '程式字面量外洩', pattern: /\b(?:undefined|null|NaN)\b/ },
      { label: '簡體中文殘留（睁/闭/杀/验/卫/猎/预/摄/选/确）', pattern: /[睁闭杀验卫猎预摄选确]/ },
    ];

    for (const board of ALL_BOARDS) {
      for (const { label, step } of collectBoardSteps(board)) {
        // 1. 睜眼與閉眼主詞一致性（排除狼女孩首夜合法補充「所有小狼手放下」）
        const openSubj = step.openPrompt.replace(/請睜眼.*$/, '').trim();
        const closeSubj = step.closePrompt.split('\n')[0].replace(/請閉眼.*$/, '').trim();
        if (
          step.openPrompt.includes('睜眼') &&
          step.closePrompt.includes('閉眼') &&
          openSubj !== closeSubj
        ) {
          violations.push(
            `[${board.id}] (${label}) 睜閉眼主詞不一致：open="${step.openPrompt}" vs close="${step.closePrompt}"`,
          );
        }

        // 2. 單人神職不可誤用複數「你們是否被上茶」
        if (
          step.actorRoleIds.length === 1 &&
          step.actorRoleIds[0] !== 'wolf' &&
          step.actionPrompt.includes('你們是否被上茶')
        ) {
          violations.push(
            `[${board.id}] (${label}) 單人角色「${step.actorLabel}」誤用複數提詞「你們是否被上茶」`,
          );
        }

        // 3. 掃描所有欄位錯別字與異常相鄰重複字
        const fields: Array<[string, string]> = [
          ['actorLabel', step.actorLabel],
          ['openPrompt', step.openPrompt],
          ['actionPrompt', step.actionPrompt],
          ['closePrompt', step.closePrompt],
          ...(step.judgeTips ?? []).map((tip, idx): [string, string] => [`judgeTips[${idx}]`, tip]),
        ];

        for (const [field, text] of fields) {
          for (const rule of TYPO_RULES) {
            if (rule.pattern.test(text)) {
              violations.push(`[${board.id}] (${label}) ${field} 命中【${rule.label}】：${text}`);
            }
          }
          const dupMatches = text.match(/([\u4e00-\u9fff])\1/g) ?? [];
          for (const dup of dupMatches) {
            if (!ALLOWED_DUPLICATE_CHARS.has(dup)) {
              violations.push(`[${board.id}] (${label}) ${field} 含異常重複字「${dup}」：${text}`);
            }
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
