import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import type { Engine, ProjectAssistant } from '@shared/types';
import { refreshIntegrations, useApp } from '../lib/store';
import { Button } from '../ui/kit';
import { SettingsPanel } from './SettingsPanel';
import './project-picker.css';

const symbols = {
  local: <><path fill="#f3d998" d="M3 3h14v2h3v16H3z"/><path fill="#54406b" d="M6 7h10v2H6zm0 4h12v2H6zm0 4h8v2H6z"/></>,
  codex: <><path fill="#8fead6" d="M2 4h20v16H2z"/><path fill="#18283b" d="M4 7h16v11H4z"/><path fill="#9fffd5" d="M6 9h2v2h2v2H8v2H6v-2h2v-2H6zm5 5h6v2h-6z"/></>,
  claude: <g fill="#ff9562">{Array.from({ length: 10 }, (_, i) => <path key={i} transform={'rotate(' + i*36 + ' 12 12)'} d="M11 2h2l1 11h-4z"/>)}</g>,
  gemini: <path fill="#96a9ff" d="M11 1h2v5h2v2h2v2h6v4h-6v2h-2v2h-2v5h-2v-5H9v-2H7v-2H1v-4h6V8h2V6h2z"/>,
  none: <><path fill="#c98636" d="M1 4h9v2h12v14H1z"/><path fill="#fff5ce" d="M4 8h16v8H4z"/><path fill="#ffd46a" d="M1 11h22v9H1z"/></>,
  roblox: <path fill="#76baff" fillRule="evenodd" d="M5 1l18 4-4 18L1 19zM10 9l5 1-1 5-5-1z"/>,
  unity: <path fill="#f4efff" d="M11 1v5L6 9l6 3 6-3-5-3V1l9 6v10l-4-2v-4l-5 3v6l4-3 4 2-9 5-9-5 4-2 4 3v-6l-5-3v4l-4 2V7z"/>,
  unreal: <><circle cx="12" cy="12" r="10" stroke="#f4efff" fill="none"/><path fill="#f4efff" d="M4 11l6-6v11h4V8l4-2v10h2l-4 3h-2v-1l-5 1-3-3v-6z"/></>,
  godot: <><path fill="#78c6ff" d="M3 7l4-4 2 3h6l2-3 4 4-1 3h2v8l-5 3H7l-5-3v-8h2z"/><path fill="#19243a" d="M6 10h3v4H6zm9 0h3v4h-3z"/><path stroke="white" fill="none" d="M2 16h6v2h8v-2h6"/></>,
};

function Pick({ id, label, active, choose }: { id: keyof typeof symbols; label: string; active?: boolean; choose?: () => void }) {
  return <button type="button" className="project-pick" aria-pressed={!!active} onClick={choose} disabled={!choose}>
    <svg viewBox="0 0 24 24" width="32" height="32" shapeRendering="crispEdges" aria-hidden="true">{symbols[id]}</svg>
    <strong>{label}</strong>
    {!choose && <small>Coming soon</small>}
  </button>;
}

export function EnginePicker({ engine, choose }: { engine: Engine; choose: (value: Engine) => void }) {
  return <div className="project-picks" role="group" aria-label="Game engine">
    <Pick id="none" label="No engine" active={engine === 'none'} choose={() => choose('none')} />
    <Pick id="roblox" label="Roblox" active={engine === 'roblox'} choose={() => choose('roblox')} />
    <Pick id="unity" label="Unity" /><Pick id="unreal" label="Unreal Engine" /><Pick id="godot" label="Godot" />
  </div>;
}

export function ProjectPicker({ assistant, select, engine, choose }: {
  assistant: ProjectAssistant; select: (value: ProjectAssistant) => void;
  engine: Engine; choose: (value: Engine) => void;
}) {
  const checks = useApp(s => s.integrations);
  const allow = useApp(s => s.state!.settings.codexEnabled);
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const ai = checks?.find(i => i.id === 'codex');
  const studio = checks?.find(i => i.id === 'studio');
  const mcp = checks?.find(i => i.id === 'robloxMcp');
  const refresh = async () => {
    setBusy(true);
    try { await refreshIntegrations(true); } finally { setBusy(false); }
  };
  useEffect(() => {
    if (assistant === 'codex' || engine === 'roblox') void refresh();
  }, [assistant, engine]);
  const check = (label: string, ready: boolean, message: string) =>
    <span className="setup-check" data-ready={ready && !busy}>{label} · {busy || !checks ? 'Checking…' : message}</span>;
  return <>
    <section className="setup-picker">
      <h2>AI assistant</h2>
      <div className="project-picks" role="group" aria-label="AI assistant">
        <Pick id="local" label="No AI" active={assistant === 'local'} choose={() => select('local')} />
        <Pick id="codex" label="Codex" active={assistant === 'codex'} choose={() => select('codex')} />
        <Pick id="claude" label="Claude Code" /><Pick id="gemini" label="Gemini CLI" />
      </div>
      {assistant === 'local' ? <p>Answer preset questions locally. No AI requests or tokens.</p> : <>
        <p>Reception can share interview answers with Codex for up to four follow-ups. You can turn this off before answering.</p>
        <div className="row">
          {check('Codex', allow && ai?.state === 'ok', !allow ? 'Disabled' : ai?.state === 'ok' ? 'Signed in' : ai?.state === 'missing' ? 'Install CLI' : 'Sign in required')}
          <Button variant="ghost" onClick={() => dialog.current?.showModal()}>Codex settings</Button>
        </div></>}
    </section>
    <section className="setup-picker">
      <h2>Game engine</h2>
      <EnginePicker engine={engine} choose={choose} />
      {engine === 'none' ? <p>No engine or MCP connection. Export a ZIP with your plan, prompts and agent profiles for any coding assistant.</p> :
        <>
          <div className="row" aria-live="polite">
            {check('Roblox Studio', !!studio?.running || mcp?.state === 'ok', studio?.running || mcp?.state === 'ok' ? 'Running' : studio?.state === 'missing' ? 'Not installed' : studio?.running === false ? 'Closed' : 'Unknown')}
            {check('Studio MCP', mcp?.state === 'ok', mcp?.state === 'ok' ? 'Connected' : 'Check setup')}
          </div>
          <p>Plan now, connect later. To build, select Codex, open a place in Studio and connect Roblox MCP to Codex.</p>
        </>}
      {(engine === 'roblox' || assistant === 'codex') && <Button variant="ghost" disabled={busy} onClick={refresh}>Refresh status</Button>}
    </section>
    {createPortal(<dialog ref={dialog} className="setup-dialog newpage" aria-label="Codex settings" onSubmit={event => event.stopPropagation()} onClose={() => void refresh()}>
      <header className="row"><h2>Studio settings</h2><span className="spacer" /><Button onClick={() => dialog.current?.close()}>Back to project</Button></header>
      <SettingsPanel embedded />
    </dialog>, document.body)}
  </>;
}
