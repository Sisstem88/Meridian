import { describe, expect, it } from 'vitest';
import { SAMPLE_MAPS } from '../data/sampleMaps';
import {
  buildExecutiveHtmlDocument,
  buildProcessMapMarkdown,
  buildProcessMapSvg,
  parseImportedMapsJson,
} from './exporters';
import { SUBPROCESS_NODE_DIMENSIONS } from './subprocess';

describe('Meridian Item 3 — SVG Export Parity & Telemetry Round-Trip', () => {
  it('dims non-friction edges when Spotlight is active, renders document folds, and includes ROI header telemetry', () => {
    const map = SAMPLE_MAPS[0];
    const svg = buildProcessMapSvg(map, 'standard-cosmic', true, 'orthogonal');

    const nonFrictionEdge = map.edges.find((e) => e.style !== 'friction')!;
    const frictionEdge = map.edges.find((e) => e.style === 'friction')!;

    expect(svg).toContain(`data-export-edge-id="${nonFrictionEdge.id}" opacity="0.16"`);
    expect(svg).toContain(`data-export-edge-id="${frictionEdge.id}" opacity="1"`);

    // Includes ROI / Boundary Tax / Lead Time telemetry header
    expect(svg).toContain('LEAD ');
    expect(svg).toContain('CROSSINGS');
    expect(svg).toContain('FRICTION)');

    // BPMN Data Object fold, End Event thick circle, Message Flow markers, and Gateway symbol lines
    expect(svg).toContain('<polyline points=');
    expect(svg).toContain('stroke-width="4.5"');
    expect(svg).toContain('marker-start="url(#msg-start)"');
    expect(svg).toContain('marker-end="url(#msg-end)"');
    expect(svg).toContain('stroke-linecap="round"');
  });

  it('preserves numeric telemetry and BPMN subtypes in JSON round-trip and Markdown export', () => {
    const original = SAMPLE_MAPS[0];
    const reparsed = parseImportedMapsJson(JSON.stringify(original));
    expect(reparsed[0].monthlyVolume).toBe(original.monthlyVolume);
    expect(reparsed[0].nodes[0].eventRole).toBe('start');
    expect(reparsed[0].nodes[0].eventTrigger).toBe('message');
    expect(reparsed[0].nodes[3].taskKind).toBe('service');
    expect(reparsed[0].nodes[4].gatewayKind).toBe('xor');
    expect(reparsed[0].edges.some((e) => e.style === 'default')).toBe(true);
    expect(reparsed[0].edges.some((e) => e.style === 'message')).toBe(true);
    expect(reparsed[0].edges.some((e) => e.style === 'association')).toBe(true);
    expect(reparsed[0].nodes[1].touchMinutes).toBe(original.nodes[1].touchMinutes);
    expect(reparsed[0].nodes[1].waitMinutes).toBe(original.nodes[1].waitMinutes);
    expect(reparsed[0].nodes[1].hourlyRateGbp).toBe(original.nodes[1].hourlyRateGbp);

    const md = buildProcessMapMarkdown(original);
    expect(md).toContain('**Lead Time:**');
    expect(md).toContain('**Boundary Tax:**');
    expect(md).toContain('**Annual Friction Exposure:**');
  });

  it('builds a self-contained Executive HTML Pack with walkthrough, ROI ledger, light toggle, and safe JSON escaping', () => {
    const trickyMap = {
      ...SAMPLE_MAPS[0],
      nodes: SAMPLE_MAPS[0].nodes.map((n, i) =>
        i === 0 ? { ...n, title: 'Trigger </script><script>alert(1)</script>' } : n
      ),
    };
    const html = buildExecutiveHtmlDocument(trickyMap, 'standard-cosmic', false, 'orthogonal');

    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Process River &amp; Walkthrough');
    expect(html).toContain('Executive ROI &amp; Audit Ledger');
    expect(html).toContain('Print-Friendly Light');
    expect(html).toContain('@media print');
    expect(html).toContain('id="svg-primary-slot"');
    expect(html).toContain('id="svg-light-slot"');
    expect(html).toContain('data-export-node-id=');
    // Inline script payload escapes '<' cleanly so embedded titles cannot close the JSON script tag
    expect(html).not.toContain('</script><script>alert(1)');
    expect(html).toContain('\\u003c/script>');

    // Passing As-Is baseline embeds vs As-Is Savings Delta + To-Be probability percentage labels
    const toBe = SAMPLE_MAPS[3];
    const htmlWithDelta = buildExecutiveHtmlDocument(
      toBe,
      'standard-cosmic',
      false,
      'orthogonal',
      [],
      SAMPLE_MAPS[0]
    );
    expect(htmlWithDelta).toContain('vs As-Is (PROC-01)');
    expect(htmlWithDelta).toContain('Yes · 25%');
    expect(htmlWithDelta).not.toContain('Nested Sub-Processes Appendix');
  });

  it('includes linked sub-process summary lines in Markdown and a Nested Sub-Processes Appendix in Executive HTML', () => {
    const childMap = {
      id: 'sub-child-exp-1',
      code: 'SUB-09',
      title: 'Enhanced Sanctions & PEP Screening',
      category: 'Compliance',
      description: 'Nested compliance verification.',
      flowDirection: 'top-to-bottom' as const,
      monthlyVolume: 24,
      updatedAt: '2026-01-01T00:00:00.000Z',
      nodes: [
        {
          id: 'sub-n-ext',
          shape: 'action' as const,
          taskKind: 'manual' as const,
          lane: 'external' as const,
          x: -285,
          y: 60,
          width: 296,
          height: 76,
          stepCode: '01',
          title: 'Client Declaration Upload',
          description: '',
          owner: 'Client',
          systems: ['Portal'],
          duration: '15 mins',
          touchMinutes: 15,
          waitMinutes: 10,
          hourlyRateGbp: 45,
          hasFriction: false,
          frictionSeverity: 'minor' as const,
          frictionNote: '',
        },
        {
          id: 'sub-n-spn',
          shape: 'touchpoint' as const,
          taskKind: 'service' as const,
          lane: 'spine' as const,
          x: 0,
          y: 180,
          width: 304,
          height: 74,
          stepCode: '02',
          title: 'Sanctions Gateway Check',
          description: '',
          owner: 'Meridian API',
          systems: ['WorldCheck'],
          duration: '5 mins',
          touchMinutes: 5,
          waitMinutes: 0,
          hourlyRateGbp: 65,
          hasFriction: false,
          frictionSeverity: 'minor' as const,
          frictionNote: '',
        },
        {
          id: 'sub-n-int',
          shape: 'action' as const,
          taskKind: 'manual' as const,
          lane: 'internal' as const,
          x: 285,
          y: 300,
          width: 296,
          height: 76,
          stepCode: '03',
          title: 'MLRO Sign-Off Review',
          description: '',
          owner: 'Compliance Officer',
          systems: ['CaseDesk'],
          duration: '30 mins',
          touchMinutes: 20,
          waitMinutes: 10,
          hourlyRateGbp: 85,
          hasFriction: true,
          frictionSeverity: 'moderate' as const,
          frictionNote: 'Manual escalation queue.',
        },
      ],
      edges: [
        {
          id: 'sub-e-1',
          sourceId: 'sub-n-ext',
          sourcePort: 'bottom' as const,
          targetId: 'sub-n-spn',
          targetPort: 'top' as const,
          portMode: 'auto' as const,
          label: 'Submit',
          style: 'message' as const,
        },
        {
          id: 'sub-e-2',
          sourceId: 'sub-n-spn',
          sourcePort: 'bottom' as const,
          targetId: 'sub-n-int',
          targetPort: 'top' as const,
          portMode: 'auto' as const,
          label: 'Escalate',
          style: 'solid' as const,
        },
      ],
    };

    const parentMap = {
      ...SAMPLE_MAPS[0],
      nodes: [
        ...SAMPLE_MAPS[0].nodes,
        {
          id: 'parent-sub-node',
          shape: 'subprocess' as const,
          subProcessMapId: childMap.id,
          lane: 'spine' as const,
          x: 0,
          y: 1100,
          ...SUBPROCESS_NODE_DIMENSIONS,
          stepCode: '09',
          title: 'Run Enhanced Screening',
          description: '',
          owner: 'Compliance',
          systems: [],
          duration: '',
          hasFriction: false,
          frictionSeverity: 'minor' as const,
          frictionNote: '',
        },
      ],
    };

    const allMaps = [parentMap, childMap];
    const md = buildProcessMapMarkdown(parentMap, allMaps);
    expect(md).toContain(
      '- **Linked Sub-Process:** `SUB-09` · Enhanced Sanctions & PEP Screening (3 steps, 1h, 2 crossings)'
    );

    const html = buildExecutiveHtmlDocument(
      parentMap,
      'standard-cosmic',
      false,
      'orthogonal',
      [],
      null,
      allMaps
    );
    expect(html).toContain('Nested Sub-Processes Appendix');
    expect(html).toContain('SUB-09');
    expect(html).toContain('Enhanced Sanctions &amp; PEP Screening');
    expect(html).toContain('EXT / SPN / INT');
    expect(html).toContain('3 steps');
    expect(html).toContain('2 crossings');
    expect(html).toContain('Client Declaration Upload');
    expect(html).toContain('Sanctions Gateway Check');
    expect(html).toContain('MLRO Sign-Off Review');
  });
});
