import assert from 'node:assert/strict';
import test from 'node:test';
import { chmod, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { resolveCodex } from './codexRuntime';

const mac = { platform: 'darwin', arch: 'arm64', home: '/Users/Test User' } as const;
const bundled = '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex';

test('Finder launch finds the bundled ChatGPT CLI and the older standalone Codex app', () => {
  const gui = { ...mac, env: { PATH: '/usr/bin:/bin' } };
  for (const candidate of [bundled, mac.home + '/Applications/Codex.app/Contents/Resources/codex']) {
    assert.equal(resolveCodex(gui, file => file === candidate), candidate);
  }
  assert.equal(resolveCodex({ ...gui, arch: 'x64' }, file => file === bundled), bundled);
});

test('explicit path, host runtime, PATH and app bundle have a stable priority', () => {
  const env = { SLOP_CODEX_PATH: '/custom/cli', CODEX_APP_RUNTIME_CLI_PATH: '/host/cli', PATH: '.::/bin' };
  const files = new Set([env.SLOP_CODEX_PATH, env.CODEX_APP_RUNTIME_CLI_PATH, '/bin/codex', bundled]);
  const find = () => resolveCodex({ ...mac, env }, file => files.has(file));
  assert.equal(find(), '/custom/cli');
  env.SLOP_CODEX_PATH = './untrusted';
  assert.equal(find(), undefined);
  env.SLOP_CODEX_PATH = '';
  assert.equal(find(), '/host/cli');
  files.delete('/host/cli');
  assert.equal(find(), '/bin/codex');
  files.delete('/bin/codex');
  assert.equal(find(), bundled);
});

test('Windows resolves native executables and npm packages without running command shims', () => {
  const home = 'C:\\Users\\Test User';
  const env = { Path: 'relative;C:\\Tools', APPDATA: home + '\\AppData\\Roaming' };
  for (const [arch, target] of [['arm64', 'aarch64'], ['x64', 'x86_64']]) {
    const win = { platform: 'win32', arch, home, env } as const;
    const vendor = path.win32.join(env.APPDATA, 'npm/node_modules/@openai/codex/node_modules/@openai',
      'codex-win32-' + arch, 'vendor', target + '-pc-windows-msvc');
    for (const file of ['C:\\Tools\\codex.exe', vendor + '\\bin\\codex.exe', vendor + '\\codex\\codex.exe']) {
      assert.equal(resolveCodex(win, candidate => candidate === file), file);
    }
    assert.equal(resolveCodex(win, candidate => candidate.endsWith('.cmd')), undefined);
  }
});

test('Linux supports user installs with a minimal PATH and skips relative entries', () => {
  const home = '/home/studio';
  const runtime = { platform: 'linux', arch: 'x64', home, env: { PATH: ':.:tools' } } as const;
  const file = home + '/.local/bin/codex';
  assert.equal(resolveCodex(runtime, candidate => !path.posix.isAbsolute(candidate) || candidate === file), file);
  assert.equal(resolveCodex(runtime, () => false), undefined);
});

test('a GUI launch can probe a CLI with spaces in the filename without a shell',
  { skip: process.platform === 'win32' }, async t => {
    const root = await mkdtemp(path.join(tmpdir(), 'slop cli '));
    const file = path.join(root, 'codex (test)');
    const previous = { path: process.env.SLOP_CODEX_PATH, data: process.env.SLOP_DATA_DIR };
    t.after(async () => {
      if (previous.path === undefined) delete process.env.SLOP_CODEX_PATH;
      else process.env.SLOP_CODEX_PATH = previous.path;
      if (previous.data === undefined) delete process.env.SLOP_DATA_DIR;
      else process.env.SLOP_DATA_DIR = previous.data;
      await rm(root, { recursive: true, force: true });
    });
    process.env.SLOP_DATA_DIR = root;
    process.env.SLOP_CODEX_PATH = file;
    const { checkIntegrations } = await import('../integrations/checks');
    const { codexExecutable } = await import('./codexRuntime');
    await mkdir(file);
    assert.throws(codexExecutable, /SLOP_CODEX_PATH/);
    await rm(file, { recursive: true });
    await writeFile(file, `#!/bin/sh
case "$*" in
  "--version") echo "codex-cli 1.0" ;;
  "login status") echo "Logged in using ChatGPT" >&2 ;;
  "mcp list --json") echo '[]' ;;
  *) exit 1 ;;
esac
`, { mode: 0o600 });
    assert.throws(codexExecutable, /SLOP_CODEX_PATH/);
    await chmod(file, 0o700);
    assert.equal(codexExecutable(), file);
    const status = await checkIntegrations(true);
    assert.equal(status.find(i => i.id === 'codex')?.state, 'ok');
    const mcp = status.find(i => i.id === 'robloxMcp')!;
    if (['win32', 'darwin'].includes(process.platform)) assert.match(mcp.detail, /Register/);
    else assert.equal(mcp.unsupported, true);

    await t.test('thread lookup accepts an alias of the game folder and rejects other games', async () => {
      const { listThreads, readThread } = await import('./codexBridge');
      const game = path.join(root, 'game');
      const alias = path.join(root, 'alias');
      await mkdir(game);
      await symlink(game, alias);
      const thread = { cwd: await realpath(game), id: 'ade7a3d8-df45-4755-aab6-50c0d26ad04e',
        ephemeral: false, status: { type: 'idle' }, updatedAt: 123 };
      await writeFile(file, `#!/usr/bin/env node
const thread = ${JSON.stringify(thread)};
require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
  const { id, method, params } = JSON.parse(line);
  if (!id) return;
  const result = {
    'initialize': {},
    'thread/list': { data: params.cwd === thread.cwd ? [thread] : [] },
    'thread/read': { thread },
    'thread/turns/list': { data: [] },
  }[method];
  console.log(JSON.stringify({ id, result }));
});
`);
      assert.equal((await listThreads(alias))[0]?.threadId, thread.id);
      assert.deepEqual(await readThread(thread.id, alias), []);
      await assert.rejects(readThread(thread.id, root), /different project folder/);
    });
    await chmod(file, 0o600);
    assert.equal((await checkIntegrations(true)).find(i => i.id === 'codex')?.state, 'missing');
  });
