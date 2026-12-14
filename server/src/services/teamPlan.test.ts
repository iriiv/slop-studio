import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { after, before, beforeEach } from 'node:test';
import type { Employee, Project } from '../../../shared/types';

const root = path.join(tmpdir(), 'slop-plan-' + randomUUID());
let planTeam: typeof import('./teamPlan').planTeam;
let state: typeof import('../state/store');
before(async () => {
  // The store loads on import. Use an absent directory and ensure preview never creates it.
  const previous = process.env.SLOP_DATA_DIR;
  process.env.SLOP_DATA_DIR = root;
  try {
    state = await import('../state/store');
    ({ planTeam } = await import('./teamPlan'));
    assert.equal((await import('../config')).DATA_DIR, root);
  } finally {
    if (previous === undefined) delete process.env.SLOP_DATA_DIR;
    else process.env.SLOP_DATA_DIR = previous;
  }
});
after(() => assert.equal(existsSync(root), false));

const game: Project = {
  id: 'game', slug: 'cloud-tower', name: 'Cloud Tower', engine: 'roblox', stage: 'development',
  stageForced: false, docLanguage: 'en', globalPrompt: 'Race to the sky', folder: 'private-folder',
  createdAt: '', updatedAt: '',
};
function hire(roleId: string, id = roleId, projectId = game.id): Employee {
  return {
    id, projectId, roleId, name: 'Member ' + id, avatar: { skin: 0, hair: 1, shirt: 0, hairStyle: 0 },
    status: 'idle', taskId: null, hiredAt: '', stats: { done: 0, failed: 0 },
  };
}
beforeEach(() => {
  const db = state.store.state = state.defaultState();
  db.projects.push(game);
  db.settings.modelTiers = { light: 'small', balanced: 'medium', smart: 'large' };
  db.employees.push(hire('game-designer', 'local'), hire('qa-tester', 'outsider', 'other'),
    hire('producer'), hire('security-reviewer'), hire('unknown-role'));
});

const signal = new AbortController().signal;
const goal = 'Research co-op gameplay';
const task = { roleId: 'game-designer', kind: 'research', title: 'Compare game loops', description: 'List two trade-offs.' };
function response(assignments: unknown[], text = JSON.stringify({ assignments })) {
  return JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text } }) + '\n{"type":"turn.completed"}';
}

test('preview uses the orchestrator and project context, offers only eligible roles and leaves state intact', async () => {
  const db = state.store.state;
  db.employees.push(hire('builder-3d', 'sculptor'));
  db.references.push({ id: 'r', projectId: game.id, filename: '00000000-sky.png', kind: 'image',
    caption: 'Storm clouds', size: 300, uploadedAt: '' });
  const before = structuredClone(db);
  const result = await planTeam(game, goal, signal, async (prompt, request, guidance, _, model) => {
    assert.equal(model, 'medium');
    assert.equal(request, signal);
    assert.match(guidance!, /strict JSON/);
    assert.doesNotMatch(prompt, /private-folder|outsider/);
    const input = JSON.parse(prompt);
    assert.equal(input.project.pitch, game.globalPrompt);
    assert.equal(input.references[0].note, 'Storm clouds');
    assert.equal(input.question, goal);
    assert.deepEqual(input.availableRoles.map(({ roleId, kinds }: { roleId: string; kinds: string[] }) => [roleId, kinds]),
      [['game-designer', ['research']], ['builder-3d', ['art', 'dev']]]);
    return response([{ ...task, title: '  ' + task.title }, { ...task, roleId: 'builder-3d', kind: 'art', title: 'Sketch clouds' }]);
  });
  assert.deepEqual(result.route, { group: 'orchestrator', tier: 'balanced', model: 'medium', tokenMax: false });
  assert.deepEqual(result.suggestions, [
    { assigneeId: 'local', kind: 'research', title: task.title, description: task.description },
    { assigneeId: 'sculptor', kind: 'art', title: 'Sketch clouds', description: task.description },
  ]);
  assert.deepEqual(state.store.state, before);
});

test('context opt-out sends only the goal and eligible role metadata, and Token Max overrides the chosen tier', async () => {
  const settings = state.store.state.settings;
  settings.codexProjectContext = false;
  settings.teamTiers.orchestrator = 'light';
  for (const powerLevel of [0, 4]) {
    const result = await planTeam({ ...game, powerLevel }, goal, signal, async (prompt, _, _guide, _timeout, model) => {
      assert.equal(model, powerLevel === 4 ? 'large' : 'small');
      const input = JSON.parse(prompt);
      assert.deepEqual(Object.keys(input).sort(), ['availableRoles', 'history', 'question']);
      assert.deepEqual(Object.keys(input.availableRoles[0]).sort(), ['count', 'kinds', 'roleId', 'title']);
      assert.doesNotMatch(prompt, /local|outsider|Cloud Tower|Race to the sky/);
      return response([task]);
    });
    assert.equal(result.route.tokenMax, powerLevel === 4);
  }
});

test('disabled Codex, cancellation and no eligible staff all fail before a model call', async () => {
  const skip = async () => assert.fail('No model call expected');
  const db = state.store.state;
  db.settings.codexEnabled = false;
  await assert.rejects(planTeam(game, goal, signal, skip), { status: 403 });
  db.settings.codexEnabled = true;
  await assert.rejects(planTeam(game, goal, AbortSignal.abort(), skip), { name: 'AbortError' });
  db.employees[0].status = 'error';
  await assert.rejects(planTeam(game, goal, signal, skip), { status: 409 });
});

test('rejects unsupported roles or kinds, role overbooking, empty plans, invalid fields and malformed CLI replies', async () => {
  for (const override of [
    { kind: 'qa' }, { roleId: 'qa-tester', kind: 'qa' }, { roleId: 'invented' }, { kind: 'doc' }, { kind: 'review' },
    { assigneeId: 'outsider' }, { model: 'large' }, { docPath: 'secret' }, { description: '  ' }, { title: 'x'.repeat(121) },
  ]) {
    await assert.rejects(planTeam(game, goal, signal, async () => response([{ ...task, ...override }])), { status: 502 });
  }
  for (const reply of [response([]), response([task, task]), response([], 'bad json'), response([task]).split('\n')[0]]) {
    await assert.rejects(planTeam(game, goal, signal, async () => reply), { status: 502 });
  }
  const db = state.store.state;
  db.employees = Array.from({ length: 13 }, (_, i) => hire(task.roleId, String(i)));
  await assert.rejects(planTeam(game, goal, signal, async () => response(db.employees.map(() => task))), { status: 502 });
  assert.deepEqual(db.tasks, []);
});

test('different hires can share one role, but a changed roster cannot reassign preview work to new hires', async () => {
  const db = state.store.state;
  db.employees[0].status = 'working';
  db.employees.push(hire(task.roleId, 'free'));
  const result = await planTeam(game, goal, signal, async () => response([task, { ...task, title: 'Another study' }]));
  assert.deepEqual(result.suggestions.map((s) => s.assigneeId), ['free', 'local']);
  await assert.rejects(planTeam(game, goal, signal, async () => {
    db.employees = [hire(task.roleId, 'replacement')];
    return response([task]);
  }), { status: 409 });
});
