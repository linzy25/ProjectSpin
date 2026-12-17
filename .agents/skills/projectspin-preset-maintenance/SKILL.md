---
name: projectspin-preset-maintenance
description: >-
  Use when modifying, adding, or debugging built-in spin wheel presets in ProjectSpin
  (such as src/presets/highSchoolLifePreset.ts or lifeProfilePreset.ts), or when linking
  regional, numeric, or conditional wheel rules so cached browser state never masks updates
  and causal chains remain complete.
---

# ProjectSpin 内置套盘维护与防坑规范

每次修改或扩展 `src/presets/` 下的内置套盘时，必须严格走完以下四道检查与同步步骤，防止出现“代码改了但浏览器看不到”或“只改了一半因果链”的问题。

## 1. 必改缓存修订号（防止旧 `localStorage` 缓存遮蔽更新）

ProjectSpin 启动时通过 `resolveInitialProject`（见 [StorageAdapter.ts](../../../src/store/StorageAdapter.ts)）对比本地缓存与内置常量的 `presetRevision`：
- **凡修改任意内置预设**（增删转盘、调整权重/公式、`sourceColumnRules`、数值范围或描述），**必须将对应预设的 `presetRevision` 加 1**（如 `presetRevision: 2` → `3`）。
- 仅当用户的 `projectspin:preset_dirty:v1` 未标记为自定义修改时，网页加载后会自动无感升级至新 `presetRevision`；若用户手工编辑过当前套盘，则保留其副本并在预设抽屉高亮「更新至 v{rev}」。
- 在验证回复中务必核查 `presets/*.json` 与内置常量的 `presetRevision` 完全一致。

## 2. 因果链完整性审计（禁止断点）

新增或调整任何维度的联动（如 `@学籍` 地区、`@高中学校水平`、前序成绩）时，必须顺着流程逐环排查所有上下游转盘，确保不遗漏任何环节：

| 因果链路 | 必须同时检查的转盘 |
| :--- | :--- |
| **地域风土与教育生态** | `学籍` → `成长所在地` → `身高`/`体重` → `家庭背景`/`经济水平` → `情绪特点1`/`行为习惯1`/`社交特点` → `学校管理模式`/`是否住校` → `选科方向` → `到校时间`/`是否有晚自习`/`放学时间` → `校运会`/`文艺活动` → `高二最高分数`/`高考分数`/`录取院校省份`/`是否复读` |
| **选科与成绩衔接** | 9 科 `选科前*` → `选科方向`（物理 vs 历史指数敏感）→ `选科组合`（按方向隐藏另一半 + **必须**按 `化学`/`生物`/`地理`/`政治` 四门再选科选科前成绩加权）→ `选科后*` → `高二最高分数` |
| **作息时间闭环** | `学校管理模式` + `学籍`(时差) → `学校规定到校时间`（6:00–8:00）→ `自己起床时间`（自动隐藏 `x >= @学校规定到校时间`）；`学校管理模式` + `学校水平` + `学籍` + `是否住校` → `是否有晚自习` → `放学时间`（无晚自习 16:00–19:00 / 有晚自习 21:00–23:00）→ `一般入睡时间`（`max(1260, @放学时间)`） |
| **高考录取分层** | `高考分数` + `选科方向` + `学籍` → `录取院校`（600+ 具名 985/国科大/港三/211 分层与 ~1% 捡漏；600- 切换本专科层次）→ `录取院校所在省份`（具名高校真实锁省 + 660+ 屏蔽无 985 省区）→ `录取到的专业类别` → `是否选择复读` |

## 3. 引擎规则防坑清单

1. **多条 `sourceColumnRules` 文本盘必须设 `columnRuleStackMode: 'multiplicative'` 且保留交叉保底**：
   `ModifierPipeline` 默认 `'additive'` 为 `1 + Σ(factor - 1)`，若多条规则同时命中 `< 0.5` 的降权乘数，相加后可能跌破 `0` 导致合法选项意外被隐藏；若一条规则使用 `defaultMultiplier: 0` 做精准锁省/筛选（如 `录取院校 → 录取院校所在省份`），另一条并行规则（如 `高考分数 → 录取院校所在省份`）必须对全部可达目标项保留 `> 0` 保底乘数（例如 `>= 0.01`），防止交叉组合归零导致空盘。
2. **同一条 `SourceColumnRule` 内部列值禁止重叠**：
   编辑器按列互斥分组；任何省份或选项值在同一条规则内只能出现于一个 `col.values` 中。
3. **`col.values` 必须匹配源盘选项的 `value`**：
   若源盘选项设置了背后数字（如 7 档 `SSS=7..E=1`、学历 `1..7`、学校水平 `5..1`、成绩数字盘 `300..700`），`col.values` 必须填数字值而非显示文字。
4. **单条表达式长度 `< 500` 字符且兼容空上下文**：
   `ExpressionEvaluator` 对未抽 `@变量` 返回 `""`（转数字为 `0`）。所有 `weightExpr`/`startExpr`/`endExpr`/`centerExpr` 必须用 `@变量 > 0 ? ... : 回退值` 或 `@变量 == ""` 兜底，保证任何一盘单抽时 `isEmpty === false`。
5. **数字盘动态上下限与偏移联动**：
   `WheelEngine.buildNumericCandidates` 支持 `startExpr`、`endExpr` 与 `centerExpr` 同时存在，且 `distributionDelta.centerDelta` 会在求完 `centerExpr` 后安全叠加；新增区间时务必同步补齐 `valueLabels`。

## 4. 交付闭环验证流程

每次修改内置预设后，按顺序执行以下 4 步并全部观察通过：
1. 修改 `src/presets/*.ts` 并递增 `presetRevision`。
2. 通过 Vite SSR 脚本重新导出对应 `presets/*.json` 文件（保证字节级同步与 `importProjectFromJson` 无报错）。
3. 在 `src/presets/__tests__/` 中补充/更新测试用例，至少验证：
   - 转盘总数、ID/名称合规与表达式长度；
   - 全部 `sourceColumnRules` 列值匹配且无列间重叠；
   - 空上下文全盘非空；
   - 本次新增的因果链/地域/隐藏行为与 `resolveInitialProject` 升级行为。
4. 执行验证命令，确认全部通过且无类型错误：
   ```bash
   npm test
   npm run build
   ```
