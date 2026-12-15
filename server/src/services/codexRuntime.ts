import { accessSync, constants, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { ApiError } from '../lib/errors';

export type CodexRunner = (prompt: string, signal: AbortSignal, instructions?: string, timeout?: number,
  model?: string, frames?: Buffer[]) => Promise<string>;

export const codexConfigArgs = [
  '-c', 'approval_policy="never"', '-c', 'web_search="disabled"', '-c', 'mcp_servers={}',
  '-c', 'project_doc_max_bytes=0', '-c', 'skills.include_instructions=false', '-c', 'skills.bundled.enabled=false',
  ...['shell_tool', 'shell_snapshot', 'unified_exec', 'view_image', 'image_generation', 'apps', 'plugins',
    'hooks', 'browser_use', 'computer_use', 'multi_agent', 'multi_agent_v2', 'memories', 'skill_search', 'code_mode',
    'goals', 'default_mode_request_user_input', 'sleep_tool', 'tool_search']
    .flatMap((feature) => ['-c', `features.${feature}=false`]),
];

type Runtime = { platform: NodeJS.Platform; arch: string; home: string; env: NodeJS.ProcessEnv };

function canExecute(file: string) {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch { return false; }
}

// Only use machine configuration. A game folder or HTTP request must never select a binary.
export function resolveCodex(
  { platform, arch, home, env }: Runtime = {
    platform: process.platform, arch: process.arch, home: homedir(), env: process.env,
  },
  executable: (file: string) => boolean = canExecute,
): string | undefined {
  const windows = platform === 'win32';
  const paths = windows ? path.win32 : path.posix;
  const valid = (file?: string): file is string => !!file && paths.isAbsolute(file) &&
    (!windows || /^(?:[a-z]:\\|\\\\).+\.exe$/i.test(file)) && executable(file);
  // An explicit override is a pin. Do not silently use a different installation.
  if (env.SLOP_CODEX_PATH) return valid(env.SLOP_CODEX_PATH) ? env.SLOP_CODEX_PATH : undefined;
  if (valid(env.CODEX_APP_RUNTIME_CLI_PATH)) return env.CODEX_APP_RUNTIME_CLI_PATH;

  const dirs = (env.PATH ?? env.Path ?? '').split(paths.delimiter);
  if (windows) {
    if (env.APPDATA) dirs.push(paths.join(env.APPDATA, 'npm'));
    if (env.LOCALAPPDATA) {
      dirs.push(paths.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links'));
      for (const app of ['Codex', 'ChatGPT']) {
        const resources = paths.join(env.LOCALAPPDATA, 'Programs', app, 'resources');
        dirs.push(resources, paths.join(resources, 'codex-cli', 'bin'));
      }
    }
  } else {
    if (platform === 'darwin') {
      for (const root of ['/Applications', paths.join(home, 'Applications')]) {
        for (const app of ['ChatGPT', 'Codex']) {
          const resources = paths.join(root, app + '.app', 'Contents', 'Resources');
          dirs.push(paths.join(resources, 'codex-cli', 'CodexCLI.app', 'Contents', 'MacOS'),
            resources, paths.join(resources, 'codex-cli', 'bin'));
        }
      }
      dirs.push('/opt/homebrew/bin');
    }
    dirs.push('/usr/local/bin', '/usr/bin', paths.join(home, '.npm-global/bin'));
  }
  dirs.push(paths.join(home, '.local', 'bin'));
  for (const dir of new Set(dirs)) {
    if (!paths.isAbsolute(dir)) continue;
    const file = paths.join(dir, windows ? 'codex.exe' : 'codex');
    if (valid(file)) return file;
    if (!windows) continue;
    // Windows npm shims need a shell. Use the native executable from the package instead.
    const cpu = arch === 'arm64' ? 'arm64' : 'x64';
    const target = cpu === 'arm64' ? 'aarch64-pc-windows-msvc' : 'x86_64-pc-windows-msvc';
    const vendor = paths.join(dir, 'node_modules', '@openai', 'codex', 'node_modules', '@openai',
      'codex-win32-' + cpu, 'vendor', target);
    for (const subdir of ['bin', 'codex']) {
      const native = paths.join(vendor, subdir, 'codex.exe');
      if (valid(native)) return native;
    }
  }
}

export function codexExecutable(): string {
  const file = resolveCodex();
  if (file) return file;
  throw new ApiError(503, process.env.SLOP_CODEX_PATH
    ? 'Check SLOP_CODEX_PATH. It must point to an executable Codex CLI using an absolute path.'
    : 'Codex was not found. Install Codex CLI or set SLOP_CODEX_PATH and restart Slop Studio.');
}

const shutdown = new AbortController();
export const codexSignal = shutdown.signal;
export const stopCodex = () => shutdown.abort();
