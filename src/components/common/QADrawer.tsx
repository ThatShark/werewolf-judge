import { useMemo } from 'react';
import { getRoleById } from '../../data/roles';
import { DEFAULT_RULE_OVERRIDES, getBoardRoleIdSet } from '../../logic';
import type { BoardDefinition, RoleCategory, RoleDefinition, RuleOverrides } from '../../logic/types';
import { SlideDrawer } from './SlideDrawer';
import { getRoleBadgeClasses } from './displayHelpers';

interface QADrawerProps {
  open: boolean;
  board?: BoardDefinition;
  ruleOverrides?: RuleOverrides;
  highlightRoleIds?: string[];
  /** 多人數板子（如影子 & 復仇者）在對局中可傳入當前人數以顯示對應配置 */
  activePlayerCount?: number;
  onClose: () => void;
}

interface CampRoleEntry {
  role: RoleDefinition;
  count: number;
  timingLabel: string;
}

interface CampGroup {
  category: RoleCategory;
  label: string;
  accentClass: string;
  totalCount: number;
  entries: CampRoleEntry[];
}

const CAMP_META: Array<{ category: RoleCategory; label: string; accentClass: string }> = [
  { category: 'wolf', label: '狼人陣營', accentClass: 'text-wolf' },
  { category: 'god', label: '神職陣營', accentClass: 'text-good' },
  { category: 'villager', label: '平民陣營', accentClass: 'text-primary' },
  { category: 'third_party', label: '第三方陣營', accentClass: 'text-third' },
];

function getRoleActionTimingLabel(board: BoardDefinition, role: RoleDefinition): string {
  const inFirstNight = board.nightSchedule.firstNight.some((step) =>
    step.actorRoleIds.includes(role.id),
  );
  const inSubsequentNights = board.nightSchedule.subsequentNights.some((step) =>
    step.actorRoleIds.includes(role.id),
  );

  if (inFirstNight && inSubsequentNights) {
    return '每晚睜眼行動';
  }
  if (inFirstNight && !inSubsequentNights) {
    return '僅首夜睜眼';
  }
  if (!inFirstNight && inSubsequentNights) {
    return '次夜起睜眼行動';
  }
  if (role.category === 'villager') {
    return '夜間閉眼 · 白天發言與投票';
  }
  return '被動觸發／白天主動技能';
}

function getWitchSelfSaveLabel(rule: RuleOverrides['witchSelfSave']): string {
  switch (rule) {
    case 'first_night_only':
      return '僅首晚能';
    case 'never':
      return '不能';
    case 'always':
      return '能';
  }
}

export function QADrawer({
  open,
  board,
  ruleOverrides = DEFAULT_RULE_OVERRIDES,
  highlightRoleIds = [],
  activePlayerCount,
  onClose,
}: QADrawerProps) {
  const { prioritizedQAs, otherQAs, campGroups, totalRoleCount, specialRuleLines } = useMemo(() => {
    if (!board) {
      return {
        prioritizedQAs: [],
        otherQAs: [],
        campGroups: [] as CampGroup[],
        totalRoleCount: 0,
        specialRuleLines: [],
      };
    }
    const highlightSet = new Set(highlightRoleIds);
    const prioritized = board.qaList.filter((qa) =>
      qa.relatedRoleIds?.some((id) => highlightSet.has(id)),
    );
    const others = board.qaList.filter(
      (qa) => !qa.relatedRoleIds?.some((id) => highlightSet.has(id)),
    );

    const activeComposition =
      activePlayerCount && board.presetCompositions?.[activePlayerCount]
        ? board.presetCompositions[activePlayerCount]
        : board.composition;

    const allSlots = [
      ...activeComposition.wolf,
      ...activeComposition.good,
      ...(activeComposition.thirdParty ?? []),
    ];

    const countByRoleId = new Map<string, number>();
    const orderedRoleIds: string[] = [];
    for (const slot of allSlots) {
      if (!countByRoleId.has(slot.roleId)) {
        orderedRoleIds.push(slot.roleId);
      }
      countByRoleId.set(slot.roleId, (countByRoleId.get(slot.roleId) ?? 0) + slot.count);
    }

    const groupedMap: Record<RoleCategory, CampRoleEntry[]> = {
      wolf: [],
      god: [],
      villager: [],
      third_party: [],
    };
    let total = 0;
    for (const roleId of orderedRoleIds) {
      const role = getRoleById(roleId);
      if (!role) continue;
      const count = countByRoleId.get(roleId) ?? 0;
      total += count;
      groupedMap[role.category].push({
        role,
        count,
        timingLabel: getRoleActionTimingLabel(board, role),
      });
    }

    const groups: CampGroup[] = CAMP_META.map((meta) => {
      const entries = groupedMap[meta.category];
      return {
        ...meta,
        totalCount: entries.reduce((sum, e) => sum + e.count, 0),
        entries,
      };
    }).filter((g) => g.entries.length > 0);

    const rules: string[] = [];
    if (board.specialRules && board.specialRules.length > 0) {
      for (const line of board.specialRules) {
        if (!rules.includes(line)) rules.push(line);
      }
    }
    if (board.compositionNote && !rules.includes(board.compositionNote)) {
      rules.push(board.compositionNote);
    }

    return {
      prioritizedQAs: prioritized,
      otherQAs: others,
      campGroups: groups,
      totalRoleCount: total,
      specialRuleLines: rules,
    };
  }, [board, highlightRoleIds, activePlayerCount]);

  const isDoubleExplode = ruleOverrides.badgeSwallowRule === 'double_explode';
  const witchSelfSaveLabel = getWitchSelfSaveLabel(ruleOverrides.witchSelfSave);
  const victoryModeLabel = ruleOverrides.victoryMode === 'slaughter_all' ? '屠城' : '屠邊';

  const boardRoleIdSet = useMemo(
    () => (board ? getBoardRoleIdSet(board) : new Set<string>()),
    [board],
  );
  const hasWitch = boardRoleIdSet.has('witch') || boardRoleIdSet.has('awakened_witch');
  const hasMechWolf = boardRoleIdSet.has('mech_wolf');
  const hasBlackMarket = boardRoleIdSet.has('black_market_merchant');
  const hasMiracle = boardRoleIdSet.has('miracle_merchant');
  const hasSuperBlackMarket = boardRoleIdSet.has('super_black_market_merchant');
  const hasMerchant = hasBlackMarket || hasMiracle || hasSuperBlackMarket;

  const luckySummary = useMemo(() => {
    if (!hasMerchant) return '';
    const cfg = ruleOverrides.luckyFirstNightSkills;
    const parts: string[] = [];
    if (hasBlackMarket) {
      const enabled = [
        cfg.blackMarket.seer_check ? '查' : null,
        cfg.blackMarket.witch_poison ? '毒' : null,
        cfg.blackMarket.hunter_gun ? '槍' : null,
      ].filter(Boolean);
      parts.push(`黑市:${enabled.length > 0 ? enabled.join('/') : '皆禁'}`);
    }
    if (hasMiracle) {
      const enabled = [
        cfg.miracle.seer_check ? '查' : null,
        cfg.miracle.witch_poison ? '毒' : null,
        cfg.miracle.guard_shield ? '守' : null,
      ].filter(Boolean);
      parts.push(`奇蹟:${enabled.length > 0 ? enabled.join('/') : '皆禁'}`);
    }
    if (hasSuperBlackMarket) {
      const enabled = [
        cfg.superBlackMarket.seer_check ? '查' : null,
        cfg.superBlackMarket.witch_poison ? '毒' : null,
        cfg.superBlackMarket.hunter_gun ? '槍' : null,
      ].filter(Boolean);
      parts.push(`超黑市:${enabled.length > 0 ? enabled.join('/') : '皆禁'}`);
    }
    return parts.join(' · ');
  }, [hasMerchant, hasBlackMarket, hasMiracle, hasSuperBlackMarket, ruleOverrides.luckyFirstNightSkills]);

  return (
    <SlideDrawer
      open={open}
      onClose={onClose}
      title={board ? `規則 · ${board.name}` : '規則與 Q&A'}
      placement="bottom"
    >
      <div className="space-y-4">
        {/* 1. 板子首夜／全局特殊規則（最上方醒目呈現） */}
        {specialRuleLines.length > 0 && (
          <section className="space-y-2 rounded-md border border-sheriff-border bg-sheriff-tint/60 p-3">
            <h3 className="text-[12px] font-semibold uppercase tracking-wider text-sheriff">
              板子特殊規則
            </h3>
            <ul className="space-y-1">
              {specialRuleLines.map((ruleText, idx) => (
                <li key={idx} className="text-[13px] font-medium leading-5 text-primary">
                  • {ruleText}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* 2. 本局生效房規 */}
        <section className="space-y-2">
          <h3 className="text-[12px] font-semibold uppercase tracking-wider text-secondary">
            本局生效房規
          </h3>
          <div className="flex flex-wrap gap-1.5 text-[12px]">
            <span className="rounded-md border border-subtle bg-canvas px-2 py-1 text-secondary">
              勝負：<span className="font-semibold text-good">{victoryModeLabel}</span>
            </span>
            <span className="rounded-md border border-subtle bg-canvas px-2 py-1 text-secondary">
              警長：
              <span className="font-semibold text-sheriff">
                {!ruleOverrides.enableSheriff
                  ? '沒有'
                  : `${isDoubleExplode ? '雙爆吞徽' : '單爆吞徽'} · ${
                      (ruleOverrides.sheriffVoteWeight ?? 1.5) === 2 ? '2票' : '1.5票'
                    }`}
              </span>
            </span>
            {hasWitch && (
              <span className="rounded-md border border-subtle bg-canvas px-2 py-1 text-secondary">
                女巫自救：<span className="font-semibold text-primary">{witchSelfSaveLabel}</span>
              </span>
            )}
            {hasMechWolf && (
              <span className="rounded-md border border-subtle bg-canvas px-2 py-1 text-secondary">
                機械狼首夜學：
                <span className="font-semibold text-primary">
                  {ruleOverrides.mechWolfForceLearnNight1 ? '強制' : '可跳過'}
                </span>
              </span>
            )}
            {hasMerchant && (
              <span className="rounded-md border border-subtle bg-canvas px-2 py-1 text-secondary">
                幸運兒首夜可使用技能：<span className="font-semibold text-primary">{luckySummary}</span>
              </span>
            )}
          </div>
        </section>

        {!board ? (
          <p className="text-[14px] text-secondary">尚未選擇板子。</p>
        ) : (
          <>
            {/* 2.5 夜間睜眼順序（直接依板子 nightSchedule 動態渲染） */}
            <section className="space-y-2 border-t border-subtle pt-3">
              <h3 className="text-[12px] font-semibold uppercase tracking-wider text-secondary">
                夜間睜眼順序
              </h3>
              <div className="space-y-1.5 text-[12px] leading-5 tabular-nums">
                <div>
                  <span className="font-semibold text-sheriff">首夜：</span>
                  <span className="text-primary">
                    {board.nightSchedule.firstNight.length > 0
                      ? board.nightSchedule.firstNight
                          .map((s, idx) => `${idx + 1}. ${s.actorLabel}`)
                          .join(' → ')
                      : '無夜間步驟'}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-secondary">次夜：</span>
                  <span className="text-secondary">
                    {board.nightSchedule.subsequentNights.length > 0
                      ? board.nightSchedule.subsequentNights
                          .map((s, idx) => `${idx + 1}. ${s.actorLabel}`)
                          .join(' → ')
                      : '無夜間步驟'}
                  </span>
                </div>
              </div>
            </section>

            {/* 3. 本局身分配置與技能說明（依陣營分組，直讀 src/data/roles.ts 與 130 角色圖鑑一致） */}
            <section className="space-y-3 border-t border-subtle pt-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[12px] font-semibold uppercase tracking-wider text-secondary">
                  本局身分配置與技能說明
                </h3>
                <span className="text-[12px] font-medium tabular-nums text-muted">
                  共 {totalRoleCount} 張牌
                </span>
              </div>

              {/* 陣營人數與角色配置總覽 */}
              <div className="divide-y divide-subtle border-y border-subtle">
                {campGroups.map((group) => (
                  <div key={group.category} className="flex flex-wrap items-center gap-1.5 py-2">
                    <span className={`w-20 shrink-0 text-[12px] font-semibold tabular-nums ${group.accentClass}`}>
                      {group.label} ({group.totalCount})
                    </span>
                    <div className="flex flex-1 flex-wrap gap-1.5">
                      {group.entries.map(({ role, count }) => (
                        <span
                          key={role.id}
                          className={`rounded-md border px-2 py-0.5 text-[12px] font-semibold tabular-nums ${getRoleBadgeClasses(role.id)}`}
                        >
                          {role.name} ×{count}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* 各身分完整技能說明、行動時機與關鍵判定 */}
              <div className="space-y-3">
                {campGroups.map((group) => (
                  <div key={group.category} className="space-y-1">
                    <h4 className={`text-[12px] font-semibold tabular-nums ${group.accentClass}`}>
                      {group.label} · {group.totalCount} 人
                    </h4>
                    <div className="divide-y divide-subtle">
                      {group.entries.map(({ role, count, timingLabel }) => (
                        <div key={role.id} className="py-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded-md border px-2 py-0.5 text-[12px] font-semibold tabular-nums ${getRoleBadgeClasses(role.id)}`}
                              >
                                {role.name} ×{count}
                              </span>
                              {role.aliases.length > 0 && (
                                <span className="text-[12px] text-muted">
                                  {role.aliases.join(' / ')}
                                </span>
                              )}
                            </div>
                            <span className="rounded-md border border-subtle bg-canvas px-2 py-0.5 text-[12px] font-medium text-secondary">
                              {timingLabel}
                            </span>
                          </div>
                          <p className="mt-1.5 whitespace-pre-line text-[12px] leading-5 text-primary">
                            {role.description}
                          </p>
                          {role.warnings && role.warnings.length > 0 && (
                            <ul className="mt-1.5 space-y-0.5 border-l-2 border-sheriff pl-2.5">
                              {role.warnings.map((w, idx) => (
                                <li key={idx} className="text-[12px] leading-4 text-sheriff">
                                  {w}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* 4. 當前步驟相關 Q&A */}
            {prioritizedQAs.length > 0 && (
              <section className="space-y-2 border-t border-subtle pt-3">
                <h3 className="text-[12px] font-semibold uppercase tracking-wider text-sheriff">
                  當前步驟相關 Q&amp;A
                </h3>
                <div className="divide-y divide-subtle">
                  {prioritizedQAs.map((qa) => (
                    <div key={qa.id} className="border-l-2 border-sheriff py-2.5 pl-3">
                      <h4 className="whitespace-pre-line text-[14px] font-semibold text-primary">
                        Q：{qa.question}
                      </h4>
                      <p className="mt-1 whitespace-pre-line text-[12px] leading-5 text-secondary">
                        A：{qa.answer}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 5. 常見 Q&A（若無任何 Q&A 資料則自動隱藏） */}
            {board.qaList.length > 0 && otherQAs.length > 0 && (
              <section className="space-y-2 border-t border-subtle pt-3">
                <h3 className="text-[12px] font-semibold uppercase tracking-wider text-secondary">
                  常見 Q&amp;A
                </h3>
                <div className="divide-y divide-subtle">
                  {otherQAs.map((qa) => (
                    <div key={qa.id} className="py-2.5">
                      <h4 className="whitespace-pre-line text-[14px] font-semibold text-primary">
                        Q：{qa.question}
                      </h4>
                      <p className="mt-1 whitespace-pre-line text-[12px] leading-5 text-secondary">
                        A：{qa.answer}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </SlideDrawer>
  );
}
