import React, { useState } from 'react';
import type { FilterState, SankeyGraph, SankeyLink, SankeyNode } from '../types';
import { formatNumber } from '../engine/emsMetrics';

interface EnergySankeyProps {
  graph: SankeyGraph;
  activeBuildingId: string;
  activeSourceFilter: FilterState['sourceFilter'];
  onNodeClick: (node: SankeyNode) => void;
}

const W = 560;
const H = 256;
const SRC_X = 148;
const SINK_X = 398;
const NODE_W = 14;
const TOP_PAD = 18;
const BOT_PAD = 16;
const USABLE_H = H - TOP_PAD - BOT_PAD;

interface LayoutNode extends SankeyNode {
  x: number;
  y: number;
  h: number;
}

function layoutColumn(nodes: SankeyNode[], x: number, gap: number): LayoutNode[] {
  const nonZero = nodes.filter((n) => n.valueKwh > 0);
  const total = nonZero.reduce((s, n) => s + n.valueKwh, 0) || 1;
  const totalGap = Math.max(0, nonZero.length - 1) * gap;
  const availH = Math.max(60, USABLE_H - totalGap);

  // Assign minimum readable height while preserving total column fit
  const rawHeights = nonZero.map((n) => Math.max(12, (n.valueKwh / total) * availH));
  const sumRaw = rawHeights.reduce((a, b) => a + b, 0);
  const scale = sumRaw > availH ? availH / sumRaw : 1;

  let curY = TOP_PAD + (availH - sumRaw * scale) / 2;
  return nonZero.map((n, idx) => {
    const h = Math.max(10, rawHeights[idx] * scale);
    const out: LayoutNode = { ...n, x, y: curY, h };
    curY += h + gap;
    return out;
  });
}

export const EnergySankey: React.FC<EnergySankeyProps> = ({
  graph,
  activeBuildingId,
  activeSourceFilter,
  onNodeClick,
}) => {
  const [hoveredLink, setHoveredLink] = useState<SankeyLink | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  const srcNodes = layoutColumn(graph.sources, SRC_X, 14);
  const sinkNodes = layoutColumn(graph.sinks, SINK_X, 8);

  const srcMap = new Map(srcNodes.map((n) => [n.id, n]));
  const sinkMap = new Map(sinkNodes.map((n) => [n.id, n]));

  const srcCursor = new Map<string, number>();
  const sinkCursor = new Map<string, number>();
  srcNodes.forEach((n) => srcCursor.set(n.id, n.y));
  sinkNodes.forEach((n) => sinkCursor.set(n.id, n.y));

  // Order links consistently by source order then sink order so ribbons never tangle awkwardly
  const srcOrder = new Map(srcNodes.map((n, i) => [n.id, i]));
  const sinkOrder = new Map(sinkNodes.map((n, i) => [n.id, i]));
  const orderedLinks = [...graph.links]
    .filter((l) => srcMap.has(l.sourceId) && sinkMap.has(l.targetId))
    .sort((a, b) => {
      const ds = (srcOrder.get(a.sourceId) ?? 0) - (srcOrder.get(b.sourceId) ?? 0);
      if (ds !== 0) return ds;
      return (sinkOrder.get(a.targetId) ?? 0) - (sinkOrder.get(b.targetId) ?? 0);
    });

  const ribbons = orderedLinks.map((link) => {
    const sn = srcMap.get(link.sourceId)!;
    const tn = sinkMap.get(link.targetId)!;
    const sy0 = srcCursor.get(sn.id)!;
    const ty0 = sinkCursor.get(tn.id)!;
    const sh = sn.valueKwh > 0 ? (link.valueKwh / sn.valueKwh) * sn.h : 0;
    const th = tn.valueKwh > 0 ? (link.valueKwh / tn.valueKwh) * tn.h : 0;
    srcCursor.set(sn.id, sy0 + sh);
    sinkCursor.set(tn.id, ty0 + th);

    const x0 = SRC_X + NODE_W;
    const x1 = SINK_X;
    const cx = (x0 + x1) / 2;

    const d = [
      `M ${x0} ${sy0.toFixed(2)}`,
      `C ${cx} ${sy0.toFixed(2)}, ${cx} ${ty0.toFixed(2)}, ${x1} ${ty0.toFixed(2)}`,
      `L ${x1} ${(ty0 + th).toFixed(2)}`,
      `C ${cx} ${(ty0 + th).toFixed(2)}, ${cx} ${(sy0 + sh).toFixed(2)}, ${x0} ${(sy0 + sh).toFixed(2)}`,
      'Z',
    ].join(' ');

    return { link, d, srcLabel: sn.label, sinkLabel: tn.label };
  });

  const isNodeSelected = (n: SankeyNode) => {
    if (!n.filterKey) return false;
    if (n.filterKey.type === 'building') return activeBuildingId === n.filterKey.value;
    return activeSourceFilter === n.filterKey.value;
  };

  return (
    <section className="panel" data-testid="sankey-panel" aria-label="微电网能量流向桑基图">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">微电网能量流向桑基图（Sankey）</h2>
          <p className="panel-subtitle">点击源端或厂房汇节点可联动筛选看板</p>
        </div>
        <span
          className="conservation-pill"
          data-testid="sankey-conservation-badge"
          data-inflow={graph.totalInflowKwh}
          data-outflow={graph.totalOutflowKwh}
          data-diff={graph.conservationDiffKwh}
        >
          源=汇守恒 · Δ {graph.conservationDiffKwh.toFixed(3)} kWh
        </span>
      </div>

      <div className="sankey-info-strip" data-testid="sankey-readout">
        {hoveredLink ? (
          <span>
            流向：<strong>{srcMap.get(hoveredLink.sourceId)?.label}</strong> →{' '}
            <strong>{sinkMap.get(hoveredLink.targetId)?.label}</strong> ·{' '}
            <strong className="text-cyan">{formatNumber(hoveredLink.valueKwh, 1)} kWh</strong>（占总流向{' '}
            {graph.totalInflowKwh > 0 ? ((hoveredLink.valueKwh / graph.totalInflowKwh) * 100).toFixed(1) : '0.0'}%）
          </span>
        ) : (
          <span>
            总流入 <strong>{formatNumber(graph.totalInflowKwh, 1)} kWh</strong> = 总流出{' '}
            <strong>{formatNumber(graph.totalOutflowKwh, 1)} kWh</strong>
          </span>
        )}
      </div>

      <div className="svg-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" data-testid="sankey-svg" role="img" aria-label="能量流向桑基图">
          {/* Ribbons */}
          {ribbons.map(({ link, d }) => {
            const key = `${link.sourceId}-${link.targetId}`;
            const isActive =
              hoveredLink === link ||
              hoveredNodeId === link.sourceId ||
              hoveredNodeId === link.targetId;
            return (
              <path
                key={key}
                d={d}
                fill={link.color}
                fillOpacity={isActive ? 0.62 : hoveredLink || hoveredNodeId ? 0.14 : 0.34}
                style={{ transition: 'fill-opacity 120ms ease', cursor: 'pointer' }}
                onMouseEnter={() => setHoveredLink(link)}
                onMouseLeave={() => setHoveredLink(null)}
              />
            );
          })}

          {/* Source Nodes */}
          {srcNodes.map((n) => {
            const selected = isNodeSelected(n);
            const pct = graph.totalInflowKwh > 0 ? ((n.valueKwh / graph.totalInflowKwh) * 100).toFixed(1) : '0.0';
            return (
              <g
                key={n.id}
                data-testid={`sankey-node-${n.id}`}
                style={{ cursor: 'pointer' }}
                onMouseEnter={() => setHoveredNodeId(n.id)}
                onMouseLeave={() => setHoveredNodeId(null)}
                onClick={() => onNodeClick(n)}
              >
                <rect
                  x={n.x}
                  y={n.y}
                  width={NODE_W}
                  height={n.h}
                  rx="3"
                  fill={n.color}
                  stroke={selected ? '#f1f5f9' : 'none'}
                  strokeWidth={selected ? 2 : 0}
                />
                <text
                  x={n.x - 8}
                  y={n.y + n.h / 2 - 4}
                  textAnchor="end"
                  className="sankey-label-main"
                >
                  {n.label}
                </text>
                <text
                  x={n.x - 8}
                  y={n.y + n.h / 2 + 10}
                  textAnchor="end"
                  className="sankey-label-sub"
                >
                  {formatNumber(n.valueKwh, 0)} kWh ({pct}%)
                </text>
              </g>
            );
          })}

          {/* Sink Nodes */}
          {sinkNodes.map((n) => {
            const selected = isNodeSelected(n);
            return (
              <g
                key={n.id}
                data-testid={`sankey-node-${n.id}`}
                style={{ cursor: 'pointer' }}
                onMouseEnter={() => setHoveredNodeId(n.id)}
                onMouseLeave={() => setHoveredNodeId(null)}
                onClick={() => onNodeClick(n)}
              >
                <rect
                  x={n.x}
                  y={n.y}
                  width={NODE_W}
                  height={n.h}
                  rx="3"
                  fill={n.color}
                  stroke={selected ? '#f1f5f9' : 'none'}
                  strokeWidth={selected ? 2 : 0}
                />
                <text
                  x={n.x + NODE_W + 8}
                  y={n.y + n.h / 2 + 4}
                  textAnchor="start"
                  className="sankey-label-main"
                >
                  {n.label}{' '}
                  <tspan className="sankey-label-sub">{formatNumber(n.valueKwh, 0)}kWh</tspan>
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
};
