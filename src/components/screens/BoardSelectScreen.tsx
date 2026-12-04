import { useEffect, useMemo, useState } from 'react';
import { ALL_BOARDS, filterBoards } from '../../data/boards';
import type { PlayerCountFilter } from '../../logic/types';
import { useGameStore } from '../../store/gameStore';
import { formatBoardRoleList } from '../common/displayHelpers';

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

interface BoardSelectScreenProps {
  onPreviewBoardChange?: (boardId: string | null) => void;
}

export function BoardSelectScreen({ onPreviewBoardChange }: BoardSelectScreenProps) {
  const selectedBoardId = useGameStore((s) => s.selectedBoardId);
  const selectBoard = useGameStore((s) => s.selectBoard);
  const goToHostSetup = useGameStore((s) => s.goToHostSetup);

  const [countFilter, setCountFilter] = useState<PlayerCountFilter | 'all'>('all');
  const [query, setQuery] = useState('');
  const [previewBoardId, setPreviewBoardId] = useState<string>(
    selectedBoardId ?? ALL_BOARDS[0]?.id ?? '',
  );

  const filteredBoards = useMemo(
    () => filterBoards(ALL_BOARDS, countFilter, query),
    [countFilter, query],
  );

  const activeBoard = useMemo(() => {
    const matched = filteredBoards.find((b) => b.id === previewBoardId);
    return matched ?? filteredBoards[0] ?? null;
  }, [filteredBoards, previewBoardId]);

  useEffect(() => {
    onPreviewBoardChange?.(activeBoard?.id ?? null);
  }, [activeBoard?.id, onPreviewBoardChange]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden">
      {/* 篩選與搜尋列 */}
      <section className="shrink-0 space-y-2">
        <div className="flex gap-1 overflow-x-auto pb-0.5">
          {COUNT_FILTERS.map((filter) => {
            const active = countFilter === filter.value;
            return (
              <button
                key={filter.value}
                type="button"
                onClick={() => setCountFilter(filter.value)}
                className={`tap-cell min-h-11 shrink-0 rounded-md px-3 text-[12px] font-semibold ${
                  active
                    ? 'border-selected-sheriff bg-sheriff-tint text-sheriff'
                    : 'border border-transparent bg-surface text-secondary hover:bg-elevated hover:text-primary'
                }`}
              >
                {filter.label}
              </button>
            );
          })}
        </div>

        <div className="relative">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜尋板子或角色名..."
            className="min-h-12 w-full rounded-md border border-subtle bg-surface px-3 pr-14 text-base text-primary transition-colors placeholder:text-muted focus:border-sheriff focus:bg-elevated focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="tap absolute right-1.5 top-1.5 min-h-9 rounded-md px-2.5 text-[12px] font-medium text-secondary hover:bg-elevated hover:text-primary"
            >
              清除
            </button>
          )}
        </div>
      </section>

      {/* 板子清單（板子名稱 ＋ 人數 ＋ 具體角色配置清單） */}
      <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-subtle bg-surface">
        <div className="flex shrink-0 items-center justify-between border-b border-subtle px-3 py-2 text-[12px] text-muted">
          <span>步驟 2 / 2 · 選擇板子</span>
          <span className="tabular-nums">{filteredBoards.length} 個板子</span>
        </div>

        {filteredBoards.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
            <p className="text-[14px] text-secondary">無符合條件的板子</p>
            <button
              type="button"
              onClick={() => {
                setCountFilter('all');
                setQuery('');
              }}
              className="tap mt-3 min-h-11 rounded-md border border-subtle bg-canvas px-4 text-[12px] font-medium text-primary hover:border-strong"
            >
              重設篩選
            </button>
          </div>
        ) : (
          <div className="min-h-0 flex-1 divide-y divide-subtle overflow-y-auto">
            {filteredBoards.map((board) => {
              const isSelected = activeBoard?.id === board.id;
              return (
                <button
                  key={board.id}
                  type="button"
                  onClick={() => setPreviewBoardId(board.id)}
                  className={`tap flex min-h-14 w-full flex-col gap-1 px-3 py-2.5 text-left ${
                    isSelected
                      ? 'border-l-2 border-sheriff bg-sheriff-tint'
                      : 'border-l-2 border-transparent hover:bg-elevated active:bg-elevated'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span
                      className={`truncate text-[14px] font-semibold ${
                        isSelected ? 'text-sheriff' : 'text-primary'
                      }`}
                    >
                      {board.name}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {board.automationLevel === 'partial_manual' && (
                        <span className="rounded-md border border-subtle bg-canvas px-1.5 py-0.5 text-[12px] font-medium text-muted">
                          部分手動
                        </span>
                      )}
                      {isSelected && (
                        <span className="rounded-md border border-sheriff-border px-1.5 py-0.5 text-[12px] font-semibold text-sheriff">
                          已選
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="line-clamp-2 text-[12px] leading-4 text-secondary">
                    {formatBoardRoleList(board)}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 底部固定操作區：返回模式 ＋ 單一實心主按鈕（規則統一由頂部 TopBar 開啟） */}
      {activeBoard && (
        <footer className="flex shrink-0 items-center gap-2 border-t border-subtle pt-2">
          <button
            type="button"
            onClick={goToHostSetup}
            className="tap min-h-12 shrink-0 rounded-md border border-subtle bg-surface px-3 text-[12px] font-medium text-secondary hover:border-strong hover:text-primary"
          >
            模式
          </button>
          <button
            type="button"
            onClick={() => selectBoard(activeBoard.id)}
            className="tap min-h-12 flex-1 truncate rounded-md bg-sheriff px-4 text-[14px] font-semibold text-inverse hover:opacity-90"
          >
            進入房間：{activeBoard.name}
          </button>
        </footer>
      )}
    </div>
  );
}
