import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { engineNames, type Engine, type Project } from '@shared/types';
import { P, api } from '../lib/api';
import { act, employeesOf, useApp } from '../lib/store';
import { Button } from '../ui/kit';
import { AgentPower } from '../ui/AgentPower';
import { Window } from '../ui/Window';
import { Icon } from '../ui/PixelArt';
import './planning.css';

export function PlanningDesk({ project, go }: { project: Project; go: (path: string) => void }) {
  const state = useApp(s => s.state)!;
  const interview = state.interviews[project.id];
  const done = interview?.status === 'done';
  const refs = state.references.filter(r => r.projectId === project.id).length;
  const templates = useApp(s => s.meta?.templates);
  const required = templates?.filter(t => t.required) ?? [];
  const approved = required.length > 0 && required.every(t => state.docs[project.id]?.[t.path]?.status === 'approved');
  const idea = project.globalPrompt.trim();
  const office = project.workspace !== 'plan';
  const sections: [string, string, string, boolean][] = [
    ['reception', 'Game idea', idea || 'Describe what the player does.', !!idea],
    ['references', 'References', refs + (refs === 1 ? ' file attached' : ' files attached'), refs > 0],
    ['interview', done ? 'Interview answers' : interview?.status === 'active' ? 'Resume interview' : 'Start interview',
      done ? 'Revisit your decisions.' : 'Choose the core loop, controls, art and scope. Skip any question.', done],
    ['docs', 'Review game plan', approved ? 'All required documents approved.' : 'Read and edit the Markdown files saved on your computer.', approved],
  ];
  return <section className="planning-desk">
    <div>
      <Link to="/"><Icon name="arrowLeft" /> Projects</Link>
      <h1>{project.name}</h1>
      <p>{engineNames[project.engine]} · Saved locally</p>
      {sections.map(([path, label, hint, complete]) => <button key={path} onClick={() => go(path)}
        className={complete ? 'plan-complete' : path === (done ? 'docs' : 'interview') ? 'suggested' : ''}>
        <span><strong>{label}</strong><small>{hint}</small></span>
        {complete ? <Icon name="check" /> : <Icon name="arrowRight" />}
      </button>)}
      <h2>Where do you want to work?</h2>
      <button onClick={() => go('export')}><span><strong>Export plan</strong><small>Get a ZIP and instructions for another agent. No sign-in needed.</small></span><Icon name="folder" /></button>
      <button disabled={!office && !done} onClick={() => go(office ? '' : 'build')}>
        <span><strong>{office ? 'Return to office' : 'Build in the studio'}</strong>
        <small>{office || done ? 'Choose your team and review tasks before spending tokens.' : 'Finish the interview to set up your office.'}</small></span><Icon name="office" />
      </button>
    </div>
  </section>;
}

export function BuildSetup({ project, onClose }: { project: Project; onClose: () => void }) {
  const state = useApp(s => s.state)!;
  const advice = useApp(s => s.advice[project.id]);
  const integrations = useApp(s => s.integrations);
  const team = employeesOf(state, project.id);
  const setup = project.workspace !== 'office' || project.engine === 'none';
  const [engine, choose] = useState<Engine>(project.engine);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const base = '/p/' + project.id + '/';
  const ready = state.interviews[project.id]?.status === 'done';
  const enter = async () => {
    setBusy(true);
    const updated = await act(() => api.post<Project>(P(project.id) + '/office', { engine }));
    setBusy(false);
    if (updated) {
      useApp.setState(s => s.state ? { state: { ...s.state, projects: s.state.projects.map(p => p.id === updated.id ? updated : p) } } : {});
      onClose();
    }
  };
  const run = async () => {
    setBusy(true);
    if (project.stage === 'preproduction') {
      const moved = await act(() => api.post(P(project.id) + '/stage', { force: false }));
      if (!moved) { setBusy(false); return; }
    }
    let goal = 'Implement the first playable milestone from the game plan. Assign the core gameplay code to a developer and list checks for the first playtest.';
    try { goal = localStorage.getItem('build-goal-' + project.id) || goal; } catch { /* Storage unavailable */ }
    navigate(base + 'tasks?run=team', { state: { goal } });
  };
  const mcp = integrations?.find(i => i.id === 'robloxMcp');
  return <Window title={setup ? 'Set up your office' : 'Build with Codex'} icon="play" onClose={onClose} size="narrow"
    footer={<>
      <Button onClick={() => navigate(base + 'export')}>Export plan</Button>
      <span className="spacer" />
      {setup ? <Button variant="carpet" onClick={enter} disabled={busy || engine === 'none' || !ready}>Enter office</Button>
        : <Button variant="carpet" onClick={run} disabled={busy || !team.length || !state.settings.codexEnabled || !ready}>Review build tasks</Button>}
    </>}>
    <div className="stack">
      <h2>{project.name}</h2>
      {!ready && <Link to={base + 'interview'}>Finish the interview first</Link>}
      {project.engine === 'none' ? <label className="field">Choose a target engine
        <select className="input" value={engine} onChange={e => choose(e.target.value as Engine)}>
          {Object.entries(engineNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label> : <strong>{engineNames[engine]}</strong>}
      {engine === 'roblox' ? <>
        <p>Roblox skills guide the team. Studio MCP checks the connection. Import reviewed code into Studio yourself.</p>
        <Link to={base + 'server'}>Roblox MCP · {mcp?.state === 'ok' ? 'Connected' : 'Check setup'}</Link>
      </> : engine !== 'none' && <p>Codex can draft source files for this engine. Live editor integration is coming later.</p>}
      {setup ? <p>The office opens with your Boss and team controls. Opening it saves the engine choice. No tasks start yet.</p> : <>
        <h3>Team · {team.length} hired</h3>
        <AgentPower project={project} team={team} advice={advice} />
        <Link to={base + 'team'}>Choose roles and hire a gameplay developer</Link>
        <Link to={base + 'docs'}>Review and approve the required documents</Link>
        <Link to={base + 'settings'}>Codex · {state.settings.codexEnabled ? 'Enabled' : 'Enable in Settings'}</Link>
        <p>The Boss proposes assignments. Review agents, models and tasks before running them. Planning and running with Codex use tokens.</p>
      </>}
    </div>
  </Window>;
}
