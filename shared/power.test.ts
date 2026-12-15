import assert from 'node:assert/strict';
import test from 'node:test';
import { POWER_LEVELS, planCrew } from './power';
import { HIRABLE_ROLES } from './roles';

test('power presets grow a new team without recruiting QA by default', () => {
  assert.deepEqual(POWER_LEVELS.map((power) => power.parallel), [1, 2, 3, 4, 8]);
  const plans = POWER_LEVELS.map((power) => planCrew(power, [], [], false).selected);
  assert.deepEqual(plans.map((plan) => plan.length), [2, 4, 8, 14, 22]);
  assert.ok(plans.flat().every((role) => role.department !== 'qa'));
  assert.deepEqual(plans[0].map((role) => role.id), ['producer', 'game-designer']);
});

test('user hire counts and optional QA work together at maximum power', () => {
  const max = POWER_LEVELS[4];
  const plan = planCrew(max, [], [], true);
  assert.equal(plan.selected.length, 25);
  assert.equal(plan.selected.length, HIRABLE_ROLES.length);
  assert.equal(plan.selected.filter((role) => role.department === 'qa').length, 3);
  assert.ok(plan.selected.every((role) => role.id !== 'test-automation'));
  assert.equal(planCrew(max, [], [], true, 0).selected.length, 0);
  const one = planCrew(max, [], [], true, 1).selected;
  assert.equal(one.length, 1);
  assert.equal(one[0]?.department, 'qa');
});

test('power changes respect filled roles and put required hires first', () => {
  const team = [{ roleId: 'producer' }];
  const plan = planCrew(POWER_LEVELS[0], team, [
    { roleId: 'producer', priority: 'need', reason: '' },
    { roleId: 'art-director', priority: 'nice', reason: '' },
    { roleId: 'ui-designer', priority: 'need', reason: '' },
  ], false);
  assert.deepEqual(plan.selected.map((r) => r.id), ['ui-designer']);
  team.push({ roleId: 'ui-designer' }, { roleId: 'game-designer' });
  assert.equal(planCrew(POWER_LEVELS[0], team, [], false).selected.length, 0);
  const full = HIRABLE_ROLES.map((r) => ({ roleId: r.id }));
  assert.deepEqual(planCrew(POWER_LEVELS[4], full, [], true), { selected: [], capacity: 0, qaAvailable: false });
});
