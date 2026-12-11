import { useMemo, useState } from 'react';
import { getBoardById } from '../../data/boards';
import { getRoleById } from '../../data/roles';
import { isSeatEffectiveWolf } from '../../logic';
import { useGameStore } from '../../store/gameStore';
import type { GeneratedSummaryImage } from '../../utils/exportGameSummaryImage';
import { ConfirmModal } from '../common/ConfirmModal';
import { SlideDrawer } from '../common/SlideDrawer';
import { SummaryImageModal } from '../common/SummaryImageModal';
import {
  buildGameReplayText,
  formatDeathReason,
  formatFactionLabel,
  formatSeatNum,
  formatVoteRecordLines,
  getRoleBadgeClasses,
} from '../common/displayHelpers';

type ReplayDrawerTab = 'identities' | 'timeline';

export function GameOverScreen() {
  const selectedBoardId = useGameStore((s) => s.selectedBoardId);
  const round = useGameStore((s) => s.round);
  const seats = useGameStore((s) => s.seats);
  const winner = useGameStore((s) => s.winner);
  const winReason = useGameStore((s) => s.winReason);
  const sheriffState = useGameStore((s) => s.sheriffState);
  const mechWolfState = useGameStore((s) => s.mechWolfState);
  const hybridState = useGameStore((s) => s.hybridState);
  const conversionState = useGameStore((s) => s.conversionState);
  const thirdPartySpecialState = useGameStore((s) => s.thirdPartySpecialState);
  const ruleOverrides = useGameStore((s) => s.ruleOverrides);
  const nightHistory = useGameStore((s) => s.nightHistory);
  const dayHistory = useGameStore((s) => s.dayHistory);
  const restartGame = useGameStore((s) => s.restartGame);
  const dissolveRoom = useGameStore((s) => s.dissolveRoom);
  const forceContinueGame = useGameStore((s) => s.forceContinueGame);

  const [replayOpen, setReplayOpen] = useState(false);
  const [replayTab, setReplayTab] = useState<ReplayDrawerTab>('identities');
  const [copied, setCopied] = useState(false);
  const [exportingImage, setExportingImage] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [summaryImage, setSummaryImage] = useState<GeneratedSummaryImage | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [confirmContinueOpen, setConfirmContinueOpen] = useState(false);
  const [confirmRestartOpen, setConfirmRestartOpen] = useState(false);
  const [confirmDissolveOpen, setConfirmDissolveOpen] = useState(false);

  const board = getBoardById(selectedBoardId);

  const winningSeats = useMemo(() => {
    if (!winner || winner === 'draw') return seats;
    const tpSeatNumbers = new Set<number>();
    if (conversionState?.cupidAffiliation === 'third_party' && conversionState.cupidLovers) {
      tpSeatNumbers.add(conversionState.cupidLovers[0]);
      tpSeatNumbers.add(conversionState.cupidLovers[1]);
      const cupid = seats.find((s) => s.roleId === 'cupid');
      if (cupid) tpSeatNumbers.add(cupid.seatNumber);
    }
    if (conversionState?.ghostBrideGroomSeat != null) {
      tpSeatNumbers.add(conversionState.ghostBrideGroomSeat);
      if (conversionState.ghostBrideWitnessSeat != null) {
        tpSeatNumbers.add(conversionState.ghostBrideWitnessSeat);
      }
      const bride = seats.find((s) => s.roleId === 'ghost_bride');
      if (bride) tpSeatNumbers.add(bride.seatNumber);
    }
    if (conversionState?.shadowAvengerThirdParty) {
      const av = seats.find((s) => s.roleId === 'avenger');
      const sh = seats.find((s) => s.roleId === 'shadow');
      if (av) tpSeatNumbers.add(av.seatNumber);
      if (sh) tpSeatNumbers.add(sh.seatNumber);
    }
    return seats.filter((seat) => {
      const role = getRoleById(seat.roleId);
      const isEffectiveWolf = isSeatEffectiveWolf(seat, {
        conversionState,
        thirdPartySpecialState,
      });
      const isTp =
        tpSeatNumbers.has(seat.seatNumber) ||
        seat.secondRoleId === 'jack_the_ripper' ||
        seat.secondRoleId === 'fanatic' ||
        role?.faction === 'third_party';
      if (winner === 'wolf') return isEffectiveWolf && !isTp;
      if (winner === 'third_party') return isTp;
      return !isEffectiveWolf && !isTp;
    });
  }, [seats, winner, conversionState, thirdPartySpecialState]);

  const timelineRounds = useMemo(() => {
    const maxRound = Math.max(
      round,
      ...nightHistory.map((n) => n.round),
      ...dayHistory.map((d) => d.round),
      1,
    );
    const items: Array<{
      round: number;
      night?: (typeof nightHistory)[number];
      day?: (typeof dayHistory)[number];
    }> = [];
    for (let r = 1; r <= maxRound; r += 1) {
      const night = nightHistory.find((n) => n.round === r);
      const day = dayHistory.find((d) => d.round === r);
      if (night || day) {
        items.push({ round: r, night, day });
      }
    }
    return items;
  }, [round, nightHistory, dayHistory]);

  const replayText = useMemo(
    () =>
      buildGameReplayText(
        {
          round,
          winner,
          winReason,
          seats,
          sheriffState,
          mechWolfState,
          ruleOverrides,
          nightHistory,
          dayHistory,
        },
        board,
      ),
    [
      round,
      winner,
      winReason,
      seats,
      sheriffState,
      mechWolfState,
      ruleOverrides,
      nightHistory,
      dayHistory,
      board,
    ],
  );

  const handleCopyReplay = async () => {
    try {
      await navigator.clipboard.writeText(replayText);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = replayText;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2400);
  };

  const handleExportSummaryImage = async () => {
    if (exportingImage) return;
    setExportingImage(true);
    setExportError(null);
    try {
      const { generateGameSummaryImage } = await import('../../utils/exportGameSummaryImage');
      const generated = await generateGameSummaryImage(
        {
          round,
          seats,
          winner,
          sheriffState,
          ruleOverrides,
          nightHistory,
          dayHistory,
          mechWolfState,
          hybridState,
          conversionState,
          thirdPartySpecialState,
        },
        board,
      );
      setSummaryImage(generated);
      setPreviewOpen(true);
    } catch (err) {
      setExportError(
        err instanceof Error && err.message
          ? `產生復盤圖片失敗：${err.message}`
          : '產生復盤圖片失敗，請稍後再試。',
      );
    } finally {
      setExportingImage(false);
    }
  };

  const isWolfWin = winner === 'wolf';
  const isThirdPartyWin = winner === 'third_party';
  const isDraw = winner === 'draw';

  const accentBorder = isWolfWin
    ? 'border-wolf'
    : isThirdPartyWin
      ? 'border-third'
      : isDraw
        ? 'border-strong'
        : 'border-good';

  const titleColor = isWolfWin
    ? 'text-wolf'
    : isThirdPartyWin
      ? 'text-third'
      : isDraw
        ? 'text-primary'
        : 'text-good';

  const learnedRoleName = mechWolfState.learnedRoleId
    ? (getRoleById(mechWolfState.learnedRoleId)?.name ?? mechWolfState.learnedRoleId)
    : null;

  const replayTabs: Array<{ id: ReplayDrawerTab; label: string }> = [
    { id: 'identities', label: `全場身分 (${seats.length})` },
    { id: 'timeline', label: '時間軸' },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      {/* 1. 極簡獲勝宣告（移除冗餘輪數／存活／警長摘要） */}
      <section className={`shrink-0 border-l-4 bg-surface px-4 py-4 ${accentBorder}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className={`text-[24px] font-bold leading-8 ${titleColor}`}>
              {isDraw ? '本局平局' : `${formatFactionLabel(winner)}勝利`}
            </h1>
            {winReason && <p className="mt-1 text-[14px] text-secondary">{winReason}</p>}
          </div>
          <button
            type="button"
            onClick={() => setConfirmContinueOpen(true)}
            className="min-h-10 shrink-0 rounded-md border border-subtle bg-canvas px-2.5 text-[12px] font-medium text-muted hover:border-strong hover:text-primary"
          >
            誤判繼續
          </button>
        </div>
      </section>

      {/* 2. 獲勝玩家座號與角色清單 */}
      <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-subtle bg-surface">
        <div className="shrink-0 border-b border-subtle px-3.5 py-2.5 text-[12px] font-semibold text-secondary">
          {isDraw ? '全場玩家' : '獲勝玩家名單'}
        </div>
        <div className="min-h-0 flex-1 divide-y divide-subtle overflow-y-auto px-3.5">
          {winningSeats.map((seat) => {
            const role = getRoleById(seat.roleId);
            const secondRole = seat.secondRoleId ? getRoleById(seat.secondRoleId) : undefined;
            return (
              <div
                key={seat.seatNumber}
                className="flex min-h-12 items-center justify-between gap-2 py-2"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="w-7 shrink-0 text-[16px] font-semibold tabular-nums text-primary">
                    {formatSeatNum(seat.seatNumber)}
                  </span>
                  <span className="truncate text-[14px] font-medium text-primary">
                    {seat.nickname.trim() || `${seat.seatNumber}號`}
                  </span>
                  {seat.gender && (
                    <span className="shrink-0 rounded border border-subtle bg-canvas px-1.5 py-0.5 text-[12px] text-secondary">
                      {seat.gender === 'male' ? '男' : '女'}
                    </span>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                  {seat.statuses.convertedByAwakenedGargoyle && (
                    <span className="rounded-md border border-wolf-border bg-wolf-tint px-1.5 py-0.5 text-[12px] font-semibold text-wolf">
                      轉化
                    </span>
                  )}
                  {seat.statuses.isPuppetized && (
                    <span className="rounded-md border border-wolf-border bg-wolf-tint px-1.5 py-0.5 text-[12px] font-semibold text-wolf">
                      傀儡
                    </span>
                  )}
                  {seat.roleId === 'mech_wolf' && learnedRoleName && (
                    <span className="text-[12px] text-third">學:{learnedRoleName}</span>
                  )}
                  {secondRole && (
                    <span
                      className={`rounded-md border px-1.5 py-0.5 text-[12px] font-semibold ${getRoleBadgeClasses(secondRole.id)}`}
                    >
                      +{secondRole.name}
                    </span>
                  )}
                  {role && (
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[12px] font-semibold ${getRoleBadgeClasses(role.id)}`}
                    >
                      {role.name}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. 底部核心操作列：匯出復盤表格圖 ＋ 復盤紀錄 ＋ 結束 ＋ 再來一局 */}
      <footer className="flex shrink-0 flex-col gap-2 border-t border-subtle pt-2">
        {exportError && (
          <div className="border-l-2 border-wolf bg-wolf-tint px-3 py-1.5 text-[12px] font-medium text-wolf">
            {exportError}
          </div>
        )}
        <button
          type="button"
          onClick={handleExportSummaryImage}
          disabled={exportingImage}
          className="min-h-12 w-full rounded-md border border-sheriff-border bg-sheriff-tint px-4 text-[14px] font-semibold text-sheriff transition hover:opacity-90 disabled:opacity-60"
        >
          {exportingImage ? '正在產生復盤圖片…' : '匯出復盤表格圖（PNG）'}
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setReplayOpen(true)}
            className="min-h-12 shrink-0 rounded-md border border-subtle bg-surface px-4 text-[14px] font-semibold text-primary hover:border-strong"
          >
            復盤紀錄
          </button>
          <button
            type="button"
            onClick={() => setConfirmDissolveOpen(true)}
            className="min-h-12 shrink-0 rounded-md border border-subtle bg-canvas px-3 text-[12px] font-medium text-secondary hover:border-wolf-border hover:text-wolf"
          >
            結束
          </button>
          <button
            type="button"
            onClick={() => setConfirmRestartOpen(true)}
            className="min-h-12 flex-1 rounded-md bg-sheriff px-4 text-[14px] font-semibold text-inverse transition hover:opacity-90"
          >
            再來一局
          </button>
        </div>
      </footer>

      {/* 復盤紀錄抽屜（全場身分／時間軸／筆記／匯出） */}
      <SlideDrawer
        open={replayOpen}
        onClose={() => setReplayOpen(false)}
        title="復盤紀錄"
        placement="bottom"
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <nav
              role="tablist"
              aria-label="復盤分頁"
              className="grid flex-1 grid-cols-2 gap-1 rounded-md border border-subtle bg-canvas p-1"
            >
              {replayTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={replayTab === t.id}
                  onClick={() => setReplayTab(t.id)}
                  className={`min-h-10 rounded-md text-[12px] font-semibold tabular-nums transition ${
                    replayTab === t.id
                      ? 'bg-elevated text-primary'
                      : 'text-secondary hover:text-primary'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </nav>
            <div className="flex shrink-0 gap-1">
              <button
                type="button"
                onClick={handleCopyReplay}
                className="min-h-10 rounded-md border border-subtle bg-canvas px-2.5 text-[12px] font-medium text-secondary hover:text-primary"
              >
                {copied ? '已複製' : '複製'}
              </button>
              <button
                type="button"
                onClick={handleExportSummaryImage}
                disabled={exportingImage}
                className="min-h-10 rounded-md border border-sheriff-border bg-sheriff-tint px-2.5 text-[12px] font-semibold text-sheriff hover:opacity-90 disabled:opacity-60"
              >
                {exportingImage ? '產生中…' : '匯出表格圖'}
              </button>
            </div>
          </div>

          {replayTab === 'identities' && (
            <div className="divide-y divide-subtle">
              {seats.map((seat) => {
                const role = getRoleById(seat.roleId);
                const secondRole = seat.secondRoleId ? getRoleById(seat.secondRoleId) : undefined;
                return (
                  <div
                    key={seat.seatNumber}
                    className="flex items-center justify-between gap-2 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`w-6 shrink-0 text-[14px] font-semibold tabular-nums ${
                          seat.isAlive ? 'text-primary' : 'text-muted line-through'
                        }`}
                      >
                        {formatSeatNum(seat.seatNumber)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 truncate text-[14px] text-primary">
                          <span className="truncate">
                            {seat.nickname.trim() || `${seat.seatNumber}號`}
                          </span>
                          {seat.gender && (
                            <span className="shrink-0 rounded border border-subtle bg-canvas px-1 py-0.2 text-[12px] text-secondary">
                              {seat.gender === 'male' ? '男' : '女'}
                            </span>
                          )}
                        </div>
                        <div className="text-[12px] text-muted tabular-nums">
                          {seat.isAlive
                            ? '存活'
                            : `第 ${seat.deathRound ?? '?'} 輪 · ${formatDeathReason(seat.deathReason)}`}
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                      {secondRole && (
                        <span
                          className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[12px] font-semibold ${getRoleBadgeClasses(secondRole.id)}`}
                        >
                          +{secondRole.name}
                        </span>
                      )}
                      {role && (
                        <span
                          className={`shrink-0 rounded-md border px-2 py-0.5 text-[12px] font-semibold ${getRoleBadgeClasses(role.id)}`}
                        >
                          {role.name}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {replayTab === 'timeline' && (
            <div className="divide-y divide-subtle">
              {timelineRounds.map(({ round: r, night, day }) => (
                <div key={r} className="space-y-1.5 py-2.5">
                  <div className="text-[12px] font-semibold tabular-nums text-sheriff">
                    第 {r} 回合
                  </div>
                  {night && (
                    <div className="space-y-1">
                      <div className="text-[12px] text-secondary tabular-nums">
                        夜間：
                        {night.deaths.length === 0
                          ? '平安夜'
                          : night.deaths
                              .map((d) => `${formatSeatNum(d.seat)}號(${formatDeathReason(d.reason)})`)
                              .join('、')}
                      </div>
                      {night.newMoonEvents && night.newMoonEvents.length > 0 && (
                        <div className="space-y-0.5 border-l-2 border-third pl-2.5 text-[12px]">
                          {night.newMoonEvents.map((ev) => (
                            <div key={ev.eventId} className="text-secondary">
                              <span className="font-semibold text-third">新月｜{ev.name}</span>：
                              {ev.description}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {day && day.events.length > 0 && (
                    <ul className="space-y-1 text-[12px] text-primary">
                      {day.events.map((evt, idx) => {
                        const matchedVote = day.structuredEvents?.find(
                          (s) => s.summary === evt && s.voteRecord,
                        )?.voteRecord;
                        return (
                          <li key={idx}>
                            <div>• {evt}</div>
                            {matchedVote && (
                              <div className="mt-0.5 pl-3 text-[12px] tabular-nums text-muted">
                                {formatVoteRecordLines(matchedVote).join(' / ')}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </SlideDrawer>

      <SummaryImageModal
        open={previewOpen}
        image={summaryImage}
        onClose={() => setPreviewOpen(false)}
      />

      <ConfirmModal
        open={confirmContinueOpen}
        title="強制繼續對局"
        description="解除勝負鎖定並返回對局流程。"
        confirmLabel="確認繼續"
        tone="warning"
        onConfirm={() => {
          forceContinueGame();
          setConfirmContinueOpen(false);
        }}
        onCancel={() => setConfirmContinueOpen(false)}
      />

      <ConfirmModal
        open={confirmRestartOpen}
        title="再來一局"
        description="保留目前板子與玩家暱稱，重置回合與身分。"
        confirmLabel="確認重開"
        tone="primary"
        onConfirm={() => {
          restartGame({ keepNicknames: true });
          setConfirmRestartOpen(false);
        }}
        onCancel={() => setConfirmRestartOpen(false)}
      />

      <ConfirmModal
        open={confirmDissolveOpen}
        title="結束並清空房間"
        description="將清空本局資料並返回選板畫面。"
        confirmLabel="確認結束"
        tone="danger"
        onConfirm={() => {
          dissolveRoom();
          setConfirmDissolveOpen(false);
        }}
        onCancel={() => setConfirmDissolveOpen(false)}
      />
    </div>
  );
}
