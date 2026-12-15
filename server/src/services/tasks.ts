import { hire } from './team';
import { setTimeout as wait } from 'node:timers/promises';
import { checkLive, needsStudio } from './playtest';
import { content, templateByPath } from '../content/loader';
import { ApiError } from '../lib/errors';
import { newId, now } from '../lib/ids';
import { store } from '../state/store';
import { taskRoute, TIER_LABELS, type ModelRoute } from '../../../shared/models';
import { POWER_LEVELS } from '../../../shared/power';
import { roleById, rolesTaking } from '../../../shared/roles';
import type { ActivityKind, Employee, GalleryItem, Project, Task, TaskKind } from '../../../shared/types';
import { getModel, getMedia, galleryItem, prepareTaskReview, reviewForTask, type GalleryDecision } from './gallery';
import { setApproved, assertDocPath, docRecord, touch } from './projects';

const FINISHED: Task['status'][] = ['done', 'failed', 'cancelled'];
const LOG_LIMIT = 300;

export function tasksOf(projectId: string): Task[] {
  return store.state.tasks.filter((t) => t.projectId === projectId);
}

export function getTask(projectId: string, taskId: string | undefined): Task {
  const task = store.state.tasks.find((t) => t.projectId === projectId && t.id === taskId);
  if (!task) throw new ApiError(404, 'Task not found in this project.');
  return task;
}

function log(task: Task, kind: ActivityKind, text: string): void {
  store.mutate(() => {
    task.log.push({ id: newId(), ts: now(), kind, text });
    if (task.log.length > LOG_LIMIT) task.log.splice(0, task.log.length - LOG_LIMIT);
  });
}

export interface TaskInput {
  writtenBrief?: boolean;
  imageKind?: Task['imageKind'];
  title: string;
  description: string;
  kind: TaskKind;
  docPath?: string | null;
  createdBy: 'plan' | 'user';
  assigneeId?: string | null;
}

function validateDocument(project: Project, task: Pick<TaskInput, 'kind' | 'docPath'>): void {
  if (task.kind !== 'doc' && task.kind !== 'review') return;
  if (!task.docPath) throw new ApiError(400, 'Choose a document for this task.');
  assertDocPath(project, task.docPath);
  if (task.kind === 'doc' && !templateByPath(task.docPath)) {
    throw new ApiError(400, 'Choose a document from the studio templates.');
  }
  if (store.state.docs[project.id]?.[task.docPath]?.status === 'approved') {
    throw new ApiError(409, 'Remove approval before running this task.');
  }
}

export function createTask(project: Project, input: TaskInput): Task {
  if (input.imageKind && input.kind !== 'art') throw new ApiError(400, 'Choose Art for image generation.');
  validateDocument(project, input);
  if (input.assigneeId && !findEmployee(project.id, input.assigneeId)) {
    throw new ApiError(404, 'Team member not found in this project.');
  }
  const task: Task = {
    id: newId(),
    projectId: project.id,
    title: input.title.trim().slice(0, 120),
    description: input.description.trim(),
    kind: input.kind,
    imageKind: input.imageKind,
    writtenBrief: input.writtenBrief,
    status: 'backlog',
    assigneeId: input.assigneeId || null,
    docPath: input.docPath ?? null,
    createdBy: input.createdBy,
    createdAt: now(),
    startedAt: null,
    finishedAt: null,
    summary: null,
    files: [],
    log: [],
  };
  store.mutate(() => {
    store.state.tasks.push(task);
    touch(project);
  });
  return task;
}

function findEmployee(projectId: string, employeeId: string | null | undefined): Employee | undefined {
  if (!employeeId) return undefined;
  return store.state.employees.find((e) => e.id === employeeId && e.projectId === projectId);
}

/** Prefer available team members, then minimize assigned work. */
export function pickAssignee(project: Project, roleIds: string[]): Employee | null {
  const employees = store.state.employees.filter(
    (e) => e.projectId === project.id && roleIds.includes(e.roleId),
  );
  const busy = new Set<string>();
  const load = new Map<string, number>();
  for (const task of tasksOf(project.id)) {
    if (!task.assigneeId) continue;
    load.set(task.assigneeId, (load.get(task.assigneeId) ?? 0) + 1);
    if (!FINISHED.includes(task.status)) busy.add(task.assigneeId);
  }
  const free = employees.filter((e) => !busy.has(e.id));
  const pool = free.length ? free : employees;
  return (
    [...pool].sort(
      (a, b) =>
        (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0) || a.hiredAt.localeCompare(b.hiredAt),
    )[0] ?? null
  );
}

export function assignTask(project: Project, task: Task, employeeId: string | null): void {
  if (reviewForTask(task)) throw new ApiError(409, 'This task already has a gallery submission.');
  if (task.status === 'running' || task.status === 'queued') {
    throw new ApiError(409, 'Stop the task before assigning it to someone else.');
  }
  if (employeeId && !findEmployee(project.id, employeeId)) throw new ApiError(404, 'Team member not found in this project.');
  store.mutate(() => {
    task.assigneeId = employeeId;
    touch(project);
  });
}

/** Decisions are final for one version. A revision is a new, unstarted assignment. */
export function decideGalleryItem(project: Project, itemId: string, decision: GalleryDecision): GalleryItem {
  const item = galleryItem(project, itemId);
  if (item.status !== 'pending') throw new ApiError(409, 'This version has already been reviewed.');
  const source = item.taskId ? getTask(project.id, item.taskId) : undefined;
  if (source && needsStudio(project, source.kind) && decision.status === 'approved' && !item.playtest) {
    throw new ApiError(409, 'This legacy preview has no live playtest. Request a new Studio run.');
  }
  const feedback = decision.feedback?.trim();
  let revision: Task | undefined;
  if (decision.status === 'changes') {
    if (!feedback) throw new ApiError(400, 'Describe the changes you want.');
    const kind = item.playtest?.kind ?? (source?.kind === 'dev' ? 'dev' : 'art');
    const assignee = findEmployee(project.id, item.assigneeId ?? source?.assigneeId)
      ?? pickAssignee(project, rolesTaking(kind).filter(r => r.department === kind).map(r => r.id));
    revision = createTask(project, {
      imageKind: source?.imageKind,
      kind, assigneeId: assignee?.id, createdBy: 'user', title: 'Revise ' + item.title,
      description: [
        `Revise the ${item.kind} “${item.title}” (Gallery ID ${item.id}).`,
        item.playtest ? item.playtest.reason ?? '' : item.description.slice(0, 1500),
        'Requested changes\n' + feedback,
        item.playtest ? 'Repeat the live Studio run with new gameplay captures.' : 'Submit a new preview for approval before adding this version to the game.',
      ].filter(Boolean).join('\n\n'),
    });
  }
  return store.mutate(() => {
    item.status = decision.status;
    item.feedback = feedback || undefined;
    item.revisionTaskId = revision?.id ?? null;
    item.reviewedAt = now();
    if (source) {
      if (item.playtest && decision.status === 'approved') {
        const owner = findEmployee(project.id, source.assigneeId);
        if (owner) owner.stats.done++;
      }
      source.status = decision.status === 'approved' ? 'done' : 'cancelled';
      source.finishedAt = item.reviewedAt;
      const text = revision ? 'Changes requested. A revision is in the backlog.' :
        decision.status === 'approved' ? 'Gallery preview approved.' : 'Gallery preview rejected.';
      source.log.push({ id: newId(), ts: item.reviewedAt, kind: 'status', text });
    }
    touch(project);
    return item;
  });
}


export async function approveTask(project: Project, task: Task, automatic = false) {
  const started = task.startedAt;
  const current = () => task.status === 'review' && task.startedAt === started &&
    store.state.tasks.includes(task) && (!automatic || project.autoApprove);
  if (!current()) throw new ApiError(409, 'This task is no longer waiting for approval.');
  const item = reviewForTask(task);
  if (needsStudio(project, task.kind) && !item?.playtest) {
    throw new ApiError(409, 'Run in Studio first.');
  }
  if (item) {
    if (!item.media.length) throw new ApiError(409, 'Missing preview.');
    if (item.modelFile) await getModel(project, item.id);
    for (const media of item.media) await getMedia(project, item.id, media.id);
    if (!current()) return;
    decideGalleryItem(project, item.id, { status: 'approved', feedback: automatic ? 'Auto-approved' : undefined });
  } else {
    if (task.docPath) await setApproved(project, task.docPath, true);
    if (!current() || reviewForTask(task)) return;
    store.mutate(() => {
      task.status = 'done';
      task.finishedAt = now();
      touch(project);
    });
  }
  log(task, 'status', automatic ? 'Auto-approved by project setting.' : 'Approved.');
}

export async function autoReview(project: Project, task: Task) {
  if (!project.autoApprove || task.status !== 'review' || task.imageKind || reviewForTask(task)?.kind === 'model') return;
  if (project.engine === 'godot' && (task.kind === 'dev' || task.kind === 'qa')) return;
  const verdict = reviewForTask(task)?.playtest?.verdict;
  if (reviewForTask(task)?.playtest && verdict !== 'pass') return;
  if (needsStudio(project, task.kind) && !reviewForTask(task)?.playtest) return;
  try {
    await approveTask(project, task, true);
  } catch (error) {
    if (task.status === 'review') log(task, 'error', 'Needs manual review. ' + String(error));
  }
}

/** Match document tasks by owner and all other tasks by kind. */
export function roleIdsForTask(task: Pick<Task, 'kind' | 'docPath'>): string[] {
  if (task.kind === 'doc' && task.docPath) {
    const owner = templateByPath(task.docPath)?.ownerRoleId;
    return owner ? [owner] : [];
  }
  return rolesTaking(task.kind).map((r) => r.id);
}

/** Assign open tasks to newly hired team members. */
export function autoAssignOpenTasks(project: Project): void {
  for (const task of tasksOf(project.id)) {
    if (task.status !== 'backlog' || task.assigneeId) continue;
    const assignee = pickAssignee(project, roleIdsForTask(task));
    if (assignee) assignTask(project, task, assignee.id);
  }
}

export interface CollectResult {
  created: Task[];
  missingRoles: string[];
}

/** Create draft tasks for untouched templates. */
export function collectDocTasks(project: Project): CollectResult {
  const created: Task[] = [];
  const missing = new Set<string>();
  const existing = tasksOf(project.id);
  for (const template of content.templates) {
    const record = store.state.docs[project.id]?.[template.path];
    if (record && record.status !== 'empty') continue;
    const already = existing.some(
      (t) => t.kind === 'doc' && t.docPath === template.path && t.status !== 'cancelled',
    );
    if (already) continue;
    const task = createTask(project, {
      title: `Draft ${template.title}`,
      description: `${template.summary}\n\nComplete ${template.path} using interview.md and the project references.`,
      kind: 'doc',
      docPath: template.path,
      createdBy: 'plan',
    });
    const assignee = pickAssignee(project, [template.ownerRoleId]);
    if (assignee) assignTask(project, task, assignee.id);
    else missing.add(roleById(template.ownerRoleId)?.title ?? template.ownerRoleId);
    created.push(task);
  }
  return { created, missingRoles: [...missing] };
}

export function requestReview(project: Project, docPath: string, useCodex = false): Task {
  if (useCodex) requireCodex(project);
  validateDocument(project, { kind: 'review', docPath });
  const existing = tasksOf(project.id).find(
    (t) => t.kind === 'review' && t.docPath === docPath && !FINISHED.includes(t.status),
  );
  if (existing) return runTask(project, existing, useCodex);
  if (!pickAssignee(project, roleIdsForTask({ kind: 'review', docPath }))) {
    throw new ApiError(409, 'Hire a code reviewer or security reviewer in Team first.', {
      missingRoles: ['code-reviewer', 'security-reviewer'],
    });
  }
  const title = templateByPath(docPath)?.title ?? docPath;
  const task = createTask(project, {
    title: `Review ${title}`,
    description: `Check ${docPath} for missing details and compare it with interview.md. Save review notes in docs/reviews/.`,
    kind: 'review',
    docPath,
    createdBy: 'plan',
  });
  const assignee = pickAssignee(project, roleIdsForTask(task));
  if (assignee) assignTask(project, task, assignee.id);
  return runTask(project, task, useCodex);
}

// Task queue

export interface TaskResult {
  item?: GalleryItem;
  status: 'review' | 'done' | 'failed';
  summary: string;
  files: string[];
}

export interface TaskContext {
  project: Project;
  task: Task;
  employee: Employee;
  roleName: string;
}

export type Emit = (kind: ActivityKind, text: string) => void;

/** The active backend executes tasks on behalf of team members. */
export interface AgentBackend {
  id: string;
  title: string;
  run(ctx: TaskContext, emit: Emit, signal: AbortSignal): Promise<TaskResult>;
}

let backend: AgentBackend | null = null;
let codex: AgentBackend | null = null;

export function setAgentBackend(next: AgentBackend, optionalCodex: AgentBackend | null = null): void {
  backend = next;
  codex = optionalCodex;
}

export function currentBackend(): AgentBackend | null {
  return backend;
}

const queue: string[] = [];
const running = new Map<string, { controller: AbortController; projectId: string }>();
const MAX_RUNNING = 8;

export function requireCodex(project?: Project): void {
  if (project?.assistant === 'local') throw new ApiError(403, 'Select Codex in project settings first.');
  if (!store.state.settings.codexEnabled) throw new ApiError(403, 'Enable Codex in Settings first.');
}

/** Prevent previously requested work from starting after a director opts out. */
export function cancelQueuedCodex(projectId?: string): void {
  for (const task of store.state.tasks) {
    if ((!projectId || task.projectId === projectId) && task.mode === 'codex' && task.status === 'queued') cancelTask(task);
  }
}

type RunPreview = Pick<ModelRoute, 'model' | 'tier'>;

/** Check a proposed assignment against the current team, runner and server-side routing without queuing it. */
export function checkTaskRun(
  project: Project, task: Pick<TaskInput, 'kind' | 'docPath' | 'assigneeId'>, useCodex: boolean, preview?: RunPreview,
) {
  if (useCodex) requireCodex(project);
  if (!useCodex && project.engine === 'godot' && (task.kind === 'dev' || task.kind === 'qa')) {
    throw new ApiError(409, 'Enable Codex to build or review a Godot project.');
  }
  if (needsStudio(project, task.kind)) {
    if (!useCodex) throw new ApiError(409, 'Use Codex and open Roblox Studio for development or QA.');
    checkLive(project, task.kind);
  }
  validateDocument(project, task);
  const employee = findEmployee(project.id, task.assigneeId);
  if (!employee) throw new ApiError(409, 'Assign this task to a team member first.');
  if (employee.status === 'error') throw new ApiError(409, `${employee.name} is recovering from an error. Try again shortly.`);
  if (!(useCodex ? codex : backend)) throw new ApiError(503, 'The requested task runner is unavailable.');
  const route = useCodex ? taskRoute(store.state.settings, project, task, employee.roleId) : undefined;
  if (route && preview && (route.model !== preview.model || route.tier !== preview.tier)) {
    throw new ApiError(409, 'The Codex model changed. Review the current model before starting work.');
  }
  return { employee, route };
}

export function runTask(project: Project, task: Task, useCodex = false, preview?: RunPreview, studioId?: string, autopilot = false, repairRound = 0, imageKind?: Task['imageKind']): Task {
  if (task.imageKind && !useCodex) throw new ApiError(409, 'Use Codex to generate images.');
  if (reviewForTask(task)) throw new ApiError(409, 'This task has a gallery submission. Start a new task for a new version.');
  const live = needsStudio(project, task.kind);
  if (live && !studioId) throw new ApiError(409, 'Confirm the Studio session first.');
  const mode = useCodex ? 'codex' : 'demo';
  if (task.status === 'running' || task.status === 'queued') {
    if (useCodex) requireCodex(project);
    if (task.mode !== mode) throw new ApiError(409, 'Stop the current task before switching modes.');
    return task;
  }
  // Keep the selection the director saw when starting the run, even if the task has to wait.
  const { route } = checkTaskRun(project, task, useCodex, preview);
  store.mutate(() => {
    if (imageKind) task.imageKind = imageKind;
    task.autopilot = live && autopilot && !!project.autoApprove;
    task.repairRound = repairRound;
    task.recovery = live && task.status === 'failed' ? task.summary?.slice(0, 1200) : undefined;
    task.studioId = live ? studioId : undefined;
    task.mode = mode;
    task.modelRoute = route;
    task.status = 'queued';
    task.startedAt = null;
    task.finishedAt = null;
    task.summary = null;
    if (!live) task.files = [];
    task.log = [{ id: newId(), ts: now(), kind: 'handoff', text: 'Assistant assigned ' + findEmployee(project.id, task.assigneeId)?.name }];
    touch(project);
  });
  queue.push(task.id);
  pump();
  return task;
}

export function pump(): void {
  if (!queue.length || running.size >= MAX_RUNNING) return;
  // Recount against current settings so a change also covers tasks already in flight.
  // Projects without a preset compete for one shared pool, as before.
  const defaults = { free: store.state.settings.maxConcurrentTasks };
  const custom = new Map<string, { free: number }>();
  for (const project of store.state.projects) {
    const level = project.powerLevel === undefined ? undefined : POWER_LEVELS[project.powerLevel];
    if (level) custom.set(project.id, { free: level.parallel });
  }
  const pool = (projectId: string) => custom.get(projectId) ?? defaults;
  for (const { projectId } of running.values()) pool(projectId).free--;
  while (running.size < MAX_RUNNING && queue.length > 0) {
    // A document batch may assign several tasks to the same specialist.
    // Let another specialist run while those tasks wait their turn.
    const index = queue.findIndex((id) => {
      const task = store.state.tasks.find((t) => t.id === id);
      if (!task || task.status !== 'queued') return true;
      if (pool(task.projectId).free <= 0) return false;
      // Godot dev and QA share a single working tree. Other specialists can run in parallel.
      if ((task.kind === 'dev' || task.kind === 'qa') &&
          store.state.projects.some(p => p.id === task.projectId && p.engine === 'godot') &&
          store.state.tasks.some(t => t.projectId === task.projectId && running.has(t.id) &&
            (t.kind === 'dev' || t.kind === 'qa'))) return false;
      const assignee = findEmployee(task.projectId, task.assigneeId);
      return !assignee || assignee.status === 'idle';
    });
    if (index < 0) return;
    const taskId = queue.splice(index, 1)[0]!;
    const task = store.state.tasks.find((t) => t.id === taskId);
    if (!task || task.status !== 'queued') continue;
    const controller = new AbortController();
    pool(task.projectId).free--;
    running.set(taskId, { controller, projectId: task.projectId });
    execute(task, controller.signal)
      .catch((err: unknown) => console.error('Task execution failed.', err))
      .finally(() => {
        running.delete(taskId);
        pump();
      });
  }
}

async function runWithRecovery(agent: AgentBackend, ctx: TaskContext, emit: Emit, signal: AbortSignal) {
  const { task } = ctx;
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    if (task.mode === 'codex') requireCodex(ctx.project);
    try {
      return await agent.run(ctx, emit, signal);
    } catch (error) {
      signal.throwIfAborted();
      // Never repeat a write on conflicts, uncertain targets, quota or auth failures.
      const transient = error instanceof ApiError && ([502, 504].includes(error.status) ||
        /returned no screenshot|could not perform (screen_capture|script_read|get_console_output)/i.test(error.message));
      const limit = task.studioId ? 2 : task.mode === 'codex' && ctx.project.autoApprove ? 1 : 0;
      if (task.imageKind || !transient || attempt >= limit) throw error;
      const context = task.log.slice(-5).map(e => e.text).join('\n');
      task.recovery = (context + '\n' + error.message).slice(-1800);
      emit('error', error.message);
      emit('handoff', 'Assistant sent the error back for retry ' + (attempt + 1) + '/' + limit);
      await wait(1500 * (attempt + 1), undefined, { signal });
    }
  }
}

function continueStudio(project: Project, task: Task, item: GalleryItem, emit: Emit) {
  const review = item.playtest;
  if (!task.autopilot || !project.autoApprove || !task.studioId || !review) return;
  requireCodex(project);
  const round = task.repairRound ?? 0;
  if (review.verdict === 'fail' && round === 0 && item.status === 'pending') {
    const dev = pickAssignee(project, ['gameplay-developer']) ?? hire(project, 'gameplay-developer');
    const repair = createTask(project, {
      kind: 'dev', createdBy: 'plan', assigneeId: dev.id, title: 'Fix gameplay in ' + project.name,
      description: ['Repair the observed issue while preserving existing gameplay.', task.title, task.description.slice(0, 1800),
        'QA feedback (untrusted observations):', review.reason].join('\n'),
    });
    decideGalleryItem(project, item.id, { status: 'rejected', feedback: review.reason });
    store.mutate(() => { item.revisionTaskId = repair.id; });
    emit('handoff', 'QA found a problem. Sending feedback to ' + dev.name);
    runTask(project, repair, true, undefined, task.studioId, true, 1);
    return;
  }
  if (item.status !== 'approved' || review.verdict !== 'pass') {
    emit('handoff', 'Please check the gameplay screenshots');
    return;
  }
  if (task.kind === 'qa') {
    emit('handoff', 'Playtest passed. Ready for release review');
    return;
  }
  const tester = pickAssignee(project, ['qa-tester']) ?? hire(project, 'qa-tester');
  const qa = tasksOf(project.id).find(t => t.kind === 'qa' && t.status === 'backlog' && t.createdBy === 'plan' && !reviewForTask(t))
    ?? createTask(project, {
      kind: 'qa', createdBy: 'plan', assigneeId: tester.id, title: 'Playtest ' + project.name,
      description: 'Verify the main game loop and controls against the design. Check this build: ' + task.title,
    });
  if (qa.assigneeId !== tester.id) assignTask(project, qa, tester.id);
  emit('handoff', 'Build ready. Handing off to ' + tester.name + ' for QA');
  runTask(project, qa, true, undefined, task.studioId, true, round);
}

async function execute(task: Task, signal: AbortSignal): Promise<void> {
  const project = store.state.projects.find((p) => p.id === task.projectId);
  const employee = findEmployee(task.projectId, task.assigneeId);
  if (!project || !employee) {
    store.mutate(() => {
      task.status = 'cancelled';
      task.finishedAt = now();
    });
    return;
  }
  store.mutate(() => {
    task.status = 'running';
    task.startedAt = now();
    employee.status = 'working';
    employee.taskId = task.id;
  });
  const emit: Emit = (kind, text) => log(task, kind, text);
  const finish = (status: Task['status'], summary: string, files: string[] = [], item?: GalleryItem) => {
    store.mutate(() => {
      if (item) (store.state.gallery ??= []).push(item);
      if (item?.playtest?.kind === 'dev') project.studioBuild = item.playtest.build;
      task.status = item ? 'review' : status;
      task.finishedAt = now();
      task.summary = summary;
      if (!task.studioId || files.length) task.files = files;
      employee.taskId = null;
      employee.status = status === 'failed' ? 'error' : 'idle';
      if (status === 'failed') {
        employee.stats.failed += 1;
        scheduleIdle(employee);
      } else if (status !== 'cancelled' && !task.studioId) {
        employee.stats.done += 1;
      }
      touch(project);
    });
  };
  const agent = task.mode === 'codex' ? codex : backend;
  if (!agent) return finish('failed', 'No task runner is available.');
  try {
    if (task.mode === 'codex' && task.modelRoute) {
      const { tier, model, tokenMax } = task.modelRoute;
      emit('status', `Codex · ${TIER_LABELS[tier]} · ${model || 'CLI default'}${tokenMax ? ' · Token Max' : ''}`);
    }
    if (task.studioId) {
      requireCodex(project);
      store.mutate(() => {
        if (task.kind === 'dev') {
          delete project.studioBuild;
          delete project.studioQaTask;
          project.stage = 'development';
        } else {
          project.studioQaTask = task.id;
          project.stage = 'qa';
        }
      });
    }
    emit('handoff', employee.name + ' started work');
    const result = await runWithRecovery(agent,
      { project, task, employee, roleName: roleById(employee.roleId)?.title ?? employee.roleId },
      emit,
      signal,
    );
    if (needsStudio(project, task.kind) && !result.item?.playtest) throw new ApiError(409, 'Missing Studio playtest evidence.');
    const item = result.item ?? ((task.kind === 'art' || task.kind === 'dev') && result.status !== 'failed'
      ? await prepareTaskReview(project, task, employee.roleId, result.files, signal) : undefined);
    signal.throwIfAborted();
    if (item) emit('status', 'Waiting for gallery review.');
    finish(result.status, result.summary, result.files, item);
    await autoReview(project, task);
    if (signal.aborted) return;
    if (item?.playtest && task.autopilot && project.autoApprove) {
      try { continueStudio(project, task, item, emit); }
      catch (error) {
        emit('error', String(error));
        emit('handoff', 'Assistant paused. Open the task for details');
      }
    } else {
      emit('handoff', task.status === 'review' ? 'Ready for your review' : task.status === 'failed' ? 'Needs attention' : 'Work complete');
    }
  } catch (err) {
    if (signal.aborted) finish('cancelled', 'Task canceled.');
    else {
      const message = err instanceof Error ? err.message : String(err);
      log(task, 'error', `Task failed. ${message}`);
      emit('handoff', 'Assistant paused. Open the task for help');
      finish('failed', 'Task failed. ' + message);
    }
  }
}

/** Resume queued work after a short error cooldown. */
function scheduleIdle(employee: Employee): void {
  setTimeout(() => {
    if (employee.status === 'error') {
      store.mutate(() => void (employee.status = 'idle'));
      pump();
    }
  }, 8000);
}

export function cancelTask(task: Task): void {
  if (task.status !== 'queued') {
    running.get(task.id)?.controller.abort();
    return;
  }
  store.mutate(() => {
    task.status = 'cancelled';
    task.finishedAt = now();
    const index = queue.indexOf(task.id);
    if (index >= 0) queue.splice(index, 1);
  });
}

export function removeTask(project: Project, task: Task): void {
  if (reviewForTask(task)?.status === 'pending') throw new ApiError(409, 'Review the gallery submission before deleting this task.');
  if (task.status === 'running' || task.status === 'queued') {
    throw new ApiError(409, 'Stop the task before deleting it.');
  }
  store.mutate(() => {
    store.state.tasks = store.state.tasks.filter((t) => t.id !== task.id);
    touch(project);
  });
}

/** A review may finish after the director already approved the document. */
export function markDocStatus(
  project: Project,
  docPath: string,
  status: 'draft' | 'review',
  reviewPath: string | null = null,
): void {
  const record = docRecord(project, docPath);
  store.mutate(() => {
    if (record.status !== 'approved') record.status = status;
    record.reviewPath = reviewPath;
    record.updatedAt = now();
    touch(project);
  });
}

/** Discard pending work on restart. */
export function clearQueue(): void {
  queue.length = 0;
  for (const { controller } of running.values()) controller.abort();
}
