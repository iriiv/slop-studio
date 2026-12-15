import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { planItems, type GamePlan } from '../../../shared/gamePlan';
import type { AppState } from '../../../shared/types';

test('game plan checks persist per project and phase without running production tasks', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'slop-plan-'));
  const previous = process.env.SLOP_DATA_DIR;
  process.env.SLOP_DATA_DIR = root;
  t.after(async () => {
    if (previous === undefined) delete process.env.SLOP_DATA_DIR;
    else process.env.SLOP_DATA_DIR = previous;
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
  });
  const { createApp } = await import('./app');
  const { store, restoreState } = await import('../state/store');
  const { createProject } = await import('../services/projects');
  store.state.settings.projectsFolder = path.join(root, 'games');
  const settings = { assistant: 'local', engine: 'none', globalPrompt: '', docLanguage: 'en' } as const;
  const first = await createProject({ ...settings, name: 'A' });
  const second = await createProject({ ...settings, name: 'B' });
  await using server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const patch = (body: object, id = first.id) =>
    fetch(`http://127.0.0.1:${address.port}/api/projects/${id}/plan`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });

  const preset = planItems(first)[0];
  assert.equal(preset.done, false);
  assert.equal((await patch({ action: 'check', id: preset.id, done: true })).status, 200);
  assert.equal((await patch({ action: 'remove', id: preset.id })).status, 404);
  assert.equal((await patch({ action: 'add', stage: 'qa', title: '   ' })).status, 400);
  const added = await patch({ action: 'add', stage: 'qa', title: '  Test controller  ' });
  assert.equal(added.status, 200);
  const plan = await added.json() as GamePlan;
  const { id } = plan.items[0];
  const check = { action: 'check', id, done: true };
  assert.equal((await patch(check, second.id)).status, 404);
  assert.equal((await patch(check)).status, 200);
  await store.flush();
  const saved = restoreState(JSON.parse(await readFile(path.join(root, 'db.json'), 'utf8')) as AppState);
  const project = saved.projects.find(p => p.id === first.id)!;
  assert.equal(project.stage, 'pitch');
  assert.ok(planItems(project)[0].done);
  assert.ok(!planItems(project).some(item => item.id === id));
  assert.deepEqual(planItems(project, 'qa').at(-1), { id, title: 'Test controller', stage: 'qa', done: true });
  assert.equal(saved.tasks.length, 0);
  assert.equal(second.gamePlan, undefined);
  assert.equal((await patch({ action: 'remove', id })).status, 200);
  assert.equal((await patch({ action: 'check', id: preset.id, done: false })).status, 200);
  assert.deepEqual(first.gamePlan, { items: [], checked: [] });
});
