import { describe, expect, it } from 'vitest';
import { SAMPLE_MAPS } from '../data/sampleMaps';
import { ProcessMap } from '../types/process';
import {
  buildSubProcessHierarchy,
  createStarterSubProcessMap,
  getAvailableSubProcessTargets,
  wouldCreateSubProcessCycle,
} from './subprocess';

describe('Sub-process hierarchy, starter scaffolding & cycle detection', () => {
  it('scaffolds a starter child map matching parent flow direction and unique SUB-XX code', () => {
    const parent = SAMPLE_MAPS[0];
    const sub1 = createStarterSubProcessMap(parent, SAMPLE_MAPS, 'KYC Verification');
    expect(sub1.code).toBe('SUB-01');
    expect(sub1.flowDirection).toBe(parent.flowDirection);
    expect(sub1.nodes).toHaveLength(3);
    expect(sub1.edges).toHaveLength(2);

    const sub2 = createStarterSubProcessMap(parent, [...SAMPLE_MAPS, sub1], 'Payment Check');
    expect(sub2.code).toBe('SUB-02');
  });

  it('prevents direct and transitive sub-process cycles and builds Vault parent-child tree', () => {
    const base = SAMPLE_MAPS[0];
    const mapA: ProcessMap = {
      ...base,
      id: 'map-a',
      code: 'A',
      nodes: [
        {
          ...base.nodes[1],
          id: 'a-sub',
          shape: 'subprocess',
          subProcessMapId: 'map-b',
        },
      ],
      edges: [],
    };
    const mapB: ProcessMap = {
      ...base,
      id: 'map-b',
      code: 'B',
      nodes: [
        {
          ...base.nodes[1],
          id: 'b-sub',
          shape: 'subprocess',
          subProcessMapId: 'map-c',
        },
      ],
      edges: [],
    };
    const mapC: ProcessMap = {
      ...base,
      id: 'map-c',
      code: 'C',
      nodes: [],
      edges: [],
    };

    const workspace = [mapA, mapB, mapC];
    expect(wouldCreateSubProcessCycle('map-c', 'map-a', workspace)).toBe(true);
    expect(wouldCreateSubProcessCycle('map-c', 'map-b', workspace)).toBe(true);
    expect(wouldCreateSubProcessCycle('map-c', 'map-c', workspace)).toBe(true);
    expect(wouldCreateSubProcessCycle('map-a', 'map-c', workspace)).toBe(false);

    const targetsForC = getAvailableSubProcessTargets('map-c', workspace).map((m) => m.id);
    expect(targetsForC).toEqual([]);

    const hierarchy = buildSubProcessHierarchy(workspace);
    expect(hierarchy.rootMapIds).toEqual(['map-a']);
    expect(hierarchy.childrenByParentId.get('map-a')).toEqual(['map-b']);
    expect(hierarchy.childrenByParentId.get('map-b')).toEqual(['map-c']);
    expect(hierarchy.parentsByChildId.get('map-c')).toEqual(['map-b']);
  });
});
