import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { unzipSync } from 'fflate';
import { missingEssentials } from '../../../shared/interview';

async function setup(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'slop-brief-'));
  const previous = process.env.SLOP_DATA_DIR;
  process.env.SLOP_DATA_DIR = root;
  const { store, defaultState, restoreState } = await import('../state/store');
  const { createProject } = await import('./projects');
  const interview = await import('./interview');
  const saved = store.state;
  store.state = defaultState();
  store.state.settings.projectsFolder = root;
  t.mock.method(store, 'mutate', (fn: Parameters<typeof store.mutate>[0]) => fn(store.state));
  t.after(async () => {
    await Promise.all(store.state.projects.map(interview.awaitInterviewWrites));
    store.state = saved;
    if (previous === undefined) delete process.env.SLOP_DATA_DIR;
    else process.env.SLOP_DATA_DIR = previous;
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
  });
  const project = await createProject({
    name: 'Islands', assistant: 'local', engine: 'none', docLanguage: 'en', globalPrompt: 'Original pitch',
  });
  const reopen = () => {
    store.state = restoreState(JSON.parse(JSON.stringify(store.state)));
    interview.refreshActiveQuestions();
    return store.state.projects[0];
  };
  return { ...interview, project, reopen };
}

test('a saved local brief continues through all nine topics without repeating its eight decisions', async t => {
  const { project, reopen, startInterview, saveAnswers, finishInterview, nextInterviewRound, interviewOf } = await setup(t);
  const first = startInterview(project);
  assert.equal(first.quick, true);
  assert.deepEqual(first.questions.map(q => q.id), [
    'core-0', 'core-7', 'art-0', 'core-1', 'core-10', 'mechanics-7', 'mechanics-1', 'scope-0', 'scope-5',
  ]);
  saveAnswers(project, first.questions.map(q => q.id === 'core-7'
    ? { questionId: q.id, option: 'Puzzle' } : { questionId: q.id, text: 'Decision ' + q.id }));
  assert.deepEqual(missingEssentials(finishInterview(project)), []);
  const resumed = reopen();
  assert.equal(startInterview(resumed).id, first.id);
  const iv = interviewOf(resumed.id);
  assert.equal(iv.rounds[0].quick, true);
  for (let section = 0; section < 9; section++) {
    const round = nextInterviewRound(resumed).round;
    assert.ok(round);
    assert.equal(round.section, section);
    saveAnswers(resumed, round.questions.map(q => ({ questionId: q.id, text: 'Decision ' + q.id })));
  }
  const end = nextInterviewRound(resumed);
  assert.equal(end.round, null);
  assert.equal(end.complete, true);
  const ids = iv.rounds.flatMap(r => r.questions.map(q => q.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes('mechanics-8'));
  saveAnswers(resumed, [{ questionId: 'core-7', option: 'Horror' }]);
  assert.ok(!iv.answers.some(a => a.questionId === 'mechanics-8'));
  assert.ok(iv.rounds[2].questions.some(q => q.id === 'mechanics-10'));
  const changed = reopen();
  const restored = saveAnswers(changed, [{ questionId: 'core-7', option: 'Puzzle' }]);
  assert.equal(restored.answers.find(a => a.questionId === 'mechanics-8')?.text, 'Decision mechanics-8');
  assert.equal(restored.answers.find(a => a.questionId === 'scope-5')?.text, 'Decision scope-5');
});

test('local projects with a saved topic round keep their original sequence after reopening', async t => {
  const { project, reopen, startInterview, saveAnswers, nextInterviewRound } = await setup(t);
  // Projects created before the short brief started with the same round as assisted projects.
  project.assistant = undefined;
  const first = startInterview(project);
  assert.equal(first.section, 0);
  saveAnswers(project, [{ questionId: 'core-7', option: 'Puzzle' }]);
  project.assistant = 'local';
  const resumed = reopen();
  assert.deepEqual(startInterview(resumed).questions, first.questions);
  const gameplay = nextInterviewRound(resumed).round!;
  assert.equal(gameplay.section, 1);
  assert.ok(gameplay.questions.some(q => q.id === 'core-1'));
  assert.ok(gameplay.questions.some(q => q.id === 'mechanics-8'));
});

test('exporting during a resumed interview updates generated decisions but preserves authored files', async t => {
  const { project } = await setup(t);
  const { createApp } = await import('../http/app');
  await using server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = 'http://127.0.0.1:' + address.port + '/api/projects/' + project.id;
  async function submit(action: string, pitch?: string) {
    const answers = pitch && [{ questionId: 'core-0', text: pitch }];
    const response = await fetch(base + '/interview/' + action, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers }),
    });
    assert.equal(response.status, 200, await response.text());
  }
  await submit('start');
  await submit('answers', 'Four buoys in 15 turns.');
  await submit('finish');
  await writeFile(join(project.folder, 'docs/00-vision.md'), 'Author notes.');
  await submit('start');
  await submit('answers', 'Three buoys in 12 turns.');
  for (const suffix of ['?format=plan', '']) {
    const response = await fetch(base + '/export' + suffix);
    assert.equal(response.status, 200);
    const zip = unzipSync(new Uint8Array(await response.arrayBuffer()));
    const text = (path: string) => new TextDecoder().decode(zip[path]);
    assert.equal(text('docs/00-vision.md'), 'Author notes.');
    for (const file of ['interview.md', 'docs/01-gdd.md', 'docs/15-roadmap.md', suffix ? 'START-HERE.md' : 'HANDOFF.md']) {
      assert.match(text(file), /Three buoys in 12 turns/, file);
      assert.doesNotMatch(text(file), /Four buoys in 15 turns/, file);
    }
  }
});

test('visual style is optional in the starter and stays in Visual direction for legacy projects', async t => {
  const { project, startInterview, saveAnswers, finishInterview, reopen } = await setup(t);
  const first = startInterview(project);
  const iv = saveAnswers(project, first.questions.map(({ id }) =>
    ({ questionId: id, text: id === 'art-0' ? '' : 'My decision' })));
  assert.deepEqual(missingEssentials(iv), []);
  // Recreate a saved eight-question starter predating the optional prompt.
  first.questions = first.questions.filter(q => q.id !== 'art-0');
  iv.answers = iv.answers.filter(a => a.questionId !== 'art-0');
  finishInterview(project);
  const restored = reopen();
  const visual = startInterview(restored, 5);
  assert.equal(visual.questions.filter(q => q.id === 'art-0').length, 1);
  const updated = saveAnswers(restored, [{ questionId: 'art-0', text: 'PSX horror' }]);
  assert.equal(updated.answers.find(a => a.questionId === 'art-0')?.text, 'PSX horror');
});
