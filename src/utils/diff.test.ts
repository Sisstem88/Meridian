import { describe, expect, it } from 'vitest';
import { SAMPLE_MAPS } from '../data/sampleMaps';
import { compareProcessMaps } from './diff';

describe('As-Is vs To-Be Scenario Diff Engine', () => {
  it('detects resolved friction and positive savings between PROC-01 As-Is and PROC-01-TOBE while ignoring x/y shifts', () => {
    const asIs = SAMPLE_MAPS[0];
    const toBe = SAMPLE_MAPS[3];
    expect(toBe.baselineMapId).toBe(asIs.id);

    // Clone To-Be with pure spatial repositioning (no semantic changes) vs moved version
    const shiftedAsIs = {
      ...asIs,
      nodes: asIs.nodes.map((n) => ({ ...n, x: n.x + 15, y: n.y + 40 })),
    };
    const pureShiftDiff = compareProcessMaps(asIs, shiftedAsIs);
    expect(pureShiftDiff.summary.changedCount).toBe(0);
    expect(pureShiftDiff.summary.addedCount).toBe(0);
    expect(pureShiftDiff.summary.removedCount).toBe(0);
    expect(pureShiftDiff.summary.leadMinutesDelta).toBe(0);

    const diff = compareProcessMaps(asIs, toBe);
    expect(diff.summary.resolvedFrictionCount).toBe(2);
    expect(diff.toBeStatusByNodeId.get('kyc-tobe-03')).toBe('resolved-friction');
    expect(diff.toBeStatusByNodeId.get('kyc-tobe-06')).toBe('resolved-friction');
    expect(diff.summary.leadMinutesDelta).toBeLessThan(0);
    expect(diff.summary.annualFrictionCostDeltaGbp).toBeLessThan(0);
  });

  it('tracks added and removed nodes accurately when matching via originNodeId and fallback title', () => {
    const base = SAMPLE_MAPS[1];
    const modified = {
      ...base,
      id: 'mod-1',
      baselineMapId: base.id,
      nodes: [
        ...base.nodes.slice(0, -1).map((n) => ({ ...n, id: `${n.id}-new`, originNodeId: n.id })),
        {
          ...base.nodes[1],
          id: 'brand-new-stage',
          stepCode: '99',
          title: 'Automated Rollback Guard',
          hasFriction: false,
        },
      ],
    };

    const diff = compareProcessMaps(base, modified);
    expect(diff.asIsStatusByNodeId.get(base.nodes[base.nodes.length - 1].id)).toBe('removed');
    expect(diff.toBeStatusByNodeId.get('brand-new-stage')).toBe('added');
    expect(diff.summary.removedCount).toBe(1);
    expect(diff.summary.addedCount).toBe(1);
  });
});
