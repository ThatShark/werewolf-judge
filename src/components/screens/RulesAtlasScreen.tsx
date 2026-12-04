import { useMemo, useState } from 'react';
import { ALL_BOARDS, filterBoards } from '../../data/boards';
import { ROLE_LIST, getRoleById } from '../../data/roles';
import type {
  BoardDefinition,
  PlayerCountFilter,
  RoleCategory,
  RoleDefinition,
} from '../../logic/types';
import { SlideDrawer } from '../common/SlideDrawer';
import { formatBoardRoleList, getRoleBadgeClasses } from '../common/displayHelpers';

type AtlasTab = 'boards' | 'roles';

interface BoardCampRoleEntry {
  role: RoleDefinition;
  count: number;
  timingLabel: string;
}

interface BoardCampGroup {
  category: RoleCategory;
  label: string;
  accentClass: string;
  totalCount: number;
  entries: BoardCampRoleEntry[];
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

const COUNT_FILTERS: Array<{ value: PlayerCountFilter | 'all'; label: string }> = [
  { value: 'all', label: '全部' },
  { value: '6', label: '6人' },
  { value: '7', label: '7人' },
  { value: '8', label: '8人' },
  { value: '9', label: '9人' },
  { value: '10', label: '10人' },
  { value: '12', label: '12人' },
  { value: 'multi', label: '多人' },
];

const ROLE_FILTERS: Array<{ value: RoleCategory | 'all'; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'wolf', label: '狼人' },
  { value: 'god', label: '神職' },
  { value: 'villager', label: '平民' },
  { value: 'third_party', label: '第三方' },
];

const CATEGORY_LABELS: Record<RoleCategory, string> = {
  wolf: '狼人',
  god: '神職',
  villager: '平民',
  third_party: '第三方',
};

export function RulesAtlasScreen() {
  const [tab, setTab] = useState<AtlasTab>('boards');
  const [query, setQuery] = useState('');
  const [countFilter, setCountFilter] = useState<PlayerCountFilter | 'all'>('all');
  const [roleFilter, setRoleFilter] = useState<RoleCategory | 'all'>('all');
  const [selectedBoard, setSelectedBoard] = useState<BoardDefinition | null>(null);
  const [selectedPlayerCount, setSelectedPlayerCount] = useState<number | null>(null);
  const [flippedRoleIds, setFlippedRoleIds] = useState<Record<string, boolean>>({});

  const openBoardDetail = (board: BoardDefinition) => {
    setSelectedBoard(board);
    const defaultCount =
      board.presetPlayerCounts && board.presetPlayerCounts.length > 0
        ? board.presetPlayerCounts.includes(board.playerCount)
          ? board.playerCount
          : board.presetPlayerCounts[0]
        : board.playerCount;
    setSelectedPlayerCount(defaultCount);
  };

  const selectedBoardDetails = useMemo(() => {
    if (!selectedBoard) {
      return {
        presetCounts: [] as number[],
        activePlayerCount: 0,
        campGroups: [] as BoardCampGroup[],
        totalRoleCount: 0,
      };
    }

    const presetCounts =
      selectedBoard.presetCompositions && selectedBoard.presetPlayerCounts
        ? selectedBoard.presetPlayerCounts.filter(
            (cnt) => Boolean(selectedBoard.presetCompositions?.[cnt]),
          )
        : [];

    const activePlayerCount =
      selectedPlayerCount && selectedBoard.presetCompositions?.[selectedPlayerCount]
        ? selectedPlayerCount
        : presetCounts.length > 0
          ? presetCounts[0]
          : selectedBoard.playerCount;

    const activeComposition =
      selectedBoard.presetCompositions?.[activePlayerCount] ?? selectedBoard.composition;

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

    const groupedMap: Record<RoleCategory, BoardCampRoleEntry[]> = {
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
        timingLabel: getRoleActionTimingLabel(selectedBoard, role),
      });
    }

    const campGroups: BoardCampGroup[] = CAMP_META.map((meta) => {
      const entries = groupedMap[meta.category];
      return {
        ...meta,
        totalCount: entries.reduce((sum, entry) => sum + entry.count, 0),
        entries,
      };
    }).filter((group) => group.entries.length > 0);

    return {
      presetCounts,
      activePlayerCount,
      campGroups,
      totalRoleCount,
    };
  }, [selectedBoard, selectedPlayerCount]);

  const filteredBoards = useMemo(
    () => filterBoards(ALL_BOARDS, countFilter, query),
    [countFilter, query],
  );

  const filteredRoles = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return ROLE_LIST.filter((role) => {
      if (roleFilter !== 'all' && role.category !== roleFilter) {
        return false;
      }
      if (!normalized) return true;
      const haystack = [role.name, ...role.aliases, role.description].join(' ').toLowerCase();
      return haystack.includes(normalized);
    });
  }, [roleFilter, query]);

  const toggleRoleFlip = (roleId: string) => {
    setFlippedRoleIds((prev) => ({
      ...prev,
      [roleId]: !prev[roleId],
    }));
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden">
      <div className="shrink-0 space-y-2">
        <div className="grid grid-cols-2 gap-1 rounded-md border border-subtle bg-surface p-1">
          <button
            type="button"
            onClick={() => setTab('boards')}
            className={`min-h-11 rounded-md text-[14px] font-semibold tabular-nums transition ${
              tab === 'boards' ? 'bg-elevated text-primary' : 'text-secondary hover:text-primary'
            }`}
          >
            板子 ({ALL_BOARDS.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('roles')}
            className={`min-h-11 rounded-md text-[14px] font-semibold tabular-nums transition ${
              tab === 'roles' ? 'bg-elevated text-primary' : 'text-secondary hover:text-primary'
            }`}
          >
            角色 ({ROLE_LIST.length})
          </button>
        </div>

        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tab === 'boards' ? '搜尋板子名稱或角色...' : '搜尋角色名稱、別名或技能...'}
          aria-label="搜尋規則圖鑑"
          className="min-h-12 w-full rounded-md border border-subtle bg-surface px-3 text-base text-primary placeholder:text-muted focus:border-sheriff focus:outline-none"
        />

        <div className="flex gap-1 overflow-x-auto pb-0.5">
          {tab === 'boards'
            ? COUNT_FILTERS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setCountFilter(item.value)}
                  className={`min-h-10 shrink-0 rounded-md px-3 text-[12px] font-semibold transition ${
                    countFilter === item.value
                      ? 'bg-sheriff text-inverse'
                      : 'border border-subtle bg-surface text-secondary hover:border-strong'
                  }`}
                >
                  {item.label}
                </button>
              ))
            : ROLE_FILTERS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setRoleFilter(item.value)}
                  className={`min-h-10 shrink-0 rounded-md px-3 text-[12px] font-semibold transition ${
                    roleFilter === item.value
                      ? 'bg-sheriff text-inverse'
                      : 'border border-subtle bg-surface text-secondary hover:border-strong'
                  }`}
                >
                  {item.label}
                </button>
              ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 divide-y divide-subtle overflow-y-auto rounded-lg border border-subtle bg-surface">
        {tab === 'boards' ? (
          filteredBoards.length === 0 ? (
            <div className="p-6 text-center text-[14px] text-muted">無符合條件的板子</div>
          ) : (
            filteredBoards.map((board) => (
              <button
                key={board.id}
                type="button"
                onClick={() => openBoardDetail(board)}
                className="flex min-h-14 w-full flex-col gap-1 px-3 py-2.5 text-left transition hover:bg-elevated"
              >
                <span className="truncate text-[14px] font-semibold text-primary">
                  {board.name}
                </span>
                <div className="line-clamp-2 text-[12px] leading-4 text-secondary">
                  {formatBoardRoleList(board)}
                </div>
              </button>
            ))
          )
        ) : filteredRoles.length === 0 ? (
          <div className="p-6 text-center text-[14px] text-muted">無符合條件的角色</div>
        ) : (
          filteredRoles.map((role) => {
            const isFlipped = Boolean(flippedRoleIds[role.id]);
            return (
              <button
                key={role.id}
                type="button"
                onClick={() => toggleRoleFlip(role.id)}
                aria-expanded={isFlipped}
                className="w-full px-3 py-3 text-left transition hover:bg-elevated/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[12px] font-semibold ${getRoleBadgeClasses(role.id)}`}
                    >
                      {role.name}
                    </span>
                    <span className="text-[12px] text-muted">{CATEGORY_LABELS[role.category]}</span>
                  </div>
                  <span className="text-[12px] text-secondary">{isFlipped ? '收合' : '展開'}</span>
                </div>

                {isFlipped ? (
                  <div className="mt-2 space-y-2 border-l-2 border-subtle pl-3">
                    {role.aliases.length > 0 && (
                      <div className="text-[12px] text-muted">別名：{role.aliases.join(' / ')}</div>
                    )}
                    <p className="whitespace-pre-line text-[14px] leading-5 text-primary">
                      {role.description}
                    </p>
                    {role.warnings && role.warnings.length > 0 && (
                      <ul className="space-y-1 text-[12px] text-sheriff">
                        {role.warnings.map((w, idx) => (
                          <li key={idx}>• {w}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : (
                  <p className="mt-1.5 line-clamp-1 text-[12px] text-secondary">
                    {role.description}
                  </p>
                )}
              </button>
            );
          })
        )}
      </div>

      <SlideDrawer
        open={Boolean(selectedBoard)}
        onClose={() => setSelectedBoard(null)}
        title={selectedBoard?.name ?? '板子詳情'}
        placement="bottom"
      >
        {selectedBoard && (
          <div className="space-y-4">
            {/* 1. 本板角色配置（依陣營分組，支援多人數配置切換） */}
            <section className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[12px] font-semibold uppercase tracking-wider text-secondary">
                  本板角色配置
                </h3>
                <span className="text-[12px] font-medium tabular-nums text-muted">
                  共 {selectedBoardDetails.totalRoleCount} 張牌
                </span>
              </div>

              {selectedBoardDetails.presetCounts.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedBoardDetails.presetCounts.map((count) => {
                    const active = selectedBoardDetails.activePlayerCount === count;
                    return (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setSelectedPlayerCount(count)}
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
              )}

              <div className="divide-y divide-subtle border-y border-subtle">
                {selectedBoardDetails.campGroups.map((group) => (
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
            </section>

            {selectedBoard.compositionNote && (
              <div className="border-l-2 border-sheriff pl-3 text-[12px] text-secondary">
                {selectedBoard.compositionNote}
              </div>
            )}

            {/* 夜間睜眼順序（直接依板子 nightSchedule 動態渲染） */}
            <section className="space-y-2 border-t border-subtle pt-3">
              <h3 className="text-[12px] font-semibold uppercase tracking-wider text-secondary">
                夜間睜眼順序
              </h3>
              <div className="space-y-1.5 text-[12px] leading-5 tabular-nums">
                <div>
                  <span className="font-semibold text-sheriff">首夜：</span>
                  <span className="text-primary">
                    {selectedBoard.nightSchedule.firstNight.length > 0
                      ? selectedBoard.nightSchedule.firstNight
                          .map((s, idx) => `${idx + 1}. ${s.actorLabel}`)
                          .join(' → ')
                      : '無夜間步驟'}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-secondary">次夜：</span>
                  <span className="text-secondary">
                    {selectedBoard.nightSchedule.subsequentNights.length > 0
                      ? selectedBoard.nightSchedule.subsequentNights
                          .map((s, idx) => `${idx + 1}. ${s.actorLabel}`)
                          .join(' → ')
                      : '無夜間步驟'}
                  </span>
                </div>
              </div>
            </section>

            {/* 2. 本板角色技能一覽（直讀 src/data/roles.ts，與角色圖鑑共用資料源） */}
            <section className="space-y-3 border-t border-subtle pt-3">
              <h3 className="text-[12px] font-semibold uppercase tracking-wider text-secondary">
                本板角色技能一覽
              </h3>
              <div className="space-y-3">
                {selectedBoardDetails.campGroups.map((group) => (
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
                              <span
                                className={`rounded-md border border-subtle bg-canvas px-1.5 py-0.5 text-[11px] font-semibold ${group.accentClass}`}
                              >
                                {CATEGORY_LABELS[role.category]}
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

            {selectedBoard.qaList.length > 0 && (
              <div className="divide-y divide-subtle border-t border-subtle pt-2">
                {selectedBoard.qaList.map((qa) => (
                  <div key={qa.id} className="py-2.5">
                    <div className="text-[14px] font-semibold text-primary">Q：{qa.question}</div>
                    <p className="mt-1 whitespace-pre-line text-[12px] leading-5 text-secondary">
                      A：{qa.answer}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </SlideDrawer>
    </div>
  );
}
