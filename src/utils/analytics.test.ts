import { describe, expect, it } from 'vitest';
import { ProcessMap } from '../types/process';
import {
  analyseProcessMap,
  formatEdgePillLabel,
  resolveOutgoingBranchWeights,
} from './analytics';

function mkMap(overrides: Partial<ProcessMap> = {}): ProcessMap {
  return {
    id: 'm1',
    code: 'TST-01',
    title: 'Branch Test',
    category: 'Ops',
    description: '',
    flowDirection: 'top-to-bottom',
    monthlyVolume: 10,
    updatedAt: '2026-12-20T00:00:00.000Z',
    nodes: [],
    edges: [],
    ...overrides,
  };
}

describe('Branch-aware XOR / OR / AND & rework analytics', () => {
  it('weights mutually exclusive XOR branches by probabilityPct instead of summing 100% of every branch', () => {
    const map = mkMap({
      nodes: [
        {
          id: 'start',
          shape: 'terminal',
          lane: 'spine',
          x: 0,
          y: 0,
          width: 68,
          height: 68,
          stepCode: 'A',
          title: 'Start',
          description: '',
          owner: 'System',
          systems: [],
          duration: 'Trigger',
          hasFriction: false,
          frictionSeverity: 'minor',
          frictionNote: '',
        },
        {
          id: 'gate',
          shape: 'decision',
          gatewayKind: 'xor',
          lane: 'spine',
          x: 0,
          y: 100,
          width: 72,
          height: 72,
          stepCode: '01',
          title: 'Route?',
          description: '',
          owner: 'Gate',
          systems: [],
          duration: '0m',
          touchMinutes: 0,
          waitMinutes: 0,
          hourlyRateGbp: 0,
          hasFriction: false,
          frictionSeverity: 'minor',
          frictionNote: '',
        },
        {
          id: 'fast',
          shape: 'action',
          lane: 'internal',
          x: 285,
          y: 220,
          width: 280,
          height: 76,
          stepCode: '02',
          title: 'Fast Path',
          description: '',
          owner: 'Ops',
          systems: ['CRM'],
          duration: '60m',
          touchMinutes: 60,
          waitMinutes: 0,
          hourlyRateGbp: 60,
          hasFriction: false,
          frictionSeverity: 'minor',
          frictionNote: '',
        },
        {
          id: 'slow',
          shape: 'action',
          lane: 'external',
          x: -285,
          y: 240,
          width: 280,
          height: 76,
          stepCode: '03',
          title: 'Slow Path',
          description: '',
          owner: 'Client',
          systems: ['Portal'],
          duration: '500m',
          touchMinutes: 120,
          waitMinutes: 400,
          hourlyRateGbp: 60,
          hasFriction: false,
          frictionSeverity: 'minor',
          frictionNote: '',
        },
      ],
      edges: [
        { id: 'e1', sourceId: 'start', sourcePort: 'bottom', targetId: 'gate', targetPort: 'top', portMode: 'auto', label: '', style: 'solid' },
        { id: 'e2', sourceId: 'gate', sourcePort: 'right', targetId: 'fast', targetPort: 'top', portMode: 'auto', label: 'Standard', probabilityPct: 80, style: 'default' },
        { id: 'e3', sourceId: 'gate', sourcePort: 'left', targetId: 'slow', targetPort: 'top', portMode: 'auto', label: 'Escalate', style: 'message' },
      ],
    });

    const weights = resolveOutgoingBranchWeights(map.nodes, map.edges);
    expect(weights.get('e2')).toBeCloseTo(0.8);
    // Unset sibling edge automatically claims remaining 20%
    expect(weights.get('e3')).toBeCloseTo(0.2);

    const res = analyseProcessMap(map);
    // Expected touch = 0.8*60 + 0.2*120 = 48 + 24 = 72m
    // Expected wait  = 0.2*400 = 80m -> Total Lead = 152m (instead of 580m linear sum)
    expect(Math.round(res.totalTouchMinutes)).toBe(72);
    expect(Math.round(res.totalWaitMinutes)).toBe(80);
    expect(Math.round(res.totalLeadMinutes)).toBe(152);
    // Expected single-run cost = £60*(72/60) = £72
    expect(Math.round(res.singleRunCostGbp)).toBe(72);

    expect(formatEdgePillLabel(map.edges[2], map.nodes[1], weights.get('e3')!)).toBe('Escalate · 20%');
  });

  it('uses critical-path max for parallel AND branch Lead Time while summing parallel staff costs', () => {
    const map = mkMap({
      nodes: [
        {
          id: 'gate',
          shape: 'decision',
          gatewayKind: 'and',
          lane: 'spine',
          x: 0,
          y: 100,
          width: 72,
          height: 72,
          stepCode: '01',
          title: 'Parallel Split',
          description: '',
          owner: 'Gate',
          systems: [],
          duration: '0m',
          touchMinutes: 0,
          waitMinutes: 0,
          hourlyRateGbp: 0,
          hasFriction: false,
          frictionSeverity: 'minor',
          frictionNote: '',
        },
        {
          id: 'b1',
          shape: 'action',
          lane: 'internal',
          x: 285,
          y: 220,
          width: 280,
          height: 76,
          stepCode: '02',
          title: 'Legal Review',
          description: '',
          owner: 'Legal',
          systems: [],
          duration: '60m',
          touchMinutes: 60,
          waitMinutes: 60,
          hourlyRateGbp: 100,
          hasFriction: false,
          frictionSeverity: 'minor',
          frictionNote: '',
        },
        {
          id: 'b2',
          shape: 'action',
          lane: 'external',
          x: -285,
          y: 240,
          width: 280,
          height: 76,
          stepCode: '03',
          title: 'Background Audit',
          description: '',
          owner: 'Vendor',
          systems: [],
          duration: '300m',
          touchMinutes: 120,
          waitMinutes: 180,
          hourlyRateGbp: 50,
          hasFriction: false,
          frictionSeverity: 'minor',
          frictionNote: '',
        },
        {
          id: 'done',
          shape: 'action',
          lane: 'spine',
          x: 0,
          y: 380,
          width: 280,
          height: 76,
          stepCode: '04',
          title: 'Consolidate',
          description: '',
          owner: 'Ops',
          systems: [],
          duration: '30m',
          touchMinutes: 30,
          waitMinutes: 0,
          hourlyRateGbp: 60,
          hasFriction: false,
          frictionSeverity: 'minor',
          frictionNote: '',
        },
      ],
      edges: [
        { id: 'ea1', sourceId: 'gate', sourcePort: 'right', targetId: 'b1', targetPort: 'top', portMode: 'auto', label: '', style: 'solid' },
        { id: 'ea2', sourceId: 'gate', sourcePort: 'left', targetId: 'b2', targetPort: 'top', portMode: 'auto', label: '', style: 'solid' },
        { id: 'ea3', sourceId: 'b1', sourcePort: 'bottom', targetId: 'done', targetPort: 'top', portMode: 'auto', label: '', style: 'solid' },
        { id: 'ea4', sourceId: 'b2', sourcePort: 'bottom', targetId: 'done', targetPort: 'top', portMode: 'auto', label: '', style: 'solid' },
      ],
    });

    const res = analyseProcessMap(map);
    // Critical path is b2 (120 touch + 180 wait = 300m) + done (30m) = 330m (NOT 120 + 300 + 30 = 450m)
    expect(Math.round(res.totalLeadMinutes)).toBe(330);
    // Both parallel branches execute so GBP cost sums: £100*(60/60) + £50*(120/60) + £60*(30/60) = 100 + 100 + 30 = £230
    expect(Math.round(res.singleRunCostGbp)).toBe(230);
  });

  it('bounds backward rework loop edges safely without infinite cycles', () => {
    const map = mkMap({
      nodes: [
        {
          id: 'step',
          shape: 'action',
          lane: 'internal',
          x: 285,
          y: 100,
          width: 280,
          height: 76,
          stepCode: '01',
          title: 'Draft',
          description: '',
          owner: 'Ops',
          systems: [],
          duration: '60m',
          touchMinutes: 60,
          waitMinutes: 0,
          hourlyRateGbp: 60,
          hasFriction: false,
          frictionSeverity: 'minor',
          frictionNote: '',
        },
        {
          id: 'check',
          shape: 'decision',
          gatewayKind: 'xor',
          lane: 'spine',
          x: 0,
          y: 220,
          width: 72,
          height: 72,
          stepCode: '02',
          title: 'Pass?',
          description: '',
          owner: 'QA',
          systems: [],
          duration: '0m',
          touchMinutes: 0,
          waitMinutes: 0,
          hourlyRateGbp: 0,
          hasFriction: false,
          frictionSeverity: 'minor',
          frictionNote: '',
        },
      ],
      edges: [
        { id: 'ef', sourceId: 'step', sourcePort: 'bottom', targetId: 'check', targetPort: 'top', portMode: 'auto', label: '', style: 'solid' },
        { id: 'eb', sourceId: 'check', sourcePort: 'right', targetId: 'step', targetPort: 'bottom', portMode: 'auto', label: 'Retry', probabilityPct: 25, style: 'friction' },
      ],
    });

    const res = analyseProcessMap(map);
    expect(res.perNode.get('step')?.executionWeight).toBeCloseTo(1.25);
    expect(Math.round(res.totalLeadMinutes)).toBe(75);
  });

  it('rolls up nested subprocess time, cost, boundary crossings, and territory flags with branch weighting and cycle protection', () => {
    const childMap = mkMap({
      id: 'sub-1',
      code: 'SUB-01',
      title: 'KYC Sub-Flow',
      monthlyVolume: 999, // ignored during parent rollup
      nodes: [
        {
          id: 'c-ext',
          shape: 'action',
          lane: 'external',
          x: -285,
          y: 100,
          width: 280,
          height: 76,
          stepCode: '01',
          title: 'Client Upload',
          description: '',
          owner: 'Client',
          systems: ['Portal'],
          duration: '30m',
          touchMinutes: 30,
          waitMinutes: 60,
          hourlyRateGbp: 40,
          hasFriction: true,
          frictionSeverity: 'moderate',
          frictionNote: 'Manual upload',
        },
        {
          id: 'c-int',
          shape: 'action',
          lane: 'internal',
          x: 285,
          y: 220,
          width: 280,
          height: 76,
          stepCode: '02',
          title: 'Analyst Review',
          description: '',
          owner: 'Ops',
          systems: ['CRM'],
          duration: '60m',
          touchMinutes: 60,
          waitMinutes: 0,
          hourlyRateGbp: 80,
          hasFriction: false,
          frictionSeverity: 'minor',
          frictionNote: '',
        },
      ],
      edges: [
        {
          id: 'ce1',
          sourceId: 'c-ext',
          sourcePort: 'bottom',
          targetId: 'c-int',
          targetPort: 'top',
          portMode: 'auto',
          label: '',
          style: 'solid',
        },
      ],
    });

    const parentMap = mkMap({
      id: 'parent-1',
      monthlyVolume: 10,
      nodes: [
        {
          id: 'p-gate',
          shape: 'decision',
          gatewayKind: 'xor',
          lane: 'spine',
          x: 0,
          y: 60,
          width: 72,
          height: 72,
          stepCode: '01',
          title: 'Needs KYC?',
          description: '',
          owner: 'Gate',
          systems: [],
          duration: '0m',
          touchMinutes: 0,
          waitMinutes: 0,
          hourlyRateGbp: 0,
          hasFriction: false,
          frictionSeverity: 'minor',
          frictionNote: '',
        },
        {
          id: 'p-sub',
          shape: 'subprocess',
          subProcessMapId: 'sub-1',
          lane: 'internal',
          x: 285,
          y: 180,
          width: 304,
          height: 84,
          stepCode: '02',
          title: 'Run KYC',
          description: '',
          owner: 'Ops',
          systems: [],
          duration: '',
          hasFriction: false,
          frictionSeverity: 'minor',
          frictionNote: '',
        },
      ],
      edges: [
        {
          id: 'pe1',
          sourceId: 'p-gate',
          sourcePort: 'right',
          targetId: 'p-sub',
          targetPort: 'top',
          portMode: 'auto',
          label: 'Yes',
          probabilityPct: 50,
          style: 'solid',
        },
      ],
    });

    const res = analyseProcessMap(parentMap, [parentMap, childMap]);
    const subMetric = res.perNode.get('p-sub');
    expect(subMetric?.subProcess?.hasExternal).toBe(true);
    expect(subMetric?.subProcess?.hasInternal).toBe(true);
    expect(subMetric?.subProcess?.stepCount).toBe(2);
    // Child single run: 30m*@£40=£20 + 60m*@£80=£80 => £100/run; 50% branch reach => £50/run, 45m touch, 30m wait
    expect(Math.round(res.singleRunCostGbp)).toBe(50);
    expect(Math.round(res.totalTouchMinutes)).toBe(45);
    expect(Math.round(res.totalWaitMinutes)).toBe(30);
    // Annual cost uses parent volume (10/mo * 12 = 120 runs * £50 = £6000), ignoring child's 999/mo
    expect(Math.round(res.annualCostGbp)).toBe(6000);
    // Boundary crossings: 1 on parent (spine->internal) + 1 inside child (external->internal) = 2
    expect(res.boundaryCrossings).toBe(2);
    expect(res.subProcessBoundaryCrossings).toBe(1);
    expect(res.frictionCount).toBe(1);

    // Cycle safety: self-referential link does not infinite-loop
    const cyclicChild: typeof childMap = {
      ...childMap,
      nodes: [
        ...childMap.nodes,
        {
          id: 'c-loop',
          shape: 'subprocess',
          subProcessMapId: 'parent-1',
          lane: 'spine',
          x: 0,
          y: 340,
          width: 304,
          height: 84,
          stepCode: '03',
          title: 'Cycle Back',
          description: '',
          owner: 'Ops',
          systems: [],
          duration: '',
          hasFriction: false,
          frictionSeverity: 'minor',
          frictionNote: '',
        },
      ],
    };
    const cyclicRes = analyseProcessMap(parentMap, [parentMap, cyclicChild]);
    expect(cyclicRes.perNode.get('p-sub')?.subProcess?.childAnalytics?.perNode.get('c-loop')?.subProcess?.isCycle).toBe(true);
  });
});
