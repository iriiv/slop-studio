import { build } from 'esbuild';
import { Resvg } from '@resvg/resvg-js';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build as buildClient } from 'vite';

process.chdir(path.join(import.meta.dirname, '..'));
const { version, description } = JSON.parse(await readFile('package.json', 'utf8'));
const out = 'desktop/app';
await mkdir(out, { recursive: true });
await buildClient({ build: { outDir: path.resolve(out, 'dist/client') } });
await build({
  absWorkingDir: process.cwd(), entryPoints: ['server/src/lifecycle.ts'], outfile: out + '/server/src/desktop.mjs',
  bundle: true, platform: 'node', target: 'node24', format: 'esm',
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  legalComments: 'eof',
});
for (const name of ['agent-skills', 'content']) await cp(name, path.join(out, name), { recursive: true });
await cp('desktop/main.cjs', out + '/main.cjs');
const logo = new Resvg(await readFile('client/public/studio-arrow.svg'), {
  fitTo: { mode: 'width', value: 1024 },
}).render().asPng();
await writeFile('desktop/icon.png', logo);
await writeFile(out + '/icon.png', logo);
await writeFile(out + '/package.json', JSON.stringify({
  name: 'slop-studio', productName: 'Slop Studio', description, version, main: 'main.cjs',
  homepage: 'https://github.com/iriiv/slop-studio', author: 'iriiv <iriiv@users.noreply.github.com>',
}, null, 2));
