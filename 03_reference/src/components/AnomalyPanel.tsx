import React from 'react';
import type { AnomalyItem } from '../types';
import { formatNumber, formatYuanFromCents, TARIFF_LABELS } from '../engine/emsMetrics';

interface AnomalyPanelProps {
  anomalies: AnomalyItem[];
  totalUnfilteredCount: number;
  severityFilter: 'ALL' | 'critical' | 'warning';
  acknowledgedIds: string[];
  selectedAnomalyId: string | null;
  onSeverityChange: (level: 'ALL' | 'critical' | 'warning') => void;
  onLocate: (item: AnomalyItem) => void;
  onToggleAck: (id: string) => void;
}

export const AnomalyPanel: React.FC<AnomalyPanelProps> = ({
  anomalies,
  totalUnfilteredCount,
  severityFilter,
  acknowledgedIds,
  selectedAnomalyId,
  onSeverityChange,
  onLocate,
  onToggleAck,
}) => {
  const ackSet = new Set(acknowledgedIds);
  const ackInView = anomalies.filter((a) => ackSet.has(a.id)).length;
  const selectedItem =
    anomalies.find((a) => a.id === selectedAnomalyId) ?? anomalies[0] ?? null;

  return (
    <section className="panel" data-testid="anomaly-panel" aria-label="异常峰值越限告警与下钻详情">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">异常峰值越限告警 &amp; 下钻</h2>
          <p className="panel-subtitle">
            当前检出 <strong>{anomalies.length}</strong> 条（总库 {totalUnfilteredCount} 条）· 已确认{' '}
            <strong data-testid="anomaly-ack-count">{ackInView}</strong> 条
          </p>
        </div>
        <div className="segmented compact" role="group" aria-label="告警级别筛选">
          <button
            type="button"
            className={`seg-btn ${severityFilter === 'ALL' ? 'active' : ''}`}
            data-testid="severity-ALL"
            onClick={() => onSeverityChange('ALL')}
          >
            全部
          </button>
          <button
            type="button"
            className={`seg-btn ${severityFilter === 'critical' ? 'active' : ''}`}
            data-testid="severity-critical"
            onClick={() => onSeverityChange('critical')}
          >
            严重
          </button>
          <button
            type="button"
            className={`seg-btn ${severityFilter === 'warning' ? 'active' : ''}`}
            data-testid="severity-warning"
            onClick={() => onSeverityChange('warning')}
          >
            预警
          </button>
        </div>
      </div>

      {/* Scrollable Anomaly List */}
      <div className="anomaly-list" data-testid="anomaly-list">
        {anomalies.length === 0 ? (
          <div className="empty-state">当前筛选条件下无越限告警记录</div>
        ) : (
          anomalies.map((item) => {
            const isAck = ackSet.has(item.id);
            const isSelected = selectedItem?.id === item.id;
            return (
              <div
                key={item.id}
                className={`anomaly-row level-${item.level} ${isSelected ? 'selected' : ''} ${isAck ? 'acked' : ''}`}
                data-testid={`anomaly-item-${item.id}`}
                data-level={item.level}
                data-acked={isAck ? 'true' : 'false'}
              >
                <div className="anomaly-row-main">
                  <div className="anomaly-row-top">
                    <span className={`severity-badge badge-${item.level}`}>
                      {item.level === 'critical' ? '严重越限' : '峰值预警'}
                    </span>
                    <span className="anomaly-bldg">{item.buildingShortName}</span>
                    <span className="anomaly-time">
                      {item.date.slice(5)} {String(item.hour).padStart(2, '0')}:00
                    </span>
                    <span className="anomaly-exceed">+{item.exceedPct.toFixed(1)}%</span>
                  </div>
                  <div className="anomaly-row-sub">
                    实测 <strong>{formatNumber(item.loadKw, 1)} kW</strong> / 限值 {item.ratedLimitKw} kW ·{' '}
                    {TARIFF_LABELS[item.tariffPeriod]}
                  </div>
                </div>
                <div className="anomaly-row-actions">
                  <button
                    type="button"
                    className="btn-mini btn-locate"
                    data-testid={`anomaly-locate-${item.id}`}
                    onClick={() => onLocate(item)}
                  >
                    定位下钻
                  </button>
                  <button
                    type="button"
                    className={`btn-mini ${isAck ? 'btn-acked' : 'btn-ack'}`}
                    data-testid={`anomaly-ack-${item.id}`}
                    onClick={() => onToggleAck(item.id)}
                  >
                    {isAck ? '已确认 ✓' : '确认处理'}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Selected Anomaly Drill-Down Detail Card */}
      {selectedItem && (
        <div className="anomaly-detail" data-testid="anomaly-detail-card">
          <div className="anomaly-detail-head">
            <span className={`severity-badge badge-${selectedItem.level}`}>
              {selectedItem.level === 'critical' ? '二级严重越限' : '一级峰值预警'}
            </span>
            <strong>
              {selectedItem.buildingName} · {selectedItem.date} {String(selectedItem.hour).padStart(2, '0')}:00
            </strong>
          </div>
          <p className="anomaly-reason">
            <span>归因分析：</span>
            {selectedItem.reason}
          </p>
          <div className="anomaly-breakdown">
            <span>
              越限量 <strong className="text-rose">+{formatNumber(selectedItem.exceedKw, 1)} kW</strong>
            </span>
            <span>
              光伏直供 <strong className="text-emerald">{formatNumber(selectedItem.pvSelfUsedKwh, 1)} kWh</strong>
            </span>
            <span>
              市电购入 <strong className="text-amber">{formatNumber(selectedItem.gridImportKwh, 1)} kWh</strong>
            </span>
            <span>
              该时电费 <strong>{formatYuanFromCents(selectedItem.costCents)}</strong>
            </span>
          </div>
          <p className="anomaly-advice">调度建议：{selectedItem.advice}</p>
        </div>
      )}
    </section>
  );
};
