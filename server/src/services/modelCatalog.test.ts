import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';

let catalog: typeof import('./modelCatalog');
let root: string;
before(async () => {
  // Importing the catalog opens the studio store. Keep both it and the picker cache in a fixture.
  root = await mkdtemp(path.join(tmpdir(), 'slop-models-'));
  const previous = process.env.SLOP_DATA_DIR;
  process.env.SLOP_DATA_DIR = root;
  try {
    catalog = await import('./modelCatalog');
    assert.equal((await import('../config')).DATA_DIR, root);
  } finally {
    if (previous === undefined) delete process.env.SLOP_DATA_DIR;
    else process.env.SLOP_DATA_DIR = previous;
  }
});
after(async () => {
  if (root && path.dirname(root) === path.resolve(tmpdir()) && path.basename(root).startsWith('slop-models-')) {
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
  }
});

test('the catalog keeps only unique visible text models and strips account data and instructions', () => {
  const rows = catalog.visibleModels([
    { id: 'opaque-id', model: 'test-sol', displayName: '  Sol  ', isDefault: true, inputModalities: ['image', 'text'],
      accountId: 'private-member', baseInstructions: 'private-instructions' },
    { model: 'test-sol', displayName: 'Duplicate' },
    { id: 'test-mini', displayName: '  ' },
    { model: 'hidden-astra', hidden: true },
    { model: 'images', inputModalities: ['image'] },
    { model: '--config' }, { model: 'bad id' }, { id: 'x'.repeat(81) }, { id: 3 }, {}, null,
  ]);
  assert.deepEqual(rows, [
    { id: 'test-sol', name: 'Sol', isDefault: true },
    { id: 'test-mini', name: 'test-mini', isDefault: false },
  ]);
});

test('Auto chooses Luna, Sol and Astra when present and uses only available IDs for smaller catalogs', () => {
  const choose = (...ids: string[]) => catalog.recommend(catalog.visibleModels(
    ids.map(id => ({ id, isDefault: id === 'main' })),
  ));
  assert.deepEqual(choose('main', 'test-mini', 'test-terra', 'test-pro', 'test.LUNA', 'test-sol', 'test-astra'),
    { light: 'test.LUNA', balanced: 'test-sol', smart: 'test-astra' });
  assert.deepEqual(choose('test-terra', 'main', 'test-mini', 'test-pro'),
    { light: 'test-mini', balanced: 'test-terra', smart: 'test-pro' });
  assert.deepEqual(choose('test-terra', 'main'), { light: 'test-terra', balanced: 'test-terra', smart: 'main' });
  assert.deepEqual(choose('first', 'main'), { light: 'main', balanced: 'main', smart: 'main' });
  assert.deepEqual(choose('single'), { light: 'single', balanced: 'single', smart: 'single' });
  assert.deepEqual(choose(), { light: '', balanced: '', smart: '' });
});

test('a successful model lookup takes precedence over the local picker cache', async () => {
  const models = catalog.visibleModels([{ model: 'test-mini' }, { model: 'main', isDefault: true }]);
  const result = await catalog.discoverModels(async () => models, async () => assert.fail('Unexpected cache read'));
  assert.deepEqual(result, { source: 'codex', models, recommended: { light: 'test-mini', balanced: 'main', smart: 'main' } });
});

test('offline discovery reads the picker fixture without exposing identity, instructions or diagnostics', async () => {
  await writeFile(path.join(root, 'models_cache.json'), JSON.stringify({
    account_id: 'private-account',
    models: [
      { slug: 'local-luna', display_name: 'Luna', visibility: 'list', input_modalities: ['text'],
        base_instructions: 'private-policy', model_messages: { instructions_template: 'private-template' } },
      { slug: 'private-hidden', visibility: 'hide' },
      { slug: 'private-internal', visibility: 'internal' },
      { slug: 'private-image', visibility: 'list', input_modalities: ['image'] },
    ],
  }));
  const result = await catalog.discoverModels(
    async () => { throw new Error('private-diagnostic'); },
    () => catalog.readPickerCache(root),
  );
  assert.equal(result.source, 'cache');
  assert.deepEqual(result.models, [{ id: 'local-luna', name: 'Luna', isDefault: false }]);
  assert.deepEqual(result.recommended, { light: 'local-luna', balanced: 'local-luna', smart: 'local-luna' });
  assert.doesNotMatch(JSON.stringify(result), /private-/);
});

test('an empty lookup and an unreadable cache leave Auto on the Codex default', async () => {
  await writeFile(path.join(root, 'models_cache.json'), '{broken');
  const result = await catalog.discoverModels(async () => [], () => catalog.readPickerCache(root));
  assert.equal(result.source, 'unavailable');
  assert.deepEqual(result.models, []);
  assert.deepEqual(result.recommended, { light: '', balanced: '', smart: '' });
});
