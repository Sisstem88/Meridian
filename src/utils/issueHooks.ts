import { ProcessMap, ProcessNode } from '../types/process';
import {
  NodeMetrics,
  analyseProcessMap,
  formatCurrencyGbp,
  formatMinutes,
} from './analytics';

export interface FrictionTicketBundle {
  nodeId: string;
  stepCode: string;
  summary: string;
  priorityLabel: 'Highest' | 'Medium' | 'Low';
  linearPriority: 1 | 2 | 3;
  markdown: string;
  jira: {
    fields: {
      summary: string;
      description: string;
      priority: { name: 'Highest' | 'Medium' | 'Low' };
      labels: string[];
    };
  };
  linear: {
    title: string;
    description: string;
    priority: 1 | 2 | 3;
    labelNames: string[];
  };
  webhookEvent: {
    event: 'meridian.friction.flagged';
    exportedAt: string;
    map: {
      id: string;
      code: string;
      title: string;
      reviewStatus: string;
      boundaryCrossings: number;
      systemHops: number;
    };
    stage: {
      id: string;
      stepCode: string;
      title: string;
      lane: string;
      owner: string;
      systems: string[];
      frictionSeverity: string;
      frictionNote: string;
    };
    telemetry: {
      touchMinutes: number;
      waitMinutes: number;
      annualFrictionCostGbp: number;
    };
  };
}

/**
 * Generates ready-to-paste Jira, Linear, Markdown, and Webhook payloads for a flagged friction stage.
 */
export function buildFrictionTicket(
  map: ProcessMap,
  node: ProcessNode,
  nodeMetrics?: NodeMetrics,
  mapBoundaryTax?: { boundaryCrossings: number; systemHops: number }
): FrictionTicketBundle {
  const analytics =
    nodeMetrics && mapBoundaryTax ? null : analyseProcessMap(map);
  const metrics = nodeMetrics ?? analytics!.perNode.get(node.id);
  const crossings = mapBoundaryTax?.boundaryCrossings ?? analytics!.boundaryCrossings;
  const systemHops = mapBoundaryTax?.systemHops ?? analytics!.systemHops;

  const touch = metrics?.touchMinutes ?? node.touchMinutes ?? 15;
  const wait = metrics?.waitMinutes ?? node.waitMinutes ?? 0;
  const annualGbp = Math.round(metrics?.annualFrictionCostGbp ?? 0);

  const summary = `[${map.code || map.id}] (${node.frictionSeverity.toUpperCase()}) Resolve bottleneck: ${node.title}`;
  const priorityLabel =
    node.frictionSeverity === 'critical'
      ? 'Highest'
      : node.frictionSeverity === 'moderate'
        ? 'Medium'
        : 'Low';
  const linearPriority =
    node.frictionSeverity === 'critical'
      ? 1
      : node.frictionSeverity === 'moderate'
        ? 2
        : 3;

  const systemsText = node.systems.length > 0 ? node.systems.join(', ') : 'None';
  const noteText = node.frictionNote.trim() || 'No detailed bottleneck note recorded.';

  const markdown = [
    `### ${summary}`,
    '',
    `- **Workflow:** ${map.code ? `${map.code} — ` : ''}${map.title}`,
    `- **Stage & Polarity:** Step ${node.stepCode} · \`${node.lane.toUpperCase()}\` (${node.shape})`,
    `- **Owner:** ${node.owner || 'Unassigned'}`,
    `- **Systems Involved:** ${systemsText}`,
    `- **Measured Timing:** ${formatMinutes(touch)} active touch · ${formatMinutes(wait)} wait drag`,
    `- **Annual Friction Exposure:** ${formatCurrencyGbp(annualGbp, false)}/yr`,
    `- **Map Boundary Tax:** ${crossings} crossings · ${systemHops} system hops`,
    '',
    '**Bottleneck Detail:**',
    noteText,
  ].join('\n');

  const labels = ['meridian-friction', node.lane, node.frictionSeverity];

  return {
    nodeId: node.id,
    stepCode: node.stepCode,
    summary,
    priorityLabel,
    linearPriority,
    markdown,
    jira: {
      fields: {
        summary,
        description: markdown,
        priority: { name: priorityLabel },
        labels,
      },
    },
    linear: {
      title: summary,
      description: markdown,
      priority: linearPriority,
      labelNames: labels,
    },
    webhookEvent: {
      event: 'meridian.friction.flagged',
      exportedAt: new Date().toISOString(),
      map: {
        id: map.id,
        code: map.code,
        title: map.title,
        reviewStatus: map.reviewStatus ?? 'draft',
        boundaryCrossings: crossings,
        systemHops,
      },
      stage: {
        id: node.id,
        stepCode: node.stepCode,
        title: node.title,
        lane: node.lane,
        owner: node.owner,
        systems: node.systems,
        frictionSeverity: node.frictionSeverity,
        frictionNote: noteText,
      },
      telemetry: {
        touchMinutes: touch,
        waitMinutes: wait,
        annualFrictionCostGbp: annualGbp,
      },
    },
  };
}

export function buildAllFrictionTickets(map: ProcessMap): FrictionTicketBundle[] {
  const analytics = analyseProcessMap(map);
  return analytics.orderedNodes
    .filter((n) => n.hasFriction)
    .map((node) =>
      buildFrictionTicket(map, node, analytics.perNode.get(node.id), {
        boundaryCrossings: analytics.boundaryCrossings,
        systemHops: analytics.systemHops,
      })
    );
}

/**
 * Dispatches a friction issue payload batch via HTTP POST to a local/automation webhook.
 */
export async function dispatchFrictionWebhook(
  webhookUrl: string,
  payload: unknown
): Promise<void> {
  const trimmed = webhookUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Enter a valid http:// or https:// webhook URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Webhook URL must start with http:// or https://.');
  }

  const res = await fetch(parsed.toString(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Webhook returned HTTP ${res.status}`);
  }
}
