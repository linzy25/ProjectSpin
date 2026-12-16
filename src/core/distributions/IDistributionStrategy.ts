import type { DistributionConfig, DistributionType, SpinContext } from '../types';
import type { ExpressionEvaluator } from '../expression/ExpressionEvaluator';

/**
 * 概率分布策略接口（面向对象：策略模式 Strategy Pattern）
 *
 * 每种预设曲线或自定义函数都实现这个统一接口。
 * 以后如果要新增“手绘曲线”、“分段阶梯函数”等，只需新建一个类并注册到 DistributionRegistry，
 * 无需修改 WheelEngine 的任何代码！
 */
export interface IDistributionStrategy {
  readonly type: DistributionType;
  readonly displayName: string;

  /**
   * 为数字序列计算每个数字对应的基础权重数组
   * @param values 数字序列（例如 [150, 155, ..., 195]）
   * @param config 当前转盘的分布参数
   * @param context 上游转盘结果上下文（可用于解析 centerExpr / formula 中的 @变量）
   * @param evaluator 表达式求值器
   */
  computeWeights(
    values: number[],
    config: DistributionConfig,
    context: SpinContext,
    evaluator: ExpressionEvaluator
  ): number[];
}
