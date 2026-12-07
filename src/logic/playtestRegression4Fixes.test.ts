import { describe, expect, it } from 'vitest';
import { ALL_BOARDS, getBoardById } from '../data/boards';
import {
  advanceSheriffToVoting,
  createInitialSeats,
  finalizePhysicalDealVillagers,
  getBoardBaseVillagerRoleId,
  getNightSteps,
  getSheriffLossReason,
  getSheriffLossReasonLabel,
  isSoloIdentityConfirmStep,
  resolveSheriffVoteRound,
  resolveUnclaimedRoleFallback,
  startSheriffElection,
} from './index';
import type { PlayerSeat } from './types';

function makeSeat(seatNumber: number, roleId: string | null): PlayerSeat {
  return {
    seatNumber,
    nickname: '',
    roleId,
    isAlive: true,
    statuses: {},
  };
}

describe('4 項實戰修復回歸測試（純邏輯層）', () => {
  describe('1. 《動物夢境》與全 143 板冗餘「確認...是誰」步驟清理', () => {
    it('《動物夢境》（10人／12人）在線上發牌第一夜無任何「(確認...是誰)」步驟，僅留明確狼隊相認', () => {
      for (const boardId of ['10p-animal-dream', '12p-animal-dream']) {
        const board = getBoardById(boardId)!;
        const onlineN1 = getNightSteps(board, 1, 'online_deal');
        expect(onlineN1).toHaveLength(1);
        expect(onlineN1[0].actorLabel).toBe('狼人');
        expect(onlineN1[0].actionPrompt).toBe('請確認狼隊友（本夜不刀人）');
        expect(onlineN1.some((s) => /\(確認.+是誰\)/.test(s.actionPrompt))).toBe(false);

        const n2Steps = getNightSteps(board, 2, 'online_deal');
        expect(n2Steps.some((s) => /\(確認.+是誰\)/.test(s.actionPrompt))).toBe(false);
      }
    });

    it('全 143 板第二夜起（無論實體或線上發牌）皆不得出現單人「(確認...是誰)」步驟', () => {
      for (const board of ALL_BOARDS) {
        for (const dealMode of ['physical_deal', 'online_deal'] as const) {
          const n2Steps = getNightSteps(board, 2, dealMode);
          const redundant = n2Steps.filter((s) => isSoloIdentityConfirmStep(s));
          expect(
            redundant,
            `[${board.id}] (${dealMode}) N2+ 不應出現冗餘確認步驟`,
          ).toEqual([]);
        }
      }
    });

    it('全 143 板線上發牌第一夜皆無單人「(確認...是誰)」且無狼隊「(確認狼人...是誰)」', () => {
      for (const board of ALL_BOARDS) {
        const onlineN1 = getNightSteps(board, 1, 'online_deal');
        expect(
          onlineN1.filter((s) => isSoloIdentityConfirmStep(s)),
          `[${board.id}] online_deal N1 不應出現單人確認步驟`,
        ).toEqual([]);
        expect(
          onlineN1.filter((s) => /^\(確認狼人.+是誰\)$/.test(s.actionPrompt.trim())),
          `[${board.id}] online_deal N1 不應出現「(確認狼人...是誰)」`,
        ).toEqual([]);
      }
    });

    it('實體發牌第一夜自動濾除同夜已有正常行動步驟之非孤狼冗餘確認（如寂夜導師、預言家、搗蛋鬼、阿努比斯）', () => {
      const timeWave10 = getBoardById('10p-board-znal43')!;
      const timeWaveSteps = getNightSteps(timeWave10, 1, 'physical_deal');
      expect(
        timeWaveSteps.some(
          (s) => s.actionType === 'confirm_only' && s.actorRoleIds.includes('silent_night_mentor'),
        ),
      ).toBe(false);

      const sightlessNight = getBoardById('12p-board-1cnivrg')!;
      const sightlessSteps = getNightSteps(sightlessNight, 1, 'physical_deal');
      expect(
        sightlessSteps.some(
          (s) => s.actionType === 'confirm_only' && s.actorRoleIds.includes('seer'),
        ),
      ).toBe(false);

      const troublemaker = getBoardById('12p-troublemaker-wolf')!;
      const troubleSteps = getNightSteps(troublemaker, 1, 'physical_deal');
      expect(
        troubleSteps.some(
          (s) => s.actionType === 'confirm_only' && s.actorRoleIds.includes('troublemaker_wolf'),
        ),
      ).toBe(false);
    });
  });

  describe('2. 實體發牌首夜結束動態補齊板子專屬平民（羊駝／兔兔／平民）', () => {
    it('《動物夢境》（10人／12人）與《青青草原》自動補齊為羊駝（alpaca）', () => {
      for (const boardId of ['10p-animal-dream', '12p-animal-dream', '12p-board-1hlxijo']) {
        const board = getBoardById(boardId)!;
        expect(getBoardBaseVillagerRoleId(board)).toBe('alpaca');

        const seats: PlayerSeat[] = [
          makeSeat(1, 'wolf'),
          makeSeat(2, 'bear'),
          makeSeat(3, null),
          makeSeat(4, null),
        ];
        expect(resolveUnclaimedRoleFallback(board, seats)).toBe('alpaca');
        const finalized = finalizePhysicalDealVillagers(seats, board);
        expect(finalized.find((s) => s.seatNumber === 3)?.roleId).toBe('alpaca');
        expect(finalized.find((s) => s.seatNumber === 4)?.roleId).toBe('alpaca');
      }
    });

    it('《動物園》（9人／12人）自動補齊為兔兔（bunny）', () => {
      for (const boardId of ['9p-board-e9uyvs', '12p-board-1g1jcg']) {
        const board = getBoardById(boardId)!;
        expect(getBoardBaseVillagerRoleId(board)).toBe('bunny');

        const seats: PlayerSeat[] = [
          makeSeat(1, 'wolf'),
          makeSeat(2, 'bear'),
          makeSeat(3, null),
        ];
        expect(resolveUnclaimedRoleFallback(board, seats)).toBe('bunny');
        const finalized = finalizePhysicalDealVillagers(seats, board);
        expect(finalized.find((s) => s.seatNumber === 3)?.roleId).toBe('bunny');
      }
    });

    it('一般板子（經典 12 人局）自動補齊為標準平民（villager）', () => {
      const classic = getBoardById('12p-classic')!;
      expect(getBoardBaseVillagerRoleId(classic)).toBe('villager');
      const seats: PlayerSeat[] = [makeSeat(1, 'seer'), makeSeat(2, null)];
      const finalized = finalizePhysicalDealVillagers(seats, classic);
      expect(finalized.find((s) => s.seatNumber === 2)?.roleId).toBe('villager');
    });
  });

  describe('3. 警長選舉「無人上警」與「全員零票」警徽流失原因區分', () => {
    it('真正無人競選（0 人上警）顯示「無人上警，警徽流失」', () => {
      const seats = createInitialSeats(9);
      const state = startSheriffElection(seats, []);
      expect(state.status).toBe('no_sheriff');
      expect(state.lossReason).toBe('no_candidates');
      expect(getSheriffLossReason(state)).toBe('no_candidates');
      expect(getSheriffLossReasonLabel(state)).toBe('無人上警，警徽流失');
    });

    it('有人上警但全員 0 票（全員棄票）顯示「全員零票，警徽流失」，絕不誤顯示為無人上警', () => {
      const seats = createInitialSeats(9);
      const speaking = startSheriffElection(seats, [1, 2]);
      const voting = advanceSheriffToVoting(speaking);
      const res = resolveSheriffVoteRound(voting, seats, {
        3: null,
        4: null,
        5: null,
        6: null,
        7: null,
        8: null,
        9: null,
      });

      expect(res.outcome).toBe('no_sheriff');
      expect(res.sheriffState.status).toBe('no_sheriff');
      expect(res.sheriffState.lossReason).toBe('all_zero_votes');
      expect(getSheriffLossReasonLabel(res.sheriffState)).toBe('全員零票，警徽流失');
      expect(getSheriffLossReasonLabel(res.sheriffState)).not.toContain('無人上警');

      // 驗證舊版無 lossReason 欄位之持久化資料亦可正確推斷
      const legacyState = { ...res.sheriffState, lossReason: undefined };
      expect(getSheriffLossReason(legacyState)).toBe('all_zero_votes');
      expect(getSheriffLossReasonLabel(legacyState)).toBe('全員零票，警徽流失');
    });
  });
});
