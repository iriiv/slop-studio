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

test('four focused rounds cover every topic and preserve the latest answer on disk', async (t) => {
  const { project, startInterview, nextInterviewRound, saveAnswers, interviewOf, writeInterviewFile } = await setup(t);
  const first = startInterview(project);
  const iv = interviewOf(project.id);
  assert.equal(startInterview(project).id, first.id);
  const expected = [
    ['core'],
    ['mechanics', 'controls', 'content'],
    ['art', 'audio', 'story'],
    ['scope', 'tech', 'monetization'],
  ];
  for (const [i, areas] of expected.entries()) {
    const round = i ? nextInterviewRound(project).round : first;
    assert.ok(round);
    assert.equal(round.index, i + 1);
    assert.ok(round.questions.length >= 3 && round.questions.length <= 5);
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
  assert.match(text, /Round 3 — Art, sound and story/);
  assert.deepEqual(await fs.readdir(project.folder), ['interview.md']);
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
  for (let i = 0; i < 3; i++) assert.ok(nextInterviewRound(project).round);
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
