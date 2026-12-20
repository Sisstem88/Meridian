import { ProcessMap, ProcessNode } from '../types/process';
import { getNodeTouchMinutes, getNodeWaitMinutes } from './analytics';

export interface EventLogRow {
  caseId: string;
  stage: string;
  startMs: number;
  endMs: number;
}

export interface CalibratedStageStats {
  csvStage: string;
  occurrenceCount: number;
  caseCount: number;
  medianTouchMinutes: number;
  meanTouchMinutes: number;
  medianWaitMinutes: number;
  meanWaitMinutes: number;
  matchedNodeId: string | null;
  matchConfidence: 'exact' | 'fuzzy' | 'unmatched';
}

export interface EventLogCalibrationResult {
  totalRows: number;
  validRows: number;
  caseCount: number;
  estimatedMonthlyVolume: number | null;
  stages: CalibratedStageStats[];
}

function normaliseText(val: string): string {
  return val
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function parseCsvRows(rawCsv: string): string[][] {
  const cleaned = rawCsv.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"' && cleaned[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && cleaned[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

function computeMedian(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function computeMean(nums: number[]): number {
  if (nums.length === 0) return 0;
  return nums.reduce((acc, v) => acc + v, 0) / nums.length;
}

function matchCsvStageToNode(
  csvStage: string,
  nodes: ProcessNode[]
): { nodeId: string | null; confidence: 'exact' | 'fuzzy' | 'unmatched' } {
  const trimmed = csvStage.trim();
  const normCsv = normaliseText(trimmed);

  // 1. Exact ID or StepCode match
  const byExactIdOrCode = nodes.find(
    (n) =>
      n.id.toLowerCase() === trimmed.toLowerCase() ||
      (n.stepCode && n.stepCode.toLowerCase() === trimmed.toLowerCase()) ||
      normaliseText(n.title) === normCsv
  );
  if (byExactIdOrCode) return { nodeId: byExactIdOrCode.id, confidence: 'exact' };

  // 2. Token / substring fuzzy match
  const csvTokens = normCsv.split(' ').filter((t) => t.length > 2);
  let bestNode: ProcessNode | null = null;
  let bestScore = 0;

  for (const n of nodes) {
    const normTitle = normaliseText(n.title);
    if (!normTitle || !normCsv) continue;
    if (normTitle.includes(normCsv) || normCsv.includes(normTitle)) {
      return { nodeId: n.id, confidence: 'fuzzy' };
    }
    const titleTokens = new Set(normTitle.split(' ').filter((t) => t.length > 2));
    const overlap = csvTokens.filter((t) => titleTokens.has(t)).length;
    if (overlap > bestScore && overlap >= 2) {
      bestScore = overlap;
      bestNode = n;
    }
  }

  return bestNode
    ? { nodeId: bestNode.id, confidence: 'fuzzy' }
    : { nodeId: null, confidence: 'unmatched' };
}

/**
 * Parses an execution event-log CSV (`case_id, stage, start, end`) and aggregates
 * actual Touch (active duration) and Wait (pre-stage queue lag within a case) per stage.
 */
export function calibrateMapFromEventLogCsv(
  rawCsv: string,
  map: ProcessMap
): EventLogCalibrationResult {
  const rows = parseCsvRows(rawCsv);
  if (rows.length < 2) {
    throw new Error('CSV must contain a header row and at least one event row.');
  }

  const headers = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, '_'));
  const findCol = (candidates: string[]) =>
    headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

  const caseCol = findCol(['case_id', 'caseid', 'trace_id', 'case']);
  const stageCol = findCol(['stage', 'activity', 'step', 'task', 'node']);
  const startCol = findCol(['start', 'started_at', 'start_time', 'timestamp']);
  const endCol = findCol(['end', 'completed_at', 'end_time', 'finish']);

  if (caseCol < 0 || stageCol < 0 || startCol < 0) {
    throw new Error(
      'CSV requires columns for case_id, stage (or activity/step), and start (plus optional end).'
    );
  }

  const parsedRows: EventLogRow[] = [];
  let minTs = Infinity;
  let maxTs = -Infinity;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const caseId = (r[caseCol] ?? '').trim();
    const stage = (r[stageCol] ?? '').trim();
    const startRaw = r[startCol] ?? '';
    const endRaw = endCol >= 0 ? (r[endCol] ?? startRaw) : startRaw;
    if (!caseId || !stage || !startRaw) continue;

    const startMs = Date.parse(startRaw);
    const endMs = endRaw ? Date.parse(endRaw) : startMs;
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;

    const safeEndMs = Math.max(startMs, endMs);
    if (startMs < minTs) minTs = startMs;
    if (safeEndMs > maxTs) maxTs = safeEndMs;
    parsedRows.push({ caseId, stage, startMs, endMs: safeEndMs });
  }

  if (parsedRows.length === 0) {
    throw new Error('No valid timestamped event rows could be parsed from the CSV.');
  }

  const byCase = new Map<string, EventLogRow[]>();
  parsedRows.forEach((ev) => {
    const bucket = byCase.get(ev.caseId);
    if (bucket) bucket.push(ev);
    else byCase.set(ev.caseId, [ev]);
  });

  const stageBuckets = new Map<
    string,
    { touchList: number[]; waitList: number[]; cases: Set<string> }
  >();

  byCase.forEach((events, caseId) => {
    const ordered = [...events].sort((a, b) => a.startMs - b.startMs);
    ordered.forEach((ev, idx) => {
      const touchMins = Math.max(0, (ev.endMs - ev.startMs) / 60000);
      const waitMins =
        idx > 0 ? Math.max(0, (ev.startMs - ordered[idx - 1].endMs) / 60000) : 0;

      let bucket = stageBuckets.get(ev.stage);
      if (!bucket) {
        bucket = { touchList: [], waitList: [], cases: new Set() };
        stageBuckets.set(ev.stage, bucket);
      }
      bucket.touchList.push(touchMins);
      bucket.waitList.push(waitMins);
      bucket.cases.add(caseId);
    });
  });

  const stages: CalibratedStageStats[] = Array.from(stageBuckets.entries()).map(
    ([csvStage, b]) => {
      const match = matchCsvStageToNode(csvStage, map.nodes);
      return {
        csvStage,
        occurrenceCount: b.touchList.length,
        caseCount: b.cases.size,
        medianTouchMinutes: Math.round(computeMedian(b.touchList) * 10) / 10,
        meanTouchMinutes: Math.round(computeMean(b.touchList) * 10) / 10,
        medianWaitMinutes: Math.round(computeMedian(b.waitList) * 10) / 10,
        meanWaitMinutes: Math.round(computeMean(b.waitList) * 10) / 10,
        matchedNodeId: match.nodeId,
        matchConfidence: match.confidence,
      };
    }
  );

  const spanDays =
    maxTs > minTs ? Math.max(1, (maxTs - minTs) / (1000 * 60 * 60 * 24)) : 0;
  const estimatedMonthlyVolume =
    spanDays >= 1 ? Math.max(1, Math.round((byCase.size / spanDays) * 30)) : null;

  return {
    totalRows: rows.length - 1,
    validRows: parsedRows.length,
    caseCount: byCase.size,
    estimatedMonthlyVolume,
    stages,
  };
}

/**
 * Applies calibrated Touch and Wait metrics onto a ProcessMap cleanly.
 */
export function applyCalibratedTimingsToMap(
  map: ProcessMap,
  mappings: {
    nodeId: string;
    touchMinutes: number;
    waitMinutes: number;
  }[],
  monthlyVolume?: number
): ProcessMap {
  const byId = new Map(mappings.map((m) => [m.nodeId, m]));
  return {
    ...map,
    ...(typeof monthlyVolume === 'number' && monthlyVolume > 0 ? { monthlyVolume } : {}),
    nodes: map.nodes.map((node) => {
      const cal = byId.get(node.id);
      if (!cal) return node;
      const touch = Math.max(0, Math.round(cal.touchMinutes));
      const wait = Math.max(0, Math.round(cal.waitMinutes));
      return {
        ...node,
        touchMinutes: touch,
        waitMinutes: wait,
        duration: `${touch + wait}m (CSV)`,
      };
    }),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Generates an example CSV string tailored to the active map so users can test calibration immediately.
 */
export function buildSampleEventLogCsv(map: ProcessMap): string {
  const nonTerminal = map.nodes
    .filter((n) => n.shape !== 'terminal')
    .sort((a, b) => a.y - b.y)
    .slice(0, 5);
  const lines = ['case_id,stage,start,end'];
  const baseDate = Date.UTC(2026, 11, 1, 9, 0, 0);

  for (let c = 1; c <= 3; c++) {
    let cursorMs = baseDate + (c - 1) * 86400_000;
    for (const node of nonTerminal) {
      const baseWait = Math.max(5, Math.round(getNodeWaitMinutes(node) * (0.8 + c * 0.15)));
      const baseTouch = Math.max(5, Math.round(getNodeTouchMinutes(node) * (0.85 + c * 0.1)));
      const startMs = cursorMs + baseWait * 60_000;
      const endMs = startMs + baseTouch * 60_000;
      cursorMs = endMs;
      lines.push(
        `CASE-00${c},"${node.title.replace(/"/g, '""')}",${new Date(startMs).toISOString()},${new Date(endMs).toISOString()}`
      );
    }
  }
  return lines.join('\n');
}
