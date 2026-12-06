// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { HistoryDrawer } from './HistoryDrawer';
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

function setupNightOneCompletedGame(
  judgeMode: 'online_judge' | 'physical_judge',
) {
  const store = useGameStore.getState();
  store.selectBoard('12p-classic');
  useGameStore.getState().updateHostMode({
    dealMode: 'physical_deal',
    judgeMode,
  });
  CLASSIC_ROLES.forEach((roleId, idx) => {
    useGameStore.getState().assignRole(idx + 1, roleId);
  });
  const res = useGameStore.getState().startGame();
  expect(res.ok).toBe(true);

  // 第一晚：狼刀 5 號、女巫毒殺 6 號、預言家查驗 1 號
  useGameStore.getState().updateNightDraft({
    wolfTarget: 5,
    witchPoisonTarget: 6,
    seerCheckTarget: 1,
  });
  useGameStore.getState().finishNight();
  useGameStore.getState().proceedToDeathAnnouncement();
}

describe('HistoryDrawer 線上語音法官視角隔離驗證', () => {
  beforeEach(() => {
    localStorage.clear();
    useGameStore.getState().dissolveRoom();
  });

  afterEach(() => {
    cleanup();
  });

  it('online_judge 對局進行中（非 game_over）：隱藏「座位身分對照表」與復盤 PNG 匯出按鈕，且夜間明細不外洩底牌', () => {
    setupNightOneCompletedGame('online_judge');
    const state = useGameStore.getState();
    expect(state.phase).toBe('day_announcement');
    expect(state.nightHistory).toHaveLength(1);

    const { container } = render(
      <HistoryDrawer
        open={true}
        onClose={vi.fn()}
        nightHistory={state.nightHistory}
        dayHistory={state.dayHistory}
      />,
    );

    // 1. 頂部「座位身分對照」區塊必須隱藏
    expect(screen.queryByText(/座位身分對照/)).toBeNull();

    // 2. 復盤 PNG 匯出按鈕必須隱藏
    expect(screen.queryByRole('button', { name: /匯出復盤表格圖/ })).toBeNull();

    // 3. 僅呈現「公開死訊」座號，不顯示「技能對象與結果」與真實死因
    expect(screen.getByText(/公開死訊/)).toBeTruthy();
    expect(screen.queryByText(/技能對象與結果/)).toBeNull();
    expect(container.textContent).toContain('05 號');
    expect(container.textContent).toContain('06 號');

    // 4. DOM 嚴禁外洩任何底牌角色名與夜間技能細節
    for (const leakedKeyword of [
      '小狼',
      '預言家',
      '女巫',
      '獵人',
      '白痴',
      '平民',
      '狼人擊殺',
      '女巫毒殺',
      '查驗',
    ]) {
      expect(container.textContent).not.toContain(leakedKeyword);
    }
  });

  it('online_judge 進入 game_over 復盤階段後，正確解鎖「座位身分對照表」、PNG 匯出按鈕與夜間技能明細', () => {
    setupNightOneCompletedGame('online_judge');
    useGameStore.getState().declareWinner('good', '好人獲勝');
    const state = useGameStore.getState();
    expect(state.phase).toBe('game_over');

    const { container } = render(
      <HistoryDrawer
        open={true}
        onClose={vi.fn()}
        nightHistory={state.nightHistory}
        dayHistory={state.dayHistory}
      />,
    );

    expect(screen.getByText(/座位身分對照（12 人）/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '匯出復盤表格圖（PNG）' })).toBeTruthy();
    expect(screen.getByText(/技能對象與結果/)).toBeTruthy();
    expect(container.textContent).toContain('預言家');
    expect(container.textContent).toContain('狼人擊殺');
    expect(container.textContent).toContain('女巫毒殺');
  });
});
