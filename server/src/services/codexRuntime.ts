import { existsSync } from 'node:fs';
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
export function codexExecutable(): string {
  if (process.platform !== 'win32') return 'codex';
  // On Windows the npm shim is a .cmd file. Run the official native binary directly, never through a shell.
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
  const target = arch === 'arm64' ? 'aarch64-pc-windows-msvc' : 'x86_64-pc-windows-msvc';
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    if (!path.isAbsolute(dir)) continue;
    const native = path.join(dir, 'codex.exe');
    if (existsSync(native)) return native;
    if (!existsSync(path.join(dir, 'codex.cmd'))) continue;
    const npm = path.join(dir, 'node_modules', '@openai', 'codex', 'node_modules', '@openai', `codex-win32-${arch}`, 'vendor', target);
    for (const subdir of ['bin', 'codex']) {
      const candidate = path.join(npm, subdir, 'codex.exe');
      if (existsSync(candidate)) return candidate;
    }
  }
  throw new ApiError(503, 'Install the latest Codex CLI and sign in with codex login.');
}

const shutdown = new AbortController();
export const codexSignal = shutdown.signal;
export const stopCodex = () => shutdown.abort();
