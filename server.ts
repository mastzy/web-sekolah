import dotenv from 'dotenv';
dotenv.config();

import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer, type ViteDevServer } from 'vite';
import { createApiApp, flushWebhookQueue } from './src/server/app';
import { logEnvReportOnce } from './src/server/env';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  const app = createApiApp();
  let viteServer: ViteDevServer | null = null;

  if (process.env.NODE_ENV !== 'production') {
    viteServer = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(viteServer.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[NexusCampus SIM] Server listening on http://0.0.0.0:${PORT}`);
    logEnvReportOnce();
  });

  let shuttingDown = false;
  const gracefulShutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[EduCore SIM] Menerima sinyal ${signal}, memulai graceful shutdown...`);

    const forceTimer = setTimeout(() => {
      console.warn('[EduCore SIM] Timeout graceful shutdown (10s), keluar paksa.');
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    try {
      await Promise.all([
        new Promise<void>((resolve) => server.close(() => resolve())),
        flushWebhookQueue(5000),
        viteServer ? viteServer.close() : Promise.resolve(),
      ]);
      clearTimeout(forceTimer);
      console.log('[EduCore SIM] Shutdown selesai dengan bersih.');
      process.exit(0);
    } catch (err) {
      console.error('[EduCore SIM] Error saat shutdown:', err);
      clearTimeout(forceTimer);
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => void gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => void gracefulShutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('[EduCore SIM] Fatal startup error:', err);
  process.exit(1);
});
