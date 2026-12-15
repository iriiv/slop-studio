import { activeStudio } from '../integrations/liveStudio';
import { preflight } from '../services/playtest';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { codexBackend } from '../agent/codex';
import { mockBackend } from '../agent/mock';
import { DEFAULT_PROJECTS_FOLDER, DIST_CLIENT_DIR } from '../config';
import { content } from '../content/loader';
import { checkIntegrations } from '../integrations/checks';
import { ApiError } from '../lib/errors';
import { isInside, safeJoin, writeFileAtomic } from '../lib/fsx';
import { newId, now, shortId } from '../lib/ids';
import { planSteps, type PlanChange } from '../../../shared/gamePlan';
import { ROADMAP } from '../../../shared/stages';
import { setAgentBackend, currentBackend } from '../services/tasks';
import { dispatchSchema, dispatchTasks } from '../services/dispatch';
import { advise } from '../services/advice';
import { askOrchestrator, chatSchema } from '../services/chat';
import { clarify } from '../services/clarification';
import { cancelSessions, discoverSessions, listSessions, setupSessions, transcript } from '../services/sessions';
import { planTeam } from '../services/teamPlan';
import { getModelCatalog } from '../services/modelCatalog';
import { MODEL_TIERS, MODEL_GROUPS, MODEL_ID } from '../../../shared/models';
import { registerCrew, ensureRoleProfile, ensureStarterTeam } from '../services/crew';
import { registerExport } from '../services/export';
import { pickGodotEditor, pickProjectsFolder } from '../services/folderPicker';
import { selectEditor } from '../integrations/godot';
import { preparePlan } from '../services/preparePlan';
import { finishInterview, interviewOf, nextInterviewRound, saveAnswers, startInterview, writeInterviewFile, type AnswerInput } from '../services/interview';
import * as projects from '../services/projects';
import * as gallery from '../services/gallery';
import * as tasks from '../services/tasks';
import * as team from '../services/team';
import { bus, store } from '../state/store';
import type { Project, Reference, ReferenceKind, TaskKind } from '../../../shared/types';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024, files: 20, fields: 30 },
});

const galleryUpload = multer({
  storage: multer.memoryStorage(),
  defParamCharset: 'utf8',
  preservePath: true,
  limits: { fileSize: gallery.MAX_FILE_SIZE, files: gallery.MAX_FILES + 1, fields: 5, fieldSize: 24_000 },
});

function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) throw new ApiError(400, result.error.issues[0]?.message ?? 'Check the values you entered.');
  return result.data;
}

const KINDS: TaskKind[] = ['doc', 'review', 'dev', 'art', 'audio', 'copy', 'qa', 'research'];

function requireLocalRequest(req: Request): void {
  const origin = req.headers.origin;
  const host = req.headers.host ?? '';
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  const dev = origin && /^http:\/\/(localhost|127\.0\.0\.1):5173$/.test(origin);
  if (!local || (origin && origin !== `http://${host}` && !dev) || (!origin && req.method !== 'GET' && req.headers['sec-fetch-site'] === 'cross-site')) {
    throw new ApiError(403, 'Open Slop Studio on localhost to use this API.');
  }
}

const modelId = z.string().trim().refine(id => !id || MODEL_ID.test(id), 'Enter a valid model ID or choose Auto.');
const imageType = z.enum(['concept', 'texture', 'sprite', 'icon']);
const S = {
  settings: z.object({
    projectsFolder: z.string().max(500).nullable().optional(),
    docLanguage: z.enum(['ru', 'en']).optional(),
    codexEnabled: z.boolean().optional(),
    codexModel: modelId.optional(),
    modelTiers: z.record(z.enum(MODEL_TIERS), modelId).optional(),
    teamTiers: z.record(z.enum(MODEL_GROUPS), z.enum(MODEL_TIERS)).optional(),
    codexProjectContext: z.boolean().optional(),
    autoHireQA: z.boolean().optional(),
    maxConcurrentTasks: z.number().int().min(1).max(8).optional(),
    onboardingDone: z.boolean().optional(),
  }),
  createProject: z.object({
    assistant: z.enum(['local', 'codex']).optional(),
    name: z.string().trim().min(1, 'Enter a game title.').max(80),
    engine: z.enum(['none', 'roblox', 'unity', 'unreal', 'godot']).default('none'),
    globalPrompt: z.string().max(20000),
    docLanguage: z.enum(['ru', 'en']).optional(),
  }),
  patchProject: z
    .object({ assistant: z.enum(['local', 'codex']), name: z.string().trim().min(1).max(80), globalPrompt: z.string().max(20000), docLanguage: z.enum(['ru', 'en']) })
    .partial(),
  planChange: z.discriminatedUnion('action', [
    z.object({ action: z.literal('check'), id: z.string(), done: z.boolean() }),
    z.object({ action: z.literal('add'), stage: z.enum(ROADMAP.map(s => s.id)), title: z.string().trim().min(1).max(160) }),
    z.object({ action: z.literal('remove'), id: z.string() }),
  ]),
  stage: z.object({ force: z.boolean().optional(), skipQA: z.boolean().optional() }),
  review: z.object({ path: z.string().min(1), useCodex: z.boolean().optional() }),
  run: z.object({
    imageKind: imageType.optional(),
    confirmImage: z.boolean().optional(),
    autopilot: z.boolean().optional(),
    studioId: z.string().min(1).max(128).optional(),
    useCodex: z.boolean().optional(),
    model: modelId.optional(),
    tier: z.enum(MODEL_TIERS).optional(),
  }).refine(({ model, tier }) => (model === undefined) === (tier === undefined), 'Send the model and tier together.'),
  docWrite: z.object({ path: z.string().min(1), content: z.string().max(2000000) }),
  approve: z.object({ path: z.string().min(1), approved: z.boolean() }),
  answers: z.object({
    answers: z.array(
      z.object({
        questionId: z.string().min(1),
        text: z.string().max(20000).optional(),
        option: z.string().max(500).optional(),
        delegated: z.boolean().optional(),
      }).refine(a => a.questionId === 'core-0' || (a.text?.length ?? 0) <= 5000, 'Answers must fit in 5,000 characters.'),
    ),
  }),
  hire: z.object({ roleId: z.string().min(1) }),
  name: z.object({ name: z.string().trim().min(1, 'Enter a name.').max(40) }),
  caption: z.object({ caption: z.string().max(500) }),
  taskCreate: z.object({
    writtenBrief: z.boolean().optional(),
    imageKind: imageType.optional(),
    title: z.string().trim().min(1, 'Enter a task title.').max(120),
    description: z.string().max(5000),
    kind: z.enum(KINDS),
    assigneeId: z.string().nullable().optional(),
    docPath: z.string().nullable().optional(),
  }),
  taskPatch: z.object({ assigneeId: z.string().nullable().optional() }),
  reveal: z.object({ path: z.string().min(1) }),
};

const KIND_BY_EXT = new Map<string, ReferenceKind>([
  ['png', 'image'], ['jpg', 'image'], ['jpeg', 'image'], ['gif', 'image'], ['webp', 'image'],
  ['bmp', 'image'], ['avif', 'image'], ['txt', 'text'], ['md', 'text'], ['json', 'text'],
  ['csv', 'text'], ['pdf', 'pdf'], ['zip', 'archive'], ['rar', 'archive'], ['7z', 'archive'],
]);

const extOf = (name: string) => name.toLowerCase().split('.').pop() ?? '';

function sanitizeFilename(name: string): string | null {
  const kind = KIND_BY_EXT.get(extOf(name));
  if (!kind) return null;
  const base = name
    .normalize('NFKC')
    .replace(/^.*[\\/]/, '')
    .replace(/[^\p{L}\p{N}._-]+/gu, '_')
    .slice(-80);
  if (!base || base.startsWith('.')) return null;
  return `${shortId()}-${base}`;
}

async function writeReferencesIndex(project: Project): Promise<void> {
  const refs = store.state.references.filter((r) => r.projectId === project.id);
  const rows = refs.map((r) => {
    const formats = Object.entries(project.artwork ?? {}).filter(([, id]) => id === r.id).map(([key]) => key);
    const note = [formats.join(', '), r.caption].filter(Boolean).join(' · ');
    return `| ${r.filename} | ${note.replace(/\|/g, '/').replace(/\r?\n/g, ' ') || '—'} |`;
  });
  await writeFileAtomic(
    path.join(project.folder, 'docs', 'references', 'references.md'),
    projects.referencesMd(project, rows),
  );
}

export function createApp(selectFolder = pickProjectsFolder) {
  setAgentBackend(mockBackend, codexBackend);
  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    if (req.method !== 'OPTIONS') requireLocalRequest(req);
    const origin = req.headers.origin;
    if (origin && /^http:\/\/(localhost|127\.0\.0\.1):5173$/.test(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      if (req.method === 'OPTIONS') {
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        return res.sendStatus(204);
      }
    }
    next();
  });
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/state', (_req, res) => res.json(store.state));

  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    let closed = false;
    let last = 0;
    let timer: NodeJS.Timeout | null = null;
    const send = () => {
      last = Date.now();
      res.write(`event: state\ndata: ${JSON.stringify(store.state)}\n\n`);
    };
    const onChange = () => {
      if (timer || closed) return;
      timer = setTimeout(() => {
        timer = null;
        if (!closed) send();
      }, Math.max(0, 120 - (Date.now() - last)));
    };
    const keepalive = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => {
      closed = true;
      if (timer) clearTimeout(timer);
      clearInterval(keepalive);
      bus.off('change', onChange);
    });
    bus.on('change', onChange);
    send();
  });

  app.get('/api/meta', (_req, res) => {
    res.json({
      defaultProjectsFolder: DEFAULT_PROJECTS_FOLDER,
      canPickFolder: process.platform === 'win32',
      templates: content.templates.map(({ areas: _areas, ...rest }) => rest),
      skills: content.skills,
      samplePrompt: content.samplePrompt,
      backend: { id: currentBackend()?.id ?? null, title: currentBackend()?.title ?? null },
    });
  });

  app.get('/api/integrations', async (req, res) => {
    res.json(await checkIntegrations(req.query.refresh === '1'));
  });

  app.get('/api/codex/models', async (req, res) => {
    tasks.requireCodex();
    res.setHeader('Cache-Control', 'no-store');
    res.json(await getModelCatalog(req.query.refresh === '1'));
  });

  app.post('/api/settings/godot-picker', async (req, res) => {
    if (!req.is('application/json')) throw new ApiError(415, 'Send a JSON request.');
    parse(z.strictObject({}), req.body);
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    const editor = await pickGodotEditor(controller.signal);
    if (editor && !await selectEditor(editor)) {
      throw new ApiError(400, 'Choose the Godot 4 editor executable. For custom builds without version details, use GODOT_PATH.');
    }
    res.json({ selected: !!editor });
  });

  app.post('/api/settings/folder-picker', async (req, res) => {
    if (!req.is('application/json')) throw new ApiError(415, 'Send a JSON request.');
    parse(z.strictObject({}), req.body);
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    res.setHeader('Cache-Control', 'no-store');
    res.json({ folder: await selectFolder(controller.signal) });
  });

  app.put('/api/settings', (req, res, next) => {
    const patch = parse(S.settings, req.body ?? {});
    const previousContext = store.state.settings.codexProjectContext;
    projects
      .applySettings(patch)
      .then((settings) => {
        if (!settings.codexEnabled || previousContext !== settings.codexProjectContext) cancelSessions();
        if (patch.codexEnabled === false) tasks.cancelQueuedCodex();
        if (patch.maxConcurrentTasks !== undefined) tasks.pump();
        res.json(settings);
      })
      .catch(next);
  });

  app.post('/api/reveal', (req, res) => {
    const { path: target } = parse(S.reveal, req.body);
    const root = store.state.settings.projectsFolder;
    if (!root || !isInside(root, target)) throw new ApiError(400, 'Choose a folder inside your projects folder.');
    if (process.platform === 'win32') execFile('explorer.exe', ['/select,', path.resolve(target)], () => undefined);
    res.json({ ok: process.platform === 'win32' });
  });

  // Projects
  app.post('/api/projects', (req, res, next) => {
    const input = parse(S.createProject, req.body);
    projects
      .createProject({ ...input, docLanguage: input.docLanguage ?? store.state.settings.docLanguage })
      .then((project) => {
        if (project.assistant === 'codex') setupSessions(project);
        res.status(201).json(project);
      })
      .catch(next);
  });

  app.get('/api/projects/:id', (req, res) => {
    res.json(projects.getProject(req.params.id));
  });

  app.patch('/api/projects/:id', async (req, res) => {
    const project = projects.getProject(req.params.id);
    const changes = parse(S.patchProject, req.body);
    await projects.updateProject(project, changes);
    if (changes.assistant === 'local') cancelSessions(project);
    if (changes.assistant === 'codex') setupSessions(project);
    if (changes.assistant === 'local') tasks.cancelQueuedCodex(project.id);
    res.json(project);
  });

  app.patch('/api/projects/:id/plan', (req, res) => {
    const project = projects.getProject(req.params.id);
    const change: PlanChange = parse(S.planChange, req.body);
    const plan = project.gamePlan ?? { checked: [], items: [] };
    if (change.action !== 'add') {
      const custom = plan.items.some(item => item.id === change.id);
      const preset = change.action === 'check' && Object.values(planSteps).flat().some(item => item.id === change.id);
      if (!custom && !preset) throw new ApiError(404, 'Plan item not found.');
    }
    store.mutate(() => {
      if (change.action === 'add') {
        plan.items.push({ id: newId(), stage: change.stage, title: change.title });
      } else {
        plan.checked = plan.checked.filter(id => id !== change.id);
        if (change.action === 'remove') plan.items = plan.items.filter(item => item.id !== change.id);
        else if (change.done) plan.checked.push(change.id);
      }
      project.gamePlan = plan;
      projects.touch(project);
    });
    res.json(plan);
  });

  app.delete('/api/projects/:id', (req, res) => {
    const project = projects.getProject(req.params.id);
    projects.removeProject(project);
    cancelSessions(project);
    res.json({ ok: true });
  });

  app.post('/api/projects/:id/starter-team', async (req, res) => {
    const project = projects.getProject(req.params.id);
    if (interviewOf(project.id).status !== 'done') throw new ApiError(409, 'Finish the interview first.');
    await ensureStarterTeam(project);
    res.json({ ok: true });
  });

  app.post('/api/projects/:id/office', async (req, res) => {
    const project = projects.getProject(req.params.id);
    const { engine } = parse(z.object({ engine: z.enum(['roblox', 'unity', 'unreal', 'godot']) }), req.body);
    await projects.openOffice(project, engine);
    await ensureStarterTeam(project);
    res.json(project);
  });

  app.post('/api/projects/:id/stage', async (req, res) => {
    const project = projects.getProject(req.params.id);
    const { force, skipQA } = parse(S.stage, req.body ?? {});
    await projects.advanceStage(project, Boolean(force), skipQA);
    if (project.engine === 'roblox' && project.stage === 'qa' &&
        !tasks.tasksOf(project.id).some(t => t.kind === 'qa' && t.status === 'backlog')) {
      const tester = tasks.pickAssignee(project, ['qa-tester','release-engineer']);
      tasks.createTask(project, {
        kind: 'qa', createdBy: 'plan', assigneeId: tester?.id,
        title: 'Playtest ' + project.name,
        description: 'Exercise the main gameplay loop and verify the visible response to keyboard input. Compare against the approved design.',
      });
    }
    res.json(project);
  });

  app.get('/api/projects/:id/advice', async (req, res) => {
    res.json(await advise(projects.getProject(req.params.id)));
  });

  app.get('/api/projects/:id/sessions', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(listSessions(projects.getProject(req.params.id)));
  });

  app.post('/api/projects/:id/sessions/setup', (req, res) => {
    const project = projects.getProject(req.params.id);
    tasks.requireCodex(project);
    setupSessions(project);
    res.json(listSessions(project));
  });

  app.post('/api/projects/:id/sessions/discover', async (req, res) => {
    const project = projects.getProject(req.params.id);
    tasks.requireCodex(project);
    res.json(await discoverSessions(project));
  });

  app.get('/api/projects/:id/sessions/:key', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(await transcript(projects.getProject(req.params.id), req.params.key));
  });

  app.post('/api/projects/:id/chat', async (req, res) => {
    const project = projects.getProject(req.params.id);
    tasks.requireCodex(project);
    const input = parse(chatSchema, req.body);
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    res.setHeader('Cache-Control', 'no-store');
    res.json(await askOrchestrator(project, input, controller.signal));
  });

  app.post('/api/projects/:id/tasks/plan', async (req, res) => {
    const project = projects.getProject(req.params.id);
    tasks.requireCodex(project);
    const { goal } = parse(z.object({ goal: z.string().trim().min(1).max(4000) }), req.body);
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    res.setHeader('Cache-Control', 'no-store');
    res.json(await planTeam(project, goal, controller.signal));
  });

  // Documents
  app.get('/api/projects/:id/docs', async (req, res) => {
    res.json(await projects.listDocs(projects.getProject(req.params.id)));
  });

  app.get('/api/projects/:id/docs/file', async (req, res) => {
    const project = projects.getProject(req.params.id);
    const docPath = String(req.query.path ?? '');
    res.json({ path: docPath, content: await projects.readDoc(project, docPath) });
  });

  app.put('/api/projects/:id/docs/file', async (req, res) => {
    const project = projects.getProject(req.params.id);
    const { path: docPath, content } = parse(S.docWrite, req.body);
    res.json(await projects.writeDoc(project, docPath, content));
  });

  app.post('/api/projects/:id/docs/approve', async (req, res) => {
    const project = projects.getProject(req.params.id);
    const { path: docPath, approved } = parse(S.approve, req.body);
    res.json(await projects.setApproved(project, docPath, approved));
  });

  app.post('/api/projects/:id/docs/review', (req, res) => {
    const { path: docPath, useCodex } = parse(S.review, req.body);
    const project = projects.getProject(req.params.id);
    res.json(tasks.requestReview(project, docPath, useCodex));
  });

  app.post('/api/projects/:id/docs/collect', (req, res) => {
    res.json(tasks.collectDocTasks(projects.getProject(req.params.id)));
  });

  app.put('/api/projects/:id/artwork', async (req, res) => {
    const project = projects.getProject(req.params.id);
    const { format, referenceId } = parse(z.object({
      format: z.enum(['icon', 'thumbnail', 'banner']),
      referenceId: z.string().min(1).nullable(),
    }), req.body);
    if (referenceId && !store.state.references.some((r) =>
      r.projectId === project.id && r.id === referenceId && r.kind === 'image')) {
      throw new ApiError(400, 'Select an image in this project.');
    }
    store.mutate(() => {
      project.artwork ??= {};
      if (referenceId) project.artwork[format] = referenceId;
      else delete project.artwork[format];
      projects.touch(project);
    });
    await writeReferencesIndex(project);
    res.json(project.artwork);
  });

  // Gallery submissions are distinct from source references and store artwork.
  app.post('/api/projects/:id/generate-art', async (req, res) => {
    const project = projects.getProject(req.params.id);
    const { kind, direction } = parse(z.strictObject({
      confirm: z.literal(true), kind: imageType,
      direction: z.string().trim().max(2000),
    }), req.body);
    tasks.requireCodex(project);
    if (!store.state.settings.codexProjectContext && !direction) {
      throw new ApiError(400, 'Describe your image or enable project context in Settings.');
    }
    const role = 'artist-2d';
    await ensureRoleProfile(project, role);
    if (projects.getProject(project.id) !== project) throw new ApiError(409, 'Project changed. Try again.');
    tasks.requireCodex(project);
    if (tasks.tasksOf(project.id).some(t => t.imageKind && ['queued', 'running'].includes(t.status))) {
      throw new ApiError(409, 'An image is already in progress. Check Gallery.');
    }
    const teamArt = team.employeesOf(project.id).filter(e => e.roleId === role);
    const artist = teamArt.find(e => e.status === 'idle') ?? teamArt[0] ?? team.hire(project, role);
    const title = { icon: 'Game icon', concept: 'Concept art', texture: 'Seamless texture', sprite: 'Game sprite' }[kind];
    const input = {
      kind: 'art' as const, imageKind: kind, title, createdBy: 'user' as const, assigneeId: artist.id,
      description: 'Generate one ' + title.toLowerCase() + '. ' + (direction || 'Use the game brief and visual direction.'),
    };
    tasks.checkTaskRun(project, input, true);
    const task = tasks.createTask(project, input);
    res.status(201).json(tasks.runTask(project, task, true));
  });

  app.post('/api/projects/:id/gallery', (req, _res, next) => {
    // Bound typical browser uploads before buffering. The exact byte cap also applies to chunked requests.
    if (Number(req.headers['content-length']) > gallery.MAX_TOTAL_SIZE + 256 * 1024) {
      throw new ApiError(413, 'Keep the combined previews under 100 MiB.');
    }
    next();
  }, galleryUpload.array('files', gallery.MAX_FILES + 1), async (req, res) => {
    const project = projects.getProject(req.params.id);
    const fields = parse(gallery.submissionSchema, req.body);
    const item = await gallery.submitGalleryItem(project, fields, Array.isArray(req.files) ? req.files : []);
    if (item.taskId) await tasks.autoReview(project, tasks.getTask(project.id, item.taskId));
    res.status(201).json(item);
  });

  app.post('/api/projects/:id/gallery/:itemId/reveal', async (req, res) => {
    const { mediaId } = parse(z.strictObject({ mediaId: z.string().min(1).optional() }), req.body ?? {});
    const file = await gallery.revealTarget(projects.getProject(req.params.id), req.params.itemId, mediaId);
    const windows = process.platform === 'win32';
    const mac = process.platform === 'darwin';
    const child = execFile(windows ? 'explorer.exe' : mac ? 'open' : 'xdg-open',
      windows ? ['/select,', file] : mac ? ['-R', file] : [path.dirname(file)]);
    await new Promise<void>((resolve, reject) => {
      child.once('error', () => reject(new ApiError(500, 'Could not open the file manager.')));
      child.once('spawn', resolve);
    });
    res.json({ ok: true });
  });

  app.get('/api/projects/:id/gallery/:itemId/model', async (req, res) => {
    const { filename, buffer } = await gallery.getModel(projects.getProject(req.params.id), req.params.itemId);
    res.attachment(filename).type('application/octet-stream').send(buffer);
  });

  app.get('/api/projects/:id/gallery/:itemId/media/:mediaId', async (req, res) => {
    const { buffer, filename, mime } = await gallery.getMedia(projects.getProject(req.params.id), req.params.itemId, req.params.mediaId);
    if (req.query.download === '1') res.attachment(filename);
    res.set({
      'Content-Type': mime, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, no-store', 'Accept-Ranges': 'bytes',
    });
    const range = req.range(buffer.length);
    if (range === -1) {
      res.status(416).set('Content-Range', `bytes */${buffer.length}`).end();
      return;
    }
    if (Array.isArray(range) && range.type === 'bytes' && range.length === 1) {
      const { start, end } = range[0];
      res.status(206).set('Content-Range', `bytes ${start}-${end}/${buffer.length}`).send(buffer.subarray(start, end + 1));
      return;
    }
    res.send(buffer);
  });

  app.post('/api/projects/:id/gallery/:itemId/decision', async (req, res) => {
    const decision = parse(gallery.decisionSchema, req.body);
    const project = projects.getProject(req.params.id);
    const item = gallery.galleryItem(project, req.params.itemId);
    if (item.status === 'pending' && decision.status === 'approved') {
      // Verify that the snapshots still match the version the director reviewed.
      if (item.modelFile) await gallery.getModel(project, item.id);
      for (const media of item.media) await gallery.getMedia(project, item.id, media.id);
    }
    res.json(tasks.decideGalleryItem(project, item.id, decision));
  });

  // References
  app.post('/api/projects/:id/references', upload.array('files', 20), async (req, res) => {
    const project = projects.getProject(req.params.id);
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    const raw = req.body?.captions;
    const captions: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' && raw ? [raw] : [];
    const accepted: { file: Express.Multer.File; filename: string; kind: ReferenceKind }[] = [];
    for (const file of files) {
      const filename = sanitizeFilename(file.originalname);
      const kind = KIND_BY_EXT.get(extOf(file.originalname));
      if (filename && kind) accepted.push({ file, filename, kind });
    }
    if (!accepted.length) {
      throw new ApiError(400, 'Choose an image, text file, PDF or archive up to 25 MB each.');
    }
    const saved: Reference[] = [];
    for (const [index, item] of accepted.entries()) {
      await writeFileAtomic(path.join(project.folder, 'docs', 'references', item.filename), item.file.buffer);
      saved.push({
        id: `${shortId()}${index.toString(16)}`,
        projectId: project.id,
        filename: item.filename,
        kind: item.kind,
        caption: (captions[index] ?? '').trim().slice(0, 500),
        size: item.file.size,
        uploadedAt: now(),
      });
    }
    store.mutate((s) => {
      s.references.push(...saved);
      projects.touch(project);
    });
    await writeReferencesIndex(project);
    await writeInterviewFile(project);
    res.status(201).json(saved);
  });

  app.patch('/api/projects/:id/references/:refId', async (req, res) => {
    const project = projects.getProject(req.params.id);
    const { caption } = parse(S.caption, req.body);
    const reference = store.state.references.find((r) => r.id === req.params.refId && r.projectId === project.id);
    if (!reference) throw new ApiError(404, 'Reference not found.');
    store.mutate(() => {
      reference.caption = caption.trim();
    });
    await writeReferencesIndex(project);
    await writeInterviewFile(project);
    res.json(reference);
  });

  app.delete('/api/projects/:id/references/:refId', async (req, res) => {
    const project = projects.getProject(req.params.id);
    const reference = store.state.references.find((r) => r.id === req.params.refId && r.projectId === project.id);
    if (!reference) throw new ApiError(404, 'Reference not found.');
    const dir = path.join(project.folder, 'docs', 'references');
    const file = safeJoin(dir, reference.filename);
    if (path.dirname(file) === path.resolve(dir)) await fs.promises.rm(file, { force: true });
    store.mutate((s) => {
      s.references = s.references.filter((r) => r.id !== reference.id);
      for (const key of ['icon', 'thumbnail', 'banner'] as const) {
        if (project.artwork?.[key] === reference.id) delete project.artwork[key];
      }
      projects.touch(project);
    });
    await writeReferencesIndex(project);
    await writeInterviewFile(project);
    res.json({ ok: true });
  });

  app.get('/api/projects/:id/references/:refId/file', (req, res) => {
    const project = projects.getProject(req.params.id);
    const reference = store.state.references.find((r) => r.id === req.params.refId && r.projectId === project.id);
    if (!reference) throw new ApiError(404, 'Reference not found.');
    const file = safeJoin(path.join(project.folder, 'docs', 'references'), reference.filename);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (reference.kind !== 'image') res.setHeader('Content-Security-Policy', 'sandbox');
    res.sendFile(file, (err) => {
      if (err && !res.headersSent) res.status(404).json({ error: 'This reference file is missing from the project folder.' });
    });
  });

  // Interview
  app.post('/api/projects/:id/interview/start', (req, res) => {
    const { section } = parse(z.object({ section: z.number().int().nonnegative().optional() }), req.body ?? {});
    res.json(startInterview(projects.getProject(req.params.id), section));
  });

  app.post('/api/projects/:id/interview/answers', (req, res) => {
    const { answers } = parse(S.answers, req.body);
    res.json(saveAnswers(projects.getProject(req.params.id), answers as AnswerInput[]));
  });

  app.post('/api/projects/:id/interview/clarify', async (req, res) => {
    const project = projects.getProject(req.params.id);
    tasks.requireCodex(project);
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    res.json({ question: await clarify(project, controller.signal) });
  });

  app.post('/api/projects/:id/interview/next', (req, res) => {
    res.json(nextInterviewRound(projects.getProject(req.params.id)));
  });

  app.post('/api/projects/:id/interview/finish', async (req, res) => {
    const project = projects.getProject(req.params.id);
    await writeInterviewFile(project);
    await preparePlan(project);
    await ensureStarterTeam(project);
    res.json(finishInterview(project));
  });

  app.post('/api/projects/:id/docs/prepare', async (req, res) => {
    res.json(await preparePlan(projects.getProject(req.params.id)));
  });

  // Team
  app.post('/api/projects/:id/team', async (req, res) => {
    const project = projects.getProject(req.params.id);
    const { roleId } = parse(S.hire, req.body);
    await ensureRoleProfile(project, roleId);
    const employee = team.hire(project, roleId);
    tasks.autoAssignOpenTasks(project);
    res.status(201).json(employee);
  });

  app.patch('/api/projects/:id/team/:empId', (req, res) => {
    const project = projects.getProject(req.params.id);
    const employee = team.getEmployee(project, req.params.empId);
    team.renameEmployee(employee, parse(S.name, req.body).name);
    res.json(employee);
  });

  app.delete('/api/projects/:id/team/:empId', (req, res) => {
    const project = projects.getProject(req.params.id);
    team.fire(project, team.getEmployee(project, req.params.empId));
    res.json({ ok: true });
  });

  // Tasks
  app.get('/api/studio/active', async (_req, res) => {
    res.json(await activeStudio());
  });

  app.post('/api/projects/:id/tasks/dispatch', async (req, res) => {
    const project = projects.getProject(req.params.id);
    const request = parse(dispatchSchema, req.body);
    tasks.requireCodex(project);
    await preflight(project, request.items, request.studioId);
    const result = dispatchTasks(project, request);
    if (project.workspace === 'office' && project.stage === 'preproduction' && result.tasks.some(t => t.kind === 'dev')) {
      store.mutate(() => {
        project.stage = 'development';
        project.stageForced = content.templates.some(doc => doc.required && store.state.docs[project.id]?.[doc.path]?.status !== 'approved');
        projects.touch(project);
      });
    }
    res.json(result);
  });

  app.post('/api/projects/:id/tasks', (req, res) => {
    const project = projects.getProject(req.params.id);
    const input = parse(S.taskCreate, req.body);
    const task = tasks.createTask(project, { ...input, createdBy: 'user' });
    res.status(201).json(task);
  });

  app.post('/api/projects/:id/auto-approve', async (req, res) => {
    const project = projects.getProject(req.params.id);
    const { enabled } = parse(z.strictObject({ enabled: z.boolean() }), req.body);
    store.mutate(() => { project.autoApprove = enabled; });
    if (enabled) {
      for (const task of tasks.tasksOf(project.id)) await tasks.autoReview(project, task);
    }
    res.json(project);
  });

  app.post('/api/projects/:id/tasks/:taskId/approve', async (req, res) => {
    const project = projects.getProject(req.params.id);
    const task = tasks.getTask(project.id, req.params.taskId);
    await tasks.approveTask(project, task);
    res.json(task);
  });

  app.patch('/api/projects/:id/tasks/:taskId', (req, res) => {
    const project = projects.getProject(req.params.id);
    const task = tasks.getTask(req.params.id, req.params.taskId);
    tasks.assignTask(project, task, parse(S.taskPatch, req.body).assigneeId ?? null);
    res.json(task);
  });

  app.post('/api/projects/:id/tasks/:taskId/run', async (req, res) => {
    const { useCodex, model, tier, studioId, autopilot, confirmImage, imageKind } = parse(S.run, req.body ?? {});
    const preview = model !== undefined && tier ? { model, tier } : undefined;
    const project = projects.getProject(req.params.id);
    const task = tasks.getTask(project.id, req.params.taskId);
    if (imageKind && (task.kind !== 'art' || !useCodex)) throw new ApiError(400, 'Only Codex art tasks can generate images.');
    if ((task.imageKind || imageKind) && !confirmImage) throw new ApiError(409, 'Confirm this image request first.');
    if (useCodex) tasks.requireCodex(project);
    await preflight(project, [task], studioId);
    res.json(tasks.runTask(project, task, useCodex, preview, studioId, autopilot, 0, imageKind));
  });

  app.post('/api/projects/:id/tasks/:taskId/cancel', (req, res) => {
    tasks.cancelTask(tasks.getTask(req.params.id, req.params.taskId));
    res.json({ ok: true });
  });

  app.delete('/api/projects/:id/tasks/:taskId', (req, res) => {
    tasks.removeTask(projects.getProject(req.params.id), tasks.getTask(req.params.id, req.params.taskId));
    res.json({ ok: true });
  });

  registerCrew(app);
  registerExport(app);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Page not found.' }));

  if (fs.existsSync(path.join(DIST_CLIENT_DIR, 'index.html'))) {
    app.use(express.static(DIST_CLIENT_DIR));
    app.use((req, res, next) =>
      req.method === 'GET' && !req.path.startsWith('/api/')
        ? res.sendFile(path.join(DIST_CLIENT_DIR, 'index.html'))
        : next(),
    );
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ApiError) return res.status(err.status).json({ error: err.message, ...err.extra });
    if ((err as { type?: string })?.type === 'entity.too.large') {
      return res.status(413).json({ error: 'This request is too large. Try submitting less data at once.' });
    }
    if (err instanceof multer.MulterError) {
      return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Choose a file up to 25 MB.' : `Upload failed. ${err.message}` });
    }
    console.error(err);
    res.status(500).json({ error: 'The local server hit an error. Check the server log for details.' });
  });

  return app;
}
