import { describe, expect, it } from 'vitest';
import rawDataset from '../data/telemetry_4320.json';
import type { FilterState, TelemetryDataset } from '../types';
import {
  buildHeatmapMatrix,
  buildSankeyData,
  buildTrendSeries,
  computeKpiSummary,
  extractAnomalies,
  filterRecords,
  generateCsvContent,
  simulateStorageArbitrage,
} from './emsMetrics';

const dataset = rawDataset as unknown as TelemetryDataset;

const DEFAULT_FILTER: FilterState = {
  timeRange: '30d',
  selectedDate: '2026-09-30',
  buildingId: 'ALL',
  tariffPeriod: 'ALL',
  selectedHour: null,
  sourceFilter: 'ALL',
};

describe('GridPulse EMS Metrics Engine & Ground-Truth Regression Suite', () => {
  it('1. loads exact 4,320 hourly telemetry records (6 buildings x 30 days x 24 hours)', () => {
    expect(dataset.buildings).toHaveLength(6);
    expect(dataset.records).toHaveLength(4320);
    expect(dataset.ground_truth_summary.record_count).toBe(4320);
  });

  it('2. satisfies strict energy conservation on every single record (error <= 0.001 kWh)', () => {
    for (const r of dataset.records) {
      const pvDiff = Math.abs(r.pv_self_used_kwh + r.pv_export_kwh - r.pv_gen_kwh);
      const busDiff = Math.abs(
        r.pv_self_used_kwh + r.ess_discharge_kwh + r.grid_import_kwh - (r.load_kwh + r.ess_charge_kwh),
      );
      expect(pvDiff).toBeLessThanOrEqual(0.001);
      expect(busDiff).toBeLessThanOrEqual(0.001);
    }
    const kpi = computeKpiSummary(dataset.records);
    expect(kpi.conservationErrorKwh).toBeLessThanOrEqual(0.001);
  });

  it('3. matches ground-truth integer-cent TOU billing with 0-cent error', () => {
    for (const r of dataset.records) {
      expect(Number.isInteger(r.cost_cents)).toBe(true);
      expect(r.cost_cents).toBe(Math.round(r.grid_import_kwh * r.tariff_cents_per_kwh));
    }
    const kpi = computeKpiSummary(dataset.records);
    expect(kpi.totalCostCents).toBe(dataset.ground_truth_summary.total_cost_cents);
  });

  it('4. matches ground-truth total load, PV self-use rate, and carbon emissions within 0.01', () => {
    const kpi = computeKpiSummary(dataset.records);
    const gt = dataset.ground_truth_summary;
    expect(Math.abs(kpi.totalLoadKwh - gt.total_load_kwh)).toBeLessThanOrEqual(0.01);
    expect(Math.abs(kpi.totalPvGenKwh - gt.total_pv_gen_kwh)).toBeLessThanOrEqual(0.01);
    expect(Math.abs(kpi.pvSelfUseRatePct - gt.pv_self_consumption_rate_pct)).toBeLessThanOrEqual(0.01);
    expect(Math.abs(kpi.totalCarbonKg - gt.total_carbon_kg)).toBeLessThanOrEqual(0.01);
    expect(Math.abs(kpi.totalCarbonAvoidedKg - gt.total_carbon_avoided_kg)).toBeLessThanOrEqual(0.01);
  });

  it('5. produces complete 6 x 24 = 144 heatmap cells with valid intensity in [0, 1]', () => {
    const cells = buildHeatmapMatrix(dataset.records, dataset.buildings);
    expect(cells).toHaveLength(144);
    for (const c of cells) {
      expect(c.intensity).toBeGreaterThanOrEqual(0);
      expect(c.intensity).toBeLessThanOrEqual(1);
      expect(c.recordCount).toBe(30);
    }
  });

  it('6. enforces exact Sankey inflow === outflow conservation across full & filtered slices', () => {
    const fullSankey = buildSankeyData(dataset.records, dataset.buildings);
    expect(fullSankey.sources).toHaveLength(3);
    expect(fullSankey.sinks).toHaveLength(8);
    expect(fullSankey.conservationDiffKwh).toBeLessThanOrEqual(0.01);

    const b1Peak = filterRecords(dataset.records, {
      ...DEFAULT_FILTER,
      timeRange: '7d',
      buildingId: 'B1',
      tariffPeriod: 'peak',
    });
    const subSankey = buildSankeyData(b1Peak, dataset.buildings);
    expect(subSankey.conservationDiffKwh).toBeLessThanOrEqual(0.01);
  });

  it('7. filters deterministically by time range, building, tariff period, and hour', () => {
    const r7d = filterRecords(dataset.records, { ...DEFAULT_FILTER, timeRange: '7d' });
    expect(r7d).toHaveLength(7 * 24 * 6); // 1008

    const r14d = filterRecords(dataset.records, { ...DEFAULT_FILTER, timeRange: '14d' });
    expect(r14d).toHaveLength(14 * 24 * 6); // 2016

    const rSingleB2 = filterRecords(dataset.records, {
      ...DEFAULT_FILTER,
      timeRange: 'single_day',
      selectedDate: '2026-09-30',
      buildingId: 'B2',
    });
    expect(rSingleB2).toHaveLength(24);

    const rPeak = filterRecords(dataset.records, { ...DEFAULT_FILTER, tariffPeriod: 'peak' });
    expect(rPeak).toHaveLength(30 * 7 * 6); // 1260 (7 peak hours/day)
  });

  it('8. builds daily (30 points) and hourly (24 points) trend series accurately', () => {
    const daily = buildTrendSeries(dataset.records, 'daily');
    expect(daily).toHaveLength(30);
    const dailyLoadSum = daily.reduce((s, d) => s + d.loadKwh, 0);
    expect(Math.abs(dailyLoadSum - dataset.ground_truth_summary.total_load_kwh)).toBeLessThanOrEqual(0.5);

    const hourly = buildTrendSeries(dataset.records, 'hourly');
    expect(hourly).toHaveLength(24);
    expect(hourly[0].label).toBe('00:00');
    expect(hourly[23].label).toBe('23:00');
  });

  it('9. detects all critical and warning overload anomalies sorted by severity', () => {
    const all = extractAnomalies(dataset.records, dataset.buildings, 'ALL');
    const crit = extractAnomalies(dataset.records, dataset.buildings, 'critical');
    const warn = extractAnomalies(dataset.records, dataset.buildings, 'warning');
    expect(all.length).toBe(dataset.ground_truth_summary.anomaly_count);
    expect(crit.length).toBe(dataset.ground_truth_summary.critical_anomaly_count);
    expect(warn.length).toBe(dataset.ground_truth_summary.warning_anomaly_count);
    expect(all[0].level).toBe('critical');
    expect(all.every((a) => a.exceedKw > 0 && a.exceedPct > 0)).toBe(true);
  });

  it('10. Round 2 storage simulator is strictly monotonic non-decreasing with capacity & exact integer-cent math', () => {
    const capacities = [100, 300, 600, 1000, 1500, 2000];
    let prevSavings = -1;
    for (const cap of capacities) {
      const sim = simulateStorageArbitrage(dataset.records, {
        capacityKwh: cap,
        maxPowerKw: 250,
        efficiencyPct: 88,
      });
      expect(sim.periodNetSavingsCents).toBeGreaterThanOrEqual(prevSavings);
      expect(sim.simulatedCostCents).toBe(sim.baselineCostCents - sim.periodNetSavingsCents);
      expect(Number.isInteger(sim.projected30dSavingsCents)).toBe(true);
      expect(sim.paybackYears).not.toBeNull();
      prevSavings = sim.periodNetSavingsCents;
    }
    const lowCap = simulateStorageArbitrage(dataset.records, {
      capacityKwh: 200,
      maxPowerKw: 250,
      efficiencyPct: 88,
    });
    const highCap = simulateStorageArbitrage(dataset.records, {
      capacityKwh: 1200,
      maxPowerKw: 250,
      efficiencyPct: 88,
    });
    expect(highCap.periodNetSavingsCents).toBeGreaterThan(lowCap.periodNetSavingsCents);
  });

  it('11. Round 2 CSV export includes UTF-8 BOM, valid header, and exact row count matching slice', () => {
    const slice = filterRecords(dataset.records, {
      ...DEFAULT_FILTER,
      timeRange: '7d',
      buildingId: 'B1',
    });
    expect(slice).toHaveLength(168);
    const csv = generateCsvContent(slice, dataset.buildings);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.trim().split('\n');
    expect(lines).toHaveLength(169); // 1 header + 168 data rows
    expect(lines[0]).toContain('timestamp,date,hour,building_id');
    expect(lines[1]).toContain('B1');
  });
});
