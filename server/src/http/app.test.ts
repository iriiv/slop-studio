import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { AppState, DocInfo, DocTemplateInfo, InterviewRound, Project, SkillDoc } from '../../../shared/types';

test('a new Roblox project starts with English documents, agent skills and interview questions', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'slop-studio-api-'));
  const previous = process.env.SLOP_DATA_DIR;
  process.env.SLOP_DATA_DIR = root;
  t.after(async () => {
    if (previous === undefined) delete process.env.SLOP_DATA_DIR;
    else process.env.SLOP_DATA_DIR = previous;
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
  });

  // The store reads its database when imported. Keep both it and the project in the temporary folder.
  const { DATA_DIR, ROOT } = await import('../config');
  assert.equal(DATA_DIR, root);
  const { createApp } = await import('./app');
  const { store } = await import('../state/store');
  const projectsFolder = path.join(root, 'projects');
  let pickerCalls = 0;
  await using server = createApp(async () => ++pickerCalls === 1 ? projectsFolder : null).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const api = `http://127.0.0.1:${address.port}/api`;

  async function request<T>(route: string, method = 'GET', body?: object): Promise<T> {
    const response = await fetch(api + route, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await response.text();
    assert.ok(response.ok, `${method} ${route} returned ${response.status}: ${text}`);
    return JSON.parse(text);
  }

  try {
    const state = await request<AppState>('/state');
    assert.equal(state.settings.docLanguage, 'en');
    assert.equal(state.settings.codexEnabled, true);
    assert.equal(state.settings.codexProjectContext, true);
    assert.equal(state.settings.codexModel, '');
    assert.deepEqual(state.projects, []);
    const meta = await request<{ templates: DocTemplateInfo[]; skills: SkillDoc[]; samplePrompt: string }>('/meta');
    assert.doesNotMatch(JSON.stringify([meta.templates, meta.skills, meta.samplePrompt]), /\p{Script=Cyrillic}/u);
    assert.ok(meta.skills.some((guide) => guide.integration === 'robloxMcp'));
    assert.ok(meta.templates.every((template) => template.body?.trim()));
    assert.match(meta.samplePrompt, /[a-z]+ [a-z]+/i);

    const picker = '/settings/folder-picker';
    const post = (route: string, body: object, origin?: string) => fetch(api + route, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(origin && { Origin: origin }) },
      body: JSON.stringify(body),
    });
    assert.equal((await post(picker, {}, 'https://example.com')).status, 403);
    assert.equal((await post(picker, { command: 'invalid' })).status, 400);
    assert.equal((await fetch(api + picker, { method: 'POST' })).status, 415);
    assert.equal(pickerCalls, 0);
    assert.deepEqual(await request(picker, 'POST', {}), { folder: projectsFolder });
    assert.deepEqual(await request(picker, 'POST', {}), { folder: null });
    assert.equal(store.state.settings.projectsFolder, null);
    await request('/settings', 'PUT', { projectsFolder });
    const project = await request<Project>('/projects', 'POST', {
      name: 'Cloud Tower', engine: 'roblox', globalPrompt: meta.samplePrompt,
    });
    assert.equal(project.docLanguage, 'en');
    assert.equal(path.dirname(project.folder), projectsFolder);
    assert.match(await readFile(path.join(project.folder, 'AGENTS.md'), 'utf8'), /English/);
    // Installed skills are flat by ID, with only the applicable engine guides.
    const source = path.join(ROOT, 'agent-skills');
    const installed = path.join(project.folder, '.agents', 'skills');
    const files = async (dir: string) => (await readdir(dir, { recursive: true, withFileTypes: true }))
      .filter(entry => entry.isFile())
      .map(entry => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'));
    const expected = new Map<string, string>();
    for (const file of await files(source)) {
      if (file.startsWith('community/skills/godot/')) continue;
      const target = file.replace(/^community\/skills\/(disciplines|workflows|other-engines)\//, '')
        .replace(/^community\//, 'awesome-gamedev-credits/');
      expected.set(target, file);
    }
    const skills = await files(installed);
    assert.ok(skills.includes('roblox-luau/SKILL.md'));
    assert.ok(skills.includes('slop-luau/SKILL.md'));
    assert.deepEqual(skills.sort(), [...expected.keys()].sort());
    for (const [file, original] of expected) {
      assert.deepEqual(await readFile(path.join(installed, file)), await readFile(path.join(source, original)), file);
    }

    const base = `/projects/${project.id}`;
    const invalidModel = await fetch(api + '/settings', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codexModel: '--config invalid' }),
    });
    assert.equal(invalidModel.status, 400);
    const prefs = { codexEnabled: false, codexProjectContext: false, codexModel: 'example-1.2' };
    await request('/settings', 'PUT', prefs);
    const pinned = { light: prefs.codexModel, balanced: prefs.codexModel, smart: prefs.codexModel };
    assert.deepEqual((await request<AppState>('/state')).settings, { ...state.settings, projectsFolder, ...prefs, modelTiers: pinned });
    for (const invalid of [
      { modelTiers: { ...pinned, smart: '--invalid' } },
      { teamTiers: { ...state.settings.teamTiers, qa: 'extreme' } },
      { teamTiers: { ...state.settings.teamTiers, missingTeam: 'smart' } },
    ]) {
      const result = await fetch(api + '/settings', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(invalid),
      });
      assert.equal(result.status, 400);
    }
    const routing = { modelTiers: { light: 'mini', balanced: '', smart: 'pro' }, teamTiers: { ...state.settings.teamTiers, qa: 'balanced' } };
    await request('/settings', 'PUT', routing);
    assert.deepEqual(store.state.settings.modelTiers, routing.modelTiers);
    assert.deepEqual(store.state.settings.teamTiers, routing.teamTiers);
    assert.equal(store.state.settings.codexModel, '');
    assert.equal((await post('/projects/no-such-project/chat', { message: 'Test' })).status, 404);
    // Authorization must precede validation. An empty message cannot start a real model run.
    assert.equal((await post(base + '/chat', { message: '' })).status, 403);
    assert.equal((await post(base + '/tasks/plan', { goal: 'Test' })).status, 403);
    assert.equal((await post(base + '/docs/review', { path: meta.templates[0].path, useCodex: true })).status, 403);
    assert.equal(store.state.tasks.length, 0);
    const docs = await request<DocInfo[]>(`${base}/docs`);
    assert.equal(docs.length, meta.templates.length);
    assert.ok(docs.some((doc) => doc.required));
    for (const doc of docs) {
      assert.equal(doc.status, 'empty');
      const source = await readFile(path.join(project.folder, doc.path), 'utf8');
      assert.ok(source.includes(project.name), doc.path);
      assert.doesNotMatch(source, /\p{Script=Cyrillic}|\{\{name\}\}/u, doc.path);
    }

    const round = await request<InterviewRound>(`${base}/interview/start`, 'POST');
    assert.ok(round.questions.length > 0);
    assert.doesNotMatch(JSON.stringify(round.questions), /\p{Script=Cyrillic}/u);
    const interview = await t.waitFor(() => readFile(path.join(project.folder, 'interview.md'), 'utf8'));
    assert.ok(interview.includes(round.questions[0].text));
    assert.ok(interview.includes(meta.samplePrompt));
    assert.doesNotMatch(interview, /\p{Script=Cyrillic}/u);
    await request(`${base}/interview/finish`, 'POST');
    const blocked = await fetch(api + base + '/stage', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ skipQA: true }),
    });
    assert.equal(blocked.status, 409);
    // A portable project can skip QA. Roblox requires a reviewed Studio playtest.
    const portable = await request<Project>('/projects', 'POST', {
      name: 'Portable Tower', engine: 'none', assistant: 'local', globalPrompt: meta.samplePrompt,
    });
    const portableBase = '/projects/' + portable.id;
    await request(portableBase + '/interview/start', 'POST');
    await request(portableBase + '/interview/finish', 'POST');
    assert.equal((await post(portableBase + '/stage', {})).status, 409);
    assert.equal((await request<Project>(portableBase + '/stage', 'POST', { force: true })).stage, 'development');
    assert.equal((await request<Project>(portableBase + '/stage', 'POST', { skipQA: true })).stage, 'release');
    const foreign = await fetch(api + base + '/interview/start', { method: 'POST', headers: { Origin: 'https://example.com' } });
    assert.equal(foreign.status, 403);

    const form = new FormData();
    form.append('files', new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO9lmQAAAABJRU5ErkJggg==', 'base64')], { type: 'image/png' }), 'cover.png');
    form.append('files', new Blob(['A note']), 'note.txt');
    const result = await fetch(api + base + '/references', { method: 'POST', body: form });
    assert.equal(result.ok, true);
    const [cover, note] = await result.json() as { id: string; filename: string }[];
    const setIcon = (referenceId: string) => request(base + '/artwork', 'PUT', { format: 'icon', referenceId });
    await assert.rejects(setIcon(note.id), /Select an image/);
    await assert.rejects(setIcon('missing'), /Select an image/);
    assert.deepEqual(await setIcon(cover.id), { icon: cover.id });
    assert.ok((await request<{text: string}>(base + '/handoff')).text.includes('icon — docs/references/' + cover.filename));
    await request(base + '/references/' + cover.id, 'DELETE');
    assert.deepEqual((await request<AppState>('/state')).projects.find(p => p.id === project.id)?.artwork, {});
  } finally {
    await store.flush();
  }
});
