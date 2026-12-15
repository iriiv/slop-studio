import path from 'node:path';
import { content } from '../content/loader';
import { ApiError } from '../lib/errors';
import { readFileText, writeFileAtomic } from '../lib/fsx';
import { newId, now } from '../lib/ids';
import { store } from '../state/store';
import { AREAS, areaById, type Area } from '../../../shared/areas';
import { gameIdea, legacyIdea } from '../../../shared/idea';
import { INTERVIEW_ROUNDS as ROUNDS, QUICK_IDS, remainingSections, sectionIds, computeCoverage, isComplete, questionMap } from '../../../shared/interview';
import type { Answer, Interview, InterviewRound, Project, Reference } from '../../../shared/types';
import { promptMd, touch } from './projects';

// Question IDs are persisted with answers. Keep existing IDs stable when adding to the question bank.
const bank = new Map(Object.values(content.questions).flat().map((question) => [question.id, question]));

// Refresh only unanswered prompts. Keep the order, IDs and wording of saved decisions.
export function refreshActiveQuestions() {
  for (const iv of Object.values(store.state.interviews)) {
    if (iv.status !== 'active') continue;
    const answered = new Set(iv.answers.filter(a => a.delegated || a.option || a.text.trim()).map(a => a.questionId));
    for (const round of iv.rounds) {
      round.questions = round.questions.map(q => answered.has(q.id) ? q : bank.get(q.id) ?? q);
    }
    const first = iv.rounds[0];
    if (iv.rounds.length === 1 && first.questions.map(q => q.id).join() === 'core-0,core-1,core-2') {
      first.questions.push(bank.get('core-6')!, bank.get('core-5')!);
    }
  }
}

export function interviewOf(projectId: string): Interview {
  return (
    store.state.interviews[projectId] ??
    (store.state.interviews[projectId] = { status: 'idle', rounds: [], answers: [] })
  );
}

export { computeCoverage, isComplete };

function createRound(iv: Interview, quick = false, topic?: { section: number; ids: string[] }): InterviewRound {
  const { section, ids } = quick ? { section: undefined, ids: QUICK_IDS } : topic ?? remainingSections(iv)[0];
  const round: InterviewRound = {
    ...(quick && { quick: true }),
    ...(topic && { singleTopic: true }),
    section,
    id: newId(),
    index: iv.rounds.length + 1,
    questions: ids.map(id => bank.get(id)!),
    createdAt: now(),
  };
  iv.rounds.push(round);
  return round;
}

function quote(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => `> ${line}`)
    .concat('');
}

export function renderInterviewMd(project: Project, iv: Interview, refs: Reference[]): string {
  const lines: string[] = [`# ${project.name} interview`, '', '## Game idea', '', ...quote(gameIdea(project, iv))];
  if (refs.length) {
    lines.push('## References', '');
    for (const ref of refs) lines.push(`- ${ref.caption || 'Untitled reference'} — docs/references/${ref.filename}`);
    lines.push('');
  }
  const coverage = computeCoverage(iv);
  lines.push('## Progress by topic', '');
  for (const area of AREAS) {
    if (area.id !== 'audience' && area.id !== 'monetization') lines.push(`- ${area.title}: ${Math.round(coverage[area.id] * 100)}%`);
  }
  lines.push('');
  for (const round of iv.rounds) {
    const plan = round.section === undefined ? undefined : ROUNDS[round.section];
    const title = round.quick ? ' — First playable brief' : plan ? ` — ${plan.title}` : '';
    lines.push(`## Round ${round.index}${title}`, '');
    for (const q of round.questions) {
      const answer = iv.answers.find((a) => a.questionId === q.id);
      lines.push(`### ${areaById(q.area).title}`, '', q.text, '');
      if (!answer) lines.push('*Unanswered.*', '');
      else if (answer.delegated) lines.push('*Left to the team.*', '');
      else {
        if (answer.option) lines.push(`**${answer.option}**`, '');
        if (answer.text.trim()) lines.push(...quote(answer.text.trim()), '');
        if (!answer.option && !answer.text.trim()) lines.push('*Unanswered.*', '');
      }
    }
  }
  return `${lines.join('\n').trim()}\n`;
}

const pendingWrites = new Map<string, Promise<void>>();

export function awaitInterviewWrites(project: Project): Promise<void> {
  return pendingWrites.get(project.folder) ?? Promise.resolve();
}

export function writeInterviewFile(project: Project, previousPrompt?: string): Promise<void> {
  const { folder } = project;
  const prompt = promptMd(project);
  const text = renderInterviewMd(
    project,
    interviewOf(project.id),
    store.state.references.filter((r) => r.projectId === project.id),
  );
  // Answers, references and round changes can arrive together. Serialize writes per project
  // so an older snapshot can never replace a newer one.
  const current = awaitInterviewWrites(project).catch(() => undefined).then(async () => {
    if (previousPrompt && previousPrompt !== prompt) {
      // The author may have customized the prompt outside the studio.
      const file = path.join(folder, 'prompts', 'global-prompt.md');
      if (await readFileText(file) === previousPrompt) await writeFileAtomic(file, prompt);
    }
    await writeFileAtomic(path.join(folder, 'interview.md'), text);
  });
  pendingWrites.set(folder, current);
  const clear = () => { if (pendingWrites.get(folder) === current) pendingWrites.delete(folder); };
  void current.then(clear, (error) => {
    clear();
    console.error('Could not save interview.md.', error);
  });
  return current;
}

export function startInterview(project: Project, section?: number): InterviewRound {
  const iv = interviewOf(project.id);
  const topic = section === undefined ? undefined : remainingSections(iv).find(t => t.section === section);
  if (section !== undefined && (!topic || !iv.rounds[0]?.quick || iv.status !== 'done')) {
    throw new ApiError(409, 'Choose an available topic from the saved brief.');
  }
  const round = store.mutate(() => {
    if (project.stage === 'pitch') project.stage = 'interview';
    iv.status = 'active';
    if (iv.rounds.length === 0) createRound(iv, project.assistant === 'local');
    else if (topic) createRound(iv, false, topic);
    touch(project);
    return iv.rounds[iv.rounds.length - 1]!;
  });
  void writeInterviewFile(project);
  return round;
}

export interface RoundResult {
  round: InterviewRound | null;
  coverage: Record<Area, number>;
  complete: boolean;
}

/** Return the next round, or null if there are no more questions. */
export function nextInterviewRound(project: Project): RoundResult {
  const iv = interviewOf(project.id);
  if (iv.status !== 'active') throw new ApiError(409, 'Start the interview first.');
  const canAsk = remainingSections(iv).length > 0;
  const complete = !canAsk && isComplete(iv);
  const round = canAsk ? store.mutate(() => {
    const created = createRound(iv);
    touch(project);
    return created;
  }) : null;
  if (round) void writeInterviewFile(project);
  return { round, coverage: computeCoverage(iv), complete };
}

// Keep answers to hidden branches available for backtracking, outside the active plan.
function refreshBranches(iv: Interview) {
  const legacy = new Set(iv.rounds.filter(r => r.section === undefined).flatMap(r => r.questions.map(q => q.id)));
  const all = [...iv.answers, ...(iv.inactiveAnswers ?? [])];
  for (const round of iv.rounds) {
    if (round.section === undefined) continue;
    const followUps = round.questions.filter(q => q.id.startsWith('followup-'));
    const ids = sectionIds(round.section, iv).filter(id => !legacy.has(id));
    const existing = new Map(round.questions.map(q => [q.id, q]));
    round.questions = [...ids.map(id => existing.get(id) ?? bank.get(id)!), ...followUps];
  }
  const visible = questionMap(iv);
  iv.answers = all.filter(a => visible.has(a.questionId));
  iv.inactiveAnswers = all.filter(a => !visible.has(a.questionId));
}

export interface AnswerInput {
  questionId: string;
  text?: string;
  option?: string;
  delegated?: boolean;
}

export function saveAnswers(project: Project, inputs: AnswerInput[]): Interview {
  const iv = interviewOf(project.id);
  const previousPrompt = promptMd(project);
  const questions = questionMap(iv);
  for (const input of inputs) {
    if (!questions.has(input.questionId)) throw new ApiError(400, `Question ${input.questionId} was not found.`);
  }
  store.mutate(() => {
    for (const input of inputs) {
      const answer: Answer = {
        questionId: input.questionId,
        text: input.text ?? '',
        option: input.option ?? '',
        delegated: Boolean(input.delegated),
      };
      const index = iv.answers.findIndex((a) => a.questionId === input.questionId);
      if (index === -1) iv.answers.push(answer);
      else iv.answers[index] = answer;
      if (answer.questionId === 'core-0' && !answer.delegated && !legacyIdea(iv)) {
        project.globalPrompt = answer.text.trim();
      }
    }
    refreshBranches(iv);
    touch(project);
  });
  void writeInterviewFile(project, previousPrompt);
  return iv;
}

export function finishInterview(project: Project): Interview {
  const iv = interviewOf(project.id);
  return store.mutate(() => {
    iv.status = 'done';
    if (project.stage === 'interview') project.stage = 'preproduction';
    touch(project);
    return iv;
  });
}

export function coverageView(iv: Interview): Record<Area, number> {
  return computeCoverage(iv);
}
