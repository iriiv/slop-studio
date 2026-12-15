import { refreshActiveQuestions } from './services/interview';
import fs from 'node:fs';
import path from 'node:path';
import { runCmd } from './lib/exec';
import { DIST_CLIENT_DIR, HOST, PORT } from './config';
import { createApp } from './http/app';
import { store } from './state/store';
import { clearQueue } from './services/tasks';
import { stopCodex } from './services/codexRuntime';
import { cancelSessions } from './services/sessions';
import { primeCatalog } from './services/modelCatalog';

async function main(): Promise<void> {
  refreshActiveQuestions();
  store.recoverInterrupted();
  clearQueue();
  await primeCatalog();
  const app = createApp();
  const built = fs.existsSync(path.join(DIST_CLIENT_DIR, 'index.html'));
  const server = app.listen(PORT, HOST, () => {
    console.log(`Slop Studio API listening at http://${HOST}:${PORT}`);
    if (process.env.npm_lifecycle_event === 'dev:server') {
      console.log('Use the live client at http://localhost:5173');
    } else if (built) {
      console.log(`Open Slop Studio at http://localhost:${PORT}`);
      const opener = process.platform === 'win32' ? 'start ""' : process.platform === 'darwin' ? 'open' : 'xdg-open';
      if (process.env.NO_OPEN !== '1') void runCmd(`${opener} http://localhost:${PORT}`);
    } else {
      console.log('No client build found. For development, open http://localhost:5173');
    }
  });
  let closing = false;
  const shutdown = () => {
    if (closing) return;
    closing = true;
    server.close();
    clearQueue();
    cancelSessions();
    stopCodex();
    void store.flush().then(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err: unknown) => {
  console.error('Server failed to start.', err);
  process.exit(1);
});
