import { useEffect, useState } from 'react';
import { roadmapIndex } from '@shared/stages';
import { missingEssentials } from '@shared/interview';
import { gameIdea } from '@shared/idea';
import type { Project } from '@shared/types';
import { useApp } from '../lib/store';
import { Icon } from '../ui/PixelArt';

export function ProjectChecklist({ project, go }: { project: Project; go: (path: string) => void }) {
  const [compact] = useState(() => matchMedia('(max-width: 1100px), (max-aspect-ratio: 3/2)'));
  const [collapsed, setCollapsed] = useState(compact.matches);
  useEffect(() => {
    const resize = () => setCollapsed(compact.matches);
    compact.addEventListener('change', resize);
    return () => compact.removeEventListener('change', resize);
  }, [compact]);
  const state = useApp(s => s.state)!;
  const iv = state.interviews[project.id];
  const idea = gameIdea(project, iv);
  const done = iv?.status === 'done' && missingEssentials(iv, idea).length === 0;
  const draft = iv?.status === 'done' && !done;
  const refs = state.references.filter(r => r.projectId === project.id).length;
  const stage = roadmapIndex(project.stage);
  const steps = [
    { title: 'Game idea', done: !!idea, path: 'reception' },
    { title: 'References · ' + refs, done: refs > 0, path: 'references' },
    { title: done ? 'Review answers' : draft ? 'Review draft' : iv?.status === 'active' ? 'Resume interview' : 'Interview', done, path: 'interview' },
  ];
  return <nav className="project-todo" aria-label="Game roadmap">
    <button className="todo-heading" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
      {done ? 'Plan ready' : draft ? 'Draft saved' : 'Game plan'}<b>{done ? '✓' : ''}</b>
      <span aria-hidden="true">{collapsed ? '+' : '−'}</span>
    </button>
    {!collapsed && <>
      {steps.map(step => <button key={step.path} onClick={() => go(step.path)}
        className={step.done ? 'done' : step.path === 'interview' ? 'next' : ''}>
        <i aria-hidden="true">{step.done && <Icon name="check" px={1.2} />}</i>{step.title}
      </button>)}
      <button onClick={() => go('plan')}>Full checklist ↗</button>
      <button onClick={() => go('export')}>Export ZIP ↗</button>
      {done && project.assistant !== 'local' && <button className="next" onClick={() => go('build')}>Build with Codex →</button>}
      {project.workspace !== 'plan' && <>
        <button className="todo-heading" onClick={() => go('roadmap')}>Production ↗</button>
        {['Development', 'Testing', 'Release'].map((name, i) =>
          <button key={name} onClick={() => go(['tasks', 'team/qa', 'docs?file=docs/14-store-listing.md'][i]!)}
            className={stage > i + 2 ? 'done' : stage === i + 2 ? 'next' : ''}>
            <i aria-hidden="true">{stage > i + 2 ? <Icon name="check" px={1.2} /> : stage === i + 2 ? '•' : ''}</i>{name}
          </button>)}
      </>}
    </>}
  </nav>;
}
