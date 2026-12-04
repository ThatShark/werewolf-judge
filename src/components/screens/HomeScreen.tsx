import { ALL_BOARDS } from '../../data/boards';
import { ROLE_LIST } from '../../data/roles';
import type { GamePhase } from '../../logic/types';
import { PHASE_LABELS } from '../common/displayHelpers';

interface HomeScreenProps {
  hasActiveGame: boolean;
  currentPhase: GamePhase;
  selectedBoardName?: string;
  onHost: () => void;
  onJoin: () => void;
  onRules: () => void;
  onAbout: () => void;
}

export function HomeScreen({
  hasActiveGame,
  currentPhase,
  selectedBoardName,
  onHost,
  onJoin,
  onRules,
  onAbout,
}: HomeScreenProps) {
  const secondaryItems = [
    { label: '加入房間', onClick: onJoin, disabled: true, badge: '即將推出' },
    { label: '規則圖鑑', onClick: onRules, disabled: false, badge: undefined },
    { label: '關於', onClick: onAbout, disabled: false, badge: undefined },
  ];

  return (
    <div className="safe-pt safe-pb mx-auto flex h-full w-full max-w-lg flex-col justify-between px-4 py-6 [--safe-pad-t:1.5rem] [--safe-pad-b:1.5rem] md:max-w-2xl md:py-10 md:[--safe-pad-t:2.5rem] md:[--safe-pad-b:2.5rem]">
      <header className="shrink-0 space-y-3 pt-2">
        <div className="border-l-2 border-sheriff pl-3">
          <div className="text-[12px] font-semibold uppercase tracking-[0.2em] text-muted">
            WEREWOLF JUDGE CONSOLE
          </div>
          <h1 className="mt-1 text-[18px] font-semibold leading-6 text-primary">狼人殺法官輔助</h1>
        </div>
        {hasActiveGame && (
          <div className="anim-fade border-l-2 border-sheriff bg-sheriff-tint px-3 py-2">
            <div className="text-[12px] font-medium text-secondary">進行中</div>
            <div className="mt-0.5 truncate text-[14px] font-semibold tabular-nums text-sheriff">
              {selectedBoardName ?? '已選板子'} · {PHASE_LABELS[currentPhase]}
            </div>
          </div>
        )}
      </header>

      <nav aria-label="主頁功能入口" className="my-auto flex w-full flex-col gap-4 py-6">
        <button
          type="button"
          onClick={onHost}
          className="tap flex min-h-14 w-full items-center justify-between rounded-md bg-sheriff px-4 text-left text-[14px] font-semibold text-inverse hover:opacity-90"
        >
          <span>{hasActiveGame ? '繼續主持對局' : '主持開局'}</span>
          <span className="text-[14px] font-semibold">→</span>
        </button>

        <div className="divide-y divide-subtle overflow-hidden rounded-lg border border-subtle bg-surface">
          {secondaryItems.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={item.disabled}
              onClick={() => {
                if (!item.disabled) {
                  item.onClick();
                }
              }}
              className={`group flex min-h-12 w-full items-center justify-between px-4 text-left text-[14px] font-medium ${
                item.disabled
                  ? 'cursor-not-allowed bg-canvas/40 text-muted opacity-55'
                  : 'tap text-primary hover:bg-elevated active:bg-elevated'
              }`}
            >
              <span>{item.label}</span>
              {item.disabled && item.badge ? (
                <span className="shrink-0 rounded border border-subtle bg-canvas px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                  {item.badge}
                </span>
              ) : (
                <span className="text-[12px] text-muted transition-colors group-hover:text-secondary group-active:text-secondary">
                  →
                </span>
              )}
            </button>
          ))}
        </div>
      </nav>

      <footer className="shrink-0 text-[12px] tabular-nums text-muted">
        {ALL_BOARDS.length} 板子 · {ROLE_LIST.length} 角色 · 本機自動保存
      </footer>
    </div>
  );
}
