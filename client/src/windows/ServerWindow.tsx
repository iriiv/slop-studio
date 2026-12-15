import { useId, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { IntegrationId, IntegrationStatus } from '@shared/types';
import { act, useToolChecks, useApp } from '../lib/store';
import { api } from '../lib/api';
import { Button, MarkdownView } from '../ui/kit';
import { Icon } from '../ui/PixelArt';
import { BrandIcon, type Brand } from '../ui/BrandIcon';
import { Window } from '../ui/Window';
import '../styles/preferences.css';

const detected: Record<IntegrationId, string> = {
  codex: 'Signed in', studio: 'Installed', robloxMcp: 'Connected',
  godot: 'Installed', godotMcp: 'Connected', blenderMcp: 'Connected',
};

export function ToolStatus({ item, off, checking }: { item?: IntegrationStatus; off?: boolean; checking?: boolean }) {
  const label = off ? 'Off' : !item ? (checking ? 'Checking…' : 'Unavailable')
    : item.unsupported ? 'Unsupported'
    : item.id === 'studio' && item.running !== undefined ? (item.running ? 'Running' : 'Closed')
    : item.state === 'ok' ? detected[item.id]
    : item.id === 'robloxMcp' ? 'Check setup'
    : item.state === 'missing' ? 'Not found' : item.id === 'codex' ? 'Sign in' : 'Check setup';
  return <span className={'tool-indicator is-' + (off || !item ? 'off' : item.state)}
    title={off ? 'Enable Codex in Settings' : item?.detail}>{label}</span>;
}

function Upcoming({ items }: { items: Partial<Record<Brand, string>> }) {
  return (Object.keys(items) as Brand[]).map(id => (
    <li key={id} className="tool-upcoming"><BrandIcon id={id} />{items[id]}<span>Coming soon</span></li>
  ));
}

function EngineSummary({ engine, integrations, checking }: {
  engine: 'roblox' | 'godot'; integrations: IntegrationStatus[] | null; checking: boolean;
}) {
  const godot = engine === 'godot';
  const name = godot ? 'Godot' : 'Roblox';
  const studio = integrations?.find(i => i.id === (godot ? 'godot' : 'studio'));
  const mcp = integrations?.find(i => i.id === (godot ? 'godotMcp' : 'robloxMcp'));
  const ready = studio?.state === 'ok' && (godot || mcp?.state === 'ok');
  const state = ready ? 'ok' : studio || mcp ? 'warn' : 'off';
  const studioStatus = !studio ? 'status unavailable' : studio.unsupported ? 'unsupported'
    : studio.running !== undefined ? (studio.running ? 'running' : 'closed') : studio.state === 'ok' ? 'installed'
    : studio.state === 'missing' ? 'not found' : 'needs setup';
  const mcpStatus = !mcp ? 'status unavailable' : mcp.unsupported ? 'unsupported' : mcp.state === 'ok' ? 'connected' : 'needs setup';
  const status = !studio && !mcp && checking ? 'Checking ' + name + ' and MCP…'
    : name + ' ' + studioStatus + '. ' + (godot ? 'Optional MCP ' : 'MCP ') + mcpStatus + '.';
  return (
    <summary title={status}>
      <BrandIcon id={engine} />
      <strong>{name}</strong>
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
  const { checking, recheck } = useToolChecks(true);
  const canBrowse = useApp(s => s.meta?.canPickFolder);
  const [choosing, setChoosing] = useState(false);
  async function chooseEditor() {
    setChoosing(true);
    try {
      const result = await act(() => api.post<{ selected: boolean }>('/api/settings/godot-picker', {}));
      if (result?.selected) await recheck();
    } finally { setChoosing(false); }
  }
  const prefix = useId();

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
          <strong>{label}</strong>
          {(id === 'codex' || guide) && <div className="tool-actions">
            {id === 'codex' && <Link to={projectId ? '/p/' + projectId + '/settings' : '/settings'}>Configure</Link>}
            {guide && <button type="button" aria-expanded={expanded} aria-controls={expanded ? guideId : undefined}
              aria-label={(expanded ? 'Hide' : 'Show') + ' ' + (item?.title ?? label) + ' guide'}
              onClick={() => setOpen(expanded ? undefined : id)}>
              Guide <Icon name="arrowRight" px={1} />
            </button>}
          </div>}
          <ToolStatus item={item} off={off} checking={checking} />
          {detail && <p className="soft">{detail}</p>}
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
              <BrandIcon id="codex" />
              {check('codex', 'Codex CLI')}
            </li>
            <Upcoming items={{ claude: 'Claude Code', gemini: 'Gemini CLI' }} />
          </ul>
        </section>
        <section>
          <h3>Game engines</h3>
          <ul>
            <li className="tool-engine">
              <details>
                <EngineSummary engine="roblox" integrations={integrations} checking={checking} />
                <div className="tool-components">
                  {check('studio', 'Roblox Studio')}
                  {check('robloxMcp', 'MCP server')}
                </div>
              </details>
            </li>
            <li className="tool-engine">
              <details>
                <EngineSummary engine="godot" integrations={integrations} checking={checking} />
                <div className="tool-components">
                  <p className="soft tool-hint">{canBrowse
                    ? 'Open Godot and click Check again. For a renamed or portable editor, select its .exe below. This computer remembers the location.'
                    : 'Add godot4 to PATH or set GODOT_PATH to the editor executable, then restart Slop Studio.'}</p>
                  {check('godot', 'Godot 4')}
                  {canBrowse && <div><Button icon="folder" size="sm" disabled={checking || choosing} onClick={chooseEditor}>
                    {choosing ? 'Choosing…' : 'Choose Godot .exe'}
                  </Button></div>}
                  {check('godotMcp', 'Godot MCP · optional')}
                </div>
              </details>
            </li>
            <Upcoming items={{ unity: 'Unity', unreal: 'Unreal Engine' }} />
          </ul>
        </section>
        <section>
          <h3>Other tools</h3>
          <ul>
            <li className="tool-codex"><BrandIcon id="blender" />{check('blenderMcp', 'Blender MCP')}</li>
            <Upcoming items={{ github: 'GitHub' }} />
          </ul>
        </section>
      </div>
    </Window>
  );
}
