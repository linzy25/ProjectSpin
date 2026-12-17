# ProjectSpin · 联动转盘

[![Deploy to GitHub Pages](https://github.com/linzy25/ProjectSpin/actions/workflows/deploy.yml/badge.svg)](https://github.com/linzy25/ProjectSpin/actions/workflows/deploy.yml)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)
![Vite 6](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

面向短视频创作与高自由度随机模拟的**智能联动转盘工作台**。与传统独立静态转盘不同，ProjectSpin 让每个转盘都能读取前面已抽出的全部结果，自动隐藏不合理选项、实时平移概率分布曲线，并按结果智能跳转到对应支线。

---

## 在线体验

👉 **[点击立即体验（GitHub Pages）](https://linzy25.github.io/ProjectSpin/)**

> 首次在仓库 `Settings → Pages` 中将 **Build and deployment → Source** 设为 **GitHub Actions** 后，每次推送到 `main` 分支都会自动跑完测试并发布到此地址。

---

## 核心特性

- **跨盘因果联动**
  - 支持 `@转盘名` 动态表达式，可跨盘引用前置数值或文本结果。
  - 提供零代码的「前置盘分列乘数」可视化配置，支持多盘乘数**加加 / 乘加**叠加及标签/关键词规则。
  - 静态或动态算出权重 `<= 0` 的选项会自动从转盘上隐藏，告别手动重抽废项。
- **双模式与 5 种分布曲线**
  - **文本选项盘**：支持批量快写与「表面文字=背后数值」映射（如 `SSS（富可敌国）=7`、`3:30=210`），兼顾美观展示与数值计算。
  - **数字区间盘**：内置均匀、正态钟形、递增/递减稀有、两极分化 U 型、自定义函数 `f(x)`，支持动态上下限公式以及单值/区间文字标注。
- **智能支线与全自动连抽**
  - 按抽中结果自动跳转到支线转盘或跳过不相关分支（如单亲家庭跳过父亲学历、0 朋友跳过挚友关系等）。
  - 支持一键「**全自动**」托管连抽、Canvas 2D 物理减速绘制、Web Audio 机械拨片/马林巴音效、中文女声语音播报，以及适合短视频录屏的 **9:16 竖屏 / 宽屏** 一键切换。
- **可视化编辑器与 JSON 分享**
  - 编辑时通过纯 SVG 实时预览概率柱状与包络曲线，支持一键模拟前置盘结果观察扇区变化。
  - 支持整套规则 JSON 一键导出/导入，内置套盘通过 `presetRevision` 支持无感热更新与一键重置。

---

## 内置套盘预设

| 套盘名称 | 规模 | 特点与包含内容 |
| :--- | :--- | :--- |
| **随机高中人生（深度联动版）**（默认） | 8 大分区 · 94 盘 | 贯穿 `@学籍` 全链路地域风土与教育生态联动、家庭与天赋属性、3+1+2 选科与成绩传递、作息/校园生活、一二三模与高考冲刺，以及 600+ 高分院校（清北/华五/39 所 985）与省份真实干涉；可独立导入文件见 [`presets/随机高中人生（深度联动版）.json`](presets/随机高中人生（深度联动版）.json) |
| **随机人生档案（联动版）** | 8 盘轻量示例 | 结构精简，适合快速体验跨盘变量联动、条件隐藏与动态分布的核心机制 |

---

## 本地运行与构建

环境要求：**Node.js 20+**（推荐 Node.js 22）

```bash
# 1. 克隆仓库
git clone https://github.com/linzy25/ProjectSpin.git
cd ProjectSpin

# 2. 安装依赖
npm install

# 3. 启动本地开发服务器
npm run dev

# 4. 运行全部单元测试
npm test

# 5. 构建生产版本并本地预览
npm run build
npm run preview
```

---

## 文档导航

- 📘 **[GUIDE.md](GUIDE.md)**：上手操作、全自动连抽技巧、「随机高中人生」联动详解、编辑器教程与表达式函数速查表
- 🧱 **[ARCHITECTURE.md](ARCHITECTURE.md)**：核心逻辑与界面解耦的分层目录结构、`WheelEngine` 处理管道与二次开发扩展接口

---

## 技术栈

- **前端框架**：React 19 + TypeScript 5.8
- **构建与测试**：Vite 6 + Vitest 3
- **图标与界面**：lucide-react + Canvas 2D + 纯 SVG 概率预览
- **音频与播报**：Web Audio API + Web Speech Synthesis API

---

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
