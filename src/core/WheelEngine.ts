import type {
  DistributionConfig,
  NumericDistributionDelta,
  NumericWheelSpec,
  ResolvedSlice,
  ResolvedWheel,
  SpinContext,
  SpinProject,
  SpinRecord,
  WheelConfig,
} from './types';
import { defaultEvaluator, ExpressionEvaluator } from './expression/ExpressionEvaluator';
import {
  defaultDistributionRegistry,
  DistributionRegistry,
} from './distributions/DistributionRegistry';
import {
  findMatchedColumnForRule,
  ItemMultiplierModifier,
  ModifierPipeline,
  SourceColumnMultiplierModifier,
  TagRuleMultiplierModifier,
} from './modifiers/ModifierPipeline';
import type { CandidateSlice } from './modifiers/IWeightModifier';
import { pickSliceColor } from './palette';
import {
  resolveNumericSliceDisplay,
  resolveTextItemRawValueLabel,
} from './valueFormat';

const MAX_NUMERIC_SLICES = 120;

/**
 * 联动转盘核心引擎（纯业务逻辑层，零 UI 依赖）
 *
 * 核心职责：
 * 1. 根据前置历史记录构建运行时上下文 SpinContext（@转盘名 变量表）
 * 2. 解析文本盘 / 数字盘 -> 分布策略算基础权重 -> 经过 ModifierPipeline -> 过滤 <= 0 选项 -> 归一化概率与弧度
 * 3. 加权随机抽取与下一盘自动推荐（支持分支跳转与隐藏支线）
 */
export class WheelEngine {
  readonly evaluator: ExpressionEvaluator;
  readonly distributions: DistributionRegistry;
  readonly pipeline: ModifierPipeline;

  constructor(
    evaluator = defaultEvaluator,
    distributions = defaultDistributionRegistry
  ) {
    this.evaluator = evaluator;
    this.distributions = distributions;
    this.pipeline = new ModifierPipeline();
    this.pipeline.register(new ItemMultiplierModifier());
    this.pipeline.register(new TagRuleMultiplierModifier(this.evaluator));
    this.pipeline.register(new SourceColumnMultiplierModifier());
  }

  /** 根据历史抽取记录生成变量上下文（越新的记录覆盖同名旧记录） */
  buildContext(records: SpinRecord[]): SpinContext {
    const variables: Record<string, string | number> = {};
    for (const rec of records) {
      variables[rec.wheelName] = rec.value;
      variables[rec.wheelId] = rec.value;
    }
    return { records, variables };
  }

  /** 计算指定转盘在当前上下文中的最终可渲染扇区 */
  resolveWheel(
    wheel: WheelConfig,
    project: SpinProject,
    context: SpinContext
  ): ResolvedWheel {
    const rawCandidates =
      wheel.mode === 'numeric'
        ? this.buildNumericCandidates(wheel, project, context)
        : this.buildTextCandidates(wheel, context);

    const modified = this.pipeline.run(rawCandidates, wheel, project, context);

    // 核心规则：权重 <= 0 或非有限值的选项自动隐藏！
    const visible = modified.filter(
      (item) => Number.isFinite(item.weight) && item.weight > 0
    );
    const hiddenCount = rawCandidates.length - visible.length;
    const totalWeight = visible.reduce((sum, item) => sum + item.weight, 0);

    const slices: ResolvedSlice[] = [];
    let currentAngle = 0;

    visible.forEach((item, index) => {
      const probability = totalWeight > 0 ? item.weight / totalWeight : 0;
      const sweep = probability * Math.PI * 2;
      const startAngle = currentAngle;
      const endAngle = currentAngle + sweep;
      currentAngle = endAngle;

      slices.push({
        id: item.id,
        label: item.label,
        value: item.value,
        rawValueLabel: item.rawValueLabel,
        weight: item.weight,
        probability,
        startAngle,
        endAngle,
        color: item.color ?? pickSliceColor(index, visible.length),
        tags: item.tags,
        jumpToWheelId: item.jumpToWheelId,
      });
    });

    return {
      wheelId: wheel.id,
      slices,
      totalCandidates: rawCandidates.length,
      hiddenCount,
      referencedVars: this.collectReferencedVars(wheel, project),
      isEmpty: slices.length === 0,
    };
  }

  /** 按归一化概率进行加权随机抽取 */
  pickSlice(slices: ResolvedSlice[], rng: () => number = Math.random): ResolvedSlice | null {
    if (slices.length === 0) return null;
    const r = rng();
    let acc = 0;
    for (const slice of slices) {
      acc += slice.probability;
      if (r <= acc) return slice;
    }
    return slices[slices.length - 1];
  }

  /** 根据转盘当前旋转角度（弧度），求出 12 点钟指针正下方的扇区 */
  getSliceAtPointer(slices: ResolvedSlice[], rotationRad: number): ResolvedSlice | null {
    if (slices.length === 0) return null;
    const twoPi = Math.PI * 2;
    // Canvas 中 0 弧度在 3 点钟方向；12 点钟方向是 -π/2（即 3π/2）
    const pointerInWheel = (((-Math.PI / 2 - rotationRad) % twoPi) + twoPi) % twoPi;
    for (const slice of slices) {
      if (pointerInWheel >= slice.startAngle && pointerInWheel < slice.endAngle) {
        return slice;
      }
    }
    return slices[slices.length - 1];
  }

  /**
   * 计算抽完当前盘后，目录中应该高亮推荐的“下一个转盘 ID”
   * 优先级：1. 抽中选项的 jumpToWheelId -> 2. 转盘的 defaultNextWheelId -> 3. 下一个非支线转盘
   */
  resolveNextWheelId(
    project: SpinProject,
    currentWheel: WheelConfig,
    pickedSlice: ResolvedSlice | null
  ): string | null {
    if (pickedSlice?.jumpToWheelId) {
      const target = project.wheels.find((w) => w.id === pickedSlice.jumpToWheelId);
      if (target) return target.id;
    }

    if (currentWheel.defaultNextWheelId) {
      const target = project.wheels.find((w) => w.id === currentWheel.defaultNextWheelId);
      if (target) return target.id;
    }

    const idx = project.wheels.findIndex((w) => w.id === currentWheel.id);
    if (idx < 0) return null;

    for (let i = idx + 1; i < project.wheels.length; i++) {
      if (!project.wheels[i].isBranchOnly) {
        return project.wheels[i].id;
      }
    }
    return null;
  }

  private buildTextCandidates(wheel: WheelConfig, context: SpinContext): CandidateSlice[] {
    const items = wheel.items ?? [];
    const n = items.length;
    return items.map((item, i) => {
      let baseWeight = item.weight ?? 1;
      if (item.weightExpr && item.weightExpr.trim()) {
        baseWeight = this.evaluator.evaluateNumber(
          item.weightExpr,
          {
            variables: context.variables,
            locals: { i, n, x: typeof item.value === 'number' ? item.value : i },
          },
          0
        );
      }

      const resolvedValue = item.value !== undefined ? item.value : item.label;
      return {
        id: item.id,
        label: item.label,
        value: resolvedValue,
        rawValueLabel: resolveTextItemRawValueLabel(item.label, resolvedValue),
        weight: baseWeight,
        color: item.color,
        tags: item.tags ?? [],
        multiplier: item.multiplier ?? 1,
        jumpToWheelId: item.jumpToWheelId,
      };
    });
  }

  /** 枚举指定转盘的全部基础选项目录（供前置盘分列乘数编辑器列举候选值） */
  getWheelOptionCatalog(
    wheel: WheelConfig,
    context?: SpinContext
  ): Array<{
    id: string;
    label: string;
    value: string | number;
    rawValueLabel?: string;
  }> {
    if (wheel.mode === 'numeric') {
      const spec = wheel.numeric;
      if (!spec) return [];
      const values = this.generateNumericValues(spec, context);
      return values.map((val) => {
        const display = resolveNumericSliceDisplay(val, spec);
        return {
          id: `${wheel.id}_num_${val}`,
          label: display.label,
          value: val,
          rawValueLabel: display.rawValueLabel,
        };
      });
    }

    return (wheel.items ?? []).map((item) => {
      const resolvedValue = item.value !== undefined ? item.value : item.label;
      return {
        id: item.id,
        label: item.label,
        value: resolvedValue,
        rawValueLabel: resolveTextItemRawValueLabel(item.label, resolvedValue),
      };
    });
  }

  private generateNumericValues(
    spec: NumericWheelSpec,
    context?: SpinContext,
    startDelta = 0,
    endDelta = 0
  ): number[] {
    const vars = context?.variables ?? {};
    const baseStart =
      spec.startExpr && spec.startExpr.trim()
        ? this.evaluator.evaluateNumber(spec.startExpr, { variables: vars }, spec.start)
        : spec.start;
    const baseEnd =
      spec.endExpr && spec.endExpr.trim()
        ? this.evaluator.evaluateNumber(spec.endExpr, { variables: vars }, spec.end)
        : spec.end;
    const start = baseStart + startDelta;
    const end = baseEnd + endDelta;
    const step = Math.max(0.0001, Math.abs(spec.step || 1));

    const values: number[] = [];
    if (start <= end) {
      for (let v = start; v <= end + 1e-9 && values.length < MAX_NUMERIC_SLICES; v += step) {
        values.push(Number(v.toFixed(4)));
      }
    } else {
      for (let v = start; v >= end - 1e-9 && values.length < MAX_NUMERIC_SLICES; v -= step) {
        values.push(Number(v.toFixed(4)));
      }
    }
    return values;
  }

  private collectNumericDistributionDelta(
    wheel: WheelConfig,
    project: SpinProject,
    context: SpinContext
  ): Required<NumericDistributionDelta> {
    const total: Required<NumericDistributionDelta> = {
      startDelta: 0,
      endDelta: 0,
      centerDelta: 0,
      spreadDelta: 0,
      steepnessDelta: 0,
    };

    for (const rule of wheel.sourceColumnRules ?? []) {
      if (rule.scope !== 'wheel' || rule.sourceWheelId === wheel.id) continue;
      const sourceWheel = project.wheels.find((w) => w.id === rule.sourceWheelId);
      const matched = findMatchedColumnForRule(rule, sourceWheel, context);
      const delta = matched?.distributionDelta;
      if (!delta) continue;

      if (Number.isFinite(delta.startDelta)) total.startDelta += delta.startDelta!;
      if (Number.isFinite(delta.endDelta)) total.endDelta += delta.endDelta!;
      if (Number.isFinite(delta.centerDelta)) total.centerDelta += delta.centerDelta!;
      if (Number.isFinite(delta.spreadDelta)) total.spreadDelta += delta.spreadDelta!;
      if (Number.isFinite(delta.steepnessDelta)) total.steepnessDelta += delta.steepnessDelta!;
    }

    return total;
  }

  private buildNumericCandidates(
    wheel: WheelConfig,
    project: SpinProject,
    context: SpinContext
  ): CandidateSlice[] {
    const spec = wheel.numeric;
    if (!spec) return [];

    const delta = this.collectNumericDistributionDelta(wheel, project, context);
    const values = this.generateNumericValues(
      spec,
      context,
      delta.startDelta,
      delta.endDelta
    );
    if (values.length === 0) return [];

    const effectiveDist: DistributionConfig = {
      ...(wheel.distribution ?? { type: 'uniform' }),
    };
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    const span = Math.max(1e-6, maxVal - minVal);

    if (effectiveDist.type === 'normal') {
      if (delta.centerDelta !== 0) {
        let baseCenter = effectiveDist.center ?? (minVal + maxVal) / 2;
        if (effectiveDist.centerExpr && effectiveDist.centerExpr.trim()) {
          const evaluated = this.evaluator.evaluateNumber(
            effectiveDist.centerExpr,
            { variables: context.variables },
            baseCenter
          );
          if (Number.isFinite(evaluated)) {
            baseCenter = evaluated;
          }
        }
        effectiveDist.center = baseCenter + delta.centerDelta;
        effectiveDist.centerExpr = undefined;
      }

      if (delta.spreadDelta !== 0) {
        const baseSpread = effectiveDist.spread ?? span * 0.22;
        effectiveDist.spread = Math.max(0.1, baseSpread + delta.spreadDelta);
      }
    } else if (
      (effectiveDist.type === 'decay' || effectiveDist.type === 'u-shape') &&
      delta.steepnessDelta !== 0
    ) {
      const baseSteepness = effectiveDist.steepness ?? 2.5;
      effectiveDist.steepness = baseSteepness + delta.steepnessDelta;
    }

    const strategy = this.distributions.get(effectiveDist.type);
    const weights = strategy.computeWeights(
      values,
      effectiveDist,
      context,
      this.evaluator
    );

    return values.map((val, idx) => {
      const display = resolveNumericSliceDisplay(val, spec);
      return {
        id: `${wheel.id}_num_${val}`,
        label: display.label,
        value: val,
        rawValueLabel: display.rawValueLabel,
        weight: weights[idx] ?? 0,
        tags: [],
        multiplier: 1,
      };
    });
  }

  private collectReferencedVars(wheel: WheelConfig, project: SpinProject): string[] {
    const vars = new Set<string>();
    const addFrom = (expr?: string) => {
      for (const v of this.evaluator.extractReferencedVars(expr)) {
        vars.add(v);
      }
    };

    if (wheel.mode === 'text') {
      for (const item of wheel.items ?? []) {
        addFrom(item.weightExpr);
      }
    } else {
      addFrom(wheel.numeric?.startExpr);
      addFrom(wheel.numeric?.endExpr);
      addFrom(wheel.distribution?.centerExpr);
      addFrom(wheel.distribution?.formula);
    }

    for (const rule of [...(project.globalTagRules ?? []), ...(wheel.tagRules ?? [])]) {
      addFrom(rule.whenExpr);
    }

    for (const rule of wheel.sourceColumnRules ?? []) {
      const sourceWheel = project.wheels.find((w) => w.id === rule.sourceWheelId);
      if (sourceWheel?.name.trim()) {
        vars.add(sourceWheel.name);
      }
    }

    return Array.from(vars);
  }
}

export const defaultWheelEngine = new WheelEngine();
