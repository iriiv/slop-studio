#!/usr/bin/env node
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';

if (Number(process.versions.node.split('.')[0]) < 24) {
  console.error('Install Node.js 24 or newer to run Slop Studio.');
  process.exit(1);
}

// Keep personal data outside npm's disposable package cache.
process.env.SLOP_DATA_DIR = resolve(process.env.SLOP_DATA_DIR || join(homedir(), '.slop-studio', 'data'));
process.env.SLOP_PROJECTS_DIR = resolve(process.env.SLOP_PROJECTS_DIR || join(homedir(), 'slop-studio-projects'));
const port = Number(process.env.PORT ?? 8787);
const probe = createServer();
probe.once('error', () => {
  console.error('Port ' + port + ' is busy. Stop the other server or choose a different PORT.');
  process.exitCode = 1;
});
probe.listen(port, '127.0.0.1', () => probe.close(async () => {
  process.chdir(fileURLToPath(new URL('../', import.meta.url)));
  console.log('Preparing Slop Studio…');
  const { build } = await import('vite');
  await build({ configFile: resolve('vite.config.ts'), logLevel: 'error' });
  const { tsImport } = await import('tsx/esm/api');
  await tsImport('../server/src/index.ts', import.meta.url);
}));
