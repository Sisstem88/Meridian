import * as fs from 'node:fs';
import * as path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function meridianWorkspaceSyncPlugin(): Plugin {
  const workspaceFile = path.resolve(process.cwd(), 'meridian-workspace.json');

  const attachSyncMiddleware = (middlewares: {
    use: (
      route: string,
      handler: (req: IncomingMessage, res: ServerResponse, next: () => void) => void
    ) => void;
  }) => {
    middlewares.use('/api/meridian-workspace', (req, res) => {
      if (req.method === 'GET') {
        try {
          if (!fs.existsSync(workspaceFile)) {
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ exists: false }));
            return;
          }
          const raw = fs.readFileSync(workspaceFile, 'utf-8');
          const parsed = JSON.parse(raw);
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ exists: true, ...parsed }));
        } catch (err) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Read error' }));
        }
        return;
      }

      if (req.method === 'POST') {
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', () => {
          try {
            const body = JSON.parse(Buffer.concat(chunks).toString('utf-8'));
            fs.writeFileSync(
              workspaceFile,
              JSON.stringify(
                {
                  version: 1,
                  updatedAt: body.updatedAt || new Date().toISOString(),
                  activeMapId: body.activeMapId,
                  maps: body.maps,
                },
                null,
                2
              ),
              'utf-8'
            );
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true }));
          } catch (err) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Write error' }));
          }
        });
        return;
      }

      res.statusCode = 405;
      res.end();
    });
  };

  return {
    name: 'meridian-mcp-workspace-sync',
    configureServer(server) {
      attachSyncMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), meridianWorkspaceSyncPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          'lucide-react': ['lucide-react'],
          'dictionary-of-colour-combinations': ['dictionary-of-colour-combinations'],
        },
      },
    },
  },
});
