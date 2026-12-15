import { engineNames, type Project } from '../../../shared/types';
import { INTERVIEW_ROUNDS, questionMap } from '../../../shared/interview';
import { hashText } from '../lib/ids';
import { store } from '../state/store';
import { docRecord, readDoc, writeDoc } from './projects';
import { GALLERY_RULE } from './galleryInstructions';

function planFiles(project: Project) {
  const iv = store.state.interviews[project.id] ?? { rounds: [], answers: [], status: 'idle' };
  const questions = questionMap(iv);
  const answers = new Map(iv.answers.map(a => [a.questionId, a]));
  function section(...ids: string[]) {
    return ids.flatMap(id => {
      const question = questions.get(id);
      if (!question) return [];
      const answer = answers.get(id);
      const value = answer?.delegated ? 'For the team to propose' : [answer?.option, answer?.text?.trim()].filter(Boolean).join(' — ');
      return ['## ' + question.text, value || 'Undecided'];
    });
  }
  function topics(...sections: number[]) {
    return sections.flatMap(index => [
      ...INTERVIEW_ROUNDS[index].ids,
      ...iv.rounds.filter(r => r.section === index).flatMap(r => r.questions
        .filter(q => q.id.startsWith('followup-')).map(q => q.id)),
    ]);
  }
  const firstAnswer = answers.get('core-0')?.text.trim();
  const legacy = iv.rounds.some(r => r.section === undefined && r.questions.some(q => q.id === 'core-0'));
  const idea = (legacy ? project.globalPrompt.trim() || firstAnswer : firstAnswer || project.globalPrompt.trim()) || 'Game idea undecided';
  const heading = (title: string) => ['# ' + project.name + ' — ' + title, idea];
  const engine = project.engine === 'none' ? 'Choose an engine after the prototype requirements are clear.' : engineNames[project.engine];
  const refs = store.state.references.filter(r => r.projectId === project.id)
    .map(r => '- ' + (r.caption || r.filename) + ' · references/' + r.filename);
  const checks = ['scope-5', 'core-6', 'core-1', 'core-5', 'mechanics-0', 'controls-0', 'controls-1', 'tech-1'].flatMap(id => {
    const a = answers.get(id);
    const text = a && !a.delegated && [a.option, a.text?.trim()].filter(Boolean).join(' — ');
    return text ? ['- [ ] Verify ' + text] : [];
  });
  const files: Record<string, string[]> = {
    'docs/00-vision.md': [...heading('Game vision'), ...section(...topics(0).filter(id => id !== 'core-0'), 'core-6', 'core-1', 'core-5', 'core-2', 'scope-0', 'scope-6')],
    'docs/01-gdd.md': [...heading('Game design'), ...section(...Array.from(questions.keys()).filter(id => legacy || id !== 'core-0'))],
    'docs/02-mechanics.md': [...heading('Mechanics'), ...section(...topics(1, 4), 'mechanics-2', 'controls-0', 'controls-1'),
      '## Playtest question', 'Can a new player discover the main action and understand the result?'],
    'docs/06-art-bible.md': [...heading('Art direction'), ...section(...topics(2, 3, 5, 6)),
      '## References', refs.join('\n') || 'No images selected yet.', '## Asset review', GALLERY_RULE],
    'docs/11-technical-spec.md': [...heading('Technical design'), '## Engine', engine,
      ...section(...topics(7), 'controls-0', 'controls-2', 'art-5'), '## Asset review', GALLERY_RULE],
    'docs/12-qa-plan.md': [...heading('Test plan'), ...section('scope-4', 'scope-0', 'scope-5', 'tech-2'), '## First playtest',
      ['- [ ] Start a new game.', ...checks, '- [ ] Complete the main loop and try again.', '- [ ] Record unexpected behavior and steps to reproduce it.'].join('\n'),
      '## Asset review', GALLERY_RULE],
    'docs/15-roadmap.md': [...heading('Build plan'), ...section(...topics(8)), '## Suggested milestones',
      '1. Prototype the main action with simple shapes.\n2. Playtest controls and progression.\n3. Review art and audio.\n4. Run the test plan and fix blocking issues.\n5. Prepare the store listing.',
      '## Asset review', GALLERY_RULE],
  };
  return files;
}

// Refresh only untouched templates and previous local output. Preserve edits made outside the studio too.
export async function preparePlan(project: Project) {
  const updated: string[] = [];
  for (const [path, sections] of Object.entries(planFiles(project))) {
    const record = docRecord(project, path);
    if (record.status === 'approved' || record.status === 'review' || record.reviewPath) continue;
    if (store.state.tasks.some(t => t.projectId === project.id && t.docPath === path && ['queued', 'running'].includes(t.status))) continue;
    const previous = hashText(await readDoc(project, path));
    const text = sections.join('\n\n') + '\n';
    if (previous === hashText(text) || (previous !== record.templateHash && previous !== record.interviewHash)) continue;
    await writeDoc(project, path, text);
    store.mutate(() => { record.interviewHash = hashText(text); });
    updated.push(path);
  }
  return { updated };
}
