import { ThemePreset, getThemeById } from '../store/themes';
import {
  analyseProcessMap,
  formatCurrencyGbp,
  formatEdgePillLabel,
  formatMinutes,
  resolveOutgoingBranchWeights,
} from './analytics';
import { compareProcessMaps } from './diff';
import {
  EdgeRouting,
  EdgeStyle,
  FlowDirection,
  FrictionSeverity,
  NodeLane,
  PortMode,
  PortSide,
  ProcessEdge,
  ProcessMap,
  ProcessNode,
  ReviewStatus,
  ShapeKind,
} from '../types/process';
import {
  buildDefaultSlashLine,
  computeParallelEdgeOffsets,
  getNodeVisualBounds,
  getVerticalRange,
  resolveEdgeGeometry,
} from './geometry';

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'meridian-map'
  );
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapLines(text: string, maxChars: number, maxLines = 3): string[] {
  const cleaned = text.trim().replace(/\s+/g, ' ');
  if (!cleaned) return [];
  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word.length > maxChars ? `${word.slice(0, maxChars - 1)}…` : word;
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function laneTag(lane: NodeLane): string {
  if (lane === 'external') return 'EXT';
  if (lane === 'internal') return 'INT';
  return 'SPINE';
}

/**
 * Generates a structured UK-English Markdown specification of the process graph.
 */
export function buildProcessMapMarkdown(map: ProcessMap, allMaps: ProcessMap[] = []): string {
  const analytics = analyseProcessMap(map, allMaps);
  const sorted = [...map.nodes].sort((a, b) =>
    map.flowDirection === 'bottom-to-top' ? b.y - a.y : a.y - b.y
  );
  const frictionNodes = sorted.filter((n) => n.hasFriction);

  const govStatus = map.reviewStatus ?? 'draft';
  const govText =
    govStatus === 'approved'
      ? `Approved${map.reviewerName ? ` · Signed off by ${map.reviewerName}` : ''}${map.approvedAt ? ` (${new Date(map.approvedAt).toLocaleDateString('en-GB')})` : ''}`
      : govStatus === 'in-review'
        ? `In Review${map.reviewerName ? ` · Reviewer: ${map.reviewerName}` : ''}`
        : 'Draft';

  const lines: string[] = [
    `# ${map.code ? `${map.code} — ` : ''}${map.title}`,
    '',
    `> **Governance:** ${govText}  `,
    `> **Category:** ${map.category || 'Uncategorised'}  `,
    `> **Flow Direction:** ${map.flowDirection === 'bottom-to-top' ? 'Bottom → Top (Ascending)' : 'Top → Bottom (Descending)'}  `,
    `> **Lead Time:** ${formatMinutes(analytics.totalLeadMinutes)} (${analytics.efficiencyPct}% Process Efficiency · ${formatMinutes(analytics.totalTouchMinutes)} touch / ${formatMinutes(analytics.totalWaitMinutes)} wait)  `,
    `> **Boundary Tax:** ${analytics.boundaryCrossings} cross-lane handoffs · ${analytics.systemHops} system hops (${analytics.handoffTaxRating})  `,
    `> **Annual Run Cost:** ${formatCurrencyGbp(analytics.annualCostGbp)}/yr (${analytics.monthlyVolume}/mo) · **Annual Friction Exposure:** ${formatCurrencyGbp(analytics.annualFrictionCostGbp)}/yr  `,
    `> **Shapes:** ${sorted.length} | **Connections:** ${map.edges.length} | **Bottlenecks:** ${frictionNodes.length}  `,
    `> **Last Updated:** ${new Date(map.updatedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}`,
    '',
    map.description ? `${map.description}\n` : '',
    '## Process Shapes & Stages',
    '',
  ];

  sorted.forEach((node) => {
    const frictionBadge = node.hasFriction
      ? ` **[FRICTION · ${node.frictionSeverity.toUpperCase()}]**`
      : '';
    lines.push(
      `### ${node.stepCode || '•'} — [${laneTag(node.lane)} · ${node.shape.toUpperCase()}] ${node.title}${frictionBadge}`
    );
    lines.push('');
    if (node.shape === 'subprocess') {
      const sub = analytics.perNode.get(node.id)?.subProcess;
      if (sub && !sub.isMissing && !sub.isCycle) {
        const subLead = formatMinutes(sub.touchMinutes + sub.waitMinutes);
        lines.push(
          `- **Linked Sub-Process:** \`${sub.childMapCode}\` · ${sub.childMapTitle} (${sub.stepCount} ${sub.stepCount === 1 ? 'step' : 'steps'}, ${subLead}, ${sub.boundaryCrossings} ${sub.boundaryCrossings === 1 ? 'crossing' : 'crossings'})`
        );
      }
    }
    if (node.owner) lines.push(`- **Owner:** ${node.owner}`);
    if (node.duration) lines.push(`- **Duration / SLA:** ${node.duration}`);
    if (node.systems.length > 0) {
      lines.push(`- **Systems:** ${node.systems.map((s) => `\`${s}\``).join(', ')}`);
    }
    if (node.description) {
      lines.push('');
      lines.push(node.description);
    }
    if (node.hasFriction && node.frictionNote) {
      lines.push('');
      lines.push(`> **Friction Rationale (${node.frictionSeverity}):** ${node.frictionNote}`);
    }
    lines.push('');
  });

  if (map.edges.length > 0) {
    lines.push('## Flow Connections');
    lines.push('');
    const nodeById = new Map(map.nodes.map((n) => [n.id, n]));
    map.edges.forEach((edge) => {
      const src = nodeById.get(edge.sourceId);
      const tgt = nodeById.get(edge.targetId);
      if (!src || !tgt) return;
      lines.push(
        `- **${src.title}** → **${tgt.title}**${edge.label ? ` _(${edge.label})_` : ''} [${edge.style}]`
      );
    });
    lines.push('');
  }

  lines.push('## Friction & Bottleneck Register');
  lines.push('');
  if (frictionNodes.length === 0) {
    lines.push('_No bottlenecks flagged in this process map._');
  } else {
    lines.push('| Step | Shape | Lane | Stage | Severity | Rationale |');
    lines.push('| :--- | :--- | :--- | :--- | :--- | :--- |');
    frictionNodes.forEach((node) => {
      const note = (node.frictionNote || 'No rationale recorded').replace(/\|/g, '\\|');
      lines.push(
        `| ${node.stepCode} | ${node.shape} | ${laneTag(node.lane)} | ${node.title.replace(/\|/g, '\\|')} | ${node.frictionSeverity.toUpperCase()} | ${note} |`
      );
    });
  }

  lines.push('');
  lines.push('---');
  lines.push('_Generated by MERIDIAN · SISSTEM88 Suite_');
  return lines.join('\n');
}

export function exportMapAsMarkdown(map: ProcessMap, allMaps: ProcessMap[] = []): void {
  const md = buildProcessMapMarkdown(map, allMaps);
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  triggerDownload(blob, `${slugify(map.code ? `${map.code}-${map.title}` : map.title)}.md`);
}

export function exportMapAsJson(map: ProcessMap): void {
  const payload = JSON.stringify(map, null, 2);
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
  triggerDownload(blob, `${slugify(map.code ? `${map.code}-${map.title}` : map.title)}.meridian.json`);
}

export function exportWorkspaceAsJson(maps: ProcessMap[]): void {
  const payload = JSON.stringify({ suite: 'SISSTEM88-MERIDIAN', version: 2, maps }, null, 2);
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
  triggerDownload(blob, `meridian-workspace-${new Date().toISOString().slice(0, 10)}.meridian.json`);
}

function normaliseLane(value: unknown): NodeLane {
  if (value === 'external' || value === 'internal' || value === 'spine') return value;
  return 'spine';
}

function normaliseShape(value: unknown): ShapeKind {
  if (
    value === 'terminal' ||
    value === 'action' ||
    value === 'touchpoint' ||
    value === 'decision' ||
    value === 'document' ||
    value === 'subprocess'
  ) {
    return value;
  }
  return 'action';
}

function normaliseSeverity(value: unknown): FrictionSeverity {
  if (value === 'minor' || value === 'moderate' || value === 'critical') return value;
  return 'moderate';
}

function normalisePort(value: unknown, fallback: PortSide): PortSide {
  if (value === 'top' || value === 'bottom' || value === 'left' || value === 'right') return value;
  return fallback;
}

function normaliseEdgeStyle(value: unknown): EdgeStyle {
  if (
    value === 'solid' ||
    value === 'default' ||
    value === 'dashed' ||
    value === 'message' ||
    value === 'association' ||
    value === 'friction'
  ) {
    return value;
  }
  return 'solid';
}

function normaliseFlowDirection(value: unknown): FlowDirection {
  return value === 'top-to-bottom' ? 'top-to-bottom' : 'bottom-to-top';
}

function sanitiseNode(raw: unknown, index: number): ProcessNode {
  const obj = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const lane = normaliseLane(obj.lane);
  const shape = normaliseShape(obj.shape);
  const defaultX = lane === 'external' ? -285 : lane === 'internal' ? 285 : 0;

  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id : `node-${Date.now()}-${index}`,
    shape,
    eventRole:
      obj.eventRole === 'start' || obj.eventRole === 'intermediate' || obj.eventRole === 'end'
        ? obj.eventRole
        : undefined,
    eventTrigger:
      obj.eventTrigger === 'none' ||
      obj.eventTrigger === 'message' ||
      obj.eventTrigger === 'timer' ||
      obj.eventTrigger === 'rule'
        ? obj.eventTrigger
        : undefined,
    taskKind:
      obj.taskKind === 'manual' ||
      obj.taskKind === 'service' ||
      obj.taskKind === 'rule' ||
      obj.taskKind === 'loop'
        ? obj.taskKind
        : undefined,
    gatewayKind:
      obj.gatewayKind === 'xor' || obj.gatewayKind === 'and' || obj.gatewayKind === 'or'
        ? obj.gatewayKind
        : undefined,
    lane,
    x: typeof obj.x === 'number' ? obj.x : defaultX,
    y: typeof obj.y === 'number' ? obj.y : 52 + index * 114,
    width:
      typeof obj.width === 'number'
        ? obj.width
        : shape === 'decision'
          ? 72
          : shape === 'terminal'
            ? 68
            : shape === 'document'
              ? 224
              : shape === 'touchpoint'
                ? 304
                : 296,
    height:
      typeof obj.height === 'number'
        ? obj.height
        : shape === 'terminal'
          ? 68
          : shape === 'decision'
            ? 72
            : shape === 'document'
              ? 66
              : shape === 'touchpoint'
                ? 74
                : 76,
    stepCode:
      typeof obj.stepCode === 'string' && obj.stepCode.trim()
        ? obj.stepCode
        : String(index + 1).padStart(2, '0'),
    title: typeof obj.title === 'string' && obj.title.trim() ? obj.title : `Stage ${index + 1}`,
    description: typeof obj.description === 'string' ? obj.description : '',
    owner: typeof obj.owner === 'string' ? obj.owner : '',
    systems: Array.isArray(obj.systems)
      ? obj.systems.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : [],
    duration: typeof obj.duration === 'string' ? obj.duration : '',
    touchMinutes: typeof obj.touchMinutes === 'number' ? obj.touchMinutes : undefined,
    waitMinutes: typeof obj.waitMinutes === 'number' ? obj.waitMinutes : undefined,
    hourlyRateGbp: typeof obj.hourlyRateGbp === 'number' ? obj.hourlyRateGbp : undefined,
    originNodeId:
      typeof obj.originNodeId === 'string' && obj.originNodeId.trim()
        ? obj.originNodeId
        : undefined,
    subProcessMapId:
      typeof obj.subProcessMapId === 'string' && obj.subProcessMapId.trim()
        ? obj.subProcessMapId
        : undefined,
    subProcessManualOverride:
      typeof obj.subProcessManualOverride === 'boolean'
        ? obj.subProcessManualOverride
        : undefined,
    hasFriction: Boolean(obj.hasFriction),
    frictionSeverity: normaliseSeverity(obj.frictionSeverity),
    frictionNote: typeof obj.frictionNote === 'string' ? obj.frictionNote : '',
  };
}

function sanitiseEdge(raw: unknown, index: number): ProcessEdge {
  const obj = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const portMode: PortMode = obj.portMode === 'manual' ? 'manual' : 'auto';
  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id : `edge-${Date.now()}-${index}`,
    sourceId: typeof obj.sourceId === 'string' ? obj.sourceId : '',
    sourcePort: normalisePort(obj.sourcePort, 'bottom'),
    targetId: typeof obj.targetId === 'string' ? obj.targetId : '',
    targetPort: normalisePort(obj.targetPort, 'top'),
    portMode,
    label: typeof obj.label === 'string' ? obj.label : '',
    style: normaliseEdgeStyle(obj.style),
    probabilityPct:
      typeof obj.probabilityPct === 'number' && !Number.isNaN(obj.probabilityPct)
        ? Math.max(0, Math.min(100, obj.probabilityPct))
        : undefined,
  };
}

function sanitiseMap(raw: unknown, index: number): ProcessMap {
  const obj = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const nodes = Array.isArray(obj.nodes) ? obj.nodes.map((n, idx) => sanitiseNode(n, idx)) : [];
  const validIds = new Set(nodes.map((n) => n.id));
  const edges = Array.isArray(obj.edges)
    ? obj.edges
        .map((e, idx) => sanitiseEdge(e, idx))
        .filter((e) => validIds.has(e.sourceId) && validIds.has(e.targetId))
    : [];

  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id : `imported-${Date.now()}-${index}`,
    code: typeof obj.code === 'string' ? obj.code : `IMP-${String(index + 1).padStart(2, '0')}`,
    title: typeof obj.title === 'string' && obj.title.trim() ? obj.title : `Imported Map ${index + 1}`,
    category: typeof obj.category === 'string' ? obj.category : 'Imported Workflow',
    description: typeof obj.description === 'string' ? obj.description : '',
    flowDirection: normaliseFlowDirection(obj.flowDirection),
    monthlyVolume: typeof obj.monthlyVolume === 'number' ? obj.monthlyVolume : 24,
    baselineMapId:
      typeof obj.baselineMapId === 'string' && obj.baselineMapId.trim()
        ? obj.baselineMapId
        : undefined,
    reviewStatus: (obj.reviewStatus === 'in-review' || obj.reviewStatus === 'approved'
      ? obj.reviewStatus
      : 'draft') as ReviewStatus,
    reviewerName: typeof obj.reviewerName === 'string' ? obj.reviewerName : undefined,
    reviewNote: typeof obj.reviewNote === 'string' ? obj.reviewNote : undefined,
    approvedAt: typeof obj.approvedAt === 'string' ? obj.approvedAt : undefined,
    nodes,
    edges,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
  };
}

export function parseImportedMapsJson(rawText: string): ProcessMap[] {
  const parsed: unknown = JSON.parse(rawText);
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) throw new Error('The JSON file contains an empty list.');
    return parsed.map((item, idx) => sanitiseMap(item, idx));
  }
  if (typeof parsed === 'object' && parsed !== null) {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.maps)) {
      if (obj.maps.length === 0) throw new Error('The workspace bundle contains no process maps.');
      return obj.maps.map((item, idx) => sanitiseMap(item, idx));
    }
    if ('title' in obj || 'nodes' in obj) {
      return [sanitiseMap(obj, 0)];
    }
  }
  throw new Error('Unrecognised Meridian JSON format.');
}

/**
 * Builds a standalone vector SVG blueprint of the current freeform + spine graph
 * styled with the active Theme Studio palette.
 */
export function buildProcessMapSvg(
  map: ProcessMap,
  themeId: string,
  frictionSpotlight: boolean,
  edgeRouting: EdgeRouting = 'orthogonal',
  customThemes: ThemePreset[] = [],
  allMaps: ProcessMap[] = []
): string {
  const theme = getThemeById(themeId, customThemes);
  const t = theme.tokens;
  const range = getVerticalRange(map.nodes);
  const nodeMap = new Map(map.nodes.map((n) => [n.id, n]));
  const boundsMap = new Map(
    map.nodes.map((node) => [node.id, getNodeVisualBounds(node, map.flowDirection, range)])
  );

  let minX = -460;
  let maxX = 460;
  let minY = 20;
  let maxY = 800;

  boundsMap.forEach((b) => {
    if (b.left - 80 < minX) minX = b.left - 80;
    if (b.left + b.width + 80 > maxX) maxX = b.left + b.width + 80;
    if (b.top - 60 < minY) minY = b.top - 60;
    if (b.top + b.height + 80 > maxY) maxY = b.top + b.height + 80;
  });

  const headerH = 88;
  const worldW = Math.max(960, maxX - minX);
  const worldH = Math.max(640, maxY - minY);
  const totalH = headerH + worldH;
  const offsetX = -minX;
  const offsetY = headerH - minY;
  const spineSvgX = offsetX;

  const analytics = analyseProcessMap(map, allMaps);
  const surfaceFill = t['--m-shape-bg'] || (theme.mode === 'light' ? '#ffffff' : '#111827');
  const borderColor = t['--m-shape-outline'] || (theme.mode === 'light' ? '#cbd5e1' : '#334155');
  const frictionCount = map.nodes.filter((n) => n.hasFriction).length;

  const parts: string[] = [];

  parts.push(
    `<defs>
      <pattern id="plx-dots" width="24" height="24" patternUnits="userSpaceOnUse">
        <circle cx="12" cy="12" r="1.1" fill="${t['--plx-text-muted']}" fill-opacity="0.18" />
      </pattern>
      <marker id="edge-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="${t['--m-line-color'] || t['--prism-secondary']}" />
      </marker>
      <marker id="edge-arrow-friction" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="${t['--prism-danger']}" />
      </marker>
      <marker id="msg-start" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6">
        <circle cx="5" cy="5" r="3.5" fill="${t['--plx-bg']}" stroke="${t['--prism-secondary']}" stroke-width="1.6" />
      </marker>
      <marker id="msg-end" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
        <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="${t['--plx-bg']}" stroke="${t['--prism-secondary']}" stroke-width="1.5" />
      </marker>
    </defs>`,
    `<rect width="${worldW}" height="${totalH}" fill="${t['--plx-bg']}" />`,
    `<rect width="${worldW}" height="${totalH}" fill="url(#plx-dots)" />`,
    // Header
    `<rect x="0" y="0" width="${worldW}" height="${headerH}" fill="${t['--plx-surface']}" />`,
    `<line x1="0" y1="${headerH}" x2="${worldW}" y2="${headerH}" stroke="${borderColor}" stroke-width="1" />`,
    `<text x="32" y="34" font-family="'Space Grotesk', system-ui, sans-serif" font-size="11" font-weight="700" letter-spacing="2.2" fill="${t['--prism-primary']}">MERIDIAN · ${escapeXml(map.code || 'MAP')} · ${map.flowDirection === 'bottom-to-top' ? 'BOTTOM → TOP' : 'TOP → BOTTOM'}</text>`,
    `<text x="32" y="62" font-family="'Space Grotesk', system-ui, sans-serif" font-size="22" font-weight="700" fill="${t['--plx-text']}">${escapeXml(map.title)}</text>`,
    `<text x="${worldW - 32}" y="38" text-anchor="end" font-family="'JetBrains Mono', monospace" font-size="11" fill="${t['--plx-text-muted']}">${map.nodes.length} SHAPES · ${map.edges.length} EDGES · ${frictionCount} FRICTION</text>`,
    `<text x="${worldW - 32}" y="58" text-anchor="end" font-family="'JetBrains Mono', monospace" font-size="10.5" fill="${t['--prism-primary']}">LEAD ${escapeXml(formatMinutes(analytics.totalLeadMinutes))} · EFF ${analytics.efficiencyPct}% · ${analytics.boundaryCrossings} CROSSINGS · ${escapeXml(formatCurrencyGbp(analytics.annualCostGbp, true))}/YR (${escapeXml(formatCurrencyGbp(analytics.annualFrictionCostGbp, true))} FRICTION)</text>`
  );

  // Darker External (Left) Half + Single Crisp 2px Central Meridian Balance Line
  parts.push(
    `<rect x="0" y="${headerH}" width="${Math.max(0, spineSvgX)}" height="${worldH}" fill="${theme.mode === 'light' ? '#0f172a' : '#000000'}" fill-opacity="${theme.mode === 'light' ? '0.06' : '0.28'}" />`,
    `<line x1="${spineSvgX}" y1="${headerH}" x2="${spineSvgX}" y2="${totalH}" stroke="${t['--m-spine-line'] || t['--prism-primary']}" stroke-opacity="0.92" stroke-width="2" />`
  );

  // Edges
  const parallelOffsets = computeParallelEdgeOffsets(map.edges);
  const branchWeights = resolveOutgoingBranchWeights(map.nodes, map.edges);
  map.edges.forEach((edge) => {
    const srcNode = nodeMap.get(edge.sourceId);
    const srcB = boundsMap.get(edge.sourceId);
    const tgtB = boundsMap.get(edge.targetId);
    if (!srcNode || !srcB || !tgtB) return;

    const obstacles: ReturnType<typeof getNodeVisualBounds>[] = [];
    boundsMap.forEach((b, id) => {
      if (id !== edge.sourceId && id !== edge.targetId) {
        obstacles.push(b);
      }
    });

    const geom = resolveEdgeGeometry(
      edge,
      srcNode,
      srcB,
      tgtB,
      map.flowDirection,
      edgeRouting,
      obstacles,
      parallelOffsets.get(edge.id) ?? 0
    );

    const shiftedPath = geom.pathD.replace(
      /([MLCQ])\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)(?:\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?))?(?:\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?))?/g,
      (_m, cmd, x1, y1, x2, y2, x3, y3) => {
        const p1 = `${Number(x1) + offsetX} ${Number(y1) + offsetY}`;
        if (x3 !== undefined) {
          const p2 = `${Number(x2) + offsetX} ${Number(y2) + offsetY}`;
          const p3 = `${Number(x3) + offsetX} ${Number(y3) + offsetY}`;
          return `${cmd} ${p1} ${p2} ${p3}`;
        }
        if (x2 !== undefined) {
          const p2 = `${Number(x2) + offsetX} ${Number(y2) + offsetY}`;
          return `${cmd} ${p1} ${p2}`;
        }
        return `${cmd} ${p1}`;
      }
    );

    const isFriction = edge.style === 'friction';
    const isMessage = edge.style === 'message' || edge.style === 'dashed';
    const isAssociation = edge.style === 'association';
    const isDefault = edge.style === 'default';
    const edgeDimmed = frictionSpotlight && !isFriction;
    const strokeColor = isFriction
      ? t['--prism-danger']
      : isMessage
        ? t['--prism-secondary']
        : t['--m-line-color'] || t['--prism-secondary'];
    const dash = isAssociation ? 'stroke-dasharray="2 4"' : isMessage ? 'stroke-dasharray="6 4"' : '';
    const mStart = isMessage ? 'marker-start="url(#msg-start)"' : '';
    const marker = isAssociation
      ? ''
      : isMessage
        ? 'marker-end="url(#msg-end)"'
        : isFriction
          ? 'marker-end="url(#edge-arrow-friction)"'
          : 'marker-end="url(#edge-arrow)"';

    parts.push(
      `<g data-export-edge-id="${escapeXml(edge.id)}" opacity="${edgeDimmed ? '0.16' : '1'}" data-source-id="${escapeXml(edge.sourceId)}" data-target-id="${escapeXml(edge.targetId)}">`
    );
    parts.push(
      `<path d="${shiftedPath}" fill="none" stroke="${strokeColor}" stroke-width="${isAssociation ? '1.65' : '2'}" ${dash} ${mStart} ${marker} />`
    );

    if (isDefault) {
      const sl = buildDefaultSlashLine(geom.start);
      parts.push(
        `<line x1="${sl.x1 + offsetX}" y1="${sl.y1 + offsetY}" x2="${sl.x2 + offsetX}" y2="${sl.y2 + offsetY}" stroke="${strokeColor}" stroke-width="2.2" stroke-linecap="round" />`
      );
    }

    if (geom.crossingPoint) {
      const cx = geom.crossingPoint.x + offsetX;
      const cy = geom.crossingPoint.y + offsetY;
      parts.push(
        `<rect x="${cx - 5}" y="${cy - 5}" width="10" height="10" rx="2" transform="rotate(45 ${cx} ${cy})" fill="${t['--plx-bg']}" stroke="${isFriction ? t['--prism-danger'] : t['--prism-primary']}" stroke-width="1.5" />`
      );
    }

    const edgeLabelText = formatEdgePillLabel(
      edge,
      srcNode,
      branchWeights.get(edge.id) ?? 1
    );
    if (edgeLabelText) {
      const mx = geom.midpoint.x + offsetX;
      const my = geom.midpoint.y + offsetY;
      const pillW = Math.max(54, edgeLabelText.length * 7 + 16);
      parts.push(
        `<rect x="${mx - pillW / 2}" y="${my - 11}" width="${pillW}" height="22" rx="11" fill="${surfaceFill}" stroke="${strokeColor}" stroke-width="1" />`,
        `<text x="${mx}" y="${my + 3.5}" text-anchor="middle" font-family="'JetBrains Mono', monospace" font-size="10" fill="${t['--plx-text']}">${escapeXml(edgeLabelText)}</text>`
      );
    }
    parts.push(`</g>`);
  });

  // Shapes
  map.nodes.forEach((node) => {
    const b = boundsMap.get(node.id);
    if (!b) return;
    const x = b.left + offsetX;
    const y = b.top + offsetY;
    const w = b.width;
    const h = b.height;
    const dimmed = frictionSpotlight && !node.hasFriction;
    const strokeColor = node.hasFriction
      ? t['--prism-danger']
      : node.shape === 'terminal'
        ? t['--prism-success']
        : node.shape === 'decision'
          ? t['--prism-warning']
          : node.lane === 'internal'
            ? t['--prism-primary']
            : t['--prism-secondary'];

    parts.push(`<g data-export-node-id="${escapeXml(node.id)}" opacity="${dimmed ? '0.28' : '1'}">`);

    if (node.shape === 'terminal') {
      const evRole = node.eventRole ?? (node.stepCode === 'B' ? 'end' : node.stepCode === 'A' ? 'start' : 'intermediate');
      const evStroke = evRole === 'end' ? t['--prism-danger'] : evRole === 'intermediate' ? t['--prism-tertiary'] : t['--prism-success'];
      if (w <= 120) {
        const cx = x + w / 2;
        const cy = y + h / 2;
        const r = Math.min(w, h) / 2 - 2;
        parts.push(
          `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${surfaceFill}" stroke="${evStroke}" stroke-width="${evRole === 'end' ? '4.5' : '2'}" />`
        );
        if (evRole === 'intermediate') {
          parts.push(`<circle cx="${cx}" cy="${cy}" r="${r - 5}" fill="none" stroke="${evStroke}" stroke-width="1.5" />`);
        }
        const evTrig = node.eventTrigger ?? 'none';
        if (evTrig === 'message') {
          parts.push(`<rect x="${cx - 9}" y="${cy - 6}" width="18" height="12" fill="none" stroke="${evStroke}" stroke-width="1.6" />`, `<polyline points="${cx - 9},${cy - 6} ${cx},${cy + 2} ${cx + 9},${cy - 6}" fill="none" stroke="${evStroke}" stroke-width="1.5" />`);
        } else if (evTrig === 'timer') {
          parts.push(`<circle cx="${cx}" cy="${cy}" r="9" fill="none" stroke="${evStroke}" stroke-width="1.6" />`, `<polyline points="${cx},${cy - 5} ${cx},${cy} ${cx + 4},${cy + 2}" fill="none" stroke="${evStroke}" stroke-width="1.6" />`);
        } else if (evTrig === 'rule') {
          parts.push(`<rect x="${cx - 7}" y="${cy - 8}" width="14" height="16" fill="none" stroke="${evStroke}" stroke-width="1.5" />`, `<line x1="${cx - 4}" y1="${cy - 3}" x2="${cx + 4}" y2="${cy - 3}" stroke="${evStroke}" stroke-width="1.2" />`, `<line x1="${cx - 4}" y1="${cy + 2}" x2="${cx + 4}" y2="${cy + 2}" stroke="${evStroke}" stroke-width="1.2" />`);
        }
        parts.push(
          `<text x="${x + w + 14}" y="${cy + 5}" font-family="'Space Grotesk', sans-serif" font-size="13.5" font-weight="700" fill="${t['--plx-text']}">${escapeXml(node.title)}</text>`
        );
      } else {
        parts.push(
          `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${surfaceFill}" stroke="${evStroke}" stroke-width="${evRole === 'end' ? '3.5' : '1.75'}" />`,
          `<text x="${x + w / 2}" y="${y + h / 2 + 5}" text-anchor="middle" font-family="'Space Grotesk', sans-serif" font-size="15" font-weight="700" fill="${t['--plx-text']}">${escapeXml(node.title)}</text>`
        );
      }
    } else if (node.shape === 'decision') {
      const cx = x + w / 2;
      const cy = y + h / 2;
      const gk = node.gatewayKind ?? 'xor';
      parts.push(
        `<polygon points="${cx},${y} ${x + w},${cy} ${cx},${y + h} ${x},${cy}" fill="${surfaceFill}" stroke="${strokeColor}" stroke-width="1.75" />`
      );
      if (gk === 'and') {
        parts.push(
          `<line x1="${cx}" y1="${cy - 12}" x2="${cx}" y2="${cy + 12}" stroke="${strokeColor}" stroke-width="3.2" stroke-linecap="round" />`,
          `<line x1="${cx - 12}" y1="${cy}" x2="${cx + 12}" y2="${cy}" stroke="${strokeColor}" stroke-width="3.2" stroke-linecap="round" />`
        );
      } else if (gk === 'or') {
        parts.push(`<circle cx="${cx}" cy="${cy}" r="11" fill="none" stroke="${strokeColor}" stroke-width="3" />`);
      } else {
        parts.push(
          `<line x1="${cx - 10}" y1="${cy - 10}" x2="${cx + 10}" y2="${cy + 10}" stroke="${strokeColor}" stroke-width="3.2" stroke-linecap="round" />`,
          `<line x1="${cx + 10}" y1="${cy - 10}" x2="${cx - 10}" y2="${cy + 10}" stroke="${strokeColor}" stroke-width="3.2" stroke-linecap="round" />`
        );
      }
      parts.push(
        `<text x="${x + w + 8}" y="${y - 4}" font-family="'Space Grotesk', sans-serif" font-size="13" font-weight="700" fill="${t['--plx-text']}">${escapeXml(node.title)}</text>`
      );
    } else if (node.shape === 'touchpoint') {
      const c = 16;
      const pts = `${x + c},${y} ${x + w - c},${y} ${x + w},${y + c} ${x + w},${y + h - c} ${x + w - c},${y + h} ${x + c},${y + h} ${x},${y + h - c} ${x},${y + c}`;
      parts.push(`<polygon points="${pts}" fill="${surfaceFill}" stroke="${strokeColor}" stroke-width="1.75" />`);
      wrapLines(node.title, 26, 2).forEach((line, idx) => {
        parts.push(
          `<text x="${x + 24}" y="${y + (h / 2) + (idx * 18) - 2}" font-family="'Space Grotesk', sans-serif" font-size="15" font-weight="700" fill="${t['--plx-text']}">${escapeXml(line)}</text>`
        );
      });
    } else if (node.shape === 'document') {
      const fold = 18;
      const docPts = `${x + 8},${y} ${x + w - fold},${y} ${x + w},${y + fold} ${x + w},${y + h - 8} ${x + w - 8},${y + h} ${x + 8},${y + h} ${x},${y + h - 8} ${x},${y + 8}`;
      parts.push(
        `<polygon points="${docPts}" fill="${surfaceFill}" stroke="${strokeColor}" stroke-width="1.6" />`,
        `<polyline points="${x + w - fold},${y} ${x + w - fold},${y + fold} ${x + w},${y + fold}" fill="none" stroke="${strokeColor}" stroke-width="1.35" />`
      );
      wrapLines(node.title, 20, 2).forEach((line, idx) => {
        parts.push(
          `<text x="${x + 16}" y="${y + (h / 2) + (idx * 17)}" font-family="'Space Grotesk', sans-serif" font-size="14" font-weight="700" fill="${t['--plx-text']}">${escapeXml(line)}</text>`
        );
      });
    } else if (node.shape === 'subprocess') {
      const sub = analytics.perNode.get(node.id)?.subProcess;
      const accentStripe =
        node.hasFriction || (sub?.frictionCount ?? 0) > 0
          ? t['--prism-danger']
          : node.lane === 'external'
            ? t['--prism-secondary']
            : t['--prism-primary'];
      parts.push(
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${surfaceFill}" stroke="${strokeColor}" stroke-width="2.25" />`,
        `<rect x="${x + 3}" y="${y + 3}" width="${w - 6}" height="${h - 6}" rx="9" fill="none" stroke="${strokeColor}" stroke-opacity="0.55" stroke-width="1" />`,
        `<rect x="${x}" y="${y + 4}" width="5" height="${h - 8}" rx="2" fill="${accentStripe}" />`
      );
      const subMeta = sub && !sub.isMissing && !sub.isCycle
        ? `${sub.stepCount} STEPS · ${formatMinutes(sub.touchMinutes + sub.waitMinutes)}`
        : 'SUB-PROCESS';
      parts.push(
        `<rect x="${x + w - 26}" y="${y + h - 22}" width="18" height="14" rx="3" fill="${t['--plx-surface']}" stroke="${t['--prism-primary']}" stroke-width="1.2" />`,
        `<text x="${x + w - 17}" y="${y + h - 12}" text-anchor="middle" font-family="'JetBrains Mono', monospace" font-size="10" font-weight="700" fill="${t['--prism-primary']}">+</text>`,
        `<text x="${x + 18}" y="${y + h - 14}" font-family="'JetBrains Mono', monospace" font-size="9.5" font-weight="600" fill="${t['--plx-text-muted']}">${escapeXml(subMeta)}</text>`
      );
      wrapLines(node.title, 26, 2).forEach((line, idx) => {
        parts.push(
          `<text x="${x + 18}" y="${y + 32 + idx * 17}" font-family="'Space Grotesk', sans-serif" font-size="15" font-weight="700" fill="${t['--plx-text']}">${escapeXml(line)}</text>`
        );
      });
    } else {
      // Crisp minimal-noise BPMN Task card
      const accentStripe = node.hasFriction ? t['--prism-danger'] : node.lane === 'external' ? t['--prism-secondary'] : t['--prism-primary'];
      parts.push(
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${surfaceFill}" stroke="${strokeColor}" stroke-width="1.6" />`,
        `<rect x="${x}" y="${y + 4}" width="4" height="${h - 8}" rx="2" fill="${accentStripe}" />`
      );
      const taskBadge = node.taskKind === 'service' ? 'AUTO' : node.taskKind === 'rule' ? 'RULE' : node.taskKind === 'loop' ? 'LOOP' : 'USER';
      parts.push(
        `<text x="${x + w - 12}" y="${y + 18}" text-anchor="end" font-family="'JetBrains Mono', monospace" font-size="9" font-weight="600" fill="${node.hasFriction ? t['--prism-danger'] : t['--plx-text-muted']}">${escapeXml(node.hasFriction ? `${node.frictionSeverity.toUpperCase()} · ${taskBadge}` : node.duration || taskBadge)}</text>`
      );
      wrapLines(node.title, 26, 2).forEach((line, idx) => {
        parts.push(
          `<text x="${x + 18}" y="${y + 42 + idx * 18}" font-family="'Space Grotesk', sans-serif" font-size="15" font-weight="700" fill="${t['--plx-text']}">${escapeXml(line)}</text>`
        );
      });
    }

    parts.push(`</g>`);
  });

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${worldW}" height="${totalH}" viewBox="0 0 ${worldW} ${totalH}">
  ${parts.join('\n  ')}
</svg>`;
}

export function exportMapAsSvg(
  map: ProcessMap,
  themeId: string,
  frictionSpotlight: boolean,
  edgeRouting: EdgeRouting = 'orthogonal',
  customThemes: ThemePreset[] = [],
  allMaps: ProcessMap[] = []
): void {
  const svg = buildProcessMapSvg(map, themeId, frictionSpotlight, edgeRouting, customThemes, allMaps);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  triggerDownload(blob, `${slugify(map.code ? `${map.code}-${map.title}` : map.title)}.svg`);
}

export async function exportMapAsPng(
  map: ProcessMap,
  themeId: string,
  frictionSpotlight: boolean,
  edgeRouting: EdgeRouting = 'orthogonal',
  customThemes: ThemePreset[] = [],
  allMaps: ProcessMap[] = []
): Promise<void> {
  const svgString = buildProcessMapSvg(map, themeId, frictionSpotlight, edgeRouting, customThemes, allMaps);
  const widthMatch = svgString.match(/width="(\d+)"/);
  const heightMatch = svgString.match(/height="(\d+)"/);
  const width = widthMatch ? Number(widthMatch[1]) : 1120;
  const height = heightMatch ? Number(heightMatch[1]) : 1200;

  const scale = 2;
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to rasterise SVG for PNG export.'));
      image.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');

    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode PNG output.'));
      }, 'image/png');
    });

    triggerDownload(pngBlob, `${slugify(map.code ? `${map.code}-${map.title}` : map.title)}.png`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const EXEC_SHAPE_LABELS: Record<ShapeKind, string> = {
  terminal: 'Event',
  decision: 'Gateway',
  touchpoint: 'Handshake',
  document: 'Data Object',
  action: 'Task',
  subprocess: 'Sub-Process',
};

const EXEC_LANE_LABELS: Record<NodeLane, string> = {
  external: 'External',
  spine: 'Meridian Spine',
  internal: 'Internal',
};

/**
 * Generates a completely self-contained offline Executive HTML Pack containing:
 * 1) Interactive Process River SVG + Guided Walkthrough controls
 * 2) Executive ROI & Audit Ledger table
 * Matches the active Meridian theme by default and supports a Print-Friendly Light toggle
 * plus automatic light-mode styling when printed to paper/PDF.
 */
export function buildExecutiveHtmlDocument(
  map: ProcessMap,
  themeId: string,
  frictionSpotlight: boolean,
  edgeRouting: EdgeRouting = 'orthogonal',
  customThemes: ThemePreset[] = [],
  baselineMap: ProcessMap | null = null,
  allMaps: ProcessMap[] = []
): string {
  const theme = getThemeById(themeId, customThemes);
  const t = theme.tokens;
  const lightTheme = getThemeById('swiss-grid-light', customThemes);
  const lt = lightTheme.tokens;

  const analytics = analyseProcessMap(map, allMaps);
  const scenarioDiff =
    baselineMap && baselineMap.id !== map.id ? compareProcessMaps(baselineMap, map, allMaps) : null;
  const primarySvg = buildProcessMapSvg(
    map,
    themeId,
    frictionSpotlight,
    edgeRouting,
    customThemes,
    allMaps
  ).replace(/^<\?xml[^>]*>\s*/i, '');
  const lightSvg =
    theme.mode === 'light'
      ? primarySvg
      : buildProcessMapSvg(
          map,
          'swiss-grid-light',
          frictionSpotlight,
          edgeRouting,
          customThemes,
          allMaps
        ).replace(/^<\?xml[^>]*>\s*/i, '');

  const stagePayload = analytics.orderedNodes.map((node, index) => {
    const metrics = analytics.perNode.get(node.id);
    const outgoing = map.edges
      .filter((e) => e.sourceId === node.id)
      .map((e) => {
        const tgt = map.nodes.find((n) => n.id === e.targetId);
        return {
          edgeId: e.id,
          label: e.label || 'Continue',
          targetId: e.targetId,
          targetTitle: tgt?.title ?? 'Next Stage',
          style: e.style,
        };
      });

    return {
      id: node.id,
      index: index + 1,
      stepCode: node.stepCode,
      title: node.title,
      shape: EXEC_SHAPE_LABELS[node.shape] ?? node.shape,
      lane: EXEC_LANE_LABELS[node.lane] ?? node.lane,
      owner: node.owner || 'Unassigned',
      systems: node.systems,
      duration: node.duration || '—',
      description: node.description || '',
      hasFriction: node.hasFriction,
      frictionSeverity: node.frictionSeverity,
      frictionNote: node.frictionNote || '',
      touchMinutes: metrics?.touchMinutes ?? 0,
      waitMinutes: metrics?.waitMinutes ?? 0,
      touchFormatted: formatMinutes(metrics?.touchMinutes ?? 0),
      waitFormatted: formatMinutes(metrics?.waitMinutes ?? 0),
      annualFrictionGbp: formatCurrencyGbp(metrics?.annualFrictionCostGbp ?? 0, false),
      annualTotalGbp: formatCurrencyGbp(metrics?.annualCostGbp ?? 0, false),
      outgoing,
    };
  });

  const safeJson = JSON.stringify({
    mapTitle: map.title,
    mapCode: map.code || 'MAP',
    isThemeLight: theme.mode === 'light',
    stages: stagePayload,
  }).replace(/</g, '\\u003c');

  const ledgerRows = stagePayload
    .map((s) => {
      const statusBadge = s.hasFriction
        ? `<span class="badge badge-danger">${escapeXml(s.frictionSeverity.toUpperCase())} FRICTION</span>`
        : `<span class="badge badge-ok">Normal</span>`;
      const systemsHtml =
        s.systems.length > 0
          ? escapeXml(s.systems.join(', '))
          : '<span class="muted">None</span>';
      return `<tr data-ledger-node-id="${escapeXml(s.id)}" data-friction="${s.hasFriction ? '1' : '0'}" data-search="${escapeXml(`${s.stepCode} ${s.title} ${s.owner} ${s.systems.join(' ')} ${s.lane}`.toLowerCase())}">
        <td class="mono">${escapeXml(s.stepCode)}</td>
        <td><strong>${escapeXml(s.title)}</strong><div class="sub">${escapeXml(s.shape)} · ${escapeXml(s.lane)}</div></td>
        <td>${escapeXml(s.owner)}</td>
        <td>${systemsHtml}</td>
        <td class="mono num">${escapeXml(s.touchFormatted)}</td>
        <td class="mono num">${escapeXml(s.waitFormatted)}</td>
        <td>${statusBadge}${s.hasFriction && s.frictionNote ? `<div class="sub">${escapeXml(s.frictionNote)}</div>` : ''}</td>
        <td class="mono num">${escapeXml(s.annualFrictionGbp)}</td>
      </tr>`;
    })
    .join('\n');

  const exportDate = new Date().toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const deltaBannerHtml =
    scenarioDiff && baselineMap
      ? `<section style="margin-bottom:16px;padding:12px 16px;border-radius:12px;border:1px solid var(--success);background:var(--surface);display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
        <div style="font-size:12px;">
          <strong class="mono" style="color:var(--success);letter-spacing:0.08em;text-transform:uppercase;">vs As-Is (${escapeXml(baselineMap.code || baselineMap.title)}):</strong>
          <span class="mono" style="margin-left:10px;">Lead Time ${escapeXml(formatMinutes(scenarioDiff.summary.asIsAnalytics.totalLeadMinutes))} → <strong>${escapeXml(formatMinutes(scenarioDiff.summary.toBeAnalytics.totalLeadMinutes))}</strong> (${scenarioDiff.summary.leadMinutesPctDelta > 0 ? '+' : ''}${scenarioDiff.summary.leadMinutesPctDelta}%)</span>
          <span class="mono" style="margin-left:12px;color:var(--success);">Friction ${scenarioDiff.summary.annualFrictionCostDeltaGbp <= 0 ? '' : '+'}${escapeXml(formatCurrencyGbp(scenarioDiff.summary.annualFrictionCostDeltaGbp, true))}/yr</span>
          <span class="mono muted" style="margin-left:12px;">${scenarioDiff.summary.resolvedFrictionCount} resolved · +${scenarioDiff.summary.addedCount} added · −${scenarioDiff.summary.removedCount} removed</span>
        </div>
      </section>`
      : '';

  const seenSubMapIds = new Set<string>();
  const resolvedSubProcesses = analytics.orderedNodes
    .map((node) => {
      if (node.shape !== 'subprocess') return null;
      const sub = analytics.perNode.get(node.id)?.subProcess;
      if (!sub || sub.isMissing || sub.isCycle) return null;
      const childMap = allMaps.find((m) => m.id === sub.childMapId);
      if (!childMap || seenSubMapIds.has(childMap.id)) return null;
      seenSubMapIds.add(childMap.id);
      return { node, sub, childMap };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  const subProcessesAppendixHtml =
    resolvedSubProcesses.length === 0
      ? ''
      : `<section id="panel-subprocesses" class="sub-appendix" aria-label="Nested Sub-Processes Appendix">
      <div class="sub-appendix-header">
        <div>
          <span class="mono" style="font-size:10px;letter-spacing:0.14em;text-transform:uppercase;color:var(--primary);font-weight:700;">Nested Sub-Processes Appendix</span>
          <h2 style="margin:2px 0 0;font-size:16px;">Linked Call Activities (${resolvedSubProcesses.length})</h2>
        </div>
        <span class="sub">Rolled-up sub-process telemetry &amp; child stage breakdown</span>
      </div>
      <div class="sub-appendix-grid">
        ${resolvedSubProcesses
          .map(({ sub, childMap }) => {
            const footprintParts = [
              sub.hasExternal ? 'EXT' : null,
              sub.hasSpine ? 'SPN' : null,
              sub.hasInternal ? 'INT' : null,
            ].filter(Boolean);
            const footprint = footprintParts.length > 0 ? footprintParts.join(' / ') : 'SPN';
            const childLead = formatMinutes(sub.touchMinutes + sub.waitMinutes);
            const childNodes = sub.childAnalytics?.orderedNodes ?? childMap.nodes;
            const childRows = childNodes
              .map((cn) => {
                const cm = sub.childAnalytics?.perNode.get(cn.id);
                const cTouch = formatMinutes(cm?.touchMinutes ?? 0);
                const cWait = formatMinutes(cm?.waitMinutes ?? 0);
                const cShape = EXEC_SHAPE_LABELS[cn.shape] ?? cn.shape;
                const cLane = EXEC_LANE_LABELS[cn.lane] ?? cn.lane;
                const cHealth = cn.hasFriction
                  ? `<span class="badge badge-danger">${escapeXml(cn.frictionSeverity.toUpperCase())}</span>${cn.frictionNote ? `<div class="sub">${escapeXml(cn.frictionNote)}</div>` : ''}`
                  : `<span class="badge badge-ok">Normal</span>`;
                return `<tr>
                  <td class="mono">${escapeXml(cn.stepCode || '•')}</td>
                  <td><strong>${escapeXml(cn.title)}</strong><div class="sub">${escapeXml(cShape)}</div></td>
                  <td>${escapeXml(cLane)}</td>
                  <td>${escapeXml(cn.owner || 'Unassigned')}</td>
                  <td class="mono num">${escapeXml(cTouch)}</td>
                  <td class="mono num">${escapeXml(cWait)}</td>
                  <td>${cHealth}</td>
                </tr>`;
              })
              .join('\n');

            return `<article class="sub-appendix-card" data-subprocess-appendix-id="${escapeXml(childMap.id)}">
              <div class="sub-card-head">
                <div>
                  <span class="badge mono" style="border-color:var(--primary);color:var(--primary);">${escapeXml(sub.childMapCode)}</span>
                  <strong style="margin-left:8px;font-size:14px;">${escapeXml(sub.childMapTitle)}</strong>
                </div>
                <div class="sub-card-stats mono">
                  <span class="badge">${escapeXml(footprint)}</span>
                  <span class="badge">${sub.stepCount} ${sub.stepCount === 1 ? 'step' : 'steps'}</span>
                  <span class="badge">${escapeXml(childLead)}</span>
                  <span class="badge">${sub.boundaryCrossings} ${sub.boundaryCrossings === 1 ? 'crossing' : 'crossings'}</span>
                </div>
              </div>
              <div style="overflow-x:auto;">
                <table>
                  <thead>
                    <tr>
                      <th>Step</th>
                      <th>Child Stage</th>
                      <th>Lane</th>
                      <th>Owner</th>
                      <th class="num">Touch</th>
                      <th class="num">Wait</th>
                      <th>Health</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${childRows}
                  </tbody>
                </table>
              </div>
            </article>`;
          })
          .join('\n')}
      </div>
    </section>`;

  const govStatus = map.reviewStatus ?? 'draft';
  const govBadgeHtml =
    govStatus === 'approved'
      ? `<span class="badge badge-ok" style="margin-left:8px;">✓ APPROVED${map.reviewerName ? ` · ${escapeXml(map.reviewerName)}` : ''}</span>`
      : govStatus === 'in-review'
        ? `<span class="badge" style="margin-left:8px;border-color:var(--warning);color:var(--warning);">IN REVIEW${map.reviewerName ? ` · ${escapeXml(map.reviewerName)}` : ''}</span>`
        : '';

  return `<!DOCTYPE html>
<html lang="en-GB" data-print-light="${theme.mode === 'light' ? 'true' : 'false'}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeXml(map.code ? `${map.code} · ` : '')}${escapeXml(map.title)} — Meridian Executive Pack</title>
  <style>
    :root {
      --bg: ${t['--plx-bg']};
      --surface: ${t['--plx-surface']};
      --card: ${t['--plx-card']};
      --border: ${t['--plx-border']};
      --text: ${t['--plx-text']};
      --muted: ${t['--plx-text-muted']};
      --primary: ${t['--prism-primary']};
      --secondary: ${t['--prism-secondary']};
      --success: ${t['--prism-success']};
      --warning: ${t['--prism-warning']};
      --danger: ${t['--prism-danger']};
    }
    html[data-print-light="true"] {
      --bg: ${lt['--plx-bg']};
      --surface: ${lt['--plx-surface']};
      --card: #f8fafc;
      --border: #cbd5e1;
      --text: #0f172a;
      --muted: #475569;
      --primary: ${lt['--prism-primary']};
      --secondary: ${lt['--prism-secondary']};
      --success: ${lt['--prism-success']};
      --warning: ${lt['--prism-warning']};
      --danger: ${lt['--prism-danger']};
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Helvetica, Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-variant-numeric: tabular-nums; }
    .topbar {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 24px;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
    }
    .brand { display: flex; flex-direction: column; gap: 2px; }
    .brand-code { font-size: 11px; letter-spacing: 0.16em; text-transform: uppercase; color: var(--primary); font-weight: 700; }
    .brand-title { font-size: 18px; font-weight: 700; }
    .brand-sub { font-size: 12px; color: var(--muted); }
    .controls { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .tabs {
      display: inline-flex;
      padding: 3px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--bg);
      gap: 4px;
    }
    .btn {
      cursor: pointer;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      padding: 7px 12px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .btn:hover { border-color: var(--primary); }
    .tab-btn { border: none; background: transparent; color: var(--muted); padding: 6px 12px; border-radius: 7px; font-size: 12px; font-weight: 600; cursor: pointer; }
    .tab-btn.active { background: var(--primary); color: #ffffff; }
    html[data-print-light="false"] .tab-btn.active { color: #0f172a; }
    .shell { max-width: 1440px; margin: 0 auto; padding: 20px 24px 40px; }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 12px;
      margin-bottom: 18px;
    }
    .kpi-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 14px 16px;
    }
    .kpi-label { font-size: 10px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--muted); margin-bottom: 4px; }
    .kpi-val { font-size: 22px; font-weight: 700; }
    .kpi-sub { font-size: 12px; color: var(--muted); margin-top: 2px; }
    .river-layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 340px;
      gap: 16px;
      align-items: start;
    }
    @media (max-width: 1024px) {
      .river-layout { grid-template-columns: 1fr; }
    }
    .svg-panel {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      overflow: hidden;
    }
    .svg-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 14px;
      border-bottom: 1px solid var(--border);
      font-size: 12px;
      color: var(--muted);
    }
    .svg-scroll {
      overflow: auto;
      max-height: 76vh;
      padding: 12px;
    }
    .svg-scroll svg { width: 100%; height: auto; display: block; border-radius: 10px; }
    .svg-scroll svg g[data-export-node-id] { cursor: pointer; transition: opacity 0.18s ease; }
    .walkthrough-panel {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 16px;
      position: sticky;
      top: 84px;
    }
    .wt-nav { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 12px; }
    .wt-step { font-size: 11px; color: var(--primary); font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; }
    .wt-title { font-size: 17px; font-weight: 700; margin: 4px 0 8px; }
    .wt-meta { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      border: 1px solid var(--border);
      background: var(--card);
    }
    .badge-danger { border-color: var(--danger); color: var(--danger); }
    .badge-ok { border-color: var(--success); color: var(--success); }
    .wt-desc { font-size: 13px; color: var(--muted); margin: 0 0 12px; }
    .wt-metrics {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin-bottom: 12px;
    }
    .wt-box { border: 1px solid var(--border); border-radius: 9px; padding: 8px 10px; background: var(--card); }
    .wt-box-label { font-size: 10px; text-transform: uppercase; color: var(--muted); }
    .wt-box-val { font-size: 13px; font-weight: 700; margin-top: 2px; }
    .wt-friction {
      border: 1px solid var(--danger);
      background: rgba(244, 63, 94, 0.08);
      border-radius: 10px;
      padding: 10px 12px;
      margin-bottom: 12px;
      font-size: 12px;
    }
    .wt-branches { display: flex; flex-direction: column; gap: 6px; margin-top: 10px; }
    .wt-branch-btn {
      width: 100%;
      text-align: left;
      justify-content: space-between;
      font-size: 12px;
    }
    .ledger-panel {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      overflow: hidden;
    }
    .ledger-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 12px 16px;
      border-bottom: 1px solid var(--border);
    }
    .search-input {
      background: var(--bg);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 7px 12px;
      font-size: 12px;
      min-width: 240px;
    }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th, td { padding: 10px 12px; text-align: left; border-bottom: 1px solid var(--border); vertical-align: top; }
    th { font-size: 10px; text-transform: uppercase; letter-spacing: 0.12em; color: var(--muted); background: var(--card); }
    td.num, th.num { text-align: right; }
    tr[data-ledger-node-id] { cursor: pointer; }
    tr[data-ledger-node-id]:hover { background: var(--card); }
    .sub { font-size: 11px; color: var(--muted); margin-top: 2px; }
    .muted { color: var(--muted); }
    .hidden { display: none !important; }
    .sub-appendix {
      margin-top: 18px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      overflow: hidden;
    }
    .sub-appendix-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 12px 16px;
      border-bottom: 1px solid var(--border);
      background: var(--card);
    }
    .sub-appendix-grid {
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 14px 16px;
    }
    .sub-appendix-card {
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow: hidden;
      background: var(--bg);
    }
    .sub-card-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 12px;
      border-bottom: 1px solid var(--border);
      background: var(--card);
    }
    .sub-card-stats { display: flex; flex-wrap: wrap; gap: 6px; font-size: 11px; }
    @media print {
      html {
        --bg: #ffffff !important;
        --surface: #ffffff !important;
        --card: #f8fafc !important;
        --border: #cbd5e1 !important;
        --text: #0f172a !important;
        --muted: #475569 !important;
      }
      .no-print { display: none !important; }
      .topbar { position: static; border-bottom: 2px solid #cbd5e1; }
      .shell { padding: 12px 0; }
      .river-layout { grid-template-columns: 1fr; }
      .svg-scroll { max-height: none; overflow: visible; padding: 0; }
      #svg-primary-slot { display: none !important; }
      #svg-light-slot { display: block !important; }
      .walkthrough-panel { position: static; page-break-inside: avoid; }
      .ledger-panel { display: block !important; margin-top: 20px; page-break-before: always; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="brand">
      <span class="brand-code mono">MERIDIAN EXECUTIVE PACK · ${escapeXml(map.code || 'MAP')} · ${escapeXml(exportDate)} ${govBadgeHtml}</span>
      <span class="brand-title">${escapeXml(map.title)}</span>
      <span class="brand-sub">${escapeXml(map.category)} · ${map.flowDirection === 'bottom-to-top' ? 'Bottom → Top Flow' : 'Top → Bottom Flow'} · ${analytics.monthlyVolume.toLocaleString()} runs/month</span>
    </div>
    <div class="controls no-print">
      <div class="tabs" role="tablist">
        <button type="button" id="tab-btn-river" class="tab-btn active" role="tab" aria-selected="true">Process River &amp; Walkthrough</button>
        <button type="button" id="tab-btn-audit" class="tab-btn" role="tab" aria-selected="false">Executive ROI &amp; Audit Ledger</button>
      </div>
      <button type="button" id="btn-toggle-light" class="btn">Print-Friendly Light</button>
      <button type="button" id="btn-print" class="btn">Print / Save PDF</button>
    </div>
  </header>

  <main class="shell">
    ${deltaBannerHtml}
    <section class="kpi-grid" aria-label="Executive ROI Summary">
      <div class="kpi-card">
        <div class="kpi-label mono">End-to-End Lead Time</div>
        <div class="kpi-val mono">${escapeXml(formatMinutes(analytics.totalLeadMinutes))}</div>
        <div class="kpi-sub">Touch ${escapeXml(formatMinutes(analytics.totalTouchMinutes))} · ${analytics.efficiencyPct}% efficiency</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label mono">Boundary Tax</div>
        <div class="kpi-val mono">${analytics.boundaryCrossings} crossings · ${analytics.systemHops} system hops</div>
        <div class="kpi-sub">External ↔ Internal handoffs across ${analytics.orderedNodes.length} stages</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label mono">Annual Friction Exposure</div>
        <div class="kpi-val mono" style="color: var(--danger);">${escapeXml(formatCurrencyGbp(analytics.annualFrictionCostGbp, false))}</div>
        <div class="kpi-sub">${analytics.frictionCount} friction stage${analytics.frictionCount === 1 ? '' : 's'} flagged</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label mono">Total Annual Run Cost</div>
        <div class="kpi-val mono">${escapeXml(formatCurrencyGbp(analytics.annualCostGbp, false))}</div>
        <div class="kpi-sub">${escapeXml(formatMinutes(analytics.totalWaitMinutes))} cumulative wait / delay</div>
      </div>
    </section>

    <section id="panel-river" class="river-layout">
      <div class="svg-panel">
        <div class="svg-toolbar no-print">
          <span>Click any stage on the Meridian diagram to inspect or step through with Next / Prev</span>
          <button type="button" id="btn-friction-only" class="btn">Bottlenecks Only: OFF</button>
        </div>
        <div class="svg-scroll">
          <div id="svg-primary-slot" class="${theme.mode === 'light' ? 'hidden' : ''}">${primarySvg}</div>
          <div id="svg-light-slot" class="${theme.mode === 'light' ? '' : 'hidden'}">${lightSvg}</div>
        </div>
      </div>

      <aside class="walkthrough-panel" aria-label="Guided Stage Walkthrough">
        <div class="wt-nav no-print">
          <button type="button" id="btn-prev" class="btn">← Prev</button>
          <span id="wt-counter" class="mono" style="font-size:12px;color:var(--muted);">1 / ${Math.max(1, stagePayload.length)}</span>
          <button type="button" id="btn-next" class="btn">Next →</button>
        </div>
        <div id="wt-step" class="wt-step mono"></div>
        <h2 id="wt-title" class="wt-title"></h2>
        <div id="wt-meta" class="wt-meta"></div>
        <p id="wt-desc" class="wt-desc"></p>
        <div id="wt-metrics" class="wt-metrics"></div>
        <div id="wt-friction" class="wt-friction hidden"></div>
        <div id="wt-branches" class="wt-branches no-print"></div>
      </aside>
    </section>

    <section id="panel-audit" class="ledger-panel hidden">
      <div class="ledger-bar no-print">
        <strong>Operational Audit Ledger (${stagePayload.length} stages)</strong>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <input id="ledger-search" type="search" class="search-input" placeholder="Search stage, owner, system or lane…" />
          <button type="button" id="btn-ledger-friction" class="btn">Flagged Only: OFF</button>
        </div>
      </div>
      <div style="overflow-x:auto;">
        <table>
          <thead>
            <tr>
              <th>Code</th>
              <th>Stage &amp; Polarity</th>
              <th>Owner</th>
              <th>Systems</th>
              <th class="num">Touch</th>
              <th class="num">Wait</th>
              <th>Health &amp; Bottleneck Note</th>
              <th class="num">Annual Friction</th>
            </tr>
          </thead>
          <tbody id="ledger-tbody">
            ${ledgerRows}
          </tbody>
        </table>
      </div>
    </section>
    ${subProcessesAppendixHtml}
  </main>

  <script id="meridian-pack-data" type="application/json">${safeJson}</script>
  <script>
    (function () {
      var dataEl = document.getElementById('meridian-pack-data');
      var payload = dataEl ? JSON.parse(dataEl.textContent || '{}') : { stages: [] };
      var stages = payload.stages || [];
      var activeId = stages[0] ? stages[0].id : null;
      var bottlenecksOnly = false;
      var ledgerFrictionOnly = false;

      var tabRiver = document.getElementById('tab-btn-river');
      var tabAudit = document.getElementById('tab-btn-audit');
      var panelRiver = document.getElementById('panel-river');
      var panelAudit = document.getElementById('panel-audit');
      var btnLight = document.getElementById('btn-toggle-light');
      var btnPrint = document.getElementById('btn-print');
      var btnFriction = document.getElementById('btn-friction-only');
      var btnPrev = document.getElementById('btn-prev');
      var btnNext = document.getElementById('btn-next');
      var primarySlot = document.getElementById('svg-primary-slot');
      var lightSlot = document.getElementById('svg-light-slot');

      function switchTab(tab) {
        var isRiver = tab === 'river';
        panelRiver.classList.toggle('hidden', !isRiver);
        panelAudit.classList.toggle('hidden', isRiver);
        tabRiver.classList.toggle('active', isRiver);
        tabAudit.classList.toggle('active', !isRiver);
        tabRiver.setAttribute('aria-selected', isRiver ? 'true' : 'false');
        tabAudit.setAttribute('aria-selected', !isRiver ? 'true' : 'false');
      }

      tabRiver.addEventListener('click', function () { switchTab('river'); });
      tabAudit.addEventListener('click', function () { switchTab('audit'); });

      function syncLightMode(isLight) {
        document.documentElement.setAttribute('data-print-light', isLight ? 'true' : 'false');
        if (btnLight) {
          btnLight.textContent = isLight ? 'Theme: Light (Active)' : 'Print-Friendly Light';
        }
        if (primarySlot && lightSlot) {
          primarySlot.classList.toggle('hidden', isLight);
          lightSlot.classList.toggle('hidden', !isLight);
        }
      }

      if (btnLight) {
        if (payload.isThemeLight) {
          btnLight.classList.add('hidden');
        }
        btnLight.addEventListener('click', function () {
          var current = document.documentElement.getAttribute('data-print-light') === 'true';
          syncLightMode(!current);
        });
      }
      if (btnPrint) {
        btnPrint.addEventListener('click', function () { window.print(); });
      }

      function visibleStages() {
        if (!bottlenecksOnly) return stages;
        var flagged = stages.filter(function (s) { return s.hasFriction; });
        return flagged.length > 0 ? flagged : stages;
      }

      function esc(str) {
        return String(str)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      function renderActiveStage() {
        var seq = visibleStages();
        if (seq.length === 0) return;
        var idx = seq.findIndex(function (s) { return s.id === activeId; });
        if (idx < 0) {
          idx = 0;
          activeId = seq[0].id;
        }
        var stage = seq[idx];
        document.getElementById('wt-counter').textContent = (idx + 1) + ' / ' + seq.length;
        document.getElementById('wt-step').textContent = 'STEP ' + stage.stepCode + ' · ' + stage.shape + ' · ' + stage.lane;
        document.getElementById('wt-title').textContent = stage.title;

        var metaParts = ['<span class="badge">Owner: ' + esc(stage.owner) + '</span>'];
        if (stage.duration) metaParts.push('<span class="badge mono">' + esc(stage.duration) + '</span>');
        if (stage.systems && stage.systems.length) {
          stage.systems.forEach(function (sys) {
            metaParts.push('<span class="badge">' + esc(sys) + '</span>');
          });
        }
        document.getElementById('wt-meta').innerHTML = metaParts.join('');
        document.getElementById('wt-desc').textContent = stage.description || 'No description recorded for this stage.';

        document.getElementById('wt-metrics').innerHTML =
          '<div class="wt-box"><div class="wt-box-label mono">Touch / Wait</div><div class="wt-box-val mono">' + esc(stage.touchFormatted) + ' / ' + esc(stage.waitFormatted) + '</div></div>' +
          '<div class="wt-box"><div class="wt-box-label mono">Annual Exposure</div><div class="wt-box-val mono">' + esc(stage.annualFrictionGbp) + '</div></div>';

        var frictionEl = document.getElementById('wt-friction');
        if (stage.hasFriction) {
          frictionEl.classList.remove('hidden');
          frictionEl.innerHTML = '<strong>' + esc(stage.frictionSeverity.toUpperCase()) + ' BOTTLENECK</strong><div style="margin-top:4px;">' + esc(stage.frictionNote || 'Friction flagged on this stage.') + '</div>';
        } else {
          frictionEl.classList.add('hidden');
        }

        var branchesEl = document.getElementById('wt-branches');
        if (stage.outgoing && stage.outgoing.length) {
          branchesEl.innerHTML = '<div class="mono" style="font-size:10px;text-transform:uppercase;color:var(--muted);">Next Path Options</div>' +
            stage.outgoing.map(function (b) {
              return '<button type="button" class="btn wt-branch-btn" data-jump-node-id="' + esc(b.targetId) + '"><span>' + esc(b.label) + ' → ' + esc(b.targetTitle) + '</span></button>';
            }).join('');
        } else {
          branchesEl.innerHTML = '';
        }

        document.querySelectorAll('g[data-export-node-id]').forEach(function (el) {
          var id = el.getAttribute('data-export-node-id');
          el.style.opacity = id === activeId ? '1' : '0.32';
        });
        document.querySelectorAll('g[data-export-edge-id]').forEach(function (el) {
          var s = el.getAttribute('data-source-id');
          var t = el.getAttribute('data-target-id');
          el.style.opacity = (s === activeId || t === activeId) ? '1' : '0.2';
        });
      }

      document.addEventListener('click', function (ev) {
        var nodeEl = ev.target && ev.target.closest ? ev.target.closest('g[data-export-node-id]') : null;
        if (nodeEl) {
          activeId = nodeEl.getAttribute('data-export-node-id');
          renderActiveStage();
          return;
        }
        var jumpBtn = ev.target && ev.target.closest ? ev.target.closest('[data-jump-node-id]') : null;
        if (jumpBtn) {
          activeId = jumpBtn.getAttribute('data-jump-node-id');
          renderActiveStage();
          return;
        }
        var ledgerRow = ev.target && ev.target.closest ? ev.target.closest('tr[data-ledger-node-id]') : null;
        if (ledgerRow) {
          activeId = ledgerRow.getAttribute('data-ledger-node-id');
          switchTab('river');
          renderActiveStage();
        }
      });

      function step(delta) {
        var seq = visibleStages();
        if (seq.length === 0) return;
        var idx = seq.findIndex(function (s) { return s.id === activeId; });
        var nextIdx = idx < 0 ? 0 : (idx + delta + seq.length) % seq.length;
        activeId = seq[nextIdx].id;
        renderActiveStage();
      }

      if (btnPrev) btnPrev.addEventListener('click', function () { step(-1); });
      if (btnNext) btnNext.addEventListener('click', function () { step(1); });
      if (btnFriction) {
        btnFriction.addEventListener('click', function () {
          bottlenecksOnly = !bottlenecksOnly;
          btnFriction.textContent = 'Bottlenecks Only: ' + (bottlenecksOnly ? 'ON' : 'OFF');
          renderActiveStage();
        });
      }

      var searchEl = document.getElementById('ledger-search');
      var btnLedgerFriction = document.getElementById('btn-ledger-friction');
      function filterLedger() {
        var q = searchEl ? searchEl.value.trim().toLowerCase() : '';
        document.querySelectorAll('#ledger-tbody tr').forEach(function (row) {
          var matchesSearch = !q || (row.getAttribute('data-search') || '').indexOf(q) >= 0;
          var matchesFriction = !ledgerFrictionOnly || row.getAttribute('data-friction') === '1';
          row.classList.toggle('hidden', !(matchesSearch && matchesFriction));
        });
      }
      if (searchEl) searchEl.addEventListener('input', filterLedger);
      if (btnLedgerFriction) {
        btnLedgerFriction.addEventListener('click', function () {
          ledgerFrictionOnly = !ledgerFrictionOnly;
          btnLedgerFriction.textContent = 'Flagged Only: ' + (ledgerFrictionOnly ? 'ON' : 'OFF');
          filterLedger();
        });
      }

      document.addEventListener('keydown', function (ev) {
        if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA')) return;
        if (ev.key === 'ArrowRight') step(1);
        else if (ev.key === 'ArrowLeft') step(-1);
      });

      syncLightMode(Boolean(payload.isThemeLight));
      renderActiveStage();
    })();
  </script>
</body>
</html>`;
}

export function exportMapAsExecutiveHtml(
  map: ProcessMap,
  themeId: string,
  frictionSpotlight: boolean,
  edgeRouting: EdgeRouting = 'orthogonal',
  customThemes: ThemePreset[] = [],
  baselineMap: ProcessMap | null = null,
  allMaps: ProcessMap[] = []
): void {
  const html = buildExecutiveHtmlDocument(
    map,
    themeId,
    frictionSpotlight,
    edgeRouting,
    customThemes,
    baselineMap,
    allMaps
  );
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const baseName = slugify(map.code ? `${map.code}-${map.title}` : map.title);
  triggerDownload(blob, `${baseName}-executive-pack.html`);
}
