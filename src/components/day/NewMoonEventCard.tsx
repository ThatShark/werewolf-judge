import { useEffect, useMemo, useRef, useState } from 'react';
import { ttsEngine } from '../../audio/ttsEngine';
import {
  NEW_MOON_CATEGORY_LABELS,
  NEW_MOON_CATEGORY_ORDER,
  buildNewMoonAnnouncementSpeech,
  computeNewMoonDayInsights,
  getAllTriggeredNewMoonEvents,
  getNewMoonEventPool,
  getNewMoonEventsForRound,
  isNewMoonBoard,
} from '../../logic';
import type { NewMoonEventCategory, NewMoonTriggeredEvent, NightHistoryEntry } from '../../logic/types';
import { useGameStore } from '../../store/gameStore';
import { SlideDrawer } from '../common/SlideDrawer';
import { formatSeatNum } from '../common/displayHelpers';

interface NewMoonEventCardProps {
  compact?: boolean;
  latestNight?: NightHistoryEntry | null;
}

export function NewMoonEventCard({ compact = false, latestNight = null }: NewMoonEventCardProps) {
  const selectedBoardId = useGameStore((s) => s.selectedBoardId);
  const round = useGameStore((s) => s.round);
  const seats = useGameStore((s) => s.seats);
  const hostMode = useGameStore((s) => s.hostMode);
  const onlineJudgeSettings = useGameStore((s) => s.onlineJudgeSettings);
  const ruleOverrides = useGameStore((s) => s.ruleOverrides);
  const newMoonState = useGameStore((s) => s.newMoonState);

  const rerollNewMoonEvents = useGameStore((s) => s.rerollNewMoonEvents);
  const setManualNewMoonEvents = useGameStore((s) => s.setManualNewMoonEvents);
  const rerollNewMoonShortSpeakSeats = useGameStore((s) => s.rerollNewMoonShortSpeakSeats);

  const [expandedInCompact, setExpandedInCompact] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerCategory, setPickerCategory] = useState<'all' | NewMoonEventCategory>('all');
  const [pickerQuery, setPickerQuery] = useState('');
  const [draftSelectedIds, setDraftSelectedIds] = useState<string[]>([]);

  const isOnlineJudge = hostMode.judgeMode === 'online_judge';
  const ttsSupported = useMemo(() => ttsEngine.isSupported(), []);
  const supportsNewMoon = isNewMoonBoard(selectedBoardId);
  const configuredCount = ruleOverrides.newMoonEventCount === 2 ? 2 : 1;

  const pool = useMemo(
    () => (supportsNewMoon ? getNewMoonEventPool(selectedBoardId) : []),
    [supportsNewMoon, selectedBoardId],
  );
  const currentRoundEvents = useMemo(
    () => getNewMoonEventsForRound(newMoonState, round),
    [newMoonState, round],
  );
  const allTriggeredEvents = useMemo(
    () => getAllTriggeredNewMoonEvents(newMoonState),
    [newMoonState],
  );
  const previousEvents = useMemo(
    () => allTriggeredEvents.filter((ev) => ev.triggeredRound < round),
    [allTriggeredEvents, round],
  );
  const insights = useMemo(
    () =>
      computeNewMoonDayInsights({
        round,
        seats,
        newMoonState,
        latestNight,
      }),
    [round, seats, newMoonState, latestNight],
  );

  // 線上語音法官自動播報本輪新觸發的新月事件（每輪同一事件組合僅自動播報一次）
  const lastAutoSpokenKeyRef = useRef<string>('');
  const currentSignature = currentRoundEvents.map((e) => e.eventId).join(',');
  useEffect(() => {
    if (!supportsNewMoon || !isOnlineJudge || !onlineJudgeSettings.ttsEnabled) return;
    if (currentRoundEvents.length === 0) return;
    const speakKey = `${round}:${currentSignature}`;
    if (lastAutoSpokenKeyRef.current === speakKey) return;
    lastAutoSpokenKeyRef.current = speakKey;

    const speech = buildNewMoonAnnouncementSpeech(currentRoundEvents);
    if (!speech) return;
    const timerId = setTimeout(() => {
      ttsEngine.speak(speech, {
        enabled: true,
        rate: onlineJudgeSettings.ttsRate,
      });
    }, 250);
    return () => clearTimeout(timerId);
  }, [
    supportsNewMoon,
    isOnlineJudge,
    onlineJudgeSettings.ttsEnabled,
    onlineJudgeSettings.ttsRate,
    round,
    currentSignature,
    currentRoundEvents,
  ]);

  const otherRoundUsedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const ev of allTriggeredEvents) {
      if (ev.triggeredRound !== round) ids.add(ev.eventId);
    }
    return ids;
  }, [allTriggeredEvents, round]);

  const availableCategories = useMemo(() => {
    const present = new Set(pool.map((ev) => ev.category));
    return NEW_MOON_CATEGORY_ORDER.filter((cat) => present.has(cat));
  }, [pool]);

  const filteredPool = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return pool.filter((ev) => {
      if (pickerCategory !== 'all' && ev.category !== pickerCategory) return false;
      if (!q) return true;
      return (
        ev.name.toLowerCase().includes(q) ||
        ev.description.toLowerCase().includes(q) ||
        NEW_MOON_CATEGORY_LABELS[ev.category].includes(q)
      );
    });
  }, [pool, pickerCategory, pickerQuery]);

  if (!supportsNewMoon) return null;
  if (currentRoundEvents.length === 0 && previousEvents.length === 0 && insights.length === 0) {
    return null;
  }

  const speakEventsFromGesture = (events: readonly NewMoonTriggeredEvent[]) => {
    const speech = buildNewMoonAnnouncementSpeech(events);
    if (!speech) return;
    ttsEngine.speakFromGesture(speech, {
      enabled: true,
      rate: onlineJudgeSettings.ttsRate,
    });
  };

  const handleReroll = () => {
    const drawn = rerollNewMoonEvents(round);
    if (isOnlineJudge && onlineJudgeSettings.ttsEnabled && drawn.length > 0) {
      lastAutoSpokenKeyRef.current = `${round}:${drawn.map((e) => e.eventId).join(',')}`;
      speakEventsFromGesture(drawn);
    }
  };

  const openPicker = () => {
    setDraftSelectedIds(currentRoundEvents.map((e) => e.eventId));
    setPickerCategory('all');
    setPickerQuery('');
    setPickerOpen(true);
  };

  const toggleDraftEventId = (eventId: string) => {
    setDraftSelectedIds((prev) => {
      if (prev.includes(eventId)) {
        return prev.filter((id) => id !== eventId);
      }
      // 單輪最多可指定 2 個（若目前只允許 1 個則直接替換，若要手動雙事件可達 2 個）
      if (prev.length >= 2) {
        return [...prev.slice(1), eventId];
      }
      return [...prev, eventId];
    });
  };

  const handleConfirmManualPick = () => {
    const applied = setManualNewMoonEvents(draftSelectedIds, round);
    setPickerOpen(false);
    if (isOnlineJudge && onlineJudgeSettings.ttsEnabled && applied.length > 0) {
      lastAutoSpokenKeyRef.current = `${round}:${applied.map((e) => e.eventId).join(',')}`;
      speakEventsFromGesture(applied);
    }
  };

  const displayEvents = currentRoundEvents.length > 0 ? currentRoundEvents : previousEvents;
  const headerProgressText = `${Math.min(allTriggeredEvents.length, configuredCount)} / ${configuredCount}`;
  const hasShortSpeakEvent = allTriggeredEvents.some((e) => e.eventId === 'nm_sha_three_angers');
  const shortSpeakSeats = newMoonState?.shortSpeakSeatsByRound?.[round] ?? [];

  if (compact && !expandedInCompact) {
    return (
      <button
        type="button"
        onClick={() => setExpandedInCompact(true)}
        className="tap flex min-h-11 w-full items-center justify-between gap-2 rounded-md border border-subtle border-l-2 border-l-third bg-surface px-3 py-2 text-left"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 text-[12px] font-semibold text-third">新月</span>
          <span className="truncate text-[14px] font-semibold text-primary">
            {displayEvents.map((e) => e.name).join(' · ')}
          </span>
        </div>
        <span className="shrink-0 text-[12px] font-medium text-secondary">展開</span>
      </button>
    );
  }

  return (
    <>
      <section className="rounded-lg border border-subtle border-l-2 border-l-third bg-surface">
        {/* 頂部標題與操作列 */}
        <div className="flex items-center justify-between gap-2 px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="text-[12px] font-semibold text-third">
              {currentRoundEvents.length > 0 ? '本輪新月事件' : '本局生效新月事件'}
            </span>
            <span className="rounded-md border border-subtle bg-canvas px-1.5 py-0.5 text-[12px] font-medium tabular-nums text-secondary">
              {headerProgressText}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {ttsSupported && currentRoundEvents.length > 0 && (
              <button
                type="button"
                onClick={() => speakEventsFromGesture(currentRoundEvents)}
                className="tap min-h-11 rounded-md border border-subtle bg-canvas px-2.5 text-[12px] font-medium text-secondary hover:border-strong hover:text-primary"
              >
                播報
              </button>
            )}
            {currentRoundEvents.length > 0 && (
              <button
                type="button"
                onClick={handleReroll}
                className="tap min-h-11 rounded-md border border-subtle bg-canvas px-2.5 text-[12px] font-medium text-secondary hover:border-strong hover:text-primary"
              >
                重抽
              </button>
            )}
            <button
              type="button"
              onClick={openPicker}
              className="tap min-h-11 rounded-md border border-subtle bg-canvas px-2.5 text-[12px] font-medium text-secondary hover:border-strong hover:text-primary"
            >
              指定
            </button>
            {compact && (
              <button
                type="button"
                onClick={() => setExpandedInCompact(false)}
                className="tap min-h-11 rounded-md border border-subtle bg-canvas px-2.5 text-[12px] font-medium text-secondary hover:border-strong hover:text-primary"
              >
                收合
              </button>
            )}
          </div>
        </div>

        {/* 本輪新月事件內容清單（以 1px 細線分隔，無卡片套卡片） */}
        {currentRoundEvents.length > 0 && (
          <div className="divide-y divide-subtle border-t border-subtle">
            {currentRoundEvents.map((ev) => (
              <div key={ev.eventId} className="space-y-1 px-3 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="text-[18px] font-semibold leading-6 text-primary">{ev.name}</div>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-md border border-third-border bg-third-tint px-1.5 py-0.5 text-[12px] font-medium text-third">
                      {NEW_MOON_CATEGORY_LABELS[ev.category]}
                    </span>
                    <span className="rounded-md border border-subtle bg-canvas px-1.5 py-0.5 text-[12px] font-medium text-secondary">
                      {ev.timingTag}
                    </span>
                    {ev.isManual && (
                      <span className="rounded-md border border-sheriff-border bg-sheriff-tint px-1.5 py-0.5 text-[12px] font-medium text-sheriff">
                        手動
                      </span>
                    )}
                  </div>
                </div>
                <p className="text-[14px] leading-5 text-secondary">{ev.description}</p>
              </div>
            ))}
          </div>
        )}

        {/* 前輪已觸發且持續生效的事件摘要 */}
        {previousEvents.length > 0 && (
          <div className="divide-y divide-subtle border-t border-subtle">
            {previousEvents.map((ev) => (
              <div key={`${ev.triggeredRound}-${ev.eventId}`} className="space-y-0.5 px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="shrink-0 text-[12px] font-medium tabular-nums text-muted">
                      第 {ev.triggeredRound} 晚
                    </span>
                    <span className="truncate text-[14px] font-semibold text-primary">
                      {ev.name}
                    </span>
                  </div>
                  <span className="shrink-0 text-[12px] font-medium text-secondary">
                    {ev.timingTag}
                  </span>
                </div>
                <p className="text-[12px] leading-4 text-secondary">{ev.description}</p>
              </div>
            ))}
          </div>
        )}

        {/* 系統自動計算之當日公開情報 */}
        {insights.length > 0 && (
          <div className="divide-y divide-subtle border-t border-subtle">
            {insights.map((item) => {
              const toneBorder =
                item.tone === 'wolf'
                  ? 'border-l-wolf text-wolf'
                  : item.tone === 'good'
                    ? 'border-l-good text-good'
                    : item.tone === 'warning'
                      ? 'border-l-sheriff text-sheriff'
                      : 'border-l-third text-third';
              return (
                <div
                  key={`${item.eventId}-${item.text}`}
                  className={`flex items-center justify-between gap-2 border-l-2 px-3 py-2 ${toneBorder}`}
                >
                  <div className="min-w-0 text-[14px] font-semibold text-primary tabular-nums">
                    <span className="mr-1.5 text-[12px] font-semibold opacity-90">
                      [{item.eventName}]
                    </span>
                    {item.text}
                  </div>
                  {item.eventId === 'nm_sha_three_angers' && hasShortSpeakEvent && (
                    <button
                      type="button"
                      onClick={() => rerollNewMoonShortSpeakSeats(round)}
                      className="tap min-h-10 shrink-0 rounded-md border border-subtle bg-canvas px-2.5 text-[12px] font-medium text-secondary hover:border-strong hover:text-primary"
                    >
                      重抽座號
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* 若三氣周瑜已生效但該輪尚未抽座號，提供快速抽取鈕 */}
        {hasShortSpeakEvent && shortSpeakSeats.length === 0 && (
          <div className="flex items-center justify-between gap-2 border-t border-subtle px-3 py-2">
            <span className="text-[12px] text-secondary">三氣周瑜：尚未抽出今日 21 秒發言玩家</span>
            <button
              type="button"
              onClick={() => rerollNewMoonShortSpeakSeats(round)}
              className="tap min-h-10 rounded-md border border-subtle bg-canvas px-2.5 text-[12px] font-semibold text-sheriff"
            >
              隨機抽 3 人
            </button>
          </div>
        )}

        {/* 隱藏僅供無障礙或除錯確認的座號格式工具 */}
        {shortSpeakSeats.length > 0 && !insights.some((i) => i.eventId === 'nm_sha_three_angers') && (
          <div className="border-t border-subtle px-3 py-2 text-[12px] tabular-nums text-secondary">
            限時 21 秒：{shortSpeakSeats.map((n) => `${formatSeatNum(n)} 號`).join('、')}
          </div>
        )}
      </section>

      {/* 手動指定新月事件抽屜（同步線下實體抽卡） */}
      <SlideDrawer
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title={`指定第 ${round} 晚新月事件`}
        placement="bottom"
      >
        <div className="space-y-3">
          {/* 搜尋輸入框（嚴守 iOS 16px text-base 防縮放） */}
          <input
            type="text"
            value={pickerQuery}
            onChange={(e) => setPickerQuery(e.target.value)}
            placeholder="搜尋事件名稱或效果關鍵字"
            aria-label="搜尋新月事件"
            className="min-h-12 w-full rounded-md border border-subtle bg-elevated px-3 text-base text-primary placeholder:text-muted focus:border-sheriff focus:outline-none"
          />

          {/* 分類快速切換 */}
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setPickerCategory('all')}
              className={`tap min-h-10 shrink-0 rounded-md px-3 text-[12px] font-semibold ${
                pickerCategory === 'all'
                  ? 'border-selected-sheriff bg-sheriff-tint text-primary'
                  : 'border border-subtle bg-canvas text-secondary'
              }`}
            >
              全部（{pool.length}）
            </button>
            {availableCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setPickerCategory(cat)}
                className={`tap min-h-10 shrink-0 rounded-md px-3 text-[12px] font-semibold ${
                  pickerCategory === cat
                    ? 'border-selected-sheriff bg-sheriff-tint text-primary'
                    : 'border border-subtle bg-canvas text-secondary'
                }`}
              >
                {NEW_MOON_CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          {/* 事件清單 */}
          <div className="max-h-[46dvh] divide-y divide-subtle overflow-y-auto border-y border-subtle">
            {filteredPool.length === 0 ? (
              <div className="py-6 text-center text-[14px] text-muted">找不到符合的新月事件</div>
            ) : (
              filteredPool.map((ev) => {
                const selected = draftSelectedIds.includes(ev.id);
                const usedInOtherRound = otherRoundUsedIds.has(ev.id);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => toggleDraftEventId(ev.id)}
                    className={`tap flex min-h-12 w-full flex-col gap-1 px-2.5 py-2.5 text-left transition-colors ${
                      selected ? 'bg-third-tint' : 'hover:bg-elevated'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border text-[12px] font-semibold ${
                            selected
                              ? 'border-third bg-third text-inverse'
                              : 'border-strong bg-canvas text-transparent'
                          }`}
                        >
                          ✓
                        </span>
                        <span className="truncate text-[14px] font-semibold text-primary">
                          {ev.name}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {usedInOtherRound && (
                          <span className="rounded-md border border-sheriff-border bg-sheriff-tint px-1.5 py-0.5 text-[12px] text-sheriff">
                            他晚已抽
                          </span>
                        )}
                        <span className="rounded-md border border-subtle bg-canvas px-1.5 py-0.5 text-[12px] text-secondary">
                          {NEW_MOON_CATEGORY_LABELS[ev.category]}
                        </span>
                      </div>
                    </div>
                    <p className="pl-6 text-[12px] leading-4 text-secondary">{ev.description}</p>
                  </button>
                );
              })
            )}
          </div>

          {/* 底部確認單一主按鈕 */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[12px] tabular-nums text-secondary">
              已選 {draftSelectedIds.length} 個（最多 2 個）
            </span>
            <button
              type="button"
              disabled={draftSelectedIds.length === 0}
              onClick={handleConfirmManualPick}
              className="tap min-h-12 rounded-md bg-sheriff px-5 text-[14px] font-semibold text-inverse disabled:bg-elevated disabled:text-muted"
            >
              套用新月事件
            </button>
          </div>
        </div>
      </SlideDrawer>
    </>
  );
}
