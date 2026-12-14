import { useState } from 'react';
import { Link } from 'react-router';
import { STAGES, stageIndex } from '@shared/stages';
import type { Project } from '@shared/types';
import { useApp } from '../lib/store';
import { referenceFileUrl } from '../lib/api';
import { fmtWhen, relWhen } from '../lib/format';
import { Icon } from '../ui/PixelArt';
import { ToolStatus } from '../windows/ServerWindow';
import { HeroBanner } from './Buildings';

export function PageHeader({ home = false }: { home?: boolean }) {
  const online = useApp((s) => s.connected);
  return (
    <header className="topbar">
      <nav className="home__bar" aria-label="Main">
        <Link to="/" aria-label="Slop Studio home" className="brand">
          <img src="/mascot.svg" alt="" width="48" height="40" />
          Slop Studio
        </Link>
        <span className="spacer" />
        {home ? (
          <>
            <span className="connection"><i className={online ? 'online' : ''} />{online ? 'Local server online' : 'Server offline'}</span>
            <Link to="/tools" className="header-control"><Icon name="server" px={1.25} />Tools</Link>
            <Link to="/settings" className="header-control" aria-label="Settings">
              <Icon name="gear" px={1.25} /><span>Settings</span>
            </Link>
          </>
        ) : <Link to="/" className="header-control"><Icon name="arrowLeft" px={2} />All studios</Link>}
      </nav>
    </header>
  );
}

function Tools() {
  const integrations = useApp((s) => s.integrations);
  const codexEnabled = useApp((s) => s.state!.settings.codexEnabled);
  const codex = integrations?.find(item => item.id === 'codex');
  const studio = integrations?.find(item => item.id === 'studio');
  const mcp = integrations?.find(item => item.id === 'robloxMcp');
  return (
    <aside className="tools" aria-labelledby="local-tools">
      <div className="hub-title">
        <Icon name="server" px={1.6} colors={{ a: '#c5bbff', b: '#4dc989' }} />
        <h2 id="local-tools">Local tools</h2>
        <Link to="/tools" className="text-link">Manage</Link>
      </div>
      <div className="panel tools__panel tool-summary">
        <Link className="tool" to={codexEnabled ? '/tools' : '/settings'}>
          <span className="tool-icon tool-icon--codex" aria-hidden="true">&gt;_</span>
          <span className="tool__name">Codex CLI<small>AI agent</small></span>
          <ToolStatus item={codex} off={!codexEnabled} checking={!integrations} />
        </Link>
        <Link className="tool" to="/tools">
          <span className="tool-icon tool-icon--studio" aria-hidden="true" />
          <span className="tool__name">Roblox<small>Game engine</small></span>
          <span className="tool-pair">
            <span>Studio</span><ToolStatus item={studio} checking={!integrations} />
            <span>MCP</span><ToolStatus item={mcp} checking={!integrations} />
          </span>
        </Link>
      </div>
    </aside>
  );
}

export default function HomeScreen() {
  const state = useApp((s) => s.state)!;
  const [sort, setSort] = useState('recent');
  const projects = [...state.projects].sort((a, b) =>
    sort === 'name' ? a.name.localeCompare(b.name, 'en') : b.updatedAt.localeCompare(a.updatedAt),
  );
  return (
    <div className="home">
      <PageHeader home />
      <main className="hub">
        <section className="home__hero">
          <HeroBanner />
          <div className="home__lead">
            <h1>Studio hub</h1>
            <p>Plan your Roblox game, hire agents and follow their work in your pixel office.</p>
            <Link to="/new" className="btn px px--carpet btn--carpet btn--lg">
              <Icon name="plus" px={1.4} /> New studio
            </Link>
          </div>
        </section>
        <div className="hub-grid">
          <section>
            <div className="hub-title">
              <Icon name="folder" px={1.7} colors={{ a: '#ffcf5e', b: '#ffe59d' }} />
              <h2>Your studios</h2>
              <span className="count">{projects.length}</span>
              {projects.length > 1 && (
                <select className="sort" aria-label="Sort studios" value={sort} onChange={(e) => setSort(e.target.value)}>
                  <option value="recent">Recently updated</option>
                  <option value="name">Name A–Z</option>
                </select>
              )}
            </div>
            {projects.length === 0 ? (
              <Link to="/new" className="panel empty-studio">
                <div>
                  <h3>Create your first studio</h3>
                  <p>Bring your game idea or try an example. Your project files stay on this computer.</p>
                </div>
                <Icon name="arrowRight" px={2} />
              </Link>
            ) : (
              <div className="studio-grid">
                {projects.map((project) => <StudioCard key={project.id} project={project} />)}
              </div>
            )}
          </section>
          <Tools />
        </div>
      </main>
    </div>
  );
}

function StudioCard({ project }: { project: Project }) {
  const team = useApp((s) => s.state!.employees.filter((e) => e.projectId === project.id).length);
  const tasks = useApp((s) => s.state!.tasks).filter((t) => t.projectId === project.id);
  const stage = stageIndex(project.stage);
  const done = tasks.filter((t) => t.status === 'done').length;
  const icon = project.artwork?.icon;
  const [missingIcon, setMissingIcon] = useState<string>();
  return (
    <Link to={`/p/${project.id}`} className="studio panel">
      {icon && missingIcon !== icon && (
        <img key={icon} className="studio__cover" src={referenceFileUrl(project.id, icon)} alt=""
          width="106" height="106" loading="lazy" onError={() => setMissingIcon(icon)} />
      )}
      <div className="studio__text">
        <div className="studio__tags">
          <span className="engine-name"><i className="tool-icon tool-icon--studio" />{project.engine === 'roblox' ? 'Roblox' : project.engine}</span>
          <span className="studio__stage" title={STAGES[stage]?.hint}>{STAGES[stage]?.title}</span>
        </div>
        <h3 title={project.name}>{project.name}</h3>
        <div className="studio__stats">
          <span><Icon name="team" px={1} />{team} {team === 1 ? 'agent' : 'agents'}</span>
          <span><Icon name="checklist" px={1} />{tasks.length ? `${done}/${tasks.length} tasks done` : 'No tasks yet'}</span>
        </div>
        <time dateTime={project.updatedAt} title={fmtWhen(project.updatedAt)}>Updated {relWhen(project.updatedAt)}</time>
      </div>
      <span className="studio__open">Open office <Icon name="arrowRight" px={1.75} /></span>
    </Link>
  );
}
