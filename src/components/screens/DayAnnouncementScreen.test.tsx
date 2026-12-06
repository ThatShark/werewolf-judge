// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DayAnnouncementScreen } from './DayAnnouncementScreen';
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

function setupNightOneDeathsAnnouncement(
  judgeMode: 'physical_judge' | 'online_judge' = 'physical_judge',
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

  // 第一晚：狼刀 5 號（平民）、女巫毒殺 9 號（預言家），皆無開槍技能干擾畫面文字
  useGameStore.getState().updateNightDraft({
    wolfTarget: 5,
    witchPoisonTarget: 9,
  });
  useGameStore.getState().finishNight();
  // 從警長競選推進至死訊公告階段
  useGameStore.getState().proceedToDeathAnnouncement();
  expect(useGameStore.getState().phase).toBe('day_announcement');
  expect(useGameStore.getState().dayStage).toBe('death_announcement');
}

describe('DayAnnouncementScreen 天亮死訊防口誤與死因折疊驗證', () => {
  beforeEach(() => {
    localStorage.clear();
    useGameStore.getState().dissolveRoom();
  });

  afterEach(() => {
    cleanup();
  });

  it('主標題僅顯示死亡座號，真實死因與身分預設折疊隱藏，點擊該列死因按鈕後才展開詳情', () => {
    setupNightOneDeathsAnnouncement('physical_judge');

    render(<DayAnnouncementScreen />);

    // 1. 主標題只顯示死亡座號，不得包含死因或角色身分
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.textContent).toContain('昨晚死亡：05 號、09 號');
    expect(heading.textContent).not.toContain('狼人擊殺');
    expect(heading.textContent).not.toContain('女巫毒殺');
    expect(heading.textContent).not.toContain('平民');
    expect(heading.textContent).not.toContain('預言家');

    // 2. 預設折疊：死因與角色名稱皆不可直接顯示，只顯示兩顆「ⓘ 死因」折疊按鈕
    expect(screen.getAllByText('ⓘ 死因')).toHaveLength(2);
    expect(screen.queryByText('狼人擊殺')).toBeNull();
    expect(screen.queryByText('女巫毒殺')).toBeNull();
    expect(screen.queryByText('平民')).toBeNull();
    expect(screen.queryByText('預言家')).toBeNull();

    // 3. 點擊 5 號列死因按鈕：僅展開 5 號身分（平民）與死因（狼人擊殺），9 號維持折疊
    const seat5Btn = screen.getByRole('button', { name: /05.*5號.*ⓘ 死因/ });
    fireEvent.click(seat5Btn);
    expect(screen.getByText('平民')).toBeTruthy();
    expect(screen.getByText('狼人擊殺')).toBeTruthy();
    expect(screen.queryByText('預言家')).toBeNull();
    expect(screen.queryByText('女巫毒殺')).toBeNull();
    expect(screen.getAllByText('ⓘ 死因')).toHaveLength(1);

    // 4. 點擊 9 號列死因按鈕：展開 9 號身分（預言家）與死因（女巫毒殺）
    const seat9Btn = screen.getByRole('button', { name: /09.*9號.*ⓘ 死因/ });
    fireEvent.click(seat9Btn);
    expect(screen.getByText('預言家')).toBeTruthy();
    expect(screen.getByText('女巫毒殺')).toBeTruthy();
    expect(screen.queryByText('ⓘ 死因')).toBeNull();

    // 5. 再次點擊 5 號列：可重新收合隱藏
    fireEvent.click(seat5Btn);
    expect(screen.queryByText('狼人擊殺')).toBeNull();
    expect(screen.getAllByText('ⓘ 死因')).toHaveLength(1);
  });

  it('線上語音法官模式下完全不顯示可展開的死因列表，徹底隔離底牌與死因', () => {
    setupNightOneDeathsAnnouncement('online_judge');

    const { container } = render(<DayAnnouncementScreen />);

    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.textContent).toContain('昨晚死亡：05 號、09 號');
    expect(screen.queryByText('ⓘ 死因')).toBeNull();
    expect(container.textContent).not.toContain('狼人擊殺');
    expect(container.textContent).not.toContain('女巫毒殺');
    expect(container.textContent).not.toContain('預言家');
    expect(container.textContent).not.toContain('平民');
  });
});
