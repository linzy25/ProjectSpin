import type { SpinContext, SpinProject, TagMultiplierRule, WheelConfig } from '../types';
import type { ExpressionEvaluator } from '../expression/ExpressionEvaluator';
import type { CandidateSlice, IWeightModifier } from './IWeightModifier';

/** 内置修改器 1：应用单个选项自带的 multiplier（乘数区倍率） */
export class ItemMultiplierModifier implements IWeightModifier {
  readonly name = 'ItemMultiplierModifier';

  apply(candidates: CandidateSlice[]): CandidateSlice[] {
    return candidates.map((item) => ({
      ...item,
      weight: item.weight * item.multiplier,
    }));
  }
}

/**
 * 内置修改器 2（Phase 2 就绪）：应用全局与局部的标签/关键词乘数区规则
 * 若一个选项同时命中多个分类规则，倍率相乘（命中 0 倍即进入隐藏区并自动消失）。
 */
export class TagRuleMultiplierModifier implements IWeightModifier {
  readonly name = 'TagRuleMultiplierModifier';

  constructor(private evaluator: ExpressionEvaluator) {}

  apply(
    candidates: CandidateSlice[],
    wheel: WheelConfig,
    project: SpinProject,
    context: SpinContext
  ): CandidateSlice[] {
    const allRules: TagMultiplierRule[] = [
      ...(project.globalTagRules ?? []),
      ...(wheel.tagRules ?? []),
    ];
    if (allRules.length === 0) return candidates;

    const activeRules = allRules.filter((rule) => {
      if (!rule.whenExpr || !rule.whenExpr.trim()) return true;
      return this.evaluator.evaluateBoolean(rule.whenExpr, {
        variables: context.variables,
      });
    });

    if (activeRules.length === 0) return candidates;

    return candidates.map((item) => {
      let factor = 1;
      for (const rule of activeRules) {
        const hitTag =
          rule.matchTags?.some((tag) => item.tags.includes(tag)) ?? false;
        const hitKeyword =
          rule.matchKeywords?.some((kw) => item.label.includes(kw)) ?? false;
        if (hitTag || hitKeyword) {
          factor *= rule.multiplier;
        }
      }
      return {
        ...item,
        weight: item.weight * factor,
      };
    });
  }
}

/** 权重修改器管道：按顺序执行所有已注册的 IWeightModifier */
export class ModifierPipeline {
  private modifiers: IWeightModifier[] = [];

  register(modifier: IWeightModifier): void {
    this.modifiers.push(modifier);
  }

  run(
    candidates: CandidateSlice[],
    wheel: WheelConfig,
    project: SpinProject,
    context: SpinContext
  ): CandidateSlice[] {
    return this.modifiers.reduce(
      (current, modifier) => modifier.apply(current, wheel, project, context),
      candidates
    );
  }
}
