import { spawn } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { z } from 'zod';
import { MODEL_ID, MODEL_TIERS, autoTiers, type ModelCatalog, type TierModels } from '../../../shared/models';
import { bus, store } from '../state/store';
import { codexExecutable } from './codexRuntime';

type Model = ModelCatalog['models'][number];
const modelItem = z.object({
  model: z.string().optional(), id: z.string().optional(), displayName: z.string().optional(),
  hidden: z.boolean().optional(), isDefault: z.boolean().optional(), inputModalities: z.array(z.string()).optional(),
});

export function visibleModels(items: unknown[]): Model[] {
  const models = new Map<string, Model>();
  for (const item of items) {
    const parsed = modelItem.safeParse(item);
    if (!parsed.success) continue;
    const row = parsed.data;
    const id = row.model || row.id;
    if (!id || !MODEL_ID.test(id) || row.hidden || models.has(id) || (row.inputModalities && !row.inputModalities.includes('text'))) continue;
    models.set(id, { id, name: row.displayName?.trim().slice(0, 100) || id, isDefault: !!row.isDefault });
  }
  return [...models.values()];
}

// Studio preferences, not price estimates. Select only IDs in the current catalog.
export function recommend(models: Model[]): TierModels {
  const fallback = models.find(m => m.isDefault)?.id ?? models[0]?.id ?? '';
  const first = (family: RegExp) => models.find(m => family.test(m.id))?.id;
  const balanced = first(/[-.]sol$/i) || first(/[-.]terra$/i) || fallback;
  return {
    light: first(/[-.]luna$/i) || first(/[-.](mini|nano|spark)$/i) || first(/[-.]terra$/i) || balanced,
    balanced,
    smart: first(/[-.]astra$/i) || first(/[-.]pro$/i) || fallback,
  };
}

// The local CLI writes picker visibility into its cache. Never expose identity or model instructions.
export async function readPickerCache(home = process.env.CODEX_HOME || path.join(homedir(), '.codex')): Promise<Model[]> {
  try {
    const file = path.join(home, 'models_cache.json');
    const info = await stat(file);
    if (!info.isFile() || info.size > 16 * 1024 * 1024) return [];
    const data = JSON.parse(await readFile(file, 'utf8'));
    const list = z.array(z.object({
      slug: z.string(), display_name: z.string().optional(), visibility: z.string(),
      input_modalities: z.array(z.string()).optional(),
    })).parse(data.models);
    return visibleModels(list.map(m => ({
      model: m.slug, displayName: m.display_name, hidden: m.visibility !== 'list', inputModalities: m.input_modalities,
    })));
  } catch { return []; }
}

const page = z.object({ data: z.array(z.unknown()), nextCursor: z.string().nullish() });

// A short-lived app-server connection on stdin/stdout. No thread, turn, tool or prompt is created.
export function listCodexModels(): Promise<Model[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(codexExecutable(), ['app-server', '--stdio', '-c', 'mcp_servers={}', '-c', 'features.plugins=false'], {
      cwd: tmpdir(), shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
    });
    const lines = createInterface({ input: child.stdout });
    const items: unknown[] = [];
    let request = 1;
    let settled = false;
    const fail = () => finish([]);
    const timer = setTimeout(fail, 9000);
    function finish(models: Model[]) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      lines.close();
      child.stdin.end();
      if (child.exitCode === null) child.kill();
      if (models.length) resolve(models);
      else reject(new Error('Codex did not return a model list.'));
    }
    const send = (msg: object) => child.stdin.write(JSON.stringify(msg) + '\n');
    child.once('error', fail);
    child.once('exit', fail);
    child.stdin.on('error', fail);
    lines.on('error', fail);
    lines.on('line', (line) => {
      if (settled) return;
      try {
        const response = JSON.parse(line);
        if (response?.id !== request) return;
        if (response.error) return fail();
        let cursor: string | undefined;
        if (request === 1) send({ method: 'initialized', params: {} });
        else {
          const result = page.parse(response.result);
          items.push(...result.data);
          if (!result.nextCursor || request >= 9) return finish(visibleModels(items));
          cursor = result.nextCursor;
        }
        send({ id: ++request, method: 'model/list', params: { includeHidden: false, limit: 100, cursor } });
      } catch { fail(); }
    });
    send({ id: request, method: 'initialize', params: {
      clientInfo: { name: 'slop_studio', title: 'Slop Studio', version: '0.1.2' },
    } });
  });
}

export async function discoverModels(live = listCodexModels, cached = readPickerCache): Promise<ModelCatalog> {
  try {
    const models = await live();
    if (models.length) return { source: 'codex', models, recommended: recommend(models) };
  } catch { /* Offline or older CLI. */ }
  const models = await cached();
  if (models.length) return { source: 'cache', models, recommended: recommend(models),
    message: 'Showing the local Codex cache. Refresh to retry the live list.' };
  return { source: 'unavailable', models: [], recommended: autoTiers(),
    message: 'No model list available. Enter model IDs or let Codex choose its default.' };
}

let current: ModelCatalog | undefined;
let expires = 0;
let pending: Promise<ModelCatalog> | undefined;

function publish(models: TierModels) {
  const settings = store.state.settings;
  if (MODEL_TIERS.every(tier => settings.autoModels?.[tier] === models[tier])) return;
  settings.autoModels = models;
  // The catalog is runtime state, never write it into a director's stored preferences.
  bus.emit('change');
}

export async function primeCatalog() {
  if (!store.state.settings.codexEnabled) return;
  // A fresh install can be used entirely offline. Only an enabled Codex project
  // or its settings should launch the CLI to discover models.
  const cached = await readPickerCache();
  if (cached.length) publish(recommend(cached));
}

export function getModelCatalog(refresh = false): Promise<ModelCatalog> {
  if (pending) return pending;
  if (!refresh && current && Date.now() < expires) return Promise.resolve(current);
  pending = discoverModels().then(result => {
    current = result;
    expires = Date.now() + (result.source === 'codex' ? 300_000 : 30_000);
    publish(result.recommended);
    return result;
  }).finally(() => { pending = undefined; });
  return pending;
}
