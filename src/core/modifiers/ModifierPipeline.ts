import type {
  SourceColumnRule,
  SourceResultColumn,
  SpinContext,
  SpinProject,
  TagMultiplierRule,
  WheelConfig,
} from '../types';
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

/** 解析前置转盘在当前上下文中的已抽结果并匹配对应分组列（供引擎与可视化编辑器共用） */
export function findMatchedColumnForRule(
  rule: SourceColumnRule,
  sourceWheel: WheelConfig | undefined,
  context: SpinContext
): SourceResultColumn | null {
  if (rule.columns.length === 0) return null;

  let drawnValue: string | number | undefined;
  let drawnLabel: string | undefined;

  for (let i = context.records.length - 1; i >= 0; i--) {
    const rec = context.records[i];
    if (rec.wheelId === rule.sourceWheelId) {
      drawnValue = rec.value;
      drawnLabel = rec.label;
      break;
    }
  }

  if (drawnValue === undefined && drawnLabel === undefined) {
    if (rule.sourceWheelId in context.variables) {
      drawnValue = context.variables[rule.sourceWheelId];
    } else if (sourceWheel && sourceWheel.name in context.variables) {
      drawnValue = context.variables[sourceWheel.name];
    }
  }

  if (drawnValue === undefined && drawnLabel === undefined) {
    return null;
  }

  return (
    rule.columns.find((col) =>
      col.values.some(
        (v) =>
          (drawnValue !== undefined && String(v) === String(drawnValue)) ||
          (drawnLabel !== undefined && String(v) === String(drawnLabel))
      )
    ) ?? null
  );
}

/** 解析单列对某个候选项的效果乘数（选项覆盖 > 数字区间覆盖 > 列默认乘数） */
function resolveColumnMultiplierForCandidate(
  column: SourceResultColumn,
  candidate: CandidateSlice
): number {
  if (column.itemMultipliers && candidate.id in column.itemMultipliers) {
    return column.itemMultipliers[candidate.id];
  }

  if (typeof candidate.value === 'number' && column.numericRanges?.length) {
    for (let i = column.numericRanges.length - 1; i >= 0; i--) {
      const range = column.numericRanges[i];
      const lo = Math.min(range.min, range.max);
      const hi = Math.max(range.min, range.max);
      if (candidate.value >= lo && candidate.value <= hi) {
        return range.multiplier;
      }
    }
  }

  return column.defaultMultiplier;
}

/**
 * 内置修改器 3：应用前置转盘分列乘数规则（支持文本盘/数字盘、整盘/单选项，以及加加/乘加多盘叠加）
 */
export class SourceColumnMultiplierModifier implements IWeightModifier {
  readonly name = 'SourceColumnMultiplierModifier';

  apply(
    candidates: CandidateSlice[],
    wheel: WheelConfig,
    project: SpinProject,
    context: SpinContext
  ): CandidateSlice[] {
    const rules = wheel.sourceColumnRules ?? [];
    if (rules.length === 0 || candidates.length === 0) return candidates;

    const triggered: Array<{ rule: SourceColumnRule; column: SourceResultColumn }> = [];
    for (const rule of rules) {
      if (rule.sourceWheelId === wheel.id || rule.columns.length === 0) continue;
      const sourceWheel = project.wheels.find((w) => w.id === rule.sourceWheelId);
      const column = findMatchedColumnForRule(rule, sourceWheel, context);
      if (column) {
        triggered.push({ rule, column });
      }
    }

    if (triggered.length === 0) return candidates;

    const stackMode = wheel.columnRuleStackMode ?? 'additive';

    return candidates.map((candidate) => {
      const factors: number[] = [];
      for (const { rule, column } of triggered) {
        if (rule.scope === 'item' && rule.targetItemId !== candidate.id) continue;
        factors.push(resolveColumnMultiplierForCandidate(column, candidate));
      }

      if (factors.length === 0) return candidate;

      let finalFactor: number;
      if (factors.some((f) => !Number.isFinite(f) || f <= 0)) {
        finalFactor = 0;
      } else if (stackMode === 'multiplicative') {
        finalFactor = factors.reduce((acc, f) => acc * f, 1);
      } else {
        // 默认「加加」叠加：各规则相对 1 的增益累加（例如 ×2 与 ×3 叠加为 1 + 1 + 2 = ×4）
        finalFactor = Math.max(
          0,
          1 + factors.reduce((sum, f) => sum + (f - 1), 0)
        );
      }

      return {
        ...candidate,
        weight: candidate.weight * finalFactor,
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
