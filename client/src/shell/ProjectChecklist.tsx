import { useEffect, useState } from 'react';
import type { DocInfo, Project } from '@shared/types';
import { roadmapIndex } from '@shared/stages';
import { api, P } from '../lib/api';
import { useApp } from '../lib/store';
import { Icon } from '../ui/PixelArt';

const labels: Record<string, string> = {
  'docs/00-vision.md': 'Game vision',
  'docs/01-gdd.md': 'Game design',
  'docs/02-mechanics.md': 'Mechanics',
  'docs/06-art-bible.md': 'Art direction',
  'docs/11-technical-spec.md': 'Technical design',
  'docs/12-qa-plan.md': 'Test plan',
  'docs/15-roadmap.md': 'Build plan',
};

export function ProjectChecklist({ project, go }: { project: Project; go: (path: string) => void }) {
  const [collapsed, setCollapsed] = useState(false);
  const [docs, setDocs] = useState<DocInfo[] | null>(null);
  const interview = useApp(s => s.state!.interviews[project.id]?.status);
  const revision = useApp(s => JSON.stringify(s.state!.docs[project.id] ?? {}));
  useEffect(() => {
    let current = true;
    api.get<DocInfo[]>(P(project.id) + '/docs').then(list => {
      if (current) setDocs(list.filter(d => d.required));
    }).catch(() => { if (current) setDocs(null); });
    return () => { current = false; };
  }, [project.id, revision]);

  const steps = [
    { title: 'Interview', done: interview === 'done', path: 'interview', hint: 'Finish the interview' },
    ...(docs?.length ? docs.map(d => ({
      title: labels[d.path] ?? d.title, done: d.status === 'approved',
      path: 'docs?file=' + encodeURIComponent(d.path),
      hint: d.status === 'approved' ? 'Approved · Open document' : d.status === 'empty' ? 'Write a draft' : 'Review and approve',
    })) : [{ title: 'Design documents', done: false, path: 'docs', hint: 'Open documents' }]),
  ];
  const count = steps.filter(s => s.done).length;
  const ready = count === steps.length;
  const stage = roadmapIndex(project.stage);
  return <nav className="project-todo" aria-label="Project checklist">
    <button className="todo-heading" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
      {ready ? 'Prep complete' : 'Preparation'} <b>{docs?.length ? count + '/' + steps.length : '…'}</b>
      <span aria-hidden="true">{collapsed ? '+' : '−'}</span>
    </button>
    {!collapsed && <>
      {steps.map((step, i) => <button key={step.path} title={step.hint} onClick={() => go(step.path)}
        aria-label={step.title + ' · ' + step.hint}
        className={step.done ? 'done' : i === steps.findIndex(s => !s.done) ? 'next' : ''}>
        <i aria-hidden="true">{step.done && <Icon name="check" px={1.2} />}</i>{step.title}
      </button>)}
      <button className="next" onClick={() => go('build')}>{stage < 2 ? 'Build setup' : 'Build with Codex'} →</button>
      <button className="todo-heading" onClick={() => go('roadmap')}>Production ↗</button>
      {['Development', 'Testing', 'Release'].map((name, i) =>
        <button key={name} onClick={() => go(['tasks', 'team/qa', 'docs?file=docs/14-store-listing.md'][i]!)}
          className={stage > i + 2 ? 'done' : stage === i + 2 ? 'next' : ''}>
          <i aria-hidden="true">{stage > i + 2 ? <Icon name="check" px={1.2} /> : stage === i + 2 ? '•' : ''}</i>{name}
        </button>)}
    </>}
  </nav>;
}
