import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  if (typeof globalThis.localStorage === 'undefined') {
    const store = new Map<string, string>();
    const memoryStorage: Storage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (key: string) => store.get(key) ?? null,
      key: (index: number) => Array.from(store.keys())[index] ?? null,
      removeItem: (key: string) => {
        store.delete(key);
      },
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };
    Object.defineProperty(globalThis, 'localStorage', {
      value: memoryStorage,
      configurable: true,
      writable: true,
    });
  }
});

import { useGameStore } from './gameStore';

describe('4 項實戰修復回歸測試（Store 整合層）', () => {
  beforeEach(() => {
    localStorage.clear();
    useGameStore.getState().restartGame({ keepNicknames: false });
  });

  it('實體發牌《動物夢境》首夜結算時，未認領座位自動補齊為羊駝（alpaca）而非 villager', () => {
    const store = useGameStore.getState();
    store.updateHostMode({
      judgeMode: 'physical_judge',
      dealMode: 'physical_deal',
      controlMode: 'central_control',
    });
    store.selectBoard('10p-animal-dream');
    expect(useGameStore.getState().startGame().ok).toBe(true);

    // 認領 1~3 號為狼隊、4 號為熊、5 號為子狐、6 號為河豚，其餘 7~10 號留空未認領
    useGameStore.getState().claimSeatRole(1, 'wolf');
    useGameStore.getState().claimSeatRole(2, 'wolf');
    useGameStore.getState().claimSeatRole(3, 'wolf_beauty');
    useGameStore.getState().claimSeatRole(4, 'bear');
    useGameStore.getState().claimSeatRole(5, 'fox_cub');
    useGameStore.getState().claimSeatRole(6, 'pufferfish');

    useGameStore.getState().finishNight();

    const afterSeats = useGameStore.getState().seats;
    for (const seatNum of [7, 8, 9, 10]) {
      expect(afterSeats.find((s) => s.seatNumber === seatNum)?.roleId).toBe('alpaca');
    }
  });

  it('警長選舉 0 人上警與有人上警全員 0 票於 dayHistory 明確區分原因文案', () => {
    const store = useGameStore.getState();
    store.updateHostMode({
      judgeMode: 'physical_judge',
      dealMode: 'physical_deal',
      controlMode: 'central_control',
    });
    store.selectBoard('12p-classic');
    expect(useGameStore.getState().startGame().ok).toBe(true);
    useGameStore.getState().finishNight();

    // 情境 A：有人上警但全員 0 票
    useGameStore.getState().startSheriffElection([1, 2]);
    useGameStore.getState().advanceSheriffToVoting();
    useGameStore.getState().submitSheriffVotes({
      3: null,
      4: null,
      5: null,
    });

    const dayEventsA = useGameStore.getState().dayHistory[0]?.events ?? [];
    expect(dayEventsA.some((e) => e.includes('全員零票，警徽流失'))).toBe(true);
    expect(dayEventsA.some((e) => e.includes('無人上警'))).toBe(false);

    // 情境 B：重新開局，真正 0 人上警
    useGameStore.getState().restartGame({ keepNicknames: false });
    useGameStore.getState().updateHostMode({
      judgeMode: 'physical_judge',
      dealMode: 'physical_deal',
      controlMode: 'central_control',
    });
    useGameStore.getState().selectBoard('12p-classic');
    expect(useGameStore.getState().startGame().ok).toBe(true);
    useGameStore.getState().finishNight();

    useGameStore.getState().startSheriffElection([]);
    const dayEventsB = useGameStore.getState().dayHistory[0]?.events ?? [];
    expect(dayEventsB.some((e) => e.includes('無人上警，警徽流失'))).toBe(true);
  });
});
