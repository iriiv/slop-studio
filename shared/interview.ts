import { AREAS, type Area } from './areas';
import type { Interview, Question } from './types';

export function questionMap(interview: Interview): Map<string, Question> {
  return new Map(interview.rounds.flatMap((r) => r.questions.map((q) => [q.id, q] as const)));
}

/** Progress per topic from 0 to 1, including decisions delegated to the team. */
export function computeCoverage(interview: Interview): Record<Area, number> {
  const closed = Object.fromEntries(AREAS.map((a) => [a.id, 0])) as Record<Area, number>;
  const questions = questionMap(interview);
  for (const answer of interview.answers) {
    const question = questions.get(answer.questionId);
    if (!question) continue;
    if (answer.delegated || answer.option || answer.text.trim()) closed[question.area] += 1;
  }
  const out = {} as Record<Area, number>;
  for (const area of AREAS) out[area.id] = Math.min(1, closed[area.id] / area.target);
  return out;
}

// Older saved interviews can still contain audience answers.
const topics = AREAS.filter((area) => area.id !== 'audience' && area.id !== 'monetization');

export function isComplete(interview: Interview): boolean {
  const coverage = computeCoverage(interview);
  return topics.every((a) => coverage[a.id] >= 1);
}

export const overallCoverage = (interview: Interview): number => {
  const coverage = computeCoverage(interview);
  return topics.reduce((sum, a) => sum + coverage[a.id], 0) / topics.length;
};

export const INTERVIEW_ROUNDS = [
  { title: 'Game idea and core loop', ids: ['core-0', 'core-6', 'core-1', 'core-5'] },
  { title: 'Mechanics and controls', ids: ['mechanics-0', 'mechanics-1', 'controls-1', 'content-0'] },
  { title: 'Art, sound and story', ids: ['art-5', 'art-0', 'art-1', 'audio-0', 'story-0'] },
  { title: 'Scope and platforms', ids: ['scope-0', 'scope-1', 'tech-0', 'tech-2', 'tech-1'] },
];

/** Use the same schedule for the next round and the progress meter, including legacy projects. */
export function upcomingQuestions(index: number, asked: Set<string>) {
  const planned = INTERVIEW_ROUNDS[index].ids;
  const earlier = INTERVIEW_ROUNDS.slice(0, index).flatMap(r => r.ids);
  const remaining = [...planned, ...earlier].filter(id => !asked.has(id));
  if (!remaining.length) remaining.push(...INTERVIEW_ROUNDS.slice(index + 1).flatMap(r => r.ids).filter(id => !asked.has(id)));
  return remaining.slice(0, 5);
}

export function remainingQuestions(iv: Interview) {
  const asked = new Set(questionMap(iv).keys());
  const before = asked.size;
  for (let i = iv.rounds.length; i < INTERVIEW_ROUNDS.length; i++) {
    for (const id of upcomingQuestions(i, asked)) asked.add(id);
  }
  return asked.size - before;
}
