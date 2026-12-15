import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { gameIdea } from '../../../shared/idea';

async function setup(t: TestContext) {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'slop-idea-'));
  const previous = process.env.SLOP_DATA_DIR;
  process.env.SLOP_DATA_DIR = root;
  const { store, defaultState } = await import('../state/store');
  const saved = store.state;
  store.state = defaultState();
  store.state.settings.projectsFolder = root;
  t.mock.method(store, 'mutate', (fn: Parameters<typeof store.mutate>[0]) => fn(store.state));
  t.after(async () => {
    store.state = saved;
    if (previous === undefined) delete process.env.SLOP_DATA_DIR;
    else process.env.SLOP_DATA_DIR = previous;
    await fs.rm(root, { recursive: true, force: true, maxRetries: 3 });
  });
  const projects = await import('./projects');
  const interview = await import('./interview');
  const project = await projects.createProject({
    name: 'Islands', assistant: 'local', engine: 'none', docLanguage: 'en', globalPrompt: 'Original pitch',
  });
  const round = interview.startInterview(project);
  const read = (file: string) => fs.readFile(path.join(project.folder, file), 'utf8');
  const save = (text: string) => interview.saveAnswers(project, [{ questionId: 'core-0', text }]);
  return { ...projects, ...interview, project, round, iv: interview.interviewOf(project.id), read, save };
}

test('quick interview and project details share one pitch through rapid updates and completion', async t => {
  const { project, round, iv, save, updateProject, awaitInterviewWrites, finishInterview, read } = await setup(t);
  assert.ok(round.quick);
  save('First edit');
  const updating = updateProject(project, { name: 'Маяк', globalPrompt: 'Second edit' });
  save('Три буя за 12 ходов');
  await Promise.all([updating, awaitInterviewWrites(project)]);
  assert.equal(project.globalPrompt, 'Три буя за 12 ходов');
  assert.equal(await read('prompts/global-prompt.md'), '# Маяк game idea\n\nТри буя за 12 ходов\n');
  assert.doesNotMatch(await read('interview.md'), /Original pitch|First edit|Second edit/);
  const { preparePlan } = await import('./preparePlan');
  await preparePlan(project);
  finishInterview(project);
  await fs.writeFile(path.join(project.folder, 'docs/00-vision.md'), 'Edited manually.');
  await fs.unlink(path.join(project.folder, 'docs/06-art-bible.md'));
  await updateProject(project, { globalPrompt: 'One buoy in two moves.' });
  assert.equal(iv.answers.find(a => a.questionId === 'core-0')?.text, project.globalPrompt);
  for (const file of ['interview.md', 'prompts/global-prompt.md', 'docs/01-gdd.md']) {
    const text = await read(file);
    assert.ok(text.includes(project.globalPrompt), file);
    assert.doesNotMatch(text, /Три буя/);
  }
  assert.equal(await read('docs/00-vision.md'), 'Edited manually.');
  await assert.rejects(read('docs/06-art-bible.md'), { code: 'ENOENT' });
});

test('modern saved interviews prefer the edited idea and preserve an external prompt', async t => {
  const { project, round, iv, save, updateProject, awaitInterviewWrites, renderInterviewMd, promptMd, read } = await setup(t);
  delete round.quick;
  round.section = 0;
  iv.answers.push({ questionId: 'core-0', text: 'Updated pitch', delegated: false, option: '' });
  assert.equal(gameIdea(project, iv), 'Updated pitch');
  assert.doesNotMatch(renderInterviewMd(project, iv, []), /Original pitch/);
  assert.match(promptMd(project, iv), /Updated pitch/);
  const file = 'prompts/global-prompt.md';
  await updateProject(project, { name: 'New title' });
  assert.equal(await read(file), '# New title game idea\n\nUpdated pitch\n');
  await fs.writeFile(path.join(project.folder, file), 'My custom brief');
  save('A later edit');
  await awaitInterviewWrites(project);
  assert.equal(await read(file), 'My custom brief');
});

test('old mixed rounds retain the independent core-0 answer when the pitch changes', async t => {
  const { project, round, iv, save, updateProject, read } = await setup(t);
  delete round.quick;
  save('An independent answer');
  assert.equal(project.globalPrompt, 'Original pitch');
  await updateProject(project, { globalPrompt: 'New project pitch' });
  assert.equal(gameIdea(project, iv), 'New project pitch');
  assert.equal(iv.answers[0].text, 'An independent answer');
  assert.match(await read('interview.md'), /New project pitch[\s\S]*An independent answer/);
});
