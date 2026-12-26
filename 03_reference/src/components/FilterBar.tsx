import React from 'react';
import type { BuildingMeta, FilterState, TariffPeriod, TimeRangeMode } from '../types';
import { TARIFF_LABELS } from '../engine/emsMetrics';

interface FilterBarProps {
  filter: FilterState;
  buildings: BuildingMeta[];
  availableDates: string[];
  matchedCount: number;
  totalCount: number;
  renderLatencyMs: number;
  onChange: (patch: Partial<FilterState>) => void;
  onReset: () => void;
}

const TIME_MODES: { value: TimeRangeMode; label: string }[] = [
  { value: '7d', label: '近 7 天' },
  { value: '14d', label: '近 14 天' },
  { value: '30d', label: '全月 30 天' },
  { value: 'single_day', label: '单日钻取' },
];

const TARIFF_OPTIONS: { value: 'ALL' | TariffPeriod; label: string }[] = [
  { value: 'ALL', label: '全时段' },
  { value: 'peak', label: '尖峰 ¥1.28' },
  { value: 'flat', label: '平段 ¥0.76' },
  { value: 'valley', label: '谷段 ¥0.38' },
];

const SOURCE_NAMES: Record<string, string> = {
  pv: '光伏发电 (PV)',
  grid: '市电购入 (Grid)',
  ess: '储能充放 (ESS)',
};

export const FilterBar: React.FC<FilterBarProps> = ({
  filter,
  buildings,
  availableDates,
  matchedCount,
  totalCount,
  renderLatencyMs,
  onChange,
  onReset,
}) => {
  const hasActiveFilter =
    filter.timeRange !== '30d' ||
    filter.buildingId !== 'ALL' ||
    filter.tariffPeriod !== 'ALL' ||
    filter.selectedHour !== null ||
    filter.sourceFilter !== 'ALL';

  return (
    <section className="filter-bar" data-testid="filter-bar" aria-label="多维交叉筛选控制栏">
      <div className="filter-group">
        <span className="filter-label">时间窗口</span>
        <div className="segmented" role="group" aria-label="时间范围">
          {TIME_MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              className={`seg-btn ${filter.timeRange === m.value ? 'active' : ''}`}
              data-testid={`range-${m.value}`}
              onClick={() => onChange({ timeRange: m.value })}
            >
              {m.label}
            </button>
          ))}
        </div>
        {filter.timeRange === 'single_day' && (
          <select
            className="select-control"
            data-testid="single-date-select"
            aria-label="选择单日日期"
            value={filter.selectedDate}
            onChange={(e) => onChange({ selectedDate: e.target.value, timeRange: 'single_day' })}
          >
            {availableDates.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="filter-group">
        <label className="filter-label" htmlFor="building-select">
          厂房建筑
        </label>
        <select
          id="building-select"
          className="select-control"
          data-testid="building-select"
          value={filter.buildingId}
          onChange={(e) => onChange({ buildingId: e.target.value })}
        >
          <option value="ALL">全部 6 栋厂房</option>
          {buildings.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>

      <div className="filter-group">
        <span className="filter-label">电价时段</span>
        <div className="segmented" role="group" aria-label="峰谷平电价时段">
          {TARIFF_OPTIONS.map((t) => (
            <button
              key={t.value}
              type="button"
              className={`seg-btn tariff-${t.value} ${filter.tariffPeriod === t.value ? 'active' : ''}`}
              data-testid={`tariff-${t.value}`}
              onClick={() => onChange({ tariffPeriod: t.value })}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="filter-meta">
        {filter.selectedHour !== null && (
          <button
            type="button"
            className="chip-pill"
            data-testid="active-hour-chip"
            onClick={() => onChange({ selectedHour: null })}
          >
            小时 {String(filter.selectedHour).padStart(2, '0')}:00 ×
          </button>
        )}
        {filter.sourceFilter !== 'ALL' && (
          <button
            type="button"
            className="chip-pill chip-emerald"
            data-testid="active-source-chip"
            onClick={() => onChange({ sourceFilter: 'ALL' })}
          >
            流向: {SOURCE_NAMES[filter.sourceFilter]} ×
          </button>
        )}
        {filter.tariffPeriod !== 'ALL' && (
          <span className="chip-pill chip-amber">时段: {TARIFF_LABELS[filter.tariffPeriod]}</span>
        )}
        <span className="slice-badge" data-testid="slice-counter" data-matched-count={matchedCount}>
          切片 <strong>{matchedCount.toLocaleString('zh-CN')}</strong> / {totalCount.toLocaleString('zh-CN')} 条 ·{' '}
          <span data-testid="render-latency">{renderLatencyMs.toFixed(1)}ms</span>
        </span>
        <button
          type="button"
          className="btn-reset"
          data-testid="reset-filters-btn"
          disabled={!hasActiveFilter}
          onClick={onReset}
        >
          一键重置
        </button>
      </div>
    </section>
  );
};
