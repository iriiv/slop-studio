import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { ApiError } from './errors';
import { parseFrontmatter } from './frontmatter';
import { isInside, safeJoin, slugify } from './fsx';

test('slugify transliterates Cyrillic and replaces punctuation with dashes', () => {
  assert.equal(slugify('Башня Монстров'), 'bashnya-monstrov');
  assert.equal(slugify('  Tower   Rush!!  '), 'tower-rush');
  assert.equal(slugify('Ёж и Щука'), 'ezh-i-shchuka');
  assert.equal(slugify('***'), 'studio');
  assert.equal(slugify('a'.repeat(80)).length, 48);
});

test('safeJoin keeps paths within the given root', () => {
  const root = path.resolve('D:/games/demo');
  assert.equal(safeJoin(root, 'docs', 'a.md'), path.join(root, 'docs', 'a.md'));
  assert.throws(() => safeJoin(root, '..', 'secret.md'), ApiError);
  assert.throws(() => safeJoin(root, 'docs/../../x.md'), ApiError);
  assert.equal(isInside(root, root), true);
  assert.equal(isInside(root, root + '-2'), false);
});

test('frontmatter separates the header and body', () => {
  const text = '---\ntitle: Game Design Document\nowner: game-designer\nrequired: true\nareas: core mechanics\n---\n\n# Heading\n\nBody.\n';
  const { data, body } = parseFrontmatter(text);
  assert.equal(data.title, 'Game Design Document');
  assert.equal(data.owner, 'game-designer');
  assert.equal(data.required, 'true');
  assert.equal(data.areas, 'core mechanics');
  assert.ok(body.startsWith('# Heading'));
  assert.ok(body.endsWith('Body.'));
});

test('frontmatter preserves the whole file when no header is present', () => {
  const { data, body } = parseFrontmatter('# Plain file\n\n内容');
  assert.deepEqual(data, {});
  assert.equal(body, '# Plain file\n\n内容');
});
