// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SeatStatusDrawer } from './SeatStatusDrawer';
import { getBoardById } from '../../data/boards';
import { useGameStore } from '../../store/gameStore';

function setupRunningClassicGame(judgeMode: 'physical_judge' | 'online_judge' = 'physical_judge') {
  const store = useGameStore.getState();
  store.selectBoard('6p-classic');
  useGameStore.getState().updateHostMode({
    dealMode: 'physical_deal',
    judgeMode,
  });
  ['wolf', 'wolf', 'villager', 'villager', 'seer', 'hunter'].forEach((roleId, idx) => {
    useGameStore.getState().assignRole(idx + 1, roleId);
  });
  const res = useGameStore.getState().startGame();
  expect(res.ok).toBe(true);
}

describe('SeatStatusDrawer 手動宣判勝負防誤觸與視角隔離驗證', () => {
  beforeEach(() => {
    localStorage.clear();
    useGameStore.getState().dissolveRoom();
  });

  afterEach(() => {
    cleanup();
  });

  it('點「手動宣判勝負」與各陣營勝負按鈕必有二次確認，不會一鍵誤觸終局', () => {
    setupRunningClassicGame('physical_judge');
    const onClose = vi.fn();
    const board = getBoardById('6p-classic');

    render(<SeatStatusDrawer open={true} board={board} onClose={onClose} />);

    // 0. 預設狀態：「手動宣判勝負」區塊必須維持收合，避免誤觸勝負按鈕
    expect(screen.getByRole('button', { name: '手動宣判勝負' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '好人交牌（狼人勝）' })).toBeNull();
    expect(screen.queryByRole('button', { name: '狼人交牌（好人勝）' })).toBeNull();
    expect(screen.queryByRole('button', { name: '強制結束（平局）' })).toBeNull();

    // 1. 展開手動宣判面板，不會直接結束對局
    fireEvent.click(screen.getByRole('button', { name: '手動宣判勝負' }));
    expect(screen.getByRole('button', { name: '收起手動宣判' })).toBeTruthy();
    expect(useGameStore.getState().phase).toBe('night');
    expect(useGameStore.getState().winner).toBeNull();

    // 2. 點「好人交牌（狼人勝）」：跳出二次確認彈窗，尚未終局也尚未呼叫 onClose
    fireEvent.click(screen.getByRole('button', { name: '好人交牌（狼人勝）' }));
    expect(screen.getByText('確認手動宣判勝負')).toBeTruthy();
    expect(screen.getByText(/確定立即以「好人交牌（狼人勝）」/)).toBeTruthy();
    expect(useGameStore.getState().phase).toBe('night');
    expect(useGameStore.getState().winner).toBeNull();
    expect(onClose).not.toHaveBeenCalled();

    // 3. 點「取消」：關閉二次確認彈窗，遊戲照常進行
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(screen.queryByText('確認手動宣判勝負')).toBeNull();
    expect(useGameStore.getState().phase).toBe('night');
    expect(useGameStore.getState().winner).toBeNull();

    // 4. 改點「狼人交牌（好人勝）」並按「確認結束本局」：正確終局並關閉抽屜
    fireEvent.click(screen.getByRole('button', { name: '狼人交牌（好人勝）' }));
    fireEvent.click(screen.getByRole('button', { name: '確認結束本局' }));
    expect(useGameStore.getState().phase).toBe('game_over');
    expect(useGameStore.getState().winner).toBe('good');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('線上語音法官對局期間強制鎖定遮罩底牌，DOM 不外洩角色名稱且鎖定身分顯示切換按鈕', () => {
    setupRunningClassicGame('online_judge');
    const board = getBoardById('6p-classic');

    const { container } = render(<SeatStatusDrawer open={true} board={board} onClose={vi.fn()} />);

    expect(screen.queryByRole('button', { name: '顯示身分' })).toBeNull();
    expect(screen.queryByRole('button', { name: '遮罩身分' })).toBeNull();
    expect(container.textContent).not.toContain('小狼');
    expect(container.textContent).not.toContain('預言家');
    expect(container.textContent).not.toContain('獵人');
  });

  it('對局中可在座位抽屜即時修改玩家暱稱，且輸入框具 text-base（16px）防縮放並同步持久化', () => {
    setupRunningClassicGame('physical_judge');
    const board = getBoardById('6p-classic');

    render(<SeatStatusDrawer open={true} board={board} onClose={vi.fn()} />);

    // 點擊 1 號座位的「改名」按鈕
    fireEvent.click(screen.getByRole('button', { name: '修改 1 號暱稱' }));
    const input = screen.getByLabelText('1 號玩家暱稱') as HTMLInputElement;
    expect(input.className).toContain('text-base');

    fireEvent.change(input, { target: { value: '  小明  ' } });
    fireEvent.click(screen.getByRole('button', { name: '儲存' }));

    // 驗證即時更新至畫面與 store（前後空白已修剪）
    expect(screen.getByText('小明')).toBeTruthy();
    expect(useGameStore.getState().seats.find((s) => s.seatNumber === 1)?.nickname).toBe('小明');
    expect(useGameStore.getState().savedNicknames[1]).toBe('小明');
  });
});
