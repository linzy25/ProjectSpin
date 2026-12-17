/**
 * 核心数据模型定义（纯 TypeScript，不依赖任何前端框架）
 *
 * 设计原则：
 * 1. 所有 Phase 2 扩展能力（多分类标签 tags、乘数区 multiplier、标签联动规则 tagRules）
 *    均已在数据结构中预留干净字段，后续迭代无需破坏性重构。
 * 2. 所有文本与数值转盘统一输出 ResolvedSlice，界面层只需消费标准化结果。
 */

/** 转盘模式：文本选项盘 | 数字区间盘 */
export type WheelMode = 'text' | 'numeric';

/** 预设概率分布类型（对应策略模式中的不同实现类） */
export type DistributionType =
  | 'uniform'   // 均匀分布
  | 'normal'    // 正态（钟形）分布
  | 'decay'     // 递增/递减稀有（指数衰减）
  | 'u-shape'   // 两极分化（U 型）
  | 'custom';   // 自定义数学函数 f(x)

/** 单个转盘选项配置 */
export interface WheelItem {
  id: string;
  /** 显示在扇区上的文字 */
  label: string;
  /** 实际参与后续公式计算的值（缺省时等于 label，或自动转为数字） */
  value?: string | number;
  /** 静态基础权重（默认 1） */
  weight?: number;
  /**
   * 动态权重表达式（优先级高于静态 weight）
   * 示例：`in(@学籍, "北京", "上海") ? 0 : 1`
   * 规则：最终计算结果 <= 0 时，该选项自动隐藏不显示！
   */
  weightExpr?: string;
  /** 可选自定义扇区颜色 */
  color?: string;
  /** 抽中此项后，强制推荐跳转的目标转盘 ID（用于跨区/分支跳转） */
  jumpToWheelId?: string;

  // ====== Phase 2 预留扩展字段 ======
  /** 多分类标签（一个选项可同时属于多个分类，用于后续关键词分类与乘数区） */
  tags?: string[];
  /** 选项所属乘数区倍率（默认 1；设为 0 即进入隐藏区，设为 2 即双倍区） */
  multiplier?: number;
}

/** 数值区间文字标注（将区间内的数字显示为指定文字） */
export interface NumericRangeLabel {
  id: string;
  min: number;
  max: number;
  label: string;
}

/** 数字区间转盘参数 */
export interface NumericWheelSpec {
  /** 起始值（静态） */
  start: number;
  /** 结束值（静态） */
  end: number;
  /** 步长（例如 1 或 5） */
  step: number;
  /** 动态起始值表达式（可选，如 `@基础值 - 10`） */
  startExpr?: string;
  /** 动态结束值表达式（可选，如 `@上限`） */
  endExpr?: string;
  /** 显示单位后缀（例如 `cm`、`kg`） */
  unit?: string;
  /** 单值文字标注映射（键为规范化数字字符串如 `"65"`，值为表面展示文字如 `"中等体重"`） */
  valueLabels?: Record<string, string>;
  /** 区间文字标注列表（单值标注优先级高于区间标注；多区间重叠时取后者） */
  rangeLabels?: NumericRangeLabel[];
}

/** 概率分布配置（用于数字盘的预设曲线或自定义函数） */
export interface DistributionConfig {
  type: DistributionType;
  /** 正态曲线中心位置（静态） */
  center?: number;
  /** 正态曲线动态中心表达式（例如 `@性别 == "男" ? 175 : 163` 或 `@身高 - 105`） */
  centerExpr?: string;
  /** 正态曲线标准差/展宽（越大越平缓） */
  spread?: number;
  /** 衰减/U 型曲线陡峭度（默认 2） */
  steepness?: number;
  /** 衰减方向：'desc' = 越大越稀有；'asc' = 越小越稀有 */
  direction?: 'desc' | 'asc';
  /** 自定义数学公式（type === 'custom' 时使用，可使用 x, i, n 及 @变量） */
  formula?: string;
}

/**
 * Phase 2 预留：标签/关键词乘数区规则
 * 例如：当 `@天气 == "下雨"` 时，把带 `#火系` 标签或含关键词的选项乘以 0.2（或 0 直接隐藏）
 */
export interface TagMultiplierRule {
  id: string;
  name: string;
  /** 触发条件表达式（为空表示常驻生效） */
  whenExpr?: string;
  /** 匹配的目标标签（命中任意一个即生效） */
  matchTags?: string[];
  /** 匹配的关键词（选项标题包含任意关键词即生效） */
  matchKeywords?: string[];
  /** 乘数倍率（0 = 隐藏区，0.5 = 削弱区，2 = 强化区...） */
  multiplier: number;
}

/** 多规则叠加方式：加加（默认，增量相加） | 乘加（连乘） */
export type MultiplierStackMode = 'additive' | 'multiplicative';

/** 数字区间乘数规则（用于将某一数值区间统一乘以指定倍率） */
export interface NumericRangeMultiplier {
  id: string;
  min: number;
  max: number;
  multiplier: number;
}

/** 数字盘分布参数偏移量（命中该列时，在基础分布参数上做加减叠加） */
export interface NumericDistributionDelta {
  /** 起始值偏移（±） */
  startDelta?: number;
  /** 结束值偏移（±） */
  endDelta?: number;
  /** 正态分布峰值中心偏移（±） */
  centerDelta?: number;
  /** 正态分布宽度（标准差）偏移（±） */
  spreadDelta?: number;
  /** 衰减 / U型 曲线陡峭度偏移（±） */
  steepnessDelta?: number;
}

/** 前置转盘结果的单个分组列（列内选项命中时触发相应乘数） */
export interface SourceResultColumn {
  id: string;
  name: string;
  /** 归入该列的前置转盘结果值/标签列表 */
  values: Array<string | number>;
  /** 命中该列时的默认效果乘数 */
  defaultMultiplier: number;
  /** 针对当前转盘特定选项 ID 的独立效果乘数（文本盘选项 ID 或数字盘 `${wheelId}_num_${val}`） */
  itemMultipliers?: Record<string, number>;
  /** 针对数字区间盘的区间效果乘数 */
  numericRanges?: NumericRangeMultiplier[];
  /** 针对数字盘分布参数的加减偏移（如峰值中心 ±5、起始/结束值 ±10 等） */
  distributionDelta?: NumericDistributionDelta;
}

/** 基于某一前置转盘结果的分列乘数规则（可作用于整个转盘或单个选项） */
export interface SourceColumnRule {
  id: string;
  sourceWheelId: string;
  scope: 'wheel' | 'item';
  targetItemId?: string;
  columns: SourceResultColumn[];
}

/** 单个转盘完整配置 */
export interface WheelConfig {
  id: string;
  /** 转盘名称（同时作为后续转盘可引用的 `@转盘名` 变量名） */
  name: string;
  /** 分区名称（用于在目录中标识不同转盘区，例如「基础档案」「隐藏支线」） */
  zone?: string;
  /** 简要说明（可选，展示在规则提示或目录副标题） */
  description?: string;
  mode: WheelMode;
  /** 文本模式选项列表 */
  items?: WheelItem[];
  /** 数字模式生成参数 */
  numeric?: NumericWheelSpec;
  /** 概率分布策略配置（数字模式生效） */
  distribution?: DistributionConfig;
  /** 转完后的默认下一个转盘 ID（为空则按列表顺序推荐下一个） */
  defaultNextWheelId?: string;
  /** 仅当被前面显式跳转时才自动推荐（适合“隐藏支线”转盘） */
  isBranchOnly?: boolean;
  /** 局部标签乘数规则（Phase 2 预留） */
  tagRules?: TagMultiplierRule[];
  /** 前置转盘分列乘数规则列表 */
  sourceColumnRules?: SourceColumnRule[];
  /** 多条分列乘数规则叠加方式（默认 'additive' 加加） */
  columnRuleStackMode?: MultiplierStackMode;
}

/** 一整套联动转盘项目（可导出为 JSON 分享或存入 GitHub） */
export interface SpinProject {
  id: string;
  name: string;
  description?: string;
  schemaVersion: number;
  /** 内置预设修订号（用于无感自动更新本地未自定义的旧缓存） */
  presetRevision?: number;
  wheels: WheelConfig[];
  /** 全局标签乘数规则（Phase 2 预留） */
  globalTagRules?: TagMultiplierRule[];
}

/** 单次抽取的历史记录 */
export interface SpinRecord {
  wheelId: string;
  wheelName: string;
  sliceId: string;
  label: string;
  value: string | number;
  /** 当表面文字为数字的别名时，保留原始数字展示文本（如 `65kg`） */
  rawValueLabel?: string;
  color: string;
  timestamp: number;
}

/** 引擎运行时上下文（包含迄今为止所有前置转盘的结果） */
export interface SpinContext {
  records: SpinRecord[];
  /** 键值映射：`转盘名 -> 结果值` 以及 `转盘ID -> 结果值` */
  variables: Record<string, string | number>;
}

/** 引擎计算后的单个可渲染扇区（已归一化概率与弧度，且权重均 > 0） */
export interface ResolvedSlice {
  id: string;
  label: string;
  value: string | number;
  /** 当表面文字为数字的别名时，保留原始数字展示文本（如 `65kg`） */
  rawValueLabel?: string;
  weight: number;
  /** 归一化后的概率（0 ~ 1） */
  probability: number;
  /** 扇区起始弧度（0 ~ 2π） */
  startAngle: number;
  /** 扇区结束弧度（0 ~ 2π） */
  endAngle: number;
  color: string;
  tags: string[];
  jumpToWheelId?: string;
}

/** 引擎计算后的完整转盘快照 */
export interface ResolvedWheel {
  wheelId: string;
  slices: ResolvedSlice[];
  /** 原始候选项总数 */
  totalCandidates: number;
  /** 因权重 <= 0 被自动隐藏的选项数 */
  hiddenCount: number;
  /** 本转盘引用的前置变量名列表（用于在 UI 上提示联动来源） */
  referencedVars: string[];
  /** 是否存在有效可转扇区 */
  isEmpty: boolean;
}
