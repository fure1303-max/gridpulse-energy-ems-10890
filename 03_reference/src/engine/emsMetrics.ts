import type {
  AnomalyItem,
  BuildingMeta,
  FilterState,
  HeatmapCell,
  KpiSummary,
  SankeyGraph,
  SankeyLink,
  SankeyNode,
  StorageSimParams,
  StorageSimResult,
  TariffPeriod,
  TelemetryRecord,
  TrendGranularity,
  TrendPoint,
} from '../types';

export const CARBON_FACTOR_KG_PER_KWH = 0.5703;
export const PEAK_RATE_CENTS = 128;
export const FLAT_RATE_CENTS = 76;
export const VALLEY_RATE_CENTS = 38;
export const CAPEX_CENTS_PER_KWH = 125000; // ¥1,250 / kWh

export const HOUR_TO_TARIFF: Record<number, TariffPeriod> = {
  0: 'valley', 1: 'valley', 2: 'valley', 3: 'valley',
  4: 'valley', 5: 'valley', 6: 'valley', 7: 'valley',
  8: 'flat', 9: 'peak', 10: 'peak', 11: 'peak',
  12: 'flat', 13: 'flat', 14: 'flat', 15: 'flat',
  16: 'flat', 17: 'flat', 18: 'peak', 19: 'peak',
  20: 'peak', 21: 'peak', 22: 'flat', 23: 'flat',
};

export const TARIFF_LABELS: Record<TariffPeriod, string> = {
  peak: '尖峰',
  flat: '平段',
  valley: '谷段',
};

export function formatYuanFromCents(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}¥${(abs / 100).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatNumber(val: number, decimals = 1): string {
  return val.toLocaleString('zh-CN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function filterByTimeRange(
  records: TelemetryRecord[],
  timeRange: FilterState['timeRange'],
  selectedDate: string,
): TelemetryRecord[] {
  if (timeRange === '30d') return records;
  if (timeRange === '14d') return records.filter((r) => r.day_index >= 16);
  if (timeRange === '7d') return records.filter((r) => r.day_index >= 23);
  return records.filter((r) => r.date === selectedDate);
}

export function filterRecords(records: TelemetryRecord[], filter: FilterState): TelemetryRecord[] {
  let out = filterByTimeRange(records, filter.timeRange, filter.selectedDate);
  if (filter.buildingId !== 'ALL') {
    out = out.filter((r) => r.building_id === filter.buildingId);
  }
  if (filter.tariffPeriod !== 'ALL') {
    out = out.filter((r) => r.tariff_period === filter.tariffPeriod);
  }
  if (filter.selectedHour !== null) {
    out = out.filter((r) => r.hour === filter.selectedHour);
  }
  if (filter.sourceFilter === 'pv') {
    out = out.filter((r) => r.pv_gen_kwh > 0);
  } else if (filter.sourceFilter === 'grid') {
    out = out.filter((r) => r.grid_import_kwh > 0);
  } else if (filter.sourceFilter === 'ess') {
    out = out.filter((r) => r.ess_discharge_kwh > 0 || r.ess_charge_kwh > 0);
  }
  return out;
}

export function computeKpiSummary(records: TelemetryRecord[]): KpiSummary {
  let totalLoadKwh = 0;
  let peakLoadKw = 0;
  let totalPvGenKwh = 0;
  let totalPvSelfUsedKwh = 0;
  let totalPvExportKwh = 0;
  let totalEssChargeKwh = 0;
  let totalEssDischargeKwh = 0;
  let totalGridImportKwh = 0;
  let totalCostCents = 0;
  let totalCarbonKg = 0;
  let totalCarbonAvoidedKg = 0;
  let maxRowErr = 0;
  let anomalyCount = 0;
  let criticalCount = 0;
  let warningCount = 0;

  for (const r of records) {
    totalLoadKwh += r.load_kwh;
    if (r.load_kwh > peakLoadKw) peakLoadKw = r.load_kwh;
    totalPvGenKwh += r.pv_gen_kwh;
    totalPvSelfUsedKwh += r.pv_self_used_kwh;
    totalPvExportKwh += r.pv_export_kwh;
    totalEssChargeKwh += r.ess_charge_kwh;
    totalEssDischargeKwh += r.ess_discharge_kwh;
    totalGridImportKwh += r.grid_import_kwh;
    totalCostCents += r.cost_cents; // exact integer cent accumulation
    totalCarbonKg += r.carbon_kg;
    totalCarbonAvoidedKg += Number((r.pv_gen_kwh * CARBON_FACTOR_KG_PER_KWH).toFixed(4));

    const pvErr = Math.abs(r.pv_self_used_kwh + r.pv_export_kwh - r.pv_gen_kwh);
    const balErr = Math.abs(
      r.pv_self_used_kwh + r.ess_discharge_kwh + r.grid_import_kwh - (r.load_kwh + r.ess_charge_kwh),
    );
    if (pvErr > maxRowErr) maxRowErr = pvErr;
    if (balErr > maxRowErr) maxRowErr = balErr;

    if (r.anomaly_level === 'critical') {
      anomalyCount += 1;
      criticalCount += 1;
    } else if (r.anomaly_level === 'warning') {
      anomalyCount += 1;
      warningCount += 1;
    }
  }

  const pvSelfUseRatePct =
    totalPvGenKwh > 0 ? Number(((totalPvSelfUsedKwh / totalPvGenKwh) * 100).toFixed(2)) : 0;
  const pvLoadCoveragePct =
    totalLoadKwh > 0 ? Number(((totalPvSelfUsedKwh / totalLoadKwh) * 100).toFixed(2)) : 0;
  const avgPriceYuanPerKwh =
    totalGridImportKwh > 0 ? Number((totalCostCents / 100 / totalGridImportKwh).toFixed(3)) : 0;

  return {
    recordCount: records.length,
    totalLoadKwh: Number(totalLoadKwh.toFixed(3)),
    peakLoadKw: Number(peakLoadKw.toFixed(2)),
    totalPvGenKwh: Number(totalPvGenKwh.toFixed(3)),
    totalPvSelfUsedKwh: Number(totalPvSelfUsedKwh.toFixed(3)),
    totalPvExportKwh: Number(totalPvExportKwh.toFixed(3)),
    pvSelfUseRatePct,
    pvLoadCoveragePct,
    totalEssChargeKwh: Number(totalEssChargeKwh.toFixed(3)),
    totalEssDischargeKwh: Number(totalEssDischargeKwh.toFixed(3)),
    totalGridImportKwh: Number(totalGridImportKwh.toFixed(3)),
    totalCostCents,
    avgPriceYuanPerKwh,
    totalCarbonKg: Number(totalCarbonKg.toFixed(4)),
    totalCarbonAvoidedKg: Number(totalCarbonAvoidedKg.toFixed(4)),
    conservationErrorKwh: Number(maxRowErr.toFixed(6)),
    anomalyCount,
    criticalCount,
    warningCount,
  };
}

export function buildTrendSeries(
  records: TelemetryRecord[],
  granularity: TrendGranularity,
): TrendPoint[] {
  if (granularity === 'daily') {
    const byDate = new Map<string, TrendPoint>();
    for (const r of records) {
      let pt = byDate.get(r.date);
      if (!pt) {
        pt = {
          key: r.date,
          label: r.date,
          shortLabel: r.date.slice(5), // MM-DD
          date: r.date,
          loadKwh: 0,
          pvSelfUsedKwh: 0,
          essDischargeKwh: 0,
          gridImportKwh: 0,
          essChargeKwh: 0,
          costCents: 0,
          carbonKg: 0,
          anomalyCount: 0,
        };
        byDate.set(r.date, pt);
      }
      pt.loadKwh += r.load_kwh;
      pt.pvSelfUsedKwh += r.pv_self_used_kwh;
      pt.essDischargeKwh += r.ess_discharge_kwh;
      pt.gridImportKwh += r.grid_import_kwh;
      pt.essChargeKwh += r.ess_charge_kwh;
      pt.costCents += r.cost_cents;
      pt.carbonKg += r.carbon_kg;
      if (r.anomaly_level !== 'normal') pt.anomalyCount += 1;
    }
    return Array.from(byDate.values())
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((p) => ({
        ...p,
        loadKwh: Number(p.loadKwh.toFixed(2)),
        pvSelfUsedKwh: Number(p.pvSelfUsedKwh.toFixed(2)),
        essDischargeKwh: Number(p.essDischargeKwh.toFixed(2)),
        gridImportKwh: Number(p.gridImportKwh.toFixed(2)),
        essChargeKwh: Number(p.essChargeKwh.toFixed(2)),
        carbonKg: Number(p.carbonKg.toFixed(2)),
      }));
  }

  // Hourly granularity: group by hour 0..23 (exact single-day hourly curve or multi-day 24h diurnal sum/avg)
  const distinctDays = new Set(records.map((r) => r.date)).size || 1;
  const byHour = new Map<number, TrendPoint>();
  for (let h = 0; h < 24; h++) {
    const hh = String(h).padStart(2, '0');
    byHour.set(h, {
      key: `H${hh}`,
      label: `${hh}:00`,
      shortLabel: `${hh}h`,
      hour: h,
      loadKwh: 0,
      pvSelfUsedKwh: 0,
      essDischargeKwh: 0,
      gridImportKwh: 0,
      essChargeKwh: 0,
      costCents: 0,
      carbonKg: 0,
      anomalyCount: 0,
    });
  }
  for (const r of records) {
    const pt = byHour.get(r.hour)!;
    pt.loadKwh += r.load_kwh;
    pt.pvSelfUsedKwh += r.pv_self_used_kwh;
    pt.essDischargeKwh += r.ess_discharge_kwh;
    pt.gridImportKwh += r.grid_import_kwh;
    pt.essChargeKwh += r.ess_charge_kwh;
    pt.costCents += r.cost_cents;
    pt.carbonKg += r.carbon_kg;
    if (r.anomaly_level !== 'normal') pt.anomalyCount += 1;
  }

  return Array.from(byHour.values()).map((p) => ({
    ...p,
    // For multi-day hourly view, normalize to average daily hourly profile so values remain comparable in kW/h
    loadKwh: Number((p.loadKwh / distinctDays).toFixed(2)),
    pvSelfUsedKwh: Number((p.pvSelfUsedKwh / distinctDays).toFixed(2)),
    essDischargeKwh: Number((p.essDischargeKwh / distinctDays).toFixed(2)),
    gridImportKwh: Number((p.gridImportKwh / distinctDays).toFixed(2)),
    essChargeKwh: Number((p.essChargeKwh / distinctDays).toFixed(2)),
    costCents: Math.round(p.costCents / distinctDays),
    carbonKg: Number((p.carbonKg / distinctDays).toFixed(2)),
  }));
}

export function buildHeatmapMatrix(
  timeRangeRecords: TelemetryRecord[],
  buildings: BuildingMeta[],
): HeatmapCell[] {
  const bMap = new Map(buildings.map((b) => [b.id, b]));
  const acc = new Map<
    string,
    { sumLoad: number; maxLoad: number; count: number; anomalyCount: number }
  >();

  for (const r of timeRangeRecords) {
    const key = `${r.building_id}-${r.hour}`;
    let slot = acc.get(key);
    if (!slot) {
      slot = { sumLoad: 0, maxLoad: 0, count: 0, anomalyCount: 0 };
      acc.set(key, slot);
    }
    slot.sumLoad += r.load_kwh;
    if (r.load_kwh > slot.maxLoad) slot.maxLoad = r.load_kwh;
    slot.count += 1;
    if (r.anomaly_level !== 'normal') slot.anomalyCount += 1;
  }

  const rawCells: HeatmapCell[] = [];
  let globalMaxAvg = 0;

  for (const b of buildings) {
    for (let h = 0; h < 24; h++) {
      const slot = acc.get(`${b.id}-${h}`);
      const avgLoadKw = slot && slot.count > 0 ? slot.sumLoad / slot.count : 0;
      if (avgLoadKw > globalMaxAvg) globalMaxAvg = avgLoadKw;
      rawCells.push({
        buildingId: b.id,
        buildingShortName: bMap.get(b.id)?.short_name ?? b.id,
        hour: h,
        tariffPeriod: HOUR_TO_TARIFF[h],
        avgLoadKw: Number(avgLoadKw.toFixed(2)),
        totalLoadKwh: Number((slot?.sumLoad ?? 0).toFixed(2)),
        maxLoadKw: Number((slot?.maxLoad ?? 0).toFixed(2)),
        ratedLimitKw: b.rated_limit_kw,
        recordCount: slot?.count ?? 0,
        anomalyCount: slot?.anomalyCount ?? 0,
        intensity: 0,
      });
    }
  }

  const denom = globalMaxAvg > 0 ? globalMaxAvg : 1;
  return rawCells.map((cell) => ({
    ...cell,
    intensity: Number(Math.min(1, cell.avgLoadKw / denom).toFixed(4)),
  }));
}

export function buildSankeyData(
  records: TelemetryRecord[],
  buildings: BuildingMeta[],
): SankeyGraph {
  const sourceTotals = { src_pv: 0, src_grid: 0, src_ess: 0 };
  const sinkTotals = new Map<string, number>();
  for (const b of buildings) sinkTotals.set(`sink_${b.id}`, 0);
  sinkTotals.set('sink_ess_charge', 0);
  sinkTotals.set('sink_pv_export', 0);

  const linkTotals = new Map<string, number>();
  const addLink = (src: string, tgt: string, val: number) => {
    if (val <= 0) return;
    const key = `${src}__${tgt}`;
    linkTotals.set(key, (linkTotals.get(key) ?? 0) + val);
  };

  for (const r of records) {
    sourceTotals.src_pv += r.pv_gen_kwh;
    sourceTotals.src_grid += r.grid_import_kwh;
    sourceTotals.src_ess += r.ess_discharge_kwh;

    const bKey = `sink_${r.building_id}`;
    sinkTotals.set(bKey, (sinkTotals.get(bKey) ?? 0) + r.load_kwh);
    sinkTotals.set('sink_ess_charge', (sinkTotals.get('sink_ess_charge') ?? 0) + r.ess_charge_kwh);
    sinkTotals.set('sink_pv_export', (sinkTotals.get('sink_pv_export') ?? 0) + r.pv_export_kwh);

    const totalDemand = r.load_kwh + r.ess_charge_kwh;
    const loadRatio = totalDemand > 0 ? r.load_kwh / totalDemand : 1;
    const chargeRatio = totalDemand > 0 ? r.ess_charge_kwh / totalDemand : 0;

    addLink('src_pv', bKey, r.pv_self_used_kwh * loadRatio);
    addLink('src_pv', 'sink_ess_charge', r.pv_self_used_kwh * chargeRatio);
    addLink('src_pv', 'sink_pv_export', r.pv_export_kwh);

    addLink('src_grid', bKey, r.grid_import_kwh * loadRatio);
    addLink('src_grid', 'sink_ess_charge', r.grid_import_kwh * chargeRatio);

    addLink('src_ess', bKey, r.ess_discharge_kwh * loadRatio);
    addLink('src_ess', 'sink_ess_charge', r.ess_discharge_kwh * chargeRatio);
  }

  const sources: SankeyNode[] = [
    {
      id: 'src_pv',
      label: '光伏发电 (PV)',
      side: 'source',
      valueKwh: Number(sourceTotals.src_pv.toFixed(3)),
      color: '#10b981',
      filterKey: { type: 'source', value: 'pv' },
    },
    {
      id: 'src_grid',
      label: '市电购入 (Grid)',
      side: 'source',
      valueKwh: Number(sourceTotals.src_grid.toFixed(3)),
      color: '#f59e0b',
      filterKey: { type: 'source', value: 'grid' },
    },
    {
      id: 'src_ess',
      label: '储能放电 (ESS)',
      side: 'source',
      valueKwh: Number(sourceTotals.src_ess.toFixed(3)),
      color: '#818cf8',
      filterKey: { type: 'source', value: 'ess' },
    },
  ];

  const buildingColors = ['#38bdf8', '#0ea5e9', '#22d3ee', '#06b6d4', '#60a5fa', '#7dd3fc'];
  const sinks: SankeyNode[] = buildings.map((b, idx) => ({
    id: `sink_${b.id}`,
    label: b.short_name,
    side: 'sink',
    valueKwh: Number((sinkTotals.get(`sink_${b.id}`) ?? 0).toFixed(3)),
    color: buildingColors[idx % buildingColors.length],
    filterKey: { type: 'building', value: b.id },
  }));

  sinks.push(
    {
      id: 'sink_ess_charge',
      label: '储能充电',
      side: 'sink',
      valueKwh: Number((sinkTotals.get('sink_ess_charge') ?? 0).toFixed(3)),
      color: '#818cf8',
      filterKey: { type: 'source', value: 'ess' },
    },
    {
      id: 'sink_pv_export',
      label: '余电上网',
      side: 'sink',
      valueKwh: Number((sinkTotals.get('sink_pv_export') ?? 0).toFixed(3)),
      color: '#34d399',
      filterKey: { type: 'source', value: 'pv' },
    },
  );

  const srcColorMap = new Map(sources.map((s) => [s.id, s.color]));
  const links: SankeyLink[] = [];
  for (const [key, val] of linkTotals.entries()) {
    if (val < 0.001) continue;
    const [sourceId, targetId] = key.split('__');
    links.push({
      sourceId,
      targetId,
      valueKwh: Number(val.toFixed(3)),
      color: srcColorMap.get(sourceId) ?? '#38bdf8',
    });
  }

  const totalInflowKwh = Number(
    sources.reduce((s, n) => s + n.valueKwh, 0).toFixed(3),
  );
  const totalOutflowKwh = Number(
    sinks.reduce((s, n) => s + n.valueKwh, 0).toFixed(3),
  );
  const conservationDiffKwh = Number(Math.abs(totalInflowKwh - totalOutflowKwh).toFixed(4));

  return {
    sources,
    sinks,
    links,
    totalInflowKwh,
    totalOutflowKwh,
    conservationDiffKwh,
  };
}

export function extractAnomalies(
  records: TelemetryRecord[],
  buildings: BuildingMeta[],
  severityFilter: 'ALL' | 'critical' | 'warning' = 'ALL',
): AnomalyItem[] {
  const bMap = new Map(buildings.map((b) => [b.id, b]));
  const items: AnomalyItem[] = [];

  for (const r of records) {
    if (r.anomaly_level === 'normal') continue;
    if (severityFilter !== 'ALL' && r.anomaly_level !== severityFilter) continue;
    const b = bMap.get(r.building_id);
    const limit = b?.rated_limit_kw ?? 200;
    const exceedKw = Number((r.load_kwh - limit).toFixed(2));
    const exceedPct = Number(((exceedKw / limit) * 100).toFixed(1));
    const advice =
      r.anomaly_level === 'critical'
        ? `建议立即触发储能最大功率放电削峰，并将 ${b?.short_name ?? r.building_id} 非核心产线/空调负荷下调 15%–20%。`
        : `建议开启需量预警联动，将部分可平移负载延后至低谷时段（00:00–07:59）执行。`;

    items.push({
      id: r.id,
      timestamp: r.timestamp,
      date: r.date,
      hour: r.hour,
      buildingId: r.building_id,
      buildingName: b?.name ?? r.building_id,
      buildingShortName: b?.short_name ?? r.building_id,
      tariffPeriod: r.tariff_period,
      loadKw: Number(r.load_kwh.toFixed(2)),
      ratedLimitKw: limit,
      exceedKw,
      exceedPct,
      pvSelfUsedKwh: r.pv_self_used_kwh,
      essDischargeKwh: r.ess_discharge_kwh,
      gridImportKwh: r.grid_import_kwh,
      costCents: r.cost_cents,
      level: r.anomaly_level,
      reason: r.anomaly_reason ?? '多回路大功率设备并行叠峰导致瞬时需量越限',
      advice,
    });
  }

  return items.sort((a, b) => {
    if (a.level !== b.level) return a.level === 'critical' ? -1 : 1;
    return b.timestamp.localeCompare(a.timestamp);
  });
}

export function simulateStorageArbitrage(
  scopeRecords: TelemetryRecord[],
  params: StorageSimParams,
): StorageSimResult {
  const capacityKwh = Math.max(0, params.capacityKwh);
  const maxPowerKw = Math.max(0, params.maxPowerKw);
  const eff = Math.min(1, Math.max(0.5, params.efficiencyPct / 100));

  // Group records by date -> hourly aggregated grid import & exact baseline integer-cent costs
  const byDate = new Map<
    string,
    {
      peakHourlyGrid: Map<number, number>;
      baselineCostCents: number;
      peakCostCents: number;
      flatCostCents: number;
      valleyCostCents: number;
    }
  >();

  for (const r of scopeRecords) {
    let day = byDate.get(r.date);
    if (!day) {
      day = {
        peakHourlyGrid: new Map<number, number>(),
        baselineCostCents: 0,
        peakCostCents: 0,
        flatCostCents: 0,
        valleyCostCents: 0,
      };
      byDate.set(r.date, day);
    }
    day.baselineCostCents += r.cost_cents;
    if (r.tariff_period === 'peak') {
      day.peakCostCents += r.cost_cents;
      day.peakHourlyGrid.set(r.hour, (day.peakHourlyGrid.get(r.hour) ?? 0) + r.grid_import_kwh);
    } else if (r.tariff_period === 'flat') {
      day.flatCostCents += r.cost_cents;
    } else {
      day.valleyCostCents += r.cost_cents;
    }
  }

  const daysCount = Math.max(1, byDate.size);
  const deliverableCap = capacityKwh * eff;
  const maxValleyDeliverable = 8 * maxPowerKw * eff; // 8 valley hours

  let totalShiftedPeakKwh = 0;
  let totalValleyChargeAddedKwh = 0;
  let baselineCostCents = 0;
  let totalNetSavingsCents = 0;
  let peakCostBeforeCents = 0;
  let peakCostAfterCents = 0;
  let valleyCostBeforeCents = 0;
  let valleyCostAfterCents = 0;
  let flatCostCents = 0;

  for (const day of byDate.values()) {
    baselineCostCents += day.baselineCostCents;
    peakCostBeforeCents += day.peakCostCents;
    valleyCostBeforeCents += day.valleyCostCents;
    flatCostCents += day.flatCostCents;

    let dailyPeakCap = 0;
    for (const hourlyGrid of day.peakHourlyGrid.values()) {
      dailyPeakCap += Math.min(hourlyGrid, maxPowerKw);
    }

    const shiftedDay = Math.min(dailyPeakCap, deliverableCap, maxValleyDeliverable);
    const valleyChargeDay = eff > 0 ? shiftedDay / eff : 0;

    const savedPeakCents = Math.round(shiftedDay * PEAK_RATE_CENTS);
    const addedValleyCents = Math.round(valleyChargeDay * VALLEY_RATE_CENTS);
    const netDaySavingsCents = Math.max(0, savedPeakCents - addedValleyCents);

    totalShiftedPeakKwh += shiftedDay;
    totalValleyChargeAddedKwh += valleyChargeDay;
    totalNetSavingsCents += netDaySavingsCents;
    peakCostAfterCents += Math.max(0, day.peakCostCents - savedPeakCents);
    valleyCostAfterCents += day.valleyCostCents + addedValleyCents;
  }

  const simulatedCostCents = Math.max(0, baselineCostCents - totalNetSavingsCents);
  const projected30dSavingsCents = Math.round((totalNetSavingsCents / daysCount) * 30);
  const annualizedSavingsCents = Math.round((totalNetSavingsCents / daysCount) * 365);
  const capexCents = Math.round(capacityKwh * CAPEX_CENTS_PER_KWH);
  const paybackYears =
    annualizedSavingsCents > 0 ? Number((capexCents / annualizedSavingsCents).toFixed(2)) : null;

  const maxTheoreticalShift = deliverableCap * daysCount;
  const utilizationPct =
    maxTheoreticalShift > 0
      ? Number(Math.min(100, (totalShiftedPeakKwh / maxTheoreticalShift) * 100).toFixed(1))
      : 0;

  return {
    daysCount,
    shiftedPeakKwh: Number(totalShiftedPeakKwh.toFixed(2)),
    valleyChargeAddedKwh: Number(totalValleyChargeAddedKwh.toFixed(2)),
    baselineCostCents,
    simulatedCostCents,
    periodNetSavingsCents: totalNetSavingsCents,
    projected30dSavingsCents,
    annualizedSavingsCents,
    capexCents,
    paybackYears,
    peakCostBeforeCents,
    peakCostAfterCents,
    valleyCostBeforeCents,
    valleyCostAfterCents,
    flatCostCents,
    utilizationPct,
  };
}

function escapeCsvCell(value: string | number): string {
  const s = String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function generateCsvContent(
  records: TelemetryRecord[],
  buildings: BuildingMeta[],
): string {
  const bMap = new Map(buildings.map((b) => [b.id, b.name]));
  const headers = [
    'timestamp',
    'date',
    'hour',
    'building_id',
    'building_name',
    'tariff_period',
    'tariff_cents_per_kwh',
    'load_kwh',
    'pv_gen_kwh',
    'pv_self_used_kwh',
    'pv_export_kwh',
    'ess_charge_kwh',
    'ess_discharge_kwh',
    'grid_import_kwh',
    'cost_yuan',
    'cost_cents',
    'carbon_kg',
    'anomaly_level',
  ];

  const lines = [headers.join(',')];
  for (const r of records) {
    lines.push(
      [
        r.timestamp,
        r.date,
        String(r.hour).padStart(2, '0'),
        r.building_id,
        bMap.get(r.building_id) ?? r.building_id,
        r.tariff_period,
        r.tariff_cents_per_kwh,
        r.load_kwh.toFixed(3),
        r.pv_gen_kwh.toFixed(3),
        r.pv_self_used_kwh.toFixed(3),
        r.pv_export_kwh.toFixed(3),
        r.ess_charge_kwh.toFixed(3),
        r.ess_discharge_kwh.toFixed(3),
        r.grid_import_kwh.toFixed(3),
        (r.cost_cents / 100).toFixed(2),
        r.cost_cents,
        r.carbon_kg.toFixed(4),
        r.anomaly_level,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return '\uFEFF' + lines.join('\n') + '\n';
}
