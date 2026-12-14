import path from 'node:path';
import { content } from '../content/loader';
import { ApiError } from '../lib/errors';
import { writeFileAtomic } from '../lib/fsx';
import { newId, now } from '../lib/ids';
import { store } from '../state/store';
import { AREAS, areaById, type Area } from '../../../shared/areas';
import { computeCoverage, isComplete, questionMap } from '../../../shared/interview';
import type { Answer, Interview, InterviewRound, Project, Question, Reference } from '../../../shared/types';
import { touch } from './projects';

// Question IDs are persisted with answers. Keep existing IDs stable when adding to the question bank.
const ROUNDS = [
  { title: 'Game idea and core loop', ids: ['core-0', 'core-1', 'core-2'] },
  { title: 'Mechanics and controls', ids: ['mechanics-0', 'mechanics-1', 'controls-0', 'content-0'] },
  { title: 'Art, sound and story', ids: ['art-5', 'art-0', 'art-1', 'audio-0', 'story-0'] },
  { title: 'Scope and platforms', ids: ['scope-0', 'scope-1', 'tech-0', 'tech-2', 'tech-1'] },
];
const bank = new Map(Object.values(content.questions).flat().map((question) => [question.id, question]));

export function interviewOf(projectId: string): Interview {
  return (
    store.state.interviews[projectId] ??
    (store.state.interviews[projectId] = { status: 'idle', rounds: [], answers: [] })
  );
}

export { computeCoverage, isComplete };

function pickQuestions(iv: Interview): Question[] {
  const asked = questionMap(iv);
  const index = iv.rounds.length;
  const planned = ROUNDS[index].ids;
  // Older interviews mixed topics in each round. Fill spare slots with missed questions
  // without repeating any question or modifying the original rounds and answers.
  const earlier = ROUNDS.slice(0, index).flatMap((r) => r.ids);
  const remaining = [...planned, ...earlier].filter((id) => !asked.has(id));
  if (!remaining.length) {
    remaining.push(...ROUNDS.slice(index + 1).flatMap((r) => r.ids).filter((id) => !asked.has(id)));
  }
  return remaining.slice(0, 5).map((id) => bank.get(id)!);
}

function createRound(iv: Interview): InterviewRound {
  const round: InterviewRound = {
    id: newId(),
    index: iv.rounds.length + 1,
    questions: pickQuestions(iv),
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
  const lines: string[] = [`# ${project.name} interview`, '', '## Game idea', '', ...quote(project.globalPrompt)];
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
    const plan = ROUNDS[round.index - 1];
    const title = plan && round.questions.every((q) => plan.ids.includes(q.id)) ? ` — ${plan.title}` : '';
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

export function writeInterviewFile(project: Project): Promise<void> {
  const file = path.join(project.folder, 'interview.md');
  const text = renderInterviewMd(
    project,
    interviewOf(project.id),
    store.state.references.filter((r) => r.projectId === project.id),
  );
  // Answers, references and round changes can arrive together. Serialize writes per project
  // so an older snapshot can never replace a newer one.
  const previous = pendingWrites.get(file) ?? Promise.resolve();
  const current = previous.catch(() => undefined).then(() => writeFileAtomic(file, text));
  pendingWrites.set(file, current);
  const clear = () => { if (pendingWrites.get(file) === current) pendingWrites.delete(file); };
  void current.then(clear, (error) => {
    clear();
    console.error('Could not save interview.md.', error);
  });
  return current;
}

export function startInterview(project: Project): InterviewRound {
  const iv = interviewOf(project.id);
  const round = store.mutate(() => {
    if (project.stage === 'pitch') project.stage = 'interview';
    iv.status = 'active';
    if (iv.rounds.length === 0) createRound(iv);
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
  const complete = isComplete(iv);
  const canAsk = !complete && iv.rounds.length < ROUNDS.length;
  const round = canAsk
    ? store.mutate(() => {
        const created = createRound(iv);
        if (created.questions.length) {
          touch(project);
          return created;
        }
        iv.rounds.pop();
        return null;
      })
    : null;
  if (round) void writeInterviewFile(project);
  return { round, coverage: computeCoverage(iv), complete };
}

export interface AnswerInput {
  questionId: string;
  text?: string;
  option?: string;
  delegated?: boolean;
}

export function saveAnswers(project: Project, inputs: AnswerInput[]): Interview {
  const iv = interviewOf(project.id);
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
    }
    touch(project);
  });
  void writeInterviewFile(project);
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
