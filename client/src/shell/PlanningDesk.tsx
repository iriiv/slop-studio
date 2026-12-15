import { EnginePicker } from '../screens/ProjectPicker';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { engineNames, type Engine, type Project } from '@shared/types';
import { P, api } from '../lib/api';
import { act, employeesOf, useToolChecks, useApp } from '../lib/store';
import { Button } from '../ui/kit';
import { AgentPower } from '../ui/AgentPower';
import { Window } from '../ui/Window';
import './planning.css';

export function BuildSetup({ project, onClose }: { project: Project; onClose: () => void }) {
  const state = useApp(s => s.state)!;
  const advice = useApp(s => s.advice[project.id]);
  const integrations = useApp(s => s.integrations);
  const team = employeesOf(state, project.id);
  const [engine, choose] = useState<Engine>(project.engine);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const base = '/p/' + project.id + '/';
  const ready = state.interviews[project.id]?.status === 'done';
  const mcp = integrations?.find(i => i.id === 'robloxMcp');
  const codex = integrations?.find(i => i.id === 'codex');
  const assistant = project.assistant !== 'local' && state.settings.codexEnabled;
  const connected = assistant && codex?.state === 'ok';
  useToolChecks(assistant || engine !== 'none');
  const configure = async (review: boolean) => {
    setBusy(true);
    const updated = await act(() => api.post<Project>(P(project.id) + '/office', { engine }));
    setBusy(false);
    if (!updated) return;
    useApp.setState(s => s.state ? { state: { ...s.state, projects: s.state.projects.map(p => p.id === updated.id ? updated : p) } } : {});
    if (!review) return onClose();
    let goal = 'Implement the first playable milestone from the game plan. Assign the gameplay code to a developer and the tutorial text to a writer.';
    try { goal = localStorage.getItem('build-goal-' + project.id) || goal; } catch { /* Storage unavailable */ }
    navigate(base + 'tasks?run=team', { state: { goal } });
  };
  return <Window title="Build with Codex" icon="play" onClose={onClose} size="narrow"
    footer={<>
      <Button size="sm" onClick={() => navigate(base + 'export')}>Export ZIP</Button>
      <span className="spacer" />
      {project.engine === 'none' && <Button size="sm" onClick={() => configure(false)}
        disabled={busy || engine === 'none' || !ready}>Save engine</Button>}
      <Button size="sm" variant="carpet" onClick={() => configure(true)}
        disabled={busy || engine === 'none' || !ready || !connected}>Review build tasks</Button>
    </>}>
    <div className="stack assistant-desk">
      <h2>{project.name}</h2>
      {!ready && <Link to={base + 'interview'}>Finish the interview at Reception</Link>}
      <p>{engine === 'roblox' ? 'Choose a safe copy of your place. You will confirm it before any live changes.' : engine === 'godot' ? 'Build a local Godot 4 project with Codex.' : 'Choose an engine for your first playable build.'}</p>
      <h3>1. Game engine</h3>
      {project.engine === 'none' ? <EnginePicker engine={engine} choose={choose} /> : <strong>{engineNames[engine]}</strong>}
      {engine === 'roblox' ? <>
        <p>{mcp?.unsupported ? mcp.detail : 'Open one place in Roblox Studio in Edit mode. Development writes scripts through MCP. Both development and QA launch Play and collect screenshots for your review.'}</p>
        <Link to={base + 'server'}>Roblox MCP · {mcp?.unsupported ? 'Unsupported' : mcp?.state === 'ok' ? 'Connected' : 'Check setup'}</Link>
      </> : engine === 'godot' ? <>
        <p>The editor can stay closed while building. Review the script, import godot/project.godot in Godot 4 and press F5 to play.</p>
        <Link to={base + 'server'}>Godot 4 {integrations?.find(i => i.id === 'godot')?.state === 'ok' ? 'installed' : 'setup'} / MCP {integrations?.find(i => i.id === 'godotMcp')?.state === 'ok' ? 'connected' : 'optional'}</Link>
      </> : engine !== 'none' && <p>Live editor integration is coming later.</p>}
      <h3>2. Connect Codex</h3>
      {project.assistant === 'local' || !state.settings.codexEnabled ? <Link to={base + 'settings'}>Enable Codex in settings →</Link> :
        connected ? <strong>Codex connected</strong> :
          <Link to={base + 'server'}>Open Tools to install or sign in to Codex →</Link>}
      <h3>3. Your team · {team.length}</h3>
      <AgentPower project={project} team={team} advice={advice} />
      <Link to={base + 'team'}>Manage roles and skills</Link>
      <p>Your assistant will propose tasks. Planning and running tasks use tokens. Check the assignments before you start the build.</p>
    </div>
  </Window>;
}
