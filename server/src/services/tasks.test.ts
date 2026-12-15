import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../../../shared/types';
import { defaultSettings, defaultState, restoreState, store } from '../state/store';
import { assertDocPath } from './projects';
import { cancelQueuedCodex, cancelTask, createTask, getTask, runTask, setAgentBackend } from './tasks';
import { hire } from './team';

const project: Project = {
  id: 'test',
  name: 'Test',
  slug: 'test',
  // Scheduling these in-memory jobs must not require a live Studio session.
  engine: 'none',
  folder: 'test',
  docLanguage: 'ru',
  globalPrompt: 'A game about clouds',
  stage: 'preproduction',
  stageForced: false,
  createdAt: '',
  updatedAt: '',
};

test('version 1 upgrades the default language only once and preserves existing projects', () => {
  const legacy = { version: 1 as const, settings: { ...defaultSettings(), docLanguage: 'ru' as const }, projects: [project] };
  const upgraded = restoreState(legacy);
  assert.equal(upgraded.version, 2);
  assert.equal(upgraded.settings.docLanguage, 'en');
  assert.equal(upgraded.projects[0].docLanguage, 'ru');
  upgraded.settings.docLanguage = 'ru';
  assert.equal(restoreState(upgraded).settings.docLanguage, 'ru');
});

test('only canonical document paths can be used for draft tasks', () => {
  assert.doesNotThrow(() => assertDocPath(project, 'docs/05-story-copy/story.md'));
  for (const docPath of ['notes.md', 'docs/../notes.md', 'docs/sub/../notes.md', 'docs/./notes.md', 'docs//notes.md', 'docs/notes.txt']) {
    assert.throws(() => assertDocPath(project, docPath), /Markdown/);
    assert.throws(() => createTask(project, { title: 'Draft', kind: 'doc', docPath, createdBy: 'user', description: '' }));
  }
});

test('the queue serializes work per person while allowing different team members to run together', async (t) => {
  // Keep this test entirely in memory, independent of any local project database.
  const original = store.state;
  store.state = { ...defaultState(), projects: [{ ...project }] };
  t.mock.method(store, 'mutate', (fn: Parameters<typeof store.mutate>[0]) => fn(store.state));
  t.after(() => { store.state = original; });
  const game = store.state.projects[0];
  const producer = hire(game, 'producer');
  const designer = hire(game, 'game-designer');
  const started: string[] = [];
  let release = () => {};
  const hold = new Promise<void>((resolve) => { release = resolve; });
  setAgentBackend({
    id: 'test',
    title: 'Test',
    async run({ task }) {
      started.push(task.title);
      await hold;
      return { status: 'done', summary: 'Done', files: [] };
    },
  });
  const start = (title: string, assigneeId: string) =>
    runTask(game, createTask(game, { title, assigneeId, description: '', kind: 'dev', createdBy: 'user' }));
  const first = start('First', producer.id);
  const second = start('Second', producer.id);
  const canceled = start('Canceled', producer.id);
  const other = start('Other', designer.id);
  assert.throws(() => getTask('another-game', first.id), /not found/);
  cancelTask(canceled);
  assert.equal(producer.taskId, first.id);
  assert.equal(second.status, 'queued');
  assert.equal(other.status, 'running');
  assert.deepEqual(started, ['First', 'Other']);
  release();
  await t.waitFor(() => assert.equal(second.status, 'done'));
  assert.deepEqual(started, ['First', 'Other', 'Second']);
  assert.equal(canceled.status, 'cancelled');
  assert.equal(producer.status, 'idle');
});

test('unconfigured games share one default limit and all games together can run at most eight tasks', async (t) => {
  const original = store.state;
  const a = { ...project, id: 'a' };
  const b = { ...project, id: 'b' };
  const eco = { ...project, id: 'eco', powerLevel: 0 };
  const max = { ...project, id: 'max', powerLevel: 4 };
  store.state = { ...defaultState(), projects: [a, b, eco, max] };
  t.mock.method(store, 'mutate', (fn: Parameters<typeof store.mutate>[0]) => fn(store.state));
  t.after(() => { store.state = original; });
  let release = () => {};
  const hold = new Promise<void>((resolve) => { release = resolve; });
  setAgentBackend({
    id: 'test', title: 'Test',
    async run() {
      await hold;
      return { status: 'done', summary: 'Done', files: [] };
    },
  });
  const start = (game: Project) => runTask(game, createTask(game, {
    title: 'Example', kind: 'dev', createdBy: 'user', description: '', assigneeId: hire(game, 'producer').id,
  }));
  const jobs = [a, b, b, eco, eco, max, max, max, max, max, max].map(start);
  assert.deepEqual(jobs.map((job) => job.status), [
    'running', 'running', 'queued', 'running', 'queued', 'running', 'running', 'running', 'running', 'running', 'queued',
  ]);
  release();
  await t.waitFor(() => assert.ok(jobs.every((job) => job.status === 'done')));
});

test('queued Codex runs keep the chosen model, Token Max only affects new runs and demo clears the selection', async (t) => {
  const original = store.state;
  const game = { ...project };
  store.state = { ...defaultState(), projects: [game] };
  t.mock.method(store, 'mutate', (fn: Parameters<typeof store.mutate>[0]) => fn(store.state));
  t.after(() => { store.state = original; });
  const settings = store.state.settings;
  settings.modelTiers = { light: 'small-v1', balanced: 'medium-v1', smart: 'large-v1' };
  const assigneeId = hire(game, 'qa-tester').id;
  const submit = () => runTask(game, createTask(game, {
    title: 'Check jumping', kind: 'qa', createdBy: 'user', description: '', assigneeId,
  }), true);
  const models: string[] = [];
  let release = () => {};
  const hold = new Promise<void>((resolve) => { release = resolve; });
  const demo = {
    id: 'demo', title: 'Demo',
    async run() { return { status: 'done' as const, summary: 'Done', files: [] }; },
  };
  setAgentBackend(demo, {
    id: 'codex', title: 'Codex',
    async run({ task }) {
      models.push(task.modelRoute!.model);
      await hold;
      return { status: 'review', summary: 'Review', files: [] };
    },
  });
  const running = submit();
  const queued = submit();
  assert.equal(queued.status, 'queued');
  settings.modelTiers.light = 'small-v2';
  game.powerLevel = 4;
  const max = submit();
  assert.deepEqual(max.modelRoute, { group: 'qa', tier: 'smart', model: 'large-v1', tokenMax: true });
  assert.deepEqual(queued.modelRoute, { group: 'qa', tier: 'light', model: 'small-v1', tokenMax: false });
  delete game.powerLevel;
  release();
  await t.waitFor(() => assert.equal(max.status, 'review'));
  assert.deepEqual(models, ['small-v1', 'small-v1', 'large-v1']);
  assert.equal(max.log[0].kind, 'handoff');
  assert.match(max.log.find(entry => entry.kind === 'status')!.text, /Smart.*large-v1.*Token Max/);
  runTask(game, running);
  assert.equal(running.modelRoute, undefined);
  await t.waitFor(() => assert.equal(running.status, 'done'));
  runTask(game, running, true);
  await t.waitFor(() => assert.equal(running.status, 'review'));
  assert.equal(models.at(-1), 'small-v2');
});

test('disabling Codex rejects new requests, cancels queued Codex work and leaves running and demo tasks alone', async (t) => {
  const original = store.state;
  const game = { ...project };
  store.state = { ...defaultState(), projects: [game] };
  t.mock.method(store, 'mutate', (fn: Parameters<typeof store.mutate>[0]) => fn(store.state));
  t.after(() => { store.state = original; });
  let release = () => {};
  const hold = new Promise<void>((resolve) => { release = resolve; });
  const stub = {
    id: 'test', title: 'Test',
    async run() {
      await hold;
      return { status: 'done' as const, summary: 'Done', files: [] };
    },
  };
  setAgentBackend(stub, stub);
  const assigneeId = hire(game, 'game-designer').id;
  const submit = (codex: boolean) => runTask(game, createTask(game, {
    title: 'Example', kind: 'doc', docPath: 'docs/02-mechanics.md', createdBy: 'user', description: '', assigneeId,
  }), codex);
  const active = submit(true);
  const queued = submit(true);
  const demo = submit(false);
  store.state.settings.codexEnabled = false;
  cancelQueuedCodex();
  assert.equal(queued.status, 'cancelled');
  assert.throws(() => runTask(game, queued, true), /Enable Codex/);
  assert.equal(active.status, 'running');
  assert.equal(demo.status, 'queued');
  release();
  await t.waitFor(() => assert.equal(demo.status, 'done'));
  assert.equal(active.status, 'done');
});
