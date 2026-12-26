# 智碳园区微电网能耗监控大屏（GridPulse EMS）

> ClawHunt Order `#10890`（`#02096`）完整四部分交付仓库 · 场景：`Visual Coding · 数据看板 · 能耗管理 · 困难` · 唯一选题标识：`gridpulse-energy-ems`

## 项目概述

**GridPulse EMS** 是一套完全离线、零外部 CDN/字体依赖的工业零碳园区微电网能耗监控大屏与多维交叉分析系统。内置 **6 栋厂房 × 30 天 × 24 小时 = 4,320 条**确定性合成小时级电力、光伏、储能与碳排遥测数据，严格满足逐条能量守恒、整数分峰谷电费核算与国网碳排放因子规范。

### 核心能力一览
- **Round 1（全息微电网监控与多维交叉联动）**：
  - 顶部 5 项实时 KPI 汇总带（总用电负荷、光伏发电与自发自用率、电网净购电与储能放电、整数分分时峰谷电费、碳排放与绿电减碳量）；
  - 多维交叉筛选控制栏（时间范围 `7d / 14d / 30d / 单日` + 6 栋厂房筛选 + 峰/平/谷电价时段 + 一键重置）；
  - **总负荷与光伏自发自用/储能堆叠面积趋势图**（纯 SVG，日/时粒度切换、悬停 Tooltip、点击下钻）；
  - **微电网能量流向桑基图（Sankey）**（源端 3 节点 → 6 栋厂房 + 储能充电 + 余电上网 8 汇节点，实时守恒校验与节点反向联动）；
  - **6 栋建筑 × 24 小时能耗热力矩阵**（144 格可交互色块、峰谷平时段色带、越限标记与点击交叉筛选）；
  - **异常峰值越限告警列表与下钻详情**（严重/预警分级、一键定位下钻归因分析、已确认状态 `localStorage` 持久化）。
- **Round 2（运维决策增值能力）**：
  - **储能削峰填谷收益模拟器**：实时拖动储能容量（kWh）、最大充放功率（kW）、综合充放效率（%），按整数分峰谷套利公式即时重算可转移尖峰电量、模拟前后电费、30 天净节电额、年化收益与静态投资回收期，并配套前后电费结构对比图；
  - **当前筛选切片 CSV 报表一键导出**：带 UTF-8 BOM 防 Excel 乱码、实时预览导出行数、真实触发浏览器下载。

---

## 仓库目录结构（四部分齐全）

| 目录 / 文件 | 说明 |
| :--- | :--- |
| [`01_prompt/TASK.md`](./01_prompt/TASK.md) | 真实商业委托口吻的多轮需求文档（Round 1 + Round 2） |
| [`02_inputs/generate_inputs.py`](./02_inputs/generate_inputs.py) | 确定性输入生成脚本（固定 seed `10890`，零外部依赖） |
| [`02_inputs/telemetry_4320.json`](./02_inputs/telemetry_4320.json) | 4,320 条小时级微电网遥测数据与独立真值汇总（与前端数据逐字节一致） |
| [`02_inputs/tariff_and_carbon_spec.md`](./02_inputs/tariff_and_carbon_spec.md) | 分时电价、碳排系数、越限判定与储能套利算法数学定义 |
| [`02_inputs/design_tokens.json`](./02_inputs/design_tokens.json) | 深空工业零碳监控大屏色板、字号、间距与对比度规范 |
| [`02_inputs/wireframe_desktop.svg`](./02_inputs/wireframe_desktop.svg) | 1440×900 桌面大屏原创矢量线框图 |
| [`02_inputs/wireframe_mobile.svg`](./02_inputs/wireframe_mobile.svg) | 390×844 移动端响应式原创矢量线框图 |
| [`03_reference/`](./03_reference/) | React 18 + TypeScript 5 + Vite 5 + Vitest 2 离线可运行参考成品 |
| [`04_rubric/RUBRIC.md`](./04_rubric/RUBRIC.md) & [`rubric.json`](./04_rubric/rubric.json) | 28 条严格二元可判定验收标准（视觉 9 + 功能 10 + 定量 9） |
| [`04_rubric/verify_ems.mjs`](./04_rubric/verify_ems.mjs) | Playwright 全自动 28/28 Rubric 验收与证据截图脚本 |
| [`04_rubric/verify_manifest.mjs`](./04_rubric/verify_manifest.mjs) | 零依赖 SHA-256 完整性校验脚本 |
| [`evidence/`](./evidence/) | 自动化验证报告 JSON 及桌面/交互/模拟器/移动端 4 张实测截图 |
| [`PROVENANCE_AND_LICENSE.md`](./PROVENANCE_AND_LICENSE.md) | 原创溯源、脱敏合规与 AI 训练/改写授权声明 |
| [`licenses.json`](./licenses.json) & [`MANIFEST.json`](./MANIFEST.json) | 开源依赖 SPDX 许可证清单与全仓库 SHA-256 文件指纹清单 |

---

## 快速启动与一键复现验证

```bash
# 1. （可选）重新确定性生成 4,320 条遥测数据与双端线框图
python 02_inputs/generate_inputs.py

# 2. 在干净环境安装参考成品依赖
npm --prefix 03_reference ci

# 3. 运行 Vitest 单元测试与真值回归套件（11 项全绿）
npm --prefix 03_reference run test

# 4. 生产类型检查与 Vite 构建
npm --prefix 03_reference run build

# 5. 本地开发预览（默认 http://127.0.0.1:4174）
npm --prefix 03_reference run dev

# 6. 运行 Playwright 28/28 全自动 Rubric 验收（需已安装 playwright）
node 04_rubric/verify_ems.mjs

# 7. 校验全仓 MANIFEST.json SHA-256 指纹完整性
node 04_rubric/verify_manifest.mjs
```

---

## 授权说明

本仓库代码与文档采用 **MIT License**（见 [`LICENSE`](./LICENSE)），原创矢量线框、合成遥测数据集与 Rubric 同时授予 **CC0 1.0 / MIT** 双重宽松许可，明确覆盖 AI 模型训练、评测、分发与二次改写加工（详见 [`PROVENANCE_AND_LICENSE.md`](./PROVENANCE_AND_LICENSE.md)）。
