import { describe, expect, it } from 'vitest';
import { SAMPLE_MAPS } from '../data/sampleMaps';
import {
  buildBpmnXml,
  buildMermaidFlowchart,
  parseBpmnXml,
  parseMermaidFlowchart,
  parseVsdxArrayBuffer,
} from './interchange';

/** Builds a minimal valid uncompressed (STORE) ZIP binary buffer containing the provided file map. */
function buildMockZipBuffer(files: Record<string, string>): ArrayBuffer {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;

  for (const [name, content] of Object.entries(files)) {
    const nameBytes = encoder.encode(name);
    const dataBytes = encoder.encode(content);

    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true); // STORE
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lfh.set(nameBytes, 30);

    localParts.push(lfh, dataBytes);

    const cdh = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true); // STORE
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cdh.set(nameBytes, 46);
    cdParts.push(cdh);

    offset += lfh.length + dataBytes.length;
  }

  const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, Object.keys(files).length, true);
  ev.setUint16(10, Object.keys(files).length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + cdSize + eocd.length;
  const out = new Uint8Array(total);
  let cursor = 0;
  for (const p of [...localParts, ...cdParts, eocd]) {
    out.set(p, cursor);
    cursor += p.length;
  }
  return out.buffer;
}

describe('Ecosystem Interchange — Mermaid, BPMN 2.0 XML & Visio (.vsdx)', () => {
  it('round-trips Mermaid flowchart with External/Spine/Internal subgraphs, shapes, and probabilities', () => {
    const toBe = SAMPLE_MAPS[3];
    const mmd = buildMermaidFlowchart(toBe);

    expect(mmd).toContain('flowchart BT');
    expect(mmd).toContain('subgraph external["External Territory"]');
    expect(mmd).toContain('subgraph internal["Internal Territory"]');
    expect(mmd).toContain('subgraph spine["Meridian Spine"]');
    expect(mmd).toContain('Yes · 25%');

    const reparsed = parseMermaidFlowchart(mmd);
    expect(reparsed.flowDirection).toBe('bottom-to-top');
    expect(reparsed.nodes.length).toBe(toBe.nodes.length);
    expect(reparsed.edges.length).toBe(toBe.edges.length);
    expect(reparsed.nodes.some((n) => n.shape === 'decision' && n.lane === 'spine')).toBe(true);
    expect(reparsed.nodes.some((n) => n.shape === 'document' && n.lane === 'external')).toBe(true);
    expect(reparsed.edges.some((e) => e.probabilityPct === 25)).toBe(true);
  });

  it('exports valid OMG BPMN 2.0 XML with DI bounds and imports back preserving subtypes & probabilities', () => {
    const original = SAMPLE_MAPS[3];
    const xml = buildBpmnXml(original);

    expect(xml).toContain('<bpmn:definitions');
    expect(xml).toContain('<bpmn:startEvent');
    expect(xml).toContain('<bpmn:exclusiveGateway');
    expect(xml).toContain('<bpmn:serviceTask');
    expect(xml).toContain('<bpmn:dataObjectReference');
    expect(xml).toContain('<bpmndi:BPMNDiagram');

    const parsed = parseBpmnXml(xml);
    expect(parsed.nodes.length).toBe(original.nodes.length);
    expect(parsed.edges.length).toBe(original.edges.length);
    expect(parsed.nodes.find((n) => n.shape === 'decision')?.gatewayKind).toBe('xor');
    expect(parsed.nodes.some((n) => n.shape === 'action' && n.taskKind === 'service')).toBe(true);
    expect(parsed.edges.some((e) => e.probabilityPct === 25)).toBe(true);
  });

  it('parses a Visio .vsdx ZIP archive offline with zero third-party zip dependencies', async () => {
    const pageXml = `<?xml version="1.0" encoding="UTF-8"?>
<PageContents xmlns="http://schemas.microsoft.com/office/visio/2012/main">
  <Shapes>
    <Shape ID="1" NameU="Start/End">
      <Cell N="PinX" V="4.0" />
      <Cell N="PinY" V="8.0" />
      <Text>Customer Request</Text>
    </Shape>
    <Shape ID="2" NameU="Decision">
      <Cell N="PinX" V="4.0" />
      <Cell N="PinY" V="6.0" />
      <Text>Approved?</Text>
    </Shape>
    <Shape ID="3" NameU="Process">
      <Cell N="PinX" V="7.5" />
      <Cell N="PinY" V="4.0" />
      <Text>Internal Fulfilment</Text>
    </Shape>
    <Shape ID="10" NameU="Dynamic connector"><Text>Yes</Text></Shape>
    <Shape ID="11" NameU="Dynamic connector"><Text>Proceed</Text></Shape>
  </Shapes>
  <Connects>
    <Connect FromSheet="10" FromCell="BeginX" ToSheet="1" />
    <Connect FromSheet="10" FromCell="EndX" ToSheet="2" />
    <Connect FromSheet="11" FromCell="BeginX" ToSheet="2" />
    <Connect FromSheet="11" FromCell="EndX" ToSheet="3" />
  </Connects>
</PageContents>`;

    const zipBuf = buildMockZipBuffer({ 'visio/pages/page1.xml': pageXml });
    const map = await parseVsdxArrayBuffer(zipBuf, 'DispatchWorkflow.vsdx');

    expect(map.title).toBe('DispatchWorkflow');
    expect(map.nodes.length).toBe(3);
    expect(map.edges.length).toBe(2);
    expect(map.nodes.some((n) => n.shape === 'decision' && n.title === 'Approved?')).toBe(true);
    expect(map.nodes.some((n) => n.lane === 'internal' && n.title === 'Internal Fulfilment')).toBe(true);
    expect(map.edges[0].label).toBe('Yes');
  });
});
