#!/usr/bin/env python3
"""
generate_inputs.py — Deterministic input generator for GridPulse EMS (Order #10890 / #02096).
Generates:
  1. 02_inputs/telemetry_4320.json (exact 6 buildings x 30 days x 24 hours = 4,320 hourly records)
  2. 02_inputs/wireframe_desktop.svg (1440x900 dark industrial EMS wireframe)
  3. 02_inputs/wireframe_mobile.svg (390x844 mobile responsive EMS wireframe)
  4. Syncs exact byte-identical copy to 03_reference/src/data/telemetry_4320.json

Zero external dependencies (Python 3 standard library only). Fixed seed = 10890.
"""

from __future__ import annotations

import json
import math
import random
import shutil
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

SEED = 10890
CARBON_FACTOR_KG_PER_KWH = 0.5703
START_DATE = date(2026, 9, 1)
NUM_DAYS = 30
HOURS_PER_DAY = 24

TARIFF_SCHEDULE = {
    "currency": "CNY",
    "unit": "cents_per_kwh",
    "periods": {
        "peak": {
            "label": "尖峰时段",
            "rate_cents": 128,
            "rate_yuan": 1.28,
            "hours": [9, 10, 11, 18, 19, 20, 21],
        },
        "flat": {
            "label": "平时段",
            "rate_cents": 76,
            "rate_yuan": 0.76,
            "hours": [8, 12, 13, 14, 15, 16, 17, 22, 23],
        },
        "valley": {
            "label": "低谷时段",
            "rate_cents": 38,
            "rate_yuan": 0.38,
            "hours": [0, 1, 2, 3, 4, 5, 6, 7],
        },
    },
    "export_feed_in_cents": 38,
}

HOUR_TO_PERIOD: dict[int, str] = {}
for _p_key, _p_val in TARIFF_SCHEDULE["periods"].items():
    for _h in _p_val["hours"]:
        HOUR_TO_PERIOD[_h] = _p_key

BUILDINGS = [
    {
        "id": "B1",
        "code": "A1",
        "name": "A1 精密智造车间",
        "short_name": "A1 智造车间",
        "category": "精密制造",
        "area_sqm": 14500,
        "pv_capacity_kwp": 140.0,
        "rated_limit_kw": 255.0,
        "base_load_kw": 92.0,
        "peak_add_kw": 128.0,
        "weekend_scale": 0.78,
        "ess_share_weight": 0.24,
    },
    {
        "id": "B2",
        "code": "B2",
        "name": "B2 算力数据中心",
        "short_name": "B2 算力中心",
        "category": "数据算力",
        "area_sqm": 6800,
        "pv_capacity_kwp": 90.0,
        "rated_limit_kw": 315.0,
        "base_load_kw": 236.0,
        "peak_add_kw": 54.0,
        "weekend_scale": 0.97,
        "ess_share_weight": 0.26,
    },
    {
        "id": "B3",
        "code": "C3",
        "name": "C3 研发测试大楼",
        "short_name": "C3 研发大楼",
        "category": "研发实验",
        "area_sqm": 9200,
        "pv_capacity_kwp": 120.0,
        "rated_limit_kw": 170.0,
        "base_load_kw": 44.0,
        "peak_add_kw": 98.0,
        "weekend_scale": 0.56,
        "ess_share_weight": 0.14,
    },
    {
        "id": "B4",
        "code": "D4",
        "name": "D4 智能冷链物流仓",
        "short_name": "D4 冷链物流",
        "category": "仓储冷链",
        "area_sqm": 18200,
        "pv_capacity_kwp": 185.0,
        "rated_limit_kw": 210.0,
        "base_load_kw": 115.0,
        "peak_add_kw": 72.0,
        "weekend_scale": 0.90,
        "ess_share_weight": 0.16,
    },
    {
        "id": "B5",
        "code": "E5",
        "name": "E5 综合办公行政楼",
        "short_name": "E5 办公行政",
        "category": "行政办公",
        "area_sqm": 8400,
        "pv_capacity_kwp": 110.0,
        "rated_limit_kw": 135.0,
        "base_load_kw": 28.0,
        "peak_add_kw": 82.0,
        "weekend_scale": 0.42,
        "ess_share_weight": 0.08,
    },
    {
        "id": "B6",
        "code": "F6",
        "name": "F6 共享公辅与充电站",
        "short_name": "F6 公辅充电",
        "category": "公辅能源",
        "area_sqm": 7600,
        "pv_capacity_kwp": 165.0,
        "rated_limit_kw": 185.0,
        "base_load_kw": 68.0,
        "peak_add_kw": 86.0,
        "weekend_scale": 0.84,
        "ess_share_weight": 0.12,
    },
]

# Deterministic realistic overload spikes: (day_offset 0..29, hour, building_id, multiplier_over_limit, cause)
INJECTED_SPIKES = [
    (1, 10, "B1", 1.19, "CNC 五轴产线与热处理炉并发满载"),
    (2, 14, "B2", 1.09, "AI 推理集群批处理叠加制冷机组高峰"),
    (4, 19, "B6", 1.21, "晚高峰重卡快充桩并发满功率输出"),
    (5, 11, "B3", 1.08, "环境舱高低温循环测试满载启动"),
    (7, 10, "B1", 1.11, "冲压与表面处理车间换班并行运行"),
    (8, 19, "B4", 1.18, "冷链深冷库化霜回温压缩机齐启"),
    (10, 15, "B5", 1.07, "园区峰会期间中央空调与会议大屏满载"),
    (11, 20, "B2", 1.17, "夜间模型训练任务触发液冷泵全速运行"),
    (13, 10, "B3", 1.16, "电磁兼容实验室大功率射频功放联调"),
    (14, 18, "B6", 1.10, "班车集中回场快充与空压机群叠峰"),
    (16, 11, "B1", 1.23, "紧急赶工订单双线满负荷并发越限"),
    (17, 13, "B4", 1.09, "午间冷链装卸月台频启门引发冷损激增"),
    (19, 19, "B2", 1.12, "异地灾备全量同步叠加制冷主机启动"),
    (20, 10, "B5", 1.16, "高温预警日办公楼冷水机组超限运行"),
    (22, 20, "B1", 1.18, "夜班精密磨削线与除尘风机同步尖峰"),
    (23, 11, "B4", 1.11, "生鲜冷链集中入库预冷负荷跃升"),
    (24, 19, "B6", 1.22, "晚尖峰快充集群与循环水泵并发越限"),
    (25, 14, "B3", 1.08, "电机台架耐久测试峰值回馈吸收异常"),
    (26, 10, "B2", 1.20, "算力集群满载压测触发二级越限告警"),
    (27, 18, "B1", 1.13, "晚峰前产线集中收尾与烘箱保温叠峰"),
    (28, 19, "B4", 1.19, "高湿天气冷库除湿与压缩机群双峰叠加"),
    (28, 11, "B5", 1.09, "季度结算日办公区空调与照明全开"),
    (29, 10, "B1", 1.24, "月末交付冲刺双产线同步满载严重越限"),
    (29, 20, "B6", 1.17, "月末物流车队夜间集中补能越限"),
]

SPIKE_MAP = {(d, h, b): (mult, cause) for (d, h, b, mult, cause) in INJECTED_SPIKES}


def hourly_load_shape(building_id: str, hour: int) -> float:
    """Normalized 0..1 hourly diurnal demand factor tailored to each building's industrial profile."""
    if building_id == "B1":  # Two-shift manufacturing (08-12, 13-21)
        curve = [
            0.10, 0.08, 0.08, 0.08, 0.10, 0.14, 0.22, 0.45,
            0.78, 0.94, 0.98, 0.92, 0.68, 0.84, 0.91, 0.89,
            0.85, 0.78, 0.86, 0.90, 0.76, 0.52, 0.28, 0.15,
        ]
    elif building_id == "B2":  # 24/7 Data center with midday cooling rise & evening batch
        curve = [
            0.48, 0.45, 0.44, 0.44, 0.46, 0.50, 0.54, 0.62,
            0.72, 0.82, 0.88, 0.90, 0.92, 0.95, 0.96, 0.94,
            0.88, 0.82, 0.86, 0.91, 0.89, 0.76, 0.64, 0.55,
        ]
    elif building_id == "B3":  # R&D lab 09-19
        curve = [
            0.06, 0.05, 0.05, 0.05, 0.05, 0.08, 0.14, 0.30,
            0.62, 0.88, 0.96, 0.92, 0.72, 0.85, 0.94, 0.90,
            0.82, 0.68, 0.48, 0.34, 0.22, 0.14, 0.09, 0.07,
        ]
    elif building_id == "B4":  # Cold chain logistics (high noon heat + morning/evening dispatch)
        curve = [
            0.28, 0.26, 0.25, 0.26, 0.30, 0.40, 0.52, 0.64,
            0.74, 0.82, 0.88, 0.92, 0.95, 0.98, 0.94, 0.88,
            0.82, 0.78, 0.84, 0.88, 0.72, 0.56, 0.42, 0.32,
        ]
    elif building_id == "B5":  # Admin office 08-18
        curve = [
            0.04, 0.04, 0.04, 0.04, 0.04, 0.06, 0.12, 0.32,
            0.74, 0.92, 0.96, 0.90, 0.68, 0.84, 0.94, 0.92,
            0.82, 0.64, 0.36, 0.22, 0.12, 0.08, 0.06, 0.05,
        ]
    else:  # B6 Utility & EV fast-charging hub (morning + evening charging waves)
        curve = [
            0.22, 0.18, 0.16, 0.18, 0.22, 0.30, 0.44, 0.62,
            0.78, 0.86, 0.82, 0.76, 0.68, 0.72, 0.74, 0.76,
            0.78, 0.84, 0.95, 0.98, 0.88, 0.68, 0.46, 0.30,
        ]
    return curve[hour]


def solar_irradiance_factor(hour: int) -> float:
    """Smooth daylight solar curve peaking at 12:30 (hours 6..18)."""
    if hour < 6 or hour > 18:
        return 0.0
    x = (hour - 6.0) / 12.0 * math.pi
    return max(0.0, math.sin(x) ** 1.35)


def generate_dataset() -> dict:
    rng = random.Random(SEED)

    # Pre-generate daily weather cloudiness & temperature factors (30 days)
    daily_weather = []
    for d in range(NUM_DAYS):
        cur_date = START_DATE + timedelta(days=d)
        # Mix sunny, partly cloudy, and occasional overcast days
        weather_roll = rng.random()
        if weather_roll < 0.52:
            solar_scale = rng.uniform(0.84, 0.98)
            weather_label = "晴朗"
        elif weather_roll < 0.84:
            solar_scale = rng.uniform(0.58, 0.82)
            weather_label = "多云"
        else:
            solar_scale = rng.uniform(0.28, 0.52)
            weather_label = "阴雨"
        ambient_temp = round(23.5 + 4.5 * math.sin(d / 5.2) + rng.uniform(-1.2, 1.4), 1)
        daily_weather.append({
            "day_index": d,
            "date": cur_date.isoformat(),
            "weekday": cur_date.weekday(),  # 0=Mon..6=Sun
            "is_weekend": cur_date.weekday() >= 5,
            "weather": weather_label,
            "solar_scale": round(solar_scale, 3),
            "ambient_temp_c": ambient_temp,
        })

    records = []
    # Summary accumulators
    total_load = 0.0
    total_pv_gen = 0.0
    total_pv_self = 0.0
    total_pv_export = 0.0
    total_ess_charge = 0.0
    total_ess_discharge = 0.0
    total_grid_import = 0.0
    total_cost_cents = 0
    total_carbon_kg = 0.0
    total_carbon_avoided_kg = 0.0
    max_conservation_err = 0.0
    anomaly_count = 0
    critical_anomaly_count = 0
    warning_anomaly_count = 0

    per_building_totals = {
        b["id"]: {
            "load_kwh": 0.0,
            "pv_gen_kwh": 0.0,
            "pv_self_used_kwh": 0.0,
            "pv_export_kwh": 0.0,
            "ess_charge_kwh": 0.0,
            "ess_discharge_kwh": 0.0,
            "grid_import_kwh": 0.0,
            "cost_cents": 0,
            "carbon_kg": 0.0,
            "anomaly_count": 0,
        }
        for b in BUILDINGS
    }

    per_period_totals = {
        p: {"load_kwh": 0.0, "grid_import_kwh": 0.0, "cost_cents": 0, "record_count": 0}
        for p in ("peak", "flat", "valley")
    }

    for d in range(NUM_DAYS):
        w = daily_weather[d]
        cur_date_str = w["date"]
        temp_load_boost = 1.0 + max(0.0, (w["ambient_temp_c"] - 25.0) * 0.012)

        for hour in range(HOURS_PER_DAY):
            period = HOUR_TO_PERIOD[hour]
            tariff_cents = TARIFF_SCHEDULE["periods"][period]["rate_cents"]
            irrad = solar_irradiance_factor(hour)
            # Small hourly cloud ripple
            hour_cloud_jitter = rng.uniform(0.92, 1.06) if irrad > 0 else 0.0
            ts = f"{cur_date_str}T{hour:02d}:00:00+08:00"

            for b in BUILDINGS:
                bid = b["id"]
                shape = hourly_load_shape(bid, hour)
                wk_factor = b["weekend_scale"] if w["is_weekend"] else 1.0
                noise = rng.uniform(0.94, 1.06)

                raw_load = (b["base_load_kw"] + b["peak_add_kw"] * shape) * wk_factor * temp_load_boost * noise
                # Keep normal hours comfortably below rated limit unless injected spike
                normal_cap = b["rated_limit_kw"] * 0.96
                raw_load = min(raw_load, normal_cap)

                spike_cause = None
                if (d, hour, bid) in SPIKE_MAP:
                    mult, spike_cause = SPIKE_MAP[(d, hour, bid)]
                    raw_load = b["rated_limit_kw"] * mult

                load_kwh = round(raw_load, 3)

                # Solar PV generation
                raw_pv = b["pv_capacity_kwp"] * irrad * w["solar_scale"] * hour_cloud_jitter
                pv_gen_kwh = round(max(0.0, raw_pv), 3)

                # Microgrid ESS schedule (valley grid charge 01..05, midday PV surplus charge 12..14, peak discharge 09..11 & 18..21)
                raw_ess_charge = 0.0
                raw_ess_discharge = 0.0
                if hour in (1, 2, 3, 4, 5):
                    raw_ess_charge = (46.0 * b["ess_share_weight"]) * rng.uniform(0.88, 1.12)
                elif hour in (12, 13, 14) and pv_gen_kwh > load_kwh * 0.65:
                    raw_ess_charge = min((pv_gen_kwh - load_kwh * 0.55) * 0.65, 38.0 * b["ess_share_weight"])
                elif period == "peak":
                    raw_ess_discharge = (72.0 * b["ess_share_weight"]) * rng.uniform(0.85, 1.15)

                ess_charge_kwh = round(max(0.0, raw_ess_charge), 3)

                # Strict conservation enforcement:
                # 1. Total electrical demand = load + ess_charge
                # 2. PV self-used absorbs up to total demand; rest is PV export
                # 3. ESS discharge covers part of remaining demand (0 when charging)
                # 4. Grid import balances remaining demand exactly
                total_demand = round(load_kwh + ess_charge_kwh, 3) + 0.0
                pv_self_used_kwh = round(min(pv_gen_kwh, total_demand), 3) + 0.0
                pv_export_kwh = round(max(0.0, pv_gen_kwh - pv_self_used_kwh), 3) + 0.0

                remaining_after_pv = round(max(0.0, total_demand - pv_self_used_kwh), 3) + 0.0
                if ess_charge_kwh > 0:
                    ess_discharge_kwh = 0.0
                else:
                    ess_discharge_kwh = round(min(max(0.0, raw_ess_discharge), remaining_after_pv), 3) + 0.0

                grid_import_kwh = round(max(0.0, total_demand - pv_self_used_kwh - ess_discharge_kwh), 3) + 0.0

                # Verify conservation error
                err_pv = abs((pv_self_used_kwh + pv_export_kwh) - pv_gen_kwh)
                err_bal = abs((pv_self_used_kwh + ess_discharge_kwh + grid_import_kwh) - (load_kwh + ess_charge_kwh))
                max_conservation_err = max(max_conservation_err, err_pv, err_bal)
                assert err_pv <= 0.001, f"PV conservation error {err_pv}"
                assert err_bal <= 0.001, f"Balance conservation error {err_bal}"
                assert grid_import_kwh >= 0.0 and pv_export_kwh >= 0.0

                # Integer-cent billing (ROUND_HALF_UP matches JS Math.round exactly on .5 ties) & carbon accounting
                cost_cents = int(
                    (Decimal(f"{grid_import_kwh:.3f}") * Decimal(tariff_cents)).quantize(
                        Decimal("1"), rounding=ROUND_HALF_UP
                    )
                )
                carbon_kg = round(grid_import_kwh * CARBON_FACTOR_KG_PER_KWH, 4)
                carbon_avoided_kg = round(pv_gen_kwh * CARBON_FACTOR_KG_PER_KWH, 4)

                # Overload anomaly classification
                limit_kw = b["rated_limit_kw"]
                if load_kwh > limit_kw * 1.15:
                    anomaly_level = "critical"
                    anomaly_count += 1
                    critical_anomaly_count += 1
                    per_building_totals[bid]["anomaly_count"] += 1
                elif load_kwh > limit_kw:
                    anomaly_level = "warning"
                    anomaly_count += 1
                    warning_anomaly_count += 1
                    per_building_totals[bid]["anomaly_count"] += 1
                else:
                    anomaly_level = "normal"

                rec = {
                    "id": f"{cur_date_str}-{hour:02d}-{bid}",
                    "timestamp": ts,
                    "date": cur_date_str,
                    "day_index": d,
                    "hour": hour,
                    "building_id": bid,
                    "tariff_period": period,
                    "tariff_cents_per_kwh": tariff_cents,
                    "load_kwh": load_kwh,
                    "pv_gen_kwh": pv_gen_kwh,
                    "pv_self_used_kwh": pv_self_used_kwh,
                    "pv_export_kwh": pv_export_kwh,
                    "ess_charge_kwh": ess_charge_kwh,
                    "ess_discharge_kwh": ess_discharge_kwh,
                    "grid_import_kwh": grid_import_kwh,
                    "cost_cents": cost_cents,
                    "carbon_kg": carbon_kg,
                    "anomaly_level": anomaly_level,
                }
                if spike_cause is not None:
                    rec["anomaly_reason"] = spike_cause

                records.append(rec)

                # Accumulate ground truth
                total_load += load_kwh
                total_pv_gen += pv_gen_kwh
                total_pv_self += pv_self_used_kwh
                total_pv_export += pv_export_kwh
                total_ess_charge += ess_charge_kwh
                total_ess_discharge += ess_discharge_kwh
                total_grid_import += grid_import_kwh
                total_cost_cents += cost_cents
                total_carbon_kg += carbon_kg
                total_carbon_avoided_kg += carbon_avoided_kg

                bt = per_building_totals[bid]
                bt["load_kwh"] += load_kwh
                bt["pv_gen_kwh"] += pv_gen_kwh
                bt["pv_self_used_kwh"] += pv_self_used_kwh
                bt["pv_export_kwh"] += pv_export_kwh
                bt["ess_charge_kwh"] += ess_charge_kwh
                bt["ess_discharge_kwh"] += ess_discharge_kwh
                bt["grid_import_kwh"] += grid_import_kwh
                bt["cost_cents"] += cost_cents
                bt["carbon_kg"] += carbon_kg

                pt = per_period_totals[period]
                pt["load_kwh"] += load_kwh
                pt["grid_import_kwh"] += grid_import_kwh
                pt["cost_cents"] += cost_cents
                pt["record_count"] += 1

    # Round summary floats
    for bt in per_building_totals.values():
        for k in (
            "load_kwh",
            "pv_gen_kwh",
            "pv_self_used_kwh",
            "pv_export_kwh",
            "ess_charge_kwh",
            "ess_discharge_kwh",
            "grid_import_kwh",
            "carbon_kg",
        ):
            bt[k] = round(bt[k], 3)

    for pt in per_period_totals.values():
        pt["load_kwh"] = round(pt["load_kwh"], 3)
        pt["grid_import_kwh"] = round(pt["grid_import_kwh"], 3)

    ground_truth_summary = {
        "record_count": len(records),
        "days_count": NUM_DAYS,
        "buildings_count": len(BUILDINGS),
        "total_load_kwh": round(total_load, 3),
        "total_pv_gen_kwh": round(total_pv_gen, 3),
        "total_pv_self_used_kwh": round(total_pv_self, 3),
        "total_pv_export_kwh": round(total_pv_export, 3),
        "pv_self_consumption_rate_pct": round((total_pv_self / total_pv_gen) * 100.0, 2) if total_pv_gen > 0 else 0.0,
        "pv_load_coverage_pct": round((total_pv_self / total_load) * 100.0, 2) if total_load > 0 else 0.0,
        "total_ess_charge_kwh": round(total_ess_charge, 3),
        "total_ess_discharge_kwh": round(total_ess_discharge, 3),
        "total_grid_import_kwh": round(total_grid_import, 3),
        "total_cost_cents": total_cost_cents,
        "total_cost_yuan": round(total_cost_cents / 100.0, 2),
        "total_carbon_kg": round(total_carbon_kg, 4),
        "total_carbon_avoided_kg": round(total_carbon_avoided_kg, 4),
        "max_conservation_error_kwh": round(max_conservation_err, 6),
        "anomaly_count": anomaly_count,
        "critical_anomaly_count": critical_anomaly_count,
        "warning_anomaly_count": warning_anomaly_count,
        "per_building": per_building_totals,
        "per_period": per_period_totals,
    }

    return {
        "schema_version": "1.0.0",
        "dataset_id": "gridpulse-ems-10890-seed10890",
        "park_name": "智碳零碳示范工业园区（GridPulse Park）",
        "seed": SEED,
        "date_range": {
            "start": START_DATE.isoformat(),
            "end": (START_DATE + timedelta(days=NUM_DAYS - 1)).isoformat(),
            "days": NUM_DAYS,
        },
        "carbon_factor_kg_per_kwh": CARBON_FACTOR_KG_PER_KWH,
        "tariff_schedule": TARIFF_SCHEDULE,
        "buildings": [
            {
                "id": b["id"],
                "code": b["code"],
                "name": b["name"],
                "short_name": b["short_name"],
                "category": b["category"],
                "area_sqm": b["area_sqm"],
                "pv_capacity_kwp": b["pv_capacity_kwp"],
                "rated_limit_kw": b["rated_limit_kw"],
            }
            for b in BUILDINGS
        ],
        "daily_weather": daily_weather,
        "ground_truth_summary": ground_truth_summary,
        "records": records,
    }


def build_desktop_wireframe_svg() -> str:
    return """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 900" width="1440" height="900">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#090e17"/>
      <stop offset="100%" stop-color="#0d1525"/>
    </linearGradient>
    <linearGradient id="areaCyan" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.02"/>
    </linearGradient>
    <linearGradient id="areaGreen" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#10b981" stop-opacity="0.5"/>
      <stop offset="100%" stop-color="#10b981" stop-opacity="0.08"/>
    </linearGradient>
  </defs>
  <rect width="1440" height="900" fill="url(#bgGrad)"/>
  <!-- Header -->
  <rect x="24" y="16" width="1392" height="56" rx="10" fill="#111827" stroke="#334155" stroke-width="1"/>
  <circle cx="52" cy="44" r="10" fill="#10b981" opacity="0.2" stroke="#10b981" stroke-width="2"/>
  <text x="74" y="42" fill="#f1f5f9" font-family="system-ui,sans-serif" font-size="16" font-weight="700">GridPulse EMS · 智碳园区微电网能耗监控大屏（1440×900 桌面线框参考）</text>
  <text x="74" y="59" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="11">6 栋厂房 × 30 天 × 24 小时 = 4,320 条遥测 · 离线确定性引擎</text>
  <rect x="1256" y="28" width="144" height="32" rx="6" fill="#0ea5e9" opacity="0.2" stroke="#38bdf8"/>
  <text x="1328" y="49" text-anchor="middle" fill="#38bdf8" font-family="system-ui,sans-serif" font-size="12" font-weight="600">导出 CSV 报表</text>
  <!-- Filter Bar -->
  <rect x="24" y="82" width="1392" height="46" rx="8" fill="#111827" stroke="#334155"/>
  <text x="42" y="110" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="12">时间范围：[ 7d | 14d | 30d | 单日 ]   厂房筛选：[ 全部 6 栋 v ]   电价时段：[ 全时段 | 尖峰 | 平段 | 谷段 ]</text>
  <rect x="1296" y="92" width="104" height="26" rx="5" fill="#1e293b" stroke="#475569"/>
  <text x="1348" y="109" text-anchor="middle" fill="#f1f5f9" font-family="system-ui,sans-serif" font-size="11">一键重置筛选</text>
  <!-- 5 KPI Cards -->
  <g transform="translate(24,138)">
    <rect x="0" y="0" width="268" height="84" rx="10" fill="#111827" stroke="#334155"/>
    <text x="16" y="26" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="12">总用电负荷 (Total Load)</text>
    <text x="16" y="56" fill="#38bdf8" font-family="monospace" font-size="22" font-weight="700">XXX,XXX.X kWh</text>
    <rect x="281" y="0" width="268" height="84" rx="10" fill="#111827" stroke="#334155"/>
    <text x="297" y="26" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="12">光伏发电 &amp; 自发自用率</text>
    <text x="297" y="56" fill="#10b981" font-family="monospace" font-size="22" font-weight="700">XX,XXX kWh · XX%</text>
    <rect x="562" y="0" width="268" height="84" rx="10" fill="#111827" stroke="#334155"/>
    <text x="578" y="26" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="12">电网净购电 &amp; 储能放电</text>
    <text x="578" y="56" fill="#818cf8" font-family="monospace" font-size="22" font-weight="700">XXX,XXX.X kWh</text>
    <rect x="843" y="0" width="268" height="84" rx="10" fill="#111827" stroke="#334155"/>
    <text x="859" y="26" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="12">分时峰谷电费 (整数分核算)</text>
    <text x="859" y="56" fill="#f59e0b" font-family="monospace" font-size="22" font-weight="700">¥XXX,XXX.XX</text>
    <rect x="1124" y="0" width="268" height="84" rx="10" fill="#111827" stroke="#334155"/>
    <text x="1140" y="26" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="12">碳排放 &amp; 绿电减碳量</text>
    <text x="1140" y="56" fill="#f1f5f9" font-family="monospace" font-size="22" font-weight="700">XX,XXX kgCO2e</text>
  </g>
  <!-- Row 2: Trend Area (Left 7 cols) + Energy Sankey (Right 5 cols) -->
  <rect x="24" y="234" width="800" height="256" rx="10" fill="#111827" stroke="#334155"/>
  <text x="42" y="260" fill="#f1f5f9" font-family="system-ui,sans-serif" font-size="14" font-weight="600">总负荷与光伏自发自用 / 储能堆叠面积趋势图 [日粒度 | 时粒度]</text>
  <path d="M 54 456 L 54 340 Q 210 290 380 326 T 790 315 L 790 456 Z" fill="url(#areaCyan)"/>
  <path d="M 54 456 L 54 410 Q 240 365 420 390 T 790 382 L 790 456 Z" fill="url(#areaGreen)"/>
  <polyline points="54,340 160,315 280,322 410,305 560,330 690,312 790,315" fill="none" stroke="#38bdf8" stroke-width="2.5"/>

  <rect x="838" y="234" width="578" height="256" rx="10" fill="#111827" stroke="#334155"/>
  <text x="856" y="260" fill="#f1f5f9" font-family="system-ui,sans-serif" font-size="14" font-weight="600">微电网能量流向桑基图 (Sankey: 源端 -&gt; 6 栋厂房 / 储能充电 / 上网)</text>
  <rect x="872" y="286" width="16" height="58" rx="3" fill="#10b981"/>
  <rect x="872" y="356" width="16" height="84" rx="3" fill="#f59e0b"/>
  <rect x="872" y="450" width="16" height="24" rx="3" fill="#818cf8"/>
  <path d="M 888 315 C 1070 315 1130 302 1290 302" stroke="#10b981" stroke-width="18" fill="none" opacity="0.35"/>
  <path d="M 888 398 C 1070 398 1130 370 1290 370" stroke="#f59e0b" stroke-width="24" fill="none" opacity="0.35"/>
  <path d="M 888 462 C 1070 462 1130 442 1290 442" stroke="#818cf8" stroke-width="12" fill="none" opacity="0.35"/>
  <rect x="1290" y="286" width="14" height="184" rx="3" fill="#38bdf8" opacity="0.8"/>

  <!-- Row 3: 6x24 Heatmap (Left 7 cols) + Anomaly Panel (Right 5 cols) -->
  <rect x="24" y="502" width="800" height="226" rx="10" fill="#111827" stroke="#334155"/>
  <text x="42" y="528" fill="#f1f5f9" font-family="system-ui,sans-serif" font-size="14" font-weight="600">6 栋建筑 × 24 小时能耗热力矩阵（144 格点击交叉筛选）</text>
  <rect x="110" y="546" width="690" height="156" rx="4" fill="#0f172a" stroke="#1e293b"/>
  <text x="455" y="628" text-anchor="middle" fill="#64748b" font-family="monospace" font-size="13">[ B1..B6 × 00:00..23:00 = 144 Interactive Cells ]</text>

  <rect x="838" y="502" width="578" height="226" rx="10" fill="#111827" stroke="#334155"/>
  <text x="856" y="528" fill="#f1f5f9" font-family="system-ui,sans-serif" font-size="14" font-weight="600">异常峰值越限告警列表 &amp; 下钻详情 (支持已确认持久化)</text>
  <rect x="856" y="544" width="542" height="44" rx="6" fill="#1e1b2e" stroke="#f43f5e" stroke-opacity="0.5"/>
  <text x="870" y="571" fill="#fda4af" font-family="system-ui,sans-serif" font-size="12">[严重越限] A1 精密智造车间 · 负荷超限 +24% · [定位下钻] [确认处理]</text>
  <rect x="856" y="598" width="542" height="44" rx="6" fill="#1f1d18" stroke="#f59e0b" stroke-opacity="0.5"/>
  <text x="870" y="625" fill="#fcd34d" font-family="system-ui,sans-serif" font-size="12">[峰值预警] B2 算力数据中心 · 负荷超限 +12% · [定位下钻] [确认处理]</text>
  <rect x="856" y="652" width="542" height="60" rx="6" fill="#0f172a" stroke="#334155"/>
  <text x="870" y="686" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="12">下钻详情卡片：异常归因 · 分时负荷/光伏/购电拆解 · 调度建议</text>

  <!-- Row 4: Round 2 Storage Simulator -->
  <rect x="24" y="740" width="1392" height="142" rx="10" fill="#111827" stroke="#818cf8" stroke-opacity="0.5"/>
  <text x="42" y="766" fill="#f1f5f9" font-family="system-ui,sans-serif" font-size="14" font-weight="600">Round 2 · 储能削峰填谷收益模拟器（容量 kWh / 最大功率 kW / 充放效率 % 实时整数分重算）</text>
  <text x="42" y="806" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="12">[ 滑块1: 储能容量 100..2000 kWh ]   [ 滑块2: 最大充放功率 50..600 kW ]   [ 滑块3: 充放效率 75..96% ]</text>
  <text x="42" y="848" fill="#10b981" font-family="monospace" font-size="14" font-weight="700">可转移尖峰电量 | 模拟前/后电费 | 30 天净节电额 | 年化收益 &amp; 静态回收期 + 前后对比条形图</text>
</svg>
"""


def build_mobile_wireframe_svg() -> str:
    return """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 844" width="390" height="844">
  <rect width="390" height="844" fill="#090e17"/>
  <!-- Header -->
  <rect x="12" y="12" width="366" height="64" rx="10" fill="#111827" stroke="#334155"/>
  <text x="26" y="38" fill="#f1f5f9" font-family="system-ui,sans-serif" font-size="14" font-weight="700">GridPulse EMS · 智碳园区监控</text>
  <text x="26" y="58" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="11">390×844 移动单列流式线框 · 零横向溢出</text>
  <!-- Filter -->
  <rect x="12" y="86" width="366" height="74" rx="8" fill="#111827" stroke="#334155"/>
  <text x="26" y="112" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="11">时间 [7d|14d|30d] · 厂房 [全部 v] · 时段 [全|峰|平|谷]</text>
  <text x="26" y="142" fill="#38bdf8" font-family="system-ui,sans-serif" font-size="11">[ 重置筛选 ]   [ 导出 CSV 报表 ]</text>
  <!-- KPI 2-col stacked -->
  <rect x="12" y="170" width="178" height="68" rx="8" fill="#111827" stroke="#334155"/>
  <text x="24" y="196" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="11">总用电负荷</text>
  <text x="24" y="222" fill="#38bdf8" font-family="monospace" font-size="15" font-weight="700">XXX,XXX kWh</text>
  <rect x="200" y="170" width="178" height="68" rx="8" fill="#111827" stroke="#334155"/>
  <text x="212" y="196" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="11">光伏发电 / 自用率</text>
  <text x="212" y="222" fill="#10b981" font-family="monospace" font-size="15" font-weight="700">XX,XXX kWh</text>
  <rect x="12" y="246" width="178" height="68" rx="8" fill="#111827" stroke="#334155"/>
  <text x="24" y="272" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="11">电网净购电</text>
  <text x="24" y="298" fill="#818cf8" font-family="monospace" font-size="15" font-weight="700">XXX,XXX kWh</text>
  <rect x="200" y="246" width="178" height="68" rx="8" fill="#111827" stroke="#334155"/>
  <text x="212" y="272" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="11">分时电费 / 碳排</text>
  <text x="212" y="298" fill="#f59e0b" font-family="monospace" font-size="15" font-weight="700">¥XXX,XXX</text>
  <!-- Trend Chart -->
  <rect x="12" y="324" width="366" height="148" rx="10" fill="#111827" stroke="#334155"/>
  <text x="24" y="348" fill="#f1f5f9" font-family="system-ui,sans-serif" font-size="12" font-weight="600">总负荷与光伏/储能堆叠面积趋势图</text>
  <polyline points="26,440 86,410 156,422 226,396 296,416 360,398" fill="none" stroke="#38bdf8" stroke-width="2"/>
  <!-- Sankey -->
  <rect x="12" y="482" width="366" height="114" rx="10" fill="#111827" stroke="#334155"/>
  <text x="24" y="506" fill="#f1f5f9" font-family="system-ui,sans-serif" font-size="12" font-weight="600">微电网能量流向桑基图 (Sankey)</text>
  <text x="24" y="544" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="11">光伏 + 市电 + 储能放电 -&gt; 6 栋厂房 + 储能充电 + 上网</text>
  <!-- Heatmap + Anomaly -->
  <rect x="12" y="606" width="366" height="106" rx="10" fill="#111827" stroke="#334155"/>
  <text x="24" y="630" fill="#f1f5f9" font-family="system-ui,sans-serif" font-size="12" font-weight="600">6×24 建筑热力矩阵 &amp; 异常越限告警</text>
  <text x="24" y="666" fill="#94a3b8" font-family="system-ui,sans-serif" font-size="11">144 格可点击热力图 + 告警分级下钻与持久化确认</text>
  <!-- Storage Simulator -->
  <rect x="12" y="722" width="366" height="108" rx="10" fill="#111827" stroke="#818cf8"/>
  <text x="24" y="746" fill="#f1f5f9" font-family="system-ui,sans-serif" font-size="12" font-weight="600">Round 2 · 储能削峰填谷收益模拟器</text>
  <text x="24" y="778" fill="#10b981" font-family="system-ui,sans-serif" font-size="11">容量 / 功率 / 效率 滑块实时重算节电与回收期</text>
</svg>
"""


def main() -> None:
    inputs_dir = Path(__file__).resolve().parent
    repo_root = inputs_dir.parent
    ref_data_dir = repo_root / "03_reference" / "src" / "data"
    ref_data_dir.mkdir(parents=True, exist_ok=True)

    dataset = generate_dataset()
    telemetry_path = inputs_dir / "telemetry_4320.json"
    serialized = json.dumps(dataset, ensure_ascii=False, indent=2) + "\n"
    telemetry_path.write_text(serialized, encoding="utf-8", newline="\n")

    # Sync byte-identical copy into 03_reference/src/data/
    ref_telemetry_path = ref_data_dir / "telemetry_4320.json"
    shutil.copyfile(telemetry_path, ref_telemetry_path)

    # Generate wireframes
    (inputs_dir / "wireframe_desktop.svg").write_text(
        build_desktop_wireframe_svg(), encoding="utf-8", newline="\n"
    )
    (inputs_dir / "wireframe_mobile.svg").write_text(
        build_mobile_wireframe_svg(), encoding="utf-8", newline="\n"
    )

    gt = dataset["ground_truth_summary"]
    print(f"Generated {telemetry_path} ({telemetry_path.stat().st_size:,} bytes)")
    print(f"Synced    {ref_telemetry_path} (byte-identical)")
    print(f"Records:  {gt['record_count']} (6 buildings x 30 days x 24 hours)")
    print(f"Total Load:        {gt['total_load_kwh']:,.3f} kWh")
    print(f"Total PV Gen:      {gt['total_pv_gen_kwh']:,.3f} kWh (self-use {gt['pv_self_consumption_rate_pct']}%)")
    print(f"Total Grid Import: {gt['total_grid_import_kwh']:,.3f} kWh")
    print(f"Total TOU Cost:    ¥{gt['total_cost_yuan']:,.2f} ({gt['total_cost_cents']} cents)")
    print(f"Total Carbon:      {gt['total_carbon_kg']:,.4f} kgCO2e (avoided {gt['total_carbon_avoided_kg']:,.4f} kg)")
    print(f"Anomalies:         {gt['anomaly_count']} (critical={gt['critical_anomaly_count']}, warning={gt['warning_anomaly_count']})")
    print(f"Max Conservation Err: {gt['max_conservation_error_kwh']} kWh")


if __name__ == "__main__":
    main()
