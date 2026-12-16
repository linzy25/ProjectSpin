# ProjectSpin 架构说明（面向二次开发与扩展）

本项目采用**核心逻辑与界面完全解耦**的分层面向对象架构，避免功能越加越乱变成“陈年屎山”。你可以直接按模块定位和扩展任何功能。

## 目录结构

```text
src/
├── core/                         # 【纯业务逻辑层】零 React 依赖，可独立单测
│   ├── types.ts                  # 全项目统一数据接口（已预留 tags / multiplier / tagRules）
│   ├── i18n/                     # 多语言隔离层（ILocaleDictionary）
│   ├── expression/               # 安全表达式与 @变量求值器（ExpressionEvaluator）
│   ├── distributions/            # 概率曲线策略层（策略模式 IDistributionStrategy）
│   ├── modifiers/                # 权重修改器管道（管道模式 IWeightModifier）
│   ├── palette.ts                # 转盘配色方案
│   └── WheelEngine.ts            # 核心引擎主类：算分布 -> 走乘数管道 -> 滤 <=0 -> 算跳转
├── store/
│   └── StorageAdapter.ts         # 存储适配器接口（IStorageAdapter）与 JSON 导入/导出
├── presets/
│   └── lifeProfilePreset.ts      # 内置示例套盘「随机人生档案（联动版）」
└── ui/                           # 【纯界面渲染层】只消费 WheelEngine 算好的结果
    ├── WheelCanvas.tsx           # Canvas 2D 绘制、物理减速、停转高亮
    ├── HistoryStrip.tsx          # 前端常驻「过去转盘结果」展示条
    ├── WheelListView.tsx         # 目录列表（增删改复制排序 + 推荐下一盘高亮）
    ├── ProbabilityDrawer.tsx     # 实时概率分布检查面板
    ├── sound.ts                  # Web Audio 轻量拨片音效
    └── editor/                   # 【可视化转盘编辑器】
        ├── WheelEditorDrawer.tsx        # 编辑器抽屉容器（统一调用 WheelEngine 算预览）
        ├── TextWheelEditor.tsx          # 文本盘双模式（批量快写 / 逐项精调 + 跳转设置）
        ├── NumericWheelEditor.tsx       # 数字盘（区间 + 5种分布曲线 + 自定义公式 f(x)）
        ├── DistributionPreviewChart.tsx # 纯 SVG 实时概率柱状与包络预览小图
        ├── VariableChipBar.tsx          # 公用 @前置变量 快捷插入条
        └── textBatchParser.ts           # 批量文本解析器 & 预设曲线转公式工具
```

## 预留的核心扩展接口（如何无痛加新功能）

### 1. 新增语言（例如英文 `en-US`）
在 `src/core/i18n/` 下新建 `en-US.ts` 实现 `ILocaleDictionary` 接口，然后在 `src/core/i18n/index.ts` 中调用 `i18n.registerLocale('en-US', enUS)` 即可，无需改动任何 UI 文件。

### 2. 新增数学/业务函数（例如 `gauss()` 或自定义函数）
调用 `defaultWheelEngine.evaluator.registerFunction('myFunc', (a, b) => ...)` 即可在任意公式里使用。

### 3. 新增概率分布曲线（例如手绘曲线、分段阶梯曲线）
实现 `IDistributionStrategy` 接口（`src/core/distributions/IDistributionStrategy.ts`），并在 `DistributionRegistry` 中调用 `register(new YourStrategy())`。

### 4. Phase 2 扩展：关键词多分类与拖拽进乘数区
底层已经完整预留：
- 每个 `WheelItem` 已自带 `tags?: string[]` 和 `multiplier?: number`；
- `SpinProject` 和 `WheelConfig` 已自带 `tagRules?: TagMultiplierRule[]`；
- `TagRuleMultiplierModifier` 已经挂载在 `WheelEngine.pipeline` 中并经过单元测试验证；
- 如果未来还需要“抽卡保底”“冷却 N 轮”等机制，只需新建一个类实现 `IWeightModifier` 并 `engine.pipeline.register(...)`，零改动旧代码！

### 5. 更换存储方式（例如云端同步）
实现 `IStorageAdapter` 接口替换 `LocalStorageAdapter` 即可。
