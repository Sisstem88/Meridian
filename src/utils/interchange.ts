import {
  EdgeStyle,
  EventRole,
  EventTrigger,
  GatewayKind,
  NodeLane,
  ProcessEdge,
  ProcessMap,
  ProcessNode,
  ShapeKind,
  TaskKind,
} from '../types/process';
import {
  computeParallelEdgeOffsets,
  getNodeVisualBounds,
  getVerticalRange,
  inferLaneFromX,
  resolveEdgeGeometry,
  tidyNodesToSpine,
} from './geometry';
import { SUBPROCESS_NODE_DIMENSIONS } from './subprocess';

export interface XmlNode {
  tag: string;
  localName: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

function escapeXml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/**
 * Lightweight zero-dependency XML tree parser working identically in Browser and Node.js.
 */
export function parseXmlDocument(rawXml: string): XmlNode | null {
  const cleaned = rawXml
    .replace(/^\uFEFF/, '')
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_m, body) => escapeXml(body));

  const root: XmlNode = {
    tag: '__root__',
    localName: '__root__',
    attrs: {},
    children: [],
    text: '',
  };
  const stack: XmlNode[] = [root];

  const tokenRe = /<(\/?)([^\s>/!?]+)([^>]*?)(\/?)>/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      const textChunk = decodeXmlEntities(cleaned.slice(lastIndex, match.index));
      if (textChunk.trim()) {
        stack[stack.length - 1].text += textChunk;
      }
    }
    lastIndex = tokenRe.lastIndex;

    const isClose = match[1] === '/';
    const tag = match[2];
    const attrRaw = match[3];
    const isSelfClose = match[4] === '/';
    const localName = tag.includes(':') ? tag.split(':').slice(1).join(':') : tag;

    if (isClose) {
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].localName === localName || stack[i].tag === tag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }

    const attrs: Record<string, string> = {};
    const attrRe = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let am: RegExpExecArray | null;
    while ((am = attrRe.exec(attrRaw)) !== null) {
      attrs[am[1]] = decodeXmlEntities(am[2] ?? am[3] ?? '');
    }

    const node: XmlNode = {
      tag,
      localName,
      attrs,
      children: [],
      text: '',
    };
    stack[stack.length - 1].children.push(node);
    if (!isSelfClose) {
      stack.push(node);
    }
  }

  return root.children[0] ?? null;
}

function findAllByLocalName(root: XmlNode, localName: string): XmlNode[] {
  const out: XmlNode[] = [];
  const visit = (node: XmlNode) => {
    if (node.localName === localName) out.push(node);
    for (const child of node.children) visit(child);
  };
  visit(root);
  return out;
}

function collectNestedText(node: XmlNode): string {
  const parts: string[] = [];
  const walk = (n: XmlNode) => {
    if (n.text.trim()) parts.push(n.text.trim());
    n.children.forEach(walk);
  };
  walk(node);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function slugifyId(input: string, fallback: string): string {
  const cleaned = input.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function sanitizeMermaidText(text: string): string {
  return String(text ?? '')
    .replace(/"/g, "'")
    .replace(/[[\]{}()<>]/g, ' ')
    .replace(/\r?\n+/g, ' ')
    .trim();
}

function inferLaneFromKeywords(text: string, fallback: NodeLane): NodeLane {
  const lower = text.toLowerCase();
  if (
    /\b(external|client|customer|vendor|supplier|partner|public|portal|applicant|prospect|bank)\b/.test(
      lower
    )
  ) {
    return 'external';
  }
  if (
    /\b(spine|boundary|handshake|gateway|intake|meridian|shared|joint|handover)\b/.test(lower)
  ) {
    return 'spine';
  }
  return fallback;
}

// ---------------------------------------------------------------------------
// 1. Bidirectional Mermaid Flowchart Interchange
// ---------------------------------------------------------------------------

export function buildMermaidFlowchart(
  map: ProcessMap,
  allMaps: ProcessMap[] = []
): string {
  const dir = map.flowDirection === 'bottom-to-top' ? 'BT' : 'TD';
  const lines: string[] = [
    `%% Meridian Workflow: ${sanitizeMermaidText(map.code ? `${map.code} - ${map.title}` : map.title)}`,
    `%% MonthlyVolume: ${map.monthlyVolume ?? 24}`,
  ];

  const idMap = new Map<string, string>();
  const usedIds = new Set<string>();
  map.nodes.forEach((n, idx) => {
    let base = slugifyId(n.id, `stage_${idx + 1}`);
    while (usedIds.has(base)) base = `${base}_${idx}`;
    usedIds.add(base);
    idMap.set(n.id, base);
  });

  if (allMaps.length > 0) {
    const byId = new Map(allMaps.map((m) => [m.id, m]));
    for (const n of map.nodes) {
      if (n.shape === 'subprocess' && n.subProcessMapId) {
        const linked = byId.get(n.subProcessMapId);
        if (linked) {
          lines.push(
            `%% SubProcess ${idMap.get(n.id)}: ${sanitizeMermaidText(linked.code || linked.id)} - ${sanitizeMermaidText(linked.title)}`
          );
        }
      }
    }
  }

  lines.push(`flowchart ${dir}`);

  const formatMermaidNode = (n: ProcessNode): string => {
    const mid = idMap.get(n.id)!;
    const label = sanitizeMermaidText(n.title || n.stepCode || 'Stage');
    switch (n.shape) {
      case 'terminal':
        return `    ${mid}(("${label}"))`;
      case 'decision':
        return `    ${mid}{"${label}"}`;
      case 'document':
        return `    ${mid}[/"${label}"/]`;
      case 'touchpoint':
        return `    ${mid}{{"${label}"}}`;
      case 'subprocess':
        return `    ${mid}[["${label}"]]`;
      default:
        return `    ${mid}["${label}"]`;
    }
  };

  const lanes: { lane: NodeLane; title: string }[] = [
    { lane: 'external', title: 'External Territory' },
    { lane: 'spine', title: 'Meridian Spine' },
    { lane: 'internal', title: 'Internal Territory' },
  ];

  for (const l of lanes) {
    const laneNodes = map.nodes.filter((n) => n.lane === l.lane);
    if (laneNodes.length === 0) continue;
    lines.push(`  subgraph ${l.lane}["${l.title}"]`);
    laneNodes.forEach((n) => lines.push(formatMermaidNode(n)));
    lines.push('  end');
  }

  for (const edge of map.edges) {
    const s = idMap.get(edge.sourceId);
    const t = idMap.get(edge.targetId);
    if (!s || !t) continue;
    const labelParts: string[] = [];
    if (edge.label.trim()) labelParts.push(sanitizeMermaidText(edge.label));
    if (typeof edge.probabilityPct === 'number') {
      labelParts.push(`${Math.round(edge.probabilityPct)}%`);
    }
    const labelStr = labelParts.join(' · ');

    if (edge.style === 'friction') {
      lines.push(labelStr ? `  ${s} ==>|"${labelStr}"| ${t}` : `  ${s} ==> ${t}`);
    } else if (
      edge.style === 'message' ||
      edge.style === 'dashed' ||
      edge.style === 'association'
    ) {
      lines.push(labelStr ? `  ${s} -. "${labelStr}" .-> ${t}` : `  ${s} -.-> ${t}`);
    } else {
      lines.push(labelStr ? `  ${s} -->|"${labelStr}"| ${t}` : `  ${s} --> ${t}`);
    }
  }

  return lines.join('\n');
}

export function exportMapAsMermaid(map: ProcessMap, allMaps: ProcessMap[] = []): void {
  const mmd = buildMermaidFlowchart(map, allMaps);
  const blob = new Blob([mmd], { type: 'text/plain;charset=utf-8' });
  const filename = `${(map.code || map.title).toLowerCase().replace(/[^a-z0-9]+/g, '-')}.mmd`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

interface ParsedMermaidToken {
  id: string;
  label?: string;
  shape?: ShapeKind;
}

function parseMermaidNodeToken(rawToken: string): ParsedMermaidToken | null {
  const trimmed = rawToken.trim();
  if (!trimmed) return null;

  const patterns: { re: RegExp; shape: ShapeKind }[] = [
    { re: /^([a-zA-Z0-9_-]+)\(\(\s*"?([\s\S]*?)"?\s*\)\)$/, shape: 'terminal' },
    { re: /^([a-zA-Z0-9_-]+)\(\[\s*"?([\s\S]*?)"?\s*\]\)$/, shape: 'terminal' },
    { re: /^([a-zA-Z0-9_-]+)\[\[\s*"?([\s\S]*?)"?\s*\]\]$/, shape: 'subprocess' },
    { re: /^([a-zA-Z0-9_-]+)\{\{\s*"?([\s\S]*?)"?\s*\}\}$/, shape: 'touchpoint' },
    { re: /^([a-zA-Z0-9_-]+)\{\s*"?([\s\S]*?)"?\s*\}$/, shape: 'decision' },
    { re: /^([a-zA-Z0-9_-]+)\[\/\s*"?([\s\S]*?)"?\s*\/\]$/, shape: 'document' },
    { re: /^([a-zA-Z0-9_-]+)\[\s*"?([\s\S]*?)"?\s*\]$/, shape: 'action' },
    { re: /^([a-zA-Z0-9_-]+)\(\s*"?([\s\S]*?)"?\s*\)$/, shape: 'action' },
  ];

  for (const { re, shape } of patterns) {
    const m = trimmed.match(re);
    if (m) {
      return {
        id: m[1],
        label: m[2].replace(/^["']|["']$/g, '').trim(),
        shape,
      };
    }
  }

  const bareMatch = trimmed.match(/^([a-zA-Z0-9_-]+)$/);
  if (bareMatch) return { id: bareMatch[1] };
  return null;
}

export function parseMermaidFlowchart(
  rawText: string,
  titleOverride?: string
): ProcessMap {
  const lines = rawText.split(/\r?\n/);
  let flowDirection: ProcessMap['flowDirection'] = 'top-to-bottom';
  let extractedTitle = '';
  let monthlyVolume = 24;

  const nodeRecords = new Map<
    string,
    { id: string; title: string; shape: ShapeKind; lane: NodeLane }
  >();
  const edges: ProcessEdge[] = [];
  const laneStack: NodeLane[] = [];

  const ensureNode = (tok: ParsedMermaidToken) => {
    const activeLane = laneStack[laneStack.length - 1];
    const existing = nodeRecords.get(tok.id);
    if (existing) {
      if (tok.label && existing.title === existing.id) existing.title = tok.label;
      if (tok.shape && existing.shape === 'action' && tok.shape !== 'action') {
        existing.shape = tok.shape;
      }
      if (activeLane) existing.lane = activeLane;
      return existing;
    }

    const title = tok.label || tok.id;
    const shape = tok.shape ?? 'action';
    const lane: NodeLane =
      activeLane ??
      (shape === 'terminal' || shape === 'decision' || shape === 'touchpoint'
        ? 'spine'
        : inferLaneFromKeywords(title, 'internal'));

    const created = { id: tok.id, title, shape, lane };
    nodeRecords.set(tok.id, created);
    return created;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('%%')) {
      const titleMatch = line.match(/Meridian Workflow:\s*(.+)$/i);
      if (titleMatch && !extractedTitle) extractedTitle = titleMatch[1].trim();
      const volMatch = line.match(/MonthlyVolume:\s*(\d+)/i);
      if (volMatch) monthlyVolume = Math.max(1, Number(volMatch[1]) || 24);
      continue;
    }

    const headerMatch = line.match(/^(?:flowchart|graph)\s+(TD|TB|BT|LR|RL)\b/i);
    if (headerMatch) {
      flowDirection = headerMatch[1].toUpperCase() === 'BT' ? 'bottom-to-top' : 'top-to-bottom';
      continue;
    }

    const subMatch = line.match(/^subgraph\s+([^\s\[]+)(?:\s*\["?([^"\]]+)"?\])?/i);
    if (subMatch) {
      const subHint = `${subMatch[1]} ${subMatch[2] ?? ''}`.toLowerCase();
      const subLane: NodeLane = subHint.includes('external')
        ? 'external'
        : subHint.includes('spine')
          ? 'spine'
          : subHint.includes('internal')
            ? 'internal'
            : inferLaneFromKeywords(subHint, 'internal');
      laneStack.push(subLane);
      continue;
    }

    if (/^end\b/i.test(line)) {
      laneStack.pop();
      continue;
    }

    if (/^(direction|classDef|class|style|linkStyle|click)\b/i.test(line)) {
      continue;
    }

    // Parse chained or single edge statements: A -->|label| B, A -. label .-> B, A ==> B
    const edgeOpRe =
      /\s*(?:-\.\s*"?([^"\n]+?)"?\s*\.->|==\s*"?([^"\n]+?)"?\s*==>|-->\|"?([^"|]+)"?\||==>\|"?([^"|]+)"?\||-\.->\|"?([^"|]+)"?\||-->|-\.->|==>|---)\s*/g;
    const parts: { segment: string; label: string; style: EdgeStyle }[] = [];
    let cursor = 0;
    let em: RegExpExecArray | null;
    while ((em = edgeOpRe.exec(line)) !== null) {
      const leftPart = line.slice(cursor, em.index);
      const opFull = em[0];
      const lbl = (em[1] ?? em[2] ?? em[3] ?? em[4] ?? em[5] ?? '').trim();
      const style: EdgeStyle = opFull.includes('==')
        ? 'friction'
        : opFull.includes('-.')
          ? 'message'
          : 'solid';
      parts.push({ segment: leftPart, label: lbl, style });
      cursor = edgeOpRe.lastIndex;
    }

    if (parts.length === 0) {
      const single = parseMermaidNodeToken(line.replace(/;$/, ''));
      if (single) ensureNode(single);
      continue;
    }

    const tailSegment = line.slice(cursor).replace(/;$/, '').trim();
    const segmentGroups = [...parts.map((p) => p.segment), tailSegment];

    const parsedGroups = segmentGroups.map((seg) =>
      seg
        .split('&')
        .map((s) => parseMermaidNodeToken(s))
        .filter((t): t is ParsedMermaidToken => t !== null)
    );

    parsedGroups.forEach((group) => group.forEach(ensureNode));

    for (let i = 0; i < parts.length; i++) {
      const sources = parsedGroups[i];
      const targets = parsedGroups[i + 1];
      const edgeMeta = parts[i];
      let edgeLabel = edgeMeta.label;
      let probabilityPct: number | undefined;
      const pctMatch = edgeLabel.match(/^(.*?)(?:\s*[·|,-]?\s*)(\d{1,3})%$/);
      if (pctMatch) {
        edgeLabel = pctMatch[1].trim();
        probabilityPct = Math.max(0, Math.min(100, Number(pctMatch[2])));
      }

      for (const s of sources) {
        for (const t of targets) {
          edges.push({
            id: `e-mmd-${edges.length + 1}`,
            sourceId: s.id,
            sourcePort: 'bottom',
            targetId: t.id,
            targetPort: 'top',
            portMode: 'auto',
            label: edgeLabel,
            style: edgeMeta.style,
            ...(probabilityPct !== undefined ? { probabilityPct } : {}),
          });
        }
      }
    }
  }

  const rawNodes: ProcessNode[] = Array.from(nodeRecords.values()).map((rec, idx) => {
    const dims =
      rec.shape === 'terminal'
        ? { width: 68, height: 68 }
        : rec.shape === 'decision'
          ? { width: 72, height: 72 }
          : rec.shape === 'document'
            ? { width: 224, height: 66 }
            : rec.shape === 'touchpoint'
              ? { width: 304, height: 74 }
              : rec.shape === 'subprocess'
                ? SUBPROCESS_NODE_DIMENSIONS
                : { width: 296, height: 76 };

    const isFrictionEdgeTarget = edges.some(
      (e) => e.style === 'friction' && (e.sourceId === rec.id || e.targetId === rec.id)
    );

    return {
      id: rec.id,
      shape: rec.shape,
      ...(rec.shape === 'terminal'
        ? {
            eventRole:
              idx === 0
                ? ('start' as const)
                : idx === nodeRecords.size - 1
                  ? ('end' as const)
                  : ('intermediate' as const),
            eventTrigger: 'none' as const,
          }
        : {}),
      ...(rec.shape === 'decision' ? { gatewayKind: 'xor' as const } : {}),
      ...(rec.shape === 'action' || rec.shape === 'touchpoint'
        ? { taskKind: 'manual' as const }
        : {}),
      lane: rec.lane,
      x: rec.lane === 'external' ? -285 : rec.lane === 'internal' ? 285 : 0,
      y: 60 + idx * 116,
      ...dims,
      stepCode:
        rec.shape === 'terminal'
          ? idx === 0
            ? 'A'
            : 'B'
          : String(idx + 1).padStart(2, '0'),
      title: rec.title,
      description: '',
      owner: rec.lane === 'external' ? 'External Party' : 'Internal Owner',
      systems: [],
      duration:
        rec.shape === 'terminal' ? 'Trigger' : rec.shape === 'subprocess' ? '' : '20 mins',
      hasFriction: isFrictionEdgeTarget && rec.shape === 'action',
      frictionSeverity: 'moderate',
      frictionNote: '',
    };
  });

  if (rawNodes.length === 0) {
    throw new Error('No stages or transitions found in the Mermaid flowchart.');
  }

  return {
    id: `mmd-${Date.now().toString(36)}`,
    code: 'MMD-IMP',
    title: titleOverride?.trim() || extractedTitle || 'Imported Mermaid Flow',
    category: 'Imported Workflow',
    description: 'Imported from Mermaid flowchart definition.',
    flowDirection,
    monthlyVolume,
    nodes: tidyNodesToSpine(rawNodes, edges),
    edges,
    updatedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// 2. Bidirectional BPMN 2.0 XML (.bpmn) Interchange
// ---------------------------------------------------------------------------

function buildBpmnProcessBlock(
  targetMap: ProcessMap,
  processId: string,
  laneSuffix = ''
): string {
  const laneRefs: Record<NodeLane, string[]> = {
    external: [],
    spine: [],
    internal: [],
  };
  targetMap.nodes.forEach((n) => laneRefs[n.lane].push(n.id));

  const elementXml: string[] = [];
  targetMap.nodes.forEach((n) => {
    const id = escapeXml(n.id);
    const name = escapeXml(n.title);
    const docMeta = [
      `MeridianLane:${n.lane}`,
      `StepCode:${n.stepCode}`,
      n.owner ? `Owner:${n.owner}` : '',
      n.systems.length ? `Systems:${n.systems.join(',')}` : '',
      n.duration ? `Duration:${n.duration}` : '',
      n.hasFriction ? `Friction:${n.frictionSeverity}:${n.frictionNote}` : '',
    ]
      .filter(Boolean)
      .join(' | ');
    const docTag = `<bpmn:documentation>${escapeXml(docMeta)}</bpmn:documentation>`;

    if (n.shape === 'terminal') {
      const role =
        n.eventRole ?? (n.stepCode === 'B' ? 'end' : n.stepCode === 'A' ? 'start' : 'intermediate');
      const trig = n.eventTrigger ?? 'none';
      const trigTag =
        trig === 'message'
          ? '<bpmn:messageEventDefinition />'
          : trig === 'timer'
            ? '<bpmn:timerEventDefinition />'
            : trig === 'rule'
              ? '<bpmn:conditionalEventDefinition><bpmn:condition xsi:type="bpmn:tFormalExpression" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" /></bpmn:conditionalEventDefinition>'
              : '';
      const tag =
        role === 'start'
          ? 'bpmn:startEvent'
          : role === 'end'
            ? 'bpmn:endEvent'
            : 'bpmn:intermediateCatchEvent';
      elementXml.push(`    <${tag} id="${id}" name="${name}">${docTag}${trigTag}</${tag}>`);
    } else if (n.shape === 'decision') {
      const gk = n.gatewayKind ?? 'xor';
      const tag =
        gk === 'and'
          ? 'bpmn:parallelGateway'
          : gk === 'or'
            ? 'bpmn:inclusiveGateway'
            : 'bpmn:exclusiveGateway';
      elementXml.push(`    <${tag} id="${id}" name="${name}">${docTag}</${tag}>`);
    } else if (n.shape === 'document') {
      elementXml.push(
        `    <bpmn:dataObjectReference id="${id}" name="${name}">${docTag}</bpmn:dataObjectReference>`
      );
    } else if (n.shape === 'subprocess') {
      const subId = n.subProcessMapId ? escapeXml(n.subProcessMapId) : '';
      const calledAttr = subId
        ? ` calledElement="${subId}" meridian:subProcessMapId="${subId}"`
        : '';
      elementXml.push(
        `    <bpmn:callActivity id="${id}" name="${name}"${calledAttr}>${docTag}</bpmn:callActivity>`
      );
    } else {
      const tk = n.taskKind ?? 'manual';
      const tag =
        tk === 'service'
          ? 'bpmn:serviceTask'
          : tk === 'rule'
            ? 'bpmn:businessRuleTask'
            : 'bpmn:userTask';
      const loopTag = tk === 'loop' ? '<bpmn:standardLoopCharacteristics />' : '';
      elementXml.push(`    <${tag} id="${id}" name="${name}">${docTag}${loopTag}</${tag}>`);
    }
  });

  const flowXml: string[] = [];
  targetMap.edges.forEach((e) => {
    const probAttr =
      typeof e.probabilityPct === 'number'
        ? ` meridian:probabilityPct="${Math.round(e.probabilityPct)}"`
        : '';
    const styleAttr = ` meridian:edgeStyle="${escapeXml(e.style)}"`;
    const nameAttr = e.label ? ` name="${escapeXml(e.label)}"` : '';
    flowXml.push(
      `    <bpmn:sequenceFlow id="${escapeXml(e.id)}" sourceRef="${escapeXml(e.sourceId)}" targetRef="${escapeXml(e.targetId)}"${nameAttr}${probAttr}${styleAttr} />`
    );
  });

  const laneSetId = laneSuffix ? `LaneSet${laneSuffix}` : 'LaneSet_1';

  return `  <bpmn:process id="${escapeXml(processId)}" name="${escapeXml(targetMap.title)}" isExecutable="false" meridian:mapId="${escapeXml(targetMap.id)}" meridian:code="${escapeXml(targetMap.code)}" meridian:flowDirection="${targetMap.flowDirection}" meridian:monthlyVolume="${targetMap.monthlyVolume ?? 24}">
    <bpmn:laneSet id="${laneSetId}">
      <bpmn:lane id="Lane_External${laneSuffix}" name="External Territory">
${laneRefs.external.map((r) => `        <bpmn:flowNodeRef>${escapeXml(r)}</bpmn:flowNodeRef>`).join('\n')}
      </bpmn:lane>
      <bpmn:lane id="Lane_Spine${laneSuffix}" name="Meridian Spine">
${laneRefs.spine.map((r) => `        <bpmn:flowNodeRef>${escapeXml(r)}</bpmn:flowNodeRef>`).join('\n')}
      </bpmn:lane>
      <bpmn:lane id="Lane_Internal${laneSuffix}" name="Internal Territory">
${laneRefs.internal.map((r) => `        <bpmn:flowNodeRef>${escapeXml(r)}</bpmn:flowNodeRef>`).join('\n')}
      </bpmn:lane>
    </bpmn:laneSet>
${elementXml.join('\n')}
${flowXml.join('\n')}
  </bpmn:process>`;
}

export function buildBpmnXml(map: ProcessMap, allMaps: ProcessMap[] = []): string {
  const visited = new Set<string>([map.id]);
  const bundledMaps: ProcessMap[] = [map];

  if (allMaps.length > 0) {
    const mapById = new Map(allMaps.map((m) => [m.id, m]));
    const queue: ProcessMap[] = [map];
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const node of current.nodes) {
        if (node.shape !== 'subprocess' || !node.subProcessMapId) continue;
        const child = mapById.get(node.subProcessMapId);
        if (!child || visited.has(child.id)) continue;
        visited.add(child.id);
        bundledMaps.push(child);
        queue.push(child);
      }
    }
  }

  const usedProcessIds = new Set<string>();
  const processBlocks = bundledMaps.map((targetMap, idx) => {
    const baseId = slugifyId(
      `Process_${targetMap.code || targetMap.id}`,
      idx === 0 ? 'Process_Meridian' : `Process_Sub_${idx}`
    );
    let uniqueId = baseId;
    let suffixNum = 2;
    while (usedProcessIds.has(uniqueId)) {
      uniqueId = `${baseId}_${suffixNum}`;
      suffixNum += 1;
    }
    usedProcessIds.add(uniqueId);
    return {
      processId: uniqueId,
      xml: buildBpmnProcessBlock(targetMap, uniqueId, idx === 0 ? '' : `_${idx + 1}`),
    };
  });

  const rootProcessId = processBlocks[0].processId;
  const range = getVerticalRange(map.nodes);
  const boundsMap = new Map(
    map.nodes.map((n) => [n.id, getNodeVisualBounds(n, map.flowDirection, range)])
  );
  const minLeft = Math.min(-480, ...Array.from(boundsMap.values()).map((b) => b.left)) - 60;
  const minTop = Math.min(0, ...Array.from(boundsMap.values()).map((b) => b.top)) - 60;

  const shapeDiXml = map.nodes
    .map((n) => {
      const b = boundsMap.get(n.id)!;
      const sx = Math.round(b.left - minLeft);
      const sy = Math.round(b.top - minTop);
      return `      <bpmndi:BPMNShape id="${escapeXml(n.id)}_di" bpmnElement="${escapeXml(n.id)}">
        <dc:Bounds x="${sx}" y="${sy}" width="${Math.round(b.width)}" height="${Math.round(b.height)}" />
      </bpmndi:BPMNShape>`;
    })
    .join('\n');

  const nodeById = new Map(map.nodes.map((n) => [n.id, n]));
  const parallelOffsets = computeParallelEdgeOffsets(map.edges);
  const edgeDiXml = map.edges
    .map((e) => {
      const src = nodeById.get(e.sourceId);
      const sb = boundsMap.get(e.sourceId);
      const tb = boundsMap.get(e.targetId);
      if (!src || !sb || !tb) return '';
      const geom = resolveEdgeGeometry(
        e,
        src,
        sb,
        tb,
        map.flowDirection,
        'orthogonal',
        [],
        parallelOffsets.get(e.id) ?? 0
      );
      return `      <bpmndi:BPMNEdge id="${escapeXml(e.id)}_di" bpmnElement="${escapeXml(e.id)}">
        <di:waypoint x="${Math.round(geom.start.x - minLeft)}" y="${Math.round(geom.start.y - minTop)}" />
        <di:waypoint x="${Math.round(geom.end.x - minLeft)}" y="${Math.round(geom.end.y - minTop)}" />
      </bpmndi:BPMNEdge>`;
    })
    .filter(Boolean)
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"
  xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"
  xmlns:dc="http://www.omg.org/spec/DD/20100524/DC"
  xmlns:di="http://www.omg.org/spec/DD/20100524/DI"
  xmlns:meridian="https://meridian.local/schema/1.0"
  id="Definitions_${escapeXml(map.id)}"
  targetNamespace="http://bpmn.io/schema/bpmn">
${processBlocks.map((p) => p.xml).join('\n')}
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="${escapeXml(rootProcessId)}">
${shapeDiXml}
${edgeDiXml}
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`;
}

export function exportMapAsBpmnXml(map: ProcessMap, allMaps: ProcessMap[] = []): void {
  const xml = buildBpmnXml(map, allMaps);
  const blob = new Blob([xml], { type: 'application/bpmn+xml;charset=utf-8' });
  const filename = `${(map.code || map.title).toLowerCase().replace(/[^a-z0-9]+/g, '-')}.bpmn`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseBpmnXml(rawXml: string): ProcessMap {
  const root = parseXmlDocument(rawXml);
  if (!root) throw new Error('Invalid BPMN XML document.');

  const processNode = findAllByLocalName(root, 'process')[0];
  if (!processNode) throw new Error('No <bpmn:process> definition found in BPMN XML.');

  // Collect lane membership from <lane><flowNodeRef>
  const laneByNodeId = new Map<string, NodeLane>();
  for (const laneEl of findAllByLocalName(processNode, 'lane')) {
    const laneName = laneEl.attrs.name || laneEl.attrs.id || '';
    const resolvedLane: NodeLane = laneName.toLowerCase().includes('external')
      ? 'external'
      : laneName.toLowerCase().includes('spine')
        ? 'spine'
        : laneName.toLowerCase().includes('internal')
          ? 'internal'
          : inferLaneFromKeywords(laneName, 'internal');

    for (const ref of findAllByLocalName(laneEl, 'flowNodeRef')) {
      const refId = ref.text.trim();
      if (refId) laneByNodeId.set(refId, resolvedLane);
    }
  }

  // Collect optional <bpmndi:BPMNShape><dc:Bounds> positions
  const diBounds = new Map<string, { x: number; y: number; width: number; height: number }>();
  for (const shapeEl of findAllByLocalName(root, 'BPMNShape')) {
    const targetId = shapeEl.attrs.bpmnElement;
    const boundsEl = findAllByLocalName(shapeEl, 'Bounds')[0];
    if (targetId && boundsEl) {
      const x = Number(boundsEl.attrs.x);
      const y = Number(boundsEl.attrs.y);
      const width = Number(boundsEl.attrs.width);
      const height = Number(boundsEl.attrs.height);
      if (!Number.isNaN(x) && !Number.isNaN(y)) {
        diBounds.set(targetId, {
          x,
          y,
          width: Number.isNaN(width) || width <= 0 ? 220 : width,
          height: Number.isNaN(height) || height <= 0 ? 72 : height,
        });
      }
    }
  }

  const shapeTagMap = new Map<string, { shape: ShapeKind; eventRole?: EventRole; gatewayKind?: GatewayKind; taskKind?: TaskKind }>([
    ['startEvent', { shape: 'terminal', eventRole: 'start' }],
    ['intermediateCatchEvent', { shape: 'terminal', eventRole: 'intermediate' }],
    ['intermediateThrowEvent', { shape: 'terminal', eventRole: 'intermediate' }],
    ['boundaryEvent', { shape: 'terminal', eventRole: 'intermediate' }],
    ['endEvent', { shape: 'terminal', eventRole: 'end' }],
    ['exclusiveGateway', { shape: 'decision', gatewayKind: 'xor' }],
    ['eventBasedGateway', { shape: 'decision', gatewayKind: 'xor' }],
    ['parallelGateway', { shape: 'decision', gatewayKind: 'and' }],
    ['inclusiveGateway', { shape: 'decision', gatewayKind: 'or' }],
    ['complexGateway', { shape: 'decision', gatewayKind: 'or' }],
    ['dataObjectReference', { shape: 'document' }],
    ['dataStoreReference', { shape: 'document' }],
    ['callActivity', { shape: 'subprocess' }],
    ['subProcess', { shape: 'subprocess' }],
    ['task', { shape: 'action', taskKind: 'manual' }],
    ['userTask', { shape: 'action', taskKind: 'manual' }],
    ['manualTask', { shape: 'action', taskKind: 'manual' }],
    ['serviceTask', { shape: 'action', taskKind: 'service' }],
    ['sendTask', { shape: 'action', taskKind: 'service' }],
    ['receiveTask', { shape: 'action', taskKind: 'service' }],
    ['scriptTask', { shape: 'action', taskKind: 'service' }],
    ['businessRuleTask', { shape: 'action', taskKind: 'rule' }],
  ]);

  const nodes: ProcessNode[] = [];
  const defaultFlowIds = new Set<string>();

  for (const child of processNode.children) {
    const spec = shapeTagMap.get(child.localName);
    if (!spec) continue;
    const id = child.attrs.id || `bpmn-n-${nodes.length + 1}`;
    if (child.attrs.default) defaultFlowIds.add(child.attrs.default);

    const docEl = findAllByLocalName(child, 'documentation')[0];
    const docText = docEl ? collectNestedText(docEl) : '';
    const hasLoop = findAllByLocalName(child, 'standardLoopCharacteristics').length > 0;
    const hasMsg = findAllByLocalName(child, 'messageEventDefinition').length > 0;
    const hasTimer = findAllByLocalName(child, 'timerEventDefinition').length > 0;
    const hasCond = findAllByLocalName(child, 'conditionalEventDefinition').length > 0;
    const eventTrigger: EventTrigger = hasMsg
      ? 'message'
      : hasTimer
        ? 'timer'
        : hasCond
          ? 'rule'
          : 'none';

    const title = (child.attrs.name || id).trim();
    const laneMetaMatch = docText.match(/MeridianLane:(external|internal|spine)/i);
    const lane: NodeLane =
      (laneMetaMatch?.[1]?.toLowerCase() as NodeLane | undefined) ??
      laneByNodeId.get(id) ??
      (spec.shape === 'terminal' || spec.shape === 'decision'
        ? 'spine'
        : inferLaneFromKeywords(title, 'internal'));

    const stepMatch = docText.match(/StepCode:([^|]+)/i);
    const ownerMatch = docText.match(/Owner:([^|]+)/i);
    const sysMatch = docText.match(/Systems:([^|]+)/i);
    const durMatch = docText.match(/Duration:([^|]+)/i);
    const fricMatch = docText.match(/Friction:(minor|moderate|critical):([^|]*)/i);

    const b = diBounds.get(id);
    const dims =
      spec.shape === 'terminal'
        ? { width: 68, height: 68 }
        : spec.shape === 'decision'
          ? { width: 72, height: 72 }
          : spec.shape === 'document'
            ? { width: 224, height: 66 }
            : spec.shape === 'subprocess'
              ? { width: 304, height: 84 }
              : { width: 296, height: 76 };

    const subMapAttr = child.attrs['meridian:subProcessMapId'] || child.attrs.calledElement;

    nodes.push({
      id,
      shape: spec.shape,
      ...(spec.shape === 'subprocess' && subMapAttr ? { subProcessMapId: subMapAttr } : {}),
      ...(spec.shape === 'terminal'
        ? { eventRole: spec.eventRole ?? 'intermediate', eventTrigger }
        : {}),
      ...(spec.shape === 'decision' ? { gatewayKind: spec.gatewayKind ?? 'xor' } : {}),
      ...(spec.shape === 'action'
        ? { taskKind: hasLoop ? 'loop' : spec.taskKind ?? 'manual' }
        : {}),
      lane,
      x: b ? b.x + b.width / 2 : lane === 'external' ? -285 : lane === 'internal' ? 285 : 0,
      y: b ? b.y : 60 + nodes.length * 116,
      ...dims,
      stepCode:
        stepMatch?.[1]?.trim() ||
        (spec.shape === 'terminal'
          ? spec.eventRole === 'start'
            ? 'A'
            : 'B'
          : String(nodes.length + 1).padStart(2, '0')),
      title,
      description: '',
      owner: ownerMatch?.[1]?.trim() || (lane === 'external' ? 'External Party' : 'Internal Owner'),
      systems: sysMatch?.[1]
        ? sysMatch[1]
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
      duration: durMatch?.[1]?.trim() || (spec.shape === 'terminal' ? 'Trigger' : '20 mins'),
      hasFriction: Boolean(fricMatch),
      frictionSeverity:
        (fricMatch?.[1]?.toLowerCase() as ProcessNode['frictionSeverity']) ?? 'minor',
      frictionNote: fricMatch?.[2]?.trim() ?? '',
    });
  }

  if (nodes.length === 0) {
    throw new Error('No BPMN events, tasks, gateways, or data objects found.');
  }

  // Re-centre DI X coordinates around spine center (or tidy cleanly)
  if (diBounds.size > 0) {
    const xs = nodes.map((n) => n.x);
    const centerX = (Math.min(...xs) + Math.max(...xs)) / 2;
    nodes.forEach((n) => {
      n.x = Math.round(n.x - centerX);
      if (!laneByNodeId.has(n.id)) {
        n.lane = inferLaneFromX(n.x);
      }
    });
  }

  const nodeIds = new Set(nodes.map((n) => n.id));
  const edges: ProcessEdge[] = [];
  for (const flowType of ['sequenceFlow', 'messageFlow', 'association'] as const) {
    const searchScope = flowType === 'sequenceFlow' ? processNode : root;
    for (const fl of findAllByLocalName(searchScope, flowType)) {
      const sourceId = fl.attrs.sourceRef;
      const targetId = fl.attrs.targetRef;
      if (!sourceId || !targetId || !nodeIds.has(sourceId) || !nodeIds.has(targetId)) continue;
      const explicitStyle = fl.attrs['meridian:edgeStyle'] as EdgeStyle | undefined;
      const probRaw = fl.attrs['meridian:probabilityPct'];
      const style: EdgeStyle =
        explicitStyle ??
        (defaultFlowIds.has(fl.attrs.id)
          ? 'default'
          : flowType === 'messageFlow'
            ? 'message'
            : flowType === 'association'
              ? 'association'
              : 'solid');

      edges.push({
        id: fl.attrs.id || `bpmn-e-${edges.length + 1}`,
        sourceId,
        sourcePort: 'bottom',
        targetId,
        targetPort: 'top',
        portMode: 'auto',
        label: fl.attrs.name || '',
        style,
        ...(probRaw !== undefined && !Number.isNaN(Number(probRaw))
          ? { probabilityPct: Math.max(0, Math.min(100, Number(probRaw))) }
          : {}),
      });
    }
  }

  const dirAttr = processNode.attrs['meridian:flowDirection'];
  const volAttr = Number(processNode.attrs['meridian:monthlyVolume']);

  return {
    id: `bpmn-${Date.now().toString(36)}`,
    code: processNode.attrs['meridian:code'] || 'BPMN-IMP',
    title: processNode.attrs.name || 'Imported BPMN Workflow',
    category: 'BPMN 2.0 Import',
    description: 'Imported from OMG BPMN 2.0 XML definition.',
    flowDirection: dirAttr === 'bottom-to-top' ? 'bottom-to-top' : 'top-to-bottom',
    monthlyVolume: !Number.isNaN(volAttr) && volAttr > 0 ? volAttr : 24,
    nodes: diBounds.size > 0 ? nodes : tidyNodesToSpine(nodes, edges),
    edges,
    updatedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// 3. Zero-Dependency Visio (.vsdx) ZIP Reader & Importer
// ---------------------------------------------------------------------------

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    const copy = new Uint8Array(compressed.byteLength);
    copy.set(compressed);
    writer.write(copy).catch(() => {});
    writer.close().catch(() => {});
    const ab = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(ab);
  }
  // Fallback for environments exposing Node's built-in zlib
  const dynamicImport = new Function('name', 'return import(name)') as (
    n: string
  ) => Promise<{ inflateRawSync: (buf: Uint8Array) => Uint8Array }>;
  const zlib = await dynamicImport('zlib');
  return zlib.inflateRawSync(compressed);
}

/**
 * Extracts text files matching `predicate` from an uncompressed or DEFLATE-raw ZIP archive.
 */
export async function extractZipTextEntries(
  buffer: ArrayBuffer,
  predicate: (path: string) => boolean
): Promise<Map<string, string>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder('utf-8');
  const results = new Map<string, string>();

  // Locate End of Central Directory (signature 0x06054b50)
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65558);
  for (let pos = bytes.length - 22; pos >= minOffset; pos--) {
    if (view.getUint32(pos, true) === 0x06054b50) {
      eocdOffset = pos;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid .vsdx archive: ZIP End of Central Directory not found.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);

  for (let i = 0; i < totalEntries; i++) {
    if (cdOffset + 46 > bytes.length || view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const method = view.getUint16(cdOffset + 10, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const fileNameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const fileName = decoder.decode(
      bytes.subarray(cdOffset + 46, cdOffset + 46 + fileNameLen)
    );
    cdOffset += 46 + fileNameLen + extraLen + commentLen;

    if (!predicate(fileName)) continue;
    if (localHeaderOffset + 30 > bytes.length) continue;
    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) continue;

    const lfhNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lfhExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
    const slice = bytes.subarray(dataStart, dataStart + compressedSize);

    if (method === 0) {
      results.set(fileName, decoder.decode(slice));
    } else if (method === 8) {
      const raw = await inflateRawBytes(slice);
      results.set(fileName, decoder.decode(raw));
    }
  }

  return results;
}

export async function parseVsdxArrayBuffer(
  buffer: ArrayBuffer,
  filenameTitle?: string
): Promise<ProcessMap> {
  const entries = await extractZipTextEntries(
    buffer,
    (p) => /^visio\/pages\/page\d+\.xml$/i.test(p)
  );
  if (entries.size === 0) {
    throw new Error('No Visio page XML sheets (visio/pages/page*.xml) found in .vsdx file.');
  }

  const pagePaths = Array.from(entries.keys()).sort();
  const pageXml = entries.get(pagePaths[0])!;
  const root = parseXmlDocument(pageXml);
  if (!root) throw new Error('Unable to parse Visio page XML.');

  const connects = findAllByLocalName(root, 'Connect');
  const connectorSheets = new Set<string>();
  const edgeMap = new Map<string, { fromSheet?: string; toSheet?: string }>();

  for (const conn of connects) {
    const connSheet = conn.attrs.FromSheet;
    const targetSheet = conn.attrs.ToSheet;
    const fromCell = (conn.attrs.FromCell || '').toLowerCase();
    if (!connSheet || !targetSheet) continue;
    connectorSheets.add(connSheet);
    const entry = edgeMap.get(connSheet) ?? {};
    if (fromCell.includes('begin')) entry.fromSheet = targetSheet;
    else if (fromCell.includes('end')) entry.toSheet = targetSheet;
    edgeMap.set(connSheet, entry);
  }

  const shapes = findAllByLocalName(root, 'Shape');
  const parsedShapes: {
    id: string;
    pinX: number;
    pinY: number;
    title: string;
    hint: string;
  }[] = [];
  const connectorTitles = new Map<string, string>();

  for (const sh of shapes) {
    const id = sh.attrs.ID;
    if (!id) continue;
    const textEl = findAllByLocalName(sh, 'Text')[0];
    const title = textEl ? collectNestedText(textEl) : sh.attrs.NameU || sh.attrs.Name || '';

    if (connectorSheets.has(id)) {
      if (title) connectorTitles.set(id, title);
      continue;
    }

    const cells = new Map<string, number>();
    for (const c of sh.children) {
      if (c.localName === 'Cell' && c.attrs.N && c.attrs.V !== undefined) {
        const val = Number(c.attrs.V);
        if (!Number.isNaN(val)) cells.set(c.attrs.N, val);
      }
    }

    const pinX = cells.get('PinX') ?? 0;
    const pinY = cells.get('PinY') ?? 0;
    if (!title && cells.size === 0) continue;

    parsedShapes.push({
      id: `vsdx-${id}`,
      pinX,
      pinY,
      title: title || `Shape ${id}`,
      hint: `${sh.attrs.NameU ?? ''} ${sh.attrs.Name ?? ''} ${title}`.toLowerCase(),
    });
  }

  if (parsedShapes.length === 0) {
    throw new Error('No workflow shapes found inside the Visio .vsdx page.');
  }

  const avgX = parsedShapes.reduce((acc, s) => acc + s.pinX, 0) / parsedShapes.length;
  const maxY = Math.max(...parsedShapes.map((s) => s.pinY));
  const scalePx = 96; // Visio inches -> px

  const nodes: ProcessNode[] = parsedShapes.map((s, idx) => {
    const shape: ShapeKind = /decision|diamond|gateway|condition/.test(s.hint)
      ? 'decision'
      : /start|end|terminator|event|trigger/.test(s.hint)
        ? 'terminal'
        : /doc|artefact|artifact|form|pack|data/.test(s.hint)
          ? 'document'
          : 'action';
    const worldX = Math.round((s.pinX - avgX) * scalePx);
    // Visio PinY increases upward, Meridian canonical top-to-bottom increases downward
    const worldY = Math.max(40, Math.round((maxY - s.pinY) * scalePx) + 56);
    const lane =
      Math.abs(worldX) > 70
        ? inferLaneFromX(worldX)
        : inferLaneFromKeywords(s.title, shape === 'action' ? 'internal' : 'spine');

    const dims =
      shape === 'terminal'
        ? { width: 68, height: 68 }
        : shape === 'decision'
          ? { width: 72, height: 72 }
          : shape === 'document'
            ? { width: 224, height: 66 }
            : { width: 296, height: 76 };

    return {
      id: s.id,
      shape,
      ...(shape === 'terminal'
        ? {
            eventRole: /end|complete|finish/.test(s.hint) ? ('end' as const) : ('start' as const),
            eventTrigger: 'none' as const,
          }
        : {}),
      ...(shape === 'decision' ? { gatewayKind: 'xor' as const } : {}),
      ...(shape === 'action' ? { taskKind: 'manual' as const } : {}),
      lane,
      x: lane === 'external' ? Math.min(-220, worldX) : lane === 'internal' ? Math.max(220, worldX) : 0,
      y: worldY,
      ...dims,
      stepCode: shape === 'terminal' ? 'E' : String(idx + 1).padStart(2, '0'),
      title: s.title,
      description: '',
      owner: lane === 'external' ? 'External Party' : 'Internal Owner',
      systems: [],
      duration: shape === 'terminal' ? 'Trigger' : '20 mins',
      hasFriction: false,
      frictionSeverity: 'minor',
      frictionNote: '',
    };
  });

  const validIds = new Set(nodes.map((n) => n.id));
  const edges: ProcessEdge[] = [];
  edgeMap.forEach((pair, connSheet) => {
    if (!pair.fromSheet || !pair.toSheet) return;
    const srcId = `vsdx-${pair.fromSheet}`;
    const tgtId = `vsdx-${pair.toSheet}`;
    if (!validIds.has(srcId) || !validIds.has(tgtId)) return;
    edges.push({
      id: `e-vsdx-${connSheet}`,
      sourceId: srcId,
      sourcePort: 'bottom',
      targetId: tgtId,
      targetPort: 'top',
      portMode: 'auto',
      label: connectorTitles.get(connSheet) ?? '',
      style: 'solid',
    });
  });

  const cleanTitle = (filenameTitle || 'Imported Visio Flow')
    .replace(/\.vsdx$/i, '')
    .trim();

  return {
    id: `vsdx-${Date.now().toString(36)}`,
    code: 'VSDX-IMP',
    title: cleanTitle || 'Imported Visio Flow',
    category: 'Visio Import',
    description: 'Imported offline from Microsoft Visio (.vsdx) archive.',
    flowDirection: 'top-to-bottom',
    monthlyVolume: 24,
    nodes,
    edges,
    updatedAt: new Date().toISOString(),
  };
}
