import test from 'node:test';
import assert from 'node:assert/strict';
import { DEPARTMENTS, HIRABLE_ROLES, ORCHESTRATOR, ROLES, ROOMS, profileSkills, roleById, rolesTaking, rolesWritingDoc } from './roles';

test('role IDs are unique', () => {
  const ids = ROLES.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('each role has a department, room, responsibilities and persona', () => {
  for (const role of ROLES) {
    assert.ok(role.department in DEPARTMENTS, `${role.id}: department`);
    assert.ok(role.room in ROOMS, `${role.id}: room`);
    assert.ok(role.duties.length > 0, `${role.id}: duties`);
    assert.ok(role.persona.length > 40, `${role.id}: persona`);
  }
});

test('only three QA roles can be hired and existing automation engineers still take assignments', () => {
  assert.deepEqual(HIRABLE_ROLES.filter((r) => r.department === 'qa').map((r) => r.id),
    ['qa-tester', 'code-reviewer', 'security-reviewer']);
  const previous = roleById('test-automation');
  assert.ok(previous);
  assert.ok(rolesTaking('qa').includes(previous));
  assert.ok(rolesTaking('dev').includes(previous));
});

test('marketing roles have distinct portrait accessories', () => {
  const marketing = HIRABLE_ROLES.filter((role) => role.department === 'marketing');
  assert.equal(new Set(marketing.map((role) => role.prop)).size, marketing.length);
});

test('the editor changes only the selected skills, retaining notes, line endings and other sections', () => {
  const notes = '# Custom\r\n\r\n## Project skills\r\nNotes\r\n';
  const tail = '## More\r\n- .agents/skills/slop-audio/SKILL.md\r\n';
  const section = profileSkills(notes + '* `.agents/skills/slop-ui/SKILL.md`\r\n' + tail, ['slop-art']);
  assert.deepEqual([...section.ids], ['slop-ui']);
  assert.equal(section.toggle('slop-ui'), notes + tail);
  const previous = profileSkills('Old profile', ['slop-art']);
  const modified = previous.toggle('slop-ui');
  assert.ok(modified.startsWith('Old profile\n'));
  assert.deepEqual([...profileSkills(modified, []).ids], ['slop-ui', 'slop-art']);
});

test('the orchestrator is always present and cannot be hired', () => {
  assert.equal(ORCHESTRATOR.id, 'orchestrator');
  assert.ok(!HIRABLE_ROLES.some((r) => r.id === 'orchestrator'));
  assert.ok(HIRABLE_ROLES.length >= 20);
});

test('each document has exactly one owner', () => {
  const owners = new Map<string, number>();
  for (const role of ROLES) {
    for (const docPath of role.writes) owners.set(docPath, (owners.get(docPath) ?? 0) + 1);
  }
  for (const [docPath, count] of owners) assert.equal(count, 1, docPath);
  assert.ok(rolesWritingDoc('docs/01-gdd.md')[0]?.id === 'game-designer');
});

test('all tasks have eligible roles and reviews go to reviewers', () => {
  for (const kind of ['doc', 'review', 'dev', 'art', 'audio', 'copy', 'qa'] as const) {
    assert.ok(rolesTaking(kind).length > 0, kind);
  }
  assert.ok(rolesTaking('review').every((r) => r.room === 'review'));
  assert.ok(rolesTaking('review').some((r) => r.id === 'code-reviewer'));
});
