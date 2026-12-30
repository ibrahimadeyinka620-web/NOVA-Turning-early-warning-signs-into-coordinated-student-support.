import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  isGeminiServerConfigured,
  NOVA_AGENT_MODEL,
  runNovaAgent,
} from './server/agents/orchestrator.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/agents/status', (_req, res) => {
    res.json({
      configured: isGeminiServerConfigured(),
      model: NOVA_AGENT_MODEL,
      agents: ['teacher_support', 'student_support', 'parent_partnership'],
      orchestrator: 'nova-workflow-orchestrator',
      simulatedOutreachOnly: true,
    });
  });

  app.post('/api/agents/run', async (req, res) => {
    const result = await runNovaAgent(req.body);
    if (!result.ok) {
      res.status(result.error.status).json(result.error);
      return;
    }
    res.json(result);
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `NOVA server listening on http://localhost:${PORT} (${isProduction ? 'production' : 'development'})`
    );
  });
}

void startServer();
