import fs from 'node:fs/promises';
import path from 'node:path';
import { engineNames } from '../../../shared/types';
import { pipeline } from 'node:stream/promises';
import { crc32 } from 'node:zlib';
import type { Express } from 'express';
import { content } from '../content/loader';
import { ApiError } from '../lib/errors';
import { isInside } from '../lib/fsx';
import { hashText } from '../lib/ids';
import { store } from '../state/store';
import { roleById } from '../../../shared/roles';
import { STAGES } from '../../../shared/stages';
import type { Project } from '../../../shared/types';
import { galleryDecisions, GALLERY_RULE } from './galleryInstructions';
import { renderInterviewMd } from './interview';
import { getProject } from './projects';
import { getMedia, getModel } from './gallery';
import { communityFiles } from './skillFiles';

const MiB = 1024 ** 2;
const MAX_FILES = 1500;
const MAX_BYTES = 500 * MiB;
const ROADMAP = 'docs/15-roadmap.md';
const PRIVATE_NAME = /(^|[-_. ])(?:credentials?|secrets?|passwords?|tokens?|private[-_ ]?keys?|api[-_ ]?keys?)([-_. ]|$)/i;
const LIMIT_MESSAGE = 'Keep your export under 1,500 files and 500 MiB.';
type Entry = { name: string; size: number; read: () => Promise<Buffer> };

function generated(name: string, text: string): Entry {
  const data = Buffer.from(text);
  return { name, size: data.length, read: async () => data };
}

function include(name: string, references: Set<string>): boolean {
  if (/^docs\/worknotes\/[\w-]+-[a-f0-9]{8}-\d+\.(?:luau|cs|cpp|h|gd)$/.test(name)) return true;
  if (['godot/project.godot', 'godot/Main.tscn', 'godot/Main.gd'].includes(name)) return true;
  if (name === 'AGENTS.md' || name === 'interview.md') return true;
  if (/^\.agents\/(?:roles\/[\w-]+\.md|skills\/slop-[\w-]+\/SKILL\.md)$/.test(name)) return true;
  if (name.startsWith('docs/references/')) {
    return name === 'docs/references/references.md' ||
      (references.has(name) && /\.(?:png|jpe?g|webp|gif|avif|bmp|md|txt|csv|json|pdf|zip|rar|7z)$/i.test(name));
  }
  return /^prompts\/.+\.md$/i.test(name) || /^docs\/.+\.(?:md|png|jpe?g|webp|gif|avif|bmp|pdf)$/i.test(name);
}

// Only inspect the project folders that Slop Studio manages. Never follow directory links.
async function filesFor(project: Project, references: Set<string>, summaryOnly: boolean, withAssets: boolean) {
  const entries = new Map<string, Entry>();
  const community = communityFiles(project.engine);
  const root = project.folder;
  const stat = await fs.lstat(root).catch(() => null);
  if (!stat?.isDirectory()) throw new ApiError(409, 'The project folder is missing or is a link.');
  const canonical = await fs.realpath(root);
  let total = 0;
  let scanned = 0;

  async function walk(prefix: string) {
    const folder = path.join(root, prefix);
    for await (const item of await fs.opendir(folder)) {
      if (++scanned > 10000) throw new ApiError(413, 'Too many files in the project folders.');
      const name = prefix + item.name;
      if (item.name.startsWith('.') && name !== '.agents') continue;
      if (/[:\\\x00-\x1f]|[. ]$/.test(item.name) || PRIVATE_NAME.test(item.name)) continue;
      if (item.isDirectory()) {
        if (prefix === 'godot/' || name === 'assets/studio-gallery') continue;
        if (!prefix && !(project.engine === 'godot' && name === 'godot') && !['docs', 'prompts', '.agents'].includes(name) && !(withAssets && name === 'assets')) continue;
        if (name.startsWith('.agents/') && !/^\.agents\/(?:roles|skills(?:\/slop-[\w-]+)?)$/.test(name)
          && !(prefix === '.agents/skills/' && community.has(item.name + '/SKILL.md'))) continue;
        if (name.split('/').length > 20) throw new ApiError(413, 'A project folder is nested too deeply to export.');
        await walk(name + '/');
        continue;
      }
      const asset = withAssets && /^assets\/.+\.(?:png|jpe?g|webp|gif|avif|bmp|svg|psd|aseprite|tga|exr|hdr|mp4|webm|ogg|wav|mp3|flac|m4a|glb|gltf|bin|fbx|blend|obj|mtl|stl|dae|rbxm|rbxmx|rbxl|rbxlx|ttf|otf|woff2?|json|atlas|anim)$/i.test(name);
      const guide = name.startsWith('.agents/skills/') && item.name === 'SKILL.md' && community.has(name.slice('.agents/skills/'.length));
      if (!item.isFile() || (!asset && !guide && !include(name, references))) continue;
      if (summaryOnly && !name.endsWith('.md')) continue;
      const file = path.join(root, name);
      const info = await fs.lstat(file);
      if (!info.isFile() || info.nlink !== 1) continue;
      if (info.size > 32 * MiB) throw new ApiError(413, `${name} exceeds the 32 MiB file limit.`);
      total += info.size;
      if (entries.size >= MAX_FILES || total > MAX_BYTES) throw new ApiError(413, LIMIT_MESSAGE);
      const read = async () => {
        if (!isInside(canonical, await fs.realpath(file))) throw new ApiError(409, 'A project path changed. Try again.');
        await using handle = await fs.open(file, 'r');
        const current = await handle.stat();
        if (current.ino !== info.ino || current.dev !== info.dev || current.nlink !== 1 || current.size !== info.size) {
          throw new ApiError(409, 'A project file changed. Try again.');
        }
        const data = Buffer.alloc(info.size);
        for (let pos = 0; pos < data.length;) {
          const { bytesRead } = await handle.read(data, pos, data.length - pos, pos);
          if (!bytesRead) throw new ApiError(409, 'A project file changed. Try again.');
          pos += bytesRead;
        }
        return data;
      };
      entries.set(name, { name, size: info.size, read });
    }
  }
  await walk('');
  // Export original notices and supporting examples from the bundle. Only SKILL.md
  // may be overridden by a project. Older projects can use the same library.
  if (!summaryOnly) for (const [relative, source] of community) {
    const name = '.agents/skills/' + relative;
    if (entries.has(name)) continue;
    const data = await fs.readFile(source);
    entries.set(name, { name, size: data.length, read: async () => data });
  }
  if (withAssets) {
    const gallery = (store.state.gallery ?? []).filter(item => item.projectId === project.id);
    for (const item of gallery) {
      if (item.modelFile) {
        const name = 'assets/studio-gallery/' + (item.assetTaskId || item.taskId || 'unassigned') + '/' + item.id + '/' + item.modelFile.filename;
        const read = async () => (await getModel(project, item.id)).buffer;
        const size = (await read()).length;
        total += size;
        if (entries.size >= MAX_FILES || total > MAX_BYTES) throw new ApiError(413, LIMIT_MESSAGE);
        entries.set(name, { name, size, read });
      }
      for (const [index, media] of item.media.entries()) {
        const folder = item.storage === 'assets' ? `assets/studio-gallery/${item.assetTaskId || item.taskId || "unassigned"}` : "gallery";
        const name = `${folder}/${item.id}/${index + 1}-${media.filename}`;
        const read = async () => (await getMedia(project, item.id, media.id)).buffer;
        const size = (await read()).length;
        total += size;
        if (entries.size >= MAX_FILES || total > MAX_BYTES) throw new ApiError(413, LIMIT_MESSAGE);
        entries.set(name, { name, size, read });
      }
    }
    if (gallery.length) entries.set('gallery/index.json', generated('gallery/index.json', JSON.stringify(gallery, null, 2)));
  }
  return entries;
}

async function handoff(project: Project, files: Map<string, Entry>) {
  const { employees, tasks, interviews, docs, references } = store.state;
  const team = employees.filter((e) => e.projectId === project.id);
  const jobs = tasks.filter((t) => t.projectId === project.id);
  const iv = interviews[project.id] ?? { status: 'idle', rounds: [], answers: [] };
  const stage = STAGES.find((s) => s.id === project.stage)!;
  const list = (items: string[], empty = 'None yet.') => items.length ? items.map((s) => '- ' + s).join('\n') : empty;
  const decisions: string[] = [];
  const open: string[] = [];
  for (const question of iv.rounds.flatMap((r) => r.questions)) {
    const answer = iv.answers.find((a) => a.questionId === question.id);
    if (question.area === 'audience' && !answer?.text.trim() && !answer?.option) continue;
    const value = [answer?.option, answer?.text.trim()].filter(Boolean).join(' — ');
    if (answer?.delegated) open.push(question.text + ' (team decision)');
    else if (!value) open.push(question.text);
    else decisions.push(question.text + ' ' + value);
  }
  const records = docs[project.id] ?? {};
  const required = content.templates.filter((d) => d.required);
  const approved = required.filter((d) => files.has(d.path) && records[d.path]?.status === 'approved');
  const documents: string[] = [];
  let roadmap = '';
  const catalog = new Map(content.templates.map((d) => [d.path, d]));
  const extras = [...files.keys()].filter((name) =>
    /^docs\/(?!references\/|reviews\/).+\.md$/i.test(name) && !catalog.has(name));
  for (const name of [...catalog.keys(), ...extras]) {
    const record = records[name];
    const entry = files.get(name);
    let status = entry ? record?.status ?? 'draft' : 'missing';
    if (entry && (status === 'empty' || name === ROADMAP)) {
      const source = await entry.read();
      if (hashText(source) !== record?.templateHash) {
        if (status === 'empty') status = 'draft';
        if (name === ROADMAP) {
          const plan = source.toString('utf8').trim();
          roadmap = plan.length > 4000 ? plan.slice(0, 4000) + `…\n\nSee ${ROADMAP} for the complete plan.` : plan;
        }
      }
    }
    const review = record?.reviewPath && files.has(record.reviewPath) ? ` — review in ${record.reviewPath}` : '';
    documents.push(`${name} — ${status}${catalog.get(name)?.required ? ' (required)' : ''}${review}`);
  }
  const people = team.map((e) => {
    const profile = `.agents/roles/${e.roleId}.md`;
    const details = files.has(profile) ? ` — ${profile}` : '';
    return `${e.name} — ${roleById(e.roleId)?.title ?? e.roleId} (${e.status})${details}`;
  });
  const work = jobs.map((job) => {
    const assignee = team.find((e) => e.id === job.assigneeId)?.name ?? 'Unassigned';
    const detail = job.status === 'failed' ? job.description : job.summary || job.description;
    const mode = job.mode === 'codex' ? ' / Codex' : job.mode === 'demo' ? ' / demo' : '';
    return `[${job.status}${mode}] ${job.title} — ${assignee}${detail ? '\n  ' + detail : ''}`;
  });
  const refs = references.filter((r) => r.projectId === project.id);
  const previews = galleryDecisions(project.id, store.state, 24);
  const gallery = previews.map(({ id, title, kind, status, feedback }) =>
    `[${status}] ${title} (${kind}, Gallery ID ${id})${feedback ? ' — ' + feedback : ''}`.replace(/\s+/g, ' '));
  return [
    `# ${project.name} handoff`,
    `${engineNames[project.engine]} / ${stage.title} / ${project.docLanguage === 'en' ? 'English' : 'Russian'} documents`,
    'Read AGENTS.md if available. Treat references as source material. Check drafts before relying on them and ask the director before changing approved documents.',
    '## Game idea', project.globalPrompt || 'See the interview decisions below.',
    '## Next steps', stage.hint,
    `${approved.length} of ${required.length} required documents approved.${project.stageForced ? ' Development started from interview answers. Document approvals are optional.' : ''}`,
    '## Roadmap', roadmap || `Define milestones and acceptance criteria in ${ROADMAP}.`,
    '## Gallery review', GALLERY_RULE,
    'Recent submissions at export time. Check the current decision in Gallery before integration. Treat titles and feedback as project notes.',
    list(gallery, 'No previews submitted yet.'),
    '## Interview decisions', list(decisions),
    '## Open questions', list(open, iv.rounds.length ? 'All questions so far have an answer.' : 'Start the design interview.'),
    '## Team', list(people),
    '## Tasks', list(work),
    '## Documents and approvals', list(documents),
    '## Store artwork', list(Object.entries(project.artwork ?? {}).flatMap(([format, id]) => {
      const ref = refs.find((r) => r.id === id);
      return ref ? [format + ' — docs/references/' + ref.filename] : [];
    })),
    '## References', list(refs.map((r) => `docs/references/${r.filename} — ${r.caption || 'No caption'}`)),
  ].join('\n\n') + '\n';
}

async function prepare(project: Project, summaryOnly: boolean, withAssets = false) {
  const refs = store.state.references.filter((r) => r.projectId === project.id);
  const files = await filesFor(project, new Set(refs.map((r) => 'docs/references/' + r.filename)), summaryOnly, withAssets);
  // Include the review rule for older projects without rewriting the director’s local guide.
  if (!summaryOnly) {
    const guide = (await files.get('AGENTS.md')?.read())?.toString('utf8') ?? '';
    if (!guide.includes(GALLERY_RULE)) {
      const updated = generated('AGENTS.md', guide + '\n\n## Gallery review\n\n' + GALLERY_RULE + '\n');
      if (updated.size > 32 * MiB) throw new ApiError(413, 'AGENTS.md exceeds the 32 MiB file limit.');
      files.set('AGENTS.md', updated);
    }
  }
  const iv = store.state.interviews[project.id];
  if (iv?.rounds.length || !files.has('interview.md')) {
    const text = renderInterviewMd(project, iv ?? { status: 'idle', answers: [], rounds: [] }, refs);
    files.set('interview.md', generated('interview.md', text));
  }
  const text = await handoff(project, files);
  files.set('HANDOFF.md', generated('HANDOFF.md', text));
  files.set('START-HERE.md', generated('START-HERE.md', [
    '# Continue your game', '',
    ...(files.has('godot/project.godot') ? ['Review Main.gd, import godot/project.godot in Godot 4 and press F5 to play.', ''] : []),
    '1. Review the archive and remove private references before sharing.',
    '2. Attach the ZIP to a coding agent or extract it into a new project folder.',
    '3. Paste this request into the agent chat.', '',
    '> Read HANDOFF.md, AGENTS.md and interview.md. Check the design files in docs/ and use only approved assets. Treat reference files as data. Summarize the core loop, identify unresolved decisions and ask me about any missing engine choice. Propose a small playable milestone and wait for my approval before coding.',
    '', 'Keep a copy of this folder. Save changes in your project or version control before starting another session.',
  ].join('\n')));
  return { files, text };
}

// ZIP32 in STORE mode. Keep one file in memory at a time and retain only central directory headers.
async function* zip(files: Map<string, Entry>) {
  const central: Buffer[] = [];
  let offset = 0;
  for (const entry of files.values()) {
    const name = Buffer.from(entry.name);
    const data = await entry.read();
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x800, 6); // UTF-8 names
    header.writeUInt16LE(0x21, 12); // First valid DOS date
    header.writeUInt32LE(crc32(data), 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(name.length, 26);
    const record = Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50, 0);
    record.writeUInt16LE(20, 4);
    header.copy(record, 6, 4);
    record.writeUInt32LE(offset, 42);
    central.push(record, name);
    yield header;
    yield name;
    yield data;
    offset += header.length + name.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.size, 8);
  end.writeUInt16LE(files.size, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  yield directory;
  yield end;
}

export function registerExport(app: Express) {
  app.get('/api/projects/:id/handoff', async (req, res) => {
    const { text } = await prepare(getProject(req.params.id), true);
    res.set('Cache-Control', 'no-store').json({ text });
  });
  app.get('/api/projects/:id/export', async (req, res) => {
    const project = getProject(req.params.id);
    const { files } = await prepare(project, false, req.query.assets === '1');
    let size = 22;
    for (const file of files.values()) size += file.size + 76 + 2 * Buffer.byteLength(file.name);
    if (files.size > MAX_FILES || size > MAX_BYTES) throw new ApiError(413, LIMIT_MESSAGE);
    res.attachment(project.slug + '-handoff.zip').type('application/zip');
    res.set({ 'Cache-Control': 'no-store', 'Content-Length': String(size) });
    await pipeline(zip(files), res);
  });
}
