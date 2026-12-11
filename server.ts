import express from 'express';
import * as dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireSameOriginOnCookieMutations } from './server/middleware/csrf.ts';
import { apiRouter } from './server/routes/api.ts';
import { storeRouter } from './server/routes/storeRoutes.ts';
import {
  getAssistantProviderConfigStatus,
  logAssistantProviderStartupStatus,
} from './server/services/assistantService.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '3mb' }));

  app.get('/api/health', (_req, res) => {
    const aiStatus = getAssistantProviderConfigStatus();
    res.json({
      ok: true,
      service: 'StockPilot',
      ai: {
        grokConfigured: aiStatus.grokConfigured,
        geminiConfigured: aiStatus.geminiConfigured,
      },
    });
  });

  app.use('/api', requireSameOriginOnCookieMutations);
  app.use('/api', storeRouter);
  app.use('/api', apiRouter);
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });
  app.use(
    '/api',
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      const status =
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        typeof (err as { status?: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 500;
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'An unexpected server error occurred.';
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
    }
  );

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`StockPilot server listening on http://0.0.0.0:${port}`);
    logAssistantProviderStartupStatus();
  });
}

startServer().catch((err) => {
  console.error('Failed to start StockPilot server:', err);
  process.exit(1);
});
