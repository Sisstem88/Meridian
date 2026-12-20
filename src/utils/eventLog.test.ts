import { describe, expect, it } from 'vitest';
import { SAMPLE_MAPS } from '../data/sampleMaps';
import {
  applyCalibratedTimingsToMap,
  buildSampleEventLogCsv,
  calibrateMapFromEventLogCsv,
} from './eventLog';

describe('CSV Event-Log Timing Calibration', () => {
  it('computes accurate median and mean Touch & Wait minutes across chronological cases', () => {
    const map = SAMPLE_MAPS[0];
    const csv = [
      'case_id,stage,start,end',
      // Case 1: Intake 09:00-09:10 (10m touch), AML 09:40-10:10 (30m wait, 30m touch)
      'C1,Intake Handshake & Validation,2026-12-01T09:00:00Z,2026-12-01T09:10:00Z',
      'C1,"AML, PEP & Sanctions Screening",2026-12-01T09:40:00Z,2026-12-01T10:10:00Z',
      // Case 2: Intake 10:00-10:20 (20m touch), AML 11:10-12:00 (50m wait, 50m touch)
      'C2,Intake Handshake & Validation,2026-12-01T10:00:00Z,2026-12-01T10:20:00Z',
      'C2,"AML, PEP & Sanctions Screening",2026-12-01T11:10:00Z,2026-12-01T12:00:00Z',
      // Case 3: Intake 14:00-14:30 (30m touch), AML 16:00-17:30 (90m wait, 90m touch)
      'C3,Intake Handshake & Validation,2026-12-03T14:00:00Z,2026-12-03T14:30:00Z',
      'C3,"AML, PEP & Sanctions Screening",2026-12-03T16:00:00Z,2026-12-03T17:30:00Z',
    ].join('\n');

    const res = calibrateMapFromEventLogCsv(csv, map);
    expect(res.caseCount).toBe(3);
    expect(res.validRows).toBe(6);

    const intake = res.stages.find((s) => s.matchedNodeId === 'kyc-02')!;
    expect(intake.medianTouchMinutes).toBe(20);
    expect(intake.meanTouchMinutes).toBe(20);

    const aml = res.stages.find((s) => s.matchedNodeId === 'kyc-03')!;
    expect(aml.medianTouchMinutes).toBe(50);
    expect(aml.medianWaitMinutes).toBe(50);
    expect(Math.round(aml.meanWaitMinutes)).toBe(57);

    const calibrated = applyCalibratedTimingsToMap(map, [
      { nodeId: 'kyc-03', touchMinutes: aml.medianTouchMinutes, waitMinutes: aml.medianWaitMinutes },
    ]);
    const updatedAml = calibrated.nodes.find((n) => n.id === 'kyc-03')!;
    expect(updatedAml.touchMinutes).toBe(50);
    expect(updatedAml.waitMinutes).toBe(50);
    expect(updatedAml.duration).toBe('100m (CSV)');
  });

  it('generates a parseable sample CSV matching the active map stages', () => {
    const map = SAMPLE_MAPS[0];
    const sampleCsv = buildSampleEventLogCsv(map);
    const parsed = calibrateMapFromEventLogCsv(sampleCsv, map);
    expect(parsed.caseCount).toBe(3);
    expect(parsed.stages.some((s) => s.matchedNodeId !== null)).toBe(true);
  });
});
