import React, { useEffect, useMemo, useState } from 'react';
import rawDataset from './data/telemetry_4320.json';
import type {
  AnomalyItem,
  FilterState,
  SankeyNode,
  StorageSimParams,
  TelemetryDataset,
  TrendGranularity,
} from './types';
import {
  buildHeatmapMatrix,
  buildSankeyData,
  buildTrendSeries,
  computeKpiSummary,
  extractAnomalies,
  filterByTimeRange,
  filterRecords,
  generateCsvContent,
  simulateStorageArbitrage,
} from './engine/emsMetrics';
import { FilterBar } from './components/FilterBar';
import { KpiStrip } from './components/KpiStrip';
import { TrendAreaChart } from './components/TrendAreaChart';
import { EnergySankey } from './components/EnergySankey';
import { BuildingHeatmap } from './components/BuildingHeatmap';
import { AnomalyPanel } from './components/AnomalyPanel';
import { StorageSimulator } from './components/StorageSimulator';

const dataset = rawDataset as unknown as TelemetryDataset;
const ACK_STORAGE_KEY = 'gridpulse_ems_ack_v1';

const DEFAULT_FILTER: FilterState = {
  timeRange: '30d',
  selectedDate: dataset.date_range.end,
  buildingId: 'ALL',
  tariffPeriod: 'ALL',
  selectedHour: null,
  sourceFilter: 'ALL',
};

function loadAckIds(): string[] {
  try {
    const raw = window.localStorage.getItem(ACK_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export const App: React.FC = () => {
  const [filter, setFilter] = useState<FilterState>(DEFAULT_FILTER);
  const [granularity, setGranularity] = useState<TrendGranularity>('daily');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | 'critical' | 'warning'>('ALL');
  const [acknowledgedIds, setAcknowledgedIds] = useState<string[]>(() => loadAckIds());
  const [selectedAnomalyId, setSelectedAnomalyId] = useState<string | null>(null);
  const [simParams, setSimParams] = useState<StorageSimParams>({
    capacityKwh: 600,
    maxPowerKw: 200,
    efficiencyPct: 88,
  });
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(ACK_STORAGE_KEY, JSON.stringify(acknowledgedIds));
    } catch {
      // ignore storage quota errors
    }
  }, [acknowledgedIds]);

  const availableDates = useMemo(
    () => dataset.daily_weather.map((d) => d.date),
    [],
  );

  // Measure compute latency for filtered telemetry + analytics pipeline
  const computed = useMemo(() => {
    const t0 = performance.now();
    const timeSlice = filterByTimeRange(dataset.records, filter.timeRange, filter.selectedDate);
    const filtered = filterRecords(dataset.records, filter);
    const kpi = computeKpiSummary(filtered);
    const trend = buildTrendSeries(filtered, granularity);
    const heatmap = buildHeatmapMatrix(timeSlice, dataset.buildings);
    const sankey = buildSankeyData(filtered, dataset.buildings);
    const anomalies = extractAnomalies(filtered, dataset.buildings, severityFilter);

    // Simulator runs across complete 24-hour cycles for the active timeRange + building scope
    const simScope =
      filter.buildingId === 'ALL'
        ? timeSlice
        : timeSlice.filter((r) => r.building_id === filter.buildingId);
    const simResult = simulateStorageArbitrage(simScope, simParams);

    const latencyMs = Math.max(0.1, performance.now() - t0);
    return { filtered, kpi, trend, heatmap, sankey, anomalies, simResult, latencyMs };
  }, [filter, granularity, severityFilter, simParams]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3800);
  };

  const handleFilterChange = (patch: Partial<FilterState>) => {
    setFilter((prev) => ({ ...prev, ...patch }));
  };

  const handleResetFilters = () => {
    setFilter(DEFAULT_FILTER);
    setGranularity('daily');
    setSeverityFilter('ALL');
    setSelectedAnomalyId(null);
  };

  const handleTrendSelectDate = (date: string) => {
    setFilter((prev) =>
      prev.timeRange === 'single_day' && prev.selectedDate === date
        ? { ...prev, timeRange: '30d' }
        : { ...prev, timeRange: 'single_day', selectedDate: date },
    );
  };

  const handleTrendSelectHour = (hour: number) => {
    setFilter((prev) => ({
      ...prev,
      selectedHour: prev.selectedHour === hour ? null : hour,
    }));
  };

  const handleHeatmapSelectBuilding = (buildingId: string) => {
    setFilter((prev) => ({
      ...prev,
      buildingId: prev.buildingId === buildingId ? 'ALL' : buildingId,
    }));
  };

  const handleHeatmapSelectCell = (buildingId: string, hour: number) => {
    setFilter((prev) => {
      if (prev.buildingId === buildingId && prev.selectedHour === hour) {
        return { ...prev, buildingId: 'ALL', selectedHour: null };
      }
      return { ...prev, buildingId, selectedHour: hour };
    });
  };

  const handleSankeyNodeClick = (node: SankeyNode) => {
    if (!node.filterKey) return;
    if (node.filterKey.type === 'building') {
      const bId = node.filterKey.value;
      setFilter((prev) => ({
        ...prev,
        buildingId: prev.buildingId === bId ? 'ALL' : bId,
      }));
    } else {
      const sVal = node.filterKey.value;
      setFilter((prev) => ({
        ...prev,
        sourceFilter: prev.sourceFilter === sVal ? 'ALL' : sVal,
      }));
    }
  };

  const handleLocateAnomaly = (item: AnomalyItem) => {
    setSelectedAnomalyId(item.id);
    setFilter((prev) => ({
      ...prev,
      timeRange: 'single_day',
      selectedDate: item.date,
      buildingId: item.buildingId,
      tariffPeriod: 'ALL',
      selectedHour: null,
      sourceFilter: 'ALL',
    }));
    setGranularity('hourly');
  };

  const handleToggleAck = (id: string) => {
    setAcknowledgedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleExportCsv = () => {
    const csv = generateCsvContent(computed.filtered, dataset.buildings);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const rangeTag = filter.timeRange === 'single_day' ? filter.selectedDate : filter.timeRange;
    const filename = `gridpulse_ems_${rangeTag}_${filter.buildingId}_${computed.filtered.length}rows.csv`;
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`已导出 ${filename}（共 ${computed.filtered.length.toLocaleString('zh-CN')} 条记录，UTF-8 BOM）`);
  };

  const simScopeLabel = useMemo(() => {
    const tLabel =
      filter.timeRange === '30d'
        ? '全月 30 天'
        : filter.timeRange === '14d'
          ? '近 14 天'
          : filter.timeRange === '7d'
            ? '近 7 天'
            : `单日 ${filter.selectedDate}`;
    const bLabel =
      filter.buildingId === 'ALL'
        ? '全部 6 栋厂房'
        : dataset.buildings.find((b) => b.id === filter.buildingId)?.name ?? filter.buildingId;
    return `${tLabel} · ${bLabel}`;
  }, [filter.timeRange, filter.selectedDate, filter.buildingId]);

  return (
    <div className="ems-shell" data-testid="ems-dashboard">
      {/* Top Bar */}
      <header className="top-bar">
        <div className="brand-block">
          <svg
            width="34"
            height="34"
            viewBox="0 0 34 34"
            className="brand-icon"
            aria-hidden="true"
          >
            <rect width="34" height="34" rx="8" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.5" />
            <path
              d="M6 19 L11 19 L14 11 L18 23 L21 15 L24 19 L28 19"
              fill="none"
              stroke="#10b981"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="25" cy="9" r="2.6" fill="#38bdf8" />
          </svg>
          <div>
            <div className="brand-title-row">
              <h1 className="brand-title">GridPulse EMS · 智碳园区微电网能耗监控大屏</h1>
              <span className="status-pill">● 实时遥测在线</span>
            </div>
            <p className="brand-sub">
              {dataset.park_name} · 6 栋厂房 × 30 天（{dataset.date_range.start} ~ {dataset.date_range.end}）× 24h ={' '}
              4,320 条确定性遥测
            </p>
          </div>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="btn-export"
            data-testid="export-csv-btn"
            data-export-rows={computed.filtered.length}
            onClick={handleExportCsv}
          >
            <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
              <path
                d="M8 2v8m0 0l-3-3m3 3l3-3M2.5 11.5v2h11v-2"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>导出 CSV 报表</span>
            <span className="export-count" data-testid="export-preview-count">
              {computed.filtered.length.toLocaleString('zh-CN')} 行
            </span>
          </button>
        </div>
      </header>

      {toastMsg && (
        <div className="toast-banner" role="status" data-testid="toast-banner">
          {toastMsg}
        </div>
      )}

      {/* Multi-Dimensional Cross-Filter Bar */}
      <FilterBar
        filter={filter}
        buildings={dataset.buildings}
        availableDates={availableDates}
        matchedCount={computed.filtered.length}
        totalCount={dataset.records.length}
        renderLatencyMs={computed.latencyMs}
        onChange={handleFilterChange}
        onReset={handleResetFilters}
      />

      {/* Row 1: 5 KPI Cards */}
      <KpiStrip kpi={computed.kpi} />

      {/* Row 2: Stacked Trend Area (7 cols) + Energy Sankey (5 cols) */}
      <main className="main-grid">
        <div className="col-span-7">
          <TrendAreaChart
            series={computed.trend}
            granularity={granularity}
            selectedDate={filter.selectedDate}
            isSingleDay={filter.timeRange === 'single_day'}
            selectedHour={filter.selectedHour}
            onGranularityChange={setGranularity}
            onSelectDate={handleTrendSelectDate}
            onSelectHour={handleTrendSelectHour}
          />
        </div>
        <div className="col-span-5">
          <EnergySankey
            graph={computed.sankey}
            activeBuildingId={filter.buildingId}
            activeSourceFilter={filter.sourceFilter}
            onNodeClick={handleSankeyNodeClick}
          />
        </div>

        {/* Row 3: 6x24 Heatmap (7 cols) + Anomaly Panel (5 cols) */}
        <div className="col-span-7">
          <BuildingHeatmap
            cells={computed.heatmap}
            buildings={dataset.buildings}
            activeBuildingId={filter.buildingId}
            activeTariffPeriod={filter.tariffPeriod}
            activeHour={filter.selectedHour}
            onSelectBuilding={handleHeatmapSelectBuilding}
            onSelectCell={handleHeatmapSelectCell}
          />
        </div>
        <div className="col-span-5">
          <AnomalyPanel
            anomalies={computed.anomalies}
            totalUnfilteredCount={dataset.ground_truth_summary.anomaly_count}
            severityFilter={severityFilter}
            acknowledgedIds={acknowledgedIds}
            selectedAnomalyId={selectedAnomalyId}
            onSeverityChange={setSeverityFilter}
            onLocate={handleLocateAnomaly}
            onToggleAck={handleToggleAck}
          />
        </div>

        {/* Row 4: Round 2 Storage Peak-Shaving Arbitrage Simulator (Full 12 cols) */}
        <div className="col-span-12">
          <StorageSimulator
            params={simParams}
            result={computed.simResult}
            scopeLabel={simScopeLabel}
            onChange={(patch) => setSimParams((prev) => ({ ...prev, ...patch }))}
          />
        </div>
      </main>
    </div>
  );
};

export default App;
