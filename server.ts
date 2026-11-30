import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import resolveHandler from './api/resolve.ts';
import streamHandler from './api/stream.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer(): Promise<void> {
  const app = express();
  const port = 3000;
  const isDevMode = process.argv.includes('--dev');

  app.use(express.json({ limit: '1mb' }));

  app.post('/api/resolve', async (req, res) => {
    await resolveHandler(req, res);
  });

  app.get('/api/stream', async (req, res) => {
    await streamHandler(req, res);
  });

  if (isDevMode) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (result?.code) {
          const patched = result.code.replace(
            /const transport = normalizeModuleRunnerTransport\(\(\(\) => \{[\s\S]*?\}\)\(\)\);/,
            'const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, send() {} });'
          );
          res
            .status(200)
            .setHeader('Content-Type', 'application/javascript; charset=utf-8')
            .send(patched);
          return;
        }
      } catch {
        // Fall through to vite.middlewares
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`RedSeal server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
