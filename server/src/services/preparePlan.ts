import { engineNames, type Project } from '../../../shared/types';
import { BRIEF_IDS, INTERVIEW_ROUNDS, missingEssentials, questionMap } from '../../../shared/interview';
import { gameIdea, legacyIdea } from '../../../shared/idea';
import { content } from '../content/loader';
import { hashText } from '../lib/ids';
import { ApiError } from '../lib/errors';
import { store } from '../state/store';
import { docRecord, readDoc, writeDoc } from './projects';
import { GALLERY_RULE } from './galleryInstructions';

const prompts = new Map(Object.values(content.questions).flat().map(q => [q.id, q.text]));

function planFiles(project: Project) {
  const iv = store.state.interviews[project.id] ?? { rounds: [], answers: [], status: 'idle' };
  const questions = questionMap(iv);
  const answers = new Map(iv.answers.map(a => [a.questionId, a]));
  function decision(id: string) {
    const answer = answers.get(id);
    if (!questions.has(id) || !answer || answer.delegated) return '';
    return [answer.option, answer.text.trim()].filter(Boolean).join(' — ');
  }
  function group(title: string, ids: string[]) {
    const rows = [...new Set(ids)].flatMap(id => {
      const question = questions.get(id);
      if (!question) return [];
      const value = answers.get(id)?.delegated ? 'For the team to propose' : decision(id);
      return [(title ? '### ' : '## ') + question.text, value || 'Undecided'];
    });
    return title && rows.length ? ['## ' + title, ...rows] : rows;
  }
  const section = (...ids: string[]) => group('', ids);
  function topics(...sections: number[]) {
    return sections.flatMap(index => [
      ...INTERVIEW_ROUNDS[index].ids,
      ...iv.rounds.filter(r => r.section === index).flatMap(r => r.questions
        .filter(q => q.id.startsWith('followup-')).map(q => q.id)),
    ]);
  }
  const idea = gameIdea(project, iv);
  const heading = (title: string) => ['# ' + project.name + ' — ' + title, idea || 'Game idea undecided'];
  const engine = project.engine === 'none' ? 'Choose an engine after the prototype requirements are clear.' : engineNames[project.engine];
  const refs = store.state.references.filter(r => r.projectId === project.id)
    .map(r => '- ' + (r.caption || r.filename) + ' · references/' + r.filename);
  const pending = (...ids: string[]) => {
    const promptsToAnswer = ids.filter(id => !questions.has(id)).map(id => '- [ ] ' + prompts.get(id));
    return promptsToAnswer.length ? ['## To decide', promptsToAnswer.join('\n')] : [];
  };
  const missing = missingEssentials(iv, idea);
  const open = missing.length ? ['## Decisions still needed', missing.map(id =>
    '- [ ] ' + (questions.get(id)?.text ?? prompts.get(id)) + (answers.get(id)?.delegated ? ' (team decision)' : '')).join('\n')] : [];
  const resolved = (id: string) => !missing.includes(id);

  // Lead with the playable decisions regardless of the order in which the director answered.
  // Older mixed interviews can have a separate core-0 answer alongside the project pitch.
  const brief = BRIEF_IDS.filter(id => resolved(id) && (id !== 'core-0' || legacyIdea(iv)) && (id !== 'art-0' || decision(id)));
  const detailIds = new Set(questions.keys());
  for (const id of BRIEF_IDS) detailIds.delete(id);
  const details = INTERVIEW_ROUNDS.flatMap(({ title }, index) =>
    group(title, topics(index).filter(id => detailIds.delete(id))));

  // Only gameplay and explicit prototype decisions belong in these checks. Full-game
  // preferences such as persistence stay in the technical spec pending scope review.
  const line = (id: string) => decision(id).replace(/\s+/g, ' ');
  const first = line('core-1'), loop = line('core-10'), goal = line('core-6');
  const control = line('controls-1'), constraint = line('mechanics-0');
  const finish = line('mechanics-7'), mistake = line('mechanics-1');
  const scope = line('scope-0'), acceptance = line('scope-5');
  const ending = answers.get('mechanics-7')?.option;
  const checks: string[] = [];
  const check = (title: string, action: string, expected: string) => {
    checks.push('- [ ] **' + title + '** — ' + action + '\n  - **Expected result** — ' + expected);
  };
  if (first) check('First action', 'Start a fresh session. ' + first,
    line('core-5') || 'The player can describe what changed and perform the action again.');
  if (control) check('Input', 'Trigger the main action once. ' + control,
    'The intended target reacts to a single input. Releasing it leaves no extra action queued.');
  if (loop) check('Repeat the loop', 'Perform this sequence twice. ' + loop,
    'The second pass starts from the result of the first. The next valid action remains available.');
  if (constraint) check('Gameplay rule', 'Compare a normal attempt with one that triggers the constraint.', constraint);
  if (finish) check('Round outcome', goal ? 'Play toward the stated goal. ' + goal : 'Play through the loop and observe the outcome.', finish);
  if (mistake) check('Recovery', 'Make a mistake, then try the next valid action.', mistake);
  if (finish && mistake && ending !== 'Open-ended play' && ending !== 'Last as long as possible') {
    check('Last action, if a limit applies', 'Reach the goal on the final allowed action.',
      'Resolve completion once before applying any reset. ' + finish);
    check('Missed goal, if a limit applies', 'Repeat from the same state and miss the goal.',
      'No completion is awarded. ' + mistake);
  }
  if (acceptance) check('Acceptance', 'Observe new players without coaching. Record each result and any help needed.', acceptance);

  const milestones = [
    scope && '- [ ] **Designer** — Sketch one reproducible starting state for this scope. ' + scope,
    first && '- [ ] **Developer** — Implement the opening interaction. ' + first,
    loop && '- [ ] **Developer** — Make this sequence repeatable. ' + loop,
    goal && '- [ ] **Designer** — Make the goal visible during play. ' + goal,
    finish && '- [ ] **Developer** — Implement the round outcome. ' + finish,
    mistake && '- [ ] **Developer** — Handle mistakes and the next input. ' + mistake,
    acceptance && '- [ ] **QA** — Run the [test plan](12-qa-plan.md) and report whether this target was met. ' + acceptance,
  ].filter(Boolean);
  const files: Record<string, string[]> = {
    'docs/00-vision.md': [...heading('Game vision'), ...section(...topics(0).filter(id => id !== 'core-0'), 'core-6', 'core-1', 'core-5', 'core-2', 'scope-0', 'scope-6')],
    'docs/01-gdd.md': [...heading('Game design'), ...group('First playable brief', brief), ...open,
      ...details, ...group('Additional decisions', [...detailIds])],
    'docs/02-mechanics.md': [...heading('Mechanics'), ...section(...topics(1, 4), 'mechanics-2', 'controls-0', 'controls-1'),
      '## Playtest question', 'Can a new player discover the main action and understand the result?'],
    'docs/06-art-bible.md': [...heading('Art direction'), ...section(...topics(2, 3, 5, 6)), ...pending('art-0', 'art-6', 'audio-0'),
      '## References', refs.join('\n') || 'No references selected yet.', '## Asset review', GALLERY_RULE],
    'docs/11-technical-spec.md': [...heading('Technical design'), '## Engine', engine,
      ...section(...topics(7), 'controls-0', 'controls-2', 'art-5'), ...pending('tech-2', 'controls-1', 'tech-0'),
      '## Asset review', 'Use only approved artwork. See [art direction](06-art-bible.md).'],
    'docs/12-qa-plan.md': [...heading('Test plan'), ...open, ...section(...['scope-4', 'scope-0', 'scope-5', 'tech-2'].filter(resolved)),
      ...(checks.length ? ['## First playtest', ...checks,
        'For failures, record the build, device, starting state, exact inputs and observed result.'] : []),
      '## Asset review', 'Match each new asset to its approved version in Gallery. See [art direction](06-art-bible.md).'],
    'docs/15-roadmap.md': [...heading('Build plan'), ...open,
      ...(milestones.length ? ['## First playable milestones', milestones.join('\n')] : []),
      ...group('Prototype decisions', topics(8).filter(id => resolved(id) && id !== 'scope-1' && id !== 'scope-6')),
      ...group('Deferred features', ['scope-1']), ...group('Excluded features', ['scope-6']),
      '## Asset review', 'Schedule integration only after approval of the exact version in Gallery. See [art direction](06-art-bible.md).'],
  };
  return files;
}

export function planDrafts(project: Project) {
  return new Map(Object.entries(planFiles(project)).map(([path, sections]) => [path, sections.join('\n\n') + '\n']));
}

// Keep exactly the same protections for saved drafts and in-progress ZIPs.
export function canRefreshDraft(project: Project, path: string, previous?: string) {
  const record = store.state.docs[project.id]?.[path];
  if (!record || record.status === 'approved' || record.status === 'review' || record.reviewPath) return false;
  if (previous !== undefined && previous !== record.templateHash && previous !== record.interviewHash) return false;
  return !store.state.tasks.some(t => t.projectId === project.id && t.docPath === path && ['queued', 'running'].includes(t.status));
}

export async function preparePlan(project: Project) {
  const updated: string[] = [];
  for (const [path, text] of planDrafts(project)) {
    const record = docRecord(project, path);
    if (!canRefreshDraft(project, path)) continue;
    const source = await readDoc(project, path).catch(error => {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    });
    if (source === null) continue;
    const previous = hashText(source);
    if (previous === hashText(text) || !canRefreshDraft(project, path, previous)) continue;
    await writeDoc(project, path, text);
    store.mutate(() => { record.interviewHash = hashText(text); });
    updated.push(path);
  }
  return { updated };
}
