import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { AgentBackend } from '../services/tasks';

const reply = (text: string) => [
  JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text } }),
  '{"type":"turn.completed"}',
].join('\n');

test('Codex runs require explicit consent, use scoped context and never overwrite edits or approved work', async (t) => {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'slop-docs-'));
  const previous = process.env.SLOP_DATA_DIR;
  process.env.SLOP_DATA_DIR = root;
  t.after(async () => {
    if (previous === undefined) delete process.env.SLOP_DATA_DIR;
    else process.env.SLOP_DATA_DIR = previous;
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5 });
  });
  const { DATA_DIR } = await import('../config');
  assert.equal(DATA_DIR, root);
  const { createApp } = await import('../http/app');
  const { store } = await import('../state/store');
  const { applySettings, createProject, setApproved } = await import('../services/projects');
  const { createTask, setAgentBackend } = await import('../services/tasks');
  const { hire } = await import('../services/team');
  const { runCodexTask, runDocument } = await import('./codex');
  await using server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const prompts: string[] = [];
  const models: (string | undefined)[] = [];
  const demo: AgentBackend = {
    id: 'demo', title: 'Demo',
    async run() { return { status: 'review', summary: 'Demo', files: [] }; },
  };
  setAgentBackend(demo, {
    id: 'codex', title: 'Fixture',
    run(ctx, emit, signal) {
      return runCodexTask(ctx, emit, signal, async (prompt, _signal, _guidance, _timeout, model) => {
        prompts.push(prompt);
        models.push(model);
        return reply(ctx.task.kind === 'review' ? '# Review findings' : ctx.task.kind === 'doc' ? '# Game design' : '# Specialist draft');
      });
    },
  });
  try {
    await applySettings({ projectsFolder: path.join(root, 'games') });
    store.state.settings.modelTiers = { light: 'small-v1', balanced: 'medium-v1', smart: 'large-v1' };
    const project = await createProject({ name: 'Cloud Tower', engine: 'roblox', globalPrompt: 'Race to the sky', docLanguage: 'en' });
    const employee = hire(project, 'game-designer');
    const url = (id: string) => `http://127.0.0.1:${address.port}/api/projects/${id}`;
    const post = (route: string, body: object, origin = `http://127.0.0.1:${address.port}`, id = project.id) => fetch(url(id) + route, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(body),
    });
    const docPath = 'docs/01-gdd.md';
    const file = path.join(project.folder, docPath);
    const task = createTask(project, {
      title: 'Write game design', kind: 'doc', docPath, createdBy: 'plan', assigneeId: employee.id, description: '',
    });
    const run = `/tasks/${task.id}/run`;
    for (const route of [run, '/docs/review', '/chat']) {
      assert.equal((await post(route, { path: docPath, useCodex: true }, 'https://example.org')).status, 403);
    }
    assert.equal((await post(run, { useCodex: 'true' })).status, 400);
    assert.equal((await post(run, {})).status, 200);
    assert.equal(task.mode, 'demo');
    assert.equal(prompts.length, 0);
    await fs.mkdir(path.join(project.folder, '.agents', 'roles'));
    await fs.writeFile(path.join(project.folder, '.agents', 'roles', 'game-designer.md'), 'Focus on teamwork.');
    assert.equal((await post(run, { useCodex: true })).status, 200);
    await t.waitFor(() => assert.equal(task.status, 'review'));
    assert.equal(task.mode, 'codex');
    assert.equal(prompts.length, 1);
    const context = JSON.parse(prompts[0]);
    assert.equal(context.skills[0].id, 'slop-game-design');
    assert.equal(context.assignment.profile, 'Focus on teamwork.');
    assert.equal(context.project.pitch, 'Race to the sky');
    assert.equal(await fs.readFile(file, 'utf8'), '# Game design\n');
    hire(project, 'code-reviewer');
    assert.equal((await post('/docs/review', { path: docPath, useCodex: true })).status, 200);
    const record = store.state.docs[project.id][docPath];
    await t.waitFor(() => assert.equal(record.status, 'review'));
    assert.equal(await fs.readFile(path.join(project.folder, record.reviewPath!), 'utf8'), '# Review findings\n');
    assert.equal(await fs.readFile(file, 'utf8'), '# Game design\n');
    assert.equal((await post(run, {})).status, 200);
    assert.equal(task.mode, 'demo');
    assert.equal(prompts.length, 2);
    assert.deepEqual(models, ['medium-v1', 'small-v1']);

    const ctx = { employee, project, task, roleName: 'Game designer' };
    const cancel = new AbortController();
    await assert.rejects(runDocument(ctx, () => {}, cancel.signal, async () => {
      cancel.abort();
      return reply('# Canceled');
    }), { name: 'AbortError' });
    assert.equal(await fs.readFile(file, 'utf8'), '# Game design\n');
    await assert.rejects(runDocument(ctx, () => {}, new AbortController().signal, async () => {
      await fs.writeFile(file, '# Director edit');
      return reply('# Old draft');
    }), /changed during/);
    await setApproved(project, docPath, true);
    assert.equal((await post(run, { useCodex: true })).status, 409);
    assert.equal(await fs.readFile(file, 'utf8'), '# Director edit');

    await t.test('Roblox development and QA cannot run as text drafts without a confirmed Studio session', async () => {
      const { roleSkillIds } = await import('../services/crew');
      const before = prompts.length;
      for (const [kind, roleId, skill] of [
        ['dev', 'gameplay-developer', 'slop-luau'],
        ['qa', 'qa-tester', 'slop-playtest'],
      ] as const) {
        assert.equal(roleSkillIds(roleId, undefined, project.engine)[0], skill);
        const work = createTask(project, {
          title: 'Studio session required', kind, createdBy: 'user', assigneeId: hire(project, roleId).id, description: '',
        });
        const result = await post('/tasks/' + work.id + '/run', { useCodex: true });
        assert.equal(result.status, 409);
        assert.deepEqual(await result.json(), { error: 'Confirm the open Roblox Studio place before starting.' });
        assert.equal(work.status, 'backlog');
      }
      assert.equal(prompts.length, before);
    });

    const portable = await createProject({ name: 'Portable', engine: 'none', globalPrompt: 'Race to the sky', docLanguage: 'en' });
    await t.test('specialists run on their assigned tier with skills and produce separate Markdown drafts', async () => {
      const image = { projectId: project.id, id: 'pick', kind: 'image' as const, filename: '12345678-sketch.png',
        caption: 'Match the sky', size: 123, uploadedAt: '' };
      store.state.references.push(image, { ...image, id: 'other', projectId: 'other', caption: 'Excluded' },
        { ...image, id: 'missing', filename: '87654321-other.png', caption: 'Excluded' });
      for (const [kind, roleId, model, skill] of [
        ['dev', 'gameplay-developer', 'large-v1', 'game-loop'],
        ['art', 'builder-3d', 'large-v1', 'slop-art'],
        ['art', 'artist-2d', 'medium-v1', 'slop-art'],
        ['qa', 'qa-tester', 'small-v1', 'performance-optimization'],
        ['audio', 'sound-designer', 'medium-v1', 'slop-audio'],
        ['copy', 'copywriter', 'small-v1', 'slop-writing'],
        ['copy', 'market-researcher', 'small-v1', 'slop-production'],
      ] as const) {
        const game = kind === 'dev' || kind === 'qa' ? portable : project;
        const assigned = hire(game, roleId);
        const work = createTask(game, {
          title: '../Cloud tower', kind, createdBy: 'user', assigneeId: assigned.id,
          description: kind === 'art' ? 'Design a tower.\n\n**Image references**\n\n    docs/references/' + image.filename : 'Prepare a draft.',
        });
        assert.equal((await post('/tasks/' + work.id + '/run', { useCodex: true }, undefined, game.id)).status, 200);
        await t.waitFor(() => assert.equal(work.status, 'review'));
        assert.equal(models.at(-1), model);
        const payload = JSON.parse(prompts.at(-1)!);
        assert.equal(payload.assignment.kind, kind);
        assert.equal(payload.skills[0].id, skill);
        assert.equal(payload.document, undefined);
        assert.deepEqual(payload.references, kind === 'art' ? [{ name: image.filename, note: image.caption }] : []);
        assert.match(work.files[0], /^docs\/worknotes\/cloud-tower-[a-f0-9]+\.md$/);
        const result = await fetch(url(game.id) + '/docs/file?path=' + encodeURIComponent(work.files[0]));
        assert.deepEqual(await result.json(), { path: work.files[0], content: '# Specialist draft\n' });
        assert.equal(store.state.docs[game.id][work.files[0]].status, 'draft');
      }
      assert.equal(await fs.readFile(file, 'utf8'), '# Director edit');
    });

    await t.test('canceled or invalid specialist replies cannot create a file', async () => {
      const folder = path.join(portable.folder, 'docs', 'worknotes');
      await fs.mkdir(folder, { recursive: true });
      const before = await fs.readdir(folder);
      const developer = hire(portable, 'gameplay-developer');
      const work = { project: portable, employee: developer, roleName: 'Gameplay developer', task: createTask(portable, {
        title: 'Draft gameplay', kind: 'dev', createdBy: 'user', assigneeId: developer.id, description: '', docPath: '../outside.md',
      }) };
      const abort = new AbortController();
      await assert.rejects(runCodexTask(work, () => {}, abort.signal, async () => reply('Unfinished')), /incomplete/);
      await assert.rejects(runCodexTask(work, () => {}, abort.signal, async () => {
        abort.abort();
        return reply('# Ignore this');
      }), { name: 'AbortError' });
      assert.deepEqual(await fs.readdir(folder), before);
    });

    await t.test('the output path must be a real directory before calling Codex', async (subtest) => {
      const game = await createProject({ name: 'Second', engine: 'none', globalPrompt: '', docLanguage: 'en' });
      const other = path.join(root, 'other');
      const output = path.join(game.folder, 'docs', 'worknotes');
      await fs.mkdir(other);
      try {
        await fs.symlink(other, output, 'junction');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EPERM') throw error;
        subtest.diagnostic('This filesystem restricts links. Testing a file in place of the directory.');
        await fs.writeFile(output, 'Occupied');
      }
      const tester = hire(game, 'qa-tester');
      const work = createTask(game, {
        title: 'Test', kind: 'qa', createdBy: 'user', description: '', assigneeId: tester.id,
      });
      await assert.rejects(runCodexTask(
        { project: game, task: work, employee: tester, roleName: 'QA tester' },
        () => {}, new AbortController().signal, async () => assert.fail('Unexpected model call'),
      ), /without links/);
      assert.deepEqual(await fs.readdir(other), []);
    });
  } finally {
    await store.flush();
  }
});
