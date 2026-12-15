import { spawn } from 'node:child_process';
import { z } from 'zod';
import { findStudio, studioSupported, unavailable } from './roblox';
import { ApiError } from '../lib/errors';

const setup = 'Open your game in Roblox Studio, enable Studio MCP and retry in Edit mode.';
const response = z.object({
  isError: z.boolean().optional(),
  structuredContent: z.unknown().optional(),
  content: z.array(z.object({ type: z.string(), text: z.string().optional(), data: z.string().optional(), mimeType: z.string().optional() })).default([]),
});
const studioList = z.object({ studios: z.array(z.object({ id: z.string().min(1), name: z.string(), mode: z.string() })) });
type Result = z.infer<typeof response>;
export const resultText = (r: Result) => r.content.map(p => p.text ?? '').join('\n');

export function parseStudioList(data: unknown) {
  const result = response.safeParse(data);
  if (!result.success || result.data.isError) return null;
  try {
    return studioList.parse(result.data.structuredContent ?? JSON.parse(resultText(result.data))).studios;
  } catch { return null; }
}

// One private, sequential MCP connection per operation. Never use a command from a project.
export async function connectStudio({ probe = false } = {}) {
  if (!studioSupported()) throw new ApiError(409, unavailable);
  const install = findStudio();
  if (!install?.mcp) throw new ApiError(409, 'Check the Roblox Studio installation and its bundled MCP server in Tools.');
  const child = spawn(install.mcp, [], { cwd: install.directory, windowsHide: true, shell: false, stdio: ['pipe','pipe','ignore'] });
  let id = 0, buffer = '', closed = false;
  let pending: { ok: (data: unknown) => void; fail: (err: Error) => void } | undefined;
  function close() {
    if (closed) return;
    closed = true;
    pending?.fail(new ApiError(409, setup));
    child.stdin.end();
    child.kill();
  }
  child.on('error', close).on('close', close);
  child.stdin.on('error', close);
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
    buffer += chunk;
    if (buffer.length > (probe ? 512_000 : 36_000_000)) return close();
    const lines = buffer.split('\n');
    buffer = lines.pop()!;
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const message = JSON.parse(line);
        if (message.id !== id || !pending) continue;
        if (message.error) pending.fail(new ApiError(409, setup));
        else pending.ok(message.result);
      } catch { close(); }
    }
  });
  const send = (data: object) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...data }) + '\n');
  async function rpc(method: string, params: object) {
    if (closed || pending) throw new ApiError(409, setup);
    const timer = setTimeout(close, probe ? 6000 : method === 'initialize' ? 8000 : 35000);
    try {
      return await new Promise<unknown>((ok, fail) => {
        pending = { ok, fail };
        send({ id: ++id, method, params });
      });
    } finally { clearTimeout(timer); pending = undefined; }
  }
  async function call(name: string, args: object = {}) {
    const parsed = response.safeParse(await rpc('tools/call', { name, arguments: args }));
    if (!parsed.success || parsed.data.isError) throw new ApiError(409, 'Studio could not perform ' + name + '. ' + setup);
    return parsed.data;
  }
  async function list() {
    const sessions = parseStudioList(await call('list_roblox_studios'));
    if (!sessions) throw new ApiError(409, setup);
    return sessions;
  }
  try {
    await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Slop Studio', version: '0.1.2' } });
    send({ method: 'notifications/initialized' });
    return { close, call, list };
  } catch (e) { close(); throw e; }
}

export async function activeStudio(expected?: string) {
  const connection = await connectStudio();
  try {
    const sessions = await connection.list();
    if (sessions.length > 1) throw new ApiError(409, 'Keep only the target place open in Roblox Studio, then retry.');
    const studio = sessions[0];
    if (!studio || studio.mode !== 'Edit') throw new ApiError(409, setup);
    if (expected !== undefined && studio.id !== expected) throw new ApiError(409, 'Studio session changed. Confirm the open place again.');
    return studio;
  } finally { connection.close(); }
}
