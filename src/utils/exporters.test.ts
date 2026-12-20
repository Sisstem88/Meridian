import { describe, expect, it } from 'vitest';
import { SAMPLE_MAPS } from '../data/sampleMaps';
import {
  buildExecutiveHtmlDocument,
  buildProcessMapMarkdown,
  buildProcessMapSvg,
  parseImportedMapsJson,
} from './exporters';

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
  });
});
