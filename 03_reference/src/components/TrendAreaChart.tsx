import React, { useState } from 'react';
import type { TrendGranularity, TrendPoint } from '../types';
import { formatNumber, formatYuanFromCents } from '../engine/emsMetrics';

interface TrendAreaChartProps {
  series: TrendPoint[];
  granularity: TrendGranularity;
  selectedDate: string;
  isSingleDay: boolean;
  selectedHour: number | null;
  onGranularityChange: (g: TrendGranularity) => void;
  onSelectDate: (date: string) => void;
  onSelectHour: (hour: number) => void;
}

const W = 760;
const H = 244;
const PAD = { top: 18, right: 20, bottom: 32, left: 60 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;

function formatCompactKwh(v: number): string {
  if (v >= 10000) return `${(v / 1000).toFixed(0)}k`;
  if (v >= 1000) return `${(v / 1000).toFixed(1)}k`;
  return `${Math.round(v)}`;
}

export const TrendAreaChart: React.FC<TrendAreaChartProps> = ({
  series,
  granularity,
  selectedDate,
  isSingleDay,
  selectedHour,
  onGranularityChange,
  onSelectDate,
  onSelectHour,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const maxY = Math.max(
    10,
    ...series.map((p) => Math.max(p.loadKwh, p.pvSelfUsedKwh + p.essDischargeKwh + p.gridImportKwh)),
  );
  const niceMaxY = Math.ceil(maxY / (maxY > 5000 ? 2000 : maxY > 500 ? 200 : 50)) *
    (maxY > 5000 ? 2000 : maxY > 500 ? 200 : 50);

  const count = series.length;
  const xFor = (i: number) =>
    count <= 1 ? PAD.left + PLOT_W / 2 : PAD.left + (i / (count - 1)) * PLOT_W;
  const yFor = (val: number) => PAD.top + PLOT_H - (val / niceMaxY) * PLOT_H;

  // Build stacked area paths (bottom->top: PV self-used, ESS discharge, Grid import)
  const buildBandPath = (yBottomFn: (p: TrendPoint) => number, yTopFn: (p: TrendPoint) => number) => {
    if (count === 0) return '';
    if (count === 1) {
      const cx = xFor(0);
      const half = 28;
      const yb = yFor(yBottomFn(series[0]));
      const yt = yFor(yTopFn(series[0]));
      return `M ${cx - half} ${yb} L ${cx - half} ${yt} L ${cx + half} ${yt} L ${cx + half} ${yb} Z`;
    }
    const topPts = series.map((p, i) => `${xFor(i).toFixed(1)},${yFor(yTopFn(p)).toFixed(1)}`);
    const botPts = [...series]
      .map((p, i) => `${xFor(i).toFixed(1)},${yFor(yBottomFn(p)).toFixed(1)}`)
      .reverse();
    return `M ${topPts[0]} L ${topPts.slice(1).join(' L ')} L ${botPts.join(' L ')} Z`;
  };

  const pvPath = buildBandPath(
    () => 0,
    (p) => p.pvSelfUsedKwh,
  );
  const essPath = buildBandPath(
    (p) => p.pvSelfUsedKwh,
    (p) => p.pvSelfUsedKwh + p.essDischargeKwh,
  );
  const gridPath = buildBandPath(
    (p) => p.pvSelfUsedKwh + p.essDischargeKwh,
    (p) => p.pvSelfUsedKwh + p.essDischargeKwh + p.gridImportKwh,
  );

  const loadLinePts = series.map((p, i) => `${xFor(i).toFixed(1)},${yFor(p.loadKwh).toFixed(1)}`).join(' ');

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => ({
    val: niceMaxY * r,
    y: yFor(niceMaxY * r),
  }));

  // Smart X tick stride so labels never overlap
  const maxLabels = 8;
  const xStep = Math.max(1, Math.ceil(count / maxLabels));
  const hoveredPoint = hoverIdx !== null && series[hoverIdx] ? series[hoverIdx] : null;

  return (
    <section className="panel" data-testid="trend-panel" aria-label="总负荷与光伏储能堆叠趋势图">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">总负荷与光伏自发自用 / 储能堆叠面积趋势</h2>
          <p className="panel-subtitle">
            {granularity === 'daily'
              ? '按日汇总供电结构（点击任意日期点下钻单日详情）'
              : '24 小时日均负荷与源荷曲线（点击任意小时点联动过滤）'}
          </p>
        </div>
        <div className="panel-actions">
          <div className="segmented compact" role="group" aria-label="趋势图时间粒度">
            <button
              type="button"
              className={`seg-btn ${granularity === 'daily' ? 'active' : ''}`}
              data-testid="granularity-daily"
              onClick={() => onGranularityChange('daily')}
            >
              日粒度
            </button>
            <button
              type="button"
              className={`seg-btn ${granularity === 'hourly' ? 'active' : ''}`}
              data-testid="granularity-hourly"
              onClick={() => onGranularityChange('hourly')}
            >
              时粒度
            </button>
          </div>
        </div>
      </div>

      <div className="chart-legend-row">
        <span className="legend-item">
          <i className="dot dot-cyan" /> 总负荷 (kWh)
        </span>
        <span className="legend-item">
          <i className="dot dot-emerald" /> 光伏自发自用
        </span>
        <span className="legend-item">
          <i className="dot dot-indigo" /> 储能放电
        </span>
        <span className="legend-item">
          <i className="dot dot-amber" /> 市电购入
        </span>
        {hoveredPoint ? (
          <span className="legend-hover-readout" data-testid="trend-tooltip">
            <strong>{hoveredPoint.label}</strong> · 负荷 {formatNumber(hoveredPoint.loadKwh, 1)} · 光伏{' '}
            {formatNumber(hoveredPoint.pvSelfUsedKwh, 1)} · 储能 {formatNumber(hoveredPoint.essDischargeKwh, 1)} · 市电{' '}
            {formatNumber(hoveredPoint.gridImportKwh, 1)} kWh ({formatYuanFromCents(hoveredPoint.costCents)})
          </span>
        ) : (
          <span className="legend-hint">悬停查看明细 · 点击节点交叉筛选</span>
        )}
      </div>

      <div className="svg-wrap">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="chart-svg"
          data-testid="trend-svg"
          role="img"
          aria-label="总负荷与光伏储能堆叠面积图"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="gradPv" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.68" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.18" />
            </linearGradient>
            <linearGradient id="gradEss" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#818cf8" stopOpacity="0.72" />
              <stop offset="100%" stopColor="#818cf8" stopOpacity="0.22" />
            </linearGradient>
            <linearGradient id="gradGrid" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.46" />
              <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.10" />
            </linearGradient>
          </defs>

          {/* Y gridlines & labels */}
          {yTicks.map((t, idx) => (
            <g key={idx}>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={t.y}
                y2={t.y}
                stroke="rgba(148,163,184,0.14)"
                strokeDasharray={idx === 0 ? undefined : '3 4'}
              />
              <text
                x={PAD.left - 8}
                y={t.y + 4}
                textAnchor="end"
                className="axis-label"
              >
                {formatCompactKwh(t.val)}
              </text>
            </g>
          ))}
          <text x={PAD.left - 8} y={11} textAnchor="end" className="axis-unit">
            kWh
          </text>

          {/* Stacked Areas */}
          {gridPath && <path d={gridPath} fill="url(#gradGrid)" />}
          {essPath && <path d={essPath} fill="url(#gradEss)" />}
          {pvPath && <path d={pvPath} fill="url(#gradPv)" />}

          {/* Total Load Polyline */}
          {count > 1 && (
            <polyline
              points={loadLinePts}
              fill="none"
              stroke="#38bdf8"
              strokeWidth="2.4"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {/* Hover Crosshair */}
          {hoverIdx !== null && series[hoverIdx] && (
            <line
              x1={xFor(hoverIdx)}
              x2={xFor(hoverIdx)}
              y1={PAD.top}
              y2={PAD.top + PLOT_H}
              stroke="rgba(241,245,249,0.45)"
              strokeDasharray="3 3"
            />
          )}

          {/* Interactive hit points & X axis labels */}
          {series.map((pt, i) => {
            const cx = xFor(i);
            const cy = yFor(pt.loadKwh);
            const isSelected =
              (granularity === 'daily' && isSingleDay && pt.date === selectedDate) ||
              (granularity === 'hourly' && selectedHour !== null && pt.hour === selectedHour);
            const isHovered = hoverIdx === i;
            const showXLabel =
              i === 0 ||
              i === count - 1 ||
              (i % xStep === 0 && count - 1 - i >= Math.max(2, Math.ceil(xStep * 0.6)));
            const sliceW = count <= 1 ? PLOT_W : PLOT_W / Math.max(1, count - 1);

            return (
              <g key={pt.key}>
                {showXLabel && (
                  <text
                    x={cx}
                    y={H - 10}
                    textAnchor={i === 0 ? 'start' : i === count - 1 ? 'end' : 'middle'}
                    className="axis-label"
                  >
                    {pt.shortLabel}
                  </text>
                )}
                {/* Invisible hover/click hit column */}
                <rect
                  x={Math.max(PAD.left, cx - sliceW / 2)}
                  y={PAD.top}
                  width={Math.max(14, sliceW)}
                  height={PLOT_H}
                  fill="transparent"
                  style={{ cursor: 'pointer' }}
                  data-testid={`trend-point-${pt.key}`}
                  onMouseEnter={() => setHoverIdx(i)}
                  onClick={() => {
                    if (granularity === 'daily' && pt.date) {
                      onSelectDate(pt.date);
                    } else if (granularity === 'hourly' && pt.hour !== undefined) {
                      onSelectHour(pt.hour);
                    }
                  }}
                />
                {(isSelected || isHovered || pt.anomalyCount > 0 || count <= 14) && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isSelected || isHovered ? 5 : pt.anomalyCount > 0 ? 3.6 : 2.6}
                    fill={pt.anomalyCount > 0 ? '#f43f5e' : '#38bdf8'}
                    stroke="#090e17"
                    strokeWidth="1.5"
                    pointerEvents="none"
                  />
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
};
