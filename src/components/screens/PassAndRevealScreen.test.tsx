// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PassAndRevealScreen } from './PassAndRevealScreen';
import { useGameStore } from '../../store/gameStore';

function setupPassAndRevealGame() {
  const store = useGameStore.getState();
  store.selectBoard('6p-classic');
  useGameStore.getState().updateHostMode({
    dealMode: 'online_deal',
    judgeMode: 'online_judge',
  });
  // 指定固定底牌，方便精準驗證 DOM 不會外洩任何角色牌名
  // 1=小狼, 2=預言家, 3=獵人, 4=小狼, 5=平民, 6=平民
  const roles = ['wolf', 'seer', 'hunter', 'wolf', 'villager', 'villager'];
  roles.forEach((roleId, idx) => {
    useGameStore.getState().assignRole(idx + 1, roleId);
  });
  useGameStore.setState({
    phase: 'pass_and_reveal',
    passRevealConfirmedSeats: [],
  });
}

describe('PassAndRevealScreen 傳閱防窺與返回防護驗證', () => {
  beforeEach(() => {
    localStorage.clear();
    useGameStore.getState().dissolveRoom();
  });

  afterEach(() => {
    cleanup();
  });

  it('傳閱看牌切換時底牌絕不外洩：翻牌前與確認切換下一位時 DOM 皆不含任何角色名稱', () => {
    setupPassAndRevealGame();

    const { container } = render(<PassAndRevealScreen />);

    // 1. 剛進入 1 號防窺頁：提示交給 01 號，DOM 不得出現任何底牌名稱或技能簡述
    expect(screen.getByText('請將手機交給')).toBeTruthy();
    expect(container.textContent).not.toContain('小狼');
    expect(container.textContent).not.toContain('預言家');
    expect(container.textContent).not.toContain('獵人');
    expect(container.textContent).not.toContain('平民');
    expect(container.textContent).not.toContain('每晚與狼隊一同睜眼');

    // 2. 1 號按下「查看底牌」：只顯示 1 號座號、角色「小狼」與技能簡述，不得外洩其他座位底牌
    fireEvent.click(screen.getByRole('button', { name: '查看底牌' }));
    expect(screen.getByText('01 號')).toBeTruthy();
    expect(screen.getByText('小狼')).toBeTruthy();
    expect(screen.getByText(/每晚與狼隊一同睜眼討論戰術/)).toBeTruthy();
    expect(container.textContent).not.toContain('預言家');
    expect(container.textContent).not.toContain('獵人');

    // 3. 1 號按下「我已記住底牌 · 確認並隱藏」：自動切到 2 號防窺畫面，1 號與 2 號底牌皆不可外洩
    fireEvent.click(screen.getByRole('button', { name: '我已記住底牌 · 確認並隱藏' }));
    expect(useGameStore.getState().passRevealConfirmedSeats).toEqual([1]);
    expect(screen.getByText('請將手機交給')).toBeTruthy();
    expect(container.textContent).not.toContain('小狼');
    expect(container.textContent).not.toContain('預言家');
    expect(container.textContent).not.toContain('獵人');

    // 4. 2 號按下「查看底牌」：僅顯示 2 號座號、「預言家」與預言家技能簡述，絕不含 1 號「小狼」
    fireEvent.click(screen.getByRole('button', { name: '查看底牌' }));
    expect(screen.getByText('02 號')).toBeTruthy();
    expect(screen.getByText('預言家')).toBeTruthy();
    expect(screen.getByText(/每晚可以查驗一位存活玩家的所屬陣營/)).toBeTruthy();
    expect(container.textContent).not.toContain('小狼');
  });

  it('點擊「返回大廳」必須先彈出二次確認彈窗，點取消留在原畫面、點確認返回才回到開局設定', () => {
    setupPassAndRevealGame();
    // 模擬 1 號已確認完畢
    useGameStore.getState().confirmPassRevealSeat(1);

    render(<PassAndRevealScreen />);

    // 點擊「返回大廳」：尚未離開 pass_and_reveal，而是跳出確認彈窗
    fireEvent.click(screen.getByRole('button', { name: '返回大廳' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('返回開局大廳')).toBeTruthy();
    expect(useGameStore.getState().phase).toBe('pass_and_reveal');
    expect(useGameStore.getState().passRevealConfirmedSeats).toEqual([1]);

    // 點擊「取消」：關閉彈窗並維持原狀態與進度
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(screen.queryByText('返回開局大廳')).toBeNull();
    expect(useGameStore.getState().phase).toBe('pass_and_reveal');
    expect(useGameStore.getState().passRevealConfirmedSeats).toEqual([1]);

    // 再次點「返回大廳」並按下「確認返回」：正確回到 seat_setup 並清空已傳閱進度
    fireEvent.click(screen.getByRole('button', { name: '返回大廳' }));
    fireEvent.click(screen.getByRole('button', { name: '確認返回' }));
    expect(useGameStore.getState().phase).toBe('seat_setup');
    expect(useGameStore.getState().passRevealConfirmedSeats).toEqual([]);
  });
});
