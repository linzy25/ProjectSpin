/** 自动连抽转盘旋转速度预设 */
export type SpinSpeed = 'normal' | 'fast' | 'turbo';

/** 停转亮出结果后的展示停顿节奏 */
export type AutoPausePace = 'short' | 'normal' | 'long';

/** 不同旋转速度对应的单盘动画时长（毫秒） */
export const SPIN_SPEED_DURATION_MS: Record<SpinSpeed, number> = {
  normal: 3850,
  fast: 1900,
  turbo: 850,
};

/** 停转展示结果的默认基础停顿时长（毫秒） */
export const AUTO_PAUSE_MS: Record<AutoPausePace, number> = {
  short: 750,
  normal: 1350,
  long: 2300,
};

/** 切到目录高亮推荐下一盘时的展示时长（毫秒） */
export const AUTO_DIR_HOLD_MS = 850;

/** 进入转盘舞台后等待滑入过渡收敛再起转的延迟（毫秒） */
export const AUTO_PRE_SPIN_DELAY_MS = 360;

/** 停转语音未说完时的最大额外等待上限与轮询步长（毫秒） */
export const AUTO_SPEECH_MAX_EXTRA_MS = 2200;
export const AUTO_SPEECH_POLL_MS = 200;

export interface AutoPlaySnapshot {
  enabled: boolean;
  pausedByModal: boolean;
  viewMode: 'wheel' | 'list';
  isSpinning: boolean;
  hasWinner: boolean;
  isEmptyWheel: boolean;
  activeWheelId: string | null;
  recommendedNextId: string | null;
  autoSpin: boolean;
  autoShowDirectory: boolean;
  pausePace: AutoPausePace;
}

export type AutoPlayAction =
  | { type: 'idle' }
  | { type: 'enter-wheel'; wheelId: string; delayMs: number }
  | { type: 'spin'; delayMs: number }
  | { type: 'advance-to-list'; delayMs: number }
  | { type: 'advance-direct'; wheelId: string; delayMs: number }
  | { type: 'stop-empty' }
  | { type: 'complete'; delayMs: number };

/**
 * 纯函数自动连抽状态决策器（零 DOM/React 依赖，方便单测与状态推理）
 */
export function resolveAutoPlayStep(snapshot: AutoPlaySnapshot): AutoPlayAction {
  if (!snapshot.enabled || snapshot.pausedByModal || snapshot.isSpinning) {
    return { type: 'idle' };
  }

  if (snapshot.viewMode === 'list') {
    const targetId = snapshot.recommendedNextId || snapshot.activeWheelId;
    if (!targetId) return { type: 'idle' };
    return {
      type: 'enter-wheel',
      wheelId: targetId,
      delayMs: snapshot.autoShowDirectory ? AUTO_DIR_HOLD_MS : 120,
    };
  }

  // 当前在转盘舞台且尚未出结果
  if (!snapshot.hasWinner) {
    if (snapshot.isEmptyWheel) {
      return { type: 'stop-empty' };
    }
    if (snapshot.autoSpin) {
      return { type: 'spin', delayMs: AUTO_PRE_SPIN_DELAY_MS };
    }
    return { type: 'idle' };
  }

  // 当前在转盘舞台且已出结果
  const dwellMs = AUTO_PAUSE_MS[snapshot.pausePace];
  if (snapshot.recommendedNextId) {
    return snapshot.autoShowDirectory
      ? { type: 'advance-to-list', delayMs: dwellMs }
      : {
          type: 'advance-direct',
          wheelId: snapshot.recommendedNextId,
          delayMs: dwellMs,
        };
  }

  return { type: 'complete', delayMs: dwellMs };
}
