import { checkStudio, findStudio, matchesStudioTransport, studioSupported, unavailable, type StudioInstall } from './roblox';
import { connectStudio } from './liveStudio';
import { createConnection } from 'node:net';
import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import type { CmdResult } from '../lib/exec';
import { resolveCodex } from '../services/codexRuntime';
import type { IntegrationStatus } from '../../../shared/types';
import { checkGodot, checkGodotMcp } from './godot';

const TITLES = {
  codex: 'Codex CLI',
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

async function checkMcp(listPromise: Promise<CmdResult>, install: StudioInstall | null, platform = process.platform): Promise<IntegrationStatus> {
  const status = (state: IntegrationStatus['state'], detail: string): IntegrationStatus => ({
    id: 'robloxMcp', title: TITLES.robloxMcp, state, detail,
    skillId: state === 'ok' ? null : 'roblox-studio-mcp', checkedAt: new Date().toISOString(),
  });
  if (!studioSupported(platform)) return { ...status('warn', unavailable), unsupported: true, skillId: null };
  const list = await listPromise;
  if (list.code !== 0) return status('missing', 'Could not read MCP settings. Check Codex CLI first.');
  let servers;
  try {
    servers = JSON.parse(list.stdout);
  } catch {
    return status('missing', 'Could not read the MCP server list. Update Codex CLI and retry.');
  }
  const records = Array.isArray(servers) ? servers.filter(s => /roblox/i.test(s?.name) ||
    (install && matchesStudioTransport(s?.transport, install, platform))) : [];
  if (!records.length) return status('missing', 'Register the Roblox Studio MCP server with Codex using Quick connect in Studio.');
  const enabled = records.filter(record => record.enabled !== false);
  if (!enabled.length) return status('warn', 'Registered in Codex but disabled. Enable the Roblox Studio server.');
  if (!install?.mcp) return status('warn', 'Could not find the built-in Studio MCP server. Check your Studio installation and update it.');
  if (!enabled.some(record => matchesStudioTransport(record.transport, install, platform))) {
    return status('warn', 'The Codex entry does not match the installed Studio server. Reconnect Codex CLI using Quick connect in Studio.');
  }
  try {
    const connection = await connectStudio({ probe: true });
    try {
      const sessions = await connection.list();
      if (!sessions.length) return status('warn', 'Open a place in Studio and check again.');
      if (sessions.length > 1) return status('ok', sessions.length + ' sessions connected. Keep only the target place open before building.');
      return status('ok', sessions[0].mode === 'Edit' ? 'One Studio session connected in Edit mode.'
        : 'Studio connected. Stop playtesting and return to Edit mode before building.');
    } finally { connection.close(); }
  } catch {
    return status('warn', 'Open a place, enable Studio as MCP server and check again.');
  }
}

/** Read installation details and count active Studio sessions without opening or editing a place. */
export async function checkIntegrations(force = false): Promise<IntegrationStatus[]> {
  if (!force && cache && Date.now() - cache.at < 20000) return cache.items;
  if (inflight) return inflight;
  inflight = (async () => {
    const file = resolveCodex();
    const list = probeCodex(file, ['mcp', 'list', '--json']);
    const install = findStudio();
    const items = await Promise.all([checkCodex(file), checkStudio(install), checkMcp(list, install), checkGodot(), checkGodotMcp(list), checkBlender(list)]);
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
