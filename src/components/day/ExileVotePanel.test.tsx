// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ExileVotePanel } from './ExileVotePanel';
import { useGameStore } from '../../store/gameStore';

function setupDayVoteGame() {
  const store = useGameStore.getState();
  store.selectBoard('6p-classic');
  useGameStore.getState().updateHostMode({
    dealMode: 'physical_deal',
    judgeMode: 'physical_judge',
  });
  ['wolf', 'wolf', 'villager', 'villager', 'seer', 'hunter'].forEach((roleId, idx) => {
    useGameStore.getState().assignRole(idx + 1, roleId);
  });
  const res = useGameStore.getState().startGame();
  expect(res.ok).toBe(true);
  useGameStore.setState({
    phase: 'day_vote',
    voteInputMode: 'by_candidate',
    exilePkCandidates: [],
    exilePkStage: 'none',
    exilePkSpeakingOrder: [],
    speakingQueue: [1, 2, 3, 4, 5, 6],
  });
}

describe('ExileVotePanel 計票模式切換與 PK 狀態防呆驗證', () => {
  beforeEach(() => {
    localStorage.clear();
    useGameStore.getState().dissolveRoom();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('可正常切換「依候選人 / 逐號填寫」計票模式並正確更新畫面與票數狀態', () => {
    setupDayVoteGame();

    render(<ExileVotePanel />);

    // 預設為「依候選人」點票模式：顯示全票／全取消快捷操作，不顯示逐號棄票列
    expect(useGameStore.getState().voteInputMode).toBe('by_candidate');
    expect(screen.getByRole('button', { name: '全票' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '全取消' })).toBeTruthy();
    expect(screen.queryAllByRole('button', { name: '棄票' })).toHaveLength(0);

    // 依候選人模式點選 02 號投給焦點候選人（01 號）
    fireEvent.click(screen.getByRole('button', { name: '02' }));
    expect(screen.getByText(/領先 01（1）/)).toBeTruthy();

    // 切換至「逐號填寫」模式：更新 store 狀態並改呈現每位投票人的棄票按鈕列
    fireEvent.click(screen.getByRole('button', { name: '逐號填寫' }));
    expect(useGameStore.getState().voteInputMode).toBe('by_voter');
    expect(screen.queryByRole('button', { name: '全票' })).toBeNull();
    expect(screen.getAllByRole('button', { name: '棄票' })).toHaveLength(6);

    // 切回「依候選人」模式：正常還原依候選人點票操作與先前已選票數
    fireEvent.click(screen.getByRole('button', { name: '依候選人' }));
    expect(useGameStore.getState().voteInputMode).toBe('by_candidate');
    expect(screen.getByRole('button', { name: '全票' })).toBeTruthy();
    expect(screen.getByText(/領先 01（1）/)).toBeTruthy();
  });

  it('當 exilePkSpeakingOrder 為 undefined 或空陣列時可穩定渲染，不觸發無限重繪錯誤', () => {
    setupDayVoteGame();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    // 1. 模擬舊版持久化資料缺少 exilePkSpeakingOrder（undefined）於一般放逐投票渲染
    useGameStore.setState({
      exilePkSpeakingOrder: undefined as unknown as number[],
      exilePkCandidates: [],
      exilePkStage: 'none',
    });

    const { rerender } = render(<ExileVotePanel />);
    expect(screen.getByText('放逐計票')).toBeTruthy();

    // 2. 模擬進入平票 PK 發言階段且 exilePkSpeakingOrder 為 undefined：依白天發言順序逆序回推，不觸發重繪風暴
    useGameStore.setState({
      exilePkCandidates: [1, 3],
      exilePkStage: 'pk_speaking',
      exilePkSpeakingOrder: undefined as unknown as number[],
      speakingQueue: [1, 2, 3, 4, 5, 6],
    });
    rerender(<ExileVotePanel />);
    expect(screen.getByText('放逐平票 · PK 逆序發言')).toBeTruthy();
    expect(screen.getByText('03 號')).toBeTruthy();
    expect(screen.getByText('01 號')).toBeTruthy();

    // 3. 模擬 exilePkSpeakingOrder 為空陣列 []：同樣穩定渲染且可平滑推進至 PK 投票
    useGameStore.setState({
      exilePkSpeakingOrder: [],
    });
    rerender(<ExileVotePanel />);
    fireEvent.click(screen.getByRole('button', { name: 'PK 發言完畢 → 進入 PK 重新投票' }));
    expect(useGameStore.getState().exilePkStage).toBe('pk_voting');
    expect(screen.getByText('PK 投票')).toBeTruthy();

    const infiniteLoopErrors = errorSpy.mock.calls.filter((args) =>
      args.some(
        (arg) =>
          typeof arg === 'string' &&
          (arg.includes('Maximum update depth') || arg.includes('getSnapshot')),
      ),
    );
    expect(infiniteLoopErrors).toHaveLength(0);
  });
});
