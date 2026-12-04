// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NightConsoleScreen } from './NightConsoleScreen';
import { useGameStore } from '../../store/gameStore';

const CLASSIC_ROLES = [
  'wolf',
  'wolf',
  'wolf',
  'wolf',
  'villager',
  'villager',
  'villager',
  'villager',
  'seer',
  'witch',
  'hunter',
  'idiot',
];

function startClassicNightAtStep(stepIndex: number, wolfTarget: number | null = 5) {
  const store = useGameStore.getState();
  store.selectBoard('12p-classic');
  useGameStore.getState().updateHostMode({
    dealMode: 'physical_deal',
    judgeMode: 'physical_judge',
  });
  CLASSIC_ROLES.forEach((roleId, idx) => {
    useGameStore.getState().assignRole(idx + 1, roleId);
  });
  const res = useGameStore.getState().startGame();
  expect(res.ok).toBe(true);
  if (wolfTarget !== null) {
    useGameStore.getState().updateNightDraft({ wolfTarget });
  }
  while (useGameStore.getState().currentStepIndex < stepIndex) {
    useGameStore.getState().nextNightStep();
  }
}

describe('NightConsoleScreen 互動防呆驗證', () => {
  beforeEach(() => {
    localStorage.clear();
    useGameStore.getState().dissolveRoom();
  });

  afterEach(() => {
    cleanup();
  });

  it('女巫點選使用解藥後按確認，必先跳出「確認使用解藥」二次確認彈窗，點返回不寫入、點確認解藥才推進', () => {
    // 12p-classic N1: 0=wolf_kill, 1=witch_action, 2=seer_check, 3=hunter_gesture, 4=idiot_confirm
    startClassicNightAtStep(1, 5);

    render(<NightConsoleScreen />);

    // 點選女巫解藥按鈕救起 5 號
    const antidoteBtn = screen.getByRole('button', { name: /使用解藥救 5 號/ });
    fireEvent.click(antidoteBtn);

    // 點擊主按鈕送出
    const primaryBtn = screen.getByRole('button', { name: '確認紀錄 ➜ 下一步' });
    fireEvent.click(primaryBtn);

    // 必須跳出二次確認彈窗，且尚未寫入草稿或前進到下一步
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('確認使用解藥')).toBeTruthy();
    expect(useGameStore.getState().currentStepIndex).toBe(1);
    expect(useGameStore.getState().currentNightDraft.witchUseAntidote).toBe(false);

    // 點「返回」取消：彈窗關閉且仍停留在女巫步驟、未寫入解藥
    fireEvent.click(screen.getByRole('button', { name: '返回' }));
    expect(screen.queryByText('確認使用解藥')).toBeNull();
    expect(useGameStore.getState().currentStepIndex).toBe(1);
    expect(useGameStore.getState().currentNightDraft.witchUseAntidote).toBe(false);

    // 再次點主按鈕並按下「確認解藥」：正確寫入並推進至預言家（Step 2）
    fireEvent.click(screen.getByRole('button', { name: '確認紀錄 ➜ 下一步' }));
    fireEvent.click(screen.getByRole('button', { name: '確認解藥' }));

    expect(useGameStore.getState().currentNightDraft.witchUseAntidote).toBe(true);
    expect(useGameStore.getState().currentNightDraft.witchPoisonTarget).toBeNull();
    expect(useGameStore.getState().currentStepIndex).toBe(2);
  });

  it('女巫點選座位下毒後按確認，必先跳出「確認使用毒藥」二次確認彈窗，取消不生效、確認毒藥才推進', () => {
    startClassicNightAtStep(1, 5);

    render(<NightConsoleScreen />);

    // 點選 6 號座位作為毒殺目標
    const seat6Btn = screen.getByRole('button', { name: /06/ });
    fireEvent.click(seat6Btn);

    // 點擊主按鈕送出
    fireEvent.click(screen.getByRole('button', { name: '確認紀錄 ➜ 下一步' }));

    // 必須跳出二次確認彈窗並顯示不可開槍警示
    expect(screen.getByText('確認使用毒藥')).toBeTruthy();
    expect(screen.getByText(/被毒者無法開槍/)).toBeTruthy();
    expect(useGameStore.getState().currentStepIndex).toBe(1);
    expect(useGameStore.getState().currentNightDraft.witchPoisonTarget).toBeNull();

    // 點「返回」取消後仍停留在女巫步驟
    fireEvent.click(screen.getByRole('button', { name: '返回' }));
    expect(screen.queryByText('確認使用毒藥')).toBeNull();
    expect(useGameStore.getState().currentNightDraft.witchPoisonTarget).toBeNull();

    // 重新送出並按「確認毒藥」
    fireEvent.click(screen.getByRole('button', { name: '確認紀錄 ➜ 下一步' }));
    fireEvent.click(screen.getByRole('button', { name: '確認毒藥' }));

    expect(useGameStore.getState().currentNightDraft.witchUseAntidote).toBe(false);
    expect(useGameStore.getState().currentNightDraft.witchPoisonTarget).toBe(6);
    expect(useGameStore.getState().currentStepIndex).toBe(2);
  });

  it('夜間最後一步按鈕文案嚴格為「下一步」，且點擊後跳出結算確認彈窗不直接跳轉天亮', () => {
    // 12p-classic N1 最後一步是 index 4（idiot_confirm）
    startClassicNightAtStep(4, 5);

    render(<NightConsoleScreen />);

    // 驗證最後一步按鈕文案精確為「下一步」
    const lastStepBtn = screen.getByRole('button', { name: '下一步' });
    expect(lastStepBtn.textContent?.trim()).toBe('下一步');

    // 點擊後應先跳出結算確認彈窗，phase 仍停留在 night
    fireEvent.click(lastStepBtn);
    expect(screen.getByText('結束第 1 晚並結算')).toBeTruthy();
    expect(useGameStore.getState().phase).toBe('night');
  });
});
