import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { currentPlanStage, planItems, type GamePlan, type PlanChange } from '@shared/gamePlan';
import { ROADMAP } from '@shared/stages';
import type { Project } from '@shared/types';
import { api, P } from '../lib/api';
import { act, useApp } from '../lib/store';
import { Icon } from '../ui/PixelArt';
import { Button } from '../ui/kit';
import { Window } from '../ui/Window';
import './game-plan.css';

const tools: Record<string, string> = {
  reception: 'Game idea', interview: 'Interview', references: 'References', roadmap: 'Game brief',
  team: 'Team', build: 'Build setup', tasks: 'Tasks', gallery: 'Reviews', 'team/qa': 'QA team',
  artwork: 'Store art', docs: 'Documents', export: 'Export',
};

function PlanCheck({ title, done, save }: {
  title: string; done: boolean; save: (checked: boolean) => Promise<GamePlan | undefined>;
}) {
  // The server batches state events. Give immediate feedback until the next snapshot arrives.
  const [checked, setChecked] = useState(done);
  useEffect(() => setChecked(done), [done]);
  return <input type="checkbox" checked={checked} aria-label={title} onChange={async event => {
    const value = event.target.checked;
    setChecked(value);
    if (!await save(value)) setChecked(done);
  }} />;
}

export function GamePlanWindow({ project, onClose }: { project: Project; onClose: () => void }) {
  const current = currentPlanStage(project);
  const [params, setParams] = useSearchParams();
  const stage = ROADMAP.find(s => s.id === params.get('stage'))?.id ?? current;
  const idea = useApp(s => s.state?.interviews[project.id]?.answers.find(a => a.questionId === 'core-0')?.text.trim()) || project.globalPrompt;
  const [draft, setDraft] = useState('');
  const [adding, setAdding] = useState(false);
  const items = planItems(project, stage);
  const completed = items.filter(item => item.done).length;
  const next = items.find(item => !item.done);
  const base = '/p/' + project.id + '/';
  const change = (body: PlanChange) => act(() => api.patch<GamePlan>(P(project.id) + '/plan', body));
  const add = async () => {
    if (!draft.trim() || adding) return;
    setAdding(true);
    if (await change({ action: 'add', stage, title: draft })) setDraft('');
    setAdding(false);
  };

  return <Window title="Game plan" icon="checklist" onClose={onClose}>
    <div className="game-plan">
      <header>
        <div><h2>{project.name}</h2>{idea && <p>{idea}</p>}</div>
        <Link to={base + 'roadmap'}>Game brief <Icon name="arrowRight" px={1.5} /></Link>
      </header>
      <nav aria-label="Plan stages">
        {ROADMAP.map(({ id, title }) => (
          <button type="button" key={id} aria-pressed={id === stage} aria-current={id === current ? 'step' : undefined}
            onClick={() => setParams({ stage: id }, { replace: true })}>
            {id === current && <span>Current</span>}{title}
          </button>
        ))}
      </nav>
      <section className="plan-paper" aria-label="Checklist">
        <div className="plan-progress">
          <h3>{next ? 'Next steps' : 'Checklist complete'}</h3>
          <progress aria-label="Checklist progress" value={completed} max={items.length} />
          <strong aria-live="polite">{completed} / {items.length}</strong>
        </div>
        <ul>
          {items.map(item => (
            <li key={item.id} className={item.done ? 'is-checked' : item === next ? 'is-next' : undefined}>
              <label>
                <PlanCheck title={item.title} done={item.done} save={done => change({ action: 'check', id: item.id, done })} />
                <span><strong>{item.title}</strong>{'hint' in item && <small>{item.hint}</small>}</span>
              </label>
              {'path' in item
                ? <Link to={base + item.path} aria-label={'Open tool for ' + item.title}>
                    <span>{tools[item.path.split('?')[0]]}</span><Icon name="arrowRight" px={1.5} />
                  </Link>
                : <Button icon="trash" aria-label={'Remove ' + item.title} onClick={() => change({ action: 'remove', id: item.id })} />}
            </li>
          ))}
        </ul>
        <form onSubmit={event => { event.preventDefault(); void add(); }}>
          <input className="input" aria-label="New checklist item" placeholder="Add a step…" value={draft}
            maxLength={160} onChange={event => setDraft(event.target.value)} disabled={adding} />
          <Button type="submit" variant="carpet" icon="plus" disabled={adding || !draft.trim()}>Add</Button>
        </form>
      </section>
    </div>
  </Window>;
}
