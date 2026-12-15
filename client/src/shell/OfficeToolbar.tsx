import { nextStudioStep } from '../lib/nextStudioStep';
import { useState } from 'react';
import { modelRoute, type ModelGroup } from '@shared/models';
import { OfficeTour, offerTour } from './OfficeTour';
import type { Project } from '@shared/types';
import { useApp } from '../lib/store';
import { modelDescription } from '../ui/ModelBadge';
import './toolbar.css';

const buttons: { path: string; label: string; group?: ModelGroup }[] = [
  { path: 'interview', label: 'Reception', group: 'interview' },
  { path: 'reception', label: 'Game idea' },
  { path: 'docs', label: 'Documents' },
  { path: 'team/content', label: 'Writing', group: 'content' },
  { path: 'tasks', label: 'Tasks' },
  { path: 'references', label: 'References' },
  { path: 'server', label: 'Tools' },
  { path: 'tour', label: 'Tutorial' },
];

export function OfficeToolbar({ project, go }: { project: Project; go: (path: string) => void }) {
  const intake = useApp(s => project.workspace === 'plan' && !project.starterTeamAdded && s.state!.interviews[project.id]?.status !== 'done');
  const [tour, setTour] = useState<'offer' | 'manual' | null>(() =>
    offerTour(!intake) ? 'offer' : null);
  const state = useApp(s => s.state)!;
  const settings = state.settings;
  const step = nextStudioStep(project, state);
  const running = useApp(s => s.state!.tasks.filter(t => t.projectId === project.id &&
    (t.status === 'queued' || t.status === 'running')).length);
  return (
    <>
      <nav className="office-dock" aria-label="Studio shortcuts">
        {buttons.filter(b => !intake || !['docs', 'team/content', 'tasks'].includes(b.path)).map(({ path, label, group }) => {
          const model = project.assistant !== 'local' && settings.codexEnabled && group ? modelDescription(modelRoute(settings, project, group)) : undefined;
          const count = path === 'tasks' && running > 0 ? running : null;
          const hint = count ? count + ' tasks queued or running' : model;
          return (
            <button type="button" key={path} onClick={() => path === 'tour' ? setTour('manual') : go(path)}
              aria-label={label} aria-description={hint} title={hint}
              aria-haspopup={path === 'tour' || path === 'references' ? 'dialog' : undefined}>
              {label}{count && <sup>{count}</sup>}
            </button>
          );
        })}
      </nav>
      {!intake && step && <button className="studio-next" type="button" onClick={() => go(step.path)}>
        <span aria-hidden="true">▶</span> {step.label}
      </button>}
      {tour && <OfficeTour team={!intake} offer={tour === 'offer'} start={() => go('interview')} onClose={() => setTour(null)} />}
    </>
  );
}
