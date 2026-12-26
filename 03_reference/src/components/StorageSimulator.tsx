import React from 'react';
import type { StorageSimParams, StorageSimResult } from '../types';
import { formatNumber, formatYuanFromCents } from '../engine/emsMetrics';

interface StorageSimulatorProps {
  params: StorageSimParams;
  result: StorageSimResult;
  scopeLabel: string;
  onChange: (patch: Partial<StorageSimParams>) => void;
}

const PRESETS: { label: string; params: StorageSimParams }[] = [
  { label: '轻载 300kWh', params: { capacityKwh: 300, maxPowerKw: 125, efficiencyPct: 86 } },
  { label: '标准 600kWh', params: { capacityKwh: 600, maxPowerKw: 200, efficiencyPct: 88 } },
  { label: '高配 1200kWh', params: { capacityKwh: 1200, maxPowerKw: 350, efficiencyPct: 91 } },
];

export const StorageSimulator: React.FC<StorageSimulatorProps> = ({
  params,
  result,
  scopeLabel,
  onChange,
}) => {
  const maxCostCents = Math.max(100, result.baselineCostCents, result.simulatedCostCents);
  const svgW = 340;
  const svgH = 166;
  const barW = 68;
  const baseY = 136;
  const chartH = 104;

  const hFor = (cents: number) => Math.max(0, (cents / maxCostCents) * chartH);

  // Stacked bars: Valley (bottom) -> Flat (mid) -> Peak (top)
  const bValleyH = hFor(result.valleyCostBeforeCents);
  const bFlatH = hFor(result.flatCostCents);
  const bPeakH = hFor(result.peakCostBeforeCents);

  const aValleyH = hFor(result.valleyCostAfterCents);
  const aFlatH = hFor(result.flatCostCents);
  const aPeakH = hFor(result.peakCostAfterCents);

  return (
    <section
      className="panel simulator-panel"
      data-testid="storage-simulator"
      aria-label="Round 2 储能削峰填谷收益模拟器"
    >
      <div className="panel-header">
        <div>
          <div className="sim-title-row">
            <span className="r2-pill">ROUND 2 · 决策推演</span>
            <h2 className="panel-title">储能削峰填谷收益模拟器（整数分套利核算）</h2>
          </div>
          <p className="panel-subtitle">
            推演范围：<strong>{scopeLabel}</strong>（共 {result.daysCount} 天）· 峰价 ¥1.28 / 谷价 ¥0.38 · 单位造价参考 ¥1,250/kWh
          </p>
        </div>
        <div className="sim-presets">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              className={`preset-btn ${
                params.capacityKwh === p.params.capacityKwh &&
                params.maxPowerKw === p.params.maxPowerKw &&
                params.efficiencyPct === p.params.efficiencyPct
                  ? 'active'
                  : ''
              }`}
              onClick={() => onChange(p.params)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="sim-grid">
        {/* Column 1: Interactive Sliders */}
        <div className="sim-controls">
          <div className="slider-field">
            <div className="slider-head">
              <label htmlFor="slider-capacity">储能额定容量</label>
              <span className="slider-val" data-testid="sim-capacity-val">
                {params.capacityKwh} kWh
              </span>
            </div>
            <input
              id="slider-capacity"
              type="range"
              min={100}
              max={2000}
              step={50}
              value={params.capacityKwh}
              data-testid="slider-capacity"
              onChange={(e) => onChange({ capacityKwh: Number(e.target.value) })}
            />
            <div className="slider-scale">
              <span>100 kWh</span>
              <span>利用率 {result.utilizationPct.toFixed(1)}%</span>
              <span>2,000 kWh</span>
            </div>
          </div>

          <div className="slider-field">
            <div className="slider-head">
              <label htmlFor="slider-power">最大充放功率</label>
              <span className="slider-val" data-testid="sim-power-val">
                {params.maxPowerKw} kW
              </span>
            </div>
            <input
              id="slider-power"
              type="range"
              min={50}
              max={600}
              step={25}
              value={params.maxPowerKw}
              data-testid="slider-power"
              onChange={(e) => onChange({ maxPowerKw: Number(e.target.value) })}
            />
            <div className="slider-scale">
              <span>50 kW</span>
              <span>谷充/峰放上限</span>
              <span>600 kW</span>
            </div>
          </div>

          <div className="slider-field">
            <div className="slider-head">
              <label htmlFor="slider-efficiency">系统综合充放效率</label>
              <span className="slider-val" data-testid="sim-efficiency-val">
                {params.efficiencyPct}%
              </span>
            </div>
            <input
              id="slider-efficiency"
              type="range"
              min={75}
              max={96}
              step={1}
              value={params.efficiencyPct}
              data-testid="slider-efficiency"
              onChange={(e) => onChange({ efficiencyPct: Number(e.target.value) })}
            />
            <div className="slider-scale">
              <span>75%</span>
              <span>含 PCS + 电池往返损耗</span>
              <span>96%</span>
            </div>
          </div>
        </div>

        {/* Column 2: 5 Live Financial & Operational Readouts */}
        <div className="sim-metrics">
          <div className="sim-metric-card">
            <span className="sim-metric-label">可转移尖峰电量</span>
            <strong className="sim-metric-val text-cyan" data-testid="sim-shifted-kwh" data-raw-kwh={result.shiftedPeakKwh}>
              {formatNumber(result.shiftedPeakKwh, 1)} kWh
            </strong>
            <span className="sim-metric-note">谷段补充电量 {formatNumber(result.valleyChargeAddedKwh, 1)} kWh</span>
          </div>

          <div className="sim-metric-card">
            <span className="sim-metric-label">模拟前 / 模拟后电费</span>
            <strong className="sim-metric-val" data-testid="sim-after-cost" data-raw-cents={result.simulatedCostCents}>
              {formatYuanFromCents(result.simulatedCostCents)}
            </strong>
            <span className="sim-metric-note">
              模拟前 <span data-testid="sim-before-cost" data-raw-cents={result.baselineCostCents}>{formatYuanFromCents(result.baselineCostCents)}</span>
            </span>
          </div>

          <div className="sim-metric-card highlight-emerald">
            <span className="sim-metric-label">30 天等效净节电额</span>
            <strong
              className="sim-metric-val text-emerald"
              data-testid="sim-30d-savings"
              data-raw-cents={result.projected30dSavingsCents}
            >
              {formatYuanFromCents(result.projected30dSavingsCents)}
            </strong>
            <span className="sim-metric-note">
              当前窗口净省 {formatYuanFromCents(result.periodNetSavingsCents)}
            </span>
          </div>

          <div className="sim-metric-card">
            <span className="sim-metric-label">年化套利净收益</span>
            <strong
              className="sim-metric-val text-indigo"
              data-testid="sim-annual-savings"
              data-raw-cents={result.annualizedSavingsCents}
            >
              {formatYuanFromCents(result.annualizedSavingsCents)}
            </strong>
            <span className="sim-metric-note">
              静态回收期{' '}
              <strong data-testid="sim-payback-years">
                {result.paybackYears !== null ? `${result.paybackYears.toFixed(2)} 年` : '—'}
              </strong>
            </span>
          </div>
        </div>

        {/* Column 3: Before vs After TOU Cost Stacked SVG Comparison */}
        <div className="sim-chart-box">
          <div className="sim-chart-title">分时电费结构对比（模拟前 vs 模拟后）</div>
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="chart-svg"
            data-testid="sim-compare-svg"
            role="img"
            aria-label="储能削峰填谷前后电费对比图"
          >
            <line x1="20" x2={svgW - 12} y1={baseY} y2={baseY} stroke="rgba(148,163,184,0.28)" />

            {/* Baseline Bar */}
            <g transform="translate(52, 0)">
              <rect x="0" y={baseY - bValleyH} width={barW} height={bValleyH} fill="#10b981" rx="2" />
              <rect x="0" y={baseY - bValleyH - bFlatH} width={barW} height={bFlatH} fill="#38bdf8" />
              <rect x="0" y={baseY - bValleyH - bFlatH - bPeakH} width={barW} height={bPeakH} fill="#f59e0b" rx="2" />
              <text x={barW / 2} y={baseY - bValleyH - bFlatH - bPeakH - 7} textAnchor="middle" className="bar-top-val">
                {formatYuanFromCents(result.baselineCostCents)}
              </text>
              <text x={barW / 2} y={baseY + 18} textAnchor="middle" className="axis-label">
                模拟前基线
              </text>
            </g>

            {/* Simulated Bar */}
            <g transform="translate(178, 0)">
              <rect x="0" y={baseY - aValleyH} width={barW} height={aValleyH} fill="#10b981" rx="2" />
              <rect x="0" y={baseY - aValleyH - aFlatH} width={barW} height={aFlatH} fill="#38bdf8" />
              <rect x="0" y={baseY - aValleyH - aFlatH - aPeakH} width={barW} height={aPeakH} fill="#f59e0b" rx="2" />
              <text x={barW / 2} y={baseY - aValleyH - aFlatH - aPeakH - 7} textAnchor="middle" className="bar-top-val text-emerald-svg">
                {formatYuanFromCents(result.simulatedCostCents)}
              </text>
              <text x={barW / 2} y={baseY + 18} textAnchor="middle" className="axis-label">
                削峰填谷后
              </text>
            </g>

            {/* Mini Legend on Right */}
            <g transform="translate(268, 36)">
              <rect x="0" y="0" width="9" height="9" rx="2" fill="#f59e0b" />
              <text x="14" y="8" className="axis-label">尖峰电费</text>
              <rect x="0" y="20" width="9" height="9" rx="2" fill="#38bdf8" />
              <text x="14" y="28" className="axis-label">平段电费</text>
              <rect x="0" y="40" width="9" height="9" rx="2" fill="#10b981" />
              <text x="14" y="48" className="axis-label">谷段电费</text>
            </g>
          </svg>
        </div>
      </div>
    </section>
  );
};
