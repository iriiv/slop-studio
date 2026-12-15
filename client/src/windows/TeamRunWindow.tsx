import { ArtOffer } from './ArtOffer';
import { confirmStudio } from '../lib/studioRun';
import { useContext, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { modelRoute, taskRoute, type ModelRoute } from '@shared/models';
import { roleById } from '@shared/roles';
import type { Project, SuggestedTask, Task } from '@shared/types';
import { P, api } from '../lib/api';
import { TASK_KIND_LABEL } from '../lib/format';
import { act, employeesOf, tasksOf, useApp } from '../lib/store';
import { Button, Portrait } from '../ui/kit';
import { ModelBadge } from '../ui/ModelBadge';
import { Window, WindowBack, useBeforeShortcut } from '../ui/Window';
import '../styles/team-run.css';

type Plan = { route: ModelRoute; suggestions: SuggestedTask[] };
type Work = SuggestedTask & { taskId?: string };

export function TeamRunWindow({ project, onClose }: { project: Project; onClose: () => void }) {
  const state = useApp(s => s.state)!;
  const { settings } = state;
  const navigate = useNavigate();
  const back = useContext(WindowBack) ?? onClose;
  const { state: fromChat } = useLocation();
  const goalKey = 'build-goal-' + project.id;
  const [goal, setGoal] = useState<string>(() => {
    try { return fromChat?.goal || localStorage.getItem(goalKey) || ''; }
    catch { return fromChat?.goal || ''; }
  });
  const proposalKey = 'build-proposal-' + project.id;
  const [saved] = useState(() => {
    try {
      const data = JSON.parse(localStorage.getItem(proposalKey) || 'null');
      if (data?.goal === goal && Array.isArray(data.plan?.suggestions) && Array.isArray(data.checked)) {
        return data as { plan: Plan; checked: string[] };
      }
    } catch { /* A new proposal is always available. */ }
    return undefined;
  });
  const [plan, setPlan] = useState<Plan | undefined>(saved?.plan);
  const [checked, setChecked] = useState<string[]>(saved?.checked ?? []);
  useEffect(() => {
    if (!plan) return;
    try {
      localStorage.setItem(goalKey, goal);
      localStorage.setItem(proposalKey, JSON.stringify({ goal, plan, checked }));
    } catch { /* Keep the preview in memory. */ }
  }, [goalKey, goal, proposalKey, plan, checked]);
  const clearProposal = () => {
    try { localStorage.removeItem(proposalKey); } catch { /* No persistent storage. */ }
    setPlan(undefined);
  };
  const [busy, setBusy] = useState<'plan' | 'run'>();
  const team = employeesOf(state, project.id).filter(person => person.status !== 'error');
  const canPlan = team.some(e => roleById(e.roleId)?.takes.some(k => k !== 'doc' && k !== 'review'));
  const studio = '/p/' + project.id;
  const base = P(project.id) + '/tasks';
  const route = modelRoute(settings, project, 'orchestrator');
  const backlog = tasksOf(state, project.id).flatMap<Work>(({ imageKind, status, kind, id, assigneeId, title, description }) =>
    !imageKind && status === 'backlog' && assigneeId && kind !== 'doc' && kind !== 'review' && team.some(e => e.id === assigneeId)
      ? [{ taskId: id, title, kind, assigneeId, description }] : []);
  const rows = (work: Work[]) => work.map((item, i) => {
    const person = team.find(e => e.id === item.assigneeId);
    const key = item.taskId ?? 'proposal-' + i;
    const model = taskRoute(settings, project, item, person?.roleId);
    return { item, key, person, model };
  });
  const proposed = rows(plan?.suggestions ?? []);
  const existing = rows(backlog);
  const selected = [...proposed, ...existing].filter(row => checked.includes(row.key));
  const enabled = settings.codexEnabled && project.assistant !== 'local';
  const leaving = (proceed: () => void) => {
    if (!busy) proceed();
  };
  useBeforeShortcut(leaving);

  const propose = async () => {
    if (busy || !goal.trim() || !enabled || !canPlan) return;
    setBusy('plan');
    const result = await act(() => api.post<Plan>(base + '/plan', { goal: goal.trim() }));
    if (result) {
      setPlan(result);
      setChecked(prev => [...prev.filter(id => !id.startsWith('proposal-')), ...result.suggestions.map((_, i) => 'proposal-' + i)]);
    }
    setBusy(undefined);
  };

  const dispatch = async () => {
    if (!enabled || busy || !selected.length || selected.length > 25) return;
    setBusy('run');
    const items = selected.map(({ item, model }) => ({ ...item, tier: model.tier, model: model.model }));
    const session = await act(() => confirmStudio(project, items));
    if (!session) { setBusy(undefined); return; }
    const result = await act(() => api.post<{ tasks: Task[] }>(base + '/dispatch', { useCodex: true, items, ...session }), 'Codex tasks queued');
    setBusy(undefined);
    if (result) {
      clearProposal();
      navigate(studio, { replace: true });
    }
  };

  const choices = (entries: typeof proposed) => entries.map(({ item, key, model, person }) => (
    <label key={key} className="assignment">
      <input type="checkbox" checked={checked.includes(key)} disabled={!!busy || !enabled}
        onChange={e => setChecked(e.target.checked ? [...checked, key] : checked.filter(k => k !== key))} />
      <span>
        <strong>{item.title}</strong>
        {item.description && <span className="assignment-notes">{item.description}</span>}
        <span className="row">
          {person ? <><Portrait employee={person} size={30} />{person.name} · {roleById(person.roleId)?.title}</> : 'Team member unavailable'}
          <span className="soft">{TASK_KIND_LABEL[item.kind]}</span>
          <ModelBadge route={model} />{model.model || 'Codex default'}
        </span>
      </span>
    </label>
  ));

  return (
    <Window title="Run team" icon="team" size="narrow" onClose={() => leaving(onClose)} onBack={() => leaving(back)}
      footer={<>
        <span className="soft" role="status">{selected.length} selected · {route.tokenMax ? 'Token Max' : 'Uses tokens'}</span>
        <span className="spacer" />
        <Button size="sm" variant="carpet" icon="play"
          disabled={!enabled || !!busy || !selected.length || selected.length > 25 || selected.some(row => !row.person)}
          onClick={dispatch}>{busy === 'run' ? 'Queuing…' : project.workspace === 'office' ? 'Start build with Codex' : 'Run selected with Codex'}</Button>
      </>}>
      <div className="team-run stack">
        {!enabled ? <p><Link to={studio + '/settings'}>Enable Codex</Link> to plan and run a team assignment.</p> : <>
          <div className="row">
            <h3>Studio Assistant</h3>
            <ModelBadge route={route} />{route.model || 'Codex default'}
          </div>
          <ArtOffer project={project} stage={tasksOf(state, project.id).some(t => t.kind === 'dev' && t.finishedAt) ? 'update' : 'build'} />
          {!canPlan ? <p><Link to={studio + '/team'}>Hire specialists</Link> to work on this goal.</p> :
            <form className="stack" onSubmit={e => { e.preventDefault(); void propose(); }}>
              <label className="field">
                <span className="field__label">What should your team work on?</span>
                <span className="px px--sunken">
                  <textarea className="input" value={goal} maxLength={4000} rows={3}
                    placeholder="Draft a movement system and a QA checklist for the first level."
                    onChange={e => {
                      setGoal(e.target.value);
                      try { localStorage.setItem(goalKey, e.target.value); } catch { /* Storage unavailable */ }
                    }} disabled={!!busy || !!plan} />
                </span>
              </label>
              <div className="row">
                {plan ? <Button size="sm" disabled={!!busy} onClick={() => {
                  clearProposal();
                  setChecked(prev => prev.filter(key => !key.startsWith('proposal-')));
                }}>Revise goal</Button> :
                  <Button type="submit" size="sm" icon="team" disabled={!!busy || !goal.trim()}>
                    {busy === 'plan' ? 'Planning…' : 'Plan with Codex'}
                  </Button>}
                <span className="soft">{plan ? 'Planned with ' + (plan.route.model || 'Codex default') : 'Uses tokens for a preview. No tasks start yet.'}</span>
              </div>
              {!plan && <p className="soft">Planning sends your goal and available roles{settings.codexProjectContext ? ', plus your game brief, interview, team and reference notes' : ''}.</p>}
            </form>}
          {plan && <section><h3>Proposed tasks</h3>{choices(proposed)}</section>}
          {!!existing.length && <section><h3>Assigned backlog</h3>{choices(existing)}</section>}
          {!plan && !existing.length && <p className="soft">Already have a plan? Assign a new task in <Link to={studio + '/tasks'}>Tasks</Link> to run it here. Start document drafts and reviews from Documents.</p>}
          {selected.length > 25 && <p role="alert">Select up to 25 tasks per run.</p>}
          {(!!plan || !!existing.length) && <p className="soft">Each selected task uses tokens and sends the assignment, profile, skills, game brief, interview, team and attached image notes to Codex. {project.engine === 'roblox' ? 'Open one place in Roblox Studio in Edit mode. Choose one development or QA task at a time. Review screenshots before continuing. Other tasks produce drafts.' : project.workspace === 'office' ? 'Development starts from the current interview. With project context enabled, Codex also receives approved design excerpts. Documents stay editable unless you approve them. Review source files in docs/worknotes before importing them.' : 'Results are Markdown drafts. Your game stays unchanged.'}</p>}
        </>}
      </div>
    </Window>
  );
}
