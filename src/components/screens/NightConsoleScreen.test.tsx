// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { getBoardById } from '../../data/boards';
import { QADrawer } from '../common/QADrawer';
import { NightConsoleScreen } from './NightConsoleScreen';
import { RulesAtlasScreen } from './RulesAtlasScreen';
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

  it('點擊底部「←」返回上一步必先彈出 ConfirmModal 防清空確認，點取消不回退、點確認返回才清空草稿並回退', () => {
    // 停在女巫步驟（Step 1），上一步狼人已記錄狼刀 5 號
    startClassicNightAtStep(1, 5);

    render(<NightConsoleScreen />);

    const prevBtn = screen.getByRole('button', { name: '上一步' });
    expect(prevBtn.textContent?.trim()).toBe('←');

    // 點擊 ←：必須先跳出 ConfirmModal，尚未回退也尚未清除狼刀草稿
    fireEvent.click(prevBtn);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText('返回上一步')).toBeTruthy();
    expect(screen.getByText(/清除本步驟與上一步的夜間操作草稿/)).toBeTruthy();
    expect(useGameStore.getState().currentStepIndex).toBe(1);
    expect(useGameStore.getState().currentNightDraft.wolfTarget).toBe(5);

    // 點「取消」：關閉彈窗、維持步驟 1 與原本狼刀紀錄
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(screen.queryByText('返回上一步')).toBeNull();
    expect(useGameStore.getState().currentStepIndex).toBe(1);
    expect(useGameStore.getState().currentNightDraft.wolfTarget).toBe(5);

    // 再次點擊 ← 並按「確認返回」：回退至 Step 0 並清除上一步草稿
    fireEvent.click(screen.getByRole('button', { name: '上一步' }));
    fireEvent.click(screen.getByRole('button', { name: '確認返回' }));
    expect(screen.queryByText('返回上一步')).toBeNull();
    expect(useGameStore.getState().currentStepIndex).toBe(0);
    expect(useGameStore.getState().currentNightDraft.wolfTarget).toBeNull();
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

  it('規則圖鑑（RulesAtlasScreen）與規則抽屜（QADrawer）皆徹底移除「夜間睜眼順序」顯示', () => {
    const classic12 = getBoardById('12p-classic')!;
    const { unmount } = render(
      <QADrawer open={true} board={classic12} onClose={() => {}} />,
    );
    expect(screen.queryByText('夜間睜眼順序')).toBeNull();
    expect(screen.getByText('本局身分配置與技能說明')).toBeTruthy();
    unmount();

    render(<RulesAtlasScreen />);
    const boardBtn = screen.getByRole('button', { name: /6 人局 - 奇蹟商人/ });
    fireEvent.click(boardBtn);
    expect(screen.getByText('本板角色配置')).toBeTruthy();
    expect(screen.queryByText('夜間睜眼順序')).toBeNull();
  });

  it('6 人局奇蹟商人首夜：先走一圈拍肩（04 號），下一步幸運兒睜眼明確顯示獲得物品並支援一鍵防窺大字卡', () => {
    const store = useGameStore.getState();
    store.selectBoard('6p-miracle-merchant');
    useGameStore.getState().updateHostMode({
      dealMode: 'physical_deal',
      judgeMode: 'physical_judge',
    });
    const roles = ['wolf', 'wolf', 'miracle_merchant', 'villager', 'villager', 'seer'];
    roles.forEach((roleId, idx) => {
      useGameStore.getState().assignRole(idx + 1, roleId);
    });
    expect(useGameStore.getState().startGame().ok).toBe(true);

    // 推進至奇蹟商人（index 2）並記錄贈禮：4 號獲得女巫毒藥
    useGameStore.getState().updateNightDraft({
      miracleMerchantTarget: 4,
      miracleMerchantItem: 'witch_poison',
    });
    // 0:狼人, 1:預言家, 2:奇蹟商人, 3:走一圈（幸運兒）, 4:幸運兒
    while (useGameStore.getState().currentStepIndex < 3) {
      useGameStore.getState().nextNightStep();
    }

    const { unmount } = render(<NightConsoleScreen />);
    expect(screen.getByText(/請走一圈拍肩告知：04 號/)).toBeTruthy();
    unmount();

    // 推進到下一步（index 4：幸運兒睜眼）
    useGameStore.getState().nextNightStep();
    render(<NightConsoleScreen />);
    expect(screen.getByText('獲得：女巫毒藥')).toBeTruthy();

    // 點擊「放大展示給玩家看」開啟純黑防窺大字卡
    fireEvent.click(screen.getByRole('button', { name: '放大展示給玩家看' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('04 號（幸運兒）');
    expect(dialog.textContent).toContain('獲得：女巫毒藥');
  });
});
