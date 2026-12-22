import { describe, expect, it } from 'vitest';
import { buildOfflineMcpConfigSnippet } from './mcpConfig';

describe('buildOfflineMcpConfigSnippet', () => {
  it('returns valid formatted JSON with portable relative paths and no hardcoded /home/ paths', () => {
    const snippet = buildOfflineMcpConfigSnippet();

    expect(snippet).not.toContain('/home/');
    expect(snippet).toContain('\n');

    const parsed = JSON.parse(snippet) as {
      mcpServers?: {
        meridian?: {
          command?: string;
          args?: string[];
        };
      };
    };

    expect(parsed.mcpServers?.meridian).toEqual({
      command: 'node',
      args: ['./dist-mcp/meridian-mcp.mjs', '--workspace=./meridian-workspace.json'],
    });
  });
});
