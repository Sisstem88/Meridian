import { describe, expect, it } from 'vitest';
import { SAMPLE_MAPS } from '../data/sampleMaps';
import { buildAllFrictionTickets, dispatchFrictionWebhook } from './issueHooks';

describe('Friction Action & Ticket Hooks', () => {
  it('builds structured Jira, Linear, Markdown, and Webhook payloads for every flagged friction stage', () => {
    const map = SAMPLE_MAPS[0];
    const tickets = buildAllFrictionTickets(map);

    expect(tickets.length).toBe(2);
    const critical = tickets.find((t) => t.nodeId === 'kyc-03')!;
    expect(critical.priorityLabel).toBe('Highest');
    expect(critical.linearPriority).toBe(1);
    expect(critical.jira.fields.labels).toContain('critical');
    expect(critical.markdown).toContain('Annual Friction Exposure');
    expect(critical.webhookEvent.event).toBe('meridian.friction.flagged');
    expect(critical.webhookEvent.telemetry.annualFrictionCostGbp).toBeGreaterThan(0);
  });

  it('rejects non-HTTP webhook URLs safely before making network requests', async () => {
    await expect(dispatchFrictionWebhook('javascript:alert(1)', {})).rejects.toThrow();
    await expect(dispatchFrictionWebhook('not-a-url', {})).rejects.toThrow();
  });
});
