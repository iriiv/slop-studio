import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import type { Engine, ProjectAssistant } from '@shared/types';
import { refreshIntegrations, useApp } from '../lib/store';
import { BrandIcon, type Brand } from '../ui/BrandIcon';
import { Button } from '../ui/kit';
import { SettingsPanel } from './SettingsPanel';
import './project-picker.css';

function Pick({ id, label, active, choose }: { id: Brand; label: string; active?: boolean; choose?: () => void }) {
  return <button type="button" className="project-pick" aria-pressed={!!active} onClick={choose} disabled={!choose}>
    <BrandIcon id={id} size={32} />
    <strong>{label}</strong>
    {!choose && <small>Coming soon</small>}
  </button>;
}

export function EnginePicker({ engine, choose }: { engine: Engine; choose: (value: Engine) => void }) {
  return <div className="project-picks" role="group" aria-label="Game engine">
    <Pick id="none" label="No engine" active={engine === 'none'} choose={() => choose('none')} />
    <Pick id="roblox" label="Roblox" active={engine === 'roblox'} choose={() => choose('roblox')} />
    <Pick id="unity" label="Unity" /><Pick id="unreal" label="Unreal Engine" /><Pick id="godot" label="Godot" active={engine === 'godot'} choose={() => choose('godot')} />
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
  const godot = checks?.find(i => i.id === 'godot');
  const godotMcp = checks?.find(i => i.id === 'godotMcp');
  const refresh = async () => {
    setBusy(true);
    try { await refreshIntegrations(true); } finally { setBusy(false); }
  };
  useEffect(() => {
    if (assistant === 'codex' || engine !== 'none') void refresh();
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
      {engine === 'none' ? <p>No engine or MCP connection. Export a ZIP with your plan, prompts and agent profiles for any coding assistant.</p> : engine === 'godot' ? <>
          <div className="row" aria-live="polite">
            {check('Godot 4', godot?.state === 'ok', godot?.state === 'ok' ? 'Installed' : 'Not detected')}
            {check('Godot MCP', godotMcp?.state === 'ok', godotMcp?.state === 'ok' ? 'Connected' : godotMcp?.state === 'missing' ? 'Not configured (optional)' : 'Check setup (optional)')}
          </div>
          <p>Codex can create game files with the editor closed. Install Godot 4 to play. MCP is optional.</p>
        </> :
        <>
          <div className="row" aria-live="polite">
            {check('Roblox Studio', !!studio?.running || mcp?.state === 'ok', studio?.running || mcp?.state === 'ok' ? 'Running' : studio?.state === 'missing' ? 'Not installed' : studio?.running === false ? 'Closed' : 'Unknown')}
            {check('Studio MCP', mcp?.state === 'ok', mcp?.state === 'ok' ? 'Connected' : 'Check setup')}
          </div>
          <p>Plan now, connect later. To build, select Codex, open a place in Studio and connect Roblox MCP to Codex.</p>
        </>}
      {(engine !== 'none' || assistant === 'codex') && <Button variant="ghost" disabled={busy} onClick={refresh}>Refresh status</Button>}
    </section>
    {createPortal(<dialog ref={dialog} className="setup-dialog newpage" aria-label="Codex settings" onSubmit={event => event.stopPropagation()} onClose={() => void refresh()}>
      <header className="row"><h2>Studio settings</h2><span className="spacer" /><Button onClick={() => dialog.current?.close()}>Back to project</Button></header>
      <SettingsPanel embedded />
    </dialog>, document.body)}
  </>;
}
