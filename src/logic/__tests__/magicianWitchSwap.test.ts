import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RULE_OVERRIDES,
  createEmptyNightDraft,
  createInitialInterferenceState,
  createInitialMechWolfState,
  getWitchVisibleWolfTarget,
  resolveNight,
} from '../index';
import type { PlayerSeat } from '../types';

function makeSeats(roles: string[]): PlayerSeat[] {
  return roles.map((roleId, idx) => ({
    seatNumber: idx + 1,
    nickname: `${idx + 1}號`,
    roleId,
    isAlive: true,
    statuses: {},
  }));
}

describe('魔術師換位 × 女巫／覺醒女巫 刀口顯示與救人結算回歸測試', () => {
  it('魔術師交換 A(2) 與 B(3)、狼刀 A(2) → 女巫看到原始刀口為 A(2)；女巫救 A 後 A 與 B 皆存活', () => {
    const seats = makeSeats(['magician', 'villager', 'seer', 'wolf', 'witch', 'guard']);
    const draft = {
      ...createEmptyNightDraft(1),
      magicianSwapPair: [2, 3] as [number, number],
      wolfTarget: 2,
      witchUseAntidote: true,
    };

    // 女巫睜眼與防窺閃卡顯示的今晚刀口必須嚴格為原始刀口 2 號，絕非換位後的 3 號
    expect(
      getWitchVisibleWolfTarget({
        seats,
        draft,
        round: 1,
      }),
    ).toBe(2);

    const result = resolveNight({
      seats,
      round: 1,
      draft,
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
    });

    // 解藥已救下原始刀口，A(2) 與換位對象 B(3) 皆存活
    expect(result.seats[1].isAlive).toBe(true);
    expect(result.seats[2].isAlive).toBe(true);
    expect(result.deaths).toHaveLength(0);
    expect(result.witchAntidoteUsed).toBe(true);
  });

  it('魔術師交換 A(2) 與 B(3)、狼刀 A(2) → 女巫不救 A 時，換位對象 B(3) 死亡、A(2) 存活', () => {
    const seats = makeSeats(['magician', 'villager', 'seer', 'wolf', 'witch', 'guard']);
    const draft = {
      ...createEmptyNightDraft(1),
      magicianSwapPair: [2, 3] as [number, number],
      wolfTarget: 2,
      witchUseAntidote: false,
    };

    expect(
      getWitchVisibleWolfTarget({
        seats,
        draft,
        round: 1,
      }),
    ).toBe(2);

    const result = resolveNight({
      seats,
      round: 1,
      draft,
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
    });

    expect(result.seats[1].isAlive).toBe(true);
    expect(result.seats[2].isAlive).toBe(false);
    expect(result.deaths).toEqual([{ seat: 3, reason: 'wolf_kill' }]);
    expect(result.witchAntidoteUsed).toBe(false);
  });

  it('覺醒女巫：魔術師交換 A(2) 與 B(3)、狼刀 A(2) → 看到原始刀口 A(2)；救 A 雙活、不救則 B(3) 死', () => {
    const seats = makeSeats(['magician', 'villager', 'seer', 'wolf', 'awakened_witch', 'guard']);

    const saveDraft = {
      ...createEmptyNightDraft(1),
      magicianSwapPair: [2, 3] as [number, number],
      wolfTarget: 2,
      awakenedWitchUseAntidote: true,
    };
    expect(
      getWitchVisibleWolfTarget({
        seats,
        draft: saveDraft,
        round: 1,
      }),
    ).toBe(2);

    const saveRes = resolveNight({
      seats,
      round: 1,
      draft: saveDraft,
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
      interferenceState: createInitialInterferenceState(),
    });
    expect(saveRes.seats[1].isAlive).toBe(true);
    expect(saveRes.seats[2].isAlive).toBe(true);
    expect(saveRes.deaths).toHaveLength(0);
    expect(saveRes.interferenceState.awakenedWitchAntidoteUsed).toBe(true);

    const noSaveDraft = {
      ...createEmptyNightDraft(1),
      magicianSwapPair: [2, 3] as [number, number],
      wolfTarget: 2,
      awakenedWitchUseAntidote: false,
    };
    const noSaveRes = resolveNight({
      seats,
      round: 1,
      draft: noSaveDraft,
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
      interferenceState: createInitialInterferenceState(),
    });
    expect(noSaveRes.seats[1].isAlive).toBe(true);
    expect(noSaveRes.seats[2].isAlive).toBe(false);
    expect(noSaveRes.deaths).toEqual([{ seat: 3, reason: 'wolf_kill' }]);
    expect(noSaveRes.interferenceState.awakenedWitchAntidoteUsed).toBe(false);
  });

  it('同守同救奶穿規則：以原始刀口與守衛目標比對（守 A 觸發奶穿死 B；守 B 不奶穿雙活）', () => {
    const seats = makeSeats(['magician', 'villager', 'seer', 'wolf', 'witch', 'guard']);

    // 守衛守 A(2)（與原始刀口相同）+ 女巫救 A(2) → 同守同救奶穿，換位後的 B(3) 死亡
    const pierceRes = resolveNight({
      seats,
      round: 1,
      draft: {
        ...createEmptyNightDraft(1),
        magicianSwapPair: [2, 3],
        wolfTarget: 2,
        guardTarget: 2,
        witchUseAntidote: true,
      },
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
    });
    expect(pierceRes.seats[1].isAlive).toBe(true);
    expect(pierceRes.seats[2].isAlive).toBe(false);
    expect(pierceRes.deaths).toEqual([{ seat: 3, reason: 'milk_pierce' }]);

    // 守衛守 B(3)（與原始刀口不同）+ 女巫救 A(2) → 不觸發奶穿，A(2) 與 B(3) 皆存活
    const safeRes = resolveNight({
      seats,
      round: 1,
      draft: {
        ...createEmptyNightDraft(1),
        magicianSwapPair: [2, 3],
        wolfTarget: 2,
        guardTarget: 3,
        witchUseAntidote: true,
      },
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
    });
    expect(safeRes.seats[1].isAlive).toBe(true);
    expect(safeRes.seats[2].isAlive).toBe(true);
    expect(safeRes.deaths).toHaveLength(0);
  });

  it('第二晚不可自救判定以原始刀口為準：換位到女巫仍可救原始刀口，反之不可自救', () => {
    // 情境 1：女巫為 3 號，魔術師換 2 與 3，狼刀 2 → 女巫看到原始刀口為 2（非自己），第二晚可用解藥
    const seatsWitchIsB = makeSeats(['magician', 'villager', 'witch', 'wolf', 'seer', 'guard']);
    const resAllow = resolveNight({
      seats: seatsWitchIsB,
      round: 2,
      draft: {
        ...createEmptyNightDraft(2),
        magicianSwapPair: [2, 3],
        wolfTarget: 2,
        witchUseAntidote: true,
      },
      ruleOverrides: DEFAULT_RULE_OVERRIDES,
      witchAntidoteUsed: false,
      witchPoisonUsed: false,
      lastGuardedSeat: null,
      mechWolfState: createInitialMechWolfState(),
      pendingSelfExplodeSeat: null,
    });
    expect(resAllow.seats[1].isAlive).toBe(true);
    expect(resAllow.seats[2].isAlive).toBe(true);
    expect(resAllow.deaths).toHaveLength(0);

    // 情境 2：女巫為 2 號，魔術師換 2 與 3，狼刀 2 → 女巫看到原始刀口為 2（自己），第二晚不可自救
    const seatsWitchIsA = makeSeats(['magician', 'witch', 'villager', 'wolf', 'seer', 'guard']);
    expect(() =>
      resolveNight({
        seats: seatsWitchIsA,
        round: 2,
        draft: {
          ...createEmptyNightDraft(2),
          magicianSwapPair: [2, 3],
          wolfTarget: 2,
          witchUseAntidote: true,
        },
        ruleOverrides: DEFAULT_RULE_OVERRIDES,
        witchAntidoteUsed: false,
        witchPoisonUsed: false,
        lastGuardedSeat: null,
        mechWolfState: createInitialMechWolfState(),
        pendingSelfExplodeSeat: null,
      }),
    ).toThrow();
  });
});
