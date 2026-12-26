import React from 'react';
import type { KpiSummary } from '../types';
import { formatNumber, formatYuanFromCents } from '../engine/emsMetrics';

interface KpiStripProps {
  kpi: KpiSummary;
}

export const KpiStrip: React.FC<KpiStripProps> = ({ kpi }) => {
  return (
    <section className="kpi-strip" data-testid="kpi-strip" aria-label="核心能耗指标汇总">
      <article className="kpi-card accent-cyan" data-testid="kpi-total-load" data-raw-kwh={kpi.totalLoadKwh}>
        <div className="kpi-head">
          <span className="kpi-title">总用电负荷</span>
          <span className="kpi-tag tag-cyan">LOAD</span>
        </div>
        <div className="kpi-value" data-testid="kpi-total-load-value">
          {formatNumber(kpi.totalLoadKwh, 1)} <span className="kpi-unit">kWh</span>
        </div>
        <div className="kpi-sub">
          <span>单小时峰值 {formatNumber(kpi.peakLoadKw, 1)} kW</span>
          <span>记录 {kpi.recordCount.toLocaleString('zh-CN')} 条</span>
        </div>
      </article>

      <article
        className="kpi-card accent-emerald"
        data-testid="kpi-pv-gen"
        data-raw-kwh={kpi.totalPvGenKwh}
        data-raw-self-rate={kpi.pvSelfUseRatePct}
      >
        <div className="kpi-head">
          <span className="kpi-title">光伏发电 / 自用率</span>
          <span className="kpi-tag tag-emerald">PV {kpi.pvSelfUseRatePct.toFixed(1)}%</span>
        </div>
        <div className="kpi-value" data-testid="kpi-pv-gen-value">
          {formatNumber(kpi.totalPvGenKwh, 1)} <span className="kpi-unit">kWh</span>
        </div>
        <div className="kpi-sub">
          <span>自用 {formatNumber(kpi.totalPvSelfUsedKwh, 1)} kWh</span>
          <span>上网 {formatNumber(kpi.totalPvExportKwh, 1)} kWh</span>
        </div>
      </article>

      <article className="kpi-card accent-indigo" data-testid="kpi-grid-import" data-raw-kwh={kpi.totalGridImportKwh}>
        <div className="kpi-head">
          <span className="kpi-title">电网净购电 / 储能</span>
          <span className="kpi-tag tag-indigo">GRID / ESS</span>
        </div>
        <div className="kpi-value" data-testid="kpi-grid-import-value">
          {formatNumber(kpi.totalGridImportKwh, 1)} <span className="kpi-unit">kWh</span>
        </div>
        <div className="kpi-sub">
          <span>储能放电 {formatNumber(kpi.totalEssDischargeKwh, 1)} kWh</span>
          <span>充电 {formatNumber(kpi.totalEssChargeKwh, 1)} kWh</span>
        </div>
      </article>

      <article className="kpi-card accent-amber" data-testid="kpi-tou-cost" data-raw-cents={kpi.totalCostCents}>
        <div className="kpi-head">
          <span className="kpi-title">分时峰谷电费</span>
          <span className="kpi-tag tag-amber">整数分核算</span>
        </div>
        <div className="kpi-value" data-testid="kpi-tou-cost-value">
          {formatYuanFromCents(kpi.totalCostCents)}
        </div>
        <div className="kpi-sub">
          <span>购电均价 ¥{kpi.avgPriceYuanPerKwh.toFixed(3)}/kWh</span>
          <span>精准 {kpi.totalCostCents.toLocaleString('zh-CN')} 分</span>
        </div>
      </article>

      <article
        className="kpi-card accent-rose"
        data-testid="kpi-carbon"
        data-raw-kg={kpi.totalCarbonKg}
        data-raw-avoided-kg={kpi.totalCarbonAvoidedKg}
      >
        <div className="kpi-head">
          <span className="kpi-title">碳排放 &amp; 绿电减碳</span>
          <span className="kpi-tag tag-slate">0.5703 kg/kWh</span>
        </div>
        <div className="kpi-value" data-testid="kpi-carbon-value">
          {formatNumber(kpi.totalCarbonKg, 1)} <span className="kpi-unit">kgCO₂e</span>
        </div>
        <div className="kpi-sub">
          <span className="text-emerald">绿电减碳 -{formatNumber(kpi.totalCarbonAvoidedKg, 1)} kg</span>
          <span>越限 {kpi.anomalyCount} 次</span>
        </div>
      </article>
    </section>
  );
};
