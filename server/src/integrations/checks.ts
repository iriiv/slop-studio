import { createConnection } from 'node:net';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { runCmd, type CmdResult } from '../lib/exec';
import { resolveCodex } from '../services/codexRuntime';
import type { IntegrationStatus } from '../../../shared/types';
import { checkGodot, checkGodotMcp } from './godot';

const TITLES = {
  codex: 'Codex CLI',
  studio: 'Roblox Studio',
  robloxMcp: 'Roblox Studio MCP',
};

let cache: { at: number; items: IntegrationStatus[] } | null = null;
let inflight: Promise<IntegrationStatus[]> | null = null;

function probeCodex(file: string | undefined, args: string[]): Promise<CmdResult> {
  if (!file) return Promise.resolve({ code: -1, stdout: '', stderr: '' });
  return new Promise(resolve => {
    execFile(file, args, { cwd: tmpdir(), timeout: 10000, maxBuffer: 4 * 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => resolve({ code: error ? -1 : 0, stdout, stderr }));
  });
}

async function checkCodex(file?: string): Promise<IntegrationStatus> {
  const version = await probeCodex(file, ['--version']);
  if (version.code !== 0 || !/codex/i.test(version.stdout)) {
    return {
      id: 'codex',
      title: TITLES.codex,
      state: 'missing',
      detail: process.env.SLOP_CODEX_PATH
        ? 'Check SLOP_CODEX_PATH. Use the absolute path to the Codex executable and restart Slop Studio.'
        : 'Could not run Codex. Check your desktop app or install Codex CLI and sign in.',
      skillId: 'codex-setup',
      checkedAt: new Date().toISOString(),
    };
  }
  const versionText = version.stdout.trim();
  const login = await probeCodex(file, ['login', 'status']);
  if (login.code === 0 && /logged in/i.test(login.stdout + login.stderr)) {
    return {
      id: 'codex',
      title: TITLES.codex,
      state: 'ok',
      detail: `Signed in with ${versionText}.`,
      skillId: null,
      checkedAt: new Date().toISOString(),
    };
  }
  return {
    id: 'codex',
    title: TITLES.codex,
    state: 'warn',
    detail: `${versionText} is installed. Run codex login to sign in.`,
    skillId: 'codex-setup',
    checkedAt: new Date().toISOString(),
  };
}

export function findStudio(): string | null {
  if (process.platform !== 'win32') return null;
  for (const base of [process.env.LOCALAPPDATA, path.join(homedir(), 'AppData', 'Local')]) {
    if (!base) continue;
    const versions = path.join(base, 'Roblox', 'Versions');
    try {
      const installs = fs.readdirSync(versions, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && /^version-[a-z0-9]+$/i.test(entry.name))
        .map((entry) => path.join(versions, entry.name))
        .filter((dir) => fs.existsSync(path.join(dir, 'RobloxStudioBeta.exe')));
      if (installs.length) return installs.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
    } catch {
      continue;
    }
  }
  return null;
}

async function checkStudio(): Promise<IntegrationStatus> {
  const dir = findStudio();
  const checkedAt = new Date().toISOString();
  if (!dir) {
    return {
      id: 'studio',
      title: TITLES.studio,
      state: 'missing',
      detail: 'Roblox Studio was not found in the default Windows install folder.',
      skillId: 'roblox-studio',
      checkedAt,
    };
  }
  const processes = await runCmd('tasklist /FI "IMAGENAME eq RobloxStudioBeta.exe" /FO CSV /NH', { timeoutMs: 4000 });
  return {
    running: processes.code === 0 ? /RobloxStudioBeta\.exe/i.test(processes.stdout) : undefined,
    id: 'studio',
    title: TITLES.studio,
    state: 'ok',
    detail: 'Ready to open Roblox places on this computer.',
    skillId: null,
    checkedAt,
  };
}

export function studioCount(result: unknown): number | null {
  if (!result || typeof result !== 'object') return null;
  if ('isError' in result && result.isError) return null;
  if ('studios' in result && Array.isArray(result.studios)) return result.studios.length;
  if ('structuredContent' in result) return studioCount(result.structuredContent);
  if ('content' in result && Array.isArray(result.content)) {
    const text = result.content.find((item) => item?.type === 'text')?.text;
    try {
      return studioCount(JSON.parse(text));
    } catch { return null; }
  }
  return null;
}

// Only the bundled Studio executable can be launched. Never run commands taken from MCP config.
function probeStudio(dir: string): Promise<number | null> {
  return new Promise((resolve) => {
    const child = spawn(path.join(dir, 'StudioMCP.exe'), [], {
      cwd: dir, windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'ignore'],
    });
    const timer = setTimeout(() => finish(null), 6000);
    let done = false;
    function finish(count: number | null) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      child.stdin.end();
      child.kill();
      resolve(count);
    }
    const send = (message: object) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
    child.on('error', () => finish(null));
    child.on('close', () => finish(null));
    child.stdin.on('error', () => finish(null));
    let buffer = '';
    let initialized = false;
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      buffer += chunk;
      if (buffer.length > 512_000) return finish(null);
      const lines = buffer.split('\n');
      buffer = lines.pop()!;
      for (const line of lines) {
        if (done || !line.trim()) continue;
        try {
          const message = JSON.parse(line);
          if (message.error) return finish(null);
          if (message.id === 1 && message.result && !initialized) {
            initialized = true;
            send({ method: 'notifications/initialized' });
            send({ id: 2, method: 'tools/call', params: { name: 'list_roblox_studios', arguments: {} } });
          } else if (message.id === 2 && initialized) {
            return finish(studioCount(message.result));
          }
        } catch {
          return finish(null);
        }
      }
    });
    send({ id: 1, method: 'initialize', params: {
      protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Slop Studio', version: '0.1.1' },
    } });
  });
}

async function checkMcp(listPromise: Promise<CmdResult>): Promise<IntegrationStatus> {
  const status = (state: IntegrationStatus['state'], detail: string): IntegrationStatus => ({
    id: 'robloxMcp', title: TITLES.robloxMcp, state, detail,
    skillId: state === 'ok' ? null : 'roblox-studio-mcp', checkedAt: new Date().toISOString(),
  });
  const list = await listPromise;
  if (list.code !== 0) return status('missing', 'Could not read MCP settings. Check Codex CLI first.');
  let servers;
  try {
    servers = JSON.parse(list.stdout);
  } catch {
    return status('missing', 'Could not read the MCP server list. Update Codex CLI and retry.');
  }
  const record = Array.isArray(servers) && servers.find((s) => /roblox/i.test(s?.name));
  if (!record) return status('missing', 'Register the Roblox Studio MCP server with Codex.');
  if (record.enabled === false) return status('warn', 'Registered in Codex but disabled. Enable the Roblox Studio server.');
  const transport = record.transport;
  const dir = findStudio();
  const bundled = transport?.type === 'stdio' && (
    /StudioMCP\.exe$/i.test(transport.command) ||
    (Array.isArray(transport.args) && transport.args.some((a: string) => /mcp\.bat/i.test(a)))
  );
  if (!bundled || !dir) return status('warn', 'Registered in Codex. The built-in Windows Studio server could not be verified.');
  const count = await probeStudio(dir);
  if (count === null) return status('warn', 'Registered in Codex. Open Studio, enable its MCP server and check again.');
  if (!count) return status('warn', 'Open a place in Studio and check again.');
  return status('ok', `${count} Studio ${count === 1 ? 'session' : 'sessions'} connected through MCP.`);
}

/** Read installation details and count active Studio sessions without opening or editing a place. */
export async function checkIntegrations(force = false): Promise<IntegrationStatus[]> {
  if (!force && cache && Date.now() - cache.at < 20000) return cache.items;
  if (inflight) return inflight;
  inflight = (async () => {
    const file = resolveCodex();
    const list = probeCodex(file, ['mcp', 'list', '--json']);
    const items = await Promise.all([checkCodex(file), checkStudio(), checkMcp(list), checkGodot(), checkGodotMcp(list), checkBlender(list)]);
    cache = { at: Date.now(), items };
    return items;
  })();
  try {
    return await inflight;
  } finally {
    inflight = null;
  }
}

async function checkBlender(list: Promise<CmdResult>): Promise<IntegrationStatus> {
  const status = (state: IntegrationStatus['state'], detail: string): IntegrationStatus => ({
    id: 'blenderMcp', title: 'Blender MCP', state, detail, skillId: null, checkedAt: new Date().toISOString(),
  });
  const result = await list;
  let servers;
  try { servers = JSON.parse(result.stdout); } catch { return status('warn', 'Cannot read MCP settings. Check Codex CLI.'); }
  const server = Array.isArray(servers) && servers.find(s => /blender/i.test(s?.name + ' ' + s?.transport?.command));
  if (!server) return status('missing', 'Register Blender MCP with Codex and start the Blender add-on.');
  if (server.enabled === false) return status('warn', 'Enable Blender MCP in Codex.');
  const env = server.transport?.env;
  const host = env?.BLENDER_HOST || process.env.BLENDER_HOST || '127.0.0.1';
  const port = Number(env?.BLENDER_PORT || process.env.BLENDER_PORT || 9876);
  if (server.transport?.type !== 'stdio' || !['localhost', '127.0.0.1'].includes(host) ||
      !Number.isInteger(port) || port < 1 || port > 65535) return status('warn', 'Registered. Only a local Blender add-on can be verified.');
  const alive = await new Promise<boolean>(resolve => {
    const socket = createConnection({ host: '127.0.0.1', port });
    const timer = setTimeout(() => finish(false), 1800);
    function finish(ok: boolean) { clearTimeout(timer); socket.destroy(); resolve(ok); }
    let data = '';
    socket.on('error', () => finish(false)).on('close', () => finish(false));
    socket.once('connect', () => socket.write(JSON.stringify({ type: 'ping', params: {} })));
    socket.on('data', chunk => {
      data += chunk;
      if (data.length > 4096) return finish(false);
      try {
        const response = JSON.parse(data);
        finish(response.status === 'success' && response.result?.pong === true);
      } catch { /* Wait for the complete reply. */ }
    });
  });
  return alive ? status('ok', 'Enabled in Codex. The local Blender add-on responded.')
    : status('warn', 'Open Blender and start the MCP add-on. No ping response on port ' + port + '.');
}
