import assert from 'node:assert/strict';
import test from 'node:test';
import { autoTiers, DEFAULT_TIERS, MODEL_GROUPS, modelRoute, roleRoute, taskRoute, type ModelGroup } from './models';
import { POWER_LEVELS } from './power';
import type { Settings, TaskKind } from './types';

const settings = (): Settings => ({
  projectsFolder: null, docLanguage: 'en', codexEnabled: true, codexModel: '', codexProjectContext: true,
  demoMode: true, maxConcurrentTasks: 2, onboardingDone: true,
  teamTiers: { ...DEFAULT_TIERS }, modelTiers: autoTiers(),
  autoModels: { light: 'auto-small', balanced: 'auto-medium', smart: 'auto-large' },
});

test('the studio reserves Smart for development and 3D by default', () => {
  const prefs = settings();
  const groups = Object.fromEntries(MODEL_GROUPS.map(group => [group, modelRoute(prefs, {}, group).tier]));
  assert.deepEqual(groups, {
    interview: 'light', content: 'light', marketing: 'light', qa: 'light',
    orchestrator: 'balanced', design: 'balanced', art: 'balanced', audio: 'balanced',
    dev: 'smart', '3d': 'smart',
  });
  assert.equal(roleRoute(prefs, {}, 'orchestrator').group, 'orchestrator');
  assert.equal(roleRoute(prefs, {}, 'artist-2d').group, 'art');
  assert.equal(roleRoute(prefs, {}, 'builder-3d').group, '3d');
  assert.equal(roleRoute(prefs, {}, 'market-researcher').model, 'auto-small');
});

test('routing follows the assigned work even when the role belongs to a different team', () => {
  const prefs = settings();
  const cases: [TaskKind, string, ModelGroup][] = [
    ['doc', 'game-designer', 'design'],
    ['doc', 'art-director', 'art'],
    ['dev', 'ui-designer', 'dev'],
    ['art', 'ui-designer', 'art'],
    ['art', 'builder-3d', '3d'],
    ['dev', 'builder-3d', '3d'],
    ['qa', 'release-engineer', 'qa'],
    ['review', 'code-reviewer', 'qa'],
    ['copy', 'market-researcher', 'marketing'],
    ['copy', 'narrative-designer', 'content'],
    ['research', 'game-designer', 'marketing'],
    ['audio', 'audio-implementer', 'audio'],
    ['dev', 'audio-implementer', 'dev'],
  ];
  for (const [kind, role, group] of cases) {
    assert.deepEqual(taskRoute(prefs, {}, { kind }, role), modelRoute(prefs, {}, group), role + ' ' + kind);
  }
});

test('per-team settings select a tier and a manual ID overrides Auto only for that tier', () => {
  const prefs = settings();
  prefs.teamTiers.qa = 'balanced';
  prefs.modelTiers.balanced = 'my-review-model';
  assert.deepEqual(taskRoute(prefs, {}, { kind: 'qa' }, 'release-engineer'), {
    group: 'qa', tier: 'balanced', model: 'my-review-model', tokenMax: false,
  });
  assert.equal(modelRoute(prefs, {}, 'interview').model, 'auto-small');
  assert.equal(roleRoute(prefs, {}, 'gameplay-developer').model, 'auto-large');
  prefs.modelTiers.balanced = '';
  assert.equal(modelRoute(prefs, {}, 'qa').model, 'auto-medium');
  delete prefs.autoModels;
  assert.equal(modelRoute(prefs, {}, 'qa').model, '');
});

test('Token Max overrides every group, including interview and cross-team work, without changing defaults', () => {
  const prefs = settings();
  prefs.teamTiers.dev = 'light';
  prefs.teamTiers['3d'] = 'balanced';
  prefs.modelTiers.smart = 'my-smart-id';
  const before = structuredClone(prefs);
  const max = { powerLevel: POWER_LEVELS.findIndex(p => p.name === 'Token Max') };
  for (const group of MODEL_GROUPS) {
    assert.deepEqual(modelRoute(prefs, max, group), { group, tier: 'smart', model: 'my-smart-id', tokenMax: true });
  }
  assert.equal(taskRoute(prefs, max, { kind: 'dev' }, 'ui-designer').model, 'my-smart-id');
  assert.equal(taskRoute(prefs, max, { kind: 'art' }, 'builder-3d').model, 'my-smart-id');
  assert.equal(taskRoute(prefs, max, { kind: 'qa' }, 'release-engineer').model, 'my-smart-id');
  assert.equal(taskRoute(prefs, max, { kind: 'research' }, 'game-designer').model, 'my-smart-id');
  assert.equal(roleRoute(prefs, max, 'copywriter').model, 'my-smart-id');
  assert.deepEqual(prefs, before);
  for (let powerLevel = 0; powerLevel < max.powerLevel; powerLevel++) {
    assert.equal(taskRoute(prefs, { powerLevel }, { kind: 'dev' }, 'ui-designer').model, 'auto-small');
    assert.equal(taskRoute(prefs, { powerLevel }, { kind: 'dev' }, 'builder-3d').model, 'auto-medium');
    assert.equal(modelRoute(prefs, { powerLevel }, 'interview').tokenMax, false);
  }
});
