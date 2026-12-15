import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { crc32 } from 'node:zlib';
import type { Project } from '../../../shared/types';
import { communityFiles } from './skillFiles';

// Read the download through its ZIP central directory and validate every local record and checksum.
function unzip(data: Buffer) {
  const end = data.length - 22;
  assert.equal(data.readUInt32LE(end), 0x06054b50);
  let cursor = data.readUInt32LE(end + 16);
  const result = new Map<string, Buffer>();
  for (let i = 0; i < data.readUInt16LE(end + 10); i++) {
    assert.equal(data.readUInt32LE(cursor), 0x02014b50);
    assert.equal(data.readUInt16LE(cursor + 10), 0); // STORE
    const start = data.readUInt32LE(cursor + 42);
    assert.equal(data.readUInt32LE(start), 0x04034b50);
    const length = data.readUInt16LE(cursor + 28);
    const name = data.toString('utf8', cursor + 46, cursor + 46 + length);
    assert.equal(data.toString('utf8', start + 30, start + 30 + length), name);
    const offset = start + 30 + length + data.readUInt16LE(start + 28);
    const body = data.subarray(offset, offset + data.readUInt32LE(cursor + 24));
    assert.equal(crc32(body), data.readUInt32LE(cursor + 16));
    assert.equal(result.has(name), false);
    result.set(name, body);
    cursor += 46 + length + data.readUInt16LE(cursor + 30) + data.readUInt16LE(cursor + 32);
  }
  assert.equal(cursor, end);
  return result;
}

test('project handoff exports the latest interview, team, tasks and allowed files only', async (t) => {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'slop-export-'));
  const previous = process.env.SLOP_DATA_DIR;
  process.env.SLOP_DATA_DIR = root;
  t.after(async () => {
    if (previous === undefined) delete process.env.SLOP_DATA_DIR;
    else process.env.SLOP_DATA_DIR = previous;
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5 });
  });

  const { createApp } = await import('../http/app');
  const { store } = await import('../state/store');
  const { createTask } = await import('./tasks');
  const { promptMd, renderTemplate } = await import('./projects');
  const { content } = await import('../content/loader');
  const { hashText } = await import('../lib/ids');
  const folder = path.join(root, 'game');
  const project: Project = {
    id: 'game', name: 'Cloud Tower', slug: 'cloud-tower', engine: 'roblox', folder, stage: 'interview',
    stageForced: false, globalPrompt: 'Build in the clouds.', docLanguage: 'en', createdAt: '', updatedAt: '',
    gamePlan: {
      checked: ['loop', 'my-step'],
      items: [
        { id: 'my-step', stage: 'interview', title: 'Выбрать цвет облака' },
        { id: 'another', stage: 'qa', title: 'Test on a small screen' },
      ],
    },
  };
  store.state.projects.push(project);
  store.state.interviews.game = {
    status: 'active',
    rounds: [{ id: 'round', index: 1, createdAt: '', questions: [
      { id: 'q1', area: 'core', text: 'What is the goal?' },
      { id: 'q2', area: 'art', text: 'Which colors?' },
    ] }],
    answers: [{ questionId: 'q1', text: 'Reach the moon.', option: '', delegated: false }],
  };
  store.state.docs.game = {
    'docs/00-vision.md': { status: 'approved', templateHash: null, updatedAt: '', reviewPath: null },
  };
  store.state.employees.push({
    id: 'dev', name: 'Rose', projectId: 'game', roleId: 'producer', status: 'idle', taskId: null,
    avatar: { hair: 0, hairStyle: 0, shirt: 0, skin: 0 }, hiredAt: '', stats: { done: 0, failed: 0 },
  });
  store.state.references.push({
    id: 'asset', projectId: 'game', filename: 'café.png', kind: 'image', caption: 'Palette', size: 3, uploadedAt: '',
  });
  t.mock.method(store, 'mutate', (fn: Parameters<typeof store.mutate>[0]) => fn(store.state));
  createTask(project, { title: 'Plan launch', description: 'Set milestones', kind: 'dev', createdBy: 'user', assigneeId: 'dev' });

  async function write(name: string, data: string | Buffer) {
    const file = path.join(folder, name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, data);
  }
  const expected = [
    'AGENTS.md', 'prompts/global-prompt.md', 'docs/00-vision.md', 'docs/06-art-bible.md',
    '.agents/roles/producer.md', '.agents/skills/slop-design/SKILL.md',
  ];
  for (const name of expected) await write(name, 'Keep this');
  await write('docs/15-roadmap.md', 'Test the moon landing');
  await write('interview.md', 'Old copy');
  const image = Buffer.from([255, 0, 19]);
  await write('docs/references/café.png', image);
  for (const name of ['.git/config', '.env', 'docs/credentials.md', 'docs/.hidden.md', 'docs/references/other.txt', 'unrelated.md']) {
    await write(name, 'Private data');
  }
  const outside = path.join(root, 'private');
  await fs.mkdir(outside);
  await fs.writeFile(path.join(outside, 'outside.md'), 'Private data');
  const restricted = (error: NodeJS.ErrnoException) => {
    if (error.code !== 'EPERM') throw error;
    t.diagnostic('This filesystem restricts link creation. Skipping that link fixture.');
  };
  await fs.link(path.join(outside, 'outside.md'), path.join(folder, 'docs', 'linked.md')).catch(restricted);
  await fs.symlink(outside, path.join(folder, 'docs', 'junction'), 'junction').catch(restricted);

  await using server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const api = `http://127.0.0.1:${address.port}/api/projects/game`;
  const response = await fetch(api + '/export');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('Content-Disposition') ?? '', /attachment.*cloud-tower-handoff\.zip/);
  assert.match(response.headers.get('Content-Type') ?? '', /application\/zip/);
  const files = unzip(Buffer.from(await response.arrayBuffer()));
  assert.match(files.get('.agents/skills/awesome-gamedev-credits/NOTICE')!.toString(), /Abhishek Barali/);
  assert.match(files.get('.agents/skills/awesome-gamedev-credits/LICENSE')!.toString(), /Apache License/);
  assert.ok(files.has('.agents/skills/roblox-luau/SKILL.md'));
  assert.ok(!files.has('.agents/skills/godot-gdscript/SKILL.md'));
  assert.deepEqual([...files.keys()].sort(), [
    ...Array.from(communityFiles('roblox').keys(), name => '.agents/skills/' + name),
    'START-HERE.md', 'CHECKLIST.md',
    ...expected, 'HANDOFF.md', 'interview.md', 'docs/15-roadmap.md', 'docs/references/café.png',
  ].sort());
  assert.deepEqual(files.get('docs/references/café.png'), image);
  assert.match(files.get('interview.md')!.toString(), /Reach the moon/);
  const { text } = await (await fetch(api + '/handoff')).json() as { text: string };
  assert.equal(files.get('HANDOFF.md')!.toString(), text);
  const checklist = files.get('CHECKLIST.md')!.toString();
  assert.match(checklist, /## Interview · Current\n\n- \[x\] Describe the core loop/);
  assert.match(checklist, /## Interview[^#]+- \[x\] Выбрать цвет облака/);
  assert.match(checklist, /## QA[^#]+- \[ \] Test on a small screen/);
  assert.ok(text.includes('[Full checklist by stage](CHECKLIST.md)'));
  assert.ok(text.includes('- [x] Выбрать цвет облака'));
  assert.ok(text.includes('- [ ] Test on a small screen'));
  assert.ok(text.includes('Agent writing language · English'));
  const open = text.split('## Open questions')[1].split('## Team')[0];
  assert.ok(open.includes('What must work in the first playable version?'));
  assert.ok(!open.includes('Tell me about your game.'));
  for (const phrase of ['Reach the moon', 'Which colors?', 'Test the moon landing', 'Rose', 'Plan launch', 'approved', 'Palette']) {
    assert.ok(text.includes(phrase), phrase);
  }
  assert.ok(!text.includes(root));

  await t.test('compact plan keeps authored documents and references and skips templates and tooling', async () => {
    for (const template of content.templates) {
      const original = renderTemplate(template, project);
      store.state.docs.game[template.path] = {
        status: 'empty', templateHash: hashText(original), updatedAt: '', reviewPath: null,
      };
      await write(template.path, template.required ? '# Edited ' + template.title : original);
    }
    await write('docs/notes (1).md', '# Notes');
    await write('docs/blanks.md', '\n  ');
    await write('docs/reviews/old.md', '# Review');
    await write('docs/references/references.md', 'café.png');
    await write('docs/10-audio-bible.md', 'A manually edited template');
    await write('assets/icon.png', image);
    const compact = await fetch(api + '/export?format=plan');
    assert.equal(compact.status, 200);
    assert.match(compact.headers.get('Content-Disposition') ?? '', /attachment.*cloud-tower-plan\.zip/);
    const plan = unzip(Buffer.from(await compact.arrayBuffer()));
    assert.deepEqual([...plan.keys()].sort(), [
      ...content.templates.filter(t => t.required).map(t => t.path),
      'docs/10-audio-bible.md', 'docs/notes (1).md', 'docs/references/references.md',
      'docs/references/café.png', 'START-HERE.md', 'CHECKLIST.md', 'interview.md',
    ].sort());
    assert.equal(plan.get('CHECKLIST.md')!.toString(), checklist);
    assert.deepEqual(plan.get('docs/references/café.png'), image);
    const preview = await (await fetch(api + '/handoff?format=plan')).json() as { text: string };
    assert.equal(plan.get('START-HERE.md')!.toString(), preview.text);
    assert.ok(preview.text.includes('(docs/notes%20%281%29.md)'));
    assert.ok(preview.text.includes('What must work in the first playable version?'));
    assert.ok(!preview.text.includes('AGENTS.md'));
    const assets = unzip(Buffer.from(await (await fetch(api + '/export?assets=1')).arrayBuffer()));
    assert.deepEqual(assets.get('assets/icon.png'), image);
    assert.equal(assets.get('CHECKLIST.md')!.toString(), checklist);
  });

  await t.test('older interviews correct generated pitches in the archive and respect manual prompts', async () => {
    const iv = store.state.interviews.game;
    iv.rounds[0].section = 0;
    iv.rounds[0].questions.push({ id: 'core-0', area: 'core', text: 'Tell me about your game.' });
    iv.answers.push({ questionId: 'core-0', text: 'Land on the moon.', option: '', delegated: false });
    const prompt = 'prompts/global-prompt.md';
    await write(prompt, promptMd(project));
    const updated = unzip(Buffer.from(await (await fetch(api + '/export')).arrayBuffer()));
    for (const file of [prompt, 'HANDOFF.md', 'interview.md']) {
      assert.match(updated.get(file)!.toString(), /Land on the moon/);
      assert.doesNotMatch(updated.get(file)!.toString(), /Build in the clouds/);
    }
    assert.equal(await fs.readFile(path.join(folder, prompt), 'utf8'), promptMd(project));
    await write(prompt, 'Manual notes');
    const custom = unzip(Buffer.from(await (await fetch(api + '/export')).arrayBuffer()));
    assert.equal(custom.get(prompt)!.toString(), 'Manual notes');
  });

  await fs.truncate(path.join(folder, 'docs/06-art-bible.md'), 33 * 1024 ** 2);
  assert.equal((await fetch(api + '/export')).status, 413);
  assert.equal((await fetch(api + '/export?format=plan')).status, 413);
});
