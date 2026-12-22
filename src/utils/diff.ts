import { ProcessMap, ProcessNode } from '../types/process';
import {
  ProcessAnalytics,
  analyseProcessMap,
  getNodeHourlyRate,
  getNodeTouchMinutes,
  getNodeWaitMinutes,
} from './analytics';

export type NodeDiffStatus =
  | 'unchanged'
  | 'changed'
  | 'added'
  | 'removed'
  | 'resolved-friction';

export interface ScenarioSavingsDelta {
  asIsAnalytics: ProcessAnalytics;
  toBeAnalytics: ProcessAnalytics;
  leadMinutesDelta: number;
  leadMinutesPctDelta: number;
  efficiencyPctDelta: number;
  boundaryCrossingsDelta: number;
  systemHopsDelta: number;
  annualFrictionCostDeltaGbp: number;
  annualCostDeltaGbp: number;
  frictionCountDelta: number;
  addedCount: number;
  removedCount: number;
  resolvedFrictionCount: number;
  changedCount: number;
}

export interface ProcessMapDiff {
  asIsStatusByNodeId: Map<string, NodeDiffStatus>;
  toBeStatusByNodeId: Map<string, NodeDiffStatus>;
  matchedAsIsToToBe: Map<string, string>;
  matchedToBeToAsIs: Map<string, string>;
  summary: ScenarioSavingsDelta;
}

function normaliseKeyPart(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function hasMaterialNodeDifference(asIs: ProcessNode, toBe: ProcessNode): boolean {
  if (asIs.shape !== toBe.shape) return true;
  if (asIs.lane !== toBe.lane) return true;
  if (normaliseKeyPart(asIs.title) !== normaliseKeyPart(toBe.title)) return true;
  if (normaliseKeyPart(asIs.owner) !== normaliseKeyPart(toBe.owner)) return true;
  if ((asIs.taskKind ?? 'manual') !== (toBe.taskKind ?? 'manual')) return true;
  if ((asIs.gatewayKind ?? 'xor') !== (toBe.gatewayKind ?? 'xor')) return true;
  if ((asIs.eventRole ?? 'intermediate') !== (toBe.eventRole ?? 'intermediate')) return true;
  if ((asIs.eventTrigger ?? 'none') !== (toBe.eventTrigger ?? 'none')) return true;
  if (getNodeTouchMinutes(asIs) !== getNodeTouchMinutes(toBe)) return true;
  if (getNodeWaitMinutes(asIs) !== getNodeWaitMinutes(toBe)) return true;
  if (getNodeHourlyRate(asIs) !== getNodeHourlyRate(toBe)) return true;
  if (asIs.hasFriction !== toBe.hasFriction) return true;
  if (asIs.hasFriction && asIs.frictionSeverity !== toBe.frictionSeverity) return true;
  if (asIs.systems.join('|') !== toBe.systems.join('|')) return true;
  return false;
}

/**
 * Compares an As-Is baseline map against a To-Be target map while ignoring pure x/y repositioning.
 * Matches stages via originNodeId / node ID first, then falls back to stepCode + normalised title.
 */
export function compareProcessMaps(
  asIsMap: ProcessMap,
  toBeMap: ProcessMap,
  allMaps: ProcessMap[] = []
): ProcessMapDiff {
  const asIsById = new Map(asIsMap.nodes.map((n) => [n.id, n]));
  const matchedAsIsToToBe = new Map<string, string>();
  const matchedToBeToAsIs = new Map<string, string>();
  const claimedAsIsIds = new Set<string>();

  // Pass 1: explicit lineage (originNodeId or identical node.id)
  for (const toBeNode of toBeMap.nodes) {
    const candidateId =
      toBeNode.originNodeId && asIsById.has(toBeNode.originNodeId)
        ? toBeNode.originNodeId
        : asIsById.has(toBeNode.id)
          ? toBeNode.id
          : null;
    if (candidateId && !claimedAsIsIds.has(candidateId)) {
      claimedAsIsIds.add(candidateId);
      matchedAsIsToToBe.set(candidateId, toBeNode.id);
      matchedToBeToAsIs.set(toBeNode.id, candidateId);
    }
  }

  // Pass 2: semantic fallback (stepCode + normalised title, then normalised title)
  for (const toBeNode of toBeMap.nodes) {
    if (matchedToBeToAsIs.has(toBeNode.id)) continue;
    const targetCodeTitle = `${normaliseKeyPart(toBeNode.stepCode)}::${normaliseKeyPart(toBeNode.title)}`;
    let match = asIsMap.nodes.find(
      (a) =>
        !claimedAsIsIds.has(a.id) &&
        `${normaliseKeyPart(a.stepCode)}::${normaliseKeyPart(a.title)}` === targetCodeTitle
    );
    if (!match) {
      const targetTitle = normaliseKeyPart(toBeNode.title);
      match = asIsMap.nodes.find(
        (a) => !claimedAsIsIds.has(a.id) && normaliseKeyPart(a.title) === targetTitle
      );
    }
    if (match) {
      claimedAsIsIds.add(match.id);
      matchedAsIsToToBe.set(match.id, toBeNode.id);
      matchedToBeToAsIs.set(toBeNode.id, match.id);
    }
  }

  const asIsStatusByNodeId = new Map<string, NodeDiffStatus>();
  const toBeStatusByNodeId = new Map<string, NodeDiffStatus>();

  let addedCount = 0;
  let removedCount = 0;
  let resolvedFrictionCount = 0;
  let changedCount = 0;

  for (const asIsNode of asIsMap.nodes) {
    if (!matchedAsIsToToBe.has(asIsNode.id)) {
      asIsStatusByNodeId.set(asIsNode.id, 'removed');
      removedCount += 1;
    }
  }

  for (const toBeNode of toBeMap.nodes) {
    const asIsId = matchedToBeToAsIs.get(toBeNode.id);
    if (!asIsId) {
      toBeStatusByNodeId.set(toBeNode.id, 'added');
      addedCount += 1;
      continue;
    }

    const asIsNode = asIsById.get(asIsId)!;
    if (asIsNode.hasFriction && !toBeNode.hasFriction) {
      toBeStatusByNodeId.set(toBeNode.id, 'resolved-friction');
      asIsStatusByNodeId.set(asIsNode.id, 'resolved-friction');
      resolvedFrictionCount += 1;
    } else if (hasMaterialNodeDifference(asIsNode, toBeNode)) {
      toBeStatusByNodeId.set(toBeNode.id, 'changed');
      asIsStatusByNodeId.set(asIsNode.id, 'changed');
      changedCount += 1;
    } else {
      toBeStatusByNodeId.set(toBeNode.id, 'unchanged');
      asIsStatusByNodeId.set(asIsNode.id, 'unchanged');
    }
  }

  const asIsAnalytics = analyseProcessMap(asIsMap, allMaps);
  const toBeAnalytics = analyseProcessMap(toBeMap, allMaps);

  const leadMinutesDelta = Math.round(
    toBeAnalytics.totalLeadMinutes - asIsAnalytics.totalLeadMinutes
  );
  const leadMinutesPctDelta =
    asIsAnalytics.totalLeadMinutes > 0
      ? Math.round((leadMinutesDelta / asIsAnalytics.totalLeadMinutes) * 100)
      : 0;

  return {
    asIsStatusByNodeId,
    toBeStatusByNodeId,
    matchedAsIsToToBe,
    matchedToBeToAsIs,
    summary: {
      asIsAnalytics,
      toBeAnalytics,
      leadMinutesDelta,
      leadMinutesPctDelta,
      efficiencyPctDelta: toBeAnalytics.efficiencyPct - asIsAnalytics.efficiencyPct,
      boundaryCrossingsDelta:
        toBeAnalytics.boundaryCrossings - asIsAnalytics.boundaryCrossings,
      systemHopsDelta: toBeAnalytics.systemHops - asIsAnalytics.systemHops,
      annualFrictionCostDeltaGbp: Math.round(
        toBeAnalytics.annualFrictionCostGbp - asIsAnalytics.annualFrictionCostGbp
      ),
      annualCostDeltaGbp: Math.round(
        toBeAnalytics.annualCostGbp - asIsAnalytics.annualCostGbp
      ),
      frictionCountDelta: toBeAnalytics.frictionCount - asIsAnalytics.frictionCount,
      addedCount,
      removedCount,
      resolvedFrictionCount,
      changedCount,
    },
  };
}
