export interface OfflineMcpServerConfig {
  command: string;
  args: string[];
}

export interface OfflineMcpConfigPayload {
  mcpServers: {
    meridian: OfflineMcpServerConfig;
  };
}

/**
 * Builds a portable JSON configuration snippet for the offline Meridian MCP server
 * using repository-relative paths instead of developer-specific filesystem paths.
 */
export function buildOfflineMcpConfigSnippet(): string {
  const payload: OfflineMcpConfigPayload = {
    mcpServers: {
      meridian: {
        command: 'node',
        args: ['./dist-mcp/meridian-mcp.mjs', '--workspace=./meridian-workspace.json'],
      },
    },
  };
  return JSON.stringify(payload, null, 2);
}
