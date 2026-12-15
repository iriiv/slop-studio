import path from 'node:path';
import { currentPlanStage, planItems } from '../../../shared/gamePlan';
import { gameIdea } from '../../../shared/idea';
import { BRIEF_IDS, briefLabels, missingEssentials } from '../../../shared/interview';
import { ROADMAP } from '../../../shared/stages';
import type { Interview, Project } from '../../../shared/types';
import { content } from '../content/loader';

const prompts = new Map(Object.values(content.questions).flat().map(q => [q.id, q.text]));

export function interviewSummary(project: Project, iv: Interview) {
  const idea = gameIdea(project, iv);
  const decisions: string[] = [];
  const resolved = new Map<string, string>();
  const open = new Map<string, string>();
  for (const question of iv.rounds.flatMap(r => r.questions)) {
    const answer = iv.answers.find(a => a.questionId === question.id);
    const value = [answer?.option, answer?.text.trim()].filter(Boolean).join(' — ');
    if (question.area === 'audience' && !value) continue;
    if (answer?.delegated) open.set(question.id, question.text + ' (team decision)');
    else if (value) {
      decisions.push(question.text + ' ' + value);
      resolved.set(question.id, value);
    }
    else if (question.id !== 'core-0' || !idea) open.set(question.id, question.text);
  }
  // An early save can leave whole sections unvisited. Surface only the essential gaps.
  for (const id of missingEssentials(iv, idea)) {
    if (!open.has(id)) open.set(id, prompts.get(id)!);
  }
  const brief = BRIEF_IDS.slice(1).filter(id => resolved.has(id)).map(id =>
    '- **' + briefLabels[id] + '** — ' + resolved.get(id)!.replace(/\s+/g, ' '));
  return { idea, brief, decisions, open: [...open.values()] };
}

export function checklist(project: Project, customOnly = false) {
  const current = currentPlanStage(project);
  const custom = customOnly ? new Set(project.gamePlan?.items.map(item => item.id)) : null;
  const lines: string[] = [];
  for (const { id, title } of ROADMAP) {
    const items = planItems(project, id).filter(item => !custom || custom.has(item.id));
    if (!items.length) continue;
    lines.push((customOnly ? '### ' : '## ') + title + (id === current ? ' · Current' : ''), '');
    for (const item of items) {
      lines.push(`- [${item.done ? 'x' : ' '}] ${item.title.replace(/[\r\n]+/g, ' ')}`);
    }
    lines.push('');
  }
  return customOnly ? lines.join('\n').trimEnd() : '# ' + project.name + ' checklist\n\n' + lines.join('\n');
}

export function planGuide(project: Project, summary: ReturnType<typeof interviewSummary>, files: Set<string>) {
  const titles = new Map(content.templates.map(t => [t.path, t.title]));
  const docs = [...files].filter(name => name.startsWith('docs/') && !name.startsWith('docs/references/')).sort();
  const lines = [
    '# ' + project.name, '', summary.idea || 'Game idea undecided', '',
    ...(summary.brief.length ? ['## First playable brief', '', ...summary.brief, ''] : []),
    '## Game plan', '',
    '- [Checklist](CHECKLIST.md) · Decisions and next steps by stage',
    '- [Interview](interview.md) · Questions and answers',
  ];
  for (const file of docs) {
    const label = titles.get(file) ?? path.basename(file, '.md').replace(/[\\[\]]/g, '\\$&');
    const href = file.split('/').map(encodeURIComponent).join('/').replaceAll('(', '%28').replaceAll(')', '%29');
    lines.push(`- [${label}](${href})`);
  }
  if (files.has('docs/references/references.md')) lines.push('- [References](docs/references/references.md)');
  if (summary.open.length) {
    lines.push('', '## Open questions', '', ...summary.open.map(question => '- ' + question));
  }
  lines.push('', 'Review the documents and remove private references before sharing.', '');
  return lines.join('\n');
}
