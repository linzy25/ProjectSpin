import type { SpinContext, SpinProject, WheelConfig } from '../types';

/** 管道中流动的候选选项结构 */
export interface CandidateSlice {
  id: string;
  label: string;
  value: string | number;
  /** 当表面文字为数字的别名时，保留原始数字展示文本（如 `65kg`） */
  rawValueLabel?: string;
  weight: number;
  color?: string;
  tags: string[];
  multiplier: number;
  jumpToWheelId?: string;
}

/**
 * 权重修改器接口（面向对象：责任链 / 管道模式 Pipeline Pattern）
 *
 * 专为 Phase 2 预留：
 * 后续要实现“多分类关键词归类”、“拖拽选项进入不同乘数区(×0/×0.5/×2/×5)”、“抽卡保底/冷却”等功能，
 * 只需各自实现一个 IWeightModifier 并注册进 ModifierPipeline 即可！
 */
export interface IWeightModifier {
  readonly name: string;

  apply(
    candidates: CandidateSlice[],
    wheel: WheelConfig,
    project: SpinProject,
    context: SpinContext
  ): CandidateSlice[];
}
