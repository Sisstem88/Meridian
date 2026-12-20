import { ProcessEdge, ProcessMap, ProcessNode } from '../types/process';

export interface NodeMetrics {
  touchMinutes: number;
  waitMinutes: number;
  /** Effective execution weight across gateway splits & bounded rework loops */
  executionWeight: number;
  singleRunCostGbp: number;
  annualCostGbp: number;
  annualFrictionCostGbp: number;
}

export interface ProcessAnalytics {
  monthlyVolume: number;
  totalTouchMinutes: number;
  totalWaitMinutes: number;
  totalLeadMinutes: number;
  efficiencyPct: number;
  singleRunCostGbp: number;
  monthlyCostGbp: number;
  annualCostGbp: number;
  annualFrictionCostGbp: number;
  annualWaitHours: number;
  boundaryCrossings: number;
  systemHops: number;
  handoffTaxScore: number;
  handoffTaxRating: 'Low' | 'Moderate' | 'High';
  frictionCount: number;
  perNode: Map<string, NodeMetrics>;
  orderedNodes: ProcessNode[];
}

/**
 * Formats minutes into concise UK-English operational time strings.
 */
export function formatMinutes(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  if (mins === 0) return '0m';
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) {
    return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
  }
  const days = Math.floor(hours / 8); // 8h working day
  const remHours = hours % 8;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

/**
 * Formats GBP amounts cleanly (e.g. £420 or £18.4k).
 */
export function formatCurrencyGbp(amount: number, compact = false): string {
  const rounded = Math.round(amount);
  if (compact && Math.abs(rounded) >= 10000) {
    return `£${(rounded / 1000).toFixed(1)}k`;
  }
  return `£${rounded.toLocaleString('en-GB')}`;
}

/**
 * Infers fallback minutes from a free-text duration string when numeric fields are omitted.
 */
function inferMinutesFromLabel(label: string): number {
  const lower = (label || '').toLowerCase();
  const numMatch = lower.match(/(\d+(?:\.\d+)?)/);
  if (!numMatch) return 0;
  const val = parseFloat(numMatch[1]);
  if (lower.includes('day')) return val * 480;
  if (lower.includes('hr') || lower.includes('h')) return val * 60;
  if (lower.includes('min') || lower.includes('m')) return val;
  return val;
}

export function getNodeTouchMinutes(node: ProcessNode): number {
  if (typeof node.touchMinutes === 'number' && !Number.isNaN(node.touchMinutes)) {
    return Math.max(0, node.touchMinutes);
  }
  if (node.shape === 'terminal') return 0;
  return Math.min(60, inferMinutesFromLabel(node.duration) || 15);
}

export function getNodeWaitMinutes(node: ProcessNode): number {
  if (typeof node.waitMinutes === 'number' && !Number.isNaN(node.waitMinutes)) {
    return Math.max(0, node.waitMinutes);
  }
  if (node.shape === 'terminal') return 0;
  const total = inferMinutesFromLabel(node.duration);
  const touch = getNodeTouchMinutes(node);
  return Math.max(0, total - touch);
}

export function getNodeHourlyRate(node: ProcessNode): number {
  if (typeof node.hourlyRateGbp === 'number' && !Number.isNaN(node.hourlyRateGbp)) {
    return Math.max(0, node.hourlyRateGbp);
  }
  if (node.shape === 'terminal') return 0;
  if (node.lane === 'external') return 45;
  return 65;
}

/**
 * Resolves edge probability weights (0..1) per outgoing edge of every node.
 * For XOR/OR gateways, unset edges evenly split the remaining unallocated share of 100%.
 * For AND gateways and normal sequential edges, unset edges default to 1.0 (100% execution).
 */
export function resolveOutgoingBranchWeights(
  nodes: ProcessNode[],
  edges: ProcessEdge[]
): Map<string, number> {
  const weights = new Map<string, number>();
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const bySource = new Map<string, ProcessEdge[]>();

  for (const edge of edges) {
    if (!nodeById.has(edge.sourceId) || !nodeById.has(edge.targetId)) continue;
    const list = bySource.get(edge.sourceId);
    if (list) list.push(edge);
    else bySource.set(edge.sourceId, [edge]);
  }

  bySource.forEach((outEdges, sourceId) => {
    const src = nodeById.get(sourceId);
    const isProbabilisticGate =
      src?.shape === 'decision' && (src.gatewayKind ?? 'xor') !== 'and';

    if (!isProbabilisticGate || outEdges.length <= 1) {
      outEdges.forEach((e) => {
        const w =
          typeof e.probabilityPct === 'number' && !Number.isNaN(e.probabilityPct)
            ? Math.max(0, Math.min(100, e.probabilityPct)) / 100
            : 1;
        weights.set(e.id, w);
      });
      return;
    }

    let explicitSum = 0;
    let unsetCount = 0;
    outEdges.forEach((e) => {
      if (typeof e.probabilityPct === 'number' && !Number.isNaN(e.probabilityPct)) {
        explicitSum += Math.max(0, Math.min(100, e.probabilityPct)) / 100;
      } else {
        unsetCount += 1;
      }
    });

    const remainingShare = Math.max(0, 1 - explicitSum);
    const fallbackShare = unsetCount > 0 ? remainingShare / unsetCount : 0;

    outEdges.forEach((e) => {
      if (typeof e.probabilityPct === 'number' && !Number.isNaN(e.probabilityPct)) {
        weights.set(e.id, Math.max(0, Math.min(100, e.probabilityPct)) / 100);
      } else {
        weights.set(e.id, fallbackShare);
      }
    });
  });

  return weights;
}

/**
 * Formats an edge pill label, appending resolved branch probability only when
 * explicitly set or when an XOR/OR gateway splits traffic below 100%.
 */
export function formatEdgePillLabel(
  edge: ProcessEdge,
  srcNode: ProcessNode | undefined,
  resolvedWeight: number
): string {
  const pct = Math.round(resolvedWeight * 100);
  const showPct =
    typeof edge.probabilityPct === 'number' ||
    (srcNode?.shape === 'decision' && (srcNode.gatewayKind ?? 'xor') !== 'and' && pct < 100);
  if (!showPct) return edge.label;
  return edge.label ? `${edge.label} · ${pct}%` : `${pct}%`;
}

/**
 * Computes end-to-end Lead Time, Process Efficiency %, Boundary Tax (EXT <-> INT + system hops),
 * branch-aware XOR/OR/AND probabilities + parallel critical-path timing, and annualised GBP ROI.
 */
export function analyseProcessMap(map: ProcessMap): ProcessAnalytics {
  const monthlyVolume =
    typeof map.monthlyVolume === 'number' && map.monthlyVolume > 0 ? map.monthlyVolume : 24;

  // Canonical progression runs from Point A (lowest canonical y) to Point B (highest canonical y)
  const orderedNodes = [...map.nodes].sort((a, b) => a.y - b.y);
  const rankIndex = new Map(orderedNodes.map((n, idx) => [n.id, idx]));
  const nodeMap = new Map(map.nodes.map((n) => [n.id, n]));
  const edgeWeights = resolveOutgoingBranchWeights(map.nodes, map.edges);

  // Separate forward progression edges from cycle/rework back-edges
  const forwardOut = new Map<string, ProcessEdge[]>();
  const forwardInCount = new Map<string, number>();
  const reworkBonus = new Map<string, number>();

  orderedNodes.forEach((n) => {
    forwardOut.set(n.id, []);
    forwardInCount.set(n.id, 0);
  });

  for (const edge of map.edges) {
    const sIdx = rankIndex.get(edge.sourceId);
    const tIdx = rankIndex.get(edge.targetId);
    if (sIdx === undefined || tIdx === undefined || edge.sourceId === edge.targetId) continue;

    if (tIdx <= sIdx) {
      // Backward rework / friction loop edge: add bounded single extra pass probability
      const explicitProb =
        typeof edge.probabilityPct === 'number' && !Number.isNaN(edge.probabilityPct)
          ? Math.max(0, Math.min(100, edge.probabilityPct)) / 100
          : edge.style === 'friction'
            ? 0.25
            : 0;
      if (explicitProb > 0) {
        reworkBonus.set(
          edge.targetId,
          Math.min(1, (reworkBonus.get(edge.targetId) ?? 0) + explicitProb)
        );
      }
      continue;
    }

    forwardOut.get(edge.sourceId)!.push(edge);
    forwardInCount.set(edge.targetId, (forwardInCount.get(edge.targetId) ?? 0) + 1);
  }

  // Propagate forward reach probability across ordered DAG
  const forwardReach = new Map<string, number>();
  for (const node of orderedNodes) {
    const isRoot = (forwardInCount.get(node.id) ?? 0) === 0;
    const baseProb = isRoot ? 1 : Math.min(1, forwardReach.get(node.id) ?? 0);
    if (isRoot) forwardReach.set(node.id, 1);

    for (const edge of forwardOut.get(node.id) ?? []) {
      const w = edgeWeights.get(edge.id) ?? 1;
      const contrib = baseProb * w;
      forwardReach.set(
        edge.targetId,
        Math.min(1, (forwardReach.get(edge.targetId) ?? 0) + contrib)
      );
    }
  }

  // Compute AND-parallel overlap time savings (AND gateways run branches simultaneously -> critical-path max)
  const reachMap = new Map<string, Set<string>>();
  for (let i = orderedNodes.length - 1; i >= 0; i--) {
    const n = orderedNodes[i];
    const reachable = new Set<string>([n.id]);
    for (const e of forwardOut.get(n.id) ?? []) {
      const childSet = reachMap.get(e.targetId);
      if (childSet) childSet.forEach((id) => reachable.add(id));
    }
    reachMap.set(n.id, reachable);
  }

  const perNode = new Map<string, NodeMetrics>();
  const nodeBaseTouch = new Map<string, number>();
  const nodeBaseWait = new Map<string, number>();

  let totalTouchMinutes = 0;
  let totalWaitMinutes = 0;
  let singleRunCostGbp = 0;
  let annualFrictionCostGbp = 0;
  let frictionCount = 0;

  for (const node of orderedNodes) {
    const touch = getNodeTouchMinutes(node);
    const wait = getNodeWaitMinutes(node);
    nodeBaseTouch.set(node.id, touch);
    nodeBaseWait.set(node.id, wait);

    const execWeight = Math.max(
      0,
      Math.min(2, (forwardReach.get(node.id) ?? 1) + (reworkBonus.get(node.id) ?? 0))
    );
    const rate = getNodeHourlyRate(node);
    const touchCost = ((touch * execWeight) / 60) * rate;
    const weightedTouch = touch * execWeight;
    const weightedWait = wait * execWeight;

    // Wait/queue drag carries an opportunity/rework drag factor when flagged as friction
    const frictionDragHours = node.hasFriction ? (weightedWait * 0.25 + weightedTouch * 0.5) / 60 : 0;
    const nodeAnnualCost = touchCost * monthlyVolume * 12;
    const nodeAnnualFriction = node.hasFriction
      ? (touchCost * 0.35 + frictionDragHours * rate) * monthlyVolume * 12
      : 0;

    totalTouchMinutes += weightedTouch;
    totalWaitMinutes += weightedWait;
    singleRunCostGbp += touchCost;
    if (node.hasFriction) {
      frictionCount += 1;
      annualFrictionCostGbp += nodeAnnualFriction;
    }

    perNode.set(node.id, {
      touchMinutes: touch,
      waitMinutes: wait,
      executionWeight: execWeight,
      singleRunCostGbp: touchCost,
      annualCostGbp: nodeAnnualCost,
      annualFrictionCostGbp: nodeAnnualFriction,
    });
  }

  // Deduct simultaneous overlap from AND parallel branches so Lead Time reflects the critical path
  for (const gate of orderedNodes) {
    if (gate.shape !== 'decision' || gate.gatewayKind !== 'and') continue;
    const outEdges = forwardOut.get(gate.id) ?? [];
    if (outEdges.length <= 1) continue;

    // Nodes present exclusively in one branch (before converging at any common join node)
    const branchReachSets = outEdges.map((e) => reachMap.get(e.targetId) ?? new Set<string>());
    const nodeBranchCount = new Map<string, number>();
    branchReachSets.forEach((set) => {
      set.forEach((id) => nodeBranchCount.set(id, (nodeBranchCount.get(id) ?? 0) + 1));
    });

    const gateReach = forwardReach.get(gate.id) ?? 1;
    let sumBranchTouch = 0;
    let sumBranchWait = 0;
    let maxBranchTouch = 0;
    let maxBranchWait = 0;
    let maxBranchTotal = -1;

    outEdges.forEach((edge, idx) => {
      const branchFactor = (edgeWeights.get(edge.id) ?? 1) * gateReach;
      let bTouch = 0;
      let bWait = 0;
      branchReachSets[idx].forEach((nid) => {
        if ((nodeBranchCount.get(nid) ?? 0) === 1) {
          bTouch += (nodeBaseTouch.get(nid) ?? 0) * branchFactor;
          bWait += (nodeBaseWait.get(nid) ?? 0) * branchFactor;
        }
      });
      sumBranchTouch += bTouch;
      sumBranchWait += bWait;
      const bTotal = bTouch + bWait;
      if (bTotal > maxBranchTotal) {
        maxBranchTotal = bTotal;
        maxBranchTouch = bTouch;
        maxBranchWait = bWait;
      }
    });

    totalTouchMinutes = Math.max(0, totalTouchMinutes - Math.max(0, sumBranchTouch - maxBranchTouch));
    totalWaitMinutes = Math.max(0, totalWaitMinutes - Math.max(0, sumBranchWait - maxBranchWait));
  }

  let boundaryCrossings = 0;
  let systemHops = 0;

  for (const edge of map.edges) {
    const src = nodeMap.get(edge.sourceId);
    const tgt = nodeMap.get(edge.targetId);
    if (!src || !tgt) continue;

    // Crosses Meridian directly (EXT <-> INT) or hands across boundary via SPINE
    if (src.lane !== tgt.lane) {
      boundaryCrossings += 1;
    }

    // Count system context switch if connected nodes use disjoint system toolsets
    if (src.systems.length > 0 && tgt.systems.length > 0) {
      const sharesSystem = src.systems.some((s) => tgt.systems.includes(s));
      if (!sharesSystem) {
        systemHops += 1;
      }
    }
  }

  const totalLeadMinutes = totalTouchMinutes + totalWaitMinutes;
  const efficiencyPct =
    totalLeadMinutes > 0 ? Math.round((totalTouchMinutes / totalLeadMinutes) * 100) : 100;
  const monthlyCostGbp = singleRunCostGbp * monthlyVolume;
  const annualCostGbp = monthlyCostGbp * 12;
  const annualWaitHours = Math.round((totalWaitMinutes * monthlyVolume * 12) / 60);
  const handoffTaxScore = boundaryCrossings + systemHops;
  const handoffTaxRating: 'Low' | 'Moderate' | 'High' =
    handoffTaxScore >= 10 ? 'High' : handoffTaxScore >= 5 ? 'Moderate' : 'Low';

  return {
    monthlyVolume,
    totalTouchMinutes,
    totalWaitMinutes,
    totalLeadMinutes,
    efficiencyPct,
    singleRunCostGbp,
    monthlyCostGbp,
    annualCostGbp,
    annualFrictionCostGbp,
    annualWaitHours,
    boundaryCrossings,
    systemHops,
    handoffTaxScore,
    handoffTaxRating,
    frictionCount,
    perNode,
    orderedNodes,
  };
}
