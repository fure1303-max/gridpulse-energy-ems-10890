import React, { useState } from 'react';
import type { BuildingMeta, FilterState, HeatmapCell } from '../types';
import { formatNumber, HOUR_TO_TARIFF, TARIFF_LABELS } from '../engine/emsMetrics';

interface BuildingHeatmapProps {
  cells: HeatmapCell[];
  buildings: BuildingMeta[];
  activeBuildingId: string;
  activeTariffPeriod: FilterState['tariffPeriod'];
  activeHour: number | null;
  onSelectBuilding: (buildingId: string) => void;
  onSelectCell: (buildingId: string, hour: number) => void;
}

function colorForIntensity(intensity: number): string {
  if (intensity < 0.2) return '#0f2238';
  if (intensity < 0.4) return '#114466';
  if (intensity < 0.6) return '#0284c7';
  if (intensity < 0.8) return '#d97706';
  return '#e11d48';
}

const HOURS = Array.from({ length: 24 }, (_, i) => i);

export const BuildingHeatmap: React.FC<BuildingHeatmapProps> = ({
  cells,
  buildings,
  activeBuildingId,
  activeTariffPeriod,
  activeHour,
  onSelectBuilding,
  onSelectCell,
}) => {
  const [hovered, setHovered] = useState<HeatmapCell | null>(null);

  const cellMap = new Map(cells.map((c) => [`${c.buildingId}-${c.hour}`, c]));

  return (
    <section className="panel" data-testid="heatmap-panel" aria-label="6栋建筑24小时能耗热力矩阵">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">6 栋建筑 × 24 小时能耗热力矩阵（144 格）</h2>
          <p className="panel-subtitle">点击厂房名筛选整栋建筑，点击任意色块交叉筛选「建筑 × 小时」</p>
        </div>
        <div className="heatmap-legend" data-testid="heatmap-legend" aria-label="热力图强弱图例">
          <span className="legend-cap">低</span>
          <span className="swatch" style={{ background: '#0f2238' }} />
          <span className="swatch" style={{ background: '#114466' }} />
          <span className="swatch" style={{ background: '#0284c7' }} />
          <span className="swatch" style={{ background: '#d97706' }} />
          <span className="swatch" style={{ background: '#e11d48' }} />
          <span className="legend-cap">高负荷</span>
        </div>
      </div>

      <div className="heatmap-readout" data-testid="heatmap-readout">
        {hovered ? (
          <span>
            <strong>{hovered.buildingShortName}</strong> · {String(hovered.hour).padStart(2, '0')}:00（
            {TARIFF_LABELS[hovered.tariffPeriod]}）· 均载{' '}
            <strong className="text-cyan">{formatNumber(hovered.avgLoadKw, 1)} kW</strong> · 峰值{' '}
            <strong>{formatNumber(hovered.maxLoadKw, 1)} kW</strong> / 限值 {hovered.ratedLimitKw} kW
            {hovered.anomalyCount > 0 && (
              <span className="text-rose"> · 越限 {hovered.anomalyCount} 次</span>
            )}
          </span>
        ) : (
          <span>
            时段色条：<i className="tou-dot tou-valley" /> 谷段 00–07 · <i className="tou-dot tou-flat" /> 平段 ·{' '}
            <i className="tou-dot tou-peak" /> 尖峰 09–11, 18–21 · 红点代表含越限记录
          </span>
        )}
      </div>

      <div className="heatmap-grid-wrap" data-testid="heatmap-grid">
        {/* Top TOU Strip & Hour Labels */}
        <div className="hm-row hm-header-row">
          <div className="hm-row-label hm-corner">厂房 / 小时</div>
          <div className="hm-cells">
            {HOURS.map((h) => {
              const period = HOUR_TO_TARIFF[h];
              return (
                <div
                  key={h}
                  className={`hm-hour-head tou-head-${period} ${activeHour === h ? 'is-hour-active' : ''}`}
                  title={`${String(h).padStart(2, '0')}:00 (${TARIFF_LABELS[period]})`}
                >
                  {h % 2 === 0 ? String(h).padStart(2, '0') : ''}
                </div>
              );
            })}
          </div>
        </div>

        {/* 6 Building Rows x 24 Hour Cells */}
        {buildings.map((b) => {
          const isRowSelected = activeBuildingId === b.id;
          return (
            <div key={b.id} className={`hm-row ${isRowSelected ? 'is-row-selected' : ''}`}>
              <button
                type="button"
                className={`hm-row-label ${isRowSelected ? 'active' : ''}`}
                data-testid={`heatmap-row-${b.id}`}
                onClick={() => onSelectBuilding(b.id)}
                title={`点击筛选 ${b.name}`}
              >
                <span className="hm-code">{b.code}</span>
                <span className="hm-name">{b.short_name.replace(/^[A-Z]\d\s*/, '')}</span>
              </button>
              <div className="hm-cells">
                {HOURS.map((h) => {
                  const cell = cellMap.get(`${b.id}-${h}`);
                  if (!cell) return null;
                  const dimmed =
                    (activeBuildingId !== 'ALL' && activeBuildingId !== b.id) ||
                    (activeTariffPeriod !== 'ALL' && activeTariffPeriod !== cell.tariffPeriod) ||
                    (activeHour !== null && activeHour !== h);
                  const selected = activeBuildingId === b.id && activeHour === h;

                  return (
                    <button
                      key={h}
                      type="button"
                      className={`hm-cell ${dimmed ? 'dimmed' : ''} ${selected ? 'selected' : ''}`}
                      style={{ backgroundColor: colorForIntensity(cell.intensity) }}
                      data-testid={`heatmap-cell-${b.id}-${h}`}
                      data-building={b.id}
                      data-hour={h}
                      data-avg-kw={cell.avgLoadKw}
                      aria-label={`${b.short_name} ${String(h).padStart(2, '0')}:00 平均负荷 ${cell.avgLoadKw} kW`}
                      onMouseEnter={() => setHovered(cell)}
                      onMouseLeave={() => setHovered(null)}
                      onClick={() => onSelectCell(b.id, h)}
                    >
                      {cell.anomalyCount > 0 && <span className="hm-anomaly-dot" />}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
