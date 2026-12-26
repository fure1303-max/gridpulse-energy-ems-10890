export type TariffPeriod = 'peak' | 'flat' | 'valley';
export type AnomalyLevel = 'normal' | 'warning' | 'critical';
export type TimeRangeMode = '7d' | '14d' | '30d' | 'single_day';
export type TrendGranularity = 'daily' | 'hourly';
export type SankeySourceFilter = 'ALL' | 'pv' | 'grid' | 'ess';

export interface BuildingMeta {
  id: string;
  code: string;
  name: string;
  short_name: string;
  category: string;
  area_sqm: number;
  pv_capacity_kwp: number;
  rated_limit_kw: number;
}

export interface TariffPeriodInfo {
  label: string;
  rate_cents: number;
  rate_yuan: number;
  hours: number[];
}

export interface TariffSchedule {
  currency: string;
  unit: string;
  periods: Record<TariffPeriod, TariffPeriodInfo>;
  export_feed_in_cents: number;
}

export interface DailyWeather {
  day_index: number;
  date: string;
  weekday: number;
  is_weekend: boolean;
  weather: string;
  solar_scale: number;
  ambient_temp_c: number;
}

export interface TelemetryRecord {
  id: string;
  timestamp: string;
  date: string;
  day_index: number;
  hour: number;
  building_id: string;
  tariff_period: TariffPeriod;
  tariff_cents_per_kwh: number;
  load_kwh: number;
  pv_gen_kwh: number;
  pv_self_used_kwh: number;
  pv_export_kwh: number;
  ess_charge_kwh: number;
  ess_discharge_kwh: number;
  grid_import_kwh: number;
  cost_cents: number;
  carbon_kg: number;
  anomaly_level: AnomalyLevel;
  anomaly_reason?: string;
}

export interface GroundTruthSummary {
  record_count: number;
  days_count: number;
  buildings_count: number;
  total_load_kwh: number;
  total_pv_gen_kwh: number;
  total_pv_self_used_kwh: number;
  total_pv_export_kwh: number;
  pv_self_consumption_rate_pct: number;
  pv_load_coverage_pct: number;
  total_ess_charge_kwh: number;
  total_ess_discharge_kwh: number;
  total_grid_import_kwh: number;
  total_cost_cents: number;
  total_cost_yuan: number;
  total_carbon_kg: number;
  total_carbon_avoided_kg: number;
  max_conservation_error_kwh: number;
  anomaly_count: number;
  critical_anomaly_count: number;
  warning_anomaly_count: number;
}

export interface TelemetryDataset {
  schema_version: string;
  dataset_id: string;
  park_name: string;
  seed: number;
  date_range: {
    start: string;
    end: string;
    days: number;
  };
  carbon_factor_kg_per_kwh: number;
  tariff_schedule: TariffSchedule;
  buildings: BuildingMeta[];
  daily_weather: DailyWeather[];
  ground_truth_summary: GroundTruthSummary;
  records: TelemetryRecord[];
}

export interface FilterState {
  timeRange: TimeRangeMode;
  selectedDate: string;
  buildingId: string; // 'ALL' or 'B1'..'B6'
  tariffPeriod: 'ALL' | TariffPeriod;
  selectedHour: number | null;
  sourceFilter: SankeySourceFilter;
}

export interface KpiSummary {
  recordCount: number;
  totalLoadKwh: number;
  peakLoadKw: number;
  totalPvGenKwh: number;
  totalPvSelfUsedKwh: number;
  totalPvExportKwh: number;
  pvSelfUseRatePct: number;
  pvLoadCoveragePct: number;
  totalEssChargeKwh: number;
  totalEssDischargeKwh: number;
  totalGridImportKwh: number;
  totalCostCents: number;
  avgPriceYuanPerKwh: number;
  totalCarbonKg: number;
  totalCarbonAvoidedKg: number;
  conservationErrorKwh: number;
  anomalyCount: number;
  criticalCount: number;
  warningCount: number;
}

export interface TrendPoint {
  key: string;
  label: string;
  shortLabel: string;
  date?: string;
  hour?: number;
  loadKwh: number;
  pvSelfUsedKwh: number;
  essDischargeKwh: number;
  gridImportKwh: number;
  essChargeKwh: number;
  costCents: number;
  carbonKg: number;
  anomalyCount: number;
}

export interface HeatmapCell {
  buildingId: string;
  buildingShortName: string;
  hour: number;
  tariffPeriod: TariffPeriod;
  avgLoadKw: number;
  totalLoadKwh: number;
  maxLoadKw: number;
  ratedLimitKw: number;
  recordCount: number;
  anomalyCount: number;
  intensity: number; // 0..1
}

export interface SankeyNode {
  id: string;
  label: string;
  side: 'source' | 'sink';
  valueKwh: number;
  color: string;
  filterKey?: { type: 'source'; value: SankeySourceFilter } | { type: 'building'; value: string };
}

export interface SankeyLink {
  sourceId: string;
  targetId: string;
  valueKwh: number;
  color: string;
}

export interface SankeyGraph {
  sources: SankeyNode[];
  sinks: SankeyNode[];
  links: SankeyLink[];
  totalInflowKwh: number;
  totalOutflowKwh: number;
  conservationDiffKwh: number;
}

export interface AnomalyItem {
  id: string;
  timestamp: string;
  date: string;
  hour: number;
  buildingId: string;
  buildingName: string;
  buildingShortName: string;
  tariffPeriod: TariffPeriod;
  loadKw: number;
  ratedLimitKw: number;
  exceedKw: number;
  exceedPct: number;
  pvSelfUsedKwh: number;
  essDischargeKwh: number;
  gridImportKwh: number;
  costCents: number;
  level: 'warning' | 'critical';
  reason: string;
  advice: string;
}

export interface StorageSimParams {
  capacityKwh: number;
  maxPowerKw: number;
  efficiencyPct: number;
}

export interface StorageSimResult {
  daysCount: number;
  shiftedPeakKwh: number;
  valleyChargeAddedKwh: number;
  baselineCostCents: number;
  simulatedCostCents: number;
  periodNetSavingsCents: number;
  projected30dSavingsCents: number;
  annualizedSavingsCents: number;
  capexCents: number;
  paybackYears: number | null;
  peakCostBeforeCents: number;
  peakCostAfterCents: number;
  valleyCostBeforeCents: number;
  valleyCostAfterCents: number;
  flatCostCents: number;
  utilizationPct: number;
}
