import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { getBoardById } from '../../data/boards';
import { getRoleById } from '../../data/roles';
import {
  NEW_MOON_CATEGORY_LABELS,
  formatChineseDay,
  formatChineseNight,
  shouldMaskHistoryRoles,
} from '../../logic';
import type {
  ConversionRuntimeState,
  DayHistoryEntry,
  NightHistoryEntry,
  PlayerSeat,
} from '../../logic/types';
import { useGameStore } from '../../store/gameStore';
import type { GeneratedSummaryImage } from '../../utils/exportGameSummaryImage';
import { SlideDrawer } from './SlideDrawer';
import { SummaryImageModal } from './SummaryImageModal';
import {
  DEATH_REASON_LABELS,
  formatNightActionLogs,
  formatSeatNum,
  formatVoteRecordLines,
  getRoleBadgeClasses,
} from './displayHelpers';

function getSeatRoleAnnotation(
  seat: PlayerSeat | undefined,
  conversionState?: ConversionRuntimeState,
): { label: string; colorClass: string } | null {
  if (!seat || !seat.roleId) return null;
  const role = getRoleById(seat.roleId);
  const baseName = role?.name ?? seat.roleId;
  const extras: string[] = [];
  if (seat.secondRoleId) {
    const secondName = getRoleById(seat.secondRoleId)?.name ?? seat.secondRoleId;
    extras.push(`+${secondName}`);
  }
  if (seat.statuses.infectedBySeedWolf) extras.push('感染');
  if (seat.statuses.convertedByAwakenedGargoyle) extras.push('轉化');
  if (seat.roleId === 'shadow' && conversionState?.shadowInheritedRoleId) {
    const inhName =
      getRoleById(conversionState.shadowInheritedRoleId)?.name ??
      conversionState.shadowInheritedRoleId;
    extras.push(`→${inhName}`);
  }
  const effectiveWolf =
    role?.faction === 'wolf' ||
    seat.statuses.infectedBySeedWolf ||
    seat.statuses.convertedByAwakenedGargoyle;
  const colorClass = effectiveWolf
    ? 'text-wolf'
    : role?.faction === 'third_party'
      ? 'text-third'
      : 'text-good';
  return {
    label: extras.length > 0 ? `${baseName}·${extras.join('·')}` : baseName,
    colorClass,
  };
}

interface HistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  nightHistory: NightHistoryEntry[];
  dayHistory: DayHistoryEntry[];
}

function InProgressNightSection({
  round,
  renderAnnotatedText,
}: {
  round: number;
  renderAnnotatedText: (text: string) => ReactNode;
}) {
  const currentNightDraft = useGameStore((s) => s.currentNightDraft);
  const pendingSelfExplodeSeat = useGameStore((s) => s.pendingSelfExplodeSeat);
  const liveLines = formatNightActionLogs(
    currentNightDraft,
    undefined,
    pendingSelfExplodeSeat,
  );

  return (
    <section className="border-l-2 border-sheriff py-3 pl-3">
      <h3 className="text-[12px] font-semibold tabular-nums text-sheriff">
        {formatChineseNight(round)}（進行中）
      </h3>
      {liveLines.length === 0 ? (
        <p className="mt-1 text-[12px] text-muted">尚未確認行動目標。</p>
      ) : (
        <ul className="mt-1.5 space-y-1 text-[14px] text-primary tabular-nums">
          {liveLines.map((line, idx) => (
            <li key={idx}>• {renderAnnotatedText(line)}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function HistoryDrawer({
  open,
  onClose,
  nightHistory,
  dayHistory,
}: HistoryDrawerProps) {
  const [selectedRound, setSelectedRound] = useState<'all' | number>('all');
  const [showSeatSummary, setShowSeatSummary] = useState(true);
  const [exportingImage, setExportingImage] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [summaryImage, setSummaryImage] = useState<GeneratedSummaryImage | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const selectedBoardId = useGameStore((s) => s.selectedBoardId);
  const phase = useGameStore((s) => s.phase);
  const hostMode = useGameStore((s) => s.hostMode);
  const seats = useGameStore((s) => s.seats);
  const round = useGameStore((s) => s.round);
  const winner = useGameStore((s) => s.winner);
  const sheriffState = useGameStore((s) => s.sheriffState);
  const ruleOverrides = useGameStore((s) => s.ruleOverrides);
  const mechWolfState = useGameStore((s) => s.mechWolfState);
  const hybridState = useGameStore((s) => s.hybridState);
  const conversionState = useGameStore((s) => s.conversionState);
  const thirdPartySpecialState = useGameStore((s) => s.thirdPartySpecialState);

  const board = getBoardById(selectedBoardId);
  const isRoleMasked = shouldMaskHistoryRoles({ phase, judgeMode: hostMode.judgeMode });
  const canExportImage =
    !isRoleMasked && seats.length > 0 && (nightHistory.length > 0 || dayHistory.length > 0);

  const handleExportSummaryImage = async () => {
    if (exportingImage || !canExportImage) return;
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

  const maxRound = Math.max(
    0,
    ...nightHistory.map((n) => n.round),
    ...dayHistory.map((d) => d.round),
  );

  const rounds = useMemo(
    () => Array.from({ length: maxRound }, (_, idx) => idx + 1),
    [maxRound],
  );

  const visibleRounds = useMemo(() => {
    if (selectedRound === 'all') return rounds;
    return rounds.filter((r) => r === selectedRound);
  }, [rounds, selectedRound]);

  const seatByNumber = useMemo(
    () => new Map(seats.map((s) => [s.seatNumber, s])),
    [seats],
  );

  const renderAnnotatedText = (text: string): ReactNode => {
    if (isRoleMasked) return text;
    const parts = text.split(/(\b\d{1,2}\s*號)/g);
    if (parts.length <= 1) return text;
    return parts.map((part, idx) => {
      const m = part.match(/^(\d{1,2})\s*號$/);
      if (!m) return <Fragment key={idx}>{part}</Fragment>;
      const seatNum = Number(m[1]);
      const info = getSeatRoleAnnotation(seatByNumber.get(seatNum), conversionState);
      if (!info) return <Fragment key={idx}>{part}</Fragment>;
      return (
        <Fragment key={idx}>
          <span className="font-semibold text-primary tabular-nums">{part}</span>
          <span className={`ml-0.5 text-[12px] font-medium ${info.colorClass}`}>
            （{info.label}）
          </span>
        </Fragment>
      );
    });
  };

  const showInProgressNight =
    open && !isRoleMasked && phase === 'night' && hostMode.judgeMode === 'physical_judge';

  return (
    <>
      <SlideDrawer open={open} onClose={onClose} title="歷史紀錄" placement="bottom">
        <div className="space-y-3">
          {canExportImage && (
            <button
              type="button"
              onClick={handleExportSummaryImage}
              disabled={exportingImage}
              className="min-h-12 w-full rounded-md border border-sheriff-border bg-sheriff-tint px-4 text-[14px] font-semibold text-sheriff transition hover:opacity-90 disabled:opacity-60"
            >
              {exportingImage ? '正在產生復盤圖片…' : '匯出復盤表格圖（PNG）'}
            </button>
          )}
          {exportError && (
            <div className="border-l-2 border-wolf bg-wolf-tint px-3 py-1.5 text-[12px] font-medium text-wolf">
              {exportError}
            </div>
          )}

          {/* 頂部座位身分總覽（線上語音法官進行中或傳閱階段自動隱藏以防底牌外洩） */}
          {!isRoleMasked && seats.length > 0 && (
            <section className="border-b border-subtle pb-3">
              <button
                type="button"
                onClick={() => setShowSeatSummary((prev) => !prev)}
                className="flex min-h-10 w-full items-center justify-between text-left text-[12px] font-semibold text-secondary hover:text-primary"
              >
                <span>座位身分對照（{seats.length} 人）</span>
                <span className="text-muted">{showSeatSummary ? '收合' : '展開'}</span>
              </button>
              {showSeatSummary && (
                <div className="mt-1.5 grid grid-cols-2 gap-x-3 divide-y divide-subtle border-t border-subtle">
                  {seats.map((seat) => {
                    const info = getSeatRoleAnnotation(seat, conversionState);
                    const badgeClasses = seat.roleId
                      ? getRoleBadgeClasses(seat.roleId)
                      : 'border-subtle bg-canvas text-muted';
                    return (
                      <div
                        key={seat.seatNumber}
                        className={`flex min-h-10 items-center justify-between gap-1.5 py-1.5 ${
                          seat.isAlive ? '' : 'opacity-60'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="w-6 shrink-0 text-[12px] font-semibold tabular-nums text-primary">
                            {formatSeatNum(seat.seatNumber)}
                          </span>
                          {!seat.isAlive && (
                            <span className="shrink-0 text-[12px] text-wolf">亡</span>
                          )}
                          <span className="truncate text-[12px] text-secondary">
                            {seat.nickname.trim() || `${seat.seatNumber}號`}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[12px] font-medium leading-4 ${badgeClasses}`}
                        >
                          {info?.label ?? '未認領'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* 按晚數／回合快速查閱切換列 */}
        {rounds.length > 1 && (
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedRound('all')}
              className={`min-h-10 shrink-0 rounded-md px-3 text-[12px] font-semibold transition ${
                selectedRound === 'all'
                  ? 'bg-sheriff text-inverse'
                  : 'border border-subtle bg-canvas text-secondary hover:border-strong hover:text-primary'
              }`}
            >
              全部
            </button>
            {rounds.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setSelectedRound(r)}
                className={`min-h-10 shrink-0 rounded-md px-3 text-[12px] font-semibold tabular-nums transition ${
                  selectedRound === r
                    ? 'bg-sheriff text-inverse'
                    : 'border border-subtle bg-canvas text-secondary hover:border-strong hover:text-primary'
                }`}
              >
                {formatChineseNight(r)}
              </button>
            ))}
          </div>
        )}

        <div className="divide-y divide-subtle">
          {showInProgressNight && selectedRound === 'all' && (
            <InProgressNightSection
              round={round}
              renderAnnotatedText={renderAnnotatedText}
            />
          )}

          {maxRound === 0 && !showInProgressNight ? (
            <p className="py-6 text-center text-[14px] text-muted">尚無對局操作紀錄。</p>
          ) : (
            visibleRounds.map((round) => {
              const night = nightHistory.find((n) => n.round === round);
              const day = dayHistory.find((d) => d.round === round);
              const nightSkillLines =
                !isRoleMasked && night ? formatNightActionLogs(night.draft, night) : [];
              return (
                <section key={round} className="space-y-2 py-3">
                  <h3 className="text-[12px] font-semibold tabular-nums text-sheriff">
                    第 {round} 回合
                  </h3>
                  {night && (
                    <div className="space-y-1.5">
                      {!isRoleMasked && (
                        <>
                          <div className="text-[12px] font-semibold text-secondary">
                            {formatChineseNight(round)} · 技能對象與結果
                          </div>
                          {nightSkillLines.length > 0 && (
                            <ul className="space-y-1 text-[14px] text-primary tabular-nums">
                              {nightSkillLines.map((line, idx) => (
                                <li key={idx}>• {renderAnnotatedText(line)}</li>
                              ))}
                            </ul>
                          )}
                        </>
                      )}
                      <div className="pt-1 text-[12px] font-semibold text-secondary">
                        {isRoleMasked ? `${formatChineseNight(round)} · 公開死訊` : '天亮結果'}
                      </div>
                      {night.deaths.length === 0 ? (
                        <p className="text-[14px] text-good">平安夜</p>
                      ) : (
                        <ul className="space-y-1 text-[14px] text-wolf tabular-nums">
                          {[...night.deaths]
                            .sort((a, b) => a.seat - b.seat)
                            .map((d, i) => {
                              const roleInfo = isRoleMasked
                                ? null
                                : getSeatRoleAnnotation(
                                    seatByNumber.get(d.seat),
                                    conversionState,
                                  );
                              return (
                                <li key={i}>
                                  • {formatSeatNum(d.seat)} 號
                                  {roleInfo && (
                                    <span className={`ml-0.5 text-[12px] font-medium ${roleInfo.colorClass}`}>
                                      （{roleInfo.label}）
                                    </span>
                                  )}
                                  {!isRoleMasked && (
                                    <span className="text-wolf"> · {DEATH_REASON_LABELS[d.reason]}</span>
                                  )}
                                </li>
                              );
                            })}
                        </ul>
                      )}
                      {night.newMoonEvents && night.newMoonEvents.length > 0 && (
                        <div className="mt-1.5 space-y-1 border-l-2 border-third pl-2.5">
                          <div className="text-[12px] font-semibold text-third">本輪新月事件</div>
                          {night.newMoonEvents.map((ev) => (
                            <div key={ev.eventId} className="space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5 text-[14px] font-semibold text-primary">
                                <span>{ev.name}</span>
                                <span className="rounded-md border border-third-border bg-third-tint px-1.5 py-0.5 text-[12px] font-medium text-third">
                                  {NEW_MOON_CATEGORY_LABELS[ev.category]}
                                </span>
                                {ev.isManual && (
                                  <span className="rounded-md border border-sheriff-border bg-sheriff-tint px-1.5 py-0.5 text-[12px] font-medium text-sheriff">
                                    手動
                                  </span>
                                )}
                              </div>
                              <p className="text-[12px] leading-4 text-secondary">
                                {ev.description}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {day && day.events.filter((evt) => !evt.startsWith('發言順序')).length > 0 && (
                    <div className="space-y-1 border-t border-subtle pt-2">
                      <div className="text-[12px] font-semibold text-secondary">
                        {formatChineseDay(round)} · 白天事件
                      </div>
                      <ul className="space-y-1.5 text-[14px] text-secondary tabular-nums">
                        {(() => {
                          const remainingVoteEvents = [...(day.structuredEvents ?? [])].filter(
                            (s) => s.voteRecord,
                          );
                          return day.events
                            .filter((evt) => !evt.startsWith('發言順序'))
                            .map((evt, i) => {
                            const matchIdx = remainingVoteEvents.findIndex(
                              (s) => s.summary === evt,
                            );
                            const matched =
                              matchIdx !== -1 ? remainingVoteEvents.splice(matchIdx, 1)[0] : null;
                            const voteRecord = matched?.voteRecord;
                            const isPkVote = Boolean(
                              voteRecord && (matched?.type === 'exile_pk' || voteRecord.roundIndex >= 2),
                            );
                            const isAllAbstain = Boolean(
                              voteRecord && Object.keys(voteRecord.totals).length === 0,
                            );
                            return (
                              <li key={i}>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span>• {renderAnnotatedText(evt)}</span>
                                  {isPkVote && (
                                    <span className="rounded-md border border-sheriff-border bg-sheriff-tint px-1.5 py-0.5 text-[12px] font-semibold leading-4 text-sheriff">
                                      平票 PK
                                    </span>
                                  )}
                                </div>
                                {voteRecord && (
                                  <div className="mt-1 space-y-0.5 border-l-2 border-subtle pl-2.5 text-[12px] text-muted tabular-nums">
                                    {isAllAbstain ? (
                                      <div>
                                        全員棄票（
                                        {renderAnnotatedText(
                                          (voteRecord.abstainers.length > 0
                                            ? voteRecord.abstainers
                                            : voteRecord.eligibleVoters ?? []
                                          )
                                            .map((s) => `${formatSeatNum(s)} 號`)
                                            .join('、') || '無',
                                        )}
                                        ）
                                      </div>
                                    ) : (
                                      formatVoteRecordLines(voteRecord).map((line, lineIdx) => (
                                        <div key={lineIdx}>{renderAnnotatedText(line)}</div>
                                      ))
                                    )}
                                  </div>
                                )}
                              </li>
                            );
                          });
                        })()}
                      </ul>
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>
      </div>
    </SlideDrawer>

    <SummaryImageModal
      open={previewOpen}
      image={summaryImage}
      onClose={() => setPreviewOpen(false)}
    />
    </>
  );
}
