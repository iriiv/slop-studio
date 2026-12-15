import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { QUICK_IDS } from '../../../shared/interview';

async function setup(t: TestContext) {
  const folder = await fs.mkdtemp(path.join(tmpdir(), 'slop-plan-'));
  const original = process.env.SLOP_DATA_DIR;
  process.env.SLOP_DATA_DIR = folder;
  const { store, defaultState } = await import('../state/store');
  const saved = store.state;
  store.state = defaultState();
  store.state.settings.projectsFolder = folder;
  t.mock.method(store, 'mutate', (fn: Parameters<typeof store.mutate>[0]) => fn(store.state));
  t.after(async () => {
    store.state = saved;
    if (original === undefined) delete process.env.SLOP_DATA_DIR;
    else process.env.SLOP_DATA_DIR = original;
    await fs.rm(folder, { recursive: true, force: true, maxRetries: 3 });
  });
  const { createProject, readDoc } = await import('./projects');
  const { preparePlan } = await import('./preparePlan');
  const { content } = await import('../content/loader');
  const project = await createProject({
    name: 'Ferry', assistant: 'local', engine: 'none', docLanguage: 'en', globalPrompt: 'Original pitch',
  });
  const iv = store.state.interviews[project.id];
  const bank = new Map(Object.values(content.questions).flat().map(q => [q.id, q]));
  iv.rounds.push({ id: 'quick', quick: true, index: 1, createdAt: '', questions: QUICK_IDS.map(id => bank.get(id)!) });
  const read = (file: string) => readDoc(project, 'docs/' + file + '.md');
  const answer = (id: string, text: string, option = '') => iv.answers.push({ questionId: id, text, option, delegated: false });
  return { iv, bank, answer, read, generate: () => preparePlan(project) };
}

test('the first playable plan pairs actions with outcomes and keeps deferred work out of QA', async t => {
  const { iv, bank, answer, read, generate } = await setup(t);
  const extra = ['core-6', 'controls-1', 'mechanics-0', 'tech-1', 'scope-1', 'scope-6'];
  iv.rounds.push({ id: 'extra', section: 8, index: 2, createdAt: '', questions: extra.map(id => bank.get(id)!) });
  answer('core-0', 'Ferry three passengers.');
  answer('core-7', '', 'Puzzle');
  answer('core-1', 'Pick up Ada.');
  answer('core-10', 'Sail to the opposite shore.');
  answer('core-6', 'Rescue everyone.');
  answer('controls-1', 'Select a passenger.', 'Tap');
  answer('mechanics-0', 'Each crossing takes one turn.');
  answer('mechanics-7', 'Everyone lands within five turns.', 'Complete a goal');
  answer('mechanics-1', 'Return to the first bank.', 'Restart');
  answer('scope-0', 'One crossing.');
  answer('scope-5', 'Two people finish unaided.');
  answer('tech-1', 'Cloud profile.', 'Progress');
  answer('scope-1', 'Online saves.');
  answer('scope-6', 'No prizes.');

  assert.equal((await generate()).updated.length, 7);
  const gdd = await read('01-gdd');
  assert.match(gdd, /Ferry three passengers\.[\s\S]+First playable brief[\s\S]+One crossing\.[\s\S]+Technical requirements/);
  assert.doesNotMatch(gdd, /Original pitch|Decisions still needed/);
  for (const id of [...QUICK_IDS.slice(1), ...extra]) assert.equal(gdd.split(bank.get(id)!.text).length, 2, id);

  const qa = await read('12-qa-plan');
  assert.match(qa, /Select a passenger\.[\s\S]+Each crossing takes one turn/);
  assert.match(qa, /final allowed action[\s\S]+Expected result[\s\S]+Everyone lands within five turns/);
  assert.match(qa, /miss the goal[\s\S]+Expected result[\s\S]+Return to the first bank/);
  assert.doesNotMatch(qa, /Cloud profile|Online saves|No prizes|\[ \] Verify /);
  assert.match(await read('11-technical-spec'), /Cloud profile/);

  const roadmap = await read('15-roadmap');
  const [prototype, later] = roadmap.split('## Deferred features');
  for (const value of ['One crossing', 'Pick up Ada', 'Rescue everyone', 'Everyone lands', 'Return to the first bank', 'Two people']) {
    assert.ok(prototype.split('## Prototype decisions')[0].includes(value));
  }
  assert.doesNotMatch(prototype, /Cloud profile|Online saves|No prizes/);
  assert.match(later, /Online saves[\s\S]+Excluded features[\s\S]+No prizes/);
  assert.deepEqual((await generate()).updated, []);
});

test('early drafts prompt for missing rules and open-ended play does not assume a final win', async t => {
  const { bank, answer, read, generate } = await setup(t);
  answer('core-1', 'Place a tile.');
  await generate();
  const draft = await read('12-qa-plan');
  assert.match(draft, /Decisions still needed/);
  for (const id of ['scope-0', 'mechanics-7', 'scope-5']) assert.equal(draft.split(bank.get(id)!.text).length, 2);
  assert.doesNotMatch(draft, /Last action|Missed goal|Acceptance/);

  answer('mechanics-7', 'Build freely.', 'Open-ended play');
  answer('mechanics-1', 'Try again.', 'Keep playing');
  await generate();
  const qa = await read('12-qa-plan');
  assert.match(qa, /Build freely/);
  assert.doesNotMatch(qa, /Last action|Missed goal|reset/);
});
