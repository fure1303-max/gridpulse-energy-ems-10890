# 分时电价、碳排放核算、异常告警与储能套利算法规范

本规范定义 **《智碳园区微电网能耗监控大屏（GridPulse EMS）》** 的全部数学口径。前端参考实现（`03_reference/src/engine/emsMetrics.ts`）、合成数据生成器（`02_inputs/generate_inputs.py`）与自动化验收套件（`04_rubric/verify_ems.mjs`）均严格遵守本规范。

---

## 1. 分时峰谷电价表（整数分口径）

为彻底消除 IEEE-754 浮点金额舍入漂移，所有电价单价与费用汇总均采用**人民币整数分（cents）**核算：

| 时段标识 | 中文名称 | 覆盖小时（24h 制） | 电价（元/kWh） | 整数分单价（分/kWh） |
| :--- | :--- | :--- | :---: | :---: |
| `peak` | 尖峰时段 | 09, 10, 11, 18, 19, 20, 21（共 7 小时） | ¥1.28 | `128` |
| `flat` | 平时段 | 08, 12, 13, 14, 15, 16, 17, 22, 23（共 9 小时） | ¥0.76 | `76` |
| `valley` | 低谷时段 | 00, 01, 02, 03, 04, 05, 06, 07（共 8 小时） | ¥0.38 | `38` |

- **单条小时记录购电电费（整数分）**：
  $$\text{cost\_cents} = \operatorname{round}(\text{grid\_import\_kwh} \times \text{tariff\_cents\_per\_kwh})$$
- **任意筛选切片总电费（整数分）**：
  $$\text{total\_cost\_cents} = \sum_{i \in S} \text{cost\_cents}_i$$
- **展示金额**：`¥{(total_cost_cents / 100).toFixed(2)}`（保留两位小数，0 分误差）。

---

## 2. 能量守恒约束

每一条小时级遥测记录（共 6 栋 × 30 天 × 24 小时 = 4,320 条）及任意汇总切片均满足两条严格守恒方程（允许数值表示误差 $\le 0.001\text{ kWh}$）：

1. **光伏发电守恒**：
   $$\text{pv\_self\_used\_kwh} + \text{pv\_export\_kwh} = \text{pv\_gen\_kwh}$$
2. **微电网节点功率平衡（桑基图源端 = 汇端）**：
   $$\underbrace{\text{pv\_self\_used\_kwh} + \text{ess\_discharge\_kwh} + \text{grid\_import\_kwh}}_{\text{源端有效供给}} = \underbrace{\text{load\_kwh} + \text{ess\_charge\_kwh}}_{\text{汇端负荷与储能充电}}$$
   完整桑基图总流向恒等式：
   $$\text{pv\_gen\_kwh} + \text{grid\_import\_kwh} + \text{ess\_discharge\_kwh} = \sum_{b=1}^{6}\text{load}_{b} + \text{ess\_charge\_kwh} + \text{pv\_export\_kwh}$$

---

## 3. 碳排放与绿电减碳核算

- **电网排放因子**：全国工业电网平均排放因子 $\text{EF}_{\text{grid}} = 0.5703\text{ kgCO}_2\text{e}/\text{kWh}$。
- **购电碳排放量**：
  $$\text{carbon\_kg} = \operatorname{round}(\text{grid\_import\_kwh} \times 0.5703, 4)$$
- **光伏绿电减碳量**：
  $$\text{carbon\_avoided\_kg} = \operatorname{round}(\text{pv\_gen\_kwh} \times 0.5703, 4)$$
- **光伏自发自用率**：
  $$\text{pv\_self\_use\_rate} = \frac{\sum \text{pv\_self\_used\_kwh}}{\sum \text{pv\_gen\_kwh}} \times 100\%$$

---

## 4. 异常峰值越限告警判定规则

每栋厂房设定额定安全负荷上限 $L_{\text{limit}}$（kW）：

| 厂房编号 | 厂房名称 | 额定上限 $L_{\text{limit}}$ (kW) | 光伏装机 (kWp) |
| :--- | :--- | :---: | :---: |
| `B1` | A1 精密智造车间 | 255 | 140 |
| `B2` | B2 算力数据中心 | 315 | 90 |
| `B3` | C3 研发测试大楼 | 170 | 120 |
| `B4` | D4 智能冷链物流仓 | 210 | 185 |
| `B5` | E5 综合办公行政楼 | 135 | 110 |
| `B6` | F6 共享公辅与充电站 | 185 | 165 |

- **正常（`normal`）**：$\text{load\_kwh} \le L_{\text{limit}}$
- **峰值预警（`warning`）**：$L_{\text{limit}} < \text{load\_kwh} \le 1.15 \times L_{\text{limit}}$
- **严重越限（`critical`）**：$\text{load\_kwh} > 1.15 \times L_{\text{limit}}$
- **超限比例**：$\text{exceed\_pct} = \frac{\text{load\_kwh} - L_{\text{limit}}}{L_{\text{limit}}} \times 100\%$

---

## 5. Round 2：储能削峰填谷收益模拟算法

输入参数：
- 储能额定容量 $C \in [100, 2000]\text{ kWh}$（默认 `600 kWh`）
- 最大充放功率 $P_{\max} \in [50, 600]\text{ kW}$（默认 `200 kW`）
- 系统综合充放效率 $\eta \in [0.75, 0.96]$（默认 `88%`，即 `0.88`）
- 储能系统单位造价参考：$1,250\text{ 元/kWh} = 125,000\text{ 分/kWh}$

对当前筛选范围（时间范围 + 厂房集合，覆盖全部 24 小时完整日周期，共 $D$ 天）按日 $d \in \{1..D\}$ 逐日测算：

1. **单日尖峰时段可替代电量上限**：
   $$E_{\text{peak\_cap}, d} = \sum_{h \in \text{Peak}} \min\!\left(\text{grid\_import}_{d,h},\; P_{\max}\right)$$
2. **单日储能有效可放尖峰电量**：受容量有效出力与谷段 8 小时最大可充电量双重约束：
   $$E_{\text{shift}, d} = \min\!\left(E_{\text{peak\_cap}, d},\; C \cdot \eta,\; 8 \cdot P_{\max} \cdot \eta\right)$$
3. **单日对应谷段补充电量**：
   $$E_{\text{valley\_chg}, d} = \frac{E_{\text{shift}, d}}{\eta}$$
4. **单日整数分电费节约（套利净收益）**：
   $$\text{saved\_peak\_cents}_d = \operatorname{round}(E_{\text{shift}, d} \times 128)$$
   $$\text{added\_valley\_cents}_d = \operatorname{round}(E_{\text{valley\_chg}, d} \times 38)$$
   $$\text{net\_savings\_cents}_d = \max\!\left(0,\; \text{saved\_peak\_cents}_d - \text{added\_valley\_cents}_d\right)$$
   由于最低效率 $\eta = 0.75$ 时单位放电极差 $128 - 38/0.75 \approx 77.33\text{ 分/kWh} > 0$，当 $P_{\max}$ 与 $\eta$ 固定时，净节电额随储能容量 $C$ 增大**严格单调不减**。
5. **汇总与年化投资回报**：
   - 模拟后电费：$\text{simulated\_cost\_cents} = \text{baseline\_cost\_cents} - \sum_d \text{net\_savings\_cents}_d$
   - 30 天等效净节电额：$\operatorname{round}\!\left(\frac{\text{period\_net\_savings\_cents}}{D} \times 30\right)$
   - 年化净收益：$\text{annual\_savings\_cents} = \operatorname{round}\!\left(\frac{\text{period\_net\_savings\_cents}}{D} \times 365\right)$
   - 静态投资回收期（年）：$\text{payback\_years} = \operatorname{round}\!\left(\frac{C \times 125000}{\text{annual\_savings\_cents}}, 2\right)$
