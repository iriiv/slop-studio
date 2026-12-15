import fs from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import type { IntegrationStatus } from '../../../shared/types';
import { runCmd } from '../lib/exec';

export interface StudioInstall {
  directory: string;
  mcp: string | null;
}

export const studioSupported = (platform = process.platform) => platform === 'darwin' || platform === 'win32';
export const unavailable = 'Live Roblox Studio integration is available on macOS and Windows. You can still plan and export this project here.';

function isFile(file: string) {
  try { return fs.statSync(file).isFile(); } catch { return false; }
}

// Only search standard installation roots. Process listings and Codex settings
// can confirm status but must never choose the binary to launch.
export function findStudio(platform = process.platform, roots?: string[]): StudioInstall | null {
  const home = homedir();
  if (platform === 'darwin') {
    for (const root of roots ?? ['/Applications', path.join(home, 'Applications')]) {
      const directory = path.join(root, 'RobloxStudio.app', 'Contents', 'MacOS');
      if (!isFile(path.join(directory, 'RobloxStudio'))) continue;
      const mcp = path.join(directory, 'StudioMCP');
      return { directory, mcp: isFile(mcp) ? mcp : null };
    }
  }
  if (platform === 'win32') {
    for (const root of roots ?? [process.env.LOCALAPPDATA, path.join(home, 'AppData', 'Local')]) {
      if (!root) continue;
      const versions = path.join(root, 'Roblox', 'Versions');
      try {
        const installs = fs.readdirSync(versions, { withFileTypes: true })
          .filter(entry => entry.isDirectory() && /^version-[a-z0-9]+$/i.test(entry.name))
          .map(entry => path.join(versions, entry.name))
          .filter(dir => isFile(path.join(dir, 'RobloxStudioBeta.exe')));
        const directory = installs.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
        if (!directory) continue;
        const mcp = path.join(directory, 'StudioMCP.exe');
        return { directory, mcp: isFile(mcp) ? mcp : null };
      } catch { /* Missing or inaccessible versions directory. */ }
    }
  }
  return null;
}

export async function checkStudio(install: StudioInstall | null, platform = process.platform, run = runCmd): Promise<IntegrationStatus> {
  const base = { id: 'studio', title: 'Roblox Studio', checkedAt: new Date().toISOString() } as const;
  if (!studioSupported(platform)) return { ...base, state: 'warn', unsupported: true, detail: unavailable, skillId: null };
  const mac = platform === 'darwin';
  const processes = await run(mac ? '/bin/ps -ax -o comm=' :
    'tasklist /FI "IMAGENAME eq RobloxStudioBeta.exe" /FO CSV /NH', { timeoutMs: 4000 });
  const running = processes.code !== 0 ? undefined : mac
    ? /(?:^|\/)RobloxStudio(?:Beta)?\s*$/m.test(processes.stdout)
    : /^"RobloxStudioBeta\.exe",/im.test(processes.stdout);
  const location = mac ? 'Applications or ~/Applications' : '%LOCALAPPDATA%\\Roblox\\Versions';
  if (!install && !running) return {
    ...base, state: 'missing', detail: 'Roblox Studio was not found in ' + location + '.', skillId: 'roblox-studio',
  };
  return {
    ...base, state: 'ok', running, skillId: null,
    detail: running ? 'Roblox Studio is running. Check the MCP server below for an open place.'
      : running === false ? 'Roblox Studio is installed. Open your place and check again.'
      : 'Roblox Studio is installed. Could not check whether it is running.',
  };
}

export function matchesStudioTransport(transport: { type?: string; command?: string; args?: string[] } | undefined,
  install: StudioInstall, platform = process.platform) {
  if (!install.mcp || transport?.type !== 'stdio' || typeof transport.command !== 'string') return false;
  if (platform === 'darwin') return transport.command === install.mcp;
  if (platform !== 'win32') return false;
  if (path.win32.normalize(transport.command).toLowerCase() === path.win32.normalize(install.mcp).toLowerCase()) return true;
  return /^cmd(?:\.exe)?$/i.test(path.win32.basename(transport.command)) && Array.isArray(transport.args)
    && transport.args.some(a => typeof a === 'string' && /(?:^|[\\/])mcp\.bat"?$/i.test(a));
}
