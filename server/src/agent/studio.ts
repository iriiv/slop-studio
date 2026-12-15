import { reviewNote } from '../../../shared/reviewNote';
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
  assess: (report: string, frames: Buffer[]) => Promise<string>,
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
  type Slot = typeof slots[number];
  const clean = (text: string) => text.replace(/\r/g, '').replace(/\n$/, '');
  async function readStudio(slot: Slot) {
    const script = await call('script_read', { target_file: pathFor(slot), should_read_entire_file: true });
    const lines = clean(resultText(script)).split('\n');
    // Remove only sequential line labels, never indentation or numbers in Luau.
    const numbered = lines.map((line, i) => line.replace(new RegExp('^ *' + (i + 1) + '(?:\u2192|[:|\t] ?)'), ''));
    return numbered.every((line, i) => line !== lines[i]) ? numbered.join('\n') : lines.join('\n');
  }
  async function verify(slot: Slot, source: string) {
    for (const delay of [0, 300, 900]) {
      if (delay) await wait(delay, undefined, { signal });
      if (await readStudio(slot) === clean(source)) return;
    }
    throw new ApiError(409, 'Studio has different code. Your edits were preserved. Check ' + pathFor(slot));
  }
  // Recover a write interrupted between multi_edit and saving the verified snapshot.
  async function recover(slot: Slot, expected?: string) {
    const dir = 'docs/worknotes/';
    await read(project, dir + 'check.luau');
    const names = await fs.readdir(safeJoin(project.folder, 'docs/worknotes')).catch((e) => {
      if (e.code === 'ENOENT') return [] as string[];
      throw e;
    });
    const candidates = names.filter(n => n.startsWith(slot + '-') && /^(server|client)-[a-f0-9]{8}-1\.luau$/.test(n));
    if (!candidates.length) return;
    const actual = await readStudio(slot).catch(err => {
      if (expected || signal.aborted) throw err;
      return '';
    });
    if (!actual || actual === clean(expected ?? '')) return;
    if (!actual.startsWith('-- Slop Studio ')) {
      if (!expected && /^(error|failed|no script|script not found)/i.test(actual)) return;
      throw new ApiError(409, 'Studio has different code. Your edits were preserved.');
    }
    for (const filename of candidates) {
      const file = dir + filename;
      const source = await read(project, file);
      if (!source || clean(source) !== actual) continue;
      if (expected && !task.files.includes(file)) break;
      store.mutate(() => {
        (project.studioSources ??= {})[slot] = { file, hash: hashText(source) };
        if (!task.files.includes(file)) task.files.push(file);
      });
      emit('handoff', 'Recovered the last saved work in Studio.');
      return source;
    }
    throw new ApiError(409, 'Studio has different code. Your edits were preserved.');
  }
  let playRequested = false;
  try {
    const studio = await requireMode('Edit');
    emit('status', 'Connected to ' + studio.name + '. Keep Studio open.');
    for (const slot of slots) {
      const record = project.studioSources?.[slot];
      if (!record) {
        const recovered = dev && await recover(slot);
        if (recovered) previous[slot] = recovered;
        continue;
      }
      const source = await read(project, record.file);
      if (!source || hashText(source) !== record.hash) throw new ApiError(409, 'The saved source snapshot changed or is missing.');
      const recovered = dev && await recover(slot, source);
      if (!recovered) await verify(slot, source);
      previous[slot] = recovered || source;
    }
    if (!dev && !Object.keys(previous).length) throw new ApiError(409, 'No managed build to test.');
    await capture('01-before', 'Edit');
    emit('handoff', dev ? 'Building the game in Studio' : 'Planning the playtest');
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
        store.mutate(() => { task.files = [...new Set([...task.files, file])]; });
        await requireMode('Edit');
        if (previous[slot]) await verify(slot, previous[slot]);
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
    emit('handoff', 'Starting Play in ' + studio.name);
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
    const output = task.autopilot && project.autoApprove
      ? resultText(await call('get_console_output')).split(/\r?\n/)
          .filter(line => /error|exception|attempt to|invalid argument|infinite yield|failed to/i.test(line))
          .slice(-3).map(line => line.slice(0, 160))
      : [];
    await requireMode('Play');
    await mcp.call('start_stop_play', { studio_id, is_start: false });
    playRequested = false;
    for (let i = 0; i < 24; i++) {
      if ((await mcp.list()).some(s => s.id === studio_id && s.mode === 'Edit')) break;
      await wait(400, undefined, { signal });
    }
    await requireMode('Edit');
    const report = JSON.stringify({ keys: plan.keys, expected: reviewNote(plan.summary), errors: output });
    let verdict: 'pass' | 'fail' | 'uncertain' | undefined;
    let reason = '';
    if (task.autopilot && project.autoApprove) {
      signal.throwIfAborted();
      emit('handoff', 'Checking gameplay before and after input');
      try {
        const response = await assess(report, shots.slice(-2).map(s => s.buffer));
        const review = z.object({ verdict: z.enum(['pass', 'fail', 'uncertain']), reason: z.string().trim().min(1).max(900) }).parse(JSON.parse(response));
        verdict = review.verdict;
        reason = verdict === 'pass' ? '' : reviewNote(review.reason);
      } catch {
        signal.throwIfAborted();
        verdict = 'uncertain';
        reason = 'Check the screenshots.';
      }
      emit('status', 'Gameplay review: ' + verdict + ' - ' + reason);
    }
    const item = await savePreviews(project, { kind: 'art', title: task.title, description: reason || 'Gameplay screenshots.' }, task, shots, () => signal.throwIfAborted(), 'assets');
    item.playtest = { build, kind: dev ? 'dev' : 'qa', place: studio.name, verdict, reason };
    return { status: 'review', summary: 'Play session captured. Review actual behavior in References before approving.', files, item };
  } finally {
    try {
      if (playRequested) await mcp.call('start_stop_play', { studio_id, is_start: false });
    } finally { mcp.close(); }
  }
}
