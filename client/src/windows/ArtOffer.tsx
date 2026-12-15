import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { Project, Task } from '@shared/types';
import { API_BASE, api, P } from '../lib/api';
import { act, useApp } from '../lib/store';
import { Button } from '../ui/kit';
import './art-offer.css';

const kinds = [
  ['concept', 'Concept art', 'A floating market at dusk, painted in warm colors'],
  ['icon', 'Game icon', 'A bold, square game icon with one clear focal point'],
  ['texture', 'Texture', 'Seamless mossy stone tiles for a dungeon floor'],
  ['sprite', 'Sprite', 'A small pixel-art courier with a yellow backpack'],
] as const;

export function ArtOffer({ project, stage, brief = '' }: {
  project: Project; stage: 'build' | 'gallery' | 'update' | 'brief'; brief?: string;
}) {
  const state = useApp(s => s.state)!;
  const navigate = useNavigate();
  const [open, setOpen] = useState(stage === 'brief' && !!brief);
  const [skipped, setSkipped] = useState(false);
  const [kind, select] = useState<NonNullable<Task['imageKind']>>('concept');
  const [direction, setDirection] = useState(brief.slice(0, 2000));
  const [busy, setBusy] = useState(false);
  const [requested, setRequested] = useState<Task>();
  if (!state.settings.codexEnabled || project.assistant === 'local') return null;
  const context = state.settings.codexProjectContext !== false;
  const tasks = state.tasks.filter(t => t.projectId === project.id && t.imageKind);
  const task = tasks.find(t => t.id === requested?.id) ?? requested ??
    tasks.find(t => t.status === 'running' || t.status === 'queued');
  const item = task && state.gallery?.find(i => i.projectId === project.id && i.taskId === task.id);
  const running = task && ['queued', 'running'].includes(task.status);
  const hasArtist = state.employees.some(e => e.projectId === project.id && e.roleId === 'artist-2d');
  const base = P(project.id);
  const generate = async () => {
    setBusy(true);
    const result = await act(() => api.post<Task>(base + '/generate-art', { kind, direction, confirm: true }));
    setBusy(false);
    if (result) { setRequested(result); setOpen(false); }
  };
  if (skipped && !running) return <div><Button variant="ghost" icon="image" onClick={() => { setSkipped(false); setOpen(true); }}>Ask the art team</Button></div>;
  return <section className="art-offer" aria-label="Art team">
    {running || busy ? <div role="status" className="row">
      <strong>{task?.status === 'queued' ? 'Waiting for the artist…' : 'Creating your image…'}</strong>
      {task && <Button variant="ghost" onClick={() => navigate('/p/' + project.id + '/tasks', { state: { openTask: task.id } })}>View task</Button>}
    </div> : item ? <>
      <img className="art-offer-preview" src={API_BASE + base + '/gallery/' + item.id + '/media/' + item.media[0].id} alt={item.title} />
      <div className="row">
        <Button variant="carpet" icon="image" onClick={() => navigate('/p/' + project.id + '/gallery?item=' + item.id)}>View in Gallery</Button>
        <Button variant="ghost" onClick={() => { setRequested(undefined); setOpen(true); }}>New image</Button>
      </div>
    </> : <>
      {task?.status === 'failed' && <p role="alert">{task.summary}</p>}
      <strong>{stage === 'build' ? 'Want the art team to explore the look before you build?' :
        stage === 'update' ? 'Would you like fresh artwork for this version?' :
        stage === 'brief' ? 'Turn this brief into an image?' : 'Create an image with the art team'}</strong>
      {!open ? <div className="row">
        <Button icon="image" onClick={() => setOpen(true)}>{stage === 'gallery' ? 'Choose artwork' : 'Yes, choose artwork'}</Button>
        {stage !== 'gallery' && <Button variant="ghost" onClick={() => setSkipped(true)}>Not now</Button>}
      </div> : <>
        <div className="row" role="group" aria-label="Image type">
          {kinds.map(([id, label]) => <Button key={id} size="sm" variant={kind === id ? 'carpet' : 'default'}
            aria-pressed={kind === id} onClick={() => select(id)}>{label}</Button>)}
        </div>
        <textarea className="input" rows={3} value={direction} maxLength={2000}
          aria-label="Art direction" placeholder={kinds.find(k => k[0] === kind)![2]} onChange={e => setDirection(e.target.value)} />
        <p className="soft fine">{!hasArtist && 'A 2D artist will join your team. '}
          {context ? 'Leave this blank to follow your game brief, interview and art direction.' : 'Describe the image. Project context is off.'}
          {' '}This uses your Codex image allowance. You review it in Gallery before use.</p>
        <div className="row">
          <Button icon="image" variant="carpet" disabled={!context && !direction.trim()} onClick={generate}>Generate image</Button>
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
        </div>
      </>}
    </>}
  </section>;
}
