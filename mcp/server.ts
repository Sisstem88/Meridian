import * as fs from 'node:fs';
import * as path from 'node:path';
import * as readline from 'node:readline';
import {
  WorkspaceSnapshot,
  WorkspaceStoreAdapter,
  createDefaultWorkspaceSnapshot,
  handleMcpJsonRpc,
} from '../src/mcp/meridianMcpCore';

const workspaceArg = process.argv.find((a) => a.startsWith('--workspace='));
const workspacePath = path.resolve(
  workspaceArg
    ? workspaceArg.slice('--workspace='.length)
    : process.env.MERIDIAN_WORKSPACE_FILE || path.join(process.cwd(), 'meridian-workspace.json')
);

const fileStore: WorkspaceStoreAdapter = {
  load: (): WorkspaceSnapshot => {
    try {
      if (fs.existsSync(workspacePath)) {
        const raw = fs.readFileSync(workspacePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<WorkspaceSnapshot>;
        if (Array.isArray(parsed.maps) && parsed.maps.length > 0) {
          return {
            version: 1,
            updatedAt: parsed.updatedAt || new Date().toISOString(),
            activeMapId:
              typeof parsed.activeMapId === 'string' &&
              parsed.maps.some((m) => m.id === parsed.activeMapId)
                ? parsed.activeMapId
                : parsed.maps[0].id,
            maps: parsed.maps,
          };
        }
      }
    } catch {
      // Fall back to default sample workflows on corrupt JSON
    }
    return createDefaultWorkspaceSnapshot();
  },
  save: (snapshot: WorkspaceSnapshot) => {
    const dir = path.dirname(workspacePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(workspacePath, JSON.stringify(snapshot, null, 2), 'utf-8');
  },
};

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on('line', (line: string) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const req = JSON.parse(trimmed);
    const res = handleMcpJsonRpc(req, fileStore);
    if (res !== null) {
      process.stdout.write(`${JSON.stringify(res)}\n`);
    }
  } catch (err) {
    process.stdout.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32700,
          message: err instanceof Error ? err.message : 'Parse error',
        },
      })}\n`
    );
  }
});

process.stderr.write(`[meridian-mcp] offline server ready (workspace: ${workspacePath})\n`);
