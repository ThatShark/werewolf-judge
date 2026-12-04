import { useMemo, useState } from 'react';
import { resumeSharedAudioContext } from '../../audio/sharedAudioContext';
import { ttsEngine } from '../../audio/ttsEngine';
import { getBoardById } from '../../data/boards';
import {
  formatChineseDay,
  formatChineseNight,
  getExitResolutionStage,
  hasPandoraDayGun,
  isJackSecondIdentityBoard,
} from '../../logic';
import { useGameStore } from '../../store/gameStore';
import { ConfirmModal } from '../common/ConfirmModal';
import { InlineCountdownTimer } from '../common/InlineCountdownTimer';
import { PendingShooterCard } from '../common/PendingShooterCard';
import { SeatStatusDrawer } from '../common/SeatStatusDrawer';
import { SheriffBadgeTransferCard } from '../common/SheriffBadgeTransferCard';
import { SlideDrawer } from '../common/SlideDrawer';
import { formatSeatNum } from '../common/displayHelpers';
import { DayBurstSkillsPanel } from '../day/DayBurstSkillsPanel';
import { DayStageStepper } from '../day/DayStageStepper';
import { ExileVotePanel } from '../day/ExileVotePanel';

/**
 * 白天階段四：放逐投票階段（嚴格獨立畫面）
 * - 徹底禁用一般狼人與白狼王自爆（僅狼女孩 wolf_girl 除外）。
 * - 放逐結果結算（放逐或平安日）後，鎖定不再進入二輪放逐，發表遺言與處理技能後直接進入黑夜
 *   （僅觸發定序王子等放逐後重投技能除外）。
 */
export function DayVoteScreen() {
  const selectedBoardId = useGameStore((s) => s.selectedBoardId);
  const round = useGameStore((s) => s.round);
  const seats = useGameStore((s) => s.seats);
  const hostMode = useGameStore((s) => s.hostMode);
  const onlineJudgeSettings = useGameStore((s) => s.onlineJudgeSettings);
  const ruleOverrides = useGameStore((s) => s.ruleOverrides);
  const sheriffState = useGameStore((s) => s.sheriffState);
  const pendingShooters = useGameStore((s) => s.pendingShooters);
  const exileResolvedToday = useGameStore((s) => s.exileResolvedToday ?? null);
  const finalBatchState = useGameStore((s) => s.finalBatchState);
  const combatState = useGameStore((s) => s.combatState);
  const conversionState = useGameStore((s) => s.conversionState);
  const interferenceState = useGameStore((s) => s.interferenceState);
  const thirdPartySpecialState = useGameStore((s) => s.thirdPartySpecialState);
  const knightDuelUsed = useGameStore((s) => s.knightDuelUsed);
  const forceContinueAfterVictory = useGameStore((s) => s.forceContinueAfterVictory);

  const triggerShoot = useGameStore((s) => s.triggerShoot);
  const awakenedHunterShoot = useGameStore((s) => s.awakenedHunterShoot);
  const skipShoot = useGameStore((s) => s.skipShoot);
  const transferSheriffBadge = useGameStore((s) => s.transferSheriffBadge);
  const destroySheriffBadge = useGameStore((s) => s.destroySheriffBadge);
  const triggerSequencePrinceRevote = useGameStore((s) => s.triggerSequencePrinceRevote);
  const advanceToNextNight = useGameStore((s) => s.advanceToNextNight);

  const board = getBoardById(selectedBoardId);

  const [seatDrawerOpen, setSeatDrawerOpen] = useState(false);
  const [confirmNextNightOpen, setConfirmNextNightOpen] = useState(false);
  const [skillsDrawerOpen, setSkillsDrawerOpen] = useState(false);

  const hasPendingShooters = pendingShooters.length > 0;
  const hasPendingBadgeTransfer = sheriffState.pendingBadgeTransferFrom !== null;
  const hasBlockingPendingAction = hasPendingShooters || hasPendingBadgeTransfer;

  const hasAliveWolfGirl = useMemo(
    () => seats.some((s) => s.isAlive && s.roleId === 'wolf_girl'),
    [seats],
  );

  const hasVoteStageSkills = useMemo(() => {
    if (hasAliveWolfGirl) return true;
    if (seats.some((s) => s.isAlive && s.roleId === 'knight') && !knightDuelUsed) return true;
    if (
      seats.some(
        (s) =>
          s.isAlive &&
          !s.statuses.infectedBySeedWolf &&
          (s.roleId === 'fool_seer' || s.roleId === 'iron_good'),
      )
    ) {
      return true;
    }
    if (seats.some((s) => s.isAlive && s.roleId === 'pufferfish') && !combatState?.pufferfishBombUsed) {
      return true;
    }
    if (seats.some((s) => s.isAlive && s.roleId === 'detective') && !finalBatchState?.detectiveUsed) {
      return true;
    }
    if (seats.some((s) => s.isAlive && s.roleId === 'contrarian') && !finalBatchState?.contrarianUsed) {
      return true;
    }
    if (
      seats.some((s) => s.isAlive && s.roleId === 'sequence_prince') &&
      !finalBatchState?.sequencePrinceUsed
    ) {
      return true;
    }
    if (
      round >= 2 &&
      seats.some((s) => s.isAlive && s.roleId === 'white_night_envoy') &&
      !finalBatchState?.whiteNightEnvoyUsed
    ) {
      return true;
    }
    if (seats.some((s) => s.isAlive && s.roleId === 'pandora')) return true;
    if (
      thirdPartySpecialState &&
      seats.some((s) => s.isAlive && hasPandoraDayGun(thirdPartySpecialState, s.seatNumber))
    ) {
      return true;
    }
    if (
      thirdPartySpecialState?.pandoraGiftHistory.some(
        (g) => g.item === 'hope_light' && !g.used && seats.some((s) => s.seatNumber === g.seat && s.isAlive),
      )
    ) {
      return true;
    }
    if (seats.some((s) => s.isAlive && s.roleId === 'nine_tails_wolf')) return true;
    if (seats.some((s) => s.isAlive && s.roleId === 'bai_ze')) return true;
    if (
      seats.some((s) => s.roleId === 'avenger' && !s.isAlive) &&
      !conversionState?.avengerInstantWin &&
      !conversionState?.avengerAssassinateUsed &&
      !conversionState?.shadowAvengerThirdParty
    ) {
      return true;
    }
    if (
      seats.some((s) => s.isAlive && s.roleId === 'alchemy_witch') &&
      !interferenceState?.alchemySnakeUsed &&
      ((interferenceState?.alchemySnakePendingVictimSeats?.length ?? 0) > 0 ||
        interferenceState?.alchemySnakePendingVictimSeat != null)
    ) {
      return true;
    }
    if (
      seats.some(
        (s) =>
          s.isAlive &&
          (s.statuses.maskedDelayedDeath ||
            s.statuses.whiteCatRevealed ||
            s.statuses.oldRascalDelayedDeath ||
            s.statuses.baiZeDelayedDeath),
      )
    ) {
      return true;
    }
    if (isJackSecondIdentityBoard(seats, selectedBoardId ?? undefined)) return true;
    return false;
  }, [
    hasAliveWolfGirl,
    seats,
    knightDuelUsed,
    combatState?.pufferfishBombUsed,
    finalBatchState?.detectiveUsed,
    finalBatchState?.contrarianUsed,
    finalBatchState?.sequencePrinceUsed,
    finalBatchState?.whiteNightEnvoyUsed,
    round,
    thirdPartySpecialState,
    conversionState?.avengerInstantWin,
    conversionState?.avengerAssassinateUsed,
    conversionState?.shadowAvengerThirdParty,
    interferenceState?.alchemySnakeUsed,
    interferenceState?.alchemySnakePendingVictimSeats,
    interferenceState?.alchemySnakePendingVictimSeat,
    selectedBoardId,
  ]);

  const canSequencePrinceRevote = useMemo(
    () =>
      seats.some((s) => s.isAlive && s.roleId === 'sequence_prince') &&
      !finalBatchState?.sequencePrinceUsed,
    [seats, finalBatchState?.sequencePrinceUsed],
  );

  const showSheriffStage = round === 1 && ruleOverrides.enableSheriff;

  const unlockNightAudioFromGesture = () => {
    resumeSharedAudioContext();
    if (hostMode.judgeMode === 'online_judge') {
      ttsEngine.unlockAudio();
      if (onlineJudgeSettings.ttsEnabled) {
        ttsEngine.startKeepAlive();
      }
    }
  };

  const handlePrimaryNextNight = () => {
    if (hasBlockingPendingAction) return;
    if (exileResolvedToday) {
      unlockNightAudioFromGesture();
      advanceToNextNight();
    } else {
      setConfirmNextNightOpen(true);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
      {/* 2. 白天四階段嚴格進度條（鎖定在階段四：放逐投票） */}
      <DayStageStepper currentStage="exile_vote" showSheriffStage={showSheriffStage} round={round} />

      {forceContinueAfterVictory && (
        <div className="shrink-0 border-l-2 border-sheriff bg-sheriff-tint px-3 py-1 text-[12px] font-semibold text-sheriff">
          法官強制繼續中
        </div>
      )}

      {/* 3. 中央單一任務工作區：放逐計票 OR 放逐後先結算技能／移交警徽，再發表遺言 */}
      <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
        {exileResolvedToday ? (() => {
          const exitStage = getExitResolutionStage({
            pendingShootersCount: pendingShooters.length,
            hasPendingBadgeTransfer,
            hasLastWords: exileResolvedToday.outcome === 'exile' && exileResolvedToday.seat !== null,
          });
          return (
            <section className="space-y-3">
              <div className="anim-fade rounded-lg border border-subtle bg-surface p-4 space-y-2">
                <div
                  className={`border-l-2 pl-3 ${
                    exileResolvedToday.outcome === 'exile'
                      ? 'border-wolf'
                      : exileResolvedToday.outcome === 'no_exile'
                        ? 'border-good'
                        : 'border-sheriff'
                  }`}
                >
                  <div className="flex items-center gap-2 text-[12px] font-semibold text-secondary">
                    <span>{formatChineseDay(round)} 放逐結果已結算</span>
                    {exileResolvedToday.outcome === 'exile' && (
                      <span className="rounded-md border border-sheriff-border bg-sheriff-tint px-1.5 py-0.5 text-[12px] font-semibold text-sheriff">
                        有遺言（含連帶出局）
                      </span>
                    )}
                  </div>
                  <h2 className="mt-0.5 text-[18px] font-semibold leading-6 text-primary tabular-nums">
                    {exileResolvedToday.summary}
                  </h2>
                </div>
                <p className="text-[12px] text-secondary">
                  {exitStage === 'skills_and_badge'
                    ? '請先完成出局技能與警徽移交／撕毀，結算完畢後再由被放逐者發表遺言。'
                    : exitStage === 'last_words'
                      ? '出局技能與警徽已結算完畢，請被放逐者發表遺言，完畢後直接進入黑夜。'
                      : '本日放逐階段已結束，可直接進入下一個夜晚。'}
                </p>
              </div>

              {exitStage === 'last_words' && exileResolvedToday.seat !== null && (
                <InlineCountdownTimer
                  title={`${formatSeatNum(exileResolvedToday.seat)} 號放逐遺言倒數`}
                  initialSeconds={90}
                  presets={[60, 90, 120, 150]}
                  currentSpeakerLabel={`${formatSeatNum(exileResolvedToday.seat)} 號（放逐遺言）`}
                />
              )}

              {canSequencePrinceRevote && (
                <button
                  type="button"
                  disabled={hasBlockingPendingAction}
                  onClick={() => triggerSequencePrinceRevote()}
                  className="tap min-h-12 w-full rounded-md border border-third-border bg-third-tint px-4 text-[14px] font-semibold text-third hover:opacity-90 disabled:opacity-40"
                >
                  定序王子翻牌：重新進行放逐投票
                </button>
              )}
            </section>
          );
        })() : (
          <ExileVotePanel disabled={hasBlockingPendingAction} />
        )}
      </div>

      {/* 4. 底部固定操作列 */}
      <footer className="flex shrink-0 items-center gap-2 border-t border-subtle pt-2">
        <button
          type="button"
          onClick={() => setSeatDrawerOpen(true)}
          className="tap min-h-12 shrink-0 rounded-md border border-subtle bg-surface px-3 text-[12px] font-medium text-secondary hover:border-strong hover:text-primary"
        >
          手動
        </button>
        {hasVoteStageSkills && (
          <button
            type="button"
            disabled={hasBlockingPendingAction}
            onClick={() => setSkillsDrawerOpen(true)}
            className="tap min-h-12 shrink-0 rounded-md border border-sheriff-border bg-sheriff-tint px-3 text-[12px] font-semibold text-sheriff hover:opacity-90 disabled:opacity-40"
          >
            ⚡ 技能
          </button>
        )}
        <button
          type="button"
          disabled={hasBlockingPendingAction}
          onClick={handlePrimaryNextNight}
          className={`tap min-h-12 flex-1 rounded-md px-4 text-[14px] font-semibold ${
            hasBlockingPendingAction
              ? 'cursor-not-allowed bg-elevated text-muted'
              : exileResolvedToday
                ? 'bg-good text-inverse hover:opacity-90'
                : 'border border-subtle bg-surface text-primary hover:border-strong'
          }`}
        >
          {hasPendingShooters
            ? '請先結算開槍'
            : hasPendingBadgeTransfer
              ? '請先交接警徽'
              : exileResolvedToday?.outcome === 'exile'
                ? `遺言完畢 → 進入${formatChineseNight(round + 1)}`
                : `進入${formatChineseNight(round + 1)}`}
        </button>
      </footer>

      {/* 投票階段特殊技能抽屜（一般狼人與白狼王自爆已禁用，僅保留狼女孩例外與合法日間技） */}
      <SlideDrawer
        open={skillsDrawerOpen && !hasBlockingPendingAction}
        onClose={() => setSkillsDrawerOpen(false)}
        title="投票階段特殊技能"
        placement="bottom"
      >
        <DayBurstSkillsPanel disabled={hasBlockingPendingAction} inExileVoteStage={true} />
      </SlideDrawer>

      {/* 高優先級阻塞彈窗：開槍與警徽交接 */}
      {hasBlockingPendingAction && (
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

      <ConfirmModal
        open={confirmNextNightOpen}
        title={`進入${formatChineseNight(round + 1)}`}
        description="確定跳過投票結束白天並進入下一個夜晚？"
        confirmLabel={`進入${formatChineseNight(round + 1)}`}
        tone="primary"
        onConfirm={() => {
          unlockNightAudioFromGesture();
          setConfirmNextNightOpen(false);
          advanceToNextNight();
        }}
        onCancel={() => setConfirmNextNightOpen(false)}
      />

      <SeatStatusDrawer
        open={seatDrawerOpen}
        board={board}
        onClose={() => setSeatDrawerOpen(false)}
      />
    </div>
  );
}
