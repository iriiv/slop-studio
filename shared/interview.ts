import { AREAS, type Area } from './areas';
import type { Interview, Question } from './types';

// Keep the topic indices of saved interviews stable. The starter round reuses
// their question IDs, which remainingSections already excludes on continuation.
export const BRIEF_IDS = ['core-0', 'core-7', 'art-0', 'core-1', 'core-10', 'mechanics-7', 'mechanics-1', 'scope-0', 'scope-5'];
export const QUICK_IDS = BRIEF_IDS.filter(id => id !== 'art-0');
export const briefLabels: Record<string, string> = {
  'core-0': 'Game idea', 'core-7': 'Genre', 'art-0': 'Visual style', 'core-1': 'First action', 'core-10': 'Core loop',
  'mechanics-7': 'Win condition', 'mechanics-1': 'Mistakes', 'scope-0': 'First build', 'scope-5': 'Success test',
};

export function missingEssentials(iv: Interview, idea = ''): string[] {
  const decided = new Set(iv.answers
    .filter(a => !a.delegated && (a.option?.trim() || a.text.trim()))
    .map(a => a.questionId));
  if (idea.trim()) decided.add('core-0');
  return QUICK_IDS.filter(id => !decided.has(id));
}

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
  { title: 'Game concept', ids: ['core-0', 'core-7', 'core-8', 'core-9', 'core-3'] },
  { title: 'Core gameplay', ids: ['core-6', 'core-1', 'core-10', 'mechanics-0', 'mechanics-8', 'mechanics-9', 'mechanics-10', 'mechanics-11', 'mechanics-6', 'mechanics-1', 'mechanics-7', 'core-5'] },
  { title: 'Game world', ids: ['story-4', 'story-1', 'story-5'] },
  { title: 'Characters', ids: ['story-3', 'story-0', 'art-3', 'story-6', 'story-2'] },
  { title: 'Progression', ids: ['content-0', 'content-3', 'core-2', 'core-4'] },
  { title: 'Visual direction', ids: ['art-5', 'controls-2', 'art-0', 'art-1', 'art-2', 'art-4', 'art-6', 'art-7'] },
  { title: 'Audio', ids: ['audio-0', 'audio-1', 'audio-3'] },
  { title: 'Technical requirements', ids: ['tech-0', 'mechanics-2', 'tech-2', 'controls-1', 'tech-1'] },
  { title: 'Prototype and production', ids: ['scope-4', 'scope-0', 'scope-5', 'scope-1', 'scope-6'] },
];

export function sectionIds(section: number, iv: Interview) {
  const choice = (id: string) => {
    const a = iv.answers.find(a => a.questionId === id);
    return (a?.option || a?.text || '').trim().toLowerCase();
  };
  const genre = choice('core-7');
  const character = choice('story-3') !== 'no main character';
  const sound = choice('audio-0');
  const mode = choice('tech-0');
  const show: Record<string, boolean> = {
    'mechanics-8': /puzzle/.test(genre),
    'mechanics-9': /strategy|simulation/.test(genre),
    'mechanics-10': /horror/.test(genre),
    'mechanics-11': /rpg|role.playing/.test(genre),
    'story-1': choice('story-4') !== 'abstract board',
    'story-0': character, 'art-3': character,
    'story-2': choice('story-6') !== 'nobody else' && (character || !!choice('story-6')),
    'art-4': /3d/.test(choice('art-5')),
    'audio-1': sound !== 'silence',
    'audio-3': sound !== 'silence' && sound !== 'effects only',
    'mechanics-2': /multiplayer|co-op|coop|competitive/.test(mode),
  };
  const ids = INTERVIEW_ROUNDS[section].ids.filter(id => show[id] !== false);
  // Ask about style alongside genre in new interviews. Preserve the position
  // of older drafts that saved it in Visual direction, including their cursor.
  const concept = iv.rounds.find(r => r.section === 0);
  const earlyStyle = iv.rounds.length === 0 || concept?.questions.some(q => q.id === 'art-0');
  if (earlyStyle && section === 0) ids.splice(ids.indexOf('core-7') + 1, 0, 'art-0');
  if (earlyStyle && section === 5) return ids.filter(id => id !== 'art-0');
  return ids;
}

// Preserve old rounds and only schedule questions that have not been asked.
export function remainingSections(iv: Interview) {
  const seen = new Set(questionMap(iv).keys());
  return INTERVIEW_ROUNDS.flatMap((_, section) => {
    if (iv.rounds.some(r => r.section === section)) return [];
    const ids = sectionIds(section, iv).filter(id => !seen.has(id));
    return ids.length ? [{ section, ids }] : [];
  });
}

export function remainingQuestions(iv: Interview) {
  return remainingSections(iv).reduce((sum, item) => sum + item.ids.length, 0);
}

export function clarificationDue(iv: Interview) {
  const round = iv.rounds.at(-1);
  return !!round && !round.clarificationChecked && [0, 1, 5, 8].includes(round.section ?? -1)
    && round.questions.some(q => iv.answers.some(a => a.questionId === q.id && (a.text.trim() || a.option)));
}
