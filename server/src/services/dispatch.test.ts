import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { Project, Task } from '../../../shared/types';
import type { AgentBackend } from './tasks';

test('Codex task dispatch', async t => {
  const root = path.join(tmpdir(), 'slop-dispatch-' + randomUUID());
  const previous = process.env.SLOP_DATA_DIR;
  process.env.SLOP_DATA_DIR = root;
  t.after(() => {
    if (previous === undefined) delete process.env.SLOP_DATA_DIR;
    else process.env.SLOP_DATA_DIR = previous;
    assert.equal(existsSync(root), false);
  });
  const { createApp } = await import('../http/app');
  const { store, defaultState } = await import('../state/store');
  const { createTask, setAgentBackend } = await import('./tasks');
  const { hire } = await import('./team');
  assert.equal((await import('../config')).DATA_DIR, root);
  t.mock.method(store, 'mutate', (change: Parameters<typeof store.mutate>[0]) => change(store.state));
  const project: Project = {
    id: 'clouds', name: 'Clouds', slug: 'clouds', docLanguage: 'en', folder: root, engine: 'none',
    stage: 'development', stageForced: false, globalPrompt: '', createdAt: '', updatedAt: '', powerLevel: 0,
  };
  const other: Project = { ...project, id: 'rain', engine: 'roblox' };
  const db = store.state = { ...defaultState(), projects: [project, other] };
  db.settings.modelTiers = { light: 'small', balanced: 'medium', smart: 'large' };
  const qa = hire(project, 'qa-tester');
  const artist = hire(project, 'builder-3d');
  const outsider = hire(other, 'qa-tester');
  const work = { kind: 'qa' as const, title: 'Check jumping', description: '', assigneeId: qa.id };
  const existing = createTask(project, { ...work, createdBy: 'user' });
  const elsewhere = createTask(other, { ...work, assigneeId: outsider.id, createdBy: 'user' });
  const backlog = { ...work, taskId: existing.id, model: 'small', tier: 'light' };
  const suggestion = { kind: 'art', title: 'Plan clouds', description: 'Detail a 3D mesh.', assigneeId: artist.id, model: 'large', tier: 'smart' };

  const calls: string[] = [];
  let release = () => {};
  const pause = new Promise<void>(resolve => { release = resolve; });
  const stub: AgentBackend = {
    id: 'stub', title: 'In memory',
    async run({ task }) {
      calls.push(task.modelRoute?.model ?? 'demo');
      await pause;
      return { status: 'done', summary: 'Complete', files: [] };
    },
  };
  const app = createApp();
  setAgentBackend(stub, stub);
  await using server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const post = async (body: object, status: number, route = 'dispatch', id = project.id) => {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/projects/${id}/tasks/${route}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(response.status, status, JSON.stringify(result));
    return result as { tasks: Task[] };
  };
  const dispatch = (items: object[], status = 409) => post({ useCodex: true, items }, status);
  const run = (body: object, status: number) => post(body, status, existing.id + '/run');

  await t.test('Roblox requires an explicit Studio session before either dispatch path can start QA', async () => {
    const unchanged = structuredClone(db);
    const item = { ...backlog, taskId: elsewhere.id, assigneeId: outsider.id };
    const batch = await post({ useCodex: true, items: [item] }, 409, 'dispatch', other.id);
    const single = await post({ useCodex: true }, 409, elsewhere.id + '/run', other.id);
    for (const result of [batch, single]) {
      assert.deepEqual(result, { error: 'Confirm the open Roblox Studio place before starting.' });
    }
    assert.deepEqual(db, unchanged);
    assert.deepEqual(calls, []);
  });

  await t.test('requires explicit opt-in, valid specialist payloads and an available runner', async () => {
    const unchanged = structuredClone(db);
    await post({ items: [suggestion] }, 400);
    await post({ useCodex: false, items: [suggestion] }, 400);
    await dispatch([], 400);
    await dispatch(Array(26).fill(suggestion), 400);
    for (const change of [
      { kind: 'doc' }, { kind: 'review' }, { docPath: 'docs/file.md' }, { title: '   ' },
      { description: 'x'.repeat(5001) }, { tier: undefined }, { model: undefined }, { taskId: '' },
    ]) await dispatch([backlog, { ...suggestion, ...change }], 400);
    db.settings.codexEnabled = false;
    await dispatch([suggestion], 403);
    db.settings.codexEnabled = true;
    setAgentBackend(stub);
    await dispatch([suggestion], 503);
    setAgentBackend(stub, stub);
    assert.deepEqual(db, unchanged);
    assert.deepEqual(calls, []);
  });

  await t.test('preflights the entire batch and rejects stale previews, duplicates and foreign work', async () => {
    const unchanged = structuredClone(db);
    for (const change of [
      { assigneeId: artist.id }, { title: 'New title' }, { description: 'Changed' },
      { kind: 'research' }, { tier: 'balanced' }, { model: 'medium' },
    ]) await dispatch([suggestion, { ...backlog, ...change }]);
    await dispatch([suggestion, { ...backlog, taskId: elsewhere.id }], 404);
    await dispatch([suggestion, { ...work, assigneeId: outsider.id, model: 'small', tier: 'light' }]);
    await dispatch([suggestion, { ...work, assigneeId: artist.id, model: 'small', tier: 'light' }]);
    await dispatch([backlog, backlog]);
    await dispatch([suggestion, { ...suggestion, title: suggestion.title + ' ' }]);
    await dispatch([backlog, { ...work, model: 'small', tier: 'light' }]);
    qa.status = 'error';
    await dispatch([suggestion, backlog]);
    qa.status = 'idle';
    project.powerLevel = 4;
    await dispatch([suggestion, backlog]);
    project.powerLevel = 0;
    await run({ useCodex: true, model: 'medium', tier: 'light' }, 409);
    await run({ useCodex: true, model: 'small' }, 400);
    assert.deepEqual(db, unchanged);
    assert.deepEqual(calls, []);
  });

  await t.test('queues suggestions and existing work in order, freezes approved models and honors project power', async () => {
    const result = await dispatch([suggestion, backlog], 200);
    assert.deepEqual(result.tasks.map(task => [task.createdBy, task.status, task.modelRoute?.group]),
      [['plan', 'running', '3d'], ['user', 'queued', 'qa']]);
    assert.equal(result.tasks[1].id, existing.id);
    assert.deepEqual(calls, ['large']);
    await dispatch([backlog]);
    await dispatch([suggestion]);
    assert.equal(db.tasks.length, 3);
    project.powerLevel = 4;
    release();
    await t.waitFor(() => assert.equal(existing.status, 'done'));
    assert.deepEqual(calls, ['large', 'small']);
    const next = { ...work, title: 'Check movement', model: 'large', tier: 'smart' };
    const max = await dispatch([next], 200);
    assert.deepEqual(max.tasks[0].modelRoute, { model: 'large', tier: 'smart', tokenMax: true, group: 'qa' });
    await dispatch([next]);
    await dispatch([{ ...backlog, model: 'large', tier: 'smart' }]);
    assert.deepEqual(calls, ['large', 'small', 'large']);
  });

  await t.test('single runs support guarded previews, legacy opt-in and unpriced demo mode', async () => {
    await run({ useCodex: true, tier: 'smart', model: 'large' }, 200);
    await run({ useCodex: true }, 200);
    await run({}, 200);
    assert.deepEqual(calls.slice(-3), ['large', 'large', 'demo']);
    assert.equal(existing.modelRoute, undefined);
  });
});
