import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import type { Project } from '../../../shared/types';

async function setup(t: TestContext) {
  const folder = await fs.mkdtemp(path.join(tmpdir(), 'slop-interview-'));
  const original = process.env.SLOP_DATA_DIR;
  process.env.SLOP_DATA_DIR = folder;
  const { store, defaultState } = await import('../state/store');
  const interview = await import('./interview');
  const saved = store.state;
  store.state = defaultState();
  t.mock.method(store, 'mutate', (fn: Parameters<typeof store.mutate>[0]) => fn(store.state));
  t.after(async () => {
    store.state = saved;
    if (original === undefined) delete process.env.SLOP_DATA_DIR;
    else process.env.SLOP_DATA_DIR = original;
    await fs.rm(folder, { recursive: true, force: true, maxRetries: 3 });
  });
  const project: Project = {
    id: 'island', name: 'Island', folder, slug: 'island', stage: 'pitch', engine: 'roblox', docLanguage: 'en',
    globalPrompt: 'Discover floating islands.', stageForced: false, createdAt: '', updatedAt: '',
  };
  return { project, ...interview };
}

test('nine focused rounds cover every topic and preserve the latest answer on disk', async (t) => {
  const { project, startInterview, nextInterviewRound, saveAnswers, interviewOf, writeInterviewFile } = await setup(t);
  const first = startInterview(project);
  const iv = interviewOf(project.id);
  assert.equal(startInterview(project).id, first.id);
  const expected = [
    ['core', 'art'],
    ['core', 'mechanics'],
    ['story'],
    ['story', 'art'],
    ['content', 'core'],
    ['art', 'controls'],
    ['audio'],
    ['tech', 'controls'],
    ['scope'],
  ];
  for (const [i, areas] of expected.entries()) {
    const round = i ? nextInterviewRound(project).round : first;
    assert.ok(round);
    assert.equal(round.index, i + 1);
    assert.ok(round.questions.length >= 1);
    assert.ok(round.questions.every((q) => q.area !== 'audience'));
    assert.deepEqual([...new Set(round.questions.map((q) => q.area))], areas);
    saveAnswers(project, round.questions.map((q) => ({ questionId: q.id, delegated: true })));
  }
  const all = iv.rounds.flatMap((r) => r.questions);
  assert.equal(new Set(all.map((q) => q.id)).size, all.length);
  assert.deepEqual(all.find((q) => q.id === 'art-5')?.options, ['2D', '3D', 'Mixed 2D and 3D']);
  for (let i = 0; i < 12; i++) saveAnswers(project, [{ questionId: 'core-0', text: `Latest idea ${i}` }]);
  const result = nextInterviewRound(project);
  assert.equal(result.round, null);
  assert.equal(result.complete, true);
  await writeInterviewFile(project);
  const text = await fs.readFile(path.join(project.folder, 'interview.md'), 'utf8');
  assert.match(text, /Latest idea 11/);
  assert.doesNotMatch(text, /Latest idea 10/);
  assert.match(text, /Round 6 — Visual direction/);
  assert.deepEqual(await fs.readdir(project.folder), ['interview.md']);
});

test('changing branches keeps inactive answers out of the plan and restores them on return', async t => {
  const { project, startInterview, saveAnswers, nextInterviewRound, writeInterviewFile } = await setup(t);
  startInterview(project);
  saveAnswers(project, [{ questionId: 'core-7', option: 'Puzzle' }]);
  const gameplay = nextInterviewRound(project).round!;
  assert.ok(gameplay.questions.some(q => q.id === 'mechanics-8'));
  saveAnswers(project, [{ questionId: 'mechanics-8', text: 'Rotate the tiles' }]);
  const changed = saveAnswers(project, [{ questionId: 'core-7', option: 'Horror' }]);
  assert.ok(gameplay.questions.some(q => q.id === 'mechanics-10'));
  assert.ok(!changed.answers.some(a => a.questionId === 'mechanics-8'));
  const restored = saveAnswers(project, [{ questionId: 'core-7', option: 'Puzzle' }]);
  assert.equal(restored.answers.find(a => a.questionId === 'mechanics-8')?.text, 'Rotate the tiles');
  await writeInterviewFile(project);
});

test('only Codex projects can receive a single follow-up per checkpoint', async t => {
  const { project, startInterview, saveAnswers, writeInterviewFile } = await setup(t);
  const { clarify } = await import('./clarification');
  const signal = new AbortController().signal;
  const round = startInterview(project);
  saveAnswers(project, [{ questionId: 'core-0', text: 'Escape a sinking island.' }]);
  let calls = 0;
  const run = async () => {
    calls++;
    return '{"type":"item.completed","item":{"type":"agent_message","text":"How fast does the island sink?"}}\n{"type":"turn.completed"}';
  };
  project.assistant = 'local';
  assert.equal(await clarify(project, signal, run), null);
  assert.equal(calls, 0);
  project.assistant = 'codex';
  const question = await clarify(project, signal, run);
  assert.ok(question);
  assert.equal(round.questions.at(-1)?.id, question.id);
  saveAnswers(project, [{ questionId: question.id, text: 'One tile every ten seconds.' }]);
  assert.equal(await clarify(project, signal, run), null);
  assert.equal(calls, 1);
  await writeInterviewFile(project);
  assert.match(await fs.readFile(path.join(project.folder, 'interview.md'), 'utf8'), /One tile every ten seconds/);
});

test('a legacy mixed round can continue without duplicates and finish with open questions', async (t) => {
  const { project, interviewOf, nextInterviewRound, finishInterview, writeInterviewFile } = await setup(t);
  const { content } = await import('../content/loader');
  const iv = interviewOf(project.id);
  project.stage = 'interview';
  iv.status = 'active';
  const questions = [content.questions.core[0], content.questions.mechanics[0], content.questions.art[0]];
  iv.rounds.push({ index: 1, id: 'old', createdAt: '', questions });
  iv.answers.push({ questionId: 'core-0', text: 'Original idea', option: '', delegated: false });
  for (let i = 0; i < 9; i++) assert.ok(nextInterviewRound(project).round);
  const exhausted = nextInterviewRound(project);
  assert.equal(exhausted.complete, false);
  assert.equal(exhausted.round, null);
  assert.deepEqual(iv.rounds[0].questions, questions);
  const ids = iv.rounds.flatMap((r) => r.questions.map((q) => q.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes('art-5'));
  assert.equal(finishInterview(project).status, 'done');
  assert.equal(project.stage, 'preproduction');
  await writeInterviewFile(project);
  const text = await fs.readFile(path.join(project.folder, 'interview.md'), 'utf8');
  assert.match(text, /Original idea/);
  assert.match(text, /Unanswered/);
});
