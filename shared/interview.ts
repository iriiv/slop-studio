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
