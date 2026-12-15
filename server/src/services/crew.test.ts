import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { HIRABLE_ROLES } from '../../../shared/roles';
import type { Employee } from '../../../shared/types';

type Profile = { path: string; template: string; content: string; revision: string | null };

test('agent profiles and batch hiring stay within the chosen project', async (t) => {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'slop-crew-'));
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
  const { applySettings, createProject } = await import('./projects');
  const { createTask, runTask, setAgentBackend } = await import('./tasks');
  const { roleSkillIds } = await import('./crew');
  assert.deepEqual(roleSkillIds('game-designer', '# Custom'), ['slop-game-design', 'game-feel']);
  assert.deepEqual(roleSkillIds('gameplay-developer', undefined, 'godot'), ['godot-gdscript']);
  assert.deepEqual(roleSkillIds('gameplay-developer', '## Project skills\n- .agents/skills/roblox-luau/SKILL.md\n- .agents/skills/godot-2d-movement/SKILL.md', 'godot'), ['godot-2d-movement']);
  assert.deepEqual(roleSkillIds('game-designer', [
    '## Project skills',
    '- .agents/skills/slop-audio/SKILL.md',
    '- .agents/skills/slop-unknown/SKILL.md',
    '- .agents/skills/slop-audio/SKILL.md',
    '- .agents/skills/../other/SKILL.md',
    '## Other files',
    '- .agents/skills/slop-art/SKILL.md',
  ].join('\r\n')), ['slop-audio']);
  await using server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  try {
    await applySettings({ projectsFolder: path.join(root, 'games') });
    const project = await createProject({ name: 'Quiet Valley', engine: 'roblox', globalPrompt: '', docLanguage: 'en' });
    const base = `http://127.0.0.1:${address.port}/api/projects/${project.id}`;
    const request = (route: string, method = 'GET', body?: object) => fetch(base + route, {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const hire = (roleIds: string[], includeQA = false, powerLevel?: number | null) =>
      request('/crew/hire', 'POST', { roleIds, includeQA, powerLevel });
    const profile = '/crew/game-designer';
    const read = async (route = profile) => (await request(route)).json() as Promise<Profile>;
    const file = path.join(project.folder, '.agents', 'roles', 'game-designer.md');
    const template = await read();
    assert.equal(template.revision, null);
    assert.match(template.content, /docs\/02-mechanics\.md/);
    assert.doesNotMatch(template.content, /\d\/5|## Skills\b/);
    await assert.rejects(fs.stat(file), { code: 'ENOENT' });

    // Load the project's file, including local changes, and limit reads to bundled IDs.
    const skillPath = '.agents/skills/slop-game-design/SKILL.md';
    const skillFile = path.join(project.folder, skillPath);
    const customSkill = '# Custom design workflow\n';
    await fs.writeFile(skillFile, customSkill);
    assert.deepEqual(await read('/crew/skills/slop-game-design'), { path: skillPath, content: customSkill });
    assert.equal((await request('/crew/skills/slop-unknown')).status, 404);
    assert.equal((await request('/crew/skills/..%2Foutside')).status, 404);
    await fs.writeFile(skillFile, 'x'.repeat(200_001));
    assert.equal((await request('/crew/skills/slop-game-design')).status, 413);
    await fs.writeFile(skillFile, customSkill);

    assert.equal((await hire(['test-automation'], true)).status, 400);
    assert.equal((await request('/team', 'POST', { roleId: 'test-automation' })).status, 400);
    assert.equal((await request('/crew/test-automation', 'PUT', { revision: null, content: '# Existing' })).status, 200);
    assert.equal((await read('/crew/test-automation')).content, '# Existing');

    for (const invalid of [[], ['producer', 'producer'], ['orchestrator'], ['producer', 'qa-tester'], ['../outside']]) {
      assert.equal((await hire(invalid)).status, 400);
    }
    for (const invalid of [-1, 2.5, 5, '1', false]) {
      assert.equal((await request('/crew/hire', 'POST', { roleIds: ['producer'], powerLevel: invalid })).status, 400);
    }
    assert.equal((await hire(['qa-tester'], false, 4)).status, 400);
    assert.equal(project.powerLevel, undefined);
    assert.equal(store.state.employees.length, 0);
    const custom = '# Game designer\n\nPrioritize the first two minutes of play.\n';
    assert.equal((await request(profile, 'PUT', { revision: null, content: custom })).status, 200);
    const task = createTask(project, { title: 'Core rules', description: '', kind: 'doc', docPath: 'docs/02-mechanics.md', createdBy: 'user' });
    const result = await hire(['producer', 'game-designer'], false, 0);
    assert.equal(result.status, 201);
    const { hired } = await result.json() as { hired: Employee[] };
    assert.equal(hired.length, 2);
    assert.equal(task.assigneeId, hired[1].id);
    assert.equal(task.status, 'backlog');
    assert.equal((await hire(['producer', 'art-director'], false, 4)).status, 409);
    assert.equal(store.state.employees.length, 2);
    assert.equal((await hire(['qa-tester'], true)).status, 201);
    assert.equal((await request('/team', 'POST', { roleId: 'game-designer' })).status, 201);
    assert.equal(await fs.readFile(file, 'utf8'), custom);

    const existing = await read();
    assert.equal(existing.content, custom);
    await fs.writeFile(file, 'Edited outside the app.');
    assert.equal((await request(profile, 'PUT', { revision: existing.revision, content: 'Overwrite' })).status, 409);
    assert.equal(await fs.readFile(file, 'utf8'), 'Edited outside the app.');
    const current = await read();
    assert.equal((await request(profile, 'PUT', { revision: current.revision, content: custom })).status, 200);
    assert.equal(await fs.readFile(file, 'utf8'), custom);

    const ids = HIRABLE_ROLES.filter((role) => !store.state.employees.some((member) => member.roleId === role.id)).map((role) => role.id);
    const competing = await Promise.all([hire(ids, true), hire(ids, true)]);
    assert.deepEqual(competing.map((res) => res.status).sort(), [201, 409]);
    assert.equal(store.state.employees.length, HIRABLE_ROLES.length + 1);
    for (const role of HIRABLE_ROLES) {
      const info = await read(`/crew/${role.id}`);
      const references = info.template.match(/\.agents\/skills\/slop-[\w-]+\/SKILL\.md/g);
      assert.ok(references && references.length > 0, role.id);
      assert.deepEqual(roleSkillIds(role.id, info.template), roleSkillIds(role.id));
      for (const ref of references) await fs.access(path.join(project.folder, ref));
      assert.equal(await fs.readFile(path.join(project.folder, info.path), 'utf8'), info.content);
    }

    // A fully hired team can adjust its queue without changing its roster or starting backlog.
    assert.equal(project.powerLevel, 0);
    await store.flush();
    assert.equal(JSON.parse(await fs.readFile(path.join(root, 'db.json'), 'utf8')).projects[0].powerLevel, 0);
    let release = () => {};
    const hold = new Promise<void>((resolve) => { release = resolve; });
    setAgentBackend({
      id: 'test', title: 'Test',
      async run() {
        await hold;
        return { status: 'done', summary: 'Done', files: [] };
      },
    });
    const jobs = store.state.employees.slice(0, 4).map((employee) =>
      runTask(project, createTask(project, {
        title: 'Demo', description: '', kind: 'research', createdBy: 'user', assigneeId: employee.id,
      })));
    const active = () => jobs.filter((job) => job.status === 'running').length;
    assert.equal(active(), 1);
    assert.equal((await hire([], false, 2)).status, 201);
    assert.equal(active(), 3);
    assert.equal((await hire([], false, 0)).status, 201);
    assert.equal(active(), 3);
    assert.equal((await hire([], false, null)).status, 201);
    assert.equal(Object.hasOwn(project, 'powerLevel'), false);
    assert.equal(active(), 3);
    const settings = await fetch(`http://127.0.0.1:${address.port}/api/settings`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ maxConcurrentTasks: 4 }),
    });
    assert.equal(settings.status, 200);
    assert.equal(active(), 4);
    assert.equal(task.status, 'backlog');
    assert.equal(store.state.employees.length, HIRABLE_ROLES.length + 1);
    release();
    await t.waitFor(() => assert.ok(jobs.every((job) => job.status === 'done')));
  } finally {
    await store.flush();
  }
});
