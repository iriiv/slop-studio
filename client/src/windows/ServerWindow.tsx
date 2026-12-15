import { useEffect, useId, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { IntegrationId, IntegrationStatus } from '@shared/types';
import { refreshIntegrations, useApp } from '../lib/store';
import { Button, MarkdownView } from '../ui/kit';
import { Icon } from '../ui/PixelArt';
import { Window } from '../ui/Window';
import '../styles/preferences.css';

const detected: Record<IntegrationId, string> = {
  codex: 'Signed in', studio: 'Installed', robloxMcp: 'Connected',
};

export function ToolStatus({ item, off, checking }: { item?: IntegrationStatus; off?: boolean; checking?: boolean }) {
  const label = off ? 'Off' : !item ? (checking ? 'Checking…' : 'Unavailable')
    : item.state === 'ok' ? detected[item.id]
    : item.id === 'robloxMcp' ? 'Check setup'
    : item.state === 'missing' ? 'Not found' : item.id === 'codex' ? 'Sign in' : 'Check setup';
  return <span className={'tool-indicator is-' + (off || !item ? 'off' : item.state)}
    title={off ? 'Enable Codex in Settings' : item?.detail}>{label}</span>;
}

function Upcoming({ names }: { names: string[] }) {
  return names.map(name => <li key={name} className="tool-upcoming">{name}<span>Coming soon</span></li>);
}

function RobloxSummary({ integrations, checking }: { integrations: IntegrationStatus[] | null; checking: boolean }) {
  const studio = integrations?.find(i => i.id === 'studio');
  const mcp = integrations?.find(i => i.id === 'robloxMcp');
  const ready = studio?.state === 'ok' && mcp?.state === 'ok';
  const state = ready ? 'ok' : studio || mcp ? 'warn' : 'off';
  const studioStatus = !studio ? 'Studio status unavailable' : studio.state === 'ok' ? 'Studio installed'
    : studio.state === 'missing' ? 'Studio not found' : 'Studio needs setup';
  const mcpStatus = !mcp ? 'MCP status unavailable' : mcp.state === 'ok' ? 'MCP connected' : 'MCP needs setup';
  const status = !studio && !mcp && checking ? 'Checking Studio and MCP…' : studioStatus + '. ' + mcpStatus + '.';
  return (
    <summary title={status}>
      <span className="tool-icon tool-icon--studio" aria-hidden="true" />
      <strong>Roblox</strong>
      <span className={'tool-light is-' + state} aria-hidden="true" />
      <span className="sr-only">{status}</span>
      <Icon name="arrowRight" px={1.5} />
    </summary>
  );
}

export function ServerWindow({ onClose }: { onClose: () => void }) {
  const { projectId } = useParams();
  const integrations = useApp((s) => s.integrations);
  const guides = useApp((s) => s.meta?.skills);
  const enabled = useApp((s) => s.state?.settings.codexEnabled && s.state.projects.find(p => p.id === projectId)?.assistant !== 'local');
  const [open, setOpen] = useState<IntegrationId>();
  const [checking, setChecking] = useState(true);
  const prefix = useId();

  useEffect(() => {
    void refreshIntegrations().finally(() => setChecking(false));
  }, []);

  async function recheck() {
    setChecking(true);
    await refreshIntegrations(true);
    setChecking(false);
  }

  function check(id: IntegrationId, label: string) {
    const item = integrations?.find(i => i.id === id);
    const guide = guides?.find(g => g.integration === id);
    const expanded = open === id && !!guide;
    const off = id === 'codex' && !enabled;
    const detail = off ? 'Codex requests are disabled in Settings.' : item?.detail;
    const guideId = prefix + '-' + id;
    return (
      <>
        <div className="tool-check">
          <div className="tool-description">
            <strong>{label}</strong>
            {detail && <p className="soft">{detail}</p>}
          </div>
          <ToolStatus item={item} off={off} checking={checking} />
          <div className="tool-actions">
            {id === 'codex' && <Link to={projectId ? '/p/' + projectId + '/settings' : '/settings'}>Configure</Link>}
            {guide && <button type="button" aria-expanded={expanded} aria-controls={expanded ? guideId : undefined}
              aria-label={(expanded ? 'Hide' : 'Show') + ' ' + (item?.title ?? label) + ' guide'}
              onClick={() => setOpen(expanded ? undefined : id)}>
              <span>{expanded ? 'Hide guide' : 'Guide'}</span>
            </button>}
          </div>
        </div>
        {expanded && guide && (
          <section id={guideId} className="tool-guide px px--paper">
            <h4>{guide.title}</h4>
            <MarkdownView text={guide.body} />
          </section>
        )}
      </>
    );
  }

  return (
    <Window title="Tools" icon="server" onClose={onClose} size="narrow"
      footer={<>
        <span className="soft tool-hint">Checks use no AI tokens and never edit your game.</span>
        <span className="spacer" />
        <Button size="sm" icon="refresh" onClick={recheck} disabled={checking}>
          {checking ? 'Checking…' : 'Check again'}
        </Button>
      </>}>
      <div className="tool-checks" aria-busy={checking}>
        {!integrations && !checking && <p role="alert">Could not check tools. Check your local server and retry.</p>}
        <section>
          <h3>AI agents</h3>
          <ul>
            <li className="tool-codex">
              <span className="tool-icon tool-icon--codex" aria-hidden="true">&gt;_</span>
              {check('codex', 'Codex CLI')}
            </li>
            <Upcoming names={['Claude']} />
          </ul>
        </section>
        <section>
          <h3>Game engines</h3>
          <ul>
            <li className="tool-roblox">
              <details>
                <RobloxSummary integrations={integrations} checking={checking} />
                <div className="tool-components">
                  {check('studio', 'Roblox Studio')}
                  {check('robloxMcp', 'MCP server')}
                </div>
              </details>
            </li>
            <Upcoming names={['Unity', 'Unreal Engine', 'Godot']} />
          </ul>
        </section>
        <section>
          <h3>Other tools</h3>
          <ul><Upcoming names={['Blender', 'GitHub']} /></ul>
        </section>
      </div>
    </Window>
  );
}
