import { describe, expect, it } from 'vitest';
import { SAMPLE_MAPS } from '../data/sampleMaps';
import {
  buildBpmnXml,
  buildMermaidFlowchart,
  parseBpmnXml,
  parseMermaidFlowchart,
  parseVsdxArrayBuffer,
} from './interchange';
import { SUBPROCESS_NODE_DIMENSIONS } from './subprocess';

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

  it('exports and re-imports subprocess Call Activities as <bpmn:callActivity>', () => {
    const base = SAMPLE_MAPS[0];
    const mapWithSub = {
      ...base,
      nodes: [
        ...base.nodes,
        {
          id: 'sub-node-1',
          shape: 'subprocess' as const,
          subProcessMapId: 'sub-target-99',
          lane: 'internal' as const,
          x: 285,
          y: 980,
          width: 304,
          height: 84,
          stepCode: '08',
          title: 'Vendor Security Review',
          description: '',
          owner: 'Security',
          systems: [],
          duration: '',
          hasFriction: false,
          frictionSeverity: 'minor' as const,
          frictionNote: '',
        },
      ],
    };

    const xml = buildBpmnXml(mapWithSub);
    expect(xml).toContain('<bpmn:callActivity');
    expect(xml).toContain('calledElement="sub-target-99"');

    const parsed = parseBpmnXml(xml);
    const subNode = parsed.nodes.find((n) => n.id === 'sub-node-1');
    expect(subNode?.shape).toBe('subprocess');
    expect(subNode?.subProcessMapId).toBe('sub-target-99');
  });

  it('bundles recursive child sub-processes in BPMN XML with cycle safety while keeping root process first', () => {
    const rootBase = SAMPLE_MAPS[0];
    const childBase = SAMPLE_MAPS[1];
    const grandChildBase = SAMPLE_MAPS[2];

    const rootMap = {
      ...rootBase,
      id: 'root-map',
      code: 'ROOT-01',
      title: 'Root Onboarding Flow',
      nodes: [
        ...rootBase.nodes,
        {
          id: 'root-sub-1',
          shape: 'subprocess' as const,
          subProcessMapId: 'child-map',
          lane: 'spine' as const,
          x: 0,
          y: 980,
          ...SUBPROCESS_NODE_DIMENSIONS,
          stepCode: '09',
          title: 'Nested Screening',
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

    const childMap = {
      ...childBase,
      id: 'child-map',
      code: 'SUB-01',
      title: 'Screening Sub-Process',
      nodes: [
        ...childBase.nodes,
        {
          id: 'child-sub-1',
          shape: 'subprocess' as const,
          subProcessMapId: 'grandchild-map',
          lane: 'internal' as const,
          x: 285,
          y: 620,
          ...SUBPROCESS_NODE_DIMENSIONS,
          stepCode: '05',
          title: 'Deep Sanction Check',
          description: '',
          owner: 'Risk',
          systems: [],
          duration: '',
          hasFriction: false,
          frictionSeverity: 'minor' as const,
          frictionNote: '',
        },
      ],
    };

    // Introduce intentional cycles back to root-map and child-map
    const grandChildMap = {
      ...grandChildBase,
      id: 'grandchild-map',
      code: 'SUB-02',
      title: 'Sanction Check Detail',
      nodes: [
        ...grandChildBase.nodes,
        {
          id: 'gc-cycle-root',
          shape: 'subprocess' as const,
          subProcessMapId: 'root-map',
          lane: 'spine' as const,
          x: 0,
          y: 700,
          ...SUBPROCESS_NODE_DIMENSIONS,
          stepCode: '06',
          title: 'Cycle Back To Root',
          description: '',
          owner: 'Risk',
          systems: [],
          duration: '',
          hasFriction: false,
          frictionSeverity: 'minor' as const,
          frictionNote: '',
        },
        {
          id: 'gc-cycle-child',
          shape: 'subprocess' as const,
          subProcessMapId: 'child-map',
          lane: 'spine' as const,
          x: 0,
          y: 800,
          ...SUBPROCESS_NODE_DIMENSIONS,
          stepCode: '07',
          title: 'Cycle Back To Child',
          description: '',
          owner: 'Risk',
          systems: [],
          duration: '',
          hasFriction: false,
          frictionSeverity: 'minor' as const,
          frictionNote: '',
        },
      ],
    };

    const xml = buildBpmnXml(rootMap, [rootMap, childMap, grandChildMap]);
    const processMatches = xml.match(/<bpmn:process\b/g) ?? [];
    expect(processMatches.length).toBe(3);

    // Root process must remain first so parseBpmnXml extracts the primary workflow
    const firstProcessIdx = xml.indexOf('meridian:mapId="root-map"');
    const secondProcessIdx = xml.indexOf('meridian:mapId="child-map"');
    const thirdProcessIdx = xml.indexOf('meridian:mapId="grandchild-map"');
    expect(firstProcessIdx).toBeGreaterThan(-1);
    expect(secondProcessIdx).toBeGreaterThan(firstProcessIdx);
    expect(thirdProcessIdx).toBeGreaterThan(secondProcessIdx);

    const parsed = parseBpmnXml(xml);
    expect(parsed.title).toBe('Root Onboarding Flow');
    expect(parsed.nodes.length).toBe(rootMap.nodes.length);
    expect(parsed.edges.length).toBe(rootMap.edges.length);
    expect(parsed.nodes.find((n) => n.id === 'root-sub-1')?.subProcessMapId).toBe('child-map');
  });

  it('round-trips Mermaid subroutine [[...]] syntax for subprocess nodes', () => {
    const base = SAMPLE_MAPS[0];
    const childMap = {
      ...SAMPLE_MAPS[1],
      id: 'sub-mmd-1',
      code: 'SUB-07',
      title: 'KYC Document Verification',
    };
    const mapWithSub = {
      ...base,
      nodes: [
        ...base.nodes,
        {
          id: 'sub-stage-7',
          shape: 'subprocess' as const,
          subProcessMapId: childMap.id,
          lane: 'spine' as const,
          x: 0,
          y: 980,
          ...SUBPROCESS_NODE_DIMENSIONS,
          stepCode: '08',
          title: 'KYC Verification Call',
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

    const mmd = buildMermaidFlowchart(mapWithSub, [mapWithSub, childMap]);
    expect(mmd).toContain('sub-stage-7[["KYC Verification Call"]]');
    expect(mmd).toContain('SUB-07 - KYC Document Verification');

    const reparsed = parseMermaidFlowchart(mmd);
    const reparsedSub = reparsed.nodes.find((n) => n.id === 'sub-stage-7');
    expect(reparsedSub?.shape).toBe('subprocess');
    expect(reparsedSub?.title).toBe('KYC Verification Call');
    expect(reparsedSub?.width).toBe(SUBPROCESS_NODE_DIMENSIONS.width);
    expect(reparsedSub?.height).toBe(SUBPROCESS_NODE_DIMENSIONS.height);
  });
});
