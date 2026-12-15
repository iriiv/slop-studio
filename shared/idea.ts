import type { Interview, Project } from './types';

// Before sectioned interviews, core-0 was a separate design question.
export function legacyIdea(iv: Interview): boolean {
  return iv.rounds.some(round => round.section === undefined && !round.quick &&
    round.questions.some(q => q.id === 'core-0'));
}

/** Older projects can still have an outdated creation pitch after editing the interview. */
export function gameIdea(project: Pick<Project, 'globalPrompt'>, iv?: Interview | null): string {
  const pitch = project.globalPrompt.trim();
  if (!iv) return pitch;
  const answer = iv.answers.find(a => a.questionId === 'core-0' && !a.delegated)?.text.trim() || '';
  return legacyIdea(iv) ? pitch || answer : answer || pitch;
}
