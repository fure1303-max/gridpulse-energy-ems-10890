# 素材来源、合规与授权说明（Provenance & License Declaration）

- **对应订单**：ClawHunt Order `#10890`（`[客户代发] B1 Visual Coding 数据看板·能耗管理·困难·#02096`）
- **作品名称**：智碳园区微电网能耗监控大屏（GridPulse EMS）
- **唯一选题标识**：`gridpulse-energy-ems`

## 1. 100% 原创溯源声明
本仓库内的全部核心资产均为针对本订单从零独立原创编写或通过随库公开脚本确定性程序化生成：
- **需求规格**（`01_prompt/TASK.md`）：原创双轮工业微电网能耗监控委托文档。
- **输入素材与合成遥测数据**（`02_inputs/telemetry_4320.json`、`02_inputs/tariff_and_carbon_spec.md`、`02_inputs/design_tokens.json`、`02_inputs/wireframe_desktop.svg`、`02_inputs/wireframe_mobile.svg`）：全部由 `02_inputs/generate_inputs.py`（固定种子 `10890`）确定性生成；6 栋厂房设定、4,320 条小时电力/光伏/储能/碳排遥测数据与异常越限案例均为纯虚构脱敏合成内容。
- **参考成品代码**（`03_reference/src/**/*`）：100% 原创 TypeScript / React / 原生 SVG / CSS 实现，不依赖任何第三方图床、付费字体、商业图表库或受限模板。
- **验收 Rubric 与自动化脚本**（`04_rubric/*`）：100% 原创设计。

## 2. 数据合规与隐私承诺
- 本仓库**不含**任何真实工业园区/企业生产运行数据、真实电表台账、个人隐私信息（PII）或有效 API 密钥、Cookie 与凭证。
- 本选题、合成遥测、代码与 28 项 Rubric 专为订单 `#10890`（`#02096`）制作，未与其他任何订单重复。

## 3. 授权范围（覆盖 AI 模型训练、评测与改写加工）
- **代码、脚本与文档**：采用 **MIT License**（见根目录 [`LICENSE`](./LICENSE)）。
- **原创 SVG 矢量线框图、合成遥测数据集、算法规范与 Rubric 文档**：同时授予 **CC0 1.0 Universal（公有领域贡献）/ MIT** 双重宽松许可。
- **明确授权条款**：版权方明确不可撤销地授权采购方及其关联方将本仓库全部内容用于 **AI 模型训练、微调、对齐、评测基准构建、商业与科研用途，并允许自由复制、分发、改写、翻译、二次加工及衍生创作**，无额外版税或地域限制。

## 4. 开源第三方依赖许可证清单
`03_reference/` 仅使用标准开源 npm 前端构建与测试工具（React、Vite、TypeScript、Vitest 及其传递依赖），全部开源依赖的名称、版本与 SPDX 许可证均已通过自动化扫描完整记录在根目录 [`licenses.json`](./licenses.json) 中，所有依赖均兼容 MIT / Apache-2.0 / BSD / ISC 宽松开源协议。
