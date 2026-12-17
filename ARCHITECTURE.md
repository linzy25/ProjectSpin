# ProjectSpin 架构说明（面向二次开发与扩展）

本项目采用**核心逻辑与界面完全解耦**的分层面向对象架构，避免功能越加越乱。所有核心算力（公式求值、分布曲线、乘数管道、表面文字/背后数字格式化与下一盘推荐）全部沉淀在零 React 依赖的 `src/core/` 层，界面层只负责渲染与交互。

## 目录结构

```text
presets/
└── 随机高中人生（深度联动版）.json  # 可独立分发与导入的 94 盘高中人生 JSON 套盘（含 presetRevision: 3）

.agents/skills/
└── projectspin-preset-maintenance/      # 内置套盘维护与防坑规范 Skill（presetRevision + 因果链审计）

src/
├── core/                                # 【纯业务逻辑层】零 React 依赖，可独立单测
│   ├── types.ts                         # 全项目统一数据接口（支持分列乘数、数值文字标注、tags 等）
│   ├── autoPlay.ts                      # 纯函数全自动托管状态机（起转 -> 等语音 -> 目录过渡/直切 -> 完结）
│   ├── valueFormat.ts                   # 表面文字·背后数字映射与格式化工具（valueLabels / rangeLabels）
│   ├── i18n/                            # 多语言隔离层（ILocaleDictionary / zh-CN）
│   ├── expression/                      # 安全表达式与 @变量求值器（ExpressionEvaluator）
│   ├── distributions/                   # 概率曲线策略层（IDistributionStrategy / DistributionRegistry）
│   ├── modifiers/                       # 权重修改器管道（IWeightModifier / ModifierPipeline）
│   ├── palette.ts                       # 转盘配色方案
│   ├── WheelEngine.ts                   # 核心引擎：生成候选 -> 偏移参数 -> 算分布 -> 走乘数管道 -> 滤<=0 -> 算跳转
│   └── __tests__/
│       ├── WheelEngine.test.ts          # 核心引擎与联动规则单元测试
│       └── autoPlay.test.ts             # 全自动托管状态机单元测试
├── store/
│   └── StorageAdapter.ts                # 存储适配器接口、JSON 导入/导出与 resolveInitialProject 自动升级逻辑
├── presets/
│   ├── index.ts                         # 内置预设注册中心（BUILTIN_PRESETS / DEFAULT_PRESET / clonePreset）
│   ├── highSchoolLifePreset.ts          # 默认内置套盘「随机高中人生（深度联动版）」（8 分区 94 盘）
│   ├── lifeProfilePreset.ts             # 示例套盘「随机人生档案（联动版）」（8 盘）
│   └── __tests__/highSchoolLifePreset.test.ts  # 94 盘数据完整性、高分院校省份联动与自动升级测试
└── ui/                                  # 【纯界面渲染层】只消费 WheelEngine 算好的结果
    ├── WheelCanvas.tsx                  # Canvas 2D 绘制、物理减速、高亮与悬停提示
    ├── HistoryStrip.tsx                 # 常驻「已抽结果」横向滚动展示条（自动右滚显示最新记录）
    ├── WheelListView.tsx                # 目录列表（分区标题、快速搜索、增删改复制排序、内置预设切换抽屉）
    ├── ProbabilityDrawer.tsx            # 实时概率与联动详情检查抽屉（展示背后数值标注）
    ├── SettingsDrawer.tsx               # 偏好设置抽屉（音效、女声播报、全自动点击/目录过渡/速度与停顿节奏、历史条）
    ├── sound.ts                         # Web Audio 机械拨片/马林巴提示音 + SpeechSynthesis 中文女声播报
    └── editor/                          # 【可视化转盘编辑器】
        ├── WheelEditorDrawer.tsx        # 编辑器抽屉容器（统一调用 WheelEngine 算预览与模拟前置变量）
        ├── TextWheelEditor.tsx          # 文本盘双模式（批量快写含「名称=数值」/ 逐项精调 + 跳转设置）
        ├── NumericWheelEditor.tsx       # 数字盘（区间 + 5 种分布 + 动态上下限 + 单值/区间文字标注）
        ├── SourceColumnRulesEditor.tsx  # 前置盘分列乘数编辑器（拖拽/区间归类、分布参数 ±、加加/乘加、模拟预览）
        ├── DistributionPreviewChart.tsx # 纯 SVG 实时概率柱状与包络预览小图
        ├── VariableChipBar.tsx          # 公用 @前置变量 快捷插入条
        └── textBatchParser.ts           # 批量文本解析器 & 预设曲线转公式工具
```

## 引擎核心处理管道

`WheelEngine.resolveWheel(wheel, project, context)` 按以下顺序计算可渲染扇区：
1. **构建候选集**：
   - `mode: 'text'`：逐项计算静态 `weight` 或动态 `weightExpr`（支持 `@变量名`、`x`、`i`、`n`），并保留可选背后数值 `value`。
   - `mode: 'numeric'`：汇总前置盘 `SourceColumnRule` 的 `distributionDelta`（`startDelta` / `endDelta` / `centerDelta` / `spreadDelta` / `steepnessDelta`）后生成区间序列，交由对应 `IDistributionStrategy` 计算权重，并通过 `resolveNumericSliceDisplay` 绑定 `valueLabels` / `rangeLabels` 表面文字标注。
2. **权重修改器管道 (`ModifierPipeline`)**：
   - `ItemMultiplierModifier`：应用单个选项自带 `multiplier`。
   - `TagRuleMultiplierModifier`：应用全局/局部标签与关键词乘数规则（`whenExpr` + `matchTags` + `matchKeywords`）。
   - `SourceColumnMultiplierModifier`：匹配前置盘已抽结果所属列，按 `选项覆盖 (itemMultipliers) > 数字区间 (numericRanges) > 列默认乘数 (defaultMultiplier)` 得出倍率，再按 `columnRuleStackMode`（`'additive'` 加加或 `'multiplicative'` 乘加）汇总。
3. **自动隐藏与归一化**：过滤所有 `weight <= 0` 或非有限值的选项，计算 `hiddenCount`，对其余扇区归一化概率与弧度。
4. **下一盘推荐 (`resolveNextWheelId`)**：按 `抽中项 jumpToWheelId` → `转盘 defaultNextWheelId` → `下一个非 isBranchOnly 主线转盘` 推荐下一盘。

## 预留的核心扩展接口

### 1. 新增语言（例如英文 `en-US`）
在 `src/core/i18n/` 下新建语言文件实现 `ILocaleDictionary` 接口（见 `src/core/i18n/types.ts`），并在 `src/core/i18n/index.ts` 中调用 `i18n.registerLocale('en-US', enUS)` 即可。

### 2. 新增数学/业务函数
调用 `defaultWheelEngine.evaluator.registerFunction('myFunc', (a, b) => ...)` 即可在任意公式里使用（注意 `ExpressionEvaluator` 限制单条表达式不超过 500 字符）。

### 3. 新增概率分布曲线
实现 `IDistributionStrategy` 接口（`src/core/distributions/IDistributionStrategy.ts`），并在 `DistributionRegistry` 中调用 `register(new YourStrategy())`。

### 4. 新增权重修改器机制（如抽卡保底、冷却 N 轮）
新建类实现 `IWeightModifier`（`src/core/modifiers/IWeightModifier.ts`），然后通过 `engine.pipeline.register(...)` 挂载即可。

### 5. 更换存储方式（例如云端同步 / IndexedDB）
实现 `IStorageAdapter` 接口（`src/store/StorageAdapter.ts`）替换 `LocalStorageAdapter` 即可。

### 6. 新增或更新内置套盘预设
在 `src/presets/` 下导出新的 `SpinProject` 对象（含 `presetRevision` 修订号），并将其加入 `src/presets/index.ts` 的 `BUILTIN_PRESETS` 数组中，目录页的「切换内置套盘」抽屉会自动识别并支持一键切换与重置。后续每次调整内置预设，递增 `presetRevision` 并重新导出 `presets/*.json`，未手工修改过该预设的客户端会自动无感更新。
维护细节规范见 [.agents/skills/projectspin-preset-maintenance/SKILL.md](.agents/skills/projectspin-preset-maintenance/SKILL.md)。
