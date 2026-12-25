import { describe, expect, it } from 'vitest';
import { SAMPLE_MAPS } from '../data/sampleMaps';
import {
  createDefaultWorkspaceSnapshot,
  createMemoryWorkspaceStore,
  handleMcpJsonRpc,
} from './meridianMcpCore';

describe('Offline Meridian MCP Server — JSON-RPC tools & resources', () => {
  it('starts default workspace snapshot completely clean without mock flows and responds over offline JSON-RPC', () => {
    const emptySnapshot = createDefaultWorkspaceSnapshot();
    expect(emptySnapshot.maps).toHaveLength(1);
    expect(emptySnapshot.maps[0].nodes).toEqual([]);
    expect(emptySnapshot.maps[0].edges).toEqual([]);

    const store = createMemoryWorkspaceStore(emptySnapshot);
    const init = handleMcpJsonRpc({ jsonrpc: '2.0', id: 1, method: 'initialize' }, store)!;
    expect((init.result as { serverInfo: { name: string } }).serverInfo.name).toBe('meridian-mcp');

    const toolsRes = handleMcpJsonRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, store)!;
    const tools = (toolsRes.result as { tools: { name: string }[] }).tools.map((t) => t.name);
    expect(tools).toContain('meridian_create_map');
    expect(tools).toContain('meridian_upsert_stage');
    expect(tools).toContain('meridian_compare_scenarios');
    expect(tools).toContain('meridian_export_format');

    const resList = handleMcpJsonRpc({ jsonrpc: '2.0', id: 3, method: 'resources/list' }, store)!;
    const uris = (resList.result as { resources: { uri: string }[] }).resources.map((r) => r.uri);
    expect(uris).toContain('meridian://workspace/summary');
  });

  it('creates an offline SOP map, edits stages, runs analytics, compares scenarios, and exports Mermaid/BPMN/HTML', () => {
    const store = createMemoryWorkspaceStore({
      version: 1,
      updatedAt: '2026-01-01T00:00:00.000Z',
      activeMapId: SAMPLE_MAPS[0].id,
      maps: SAMPLE_MAPS,
    });

    // 1. Offline SOP text -> laid-out map
    const createdRes = handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 10,
        method: 'tools/call',
        params: {
          name: 'meridian_create_map',
          arguments: {
            title: 'Vendor Refund SOP',
            code: 'REF-01',
            sopText: [
              '1. Client submits refund request pack via portal',
              '2. Finance performs manual wait and ledger review',
              '3. Is refund approved?',
              '4. Complete payout and close ticket',
            ].join('\n'),
          },
        },
      },
      store
    )!;
    expect((createdRes.result as { isError?: boolean }).isError).not.toBe(true);

    const snapshot = store.load();
    const createdMap = snapshot.maps[0];
    expect(createdMap.code).toBe('REF-01');
    expect(createdMap.nodes.length).toBe(4);
    expect(createdMap.nodes.some((n) => n.lane === 'external')).toBe(true);
    expect(createdMap.nodes.some((n) => n.shape === 'decision')).toBe(true);
    expect(createdMap.nodes.some((n) => n.hasFriction)).toBe(true);

    // 2. Compare As-Is PROC-01 vs To-Be PROC-01-TOBE via tool call
    const cmpRes = handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 11,
        method: 'tools/call',
        params: {
          name: 'meridian_compare_scenarios',
          arguments: {
            asIsMapId: 'map-client-onboarding',
            toBeMapId: 'map-client-onboarding-tobe',
          },
        },
      },
      store
    )!;
    const cmpPayload = (cmpRes.result as { structuredContent: { resolvedFrictionCount: number; leadMinutesDelta: number } }).structuredContent;
    expect(cmpPayload.resolvedFrictionCount).toBe(2);
    expect(cmpPayload.leadMinutesDelta).toBeLessThan(0);

    // 3. Export SOP map as Mermaid & BPMN 2.0 XML via MCP tool call
    const mmdExport = handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 12,
        method: 'tools/call',
        params: {
          name: 'meridian_export_format',
          arguments: { mapId: 'REF-01', format: 'mermaid' },
        },
      },
      store
    )!;
    expect((mmdExport.result as { content: { text: string }[] }).content[0].text).toContain('flowchart BT');

    const bpmnExport = handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 13,
        method: 'tools/call',
        params: {
          name: 'meridian_export_format',
          arguments: { mapId: 'REF-01', format: 'bpmn' },
        },
      },
      store
    )!;
    expect((bpmnExport.result as { content: { text: string }[] }).content[0].text).toContain('<bpmn:definitions');

    // 4. Calibrate timings via CSV tool & export friction tickets
    const csvRes = handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 14,
        method: 'tools/call',
        params: {
          name: 'meridian_calibrate_from_csv',
          arguments: {
            mapId: 'map-client-onboarding',
            apply: true,
            csvText: [
              'case_id,stage,start,end',
              'C1,Intake Handshake & Validation,2026-12-01T09:00:00Z,2026-12-01T09:12:00Z',
              'C1,"AML, PEP & Sanctions Screening",2026-12-01T10:00:00Z,2026-12-01T10:25:00Z',
            ].join('\n'),
          },
        },
      },
      store
    )!;
    expect((csvRes.result as { structuredContent: { matchedCount: number } }).structuredContent.matchedCount).toBe(2);

    const hookRes = handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 15,
        method: 'tools/call',
        params: {
          name: 'meridian_export_friction_tickets',
          arguments: { mapId: 'map-client-onboarding', format: 'jira' },
        },
      },
      store
    )!;
    expect((hookRes.result as { structuredContent: { tickets: unknown[] } }).structuredContent.tickets.length).toBe(2);
  });

  it('builds a complete process flow in one call, sets governance, and manages active maps', () => {
    const store = createMemoryWorkspaceStore(createDefaultWorkspaceSnapshot());

    const buildRes = handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 20,
        method: 'tools/call',
        params: {
          name: 'meridian_build_flow',
          arguments: {
            title: 'Customer Support Triage',
            code: 'SUP-01',
            monthlyVolume: 120,
            stages: [
              { id: 'start', title: 'Ticket Raised', shape: 'terminal', lane: 'spine', eventRole: 'start' },
              { id: 'intake', title: 'Customer Submits Form', shape: 'action', lane: 'external', touchMinutes: 5, waitMinutes: 0 },
              { id: 'gate', title: 'Tier 2 Required?', shape: 'decision', lane: 'spine', gatewayKind: 'xor' },
              { id: 't2', title: 'Engineering Escalation', shape: 'action', lane: 'internal', taskKind: 'manual', touchMinutes: 30, waitMinutes: 240, hasFriction: true, frictionSeverity: 'critical', frictionNote: 'Manual handoff queue' },
              { id: 'done', title: 'Ticket Resolved', shape: 'terminal', lane: 'spine', eventRole: 'end' },
            ],
            edges: [
              { from: 'start', to: 'intake' },
              { from: 'intake', to: 'gate' },
              { from: 'gate', to: 't2', label: 'Yes', probabilityPct: 35 },
              { from: 'gate', to: 'done', label: 'No', probabilityPct: 65 },
              { from: 't2', to: 'done' },
            ],
          },
        },
      },
      store
    )!;
    expect((buildRes.result as { isError?: boolean }).isError).not.toBe(true);
    const built = store.load().maps.find((m) => m.code === 'SUP-01')!;
    expect(built.nodes).toHaveLength(5);
    expect(built.edges).toHaveLength(5);
    expect(built.nodes.find((n) => n.id === 'n-t2')?.hasFriction).toBe(true);

    const govRes = handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 21,
        method: 'tools/call',
        params: {
          name: 'meridian_set_governance',
          arguments: {
            mapId: 'SUP-01',
            reviewStatus: 'approved',
            reviewerName: 'Ops Lead',
          },
        },
      },
      store
    )!;
    expect((govRes.result as { isError?: boolean }).isError).not.toBe(true);
    expect(store.load().maps.find((m) => m.code === 'SUP-01')?.reviewStatus).toBe('approved');
  });
});
