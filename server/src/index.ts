import fs from 'node:fs';
import path from 'node:path';
import { runCmd } from './lib/exec';
import { DIST_CLIENT_DIR, HOST, PORT } from './config';
import { startStudio } from './lifecycle';

async function main(): Promise<void> {
  const close = await startStudio(PORT);
  const built = fs.existsSync(path.join(DIST_CLIENT_DIR, 'index.html'));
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
  let closing = false;
  const shutdown = () => {
    if (closing) return;
    closing = true;
    void close().then(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err: unknown) => {
  console.error('Server failed to start.', err);
  process.exit(1);
});
