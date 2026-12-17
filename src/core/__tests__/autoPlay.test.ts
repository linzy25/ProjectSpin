import { describe, expect, it } from 'vitest';
import {
  AUTO_DIR_HOLD_MS,
  AUTO_PAUSE_MS,
  AUTO_PRE_SPIN_DELAY_MS,
  resolveAutoPlayStep,
  type AutoPlaySnapshot,
} from '../autoPlay';

function baseSnapshot(overrides: Partial<AutoPlaySnapshot> = {}): AutoPlaySnapshot {
  return {
    enabled: true,
    pausedByModal: false,
    viewMode: 'wheel',
    isSpinning: false,
    hasWinner: false,
    isEmptyWheel: false,
    activeWheelId: 'w_1',
    recommendedNextId: 'w_2',
    autoSpin: true,
    autoShowDirectory: true,
    pausePace: 'normal',
    ...overrides,
  };
}

describe('resolveAutoPlayStep 全自动托管状态机', () => {
  it('未开启、处于模态弹窗或正在旋转时返回 idle', () => {
    expect(resolveAutoPlayStep(baseSnapshot({ enabled: false }))).toEqual({
      type: 'idle',
    });
    expect(resolveAutoPlayStep(baseSnapshot({ pausedByModal: true }))).toEqual({
      type: 'idle',
    });
    expect(resolveAutoPlayStep(baseSnapshot({ isSpinning: true }))).toEqual({
      type: 'idle',
    });
  });

  it('在目录视图时自动进入推荐下一盘或当前盘，并尊重目录展示时长', () => {
    expect(
      resolveAutoPlayStep(
        baseSnapshot({ viewMode: 'list', recommendedNextId: 'w_3', autoShowDirectory: true })
      )
    ).toEqual({
      type: 'enter-wheel',
      wheelId: 'w_3',
      delayMs: AUTO_DIR_HOLD_MS,
    });

    expect(
      resolveAutoPlayStep(
        baseSnapshot({
          viewMode: 'list',
          recommendedNextId: null,
          activeWheelId: 'w_2',
          autoShowDirectory: false,
        })
      )
    ).toEqual({
      type: 'enter-wheel',
      wheelId: 'w_2',
      delayMs: 120,
    });
  });

  it('停在转盘页且尚无结果时：正常自动起转，空盘自停，关闭 autoSpin 时挂起等待手点', () => {
    expect(resolveAutoPlayStep(baseSnapshot())).toEqual({
      type: 'spin',
      delayMs: AUTO_PRE_SPIN_DELAY_MS,
    });

    expect(resolveAutoPlayStep(baseSnapshot({ isEmptyWheel: true }))).toEqual({
      type: 'stop-empty',
    });

    expect(resolveAutoPlayStep(baseSnapshot({ autoSpin: false }))).toEqual({
      type: 'idle',
    });
  });

  it('停在转盘页且已有结果并存在下一盘：按 autoShowDirectory 与停顿档位切换', () => {
    expect(
      resolveAutoPlayStep(
        baseSnapshot({ hasWinner: true, autoShowDirectory: true, pausePace: 'short' })
      )
    ).toEqual({
      type: 'advance-to-list',
      delayMs: AUTO_PAUSE_MS.short,
    });

    expect(
      resolveAutoPlayStep(
        baseSnapshot({ hasWinner: true, autoShowDirectory: false, pausePace: 'long' })
      )
    ).toEqual({
      type: 'advance-direct',
      wheelId: 'w_2',
      delayMs: AUTO_PAUSE_MS.long,
    });
  });

  it('停在转盘页、已有结果且无下一盘时触发 complete 收尾', () => {
    expect(
      resolveAutoPlayStep(
        baseSnapshot({ hasWinner: true, recommendedNextId: null, pausePace: 'normal' })
      )
    ).toEqual({
      type: 'complete',
      delayMs: AUTO_PAUSE_MS.normal,
    });
  });
});
