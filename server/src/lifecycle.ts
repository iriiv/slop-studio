import { createServer } from 'node:http';
import { HOST } from './config';
import { createApp } from './http/app';
import { store } from './state/store';
import { refreshActiveQuestions } from './services/interview';
import { clearQueue } from './services/tasks';
import { stopCodex } from './services/codexRuntime';
import { cancelSessions } from './services/sessions';
import { primeCatalog } from './services/modelCatalog';

export async function startStudio(port: number, desktopKey?: string) {
  const app = createApp();
  const server = createServer((req, res) => {
    if (desktopKey && req.headers['x-studio-key'] !== desktopKey) {
      res.writeHead(403).end();
      return;
    }
    delete req.headers['x-studio-key'];
    app(req, res);
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, HOST, () => {
      server.off('error', reject);
      resolve();
    });
  });
  refreshActiveQuestions();
  store.recoverInterrupted();
  clearQueue();
  void primeCatalog().catch(error => console.warn('Model catalog unavailable', error));
  return async () => {
    server.close();
    server.closeAllConnections();
    clearQueue();
    cancelSessions();
    stopCodex();
    await store.flush();
  };
}
