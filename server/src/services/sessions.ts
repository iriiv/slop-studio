import { MODEL_ID } from '../../../shared/models';
import type { Project } from '../../../shared/types';
import { ApiError } from '../lib/errors';
import { now } from '../lib/ids';
import { store } from '../state/store';
import { codexSignal, type CodexRunner } from './codexRuntime';
import { createThread, listThreads, readThread, runThread, type ImageOutput } from './codexBridge';

type Entry = NonNullable<Project['codexSessions']>[string];
type Messages = Awaited<ReturnType<typeof readThread>>;
type Job = { controller: AbortController; live: string; creating?: Promise<void> };
const jobs = new Map<string, Job>();
const reads = new Map<string, Promise<Messages>>();
const externalActivity = new Map<string, number>();
const cache = new Map<string, { at: number; messages: Messages }>();
export const chatNames = { assistant: 'Studio Assistant', interview: 'Reception', art: 'Store artwork' };

const enabled = (p: Project) => p.assistant !== 'local' && store.state.settings.codexEnabled;
const scope = () => store.state.settings.codexProjectContext === false ? 'limited:' : 'project:';
const jobId = (p: Project, key: string) => p.id + '/' + scope() + key;
const failure = (err: unknown) => err instanceof ApiError ? err.message :
  'Could not sync with Codex. Check the CLI and your sign-in, then retry.';

function entryFor(project: Project, key: string, label: string) {
  if (!enabled(project)) throw new ApiError(403, 'Enable Codex for this project first.');
  if (!/^[\w-]{1,160}$/.test(key)) throw new ApiError(400, 'Invalid session key.');
  const id = scope() + key;
  const name = (project.name + ' · ' + label).replace(/[\r\n]+/g, ' ').slice(0, 180);
  return (project.codexSessions ??= {})[id] ??= { name, updatedAt: now() };
}

function update(entry: Entry, patch: Partial<Entry>) {
  store.mutate(() => Object.assign(entry, patch, { updatedAt: now() }));
}

export function cancelSessions(project?: Project) {
  for (const [id, job] of jobs) {
    if (!project || id.startsWith(project.id + '/')) job.controller.abort();
  }
  cache.clear();
}

// Create the project chats without sending a model request. The first turn can retry a failed setup.
export function setupSessions(project: Project) {
  if (!enabled(project)) return;
  for (const key of ['interview', 'assistant'] as const) {
    const id = jobId(project, key);
    const entry = entryFor(project, key, chatNames[key]);
    if (entry.threadId || jobs.has(id)) continue;
    const job: Job = { controller: new AbortController(), live: '' };
    jobs.set(id, job);
    update(entry, { error: undefined });
    const signal = AbortSignal.any([codexSignal, job.controller.signal, AbortSignal.timeout(20000)]);
    job.creating = createThread({
      cwd: project.folder, name: entry.name, signal,
      instructions: 'Help the game designer discuss the game. Do not edit files or run tools.',
    }).then(threadId => {
      if (!signal.aborted) update(entry, { threadId });
    }).catch(error => update(entry, { error: failure(error) }))
      .finally(() => jobs.delete(id));
  }
}

export function listSessions(project: Project) {
  if (!enabled(project)) return { mode: 'disabled', sessions: [] };
  const prefix = scope();
  const sessions = Object.entries(project.codexSessions ?? {}).filter(([k]) => k.startsWith(prefix))
    .map(([k, entry]) => {
      const key = k.slice(prefix.length);
      const live = entry.threadId && (externalActivity.get(entry.threadId) ?? 0) > Date.now();
      const status = jobs.has(jobId(project, key)) || live ? 'running' : entry.error ? 'error' : 'idle';
      return { key, ...entry, status };
    }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return { mode: 'codex', sessions };
}

// Never accept a Desktop thread ID from an HTTP caller. Discovery is limited to this game's cwd.
export async function discoverSessions(project: Project) {
  if (!enabled(project) || scope() !== 'project:') return listSessions(project);
  const found = await listThreads(project.folder);
  if (!enabled(project) || scope() !== 'project:') return listSessions(project);
  store.mutate(() => {
    const records = project.codexSessions ??= {};
    const known = new Map(Object.entries(records).map(([k, v]) => [v.threadId, k]));
    for (const { threadId, name, updatedAt, running } of found) {
      if (!/^[\da-f-]{36}$/i.test(threadId)) continue;
      const existing = known.get(threadId);
      if (existing && !existing.startsWith('project:')) continue;
      const key = existing ?? 'project:desktop-' + threadId;
      if (running) externalActivity.set(threadId, Date.now() + 15000);
      else externalActivity.delete(threadId);
      const record = records[key] ??= { threadId, name: 'Desktop chat', updatedAt };
      if (updatedAt > record.updatedAt) record.updatedAt = updatedAt;
      if (name) record.name = name.slice(0, 180);
    }
  });
  return listSessions(project);
}

export async function transcript(project: Project, key: string) {
  if (!enabled(project)) throw new ApiError(403, 'Codex is off.');
  const prefix = scope();
  const entry = project.codexSessions?.[prefix + key];
  const job = jobs.get(jobId(project, key));
  const threadId = entry?.threadId;
  if (!threadId) return { messages: [], error: entry?.error, live: job?.live };
  const previous = cache.get(threadId);
  if (job || (previous && Date.now() - previous.at < 2000)) {
    return { messages: previous?.messages ?? [], live: job?.live, error: entry.error };
  }
  let read = reads.get(threadId);
  if (!read) {
    read = readThread(threadId, project.folder).finally(() => reads.delete(threadId));
    reads.set(threadId, read);
  }
  try {
    const messages = await read;
    if (scope() !== prefix || !enabled(project)) return { messages: [] };
    if (cache.size >= 24) cache.delete(cache.keys().next().value!);
    cache.set(threadId, { at: Date.now(), messages });
    return { messages, error: entry.error };
  } catch (error) {
    if (scope() !== prefix || !enabled(project)) return { messages: [] };
    return { messages: previous?.messages ?? [], error: failure(error) };
  }
}

export async function sessionTurn(project: Project, key: string, label: string, prompt: string,
  request: AbortSignal, instructions: string, timeout: number, model = '', frames: Buffer[] = [],
  onImage?: (image: ImageOutput) => void) {
  if (model && !MODEL_ID.test(model)) throw new ApiError(400, 'Check the model ID in Settings.');
  const id = jobId(project, key);
  const prefix = scope();
  const creating = jobs.get(id)?.creating;
  if (creating) await creating;
  if (jobs.has(id)) throw new ApiError(409, 'Wait for the current Codex turn to finish.');
  if (scope() !== prefix) throw new ApiError(409, 'Project context changed. Please retry.');
  const entry = entryFor(project, key, label);
  const job: Job = { controller: new AbortController(), live: '' };
  const signal = AbortSignal.any([request, codexSignal, job.controller.signal]);
  signal.throwIfAborted();
  jobs.set(id, job);
  update(entry, { error: undefined });
  try {
    return await runThread({
      cwd: project.folder, name: entry.name, threadId: entry.threadId, instructions, prompt, signal, timeout, model, frames, onImage,
      onThread: threadId => {
        if (threadId !== entry.threadId) {
          update(entry, { threadId });
          void store.flush();
        }
      },
      onDelta: text => { job.live = (job.live + text).slice(-60000); },
    });
  } catch (err) {
    const message = signal.aborted ? 'Codex turn interrupted.' : failure(err);
    update(entry, { error: message });
    throw err instanceof ApiError ? err : new ApiError(502, message);
  } finally {
    if (entry.threadId) cache.delete(entry.threadId);
    jobs.delete(id);
    update(entry, {});
  }
}

// Existing workers parse the final agent_message and turn.completed event.
export function sessionRunner(project: Project, key: string, name: string): CodexRunner {
  return async (prompt, signal, instructions = '', timeout = 90000, model = '', frames = []) => {
    const text = await sessionTurn(project, key, name, prompt, signal, instructions, timeout, model, frames);
    return JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text } }) +
      '\n' + JSON.stringify({ type: 'turn.completed' });
  };
}
