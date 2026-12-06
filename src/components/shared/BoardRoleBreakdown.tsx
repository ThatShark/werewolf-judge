import { useMemo } from 'react';
import { getRoleById } from '../../data/roles';
import type { BoardDefinition, RoleCategory, RoleDefinition } from '../../logic/types';
import { getRoleBadgeClasses } from '../common/displayHelpers';

export interface CampRoleEntry {
  role: RoleDefinition;
  count: number;
  timingLabel: string;
}

export interface CampGroup {
  category: RoleCategory;
  label: string;
  accentClass: string;
  totalCount: number;
  entries: CampRoleEntry[];
}

export const CAMP_META: Array<{ category: RoleCategory; label: string; accentClass: string }> = [
  { category: 'wolf', label: '狼人陣營', accentClass: 'text-wolf' },
  { category: 'god', label: '神職陣營', accentClass: 'text-good' },
  { category: 'villager', label: '平民陣營', accentClass: 'text-primary' },
  { category: 'third_party', label: '第三方陣營', accentClass: 'text-third' },
];

export const ROLE_CATEGORY_LABELS: Record<RoleCategory, string> = {
  wolf: '狼人',
  god: '神職',
  villager: '平民',
  third_party: '第三方',
};

export function getRoleActionTimingLabel(board: BoardDefinition, role: RoleDefinition): string {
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

export function buildBoardCampGroups(
  board: BoardDefinition,
  activePlayerCount?: number,
): { campGroups: CampGroup[]; totalRoleCount: number } {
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
  let totalRoleCount = 0;

  for (const roleId of orderedRoleIds) {
    const role = getRoleById(roleId);
    if (!role) continue;
    const count = countByRoleId.get(roleId) ?? 0;
    totalRoleCount += count;
    groupedMap[role.category].push({
      role,
      count,
      timingLabel: getRoleActionTimingLabel(board, role),
    });
  }

  const campGroups: CampGroup[] = CAMP_META.map((meta) => {
    const entries = groupedMap[meta.category];
    return {
      ...meta,
      totalCount: entries.reduce((sum, entry) => sum + entry.count, 0),
      entries,
    };
  }).filter((group) => group.entries.length > 0);

  return { campGroups, totalRoleCount };
}

export interface BoardRoleBreakdownProps {
  board: BoardDefinition;
  /** 多人數板子可傳入指定人數，優先使用對應 presetCompositions */
  activePlayerCount?: number;
  /** 配置區塊標題 */
  compositionTitle: string;
  /** 若提供則將技能列表拆分為獨立標題區塊 */
  skillsTitle?: string;
  /** 是否在配置區塊上方加上分隔線 */
  withTopDivider?: boolean;
  /** 配置與技能兩區塊之間的補充說明（例如 compositionNote） */
  betweenNote?: string;
  /** 多人數預設配置切換按鈕 */
  presetCounts?: number[];
  onSelectPlayerCount?: (count: number) => void;
  /** 技能條目是否顯示陣營分類標籤 */
  showCategoryBadge?: boolean;
}

export function BoardRoleBreakdown({
  board,
  activePlayerCount,
  compositionTitle,
  skillsTitle,
  withTopDivider = false,
  betweenNote,
  presetCounts = [],
  onSelectPlayerCount,
  showCategoryBadge = false,
}: BoardRoleBreakdownProps) {
  const { campGroups, totalRoleCount } = useMemo(
    () => buildBoardCampGroups(board, activePlayerCount),
    [board, activePlayerCount],
  );

  const campSummaryContent = (
    <div className="divide-y divide-subtle border-y border-subtle">
      {campGroups.map((group) => (
        <div key={group.category} className="flex flex-wrap items-center gap-1.5 py-2">
          <span
            className={`w-24 shrink-0 text-[12px] font-semibold tabular-nums ${group.accentClass}`}
          >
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
  );

  const skillListContent = (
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
                    {showCategoryBadge && (
                      <span
                        className={`rounded-md border border-subtle bg-canvas px-1.5 py-0.5 text-[12px] font-semibold ${group.accentClass}`}
                      >
                        {ROLE_CATEGORY_LABELS[role.category]}
                      </span>
                    )}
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
  );

  const presetSelectorContent =
    presetCounts.length > 1 && onSelectPlayerCount ? (
      <div className="flex flex-wrap gap-1.5">
        {presetCounts.map((count) => {
          const active = activePlayerCount === count;
          return (
            <button
              key={count}
              type="button"
              onClick={() => onSelectPlayerCount(count)}
              className={`min-h-9 rounded-md px-3 text-[12px] font-semibold tabular-nums transition ${
                active
                  ? 'bg-sheriff text-inverse'
                  : 'border border-subtle bg-canvas text-secondary hover:border-strong'
              }`}
            >
              {count} 人局
            </button>
          );
        })}
      </div>
    ) : null;

  if (!skillsTitle) {
    return (
      <section className={`space-y-3 ${withTopDivider ? 'border-t border-subtle pt-3' : ''}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[12px] font-semibold uppercase tracking-wider text-secondary">
            {compositionTitle}
          </h3>
          <span className="text-[12px] font-medium tabular-nums text-muted">
            共 {totalRoleCount} 張牌
          </span>
        </div>
        {presetSelectorContent}
        {campSummaryContent}
        {betweenNote && (
          <div className="border-l-2 border-sheriff pl-3 text-[12px] text-secondary">
            {betweenNote}
          </div>
        )}
        {skillListContent}
      </section>
    );
  }

  return (
    <>
      <section className={`space-y-2.5 ${withTopDivider ? 'border-t border-subtle pt-3' : ''}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[12px] font-semibold uppercase tracking-wider text-secondary">
            {compositionTitle}
          </h3>
          <span className="text-[12px] font-medium tabular-nums text-muted">
            共 {totalRoleCount} 張牌
          </span>
        </div>
        {presetSelectorContent}
        {campSummaryContent}
      </section>

      {betweenNote && (
        <div className="border-l-2 border-sheriff pl-3 text-[12px] text-secondary">
          {betweenNote}
        </div>
      )}

      <section className="space-y-3 border-t border-subtle pt-3">
        <h3 className="text-[12px] font-semibold uppercase tracking-wider text-secondary">
          {skillsTitle}
        </h3>
        {skillListContent}
      </section>
    </>
  );
}
