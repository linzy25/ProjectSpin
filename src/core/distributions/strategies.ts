import type { DistributionConfig, SpinContext } from '../types';
import type { ExpressionEvaluator } from '../expression/ExpressionEvaluator';
import type { IDistributionStrategy } from './IDistributionStrategy';

/** 均匀分布：所有数字权重相同 */
export class UniformStrategy implements IDistributionStrategy {
  readonly type = 'uniform' as const;
  readonly displayName = '均匀分布';

  computeWeights(values: number[]): number[] {
    return values.map(() => 1);
  }
}

/**
 * 正态（钟形）分布：中间大、两头小
 * 支持 centerExpr 动态移动峰值中心（例如随 @性别 或 @身高 变化）
 */
export class NormalStrategy implements IDistributionStrategy {
  readonly type = 'normal' as const;
  readonly displayName = '正态钟形';

  computeWeights(
    values: number[],
    config: DistributionConfig,
    context: SpinContext,
    evaluator: ExpressionEvaluator
  ): number[] {
    if (values.length === 0) return [];
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = Math.max(1e-6, max - min);

    // 优先计算动态中心表达式（如 `@性别 == "男" ? 175 : 163`）
    let center = config.center ?? (min + max) / 2;
    if (config.centerExpr && config.centerExpr.trim()) {
      const evaluated = evaluator.evaluateNumber(
        config.centerExpr,
        { variables: context.variables },
        center
      );
      if (Number.isFinite(evaluated)) {
        center = evaluated;
      }
    }

    const sigma = Math.max(1e-4, config.spread ?? span * 0.22);

    return values.map((x) => {
      const z = (x - center) / sigma;
      return Math.exp(-0.5 * z * z);
    });
  }
}

/** 指数衰减分布：越大越稀有（desc）或越小越稀有（asc） */
export class DecayStrategy implements IDistributionStrategy {
  readonly type = 'decay' as const;
  readonly displayName = '递增/递减稀有';

  computeWeights(values: number[], config: DistributionConfig): number[] {
    const n = values.length;
    if (n <= 1) return values.map(() => 1);
    const steepness = Math.max(0.1, config.steepness ?? 2.5);
    const isAsc = config.direction === 'asc';

    return values.map((_, index) => {
      const t = index / (n - 1); // 归一化到 0..1
      const factor = isAsc ? 1 - t : t;
      return Math.exp(-steepness * factor);
    });
  }
}

/** U 型分布：两极分化（节目效果极佳） */
export class UShapeStrategy implements IDistributionStrategy {
  readonly type = 'u-shape' as const;
  readonly displayName = '两极分化 (U型)';

  computeWeights(values: number[], config: DistributionConfig): number[] {
    const n = values.length;
    if (n <= 1) return values.map(() => 1);
    const steepness = Math.max(0.5, config.steepness ?? 2.5);

    return values.map((_, index) => {
      const normalized = (index / (n - 1)) * 2 - 1; // -1 .. +1
      return 0.15 + Math.pow(Math.abs(normalized), steepness) * 3;
    });
  }
}

/** 自定义数学函数策略：直接用公式 f(x) 算出每个数字的权重 */
export class CustomFormulaStrategy implements IDistributionStrategy {
  readonly type = 'custom' as const;
  readonly displayName = '自定义函数 f(x)';

  computeWeights(
    values: number[],
    config: DistributionConfig,
    context: SpinContext,
    evaluator: ExpressionEvaluator
  ): number[] {
    const formula = config.formula?.trim();
    if (!formula) return values.map(() => 1);

    const n = values.length;
    return values.map((x, i) =>
      evaluator.evaluateNumber(
        formula,
        {
          variables: context.variables,
          locals: { x, i, n },
        },
        0
      )
    );
  }
}
