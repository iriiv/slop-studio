import { spawn } from 'node:child_process';
import { realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { z } from 'zod';
import { MODEL_ID } from '../../../shared/models';
import { ApiError } from '../lib/errors';
import { store } from '../state/store';
import { codexConfigArgs, codexExecutable, codexSignal } from './codexRuntime';

type ThreadOptions = {
  cwd: string;
  name: string;
  instructions: string;
  signal: AbortSignal;
  model?: string;
};

type TurnOptions = ThreadOptions & {
  onImage?: (image: ImageOutput) => void;
  threadId?: string;
  prompt: string;
  timeout: number;
  frames?: Buffer[];
  onThread: (id: string) => void;
  onDelta?: (text: string) => void;
};

type Message = { role: 'user' | 'assistant'; text: string };
export type ImageOutput = { savedPath?: string | null; result?: string | null };
const threadIdSchema = z.uuid();
const threadSchema = z.object({
  id: threadIdSchema, cwd: z.string(), ephemeral: z.literal(false),
  status: z.object({ type: z.string() }),
});
const itemSchema = z.object({
  type: z.string(), text: z.string().optional(), phase: z.string().nullish(),
  content: z.unknown().optional(),
  savedPath: z.string().nullish(), result: z.unknown().optional(), status: z.unknown().optional(),
});
const turnSchema = z.object({ id: z.string(), status: z.string(), error: z.unknown(), items: z.array(itemSchema) });
const envelope = z.object({
  id: z.union([z.number(), z.string()]).nullish(), result: z.unknown().optional(), error: z.unknown().optional(),
  method: z.string().optional(), params: z.record(z.string(), z.unknown()).optional(),
});
type Packet = z.infer<typeof envelope>;
type Rpc = {
  request: (method: string, params: object) => Promise<unknown>;
  receive: () => Promise<Packet>;
  interrupt?: { threadId: string; turnId: string };
};

// Never pass stderr, config contents, local paths or server error payloads to the HTTP client.
function failure(error: unknown, model?: string) {
  const reason = JSON.stringify(error) ?? '';
  if (/rate.?limit|usage.?limit|quota|\b429\b/i.test(reason)) {
    return new ApiError(429, 'Codex has reached its usage limit. Try again later.');
  }
  if (/active writer|thread.{0,100}already (?:running|active)/i.test(reason)) {
    return new ApiError(409, 'Another Codex session has this chat open. Finish the turn and close that chat before retrying.');
  }
  if (model && /model.{0,140}(?:not.?found|unsupported|not available|not supported|unavailable|does not exist)|unsupported.?model/i.test(reason)) {
    return new ApiError(409, 'Codex could not use ' + model + '. Refresh models in Settings and choose another model.');
  }
  if (/thread.{0,100}not found|no rollout found|no session found/i.test(reason)) {
    return new ApiError(404, 'Codex could not find this thread in the current profile.');
  }
  if (/ENOENT|unknown method|method not found|unexpected argument/i.test(reason)) {
    return new ApiError(503, 'Install the latest Codex CLI and sign in with codex login.');
  }
  return new ApiError(502, 'Codex could not answer. Check your connection and run codex login status.');
}

// A short-lived stdio connection owns one operation. Only the Codex thread persists.
// Serialize requests so an interrupted turn can never be replayed automatically.
async function withServer<T>(folder: string, signal: AbortSignal, timeout: number, model: string | undefined,
  operation: (rpc: Rpc, cwd: string) => Promise<T>, generateImage = false): Promise<T> {
  if (store.state.settings.codexEnabled === false) throw new ApiError(409, 'Enable Codex in Settings first.');
  if (!path.isAbsolute(folder)) throw new ApiError(400, 'Choose a project folder first.');
  // Codex can persist a canonical path even when thread/start echoed an alias
  // (e.g. /var vs /private/var on macOS). Use one path for trust, lookup and resume.
  const cwd = await realpath(folder).catch(() => {
    throw new ApiError(409, 'Could not open the project folder. Check its location and permissions.');
  });
  if (model && !MODEL_ID.test(model)) throw new ApiError(400, 'Check the model ID in Settings.');
  const cancel = AbortSignal.any([signal, codexSignal, AbortSignal.timeout(timeout)]);
  const canceled = () => signal.aborted || codexSignal.aborted
    ? new ApiError(499, 'Codex request canceled.') : new ApiError(504, 'Codex timed out. Try a shorter request.');
  if (cancel.aborted) throw canceled();

  // app-server lacks exec's --ignore-user-config. Keep project layers untrusted
  // for this process only and keep the CLI's normal account and thread store.
  const config = generateImage ? codexConfigArgs.map(arg =>
    arg === 'features.image_generation=false' ? 'features.image_generation=true' : arg) : codexConfigArgs;
  const args = ['app-server', '--stdio', ...config,
    '-c', 'sandbox_mode="read-only"', '-c', 'notify=[]', '-c', 'features.skip_host_skill_discovery=true',
    '-c', 'agents.max_depth=0',
    '-c', 'projects={' + JSON.stringify(cwd) + '={trust_level="untrusted"}}'];
  // Use the CLI's own login. Studio's provider keys and unrelated project
  // environment variables are never needed by this process.
  const allowed = /^(?:PATH|PATHEXT|HOME|USERPROFILE|APPDATA|LOCALAPPDATA|PROGRAMDATA|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|TMPDIR|LANG|LC_ALL|CODEX_HOME|XDG_(?:CONFIG|DATA|STATE|CACHE)_HOME|XDG_RUNTIME_DIR|DBUS_SESSION_BUS_ADDRESS|HTTPS?_PROXY|NO_PROXY|SSL_CERT_(?:FILE|DIR))$/i;
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => allowed.test(key)));
  const child = spawn(codexExecutable(), args, { cwd: tmpdir(), env, shell: false, windowsHide: true });
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const iterator = lines[Symbol.asyncIterator]();
  let diagnostics = '';
  let id = 0;
  const early: Packet[] = [];
  const stop = () => lines.close();
  child.stderr.setEncoding('utf8').on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-4096); });
  child.once('error', (err) => { diagnostics = err.message; stop(); });
  child.stdin.on('error', stop);
  child.stderr.on('error', stop);
  lines.on('error', stop);
  cancel.addEventListener('abort', stop, { once: true });

  const send = (packet: object) => child.stdin.write(JSON.stringify(packet) + '\n');
  async function next() {
    if (cancel.aborted) throw canceled();
    const line = await iterator.next();
    if (cancel.aborted) throw canceled();
    if (line.done) throw failure(diagnostics, model);
    const packet = envelope.parse(JSON.parse(line.value));
    if (packet.method && packet.id != null) {
      // No app-server callback (including approval and tool requests) is allowed.
      send({ id: packet.id, error: { code: -32601, message: 'Unsupported Studio request' } });
      throw new ApiError(502, 'Codex requested an unsupported operation.');
    }
    return packet;
  }
  const rpc: Rpc = {
    async request(method, params) {
      if (cancel.aborted) throw canceled();
      send({ id: ++id, method, params });
      for (;;) {
        const packet = await next();
        if (packet.id === id) {
          if (packet.error) throw failure(packet.error, model);
          return packet.result;
        }
        // A fast turn can start streaming before its JSON-RPC response arrives.
        if (method === 'turn/start' && packet.method) early.push(packet);
      }
    },
    receive: async () => early.shift() ?? next(),
  };
  try {
    await rpc.request('initialize', { clientInfo: { name: 'slop_studio', title: 'Slop Studio', version: '0.1.2' },
      capabilities: { experimentalApi: true } });
    send({ method: 'initialized', params: {} });
    return await operation(rpc, cwd);
  } catch (error) {
    if (cancel.aborted) throw canceled();
    if (error instanceof ApiError) throw error;
    throw new ApiError(502, 'Unexpected Codex response. Update Codex CLI and retry.');
  } finally {
    cancel.removeEventListener('abort', stop);
    lines.close();
    if (child.stdin.writable && rpc.interrupt) send({ id: ++id, method: 'turn/interrupt', params: rpc.interrupt });
    child.stdin.end();
    // Let Codex flush the rollout and release its writer lock before a new turn.
    if (child.exitCode === null && child.signalCode === null) {
      await new Promise<void>(resolve => {
        const kill = setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 1500);
        child.once('close', () => { clearTimeout(kill); resolve(); });
      });
    }
  }
}

async function checkThread(rpc: Rpc, threadId: string, cwd: string) {
  if (!threadIdSchema.safeParse(threadId).success) throw new ApiError(400, 'Invalid Codex thread ID.');
  const { thread } = z.object({ thread: threadSchema }).parse(await rpc.request('thread/read', { threadId }));
  if (thread.id !== threadId || path.relative(cwd, thread.cwd)) {
    throw new ApiError(409, 'This Codex thread belongs to a different project folder.');
  }
  return thread;
}

async function openThread(rpc: Rpc, options: ThreadOptions, threadId?: string) {
  const { cwd, name, instructions, model } = options;
  if (threadId !== undefined) {
    const thread = await checkThread(rpc, threadId, cwd);
    const last = await rpc.request('thread/turns/list', { threadId, limit: 1, itemsView: 'notLoaded', sortDirection: 'desc' });
    const { data } = z.object({ data: z.array(z.object({ status: z.string() })) }).parse(last);
    if (thread.status.type === 'active' || data[0]?.status === 'inProgress') {
      throw new ApiError(409, 'Wait for Codex to finish the current turn.');
    }
  }
  // Codex merges TOML tables. mcp_servers={} alone leaves inherited servers enabled.
  const { config } = z.object({ config: z.object({ mcp_servers: z.record(z.string(), z.unknown()).optional() }) })
    .parse(await rpc.request('config/read', { cwd }));
  const servers = Object.keys(config.mcp_servers ?? {}).map(key => [key, { enabled: false }]);
  const response = await rpc.request(threadId ? 'thread/resume' : 'thread/start', {
    ...(threadId ? { threadId, excludeTurns: true } : { ephemeral: false }),
    cwd, model: model || undefined, modelProvider: 'openai', developerInstructions: instructions,
    sandbox: 'read-only', approvalPolicy: 'never', config: { mcp_servers: Object.fromEntries(servers) },
  });
  const { thread } = z.object({
    thread: threadSchema, approvalPolicy: z.literal('never'),
    sandbox: z.object({ type: z.literal('readOnly'), networkAccess: z.literal(false) }),
  }).parse(response);
  if ((threadId && thread.id !== threadId) || path.relative(cwd, thread.cwd) || thread.status.type !== 'idle') {
    throw new ApiError(409, 'Codex could not open this project thread for a new turn.');
  }
  if (!threadId) await rpc.request('thread/name/set', { threadId: thread.id, name });
  return thread.id;
}

export function createThread(options: ThreadOptions): Promise<string> {
  return withServer(options.cwd, options.signal, 30_000, options.model, (rpc, cwd) => openThread(rpc, { ...options, cwd }));
}

export function listThreads(folder: string) {
  return withServer(folder, codexSignal, 30_000, undefined, async (rpc, cwd) => {
    const threads: { threadId: string; name: string; updatedAt: string; running: boolean }[] = [];
    const schema = z.object({
      data: z.array(threadSchema.extend({ name: z.string().nullish(), updatedAt: z.number() })),
      nextCursor: z.string().nullish(),
    });
    let cursor: string | null = null;
    do {
      const page = schema.parse(await rpc.request('thread/list', {
        cwd, cursor, archived: false, limit: 100, sortKey: 'updated_at', currentAccountOnly: true,
        sourceKinds: ['cli', 'vscode', 'appServer'],
      }));
      for (const thread of page.data) {
        if (path.relative(cwd, thread.cwd)) continue;
        threads.push({
          threadId: thread.id, name: thread.name?.trim() || 'Codex chat',
          updatedAt: new Date(thread.updatedAt * 1000).toISOString(), running: thread.status.type === 'active',
        });
      }
      cursor = page.nextCursor ?? null;
    } while (cursor);
    return threads;
  });
}

export function runThread(options: TurnOptions): Promise<string> {
  const { signal, timeout, model, prompt, frames = [] } = options;
  return withServer(options.cwd, signal, timeout, model, async (rpc, cwd) => {
    // Codex keeps the first developer message on resume. Put changing guidance
    // in the turn itself, separate from the question displayed in Desktop.
    const threadId = await openThread(rpc, {
      ...options, cwd, instructions: options.onImage
        ? 'Use only the built-in image_gen tool, exactly once. Follow Studio guidance. No delegation, shell commands or file access.'
        : 'Answer in text. Follow the latest Studio guidance. Do not use tools or delegate.',
    }, options.threadId);
    options.onThread(threadId);
    const input = [{ type: 'text', text: prompt, text_elements: [] }, ...frames.map(frame => {
      const type = frame[0] === 137 ? 'png' : frame[0] === 255 ? 'jpeg' : 'webp';
      return { type: 'image', url: 'data:image/' + type + ';base64,' + frame.toString('base64') };
    })];
    const started = await rpc.request('turn/start', { threadId, input, model: model || undefined, environments: [],
      additionalContext: { studio: { kind: 'application', value: options.instructions } },
    });
    const { turn: { id: turnId } } = z.object({ turn: z.object({ id: z.string() }) }).parse(started);
    rpc.interrupt = { threadId, turnId };
    let reply = '';
    let image: ImageOutput | undefined;
    function collect(item: z.infer<typeof itemSchema>) {
      if (item.type === 'agentMessage' && item.phase !== 'commentary' && item.text) reply = item.text;
      if (options.onImage && item.type === 'imageGeneration' && item.status === 'completed') {
        const result = typeof item.result === 'string' ? item.result : undefined;
        if (result || item.savedPath) image = { result: result || image?.result, savedPath: item.savedPath || image?.savedPath };
      }
    }
    for (;;) {
      const { method, params } = await rpc.receive();
      if (params?.threadId !== threadId) continue;
      if (method === 'turn/completed') {
        const turn = turnSchema.parse(params.turn);
        if (turn.id !== turnId) continue;
        rpc.interrupt = undefined;
        if (turn.status === 'interrupted') throw new ApiError(499, 'Codex request canceled.');
        if (turn.status !== 'completed') throw failure(turn.error, model);
        for (const item of turn.items) collect(item);
        if (options.onImage) {
          if (!image) throw new ApiError(502, 'Codex returned no image. Check image generation access and model support. No automatic retry.');
          options.onImage(image);
          return reply.trim() || 'Image ready';
        }
        if (!reply.trim()) throw new ApiError(502, 'Codex did not finish the answer. Try again.');
        return reply.trim();
      }
      if (params.turnId !== turnId) continue;
      if (method === 'item/agentMessage/delta' && typeof params.delta === 'string') options.onDelta?.(params.delta);
      if (method === 'item/completed') {
        collect(itemSchema.parse(params.item));
      }
    }
  }, !!options.onImage);
}

export function readThread(threadId: string, folder: string): Promise<Message[]> {
  return withServer(folder, codexSignal, 30_000, undefined, async (rpc, cwd) => {
    await checkThread(rpc, threadId, cwd);
    const messages: Message[] = [];
    let cursor: string | null = null;
    do {
      const response = await rpc.request('thread/turns/list', { threadId, cursor, limit: 50, sortDirection: 'asc', itemsView: 'full' });
      const page = z.object({ data: z.array(turnSchema), nextCursor: z.string().nullish() }).parse(response);
      for (const turn of page.data) {
        for (const item of turn.items) {
          if (item.type === 'userMessage' && Array.isArray(item.content)) {
            const text = item.content.filter(c => c?.type === 'text' && typeof c.text === 'string').map(c => c.text).join('\n');
            if (text) messages.push({ role: 'user', text });
          }
          if (item.type === 'agentMessage' && item.phase !== 'commentary' && item.text) {
            messages.push({ role: 'assistant', text: item.text });
          }
        }
      }
      cursor = page.nextCursor ?? null;
    } while (cursor);
    return messages;
  });
}
