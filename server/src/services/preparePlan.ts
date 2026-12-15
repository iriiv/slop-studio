import { engineNames, type Project } from '../../../shared/types';
import { questionMap } from '../../../shared/interview';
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
  const idea = project.globalPrompt.trim() || answers.get('core-0')?.text.trim() || 'Game idea undecided';
  const heading = (title: string) => ['# ' + project.name + ' — ' + title, idea];
  const engine = project.engine === 'none' ? 'Choose an engine after the prototype requirements are clear.' : engineNames[project.engine];
  const refs = store.state.references.filter(r => r.projectId === project.id)
    .map(r => '- ' + (r.caption || r.filename) + ' · references/' + r.filename);
  const checks = ['core-6', 'core-1', 'core-5', 'mechanics-0', 'controls-0', 'controls-1', 'tech-1'].flatMap(id => {
    const a = answers.get(id);
    const text = a && !a.delegated && [a.option, a.text?.trim()].filter(Boolean).join(' — ');
    return text ? ['- [ ] Verify ' + text] : [];
  });
  const files: Record<string, string[]> = {
    'docs/00-vision.md': [...heading('Game vision'), ...section('core-0', 'core-6', 'core-1', 'core-5', 'core-2', 'scope-0', 'scope-1')],
    'docs/01-gdd.md': [...heading('Game design'), ...section('core-6', 'core-1', 'core-5', 'mechanics-0', 'mechanics-1', 'mechanics-2', 'controls-0', 'controls-1', 'content-0', 'tech-0', 'story-0', 'audio-0')],
    'docs/02-mechanics.md': [...heading('Mechanics'), ...section('core-6', 'core-1', 'core-5', 'mechanics-0', 'mechanics-1', 'mechanics-2', 'controls-0', 'controls-1', 'content-0'),
      '## Playtest question', 'Can a new player discover the main action and understand the result?'],
    'docs/06-art-bible.md': [...heading('Art direction'), ...section('art-5', 'art-0', 'art-1', 'story-0', 'audio-0'),
      '## References', refs.join('\n') || 'No images selected yet.', '## Asset review', GALLERY_RULE],
    'docs/11-technical-spec.md': [...heading('Technical design'), '## Engine', engine,
      ...section('tech-0', 'tech-2', 'tech-1', 'controls-0', 'controls-1', 'art-5'), '## Asset review', GALLERY_RULE],
    'docs/12-qa-plan.md': [...heading('Test plan'), ...section('scope-0', 'tech-2'), '## First playtest',
      ['- [ ] Start a new game.', ...checks, '- [ ] Complete the main loop and try again.', '- [ ] Record unexpected behavior and steps to reproduce it.'].join('\n'),
      '## Asset review', GALLERY_RULE],
    'docs/15-roadmap.md': [...heading('Build plan'), ...section('scope-0', 'scope-1'), '## Suggested milestones',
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
