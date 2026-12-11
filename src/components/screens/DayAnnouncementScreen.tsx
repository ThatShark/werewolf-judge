import { useMemo, useState } from 'react';
import { getBoardById } from '../../data/boards';
import { getRoleById } from '../../data/roles';
import {
  checkCanShoot,
  formatChineseNight,
  getExitResolutionStage,
  getSirenWindLabel,
  isSheriffElectionActive,
  shouldNightDeathHaveLastWords,
} from '../../logic';
import { useGameStore } from '../../store/gameStore';
import { InlineCountdownTimer } from '../common/InlineCountdownTimer';
import { PendingShooterCard } from '../common/PendingShooterCard';
import { SeatStatusDrawer } from '../common/SeatStatusDrawer';
import { SheriffBadgeTransferCard } from '../common/SheriffBadgeTransferCard';
import { SlideDrawer } from '../common/SlideDrawer';
import {
  formatDeathReason,
  formatSeatNum,
  getRoleBadgeClasses,
} from '../common/displayHelpers';
import { DayBurstSkillsPanel } from '../day/DayBurstSkillsPanel';
import { DayStageStepper } from '../day/DayStageStepper';
import { NewMoonEventCard } from '../day/NewMoonEventCard';
import { NightStatusBanners } from '../day/NightStatusBanners';
import { SheriffElectionPanel } from '../day/SheriffElectionPanel';
import { SpeakingTimerPanel } from '../day/SpeakingTimerPanel';

/**
 * 白天前三階段（嚴格依序推進）：
 * 階段一：警長競選（僅首日且有警長，或雙爆首爆隔日續選；在報死訊之前）
 * 階段二：公布昨晚死訊 ＋ 首夜遺言 ＋ 警徽交接 ＋ 死亡技能（開槍）
 * 階段三：白天發言階段（警左／警右、單死死左／死右、無警長自動生成）
 */
export function DayAnnouncementScreen() {
  const selectedBoardId = useGameStore((s) => s.selectedBoardId);
  const round = useGameStore((s) => s.round);
  const dayStage = useGameStore((s) => s.dayStage);
  const seats = useGameStore((s) => s.seats);
  const hostMode = useGameStore((s) => s.hostMode);
  const ruleOverrides = useGameStore((s) => s.ruleOverrides);
  const nightHistory = useGameStore((s) => s.nightHistory);
  const lastBearRoar = useGameStore((s) => s.lastBearRoar);
  const lastMoonSpiritHowl = useGameStore((s) => s.lastMoonSpiritHowl ?? null);
  const lastSeniorVillagerReveal = useGameStore((s) => s.lastSeniorVillagerReveal ?? null);
  const interferenceState = useGameStore((s) => s.interferenceState);
  const thirdPartySpecialState = useGameStore((s) => s.thirdPartySpecialState);
  const finalBatchState = useGameStore((s) => s.finalBatchState);
  const expansionBatchState = useGameStore((s) => s.expansionBatchState);
  const combatState = useGameStore((s) => s.combatState);
  const sheriffState = useGameStore((s) => s.sheriffState);
  const pendingShooters = useGameStore((s) => s.pendingShooters);
  const forceContinueAfterVictory = useGameStore((s) => s.forceContinueAfterVictory);

  const reviveWithAlchemySnake = useGameStore((s) => s.reviveWithAlchemySnake);
  const triggerWhiteCatDelayedDeath = useGameStore((s) => s.triggerWhiteCatDelayedDeath);
  const triggerOldRascalDelayedDeath = useGameStore((s) => s.triggerOldRascalDelayedDeath);
  const triggerBaiZeDelayedDeath = useGameStore((s) => s.triggerBaiZeDelayedDeath);
  const triggerShoot = useGameStore((s) => s.triggerShoot);
  const awakenedHunterShoot = useGameStore((s) => s.awakenedHunterShoot);
  const skipShoot = useGameStore((s) => s.skipShoot);
  const transferSheriffBadge = useGameStore((s) => s.transferSheriffBadge);
  const destroySheriffBadge = useGameStore((s) => s.destroySheriffBadge);
  const proceedToDeathAnnouncement = useGameStore((s) => s.proceedToDeathAnnouncement);
  const proceedToDaySpeaking = useGameStore((s) => s.proceedToDaySpeaking);
  const proceedToDayVote = useGameStore((s) => s.proceedToDayVote);

  const [seatDrawerOpen, setSeatDrawerOpen] = useState(false);
  const [burstDrawerOpen, setBurstDrawerOpen] = useState(false);
  const [delayedSkillsDrawerOpen, setDelayedSkillsDrawerOpen] = useState(false);
  const [lastWordsIdx, setLastWordsIdx] = useState(0);
  // 防法官唸錯鐵律：預設隱藏真實死因，點擊該列或圖示才顯示
  const [revealedDeathKeys, setRevealedDeathKeys] = useState<Record<string, boolean>>({});

  const board = getBoardById(selectedBoardId);
  const isOnlineJudge = hostMode.judgeMode === 'online_judge';

  const latestNight = useMemo(
    () => nightHistory.find((entry) => entry.round === round) ?? nightHistory[nightHistory.length - 1],
    [nightHistory, round],
  );

  const deaths = useMemo(
    () => [...(latestNight?.deaths ?? [])].sort((a, b) => a.seat - b.seat),
    [latestNight],
  );
  const bearRoar = latestNight?.bearRoar ?? lastBearRoar;

  const showSheriffStage =
    (round === 1 && ruleOverrides.enableSheriff) ||
    dayStage === 'sheriff_election' ||
    (sheriffState.status === 'voting' && sheriffState.explodeCountDuringElection === 1);

  const disabledShootInfos = useMemo(() => {
    if (isOnlineJudge) return [];
    return deaths
      .map((death) => {
        const eligibility = checkCanShoot(seats, death.seat, death.reason);
        if (!eligibility || eligibility.canShoot) return null;
        return { ...eligibility, deathReason: death.reason };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
  }, [deaths, seats, isOnlineJudge]);

  const snakeVictimSeats = useMemo(() => {
    const raw = [
      ...(interferenceState?.alchemySnakePendingVictimSeats ?? []),
      ...(interferenceState?.alchemySnakePendingVictimSeat != null
        ? [interferenceState.alchemySnakePendingVictimSeat]
        : []),
    ];
    return Array.from(new Set(raw)).filter((num) =>
      seats.some((s) => s.seatNumber === num && !s.isAlive),
    );
  }, [interferenceState, seats]);

  const canAlchemySnakeRevive =
    !isOnlineJudge &&
    Boolean(interferenceState) &&
    !interferenceState?.alchemySnakeUsed &&
    snakeVictimSeats.length > 0;
  const hasWhiteCatPending = seats.some(
    (s) => s.isAlive && s.roleId === 'white_cat' && s.statuses.whiteCatRevealed,
  );
  const hasOldRascalPending = seats.some((s) => s.isAlive && s.statuses.oldRascalDelayedDeath);
  const hasBaiZePending = seats.some((s) => s.isAlive && s.statuses.baiZeDelayedDeath);
  const delayedSkillCount =
    (canAlchemySnakeRevive ? 1 : 0) +
    (hasWhiteCatPending ? 1 : 0) +
    (hasOldRascalPending ? 1 : 0) +
    (hasBaiZePending ? 1 : 0);

  const hasPendingShooters = pendingShooters.length > 0;
  const hasPendingBadgeTransfer = sheriffState.pendingBadgeTransferFrom !== null;
  const isSheriffStageStillPending =
    dayStage === 'sheriff_election' &&
    (sheriffState.status === 'not_started' || isSheriffElectionActive(sheriffState));

  const toggleRevealDeath = (key: string) => {
    if (isOnlineJudge) return;
    setRevealedDeathKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // 底部單一主按鈕配置（嚴格依序推進）
  const primaryAction = (() => {
    if (dayStage === 'sheriff_election') {
      return {
        label: isSheriffStageStillPending ? '請先完成警長競選' : '進入死訊公告 →',
        disabled: isSheriffStageStillPending,
        onClick: proceedToDeathAnnouncement,
      };
    }
    if (dayStage === 'death_announcement') {
      return {
        label: hasPendingShooters
          ? '請先結算開槍'
          : hasPendingBadgeTransfer
            ? '請先交接警徽'
            : '進入白天發言 →',
        disabled: hasPendingShooters || hasPendingBadgeTransfer,
        onClick: proceedToDaySpeaking,
      };
    }
    return {
      label: hasPendingShooters
        ? '請先結算開槍'
        : hasPendingBadgeTransfer
          ? '請先交接警徽'
          : '進入放逐投票 →',
      disabled: hasPendingShooters || hasPendingBadgeTransfer,
      onClick: proceedToDayVote,
    };
  })();

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
      {/* 2. 白天四階段嚴格進度條 */}
      <DayStageStepper currentStage={dayStage} showSheriffStage={showSheriffStage} round={round} />

      {/* 2b. 船長存活風向播報（依規則於上警／宣布死訊前公開宣布昨夜風向） */}
      {expansionBatchState?.lastAnnouncedWind && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-good/40 bg-good-tint px-3 py-2 text-xs font-bold text-good">
          <span>⚓ 船長播報昨夜風向</span>
          <span className="rounded bg-canvas px-2 py-0.5 text-sm text-primary">
            {getSirenWindLabel(expansionBatchState.lastAnnouncedWind)}
          </span>
        </div>
      )}

      {/* 3. 單行狀態膠囊列（報死訊後顯示） */}
      {dayStage !== 'sheriff_election' && (
        <NightStatusBanners
          isOnlineJudge={isOnlineJudge}
          interferenceState={interferenceState}
          thirdPartySpecialState={thirdPartySpecialState}
          finalBatchState={finalBatchState}
          expansionBatchState={expansionBatchState}
        />
      )}

      {/* 4. 中央單階段主工作區 */}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-0.5">
        {forceContinueAfterVictory && (
          <div className="border-l-2 border-sheriff bg-sheriff-tint px-3 py-1.5 text-[12px] font-semibold text-sheriff">
            已解除自動勝負鎖定（法官強制繼續中）
          </div>
        )}

        {/* 新月事件公布與操作卡片（警上與死訊階段展開，發言階段收斂為單行可展開） */}
        <NewMoonEventCard compact={dayStage === 'speaking'} latestNight={latestNight} />

        {/* 階段一：警長競選（在報死訊之前；若房規設為警前公布熊咆哮則優先顯示） */}
        {dayStage === 'sheriff_election' && (
          <>
            {bearRoar &&
              (ruleOverrides.bearRoarTiming ?? 'with_death_announcement') ===
                'before_sheriff_election' && (
                <div
                  className={`border-l-2 bg-surface px-3 py-2.5 text-[14px] font-semibold ${
                    bearRoar.roared ? 'border-sheriff text-sheriff' : 'border-good text-good'
                  }`}
                >
                  <span className="mr-2 rounded-md border border-subtle bg-canvas px-1.5 py-0.5 text-[12px] font-medium text-secondary">
                    警前公布
                  </span>
                  {bearRoar.roared ? '昨晚熊咆哮了' : '昨晚熊沒有咆哮'}
                </div>
              )}
            <SheriffElectionPanel disabled={hasPendingShooters || hasPendingBadgeTransfer} />
          </>
        )}

        {/* 階段二：公布昨晚死訊 ＋ 出局技能／警徽移交 ＋ 首夜遺言 */}
        {dayStage === 'death_announcement' && (() => {
          const exitStage = getExitResolutionStage({
            pendingShootersCount: pendingShooters.length,
            hasPendingBadgeTransfer,
            hasLastWords: deaths.length > 0 && shouldNightDeathHaveLastWords(round),
          });
          return (
            <>
              {/* 防法官唸錯鐵律：主公告大字只顯示「昨晚死亡：X 號、Y 號」或「昨晚平安夜」，預設隱藏死因 */}
              <section className="rounded-lg border border-subtle bg-surface p-4">
                {deaths.length === 0 ? (
                  <div className="border-l-2 border-good pl-3">
                    <div className="text-[12px] font-semibold text-good">昨晚死訊</div>
                    <h1 className="mt-0.5 text-[18px] font-semibold leading-6 text-primary">
                      昨晚平安夜
                    </h1>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="border-l-2 border-wolf pl-3">
                      <div className="flex items-center gap-2 text-[12px] font-semibold text-wolf">
                        <span>昨晚死訊</span>
                        <span
                          className={`rounded-md border px-1.5 py-0.5 text-[12px] font-semibold ${
                            shouldNightDeathHaveLastWords(round)
                              ? 'border-sheriff-border bg-sheriff-tint text-sheriff'
                              : 'border-subtle bg-elevated text-secondary'
                          }`}
                        >
                          {shouldNightDeathHaveLastWords(round) ? '有遺言' : '無遺言'}
                        </span>
                      </div>
                      <h1 className="mt-0.5 text-[18px] font-semibold leading-6 tabular-nums text-primary">
                        昨晚死亡：
                        <span className="text-wolf">
                          {deaths.map((d) => `${formatSeatNum(d.seat)} 號`).join('、')}
                        </span>
                      </h1>
                    </div>

                    {!isOnlineJudge && (
                      <div className="divide-y divide-subtle border-t border-subtle pt-1">
                        {deaths.map((death) => {
                          const key = `${death.seat}-${death.reason}`;
                          const seat = seats.find((s) => s.seatNumber === death.seat);
                          const role = getRoleById(seat?.roleId ?? null);
                          const isRevealed = Boolean(revealedDeathKeys[key]);
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => toggleRevealDeath(key)}
                              className={`tap flex min-h-11 w-full items-center justify-between gap-2 py-2 text-left transition-colors ${
                                isRevealed
                                  ? 'rounded-md bg-elevated px-2'
                                  : 'active:bg-elevated'
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="w-6 shrink-0 text-[14px] font-semibold tabular-nums text-wolf">
                                  {formatSeatNum(death.seat)}
                                </span>
                                <span className="truncate text-[14px] text-primary">
                                  {seat?.nickname.trim() || `${death.seat}號`}
                                </span>
                                {isRevealed && role && (
                                  <span
                                    className={`anim-fade shrink-0 rounded-md border px-1.5 py-0.5 text-[12px] font-medium ${getRoleBadgeClasses(role.id)}`}
                                  >
                                    {role.name}
                                  </span>
                                )}
                              </div>
                              <div className="shrink-0 text-[12px] text-muted">
                                {isRevealed ? (
                                  <span className="anim-fade font-medium text-wolf">
                                    {formatDeathReason(death.reason)}
                                  </span>
                                ) : (
                                  <span
                                    title="點擊檢視法官視角死因"
                                    className="inline-flex min-h-8 items-center rounded-md border border-subtle px-2 text-[12px] text-secondary"
                                  >
                                    ⓘ 死因
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* 公共宣告資訊（熊咆哮／月靈狼／高級平民／猩紅／河豚） */}
              {bearRoar && (
                <div
                  className={`border-l-2 bg-surface px-3 py-2.5 text-[14px] font-semibold ${
                    bearRoar.roared ? 'border-sheriff text-sheriff' : 'border-good text-good'
                  }`}
                >
                  {bearRoar.roared ? '昨晚熊咆哮了' : '昨晚熊沒有咆哮'}
                  {showSheriffStage &&
                    (ruleOverrides.bearRoarTiming ?? 'with_death_announcement') ===
                      'before_sheriff_election' && (
                      <span className="ml-2 text-[12px] font-medium text-secondary">
                        （已於警前公布）
                      </span>
                    )}
                </div>
              )}

              {lastMoonSpiritHowl && lastMoonSpiritHowl.moonSpiritSeat !== null && (
                <div className="border-l-2 border-third bg-surface px-3 py-2.5 text-[14px] font-semibold text-third">
                  {lastMoonSpiritHowl.howled ? '昨夜月靈狼嗥叫了' : '昨夜月靈狼沒有嗥叫'}
                </div>
              )}

              {lastSeniorVillagerReveal && lastSeniorVillagerReveal.seatNumber !== null && round === 1 && (
                <div className="border-l-2 border-good bg-surface px-3 py-2.5 text-[14px] font-semibold text-primary tabular-nums">
                  {lastSeniorVillagerReveal.revealed
                    ? `公開宣布：${formatSeatNum(lastSeniorVillagerReveal.seatNumber)} 號為高級平民`
                    : '本日不公布高級平民'}
                </div>
              )}

              {combatState &&
                combatState.scarletAttachedSeats.length > 0 &&
                (() => {
                  const rawNewTarget = latestNight?.draft.scarletAttachTarget ?? null;
                  const newlyAttachedSeat =
                    rawNewTarget !== null &&
                    combatState.scarletAttachedSeats.includes(rawNewTarget)
                      ? rawNewTarget
                      : null;
                  const previouslyAttachedAliveSeats = combatState.scarletAttachedSeats.filter(
                    (seatNum) =>
                      seatNum !== newlyAttachedSeat &&
                      seats.some((s) => s.seatNumber === seatNum && s.isAlive),
                  );
                  if (newlyAttachedSeat === null && previouslyAttachedAliveSeats.length === 0) {
                    return null;
                  }
                  return (
                    <div className="space-y-1.5">
                      {newlyAttachedSeat !== null && (
                        <div className="border-l-2 border-wolf bg-wolf-tint px-3 py-2.5 tabular-nums">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md border border-wolf-border bg-canvas px-1.5 py-0.5 text-[12px] font-semibold text-wolf">
                              本晚新附著
                            </span>
                            <span className="text-[12px] font-medium text-secondary">
                              請向全場公布此目標
                            </span>
                          </div>
                          <div className="mt-1 text-[14px] font-semibold text-primary">
                            猩紅之子附著：
                            <span className="text-wolf">{formatSeatNum(newlyAttachedSeat)} 號</span>
                          </div>
                        </div>
                      )}
                      {previouslyAttachedAliveSeats.length > 0 && (
                        <div className="border-l-2 border-subtle bg-surface px-3 py-2 text-[12px] text-secondary tabular-nums">
                          <span className="font-semibold text-muted">
                            過往已附著（無須重複公布）
                          </span>
                          ：{previouslyAttachedAliveSeats.map((n) => `${formatSeatNum(n)} 號`).join('、')}
                        </div>
                      )}
                    </div>
                  );
                })()}

              {combatState?.pufferfishWolfKilledToday && (
                <div className="border-l-2 border-sheriff bg-surface px-3 py-2 text-[12px] text-secondary">
                  <span className="font-semibold text-sheriff">河豚翻牌</span>：今日狼美人魅惑失效
                </div>
              )}

              {/* 延遲技能整合入口 */}
              {delayedSkillCount > 0 && (
                <button
                  type="button"
                  onClick={() => setDelayedSkillsDrawerOpen(true)}
                  className="tap flex min-h-12 w-full items-center justify-between rounded-md border border-sheriff-border bg-sheriff-tint px-3.5 text-[14px] font-semibold text-sheriff"
                >
                  <span>⚡ 延遲死亡技能（{delayedSkillCount} 項可用）</span>
                  <span className="text-[12px]">展開 →</span>
                </button>
              )}

              {/* 結算順序 1：先處理警徽交接／撕毀與出局技能（開槍／連鎖開槍） */}
              {sheriffState.pendingBadgeTransferFrom !== null && (
                <SheriffBadgeTransferCard
                  fromSeat={sheriffState.pendingBadgeTransferFrom}
                  seats={seats}
                  onTransfer={transferSheriffBadge}
                  onDestroy={destroySheriffBadge}
                />
              )}

              {/* 禁開槍提示（法官視角） */}
              {disabledShootInfos.length > 0 && (
                <div className="space-y-1.5">
                  {disabledShootInfos.map((info) => {
                    const roleLabel =
                      info.roleId === 'wolf_king'
                        ? '狼王'
                        : info.roleId === 'awakened_hunter'
                          ? '覺醒獵人'
                          : info.roleId === 'lucky_gun'
                            ? '幸運兒（槍）'
                            : '獵人';
                    return (
                      <div
                        key={info.seatNumber}
                        className="border-l-2 border-wolf bg-surface px-3 py-2 text-[12px] text-secondary tabular-nums"
                      >
                        <span className="font-semibold text-wolf">
                          {formatSeatNum(info.seatNumber)} 號（{roleLabel}）不可開槍
                        </span>
                        <span> · {info.reason}</span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* 可開槍結算（支援連鎖開槍） */}
              {pendingShooters.map((shooter) => (
                <PendingShooterCard
                  key={shooter.seatNumber}
                  shooter={shooter}
                  seats={seats}
                  onShoot={triggerShoot}
                  onAwakenedHunterShoot={awakenedHunterShoot}
                  onSkip={skipShoot}
                />
              ))}

              {/* 結算順序 2：技能與警徽全數結算完畢後，才進入發表遺言（首夜死者有遺言；第二晚起無遺言） */}
              {deaths.length > 0 && (
                exitStage === 'skills_and_badge' ? (
                  <div className="anim-fade border-l-2 border-sheriff bg-sheriff-tint px-3 py-2 text-[12px] font-semibold text-sheriff">
                    請先完成上方出局技能與警徽移交／撕毀，結算完畢後再進入發表遺言。
                  </div>
                ) : exitStage === 'last_words' ? (() => {
                  const clampedLastWordsIdx = Math.min(lastWordsIdx, Math.max(0, deaths.length - 1));
                  const activeLastWordsSeat = deaths[clampedLastWordsIdx]?.seat ?? null;
                  return (
                    <div className="space-y-2">
                      <div className="border-l-2 border-sheriff bg-sheriff-tint px-3 py-1.5 text-[12px] font-semibold text-sheriff tabular-nums">
                        首夜遺言：請 {deaths.map((d) => `${formatSeatNum(d.seat)} 號`).join('、')} 發表遺言
                      </div>
                      <InlineCountdownTimer
                        title="首夜死者遺言倒數"
                        initialSeconds={90}
                        presets={[60, 90, 120, 150]}
                        currentSpeakerLabel={
                          activeLastWordsSeat !== null
                            ? `${formatSeatNum(activeLastWordsSeat)} 號（第 ${clampedLastWordsIdx + 1} / ${deaths.length} 位）`
                            : undefined
                        }
                        canPrev={clampedLastWordsIdx > 0}
                        canNext={clampedLastWordsIdx < deaths.length - 1}
                        onPrev={() => setLastWordsIdx((prev) => Math.max(0, prev - 1))}
                        onNext={() =>
                          setLastWordsIdx((prev) => Math.min(deaths.length - 1, prev + 1))
                        }
                      />
                    </div>
                  );
                })() : (
                  <div className="border-l-2 border-subtle bg-canvas px-3 py-1.5 text-[12px] font-medium text-secondary">
                    {formatChineseNight(round)}夜死無遺言（可直接進入白天發言）
                  </div>
                )
              )}
            </>
          );
        })()}

        {/* 階段三：白天發言階段 */}
        {dayStage === 'speaking' && <SpeakingTimerPanel />}
      </div>

      {/* 5. 底部操作列：手動線框 ＋ 自爆/技能線框（投票前開放） ＋ 單一實心主按鈕 */}
      <footer className="flex shrink-0 items-center gap-2 border-t border-subtle pt-2">
        <button
          type="button"
          onClick={() => setSeatDrawerOpen(true)}
          className="tap min-h-12 shrink-0 rounded-md border border-subtle bg-surface px-3 text-[12px] font-medium text-secondary hover:border-strong hover:text-primary"
        >
          手動
        </button>
        <button
          type="button"
          onClick={() => setBurstDrawerOpen(true)}
          className="tap min-h-12 shrink-0 rounded-md border border-wolf-border bg-wolf-tint px-3 text-[12px] font-semibold text-wolf hover:opacity-90"
        >
          自爆/技能
        </button>
        <button
          type="button"
          disabled={primaryAction.disabled}
          onClick={primaryAction.onClick}
          className={`tap min-h-12 flex-1 rounded-md px-4 text-[14px] font-semibold ${
            primaryAction.disabled
              ? 'cursor-not-allowed bg-elevated text-muted'
              : 'bg-sheriff text-inverse hover:opacity-90'
          }`}
        >
          {primaryAction.label}
        </button>
      </footer>

      {/* 高優先級阻塞彈窗：於警長競選或白天發言階段發生警長自爆／連鎖開槍時，立即浮現交接警徽與開槍結算 */}
      {dayStage !== 'death_announcement' && (hasPendingBadgeTransfer || hasPendingShooters) && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/78 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[86dvh] w-full max-w-lg space-y-3 overflow-y-auto">
            {sheriffState.pendingBadgeTransferFrom !== null && (
              <SheriffBadgeTransferCard
                fromSeat={sheriffState.pendingBadgeTransferFrom}
                seats={seats}
                onTransfer={transferSheriffBadge}
                onDestroy={destroySheriffBadge}
              />
            )}
            {pendingShooters.map((shooter) => (
              <PendingShooterCard
                key={shooter.seatNumber}
                shooter={shooter}
                seats={seats}
                onShoot={triggerShoot}
                onAwakenedHunterShoot={awakenedHunterShoot}
                onSkip={skipShoot}
              />
            ))}
          </div>
        </div>
      )}

      {/* 階段一～三通用：狼人自爆與日間突發技能抽屜 */}
      <SlideDrawer
        open={burstDrawerOpen && !hasPendingBadgeTransfer && !hasPendingShooters}
        onClose={() => setBurstDrawerOpen(false)}
        title="自爆與日間技能"
        placement="bottom"
      >
        <DayBurstSkillsPanel
          disabled={hasPendingShooters || hasPendingBadgeTransfer}
          inExileVoteStage={false}
        />
      </SlideDrawer>

      {/* 延遲技能整合抽屜 */}
      <SlideDrawer
        open={delayedSkillsDrawerOpen}
        onClose={() => setDelayedSkillsDrawerOpen(false)}
        title="觸發延遲技能"
        placement="bottom"
      >
        <div className="divide-y divide-subtle">
          {canAlchemySnakeRevive &&
            snakeVictimSeats.map((victimSeat) => (
              <div key={victimSeat} className="flex items-center justify-between gap-3 py-3">
                <div className="text-[14px] font-medium text-primary tabular-nums">
                  法老之蛇救活 {formatSeatNum(victimSeat)} 號
                </div>
                <button
                  type="button"
                  onClick={() => {
                    reviveWithAlchemySnake(victimSeat);
                    setDelayedSkillsDrawerOpen(false);
                  }}
                  className="tap min-h-11 shrink-0 rounded-md bg-good px-3.5 text-[12px] font-semibold text-inverse"
                >
                  發動救活
                </button>
              </div>
            ))}

          {hasWhiteCatPending && (
            <div className="flex items-center justify-between gap-3 py-3">
              <div className="text-[14px] font-medium text-primary">白貓翻牌延遲出局</div>
              <button
                type="button"
                onClick={() => {
                  triggerWhiteCatDelayedDeath();
                  setDelayedSkillsDrawerOpen(false);
                }}
                className="tap min-h-11 shrink-0 rounded-md bg-wolf px-3.5 text-[12px] font-semibold text-primary"
              >
                結算出局
              </button>
            </div>
          )}

          {hasOldRascalPending && (
            <div className="flex items-center justify-between gap-3 py-3">
              <div className="text-[14px] font-medium text-primary">老流氓負傷延遲出局</div>
              <button
                type="button"
                onClick={() => {
                  triggerOldRascalDelayedDeath();
                  setDelayedSkillsDrawerOpen(false);
                }}
                className="tap min-h-11 shrink-0 rounded-md bg-wolf px-3.5 text-[12px] font-semibold text-primary"
              >
                結算出局
              </button>
            </div>
          )}

          {hasBaiZePending && (
            <div className="flex items-center justify-between gap-3 py-3">
              <div className="text-[14px] font-medium text-primary">白澤神職繼承人延遲出局</div>
              <button
                type="button"
                onClick={() => {
                  triggerBaiZeDelayedDeath();
                  setDelayedSkillsDrawerOpen(false);
                }}
                className="tap min-h-11 shrink-0 rounded-md bg-wolf px-3.5 text-[12px] font-semibold text-primary"
              >
                結算出局
              </button>
            </div>
          )}
        </div>
      </SlideDrawer>

      <SeatStatusDrawer
        open={seatDrawerOpen}
        board={board}
        onClose={() => setSeatDrawerOpen(false)}
      />
    </div>
  );
}
