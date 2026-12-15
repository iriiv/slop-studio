import { execFile, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import path from 'node:path';
import { z } from 'zod';
import type { IntegrationStatus } from '../../../shared/types';
import type { CmdResult } from '../lib/exec';
import { DATA_DIR } from '../config';
import { readFileText, writeFileAtomic } from '../lib/fsx';

const execute = promisify(execFile);

// Portable Windows builds have versioned filenames and no PATH entry.
// Inspect their version resources without launching a discovered executable.
const editorPath = path.join(DATA_DIR, 'godot-editor-path.txt');

export async function selectEditor(file: string) {
  const editor = await windowsEditor(file);
  if (!editor || editor.exe !== file) return false;
  await writeFileAtomic(editorPath, file);
  return true;
}

async function windowsEditor(selected?: string) {
  const previous = selected ?? (await readFileText(editorPath))?.trim() ?? '';
  const script = String.raw`
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    $name = [IO.Path]::GetFileNameWithoutExtension($env:SLOP_PREVIOUS_EDITOR)
    $paths = @(Get-Process -ErrorAction SilentlyContinue |
      Where-Object { ($_.ProcessName -eq $name -or $_.ProcessName -like 'Godot*') -and $_.Path -and $_.Path -notlike '*_console.exe' } |
      ForEach-Object { $_.Path })
    foreach ($file in (@($env:SLOP_PREVIOUS_EDITOR) + $paths)) {
      if (!$file -or $file -notmatch '^[A-Za-z]:\\.+\.exe$') { continue }
      try {
        $info = [Diagnostics.FileVersionInfo]::GetVersionInfo($file)
        if ($info.ProductName -eq 'Godot Engine' -and $info.FileMajorPart -eq 4) {
          @{ exe = $file; version = $info.FileVersion; running = ($paths -contains $file) } | ConvertTo-Json -Compress
          break
        }
      } catch { continue }
    }`;
  try {
    const { stdout } = await execute('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true, timeout: 5000, maxBuffer: 65536,
      env: { ...process.env, SLOP_PREVIOUS_EDITOR: previous },
    });
    if (!stdout.trim()) return null;
    const editor = z.object({ exe: z.string(), version: z.string(), running: z.boolean() }).parse(JSON.parse(stdout));
    if (!selected && editor.exe !== previous) await writeFileAtomic(editorPath, editor.exe).catch(() => {});
    return editor;
  } catch { return null; }
}

async function installation() {
  if (process.platform === 'win32') {
    const editor = await windowsEditor();
    if (editor) return editor;
  }
  const override = process.env.GODOT_PATH?.trim();
  const candidates = override ? [override] : ['godot4', 'godot', 'godot_console'];
  if (!override && process.platform === 'darwin') candidates.push('/Applications/Godot.app/Contents/MacOS/Godot');
  for (const exe of candidates) {
    try {
      const { stdout } = await execute(exe, ['--headless', '--version'], {
        windowsHide: true, timeout: 3500, maxBuffer: 65536,
      });
      const version = /^4\.\d+(?:\.\d+)?(?:[.\w+-]*)$/m.exec(stdout.trim())?.[0];
      if (version) return { exe, version };
    } catch { /* Continue to the next standard executable. */ }
  }
  return null;
}

export async function findGodot(): Promise<string | null> {
  return (await installation())?.exe ?? null;
}

export async function checkGodot(): Promise<IntegrationStatus> {
  const installed = await installation();
  return {
    id: 'godot', title: 'Godot 4', state: installed ? 'ok' : 'missing',
    detail: installed ? ('running' in installed ? installed.running ? 'Editor running' : 'Editor installed' : 'Headless CLI ready') + ' · ' + installed.version
      : 'On Windows, open Godot 4 and check again. You can also set GODOT_PATH. Creating files works offline.',
    skillId: installed ? null : 'godot-setup', checkedAt: new Date().toISOString(),
  };
}

const server = z.object({
  name: z.string(), enabled: z.boolean().optional(),
  transport: z.object({
    type: z.string(), command: z.string().optional(), args: z.array(z.string()).nullish(), url: z.string().optional(),
  }),
});
type Transport = z.infer<typeof server>['transport'];
type Request = { jsonrpc: '2.0'; method: string; id?: number; params?: object };
const protocolVersion = '2025-06-18';

async function handshake(send: (request: Request) => Promise<unknown>) {
  const initialized = await send({ jsonrpc: '2.0', method: 'initialize', id: 1,
    params: { protocolVersion, capabilities: {}, clientInfo: { name: 'Slop Studio', version: '0.1.1' } } });
  z.object({ protocolVersion: z.string().min(1), capabilities: z.object({ tools: z.object({}) }) }).parse(initialized);
  await send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  const tools = await send({ jsonrpc: '2.0', method: 'tools/list', id: 2, params: {} });
  const list = z.object({ tools: z.array(z.object({ name: z.string() })) }).parse(tools);
  return list.tools.some(t => /godot|^(?:get_project_info|run_project|create_scene|launch_editor)$/i.test(t.name));
}

// Only launch a script explicitly trusted by the local studio owner. No commands,
// shell arguments, credentials or environment variables are copied from Codex.
async function probeNode(script: string) {
  const child = spawn(process.execPath, [script], {
    env: process.versions.electron ? { ...process.env, ELECTRON_RUN_AS_NODE: '1' } : process.env,
    windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], cwd: path.dirname(script),
  });
  const lines = createInterface({ input: child.stdout });
  const iterator = lines[Symbol.asyncIterator]();
  const stop = () => { lines.close(); child.kill(); };
  child.on('error', stop);
  child.stdin.on('error', stop);
  child.stdout.on('error', stop);
  let bytes = 0;
  child.stdout.on('data', chunk => { if ((bytes += chunk.length) > 512000) stop(); });
  const timer = setTimeout(stop, 5000);
  try {
    return await handshake(async request => {
      child.stdin.write(JSON.stringify(request) + '\n');
      if (!request.id) return;
      for (;;) {
        const { done, value } = await iterator.next();
        if (done) throw new Error('No MCP response');
        const packet = JSON.parse(value);
        if (packet.id === request.id) return packet.result;
      }
    });
  } finally { clearTimeout(timer); stop(); }
}

async function probeLocal(url: URL) {
  const signal = AbortSignal.timeout(5000);
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
  try {
    return await handshake(async request => {
      const response = await fetch(url, { method: 'POST', headers, signal, redirect: 'error', body: JSON.stringify(request) });
      const reader = response.body?.getReader();
      try {
        if (!response.ok) throw new Error('MCP request failed');
        const session = response.headers.get('mcp-session-id');
        if (session) headers['Mcp-Session-Id'] = session;
        if (!request.id || !reader) return;
        const sse = response.headers.get('content-type')?.includes('text/event-stream');
        const decoder = new TextDecoder();
        let data = '';
        for (;;) {
          const { value, done } = await reader.read();
          data += decoder.decode(value, { stream: !done });
          if (data.length > 512000) throw new Error('Oversize MCP response');
          const events = sse ? data.split(/\r?\n\r?\n/) : [data];
          data = done ? '' : events.pop()!;
          for (const event of events) {
            const body = sse ? event.split(/\r?\n/).filter(v => v.startsWith('data:')).map(v => v.slice(5)).join('\n') : event;
            if (!body.trim()) continue;
            const packet = JSON.parse(body);
            if (packet.id !== request.id) continue;
            if (request.id === 1) headers['MCP-Protocol-Version'] = packet.result.protocolVersion;
            return packet.result;
          }
          if (done) throw new Error('No matching MCP response');
        }
      } finally { await reader?.cancel(); }
    });
  } finally {
    if (headers['Mcp-Session-Id']) {
      void fetch(url, { method: 'DELETE', headers, signal, redirect: 'error' }).then(r => r.body?.cancel()).catch(() => {});
    }
  }
}

async function probe(transport: Transport) {
  const script = process.env.GODOT_MCP_SCRIPT;
  if (transport.type === 'stdio' && script && path.isAbsolute(script) && /\.(?:mjs|cjs|js)$/i.test(script)
    && /^(?:node|node\.exe)$/i.test(transport.command ?? '') && transport.args?.length === 1
    && path.isAbsolute(transport.args[0]) && path.relative(script, transport.args[0]) === '') return probeNode(script);
  if (transport.type === 'streamable_http' && transport.url) {
    const url = new URL(transport.url);
    if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && !url.username && !url.password
      && ['http:', 'https:'].includes(url.protocol)) return probeLocal(url);
  }
  return null;
}

export async function checkGodotMcp(list: Promise<CmdResult>): Promise<IntegrationStatus> {
  const status = (state: IntegrationStatus['state'], detail: string): IntegrationStatus => ({
    id: 'godotMcp', title: 'Godot MCP', state, detail, skillId: state === 'ok' ? null : 'godot-mcp',
    checkedAt: new Date().toISOString(),
  });
  try {
    const { code, stdout } = await list;
    if (code !== 0) return status('warn', 'Check Codex CLI to inspect this optional connection.');
    const entries = z.array(z.unknown()).parse(JSON.parse(stdout))
      .map(entry => server.safeParse(entry).data).filter(entry => entry && /godot/i.test(entry.name));
    if (!entries.length) return status('missing', 'Optional · Add a Godot MCP server to Codex for extra tools.');
    const active = entries.find(entry => entry?.enabled !== false);
    if (!active) return status('warn', 'Godot MCP is disabled in Codex.');
    const ready = await probe(active.transport);
    if (ready === null) return status('warn', 'Registered in Codex. See the guide to enable a local connection check.');
    if (ready) return status('ok', 'Server responded with Godot tools. Editor access depends on the plugin.');
  } catch { /* Never display server payloads or MCP config. */ }
  return status('warn', 'Could not verify the Godot tools. Check the MCP server and retry.');
}
