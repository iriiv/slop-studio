import test from 'node:test';
import assert from 'node:assert/strict';
import { AREAS } from '../../../shared/areas';
import { ROLES, roleById } from '../../../shared/roles';
import { content } from './loader';

test('each interview topic has at least four questions', () => {
  for (const area of AREAS) {
    const questions = content.questions[area.id];
    assert.ok(questions.length >= 4, area.id);
    for (const question of questions) {
      assert.ok(question.text.length > 10, question.id);
      assert.equal(question.area, area.id);
      if (question.options) assert.ok(question.options.length >= 2, question.id);
    }
  }
});

test('document templates match the role catalog', () => {
  assert.ok(content.templates.length >= 15);
  assert.ok(content.templates.some((t) => t.required));
  for (const template of content.templates) {
    assert.ok(template.path.startsWith('docs/') && template.path.endsWith('.md'), template.path);
    assert.ok(template.title.length > 2, template.path);
    assert.ok(template.body.includes('{{name}}'), template.path);
    const owner = roleById(template.ownerRoleId);
    assert.ok(owner, `${template.path}: owner`);
    assert.ok(owner.writes.includes(template.path), `${template.path}: role does not list the document`);
    for (const area of template.areas) assert.ok(AREAS.some((a) => a.id === area), `${template.path}: topic ${area}`);
  }
  const paths = content.templates.map((t) => t.path);
  assert.equal(new Set(paths).size, paths.length);
});

test('all documents assigned to roles have templates', () => {
  const paths = new Set(content.templates.map((t) => t.path));
  for (const role of ROLES) {
    for (const docPath of role.writes) assert.ok(paths.has(docPath), `${role.id}: ${docPath}`);
  }
});

test('setup guides link to existing integrations', () => {
  const ids = ['codex', 'studio', 'robloxMcp', 'godot', 'godotMcp'];
  for (const id of ids) assert.ok(content.skills.some((s) => s.integration === id), id);
  for (const skill of content.skills) {
    assert.ok(skill.title && skill.summary && skill.body.length > 100, skill.id);
    if (skill.integration) assert.ok(ids.includes(skill.integration), skill.id);
  }
  assert.ok(content.samplePrompt.length > 50);
});
