import { templateByPath, type DocTemplate } from '../content/loader';
import { sleep } from '../lib/errors';
import { slugify, writeFileAtomic } from '../lib/fsx';
import { shortId } from '../lib/ids';
import { store } from '../state/store';
import { areaById, type Area } from '../../../shared/areas';
import type { Question, Reference } from '../../../shared/types';
import { assertDocPath, writeDoc } from '../services/projects';
import { markDocStatus, type AgentBackend, type Emit, type TaskContext, type TaskResult } from '../services/tasks';

const pause = (ms: number, signal: AbortSignal) => sleep(ms, signal);

function referencesOf(projectId: string): Reference[] {
  return store.state.references.filter((r) => r.projectId === projectId);
}

function questionsOf(projectId: string): Map<string, Question> {
  const interview = store.state.interviews[projectId];
  return new Map(interview?.rounds.flatMap((r) => r.questions.map((q) => [q.id, q] as const)) ?? []);
}

const reviewPathFor = (docPath: string) =>
  `docs/reviews/${docPath.replace(/^docs\//, '').replace(/\.md$/, '').replaceAll('/', '__')}.review.md`;

/** Combine the template with relevant interview decisions. */
function buildDraft(ctx: TaskContext, template: DocTemplate | undefined): string {
  const { project, task } = ctx;
  const questions = questionsOf(project.id);
  const answers = store.state.interviews[project.id]?.answers ?? [];
  const areas = new Set(template?.areas ?? []);

  const body = (template?.body ?? `# ${project.name}\n\n## Notes\n\n${task.description}\n`).replaceAll(
    '{{name}}',
    () => project.name,
  );
  // The Markdown preview hides template comments. Show the actual writing prompts in a demo draft.
  const lines = body.split('\n').map((line) => line.replace(/^<!-- (.+) -->$/, '*$1*'));

  const decisions = answers.filter((answer) => {
    const question = questions.get(answer.questionId);
    return question && (answer.delegated || answer.option || answer.text.trim()) && (areas.size === 0 || areas.has(question.area));
  });
  if (decisions.length) {
    lines.push('', '## Interview decisions', '');
    let currentArea: Area | '' = '';
    for (const answer of decisions) {
      const question = questions.get(answer.questionId)!;
      if (question.area !== currentArea) {
        currentArea = question.area;
        lines.push(`### ${areaById(currentArea).title}`, '');
      }
      lines.push(`**${question.text}**`, '');
      if (answer.delegated) lines.push('_Left to the team._', '');
      else {
        if (answer.option) lines.push(`**${answer.option}**`, '');
        if (answer.text.trim()) lines.push(answer.text.trim(), '');
      }
    }
  }

  const refs = referencesOf(project.id);
  if (refs.length) {
    lines.push('', '## References', '');
    for (const ref of refs) lines.push(`- ${ref.caption || 'Untitled reference'} — docs/references/${ref.filename}`);
  }

  return `> Demo draft by ${ctx.employee.name} (${ctx.roleName}). Replace the prompts in italics with your decisions before approval.\n\n${lines.join('\n').trim()}\n`;
}

const PLAN_BY_KIND: Record<string, string[]> = {
  research: ['Define the research question', 'Check the supplied evidence', 'Compare alternatives', 'List assumptions to validate'],
  dev: ['Read the technical spec and interview notes', 'Write the game code in the project folder', 'Test on mobile and desktop', 'List the changed files'],
  art: ['Review the art guide and references', 'Create the asset to match the brief', 'Check it against existing artwork', 'Save the asset in the agreed folder'],
  audio: ['Review the audio guide', 'Create the sound or music track', 'Check levels and file format', 'Save it in the agreed folder'],
  copy: ['Check the tone and interview notes', 'Write the requested text', 'Check that each string fits the interface', 'Save the copy in the document'],
  qa: ['Select cases from the test plan', 'Run them on mobile and desktop', 'Compare expected and actual results', 'Log each issue with steps to reproduce'],
};

async function docJob(ctx: TaskContext, emit: Emit, signal: AbortSignal): Promise<TaskResult> {
  const { project, task } = ctx;
  const docPath = task.docPath!;
  const template = templateByPath(docPath);
  emit('message', `Starting “${task.title}”`);
  await pause(700, signal);
  emit('status', 'Gathering interview answers and references');
  await pause(900, signal);
  emit('status', `Opening template ${docPath}`);
  await pause(800, signal);
  emit('message', 'Adding interview decisions to the draft');
  await pause(1100, signal);
  await writeDoc(project, docPath, buildDraft(ctx, template));
  emit('file', `Saved ${docPath}`);
  await pause(400, signal);
  emit('message', 'The demo draft is ready in Docs.');
  return {
    status: 'review',
    summary: `Open ${docPath} in Docs to complete the demo draft.`,
    files: [docPath],
  };
}

function buildReview(ctx: TaskContext): string {
  const { project, task } = ctx;
  const questions = questionsOf(project.id);
  const answers = store.state.interviews[project.id]?.answers ?? [];
  const template = templateByPath(task.docPath!);
  const decisions = answers.filter((a) => {
    const q = questions.get(a.questionId);
    return q && (a.delegated || a.option || a.text.trim()) && (template?.areas ?? []).includes(q.area);
  });
  return [
    `# Review checklist for ${template?.title ?? task.docPath}`,
    '',
    `Assigned to ${ctx.employee.name}, ${ctx.roleName}.`,
    '',
    '> This demo creates a checklist. You still need to inspect the document yourself.',
    '',
    '## Checks',
    '',
    '- [ ] Compare the document with the template.',
    `- [ ] Compare the draft with the relevant interview answers (${decisions.length}).`,
    `- [ ] Check that each section contains enough detail for the team.`,
    '',
    '## Approval',
    '',
    'Resolve any open issues, then approve the document in Docs.',
    '',
  ].join('\n');
}

async function reviewJob(ctx: TaskContext, emit: Emit, signal: AbortSignal): Promise<TaskResult> {
  const { project, task } = ctx;
  const docPath = task.docPath!;
  const reviewPath = reviewPathFor(docPath);
  emit('message', `Starting “${task.title}”`);
  await pause(600, signal);
  emit('status', `Preparing a checklist for ${docPath}`);
  await pause(1000, signal);
  emit('status', 'Counting relevant interview answers');
  await pause(900, signal);
  await writeFileAtomic(assertDocPath(project, reviewPath), buildReview(ctx));
  markDocStatus(project, docPath, 'review', reviewPath);
  emit('file', `Saved ${reviewPath}`);
  await pause(400, signal);
  emit('message', 'Your review checklist is ready.');
  return { status: 'done', summary: `Use ${reviewPath} to review the document.`, files: [reviewPath] };
}

async function noteJob(ctx: TaskContext, emit: Emit, signal: AbortSignal): Promise<TaskResult> {
  const { project, task } = ctx;
  const notePath = `docs/worknotes/${slugify(task.title)}-${shortId()}.md`;
  const plan = PLAN_BY_KIND[task.kind] ?? PLAN_BY_KIND.dev!;
  emit('message', `Starting “${task.title}”`);
  await pause(600, signal);
  emit('status', 'Selecting a plan for this type of task');
  await pause(900, signal);
  emit('status', 'Preparing the task notes');
  await pause(800, signal);
  const text = [
    `# Work plan for ${task.title}`,
    '',
    `Assigned to ${ctx.employee.name}, ${ctx.roleName}.`,
    '',
    '> The demo only creates this work plan. The steps below still need to be carried out.',
    '',
    '## Task',
    '',
    task.description,
    '',
    '## Steps',
    '',
    ...plan.map((step, i) => `${i + 1}. ${step}`),
    '',
  ].join('\n');
  await writeFileAtomic(assertDocPath(project, notePath), text);
  emit('file', `Saved ${notePath}`);
  await pause(400, signal);
  emit('message', 'The plan is ready for you to review.');
  return { status: 'review', summary: `Review the work plan in ${notePath}.`, files: [notePath] };
}

/** The demo generates outlines, checklists and plans locally. */
export const mockBackend: AgentBackend = {
  id: 'mock',
  title: 'Local demo',
  async run(ctx, emit, signal) {
    if (ctx.task.kind === 'doc') return docJob(ctx, emit, signal);
    if (ctx.task.kind === 'review') return reviewJob(ctx, emit, signal);
    return noteJob(ctx, emit, signal);
  },
};
