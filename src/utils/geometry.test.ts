import { describe, expect, it } from 'vitest';
import { ProcessEdge, ProcessNode } from '../types/process';
import {
  buildPreDragNodesSnapshot,
  computeParallelEdgeOffsets,
  computeWorldBounds,
  computeZoomToFit,
  getNodeVisualBounds,
  inferLaneFromX,
  resolveEdgeGeometry,
  tidyNodesToSpine,
  VisualBounds,
} from './geometry';

describe('World bounds, drag undo snapshots & Meridian lane inference', () => {
  it('maintains default 4800x5200 stage bounds for compact maps', () => {
    const map = new Map<string, VisualBounds>([
      ['a', { left: -150, top: 80, centerX: 0, centerY: 118, width: 300, height: 76 }],
    ]);
    const bounds = computeWorldBounds(map);
    expect(bounds).toEqual({
      minX: -2400,
      maxX: 2400,
      minY: -1800,
      maxY: 3400,
      width: 4800,
      height: 5200,
    });
  });

  it('expands dynamically when stages extend far beyond default vertical or horizontal bounds', () => {
    const map = new Map<string, VisualBounds>([
      ['deep', { left: -3100, top: 6200, centerX: -2950, centerY: 6266, width: 300, height: 132 }],
    ]);
    const bounds = computeWorldBounds(map);
    expect(bounds.minX).toBeLessThanOrEqual(-4700);
    expect(bounds.maxY).toBeGreaterThanOrEqual(7900);
    expect(bounds.width).toBe(bounds.maxX - bounds.minX);
    expect(bounds.height).toBe(bounds.maxY - bounds.minY);
  });

  it('classifies External, Spine, and Internal lanes strictly from world X', () => {
    expect(inferLaneFromX(-120)).toBe('external');
    expect(inferLaneFromX(0)).toBe('spine');
    expect(inferLaneFromX(44)).toBe('spine');
    expect(inferLaneFromX(120)).toBe('internal');
  });

  it('restores exact pre-drag coordinates and lane on Undo snapshot construction', () => {
    const postDragNodes: ProcessNode[] = [
      {
        id: 'n1',
        shape: 'action',
        lane: 'external',
        x: -290,
        y: 410,
        width: 286,
        height: 132,
        stepCode: '01',
        title: 'Review Stage',
        description: '',
        owner: 'Ops',
        systems: [],
        duration: '15m',
        hasFriction: false,
        frictionSeverity: 'minor',
        frictionNote: '',
      },
    ];
    const snapshot = buildPreDragNodesSnapshot(postDragNodes, [
      { id: 'n1', x: 300, y: 220, lane: 'internal' },
    ]);
    expect(snapshot[0]).toMatchObject({ x: 300, y: 220, lane: 'internal' });
    // Non-mutating check on current nodes
    expect(postDragNodes[0]).toMatchObject({ x: -290, y: 410, lane: 'external' });
  });

  it('routes orthogonal edges around intermediate obstacle nodes without overlapping them', () => {
    const baseNode = (id: string, x: number, y: number): ProcessNode => ({
      id,
      shape: 'action',
      lane: inferLaneFromX(x),
      x,
      y,
      width: 280,
      height: 120,
      stepCode: id,
      title: id,
      description: '',
      owner: 'Ops',
      systems: [],
      duration: '15m',
      hasFriction: false,
      frictionSeverity: 'minor',
      frictionNote: '',
    });

    const src = baseNode('src', 300, 100);
    const mid = baseNode('mid', 300, 300);
    const tgt = baseNode('tgt', 300, 500);
    const range = { minY: 100, maxY: 620 };
    const srcB = getNodeVisualBounds(src, 'top-to-bottom', range);
    const midB = getNodeVisualBounds(mid, 'top-to-bottom', range);
    const tgtB = getNodeVisualBounds(tgt, 'top-to-bottom', range);

    const edge: ProcessEdge = {
      id: 'e1',
      sourceId: 'src',
      sourcePort: 'bottom',
      targetId: 'tgt',
      targetPort: 'top',
      portMode: 'auto',
      label: 'Skip',
      style: 'solid',
    };

    const geom = resolveEdgeGeometry(edge, src, srcB, tgtB, 'top-to-bottom', 'orthogonal', [midB]);
    // Midpoint corridor X must sit cleanly outside the intermediate obstacle's horizontal bounds [160..440]
    expect(geom.midpoint.x < midB.left || geom.midpoint.x > midB.left + midB.width).toBe(true);
  });

  it('solves cubic Bezier x = 0 Meridian crossing accurately for river edges', () => {
    const extNode: ProcessNode = {
      id: 'ext',
      shape: 'action',
      lane: 'external',
      x: -360,
      y: 100,
      width: 200,
      height: 100,
      stepCode: '01',
      title: 'Ext',
      description: '',
      owner: 'Client',
      systems: [],
      duration: '10m',
      hasFriction: false,
      frictionSeverity: 'minor',
      frictionNote: '',
    };
    const intNode: ProcessNode = {
      ...extNode,
      id: 'int',
      lane: 'internal',
      x: 180,
      y: 360,
    };
    const range = { minY: 100, maxY: 460 };
    const srcB = getNodeVisualBounds(extNode, 'top-to-bottom', range);
    const tgtB = getNodeVisualBounds(intNode, 'top-to-bottom', range);

    const edge: ProcessEdge = {
      id: 'e2',
      sourceId: 'ext',
      sourcePort: 'bottom',
      targetId: 'int',
      targetPort: 'top',
      portMode: 'auto',
      label: '',
      style: 'solid',
    };

    const geom = resolveEdgeGeometry(edge, extNode, srcB, tgtB, 'top-to-bottom', 'river', []);
    expect(geom.crossingPoint).not.toBeNull();
    expect(geom.crossingPoint!.x).toBe(0);
    // Asymmetric X (-360 vs +180) means crossing Y should differ meaningfully from naive midpoint Y
    expect(geom.crossingPoint!.y).toBeGreaterThan(srcB.top + srcB.height);
    expect(geom.crossingPoint!.y).toBeLessThan(tgtB.top);
    expect(Math.round(geom.crossingPoint!.y)).not.toBe(Math.round((srcB.top + srcB.height + tgtB.top) / 2));
  });

  it('detours orthogonal L-bend edges around intervening obstacles and separates parallel edges', () => {
    const mkNode = (
      id: string,
      shape: ProcessNode['shape'],
      x: number,
      y: number,
      width = 240,
      height = 80
    ): ProcessNode => ({
      id,
      shape,
      lane: inferLaneFromX(x),
      x,
      y,
      width,
      height,
      stepCode: id,
      title: id,
      description: '',
      owner: 'Ops',
      systems: [],
      duration: '15m',
      hasFriction: false,
      frictionSeverity: 'minor',
      frictionNote: '',
    });

    const gate = mkNode('gate', 'decision', 0, 100, 72, 72);
    const target = mkNode('target', 'action', 285, 320, 240, 80);
    // Obstacle sits directly across the horizontal-then-vertical L-corner (x=285, y=136)
    const blocker = mkNode('blocker', 'action', 285, 110, 240, 90);
    const range = { minY: 100, maxY: 400 };
    const gateB = getNodeVisualBounds(gate, 'top-to-bottom', range);
    const tgtB = getNodeVisualBounds(target, 'top-to-bottom', range);
    const blockerB = getNodeVisualBounds(blocker, 'top-to-bottom', range);

    const branchEdge: ProcessEdge = {
      id: 'e-branch',
      sourceId: 'gate',
      sourcePort: 'right',
      targetId: 'target',
      targetPort: 'top',
      portMode: 'manual',
      label: 'Yes',
      style: 'solid',
    };

    const detoured = resolveEdgeGeometry(
      branchEdge,
      gate,
      gateB,
      tgtB,
      'top-to-bottom',
      'orthogonal',
      [blockerB]
    );
    // Path must not drop horizontally straight through blocker's corner (285, 136)
    expect(detoured.pathD).not.toBe(
      `M ${detoured.start.x} ${detoured.start.y} L 285 ${detoured.start.y} L ${detoured.end.x} ${detoured.end.y}`
    );

    // Parallel / bidirectional edges between the same node pair get opposite offsets & distinct paths
    const eForward: ProcessEdge = {
      id: 'e-fwd',
      sourceId: 'gate',
      sourcePort: 'bottom',
      targetId: 'target',
      targetPort: 'top',
      portMode: 'auto',
      label: 'Submit',
      style: 'solid',
    };
    const eReturn: ProcessEdge = {
      id: 'e-rev',
      sourceId: 'target',
      sourcePort: 'top',
      targetId: 'gate',
      targetPort: 'bottom',
      portMode: 'auto',
      label: 'Rework',
      style: 'friction',
    };
    const offsets = computeParallelEdgeOffsets([eForward, eReturn]);
    expect(offsets.get('e-fwd')).toBe(-11);
    expect(offsets.get('e-rev')).toBe(11);

    const fwdGeom = resolveEdgeGeometry(
      eForward,
      gate,
      gateB,
      tgtB,
      'top-to-bottom',
      'orthogonal',
      [],
      offsets.get('e-fwd')
    );
    const revGeom = resolveEdgeGeometry(
      eReturn,
      target,
      tgtB,
      gateB,
      'top-to-bottom',
      'orthogonal',
      [],
      offsets.get('e-rev')
    );
    expect(fwdGeom.pathD).not.toBe(revGeom.pathD);
    expect(fwdGeom.midpoint.x).not.toBe(revGeom.midpoint.x);
  });

  it('orders nodes topologically along connected edges in tidyNodesToSpine while handling cycles', () => {
    const mk = (id: string, x: number, y: number, shape: ProcessNode['shape'] = 'action'): ProcessNode => ({
      id,
      shape,
      lane: inferLaneFromX(x),
      x,
      y,
      width: 280,
      height: 76,
      stepCode: id,
      title: id,
      description: '',
      owner: 'Ops',
      systems: [],
      duration: '10m',
      hasFriction: false,
      frictionSeverity: 'minor',
      frictionNote: '',
    });

    // Deliberately inverted Y coordinates: n1 is visually lower than n2 despite n1 -> n2 edge
    const nodes = [mk('n2', 260, 120), mk('n1', -260, 420), mk('n3', 260, 260)];
    const edges: ProcessEdge[] = [
      { id: 'e1', sourceId: 'n1', sourcePort: 'bottom', targetId: 'n2', targetPort: 'top', portMode: 'auto', label: '', style: 'solid' },
      { id: 'e2', sourceId: 'n2', sourcePort: 'bottom', targetId: 'n3', targetPort: 'top', portMode: 'auto', label: '', style: 'solid' },
      // Cycle rework edge back from n3 -> n2
      { id: 'e3', sourceId: 'n3', sourcePort: 'top', targetId: 'n2', targetPort: 'bottom', portMode: 'auto', label: 'Retry', style: 'friction' },
    ];

    const tidied = tidyNodesToSpine(nodes, edges);
    const byId = new Map(tidied.map((n) => [n.id, n]));
    expect(byId.get('n1')!.x).toBe(-285);
    expect(byId.get('n2')!.x).toBe(285);
    expect(byId.get('n1')!.y).toBeLessThan(byId.get('n2')!.y);
    expect(byId.get('n2')!.y).toBeLessThan(byId.get('n3')!.y);
  });

  it('centres the Meridian line (pan.x = 0) on Zoom to Fit even for asymmetric one-sided maps', () => {
    const empty = computeZoomToFit(new Map(), 1280, 744);
    expect(empty).toEqual({ zoom: 85, pan: { x: 0, y: 64 } });

    // Internal-only asymmetric map (like RMA Submission starter): Meridian must stay at pan.x = 0
    const internalOnly = new Map<string, VisualBounds>([
      ['start', { left: -34, top: -5, centerX: 0, centerY: 29, width: 68, height: 68 }],
      ['intake', { left: 15, top: 135, centerX: 163, centerY: 173, width: 296, height: 76 }],
      ['end', { left: -34, top: 280, centerX: 0, centerY: 314, width: 68, height: 68 }],
    ]);
    const fitOneSided = computeZoomToFit(internalOnly, 1280, 744);
    expect(fitOneSided.pan.x).toBe(0);
    expect(fitOneSided.zoom).toBe(100);

    // Far-right asymmetric branch scales symmetrically around x = 0 so it fits inside viewportWidth / 2
    const farRight = new Map<string, VisualBounds>([
      ['start', { left: -34, top: 50, centerX: 0, centerY: 84, width: 68, height: 68 }],
      ['far', { left: 452, top: 180, centerX: 600, centerY: 218, width: 296, height: 76 }],
    ]);
    const fitFarRight = computeZoomToFit(farRight, 1280, 744);
    expect(fitFarRight.pan.x).toBe(0);
    expect(748 * (fitFarRight.zoom / 100)).toBeLessThanOrEqual(1280 / 2);
  });
});
