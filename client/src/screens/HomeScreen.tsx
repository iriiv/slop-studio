import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { ROADMAP, roadmapIndex } from '@shared/stages';
import { engineNames } from '@shared/types';
import { DEPARTMENTS, HIRABLE_ROLES, roleById, type RoleDef } from '@shared/roles';
import type { Project } from '@shared/types';
import { act, employeesOf, tasksOf, useApp } from '../lib/store';
import { api, P, downloadProject, referenceFileUrl } from '../lib/api';
import { fmtWhen, relWhen } from '../lib/format';
import { Icon, PixelArt } from '../ui/PixelArt';
import { RolePortrait } from '../ui/AgentPower';
import { Portrait } from '../ui/kit';
import { ProfileEditor } from '../windows/TeamWindow';
import { HeroBanner } from './Buildings';
import './hub.css';

export function PageHeader() {
  return <nav className="hub-return" aria-label="Main">
    <Link to="/" title="Back to projects">
      <Icon name="arrowLeft" /><img src="/mascot.svg" alt="" width="38" height="32" /> Projects
    </Link>
  </nav>;
}

export default function HomeScreen() {
  const state = useApp(s => s.state)!;
  const online = useApp(s => s.connected);
  const [sort, setSort] = useState('recent');
  const [projectId, selectProject] = useState(() => [...state.projects].sort((a,b) => b.updatedAt.localeCompare(a.updatedAt))[0]?.id);
  const [editing, edit] = useState<RoleDef>();
  const projects = [...state.projects].sort((a,b) =>
    sort === 'name' ? a.name.localeCompare(b.name, 'en') : b.updatedAt.localeCompare(a.updatedAt));
  const project = projects.find(p => p.id === projectId) ?? projects[0];
  const team = project ? employeesOf(state, project.id) : [];
  const close = () => edit(undefined);
  return <>
    <main className="home" inert={!!(editing && project)}>
      <div className="hub-sky">
        <HeroBanner />
        <nav className="hub-nav hub-width" aria-label="Studio">
          <img src="/mascot.svg" alt="" width="42" height="35" />
          <span className="connection"><i className={online ? 'online' : ''} />{online ? 'Local server online' : 'Server offline'}</span>
          <span className="spacer" />
          <Link to="/tools"><Icon name="server" px={1.25} />Tools</Link>
          <Link to="/settings"><Icon name="gear" px={1.25} />Settings</Link>
        </nav>
        <div className="hub-intro hub-width">
          <h1>Slop <span>Studio</span></h1>
          <p>Plan your game, build an AI team and follow their work in a pixel office.</p>
          <Link to="/new" className="hub-create"><Icon name="plus" />New project</Link>
        </div>
      </div>
      <div className="hub-width hub-main">
        <section aria-labelledby="projects">
          <div className="hub-section">
            <h2 id="projects">Projects <small>{projects.length}</small></h2>
            {projects.length > 1 && <select aria-label="Sort projects" value={sort} onChange={e => setSort(e.target.value)}>
              <option value="recent">Recently updated</option><option value="name">Name A–Z</option>
            </select>}
          </div>
          {!projects.length && <p className="hub-note">Your first project will appear here. Plans and files stay on this computer.</p>}
          {projects.map(p => <ProjectRow key={p.id} project={p} />)}
        </section>
        <section aria-labelledby="staff">
          <div className="hub-section">
            <h2 id="staff">Agent profiles</h2>
            {project && <label>Project <select aria-label="Project for agent profiles" value={project.id} onChange={e => selectProject(e.target.value)}>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></label>}
          </div>
          <p className="hub-note">{project ? 'Edit instructions and skills for each role in this project.' : 'Browse roles now. Create a project to customize instructions and skills.'}</p>
          <Directory key={project?.id} project={project} edit={edit} />
        </section>
      </div>
    </main>
    {editing && project && <ProfileEditor key={project.id + editing.id} project={project} role={editing}
      members={team.filter(e => e.roleId === editing.id)} onBack={close} onClose={close} />}
  </>;
}

const downloadIcon = [
  '.....#.....',
  '.....#.....',
  '.....#.....',
  '.....#.....',
  '..#..#..#..',
  '...#.#.#...',
  '....###....',
  '#....#....#',
  '#.........#',
  '#.........#',
  '.#########.',
];
const trashIcon = [
  '....###....',
  '...#...#...',
  '###########',
  '...........',
  '.#.......#.',
  '.#.#...#.#.',
  '.#.#...#.#.',
  '.#.#...#.#.',
  '.#.#...#.#.',
  '.#.......#.',
  '..#######..',
];

function ProjectRow({ project }: { project: Project }) {
  const state = useApp(s => s.state)!;
  const team = employeesOf(state, project.id);
  const tasks = tasksOf(state, project.id);
  const stage = ROADMAP[roadmapIndex(project.stage)];
  const [missing, setMissing] = useState<string>();
  const [busy, setBusy] = useState(false);
  const confirm = useRef<HTMLDialogElement>(null);
  const [removing, setRemoving] = useState(false);
  const remove = async () => {
    if (removing) return;
    setRemoving(true);
    confirm.current?.close();
    await act(() => api.del(P(project.id)), 'Project removed from Studio');
    setRemoving(false);
  };
  const icon = project.artwork?.icon;
  const download = async () => {
    setBusy(true);
    await act(() => downloadProject(project, true));
    setBusy(false);
  };
  return <div className="hub-project">
    <Link to={'/p/' + project.id} className="hub-open">
      {icon && icon !== missing && <img width="50" height="50" src={referenceFileUrl(project.id, icon)} alt="" onError={() => setMissing(icon)} />}
      <div className="hub-game"><strong title={project.name}>{project.name}</strong>
        <span>{engineNames[project.engine]} · {team.length} {team.length === 1 ? 'agent' : 'agents'} · {tasks.filter(t => t.status === 'done').length}/{tasks.length} tasks done</span>
      </div>
      <span className="hub-stage" title={stage.hint}>{stage.title}</span>
      <time dateTime={project.updatedAt} title={fmtWhen(project.updatedAt)}>{relWhen(project.updatedAt)}</time>
      <b>{project.workspace === 'plan' ? 'Continue plan' : 'Open office'} <Icon name="arrowRight" px={1.5} /></b>
    </Link>
    <button type="button" className="hub-download" disabled={busy || removing} aria-busy={busy}
      onClick={download} aria-label={'Download ' + project.name + ' as ZIP'}
      title="Download plans, agent profiles, references, project assets and all gallery versions">
      <PixelArt rows={downloadIcon} px={2} />
    </button>
    <button type="button" className="hub-trash" title="Remove project" aria-label={'Remove ' + project.name + ' from Studio'}
      aria-haspopup="dialog" disabled={busy || removing} onClick={() => confirm.current?.showModal()}>
      <PixelArt rows={trashIcon} px={2} />
    </button>
    <dialog className="hub-remove" ref={confirm} aria-labelledby={'remove-' + project.id}>
      <h2 id={'remove-' + project.id}>Remove “{project.name}”?</h2>
      <p>This permanently removes the project, team, tasks and review history from Studio. The project folder and files stay on your computer.</p>
      <code>{project.folder}</code>
      <div>
        <button type="button" onClick={() => confirm.current?.close()}>Cancel</button>
        <button type="button" onClick={remove} disabled={removing}>Remove project</button>
      </div>
    </dialog>
  </div>;
}

function Directory({ project, edit }: { project?: Project; edit: (role: RoleDef) => void }) {
  const state = useApp(s => s.state)!;
  const team = project ? employeesOf(state, project.id) : [];
  const [query, setQuery] = useState('');
  const roles = new Map(HIRABLE_ROLES.map(role => [role.id, role]));
  for (const member of team) {
    const role = roleById(member.roleId);
    if (role && role.id !== 'orchestrator') roles.set(role.id, role);
  }
  const filter = query.trim().toLowerCase();
  const groups = Object.entries(DEPARTMENTS).map(([id, dept]) => ({
    ...dept, id, roles: [...roles.values()].filter(r => r.department === id).map(role => ({
      role, members: team.filter(m => m.roleId === role.id),
    })).filter(({role, members}) => [dept.title, role.title, role.tagline, ...members.map(m => m.name)]
      .some(text => text.toLowerCase().includes(filter))),
  })).filter(group => group.roles.length);
  return <>
    <div className="hub-directory-tools">
      <label><Icon name="search" px={1.25} /><input type="search" placeholder="Find a role or agent" aria-label="Find a role or agent"
        value={query} onChange={e => setQuery(e.target.value)} /></label>
      {project && <Link to={'/p/' + project.id + '/team'}>Team & hiring <Icon name="arrowRight" px={1.5} /></Link>}
    </div>
    {!groups.length && <p className="hub-note">No roles match your search.</p>}
    {groups.map(group => <details className="hub-dept" key={group.id + Boolean(filter)} open={!!filter}>
      <summary>
        <span className="hub-faces">{group.roles.slice(0,4).map(({role, members}) => members.length
          ? <Portrait key={role.id} employee={members[0]} size={32} /> : <RolePortrait key={role.id} id={role.id} size={32} />)}</span>
        <strong>{group.title}</strong>
        <span>{group.roles.length} {group.roles.length === 1 ? 'role' : 'roles'}</span>
        {project && <small>{group.roles.reduce((n,r) => n + r.members.length, 0)} hired</small>}
        <Icon name="arrowRight" px={1.5} />
      </summary>
      {group.roles.map(({ role, members }) => <div className="hub-member" key={role.id}>
        {members.length ? <Portrait employee={members[0]} size={40} /> : <RolePortrait id={role.id} size={40} />}
        <div><strong>{role.title}</strong><p>{role.tagline}</p>
          {!!members.length && <small>{members.map(m => m.name).join(', ')}</small>}
        </div>
        {project && <button type="button" onClick={() => edit(role)} aria-label={'Edit ' + role.title + ' profile'}>
          <Icon name="pencil" /> Edit profile
        </button>}
      </div>)}
    </details>)}
  </>;
}
