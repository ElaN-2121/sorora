import { connectDb } from './config/db.js';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { startEscalationWorker } from './services/escalation.js';

async function startServer() {
  await connectDb();
  startEscalationWorker();
  const app = createApp();
  app.listen(env.port, () => {
    console.log(`API server listening on port ${env.port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err?.name || 'Error');
  process.exit(1);
});
