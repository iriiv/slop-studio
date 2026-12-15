import fs from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { z } from 'zod';
import { connectStudio, resultText } from '../integrations/liveStudio';
import { ApiError } from '../lib/errors';
import { hashText, newId, shortId } from '../lib/ids';
import { ensureDir, safeJoin } from '../lib/fsx';
import { savePreviews } from '../services/gallery';
import { store } from '../state/store';
import type { Emit, TaskContext, TaskResult } from '../services/tasks';
import type { Project } from '../../../shared/types';

const planSchema = z.object({
  summary: z.string().trim().min(1).max(1600),
  keys: z.array(z.enum(['W','A','S','D','Up','Down','Left','Right','Space','Return','R','E'])).min(1).max(12),
  client: z.string().trim().min(1).optional(),
  server: z.string().trim().min(1).optional(),
});
const slots = ['server','client'] as const;
const roots = { server: 'game.ServerScriptService', client: 'game.StarterPlayer.StarterPlayerScripts' };
const roles = { server: 'Script', client: 'LocalScript' };
type Previous = Partial<Record<typeof slots[number], string>>;

export async function studioRun(
  { project, task }: TaskContext, emit: Emit, signal: AbortSignal,
  read: (project: Project, file: string) => Promise<string | null>,
  generate: (sources: Previous) => Promise<string>,
): Promise<TaskResult> {
  const studio_id = task.studioId;
  const dev = task.kind === 'dev';
  if (!studio_id || (!dev && !project.studioBuild)) throw new ApiError(409, 'Confirm the Studio session and build first.');
  const mcp = await connectStudio();
  const call = (name: string, args: object = {}) => {
    signal.throwIfAborted();
    return mcp.call(name, { ...args, studio_id });
  };
  const requireMode = async (mode: string) => {
    signal.throwIfAborted();
    const [studio, extra] = await mcp.list();
    if (extra || studio?.id !== studio_id || studio.mode !== mode) {
      throw new ApiError(409, 'Studio session changed. Open the confirmed place in ' + mode + ' mode.');
    }
    return studio;
  };
  const shots: { filename: string; buffer: Buffer }[] = [];
  async function capture(label: string, mode: string) {
    await requireMode(mode);
    const result = await call('screen_capture', { capture_id: 'ScreenCapture_' + Date.now() });
    const image = result.content.find(p => p.type === 'image');
    if (!image?.data) throw new ApiError(409, 'Studio returned no screenshot. Keep the game viewport open.');
    const buffer = Buffer.from(image.data, 'base64');
    const ext = buffer[0] === 137 ? 'png' : buffer[0] === 255 ? 'jpg' : 'webp';
    await requireMode(mode);
    shots.push({ filename: label + '.' + ext, buffer });
    emit('status', 'Captured ' + label + ' in ' + mode + '.');
  }
  const files: string[] = [];
  const previous: Previous = {};
  const name = 'Slop_' + project.id.replace(/-/g, '');
  const build = dev ? newId() : project.studioBuild!;
  const pathFor = (slot: typeof slots[number]) => roots[slot] + '.' + name;
  async function verify(slot: typeof slots[number], source: string) {
    const script = await call('script_read', { target_file: pathFor(slot), should_read_entire_file: true });
    const text = resultText(script);
    // Studio may prefix script_read output with one-based line numbers.
    const normalized = text.replace(/\r/g, '').replace(/^\s*\d+[:|\t]\s?/gm, '');
    const lines = normalized.split('\n').map(line => line.trim());
    const expected = source.split('\n').map(line => line.trim());
    const start = lines.findIndex(line => line.endsWith(expected[0]));
    if (!text.replace(/\r/g, '').includes(source) &&
        (start < 0 || !expected.slice(1).every((line, i) => lines[start + i + 1] === line))) {
      throw new ApiError(409, 'Managed script differs in Studio. Open the matching place and check ' + pathFor(slot));
    }
  }
  let playRequested = false;
  try {
    const studio = await requireMode('Edit');
    emit('status', 'Connected to ' + studio.name + '. Keep Studio open.');
    for (const slot of slots) {
      const record = project.studioSources?.[slot];
      if (!record) continue;
      const source = await read(project, record.file);
      if (!source || hashText(source) !== record.hash) throw new ApiError(409, 'The saved source snapshot changed or is missing.');
      await verify(slot, source);
      previous[slot] = source;
    }
    if (!dev && !Object.keys(previous).length) throw new ApiError(409, 'No managed build to test.');
    await capture('01-before', 'Edit');
    const reply = await generate(previous);
    let plan: z.infer<typeof planSchema>;
    try { plan = planSchema.parse(JSON.parse(reply)); }
    catch { throw new ApiError(502, 'Codex returned an invalid Studio plan. No changes were made.'); }
    await requireMode('Edit');
    if (dev) {
      if (!plan.server && !plan.client) throw new ApiError(502, 'No runnable scripts returned.');
      await read(project, 'docs/worknotes/check.luau');
      await ensureDir(safeJoin(project.folder, 'docs/worknotes'));
      for (const slot of slots) {
        if (!plan[slot]) continue;
        const source = '-- Slop Studio ' + build + '\n' + plan[slot];
        const file = 'docs/worknotes/' + slot + '-' + shortId() + '-1.luau';
        if (Buffer.byteLength(source) > 99000 || await read(project, file) !== null) throw new ApiError(409, 'Invalid source snapshot.');
        await fs.writeFile(safeJoin(project.folder, file), source, { flag: 'wx' });
        files.push(file);
        await requireMode('Edit');
        emit('status', 'Editing ' + pathFor(slot));
        const edit = await call('multi_edit', {
          datamodel_type: 'Edit', file_path: pathFor(slot), ...(!previous[slot] && { className: roles[slot] }),
          edits: [{ old_string: previous[slot] ?? '', new_string: source }],
        });
        if (/^(error|failed)/i.test(resultText(edit))) throw new ApiError(409, 'Studio refused the script change.');
        await verify(slot, source);
        store.mutate(() => {
          (project.studioSources ??= {})[slot] = { file, hash: hashText(source) };
          task.files = [...files];
        });
        emit('file', 'Saved ' + file);
      }
      await capture('02-implemented', 'Edit');
    }
    for (const slot of slots) {
      const snapshot = project.studioSources?.[slot];
      if (!snapshot) continue;
      const script = await read(project, snapshot.file);
      if (!script || hashText(script) !== snapshot.hash) throw new ApiError(409, 'Source changed before Play.');
      await verify(slot, script);
    }
    await requireMode('Edit');
    emit('status', 'Starting Play in ' + studio.name);
    playRequested = true;
    await call('start_stop_play', { is_start: true });
    for (let i=0; i<30; i++) {
      await wait(500, undefined, { signal });
      if ((await mcp.list()).some(s => s.id === studio_id && s.mode === 'Play')) break;
    }
    await wait(2500, undefined, { signal });
    await capture('03-game', 'Play');
    emit('status', 'Testing controls: ' + plan.keys.join(' → '));
    await call('user_keyboard_input', { datamodel_type: 'Client',
      actions: plan.keys.flatMap(key_code => [{ action: 'keyPress', key_code }, { action: 'wait', wait_time_ms: 450 }]) });
    await wait(1200, undefined, { signal });
    await capture('04-after-input', 'Play');
    const output = resultText(await call('get_console_output')).slice(-1600);
    await requireMode('Play');
    await mcp.call('start_stop_play', { studio_id, is_start: false });
    playRequested = false;
    const description = [
      studio.name + ' · ' + (dev ? 'Development' : 'QA') + ' · ' + build.slice(0,8),
      'Check the Play frames before approving. Confirm the game responded correctly to ' + plan.keys.join(' → ') + '.',
      'Planned behavior: ' + plan.summary, 'Studio output: ' + (output || 'No output returned.'),
    ].join('\n\n');
    const item = await savePreviews(project, { kind: 'art', title: task.title, description }, task, shots, () => signal.throwIfAborted());
    item.playtest = { build, kind: dev ? 'dev' : 'qa', place: studio.name };
    return { status: 'review', summary: 'Play session captured. Review actual behavior in References before approving.', files, item };
  } finally {
    try {
      if (playRequested) await mcp.call('start_stop_play', { studio_id, is_start: false });
    } finally { mcp.close(); }
  }
}
