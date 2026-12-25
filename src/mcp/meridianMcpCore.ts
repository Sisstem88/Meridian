import { createDefaultWorkspaceMaps } from '../data/blankWorkspace';
import {
  EdgeStyle,
  EventRole,
  EventTrigger,
  FlowDirection,
  FrictionSeverity,
  GatewayKind,
  NodeLane,
  PortSide,
  ProcessEdge,
  ProcessMap,
  ProcessNode,
  ReviewStatus,
  ShapeKind,
  TaskKind,
} from '../types/process';
import { analyseProcessMap } from '../utils/analytics';
import { compareProcessMaps } from '../utils/diff';
import {
  applyCalibratedTimingsToMap,
  calibrateMapFromEventLogCsv,
} from '../utils/eventLog';
import {
  buildExecutiveHtmlDocument,
  buildProcessMapMarkdown,
  buildProcessMapSvg,
  parseImportedMapsJson,
} from '../utils/exporters';
import { tidyNodesToSpine } from '../utils/geometry';
import {
  buildBpmnXml,
  buildMermaidFlowchart,
  parseBpmnXml,
  parseMermaidFlowchart,
} from '../utils/interchange';
import { buildAllFrictionTickets } from '../utils/issueHooks';

export interface WorkspaceSnapshot {
  version: number;
  updatedAt: string;
  activeMapId: string;
  maps: ProcessMap[];
}

export interface WorkspaceStoreAdapter {
  load: () => WorkspaceSnapshot;
  save: (snapshot: WorkspaceSnapshot) => void;
}

export function createDefaultWorkspaceSnapshot(): WorkspaceSnapshot {
  const cleanMaps = createDefaultWorkspaceMaps();
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    activeMapId: cleanMaps[0].id,
    maps: cleanMaps,
  };
}

export function createMemoryWorkspaceStore(
  initial?: WorkspaceSnapshot
): WorkspaceStoreAdapter {
  let state = initial ?? createDefaultWorkspaceSnapshot();
  return {
    load: () => state,
    save: (next) => {
      state = next;
    },
  };
}

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

function resolveMap(snapshot: WorkspaceSnapshot, mapRef?: unknown): ProcessMap {
  if (typeof mapRef === 'string' && mapRef.trim()) {
    const found = snapshot.maps.find(
      (m) => m.id === mapRef || m.code.toLowerCase() === mapRef.toLowerCase()
    );
    if (!found) {
      throw new Error(`Process map "${mapRef}" not found in workspace.`);
    }
    return found;
  }
  return snapshot.maps.find((m) => m.id === snapshot.activeMapId) ?? snapshot.maps[0];
}

/**
 * Deterministic offline SOP/notes parser: converts structured steps or bullet lists
 * into an External | Meridian Spine | Internal ProcessMap without any external AI key.
 */
export function parseSopTextOffline(
  sopText: string,
  title = 'Generated Workflow',
  code = 'SOP-01',
  flowDirection: FlowDirection = 'bottom-to-top'
): ProcessMap {
  const lines = sopText
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^[-*•\d.)]+\s*/, ''))
    .filter((l) => l.length > 2);

  if (lines.length === 0) {
    throw new Error('SOP text contained no recognisable steps.');
  }

  const nodes: ProcessNode[] = lines.map((rawLine, idx) => {
    const lower = rawLine.toLowerCase();
    const isStart =
      idx === 0 &&
      (/\b(start|trigger|initiate)\b/.test(lower) || rawLine.split(/\s+/).length <= 4);
    const isEnd =
      idx === lines.length - 1 && /\b(complete|done|closed|finish|end|issued|live)\b/.test(lower);
    const isDecision =
      rawLine.endsWith('?') || /\b(if|check|decide|approve|approved|triggered|verify|gate)\b/.test(lower);
    const isDoc = /\b(pack|document|form|pdf|evidence|report|schedule|contract|invoice)\b/.test(lower);
    const shape: ShapeKind =
      isStart || isEnd
        ? 'terminal'
        : isDecision
          ? 'decision'
          : isDoc
            ? 'document'
            : /\b(handshake|intake|handover|sync|meeting|triage)\b/.test(lower)
              ? 'touchpoint'
              : 'action';

    const lane: NodeLane =
      shape === 'terminal' || shape === 'decision' || shape === 'touchpoint'
        ? 'spine'
        : /\b(client|customer|external|supplier|vendor|applicant|partner|portal)\b/.test(lower)
          ? 'external'
          : 'internal';

    const hasFriction = /\b(manual|delay|slow|wait|stall|chase|bottleneck|rework|re-key)\b/.test(
      lower
    );
    const taskKind: TaskKind = /\b(api|auto|automated|webhook|cron|script|sync)\b/.test(lower)
      ? 'service'
      : 'manual';

    const dims =
      shape === 'terminal'
        ? { width: 68, height: 68 }
        : shape === 'decision'
          ? { width: 72, height: 72 }
          : shape === 'document'
            ? { width: 224, height: 66 }
            : shape === 'touchpoint'
              ? { width: 304, height: 74 }
              : { width: 296, height: 76 };

    const cleanTitle = rawLine.length > 64 ? `${rawLine.slice(0, 61)}…` : rawLine;
    return {
      id: `sop-n-${idx + 1}`,
      shape,
      ...(shape === 'terminal'
        ? {
            eventRole: (isEnd ? 'end' : isStart ? 'start' : 'intermediate') as EventRole,
            eventTrigger: 'none' as EventTrigger,
          }
        : {}),
      ...(shape === 'decision' ? { gatewayKind: 'xor' as GatewayKind } : {}),
      ...(shape === 'action' || shape === 'touchpoint' ? { taskKind } : {}),
      lane,
      x: lane === 'external' ? -285 : lane === 'internal' ? 285 : 0,
      y: 56 + idx * 116,
      ...dims,
      stepCode:
        shape === 'terminal'
          ? isEnd
            ? 'B'
            : 'A'
          : String(idx + 1).padStart(2, '0'),
      title: cleanTitle,
      description: rawLine,
      owner: lane === 'external' ? 'External Party' : 'Internal Owner',
      systems: [],
      duration: shape === 'terminal' ? 'Trigger' : '25 mins',
      touchMinutes: shape === 'terminal' ? 0 : 15,
      waitMinutes: shape === 'terminal' ? 0 : hasFriction ? 180 : 10,
      hourlyRateGbp: shape === 'terminal' ? 0 : 65,
      hasFriction,
      frictionSeverity: hasFriction ? ('moderate' as FrictionSeverity) : ('minor' as FrictionSeverity),
      frictionNote: hasFriction ? 'Flagged automatically from SOP keywords.' : '',
    };
  });

  const edges: ProcessEdge[] = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const src = nodes[i];
    const tgt = nodes[i + 1];
    const touchesDoc = src.shape === 'document' || tgt.shape === 'document';
    const crosses =
      (src.lane === 'external' && tgt.lane === 'internal') ||
      (src.lane === 'internal' && tgt.lane === 'external');
    const style: EdgeStyle = tgt.hasFriction
      ? 'friction'
      : touchesDoc
        ? 'association'
        : crosses
          ? 'message'
          : 'solid';

    edges.push({
      id: `sop-e-${i + 1}`,
      sourceId: src.id,
      sourcePort: 'bottom',
      targetId: tgt.id,
      targetPort: 'top',
      portMode: 'auto',
      label: '',
      style,
    });
  }

  return {
    id: `map-${Date.now().toString(36)}`,
    code,
    title,
    category: 'Generated SOP',
    description: 'Generated offline from SOP steps.',
    flowDirection,
    monthlyVolume: 24,
    nodes: tidyNodesToSpine(nodes, edges),
    edges,
    updatedAt: new Date().toISOString(),
  };
}

export const MERIDIAN_MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'meridian_list_maps',
    description:
      'List all Meridian workflow maps in the workspace along with Lead Time, Boundary Tax, and Annual Friction Exposure GBP metrics.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'meridian_get_map',
    description:
      'Retrieve full nodes, edges, friction register, and computed branch-aware ROI analytics for a workflow map.',
    inputSchema: {
      type: 'object',
      properties: {
        mapId: { type: 'string', description: 'Map ID or code (defaults to active map).' },
      },
    },
  },
  {
    name: 'meridian_create_map',
    description:
      'Create a new Meridian process map from structured stages/edges OR offline SOP text bullet points, and activate it in the workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        code: { type: 'string' },
        category: { type: 'string' },
        description: { type: 'string' },
        flowDirection: { type: 'string', enum: ['bottom-to-top', 'top-to-bottom'] },
        monthlyVolume: { type: 'number' },
        sopText: {
          type: 'string',
          description: 'Optional multi-line SOP steps or bullet points to auto-map onto External | Spine | Internal lanes offline.',
        },
      },
      required: ['title'],
    },
  },
  {
    name: 'meridian_build_flow',
    description:
      'Create or replace a complete Meridian process map in a single call with all stages (external/spine/internal lanes, BPMN subtypes, timings, friction flags) and edges, automatically laid out on the vertical spine.',
    inputSchema: {
      type: 'object',
      properties: {
        mapId: {
          type: 'string',
          description: 'Optional existing map ID or code to replace; omit to create a new map.',
        },
        title: { type: 'string' },
        code: { type: 'string' },
        category: { type: 'string' },
        description: { type: 'string' },
        flowDirection: { type: 'string', enum: ['bottom-to-top', 'top-to-bottom'] },
        monthlyVolume: { type: 'number' },
        baselineMapId: { type: 'string' },
        stages: {
          type: 'array',
          description: 'Ordered process stages to place on the canvas',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'Short stage key referenced by edges (e.g. "s1", "gate1")' },
              title: { type: 'string' },
              description: { type: 'string' },
              shape: {
                type: 'string',
                enum: ['terminal', 'action', 'touchpoint', 'decision', 'document', 'subprocess'],
              },
              lane: { type: 'string', enum: ['external', 'spine', 'internal'] },
              eventRole: { type: 'string', enum: ['start', 'intermediate', 'end'] },
              eventTrigger: { type: 'string', enum: ['none', 'message', 'timer', 'rule'] },
              taskKind: { type: 'string', enum: ['manual', 'service', 'rule', 'loop'] },
              gatewayKind: { type: 'string', enum: ['xor', 'and', 'or'] },
              stepCode: { type: 'string' },
              owner: { type: 'string' },
              systems: { type: 'array', items: { type: 'string' } },
              duration: { type: 'string' },
              touchMinutes: { type: 'number' },
              waitMinutes: { type: 'number' },
              hourlyRateGbp: { type: 'number' },
              hasFriction: { type: 'boolean' },
              frictionSeverity: { type: 'string', enum: ['minor', 'moderate', 'critical'] },
              frictionNote: { type: 'string' },
              subProcessMapId: { type: 'string' },
            },
            required: ['title'],
          },
        },
        edges: {
          type: 'array',
          description: 'Connections between stages (if omitted, stages are linked sequentially in order)',
          items: {
            type: 'object',
            properties: {
              from: { type: 'string', description: 'Source stage id (or 0-based index)' },
              to: { type: 'string', description: 'Target stage id (or 0-based index)' },
              label: { type: 'string' },
              style: {
                type: 'string',
                enum: ['solid', 'default', 'dashed', 'message', 'association', 'friction'],
              },
              probabilityPct: { type: 'number' },
            },
            required: ['from', 'to'],
          },
        },
      },
      required: ['title', 'stages'],
    },
  },
  {
    name: 'meridian_upsert_stage',
    description:
      'Create or update a workflow stage (shape, lane polarity external/spine/internal, BPMN subtype, telemetry minutes/GBP, friction flag) and tidy layout.',
    inputSchema: {
      type: 'object',
      properties: {
        mapId: { type: 'string' },
        nodeId: { type: 'string', description: 'Existing node ID to update, or omit to add a new stage.' },
        title: { type: 'string' },
        description: { type: 'string' },
        shape: {
          type: 'string',
          enum: ['terminal', 'action', 'touchpoint', 'decision', 'document', 'subprocess'],
        },
        eventRole: { type: 'string', enum: ['start', 'intermediate', 'end'] },
        eventTrigger: { type: 'string', enum: ['none', 'message', 'timer', 'rule'] },
        taskKind: { type: 'string', enum: ['manual', 'service', 'rule', 'loop'] },
        gatewayKind: { type: 'string', enum: ['xor', 'and', 'or'] },
        subProcessMapId: {
          type: 'string',
          description: 'Linked child ProcessMap ID when shape is subprocess.',
        },
        subProcessManualOverride: { type: 'boolean' },
        lane: { type: 'string', enum: ['external', 'spine', 'internal'] },
        stepCode: { type: 'string' },
        owner: { type: 'string' },
        systems: { type: 'array', items: { type: 'string' } },
        duration: { type: 'string' },
        touchMinutes: { type: 'number' },
        waitMinutes: { type: 'number' },
        hourlyRateGbp: { type: 'number' },
        hasFriction: { type: 'boolean' },
        frictionSeverity: { type: 'string', enum: ['minor', 'moderate', 'critical'] },
        frictionNote: { type: 'string' },
      },
    },
  },
  {
    name: 'meridian_connect_stages',
    description:
      'Connect two stages with smart routing, connector style (solid, default, message, association, friction), and optional gateway branch probabilityPct.',
    inputSchema: {
      type: 'object',
      properties: {
        mapId: { type: 'string' },
        sourceId: { type: 'string' },
        targetId: { type: 'string' },
        label: { type: 'string' },
        style: { type: 'string', enum: ['solid', 'default', 'dashed', 'message', 'association', 'friction'] },
        probabilityPct: { type: 'number' },
        sourcePort: { type: 'string', enum: ['top', 'bottom', 'left', 'right'] },
        targetPort: { type: 'string', enum: ['top', 'bottom', 'left', 'right'] },
      },
      required: ['sourceId', 'targetId'],
    },
  },
  {
    name: 'meridian_delete_stage',
    description: 'Delete a stage and its connected edges from a map.',
    inputSchema: {
      type: 'object',
      properties: {
        mapId: { type: 'string' },
        nodeId: { type: 'string' },
      },
      required: ['nodeId'],
    },
  },
  {
    name: 'meridian_analyse_map',
    description:
      'Run Meridian branch-aware XOR/OR/AND analytics to compute Lead Time, Efficiency %, Boundary Tax, Annual Friction GBP, and per-stage execution weights.',
    inputSchema: {
      type: 'object',
      properties: { mapId: { type: 'string' } },
    },
  },
  {
    name: 'meridian_compare_scenarios',
    description:
      'Compare an As-Is baseline map against a To-Be target map to return stage diffs and Lead Time / Boundary Tax / GBP savings deltas.',
    inputSchema: {
      type: 'object',
      properties: {
        asIsMapId: { type: 'string' },
        toBeMapId: { type: 'string' },
      },
      required: ['asIsMapId', 'toBeMapId'],
    },
  },
  {
    name: 'meridian_import_format',
    description:
      'Import a Mermaid flowchart (.mmd), OMG BPMN 2.0 XML (.bpmn), or Meridian JSON workflow directly into the workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        format: { type: 'string', enum: ['mermaid', 'bpmn', 'json'] },
        content: { type: 'string' },
        title: { type: 'string' },
      },
      required: ['format', 'content'],
    },
  },
  {
    name: 'meridian_export_format',
    description:
      'Export any workspace workflow to Mermaid flowchart, OMG BPMN 2.0 XML, Markdown Spec, SVG, Executive HTML Pack, or Meridian JSON.',
    inputSchema: {
      type: 'object',
      properties: {
        mapId: { type: 'string' },
        format: {
          type: 'string',
          enum: ['mermaid', 'bpmn', 'markdown', 'svg', 'executive_html', 'json'],
        },
        themeId: { type: 'string' },
      },
      required: ['format'],
    },
  },
  {
    name: 'meridian_calibrate_from_csv',
    description:
      'Parse execution event-log CSV rows (case_id, stage, start, end) and calibrate measured touchMinutes and waitMinutes on matching workflow stages.',
    inputSchema: {
      type: 'object',
      properties: {
        mapId: { type: 'string' },
        csvText: { type: 'string' },
        metric: { type: 'string', enum: ['median', 'mean'] },
        apply: { type: 'boolean', description: 'When true, writes calibrated values into the map.' },
      },
      required: ['csvText'],
    },
  },
  {
    name: 'meridian_export_friction_tickets',
    description:
      'Generate structured Jira, Linear, Markdown, and webhook JSON issue payloads for every flagged friction stage on a map.',
    inputSchema: {
      type: 'object',
      properties: {
        mapId: { type: 'string' },
        format: { type: 'string', enum: ['all', 'jira', 'linear', 'markdown', 'webhook'] },
      },
    },
  },
  {
    name: 'meridian_set_governance',
    description:
      'Update governance lifecycle status (draft, in-review, approved), reviewer metadata, or baseline As-Is map link on a workflow map.',
    inputSchema: {
      type: 'object',
      properties: {
        mapId: { type: 'string' },
        reviewStatus: { type: 'string', enum: ['draft', 'in-review', 'approved'] },
        reviewerName: { type: 'string' },
        reviewNote: { type: 'string' },
        baselineMapId: { type: 'string' },
      },
    },
  },
  {
    name: 'meridian_set_active_map',
    description: 'Switch the active workflow map displayed in the Meridian workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        mapId: { type: 'string', description: 'Map ID or code to activate' },
      },
      required: ['mapId'],
    },
  },
  {
    name: 'meridian_delete_map',
    description: 'Delete a workflow map from the workspace (keeps at least one map active).',
    inputSchema: {
      type: 'object',
      properties: {
        mapId: { type: 'string', description: 'Map ID or code to delete' },
      },
      required: ['mapId'],
    },
  },
];

export function callMeridianTool(
  name: string,
  args: Record<string, unknown>,
  store: WorkspaceStoreAdapter
): { content: { type: 'text'; text: string }[]; structuredContent?: unknown; isError?: boolean } {
  const snapshot = store.load();

  const ok = (text: string, structured?: unknown) => ({
    content: [{ type: 'text' as const, text }],
    ...(structured !== undefined ? { structuredContent: structured } : {}),
  });

  try {
    switch (name) {
      case 'meridian_list_maps': {
        const summary = snapshot.maps.map((m) => {
          const a = analyseProcessMap(m, snapshot.maps);
          return {
            id: m.id,
            code: m.code,
            title: m.title,
            baselineMapId: m.baselineMapId ?? null,
            stageCount: m.nodes.length,
            edgeCount: m.edges.length,
            leadMinutes: Math.round(a.totalLeadMinutes),
            efficiencyPct: a.efficiencyPct,
            boundaryCrossings: a.boundaryCrossings,
            annualFrictionCostGbp: Math.round(a.annualFrictionCostGbp),
            isActive: m.id === snapshot.activeMapId,
          };
        });
        return ok(JSON.stringify(summary, null, 2), { maps: summary });
      }

      case 'meridian_get_map': {
        const map = resolveMap(snapshot, args.mapId);
        const analytics = analyseProcessMap(map, snapshot.maps);
        return ok(
          JSON.stringify(
            {
              map,
              analytics: {
                ...analytics,
                perNode: Object.fromEntries(analytics.perNode.entries()),
              },
            },
            null,
            2
          ),
          { map }
        );
      }

      case 'meridian_create_map': {
        const title = String(args.title || 'Untitled Meridian Flow').trim();
        const code = String(args.code || `MCP-${String(snapshot.maps.length + 1).padStart(2, '0')}`).trim();
        const dir: FlowDirection =
          args.flowDirection === 'top-to-bottom' ? 'top-to-bottom' : 'bottom-to-top';

        const created: ProcessMap =
          typeof args.sopText === 'string' && args.sopText.trim()
            ? parseSopTextOffline(args.sopText, title, code, dir)
            : {
                id: `map-${Date.now().toString(36)}`,
                code,
                title,
                category: String(args.category || 'Operations'),
                description: String(args.description || ''),
                flowDirection: dir,
                monthlyVolume:
                  typeof args.monthlyVolume === 'number' && args.monthlyVolume > 0
                    ? args.monthlyVolume
                    : 24,
                nodes: [
                  {
                    id: `n-${Date.now().toString(36)}-a`,
                    shape: 'terminal',
                    eventRole: 'start',
                    eventTrigger: 'none',
                    lane: 'spine',
                    x: 0,
                    y: 56,
                    width: 68,
                    height: 68,
                    stepCode: 'A',
                    title: 'Initiation',
                    description: '',
                    owner: 'Trigger',
                    systems: [],
                    duration: 'Trigger',
                    hasFriction: false,
                    frictionSeverity: 'minor',
                    frictionNote: '',
                  },
                ],
                edges: [],
                updatedAt: new Date().toISOString(),
              };

        const nextSnapshot: WorkspaceSnapshot = {
          version: 1,
          updatedAt: new Date().toISOString(),
          activeMapId: created.id,
          maps: [created, ...snapshot.maps],
        };
        store.save(nextSnapshot);
        return ok(`Created map ${created.code} (${created.id}) with ${created.nodes.length} stages.`, {
          map: created,
        });
      }

      case 'meridian_build_flow': {
        const rawStages = Array.isArray(args.stages)
          ? (args.stages as Record<string, unknown>[])
          : [];
        if (rawStages.length === 0) {
          throw new Error('stages array must contain at least one stage.');
        }

        const existingMap =
          typeof args.mapId === 'string' && args.mapId.trim()
            ? resolveMap(snapshot, args.mapId)
            : null;
        const mapId = existingMap?.id ?? `map-${Date.now().toString(36)}`;
        const code = String(
          args.code || existingMap?.code || `MCP-${String(snapshot.maps.length + 1).padStart(2, '0')}`
        ).trim();
        const title = String(args.title || existingMap?.title || 'Untitled Meridian Flow').trim();
        const flowDirection: FlowDirection =
          args.flowDirection === 'top-to-bottom'
            ? 'top-to-bottom'
            : args.flowDirection === 'bottom-to-top'
              ? 'bottom-to-top'
              : existingMap?.flowDirection ?? 'bottom-to-top';

        const idAliasMap = new Map<string, string>();
        const nodes: ProcessNode[] = rawStages.map((st, idx) => {
          const shape: ShapeKind = (st.shape as ShapeKind) ?? 'action';
          const lane: NodeLane =
            (st.lane as NodeLane) ??
            (shape === 'terminal' || shape === 'decision' || shape === 'touchpoint'
              ? 'spine'
              : 'internal');
          const dims =
            shape === 'terminal'
              ? { width: 68, height: 68 }
              : shape === 'decision'
                ? { width: 72, height: 72 }
                : shape === 'document'
                  ? { width: 224, height: 66 }
                  : shape === 'touchpoint'
                    ? { width: 304, height: 74 }
                    : shape === 'subprocess'
                      ? { width: 304, height: 84 }
                      : { width: 296, height: 76 };

          const rawId = typeof st.id === 'string' && st.id.trim() ? st.id.trim() : `stage-${idx + 1}`;
          const nodeId = rawId.startsWith('n-') ? rawId : `n-${rawId}`;
          idAliasMap.set(rawId, nodeId);
          idAliasMap.set(nodeId, nodeId);
          idAliasMap.set(String(idx), nodeId);

          const isStart = idx === 0 && shape === 'terminal';
          const isEnd = idx === rawStages.length - 1 && shape === 'terminal';

          return {
            id: nodeId,
            shape,
            ...(shape === 'terminal'
              ? {
                  eventRole:
                    (st.eventRole as EventRole) ??
                    (isEnd ? 'end' : isStart ? 'start' : 'intermediate'),
                  eventTrigger: (st.eventTrigger as EventTrigger) ?? 'none',
                }
              : {}),
            ...(shape === 'decision' ? { gatewayKind: (st.gatewayKind as GatewayKind) ?? 'xor' } : {}),
            ...(shape === 'action' || shape === 'touchpoint'
              ? { taskKind: (st.taskKind as TaskKind) ?? 'manual' }
              : {}),
            ...(shape === 'subprocess' && typeof st.subProcessMapId === 'string'
              ? { subProcessMapId: st.subProcessMapId }
              : {}),
            lane,
            x: lane === 'external' ? -285 : lane === 'internal' ? 285 : 0,
            y: 56 + idx * 116,
            ...dims,
            stepCode:
              typeof st.stepCode === 'string'
                ? st.stepCode
                : shape === 'terminal'
                  ? isEnd
                    ? 'B'
                    : 'A'
                  : String(idx + 1).padStart(2, '0'),
            title: String(st.title || `Stage ${idx + 1}`),
            description: typeof st.description === 'string' ? st.description : '',
            owner:
              typeof st.owner === 'string'
                ? st.owner
                : lane === 'external'
                  ? 'External Party'
                  : 'Internal Owner',
            systems: Array.isArray(st.systems) ? st.systems.map(String) : [],
            duration:
              typeof st.duration === 'string'
                ? st.duration
                : shape === 'terminal'
                  ? 'Trigger'
                  : '20 mins',
            ...(typeof st.touchMinutes === 'number' ? { touchMinutes: st.touchMinutes } : {}),
            ...(typeof st.waitMinutes === 'number' ? { waitMinutes: st.waitMinutes } : {}),
            ...(typeof st.hourlyRateGbp === 'number' ? { hourlyRateGbp: st.hourlyRateGbp } : {}),
            hasFriction: Boolean(st.hasFriction),
            frictionSeverity: (st.frictionSeverity as FrictionSeverity) ?? 'moderate',
            frictionNote: typeof st.frictionNote === 'string' ? st.frictionNote : '',
          };
        });

        const nodeById = new Map(nodes.map((n) => [n.id, n]));
        const rawEdges = Array.isArray(args.edges)
          ? (args.edges as Record<string, unknown>[])
          : null;

        const edges: ProcessEdge[] = [];
        if (rawEdges && rawEdges.length > 0) {
          rawEdges.forEach((ed, idx) => {
            const src = idAliasMap.get(String(ed.from ?? ''));
            const tgt = idAliasMap.get(String(ed.to ?? ''));
            if (!src || !tgt) {
              throw new Error(`Edge ${idx} references unknown stage (${String(ed.from)} -> ${String(ed.to)}).`);
            }
            const srcNode = nodeById.get(src)!;
            const tgtNode = nodeById.get(tgt)!;
            const crosses =
              (srcNode.lane === 'external' && tgtNode.lane === 'internal') ||
              (srcNode.lane === 'internal' && tgtNode.lane === 'external');
            const touchesDoc = srcNode.shape === 'document' || tgtNode.shape === 'document';
            const inferredStyle: EdgeStyle = tgtNode.hasFriction
              ? 'friction'
              : touchesDoc
                ? 'association'
                : crosses
                  ? 'message'
                  : 'solid';

            edges.push({
              id: `e-${idx + 1}-${Date.now().toString(36)}`,
              sourceId: src,
              sourcePort: 'bottom',
              targetId: tgt,
              targetPort: 'top',
              portMode: 'auto',
              label: typeof ed.label === 'string' ? ed.label : '',
              style: (ed.style as EdgeStyle) ?? inferredStyle,
              ...(typeof ed.probabilityPct === 'number'
                ? { probabilityPct: Math.max(0, Math.min(100, ed.probabilityPct)) }
                : {}),
            });
          });
        } else {
          for (let i = 0; i < nodes.length - 1; i++) {
            const src = nodes[i];
            const tgt = nodes[i + 1];
            const crosses =
              (src.lane === 'external' && tgt.lane === 'internal') ||
              (src.lane === 'internal' && tgt.lane === 'external');
            const touchesDoc = src.shape === 'document' || tgt.shape === 'document';
            edges.push({
              id: `e-${i + 1}-${Date.now().toString(36)}`,
              sourceId: src.id,
              sourcePort: 'bottom',
              targetId: tgt.id,
              targetPort: 'top',
              portMode: 'auto',
              label: '',
              style: tgt.hasFriction
                ? 'friction'
                : touchesDoc
                  ? 'association'
                  : crosses
                    ? 'message'
                    : 'solid',
            });
          }
        }

        const builtMap: ProcessMap = {
          ...(existingMap ?? {}),
          id: mapId,
          code,
          title,
          category: String(args.category || existingMap?.category || 'Operations'),
          description: String(args.description ?? existingMap?.description ?? ''),
          flowDirection,
          monthlyVolume:
            typeof args.monthlyVolume === 'number' && args.monthlyVolume > 0
              ? args.monthlyVolume
              : existingMap?.monthlyVolume ?? 24,
          ...(typeof args.baselineMapId === 'string'
            ? { baselineMapId: args.baselineMapId }
            : {}),
          nodes: tidyNodesToSpine(nodes, edges),
          edges,
          updatedAt: new Date().toISOString(),
        };

        const nextMaps = existingMap
          ? snapshot.maps.map((m) => (m.id === builtMap.id ? builtMap : m))
          : [builtMap, ...snapshot.maps];

        store.save({
          version: 1,
          updatedAt: new Date().toISOString(),
          activeMapId: builtMap.id,
          maps: nextMaps,
        });

        const analytics = analyseProcessMap(builtMap, nextMaps);
        return ok(
          `Built process map "${builtMap.title}" (${builtMap.code}, ${builtMap.id}) with ${builtMap.nodes.length} stages and ${builtMap.edges.length} edges. Lead time: ${Math.round(analytics.totalLeadMinutes)}m, efficiency: ${analytics.efficiencyPct}%.`,
          {
            map: builtMap,
            summary: {
              leadMinutes: Math.round(analytics.totalLeadMinutes),
              efficiencyPct: analytics.efficiencyPct,
              boundaryCrossings: analytics.boundaryCrossings,
              annualFrictionCostGbp: Math.round(analytics.annualFrictionCostGbp),
            },
          }
        );
      }

      case 'meridian_upsert_stage': {
        const targetMap = resolveMap(snapshot, args.mapId);
        const existingId = typeof args.nodeId === 'string' ? args.nodeId : null;
        const existing = existingId
          ? targetMap.nodes.find((n) => n.id === existingId)
          : undefined;

        const shape: ShapeKind = (args.shape as ShapeKind) ?? existing?.shape ?? 'action';
        const lane: NodeLane =
          (args.lane as NodeLane) ??
          existing?.lane ??
          (shape === 'terminal' || shape === 'decision' || shape === 'touchpoint'
            ? 'spine'
            : 'internal');

        const dims =
          shape === 'terminal'
            ? { width: 68, height: 68 }
            : shape === 'decision'
              ? { width: 72, height: 72 }
              : shape === 'document'
                ? { width: 224, height: 66 }
                : shape === 'touchpoint'
                  ? { width: 304, height: 74 }
                  : shape === 'subprocess'
                    ? { width: 304, height: 84 }
                    : { width: 296, height: 76 };

        const updatedNode: ProcessNode = {
          id: existing?.id ?? `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          shape,
          ...(shape === 'terminal'
            ? {
                eventRole: (args.eventRole as EventRole) ?? existing?.eventRole ?? 'intermediate',
                eventTrigger: (args.eventTrigger as EventTrigger) ?? existing?.eventTrigger ?? 'none',
              }
            : {}),
          ...(shape === 'decision'
            ? { gatewayKind: (args.gatewayKind as GatewayKind) ?? existing?.gatewayKind ?? 'xor' }
            : {}),
          ...(shape === 'action' || shape === 'touchpoint'
            ? { taskKind: (args.taskKind as TaskKind) ?? existing?.taskKind ?? 'manual' }
            : {}),
          ...(shape === 'subprocess'
            ? {
                subProcessMapId:
                  typeof args.subProcessMapId === 'string'
                    ? args.subProcessMapId
                    : existing?.subProcessMapId,
                ...(typeof args.subProcessManualOverride === 'boolean'
                  ? { subProcessManualOverride: args.subProcessManualOverride }
                  : existing?.subProcessManualOverride !== undefined
                    ? { subProcessManualOverride: existing.subProcessManualOverride }
                    : {}),
              }
            : {}),
          lane,
          x: lane === 'external' ? -285 : lane === 'internal' ? 285 : 0,
          y:
            existing?.y ??
            ((targetMap.nodes.reduce((m, n) => Math.max(m, n.y), 40) || 40) + 112),
          ...dims,
          stepCode:
            typeof args.stepCode === 'string'
              ? args.stepCode
              : existing?.stepCode ?? String(targetMap.nodes.length + 1).padStart(2, '0'),
          title: typeof args.title === 'string' ? args.title : existing?.title ?? 'New Stage',
          description:
            typeof args.description === 'string' ? args.description : existing?.description ?? '',
          owner: typeof args.owner === 'string' ? args.owner : existing?.owner ?? 'Owner',
          systems: Array.isArray(args.systems)
            ? args.systems.map(String)
            : existing?.systems ?? [],
          duration: typeof args.duration === 'string' ? args.duration : existing?.duration ?? '20 mins',
          ...(typeof args.touchMinutes === 'number'
            ? { touchMinutes: args.touchMinutes }
            : existing?.touchMinutes !== undefined
              ? { touchMinutes: existing.touchMinutes }
              : {}),
          ...(typeof args.waitMinutes === 'number'
            ? { waitMinutes: args.waitMinutes }
            : existing?.waitMinutes !== undefined
              ? { waitMinutes: existing.waitMinutes }
              : {}),
          ...(typeof args.hourlyRateGbp === 'number'
            ? { hourlyRateGbp: args.hourlyRateGbp }
            : existing?.hourlyRateGbp !== undefined
              ? { hourlyRateGbp: existing.hourlyRateGbp }
              : {}),
          hasFriction:
            typeof args.hasFriction === 'boolean'
              ? args.hasFriction
              : existing?.hasFriction ?? false,
          frictionSeverity:
            (args.frictionSeverity as FrictionSeverity) ?? existing?.frictionSeverity ?? 'moderate',
          frictionNote:
            typeof args.frictionNote === 'string'
              ? args.frictionNote
              : existing?.frictionNote ?? '',
        };

        const nextNodes = existing
          ? targetMap.nodes.map((n) => (n.id === existing.id ? updatedNode : n))
          : [...targetMap.nodes, updatedNode];

        const nextMap: ProcessMap = {
          ...targetMap,
          nodes: tidyNodesToSpine(nextNodes, targetMap.edges),
          updatedAt: new Date().toISOString(),
        };

        store.save({
          ...snapshot,
          updatedAt: new Date().toISOString(),
          maps: snapshot.maps.map((m) => (m.id === nextMap.id ? nextMap : m)),
        });

        return ok(
          `${existing ? 'Updated' : 'Added'} stage "${updatedNode.title}" (${updatedNode.id}) on ${nextMap.code}.`,
          { node: updatedNode }
        );
      }

      case 'meridian_connect_stages': {
        const targetMap = resolveMap(snapshot, args.mapId);
        const sourceId = String(args.sourceId);
        const targetId = String(args.targetId);
        if (
          !targetMap.nodes.some((n) => n.id === sourceId) ||
          !targetMap.nodes.some((n) => n.id === targetId)
        ) {
          throw new Error(`Both sourceId (${sourceId}) and targetId (${targetId}) must exist in map.`);
        }
        const edge: ProcessEdge = {
          id: `e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          sourceId,
          sourcePort: (args.sourcePort as PortSide) ?? 'bottom',
          targetId,
          targetPort: (args.targetPort as PortSide) ?? 'top',
          portMode: args.sourcePort || args.targetPort ? 'manual' : 'auto',
          label: typeof args.label === 'string' ? args.label : '',
          style: (args.style as EdgeStyle) ?? 'solid',
          ...(typeof args.probabilityPct === 'number'
            ? { probabilityPct: Math.max(0, Math.min(100, args.probabilityPct)) }
            : {}),
        };
        const nextMap: ProcessMap = {
          ...targetMap,
          edges: [...targetMap.edges, edge],
          updatedAt: new Date().toISOString(),
        };
        store.save({
          ...snapshot,
          updatedAt: new Date().toISOString(),
          maps: snapshot.maps.map((m) => (m.id === nextMap.id ? nextMap : m)),
        });
        return ok(`Connected ${sourceId} -> ${targetId} (${edge.id}).`, { edge });
      }

      case 'meridian_delete_stage': {
        const targetMap = resolveMap(snapshot, args.mapId);
        const nodeId = String(args.nodeId);
        const nextMap: ProcessMap = {
          ...targetMap,
          nodes: targetMap.nodes.filter((n) => n.id !== nodeId),
          edges: targetMap.edges.filter((e) => e.sourceId !== nodeId && e.targetId !== nodeId),
          updatedAt: new Date().toISOString(),
        };
        store.save({
          ...snapshot,
          updatedAt: new Date().toISOString(),
          maps: snapshot.maps.map((m) => (m.id === nextMap.id ? nextMap : m)),
        });
        return ok(`Deleted stage ${nodeId} from ${nextMap.code}.`);
      }

      case 'meridian_analyse_map': {
        const map = resolveMap(snapshot, args.mapId);
        const a = analyseProcessMap(map, snapshot.maps);
        const payload = {
          ...a,
          perNode: Object.fromEntries(a.perNode.entries()),
          orderedNodes: a.orderedNodes.map((n) => ({
            id: n.id,
            stepCode: n.stepCode,
            title: n.title,
            lane: n.lane,
            hasFriction: n.hasFriction,
          })),
        };
        return ok(JSON.stringify(payload, null, 2), payload);
      }

      case 'meridian_compare_scenarios': {
        const asIs = resolveMap(snapshot, args.asIsMapId);
        const toBe = resolveMap(snapshot, args.toBeMapId);
        const diff = compareProcessMaps(asIs, toBe, snapshot.maps);
        const summary = {
          asIs: { id: asIs.id, code: asIs.code, title: asIs.title },
          toBe: { id: toBe.id, code: toBe.code, title: toBe.title },
          ...diff.summary,
        };
        return ok(JSON.stringify(summary, null, 2), summary);
      }

      case 'meridian_import_format': {
        const format = String(args.format);
        const content = String(args.content || '');
        const title = typeof args.title === 'string' ? args.title : undefined;
        let imported: ProcessMap[];
        if (format === 'mermaid') imported = [parseMermaidFlowchart(content, title)];
        else if (format === 'bpmn') imported = [parseBpmnXml(content)];
        else if (format === 'json') imported = parseImportedMapsJson(content);
        else throw new Error(`Unsupported import format: ${format}`);

        const nextSnapshot: WorkspaceSnapshot = {
          version: 1,
          updatedAt: new Date().toISOString(),
          activeMapId: imported[0].id,
          maps: [...imported, ...snapshot.maps],
        };
        store.save(nextSnapshot);
        return ok(
          `Imported ${imported.length} ${format.toUpperCase()} map(s). Active map: ${imported[0].id}.`,
          { mapIds: imported.map((m) => m.id) }
        );
      }

      case 'meridian_export_format': {
        const map = resolveMap(snapshot, args.mapId);
        const format = String(args.format);
        const themeId = typeof args.themeId === 'string' ? args.themeId : 'standard-cosmic';
        const baseline = map.baselineMapId
          ? snapshot.maps.find((m) => m.id === map.baselineMapId) ?? null
          : null;

        if (format === 'mermaid') return ok(buildMermaidFlowchart(map));
        if (format === 'bpmn') return ok(buildBpmnXml(map));
        if (format === 'markdown') return ok(buildProcessMapMarkdown(map));
        if (format === 'svg') return ok(buildProcessMapSvg(map, themeId, false, 'orthogonal'));
        if (format === 'executive_html') {
          return ok(
            buildExecutiveHtmlDocument(map, themeId, false, 'orthogonal', [], baseline)
          );
        }
        if (format === 'json') return ok(JSON.stringify(map, null, 2));
        throw new Error(`Unsupported export format: ${format}`);
      }

      case 'meridian_calibrate_from_csv': {
        const targetMap = resolveMap(snapshot, args.mapId);
        const csvText = String(args.csvText || '');
        const metric = args.metric === 'mean' ? 'mean' : 'median';
        const calibration = calibrateMapFromEventLogCsv(csvText, targetMap);

        const updates = calibration.stages
          .filter((st) => st.matchedNodeId !== null)
          .map((st) => ({
            nodeId: st.matchedNodeId!,
            touchMinutes:
              metric === 'mean' ? st.meanTouchMinutes : st.medianTouchMinutes,
            waitMinutes:
              metric === 'mean' ? st.meanWaitMinutes : st.medianWaitMinutes,
          }));

        if (args.apply && updates.length > 0) {
          const calibratedMap = applyCalibratedTimingsToMap(targetMap, updates);
          store.save({
            ...snapshot,
            updatedAt: new Date().toISOString(),
            maps: snapshot.maps.map((m) => (m.id === calibratedMap.id ? calibratedMap : m)),
          });
        }

        return ok(
          JSON.stringify(
            {
              applied: Boolean(args.apply && updates.length > 0),
              matchedCount: updates.length,
              calibration,
            },
            null,
            2
          ),
          { matchedCount: updates.length, calibration }
        );
      }

      case 'meridian_export_friction_tickets': {
        const targetMap = resolveMap(snapshot, args.mapId);
        const fmt = typeof args.format === 'string' ? args.format : 'all';
        const tickets = buildAllFrictionTickets(targetMap);
        const output =
          fmt === 'jira'
            ? tickets.map((t) => t.jira)
            : fmt === 'linear'
              ? tickets.map((t) => t.linear)
              : fmt === 'markdown'
                ? tickets.map((t) => t.markdown)
                : fmt === 'webhook'
                  ? tickets.map((t) => t.webhookEvent)
                  : tickets;
        return ok(JSON.stringify(output, null, 2), { tickets: output });
      }

      case 'meridian_set_governance': {
        const targetMap = resolveMap(snapshot, args.mapId);
        const reviewStatus = (args.reviewStatus as ReviewStatus | undefined) ?? targetMap.reviewStatus;
        const nextMap: ProcessMap = {
          ...targetMap,
          ...(reviewStatus ? { reviewStatus } : {}),
          ...(typeof args.reviewerName === 'string' ? { reviewerName: args.reviewerName } : {}),
          ...(typeof args.reviewNote === 'string' ? { reviewNote: args.reviewNote } : {}),
          ...(typeof args.baselineMapId === 'string'
            ? { baselineMapId: args.baselineMapId || undefined }
            : {}),
          ...(reviewStatus === 'approved' ? { approvedAt: new Date().toISOString() } : {}),
          updatedAt: new Date().toISOString(),
        };
        store.save({
          ...snapshot,
          updatedAt: new Date().toISOString(),
          maps: snapshot.maps.map((m) => (m.id === nextMap.id ? nextMap : m)),
        });
        return ok(`Updated governance on ${nextMap.code} (status: ${nextMap.reviewStatus ?? 'draft'}).`, {
          map: nextMap,
        });
      }

      case 'meridian_set_active_map': {
        const targetMap = resolveMap(snapshot, args.mapId);
        store.save({
          ...snapshot,
          updatedAt: new Date().toISOString(),
          activeMapId: targetMap.id,
        });
        return ok(`Activated workflow map ${targetMap.code} (${targetMap.id}).`, {
          activeMapId: targetMap.id,
        });
      }

      case 'meridian_delete_map': {
        const targetMap = resolveMap(snapshot, args.mapId);
        const remaining = snapshot.maps.filter((m) => m.id !== targetMap.id);
        const nextMaps = remaining.length > 0 ? remaining : createDefaultWorkspaceSnapshot().maps;
        const nextActiveId =
          snapshot.activeMapId === targetMap.id ? nextMaps[0].id : snapshot.activeMapId;
        store.save({
          version: 1,
          updatedAt: new Date().toISOString(),
          activeMapId: nextActiveId,
          maps: nextMaps,
        });
        return ok(`Deleted workflow map ${targetMap.code} (${targetMap.id}). Active map: ${nextActiveId}.`, {
          deletedMapId: targetMap.id,
          activeMapId: nextActiveId,
        });
      }

      default:
        return {
          content: [{ type: 'text', text: `Unknown tool: ${name}` }],
          isError: true,
        };
    }
  } catch (err) {
    return {
      content: [
        {
          type: 'text',
          text: err instanceof Error ? err.message : 'Tool execution error',
        },
      ],
      isError: true,
    };
  }
}

export function handleMcpJsonRpc(
  req: JsonRpcRequest,
  store: WorkspaceStoreAdapter
): JsonRpcResponse | null {
  const id = req.id ?? null;

  // Notifications without an id do not produce JSON-RPC responses
  if (req.method.startsWith('notifications/')) {
    return null;
  }

  const snapshot = store.load();

  switch (req.method) {
    case 'initialize':
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
          },
          serverInfo: {
            name: 'meridian-mcp',
            version: '1.0.0',
          },
        },
      };

    case 'ping':
      return { jsonrpc: '2.0', id, result: {} };

    case 'tools/list':
      return { jsonrpc: '2.0', id, result: { tools: MERIDIAN_MCP_TOOLS } };

    case 'tools/call': {
      const params = (req.params ?? {}) as { name?: string; arguments?: Record<string, unknown> };
      const toolResult = callMeridianTool(
        String(params.name ?? ''),
        params.arguments ?? {},
        store
      );
      return { jsonrpc: '2.0', id, result: toolResult };
    }

    case 'resources/list':
      return {
        jsonrpc: '2.0',
        id,
        result: {
          resources: [
            {
              uri: 'meridian://workspace/summary',
              name: 'Meridian Workspace Summary',
              description: 'Active workflow metrics and catalog',
              mimeType: 'application/json',
            },
            ...snapshot.maps.map((m) => ({
              uri: `meridian://map/${m.id}`,
              name: `${m.code ? `${m.code} · ` : ''}${m.title}`,
              description: m.description,
              mimeType: 'application/json',
            })),
          ],
        },
      };

    case 'resources/read': {
      const uri = String((req.params as { uri?: string } | undefined)?.uri ?? '');
      if (uri === 'meridian://workspace/summary') {
        const res = callMeridianTool('meridian_list_maps', {}, store);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            contents: [
              { uri, mimeType: 'application/json', text: res.content[0]?.text ?? '{}' },
            ],
          },
        };
      }
      if (uri.startsWith('meridian://map/')) {
        const mapId = uri.slice('meridian://map/'.length);
        const res = callMeridianTool('meridian_get_map', { mapId }, store);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            contents: [
              { uri, mimeType: 'application/json', text: res.content[0]?.text ?? '{}' },
            ],
          },
        };
      }
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: `Unknown resource URI: ${uri}` },
      };
    }

    default:
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${req.method}` },
      };
  }
}
