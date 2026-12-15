import { useContext, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { DEPARTMENTS, HIRABLE_ROLES, profileSkills, roleById, type DepartmentId, type RoleDef } from '@shared/roles';
import { skillSource, upstream } from '@shared/skillLibrary';
import { GROUP_LABELS, modelRoute, roleRoute, type ModelRoute } from '@shared/models';
import type { Employee, Project } from '@shared/types';
import { P, api } from '../lib/api';
import { act, employeesOf, useAdvice, useApp } from '../lib/store';
import { EMPLOYEE_STATUS_LABEL, TASK_KIND_LABEL } from '../lib/format';
import { Badge, Button, Loading, MarkdownView, Portrait } from '../ui/kit';
import { Icon } from '../ui/PixelArt';
import { AgentPower, RolePortrait } from '../ui/AgentPower';
import { ModelBadge } from '../ui/ModelBadge';
import { Window, WindowBack, useBeforeShortcut } from '../ui/Window';
import '../styles/crew.css';

interface Page {
  project: Project;
  onClose: () => void;
  onBack: () => void;
}

interface Profile {
  path: string;
  content: string;
  template: string;
  skillIds: string[];
  revision: string | null;
}

const SKILL_NAMES: Record<string, string> = {
  'slop-art': 'Art',
  'slop-audio': 'Audio',
  'slop-game-design': 'Game design',
  'slop-luau': 'Luau',
  'slop-playtest': 'Playtesting',
  'slop-production': 'Production',
  'slop-ui': 'UI',
  'slop-writing': 'Writing',
};

function skillName(id: string) {
  const terms: Record<string, string> = { ai: 'AI', gdscript: 'GDScript', ui: 'UI', ux: 'UX', '2d': '2D', '3d': '3D', datastores: 'DataStores' };
  return SKILL_NAMES[id] ?? id.split('-').map((word, i) =>
    terms[word] ?? (i === 0 || word === 'luau' ? word[0].toUpperCase() + word.slice(1) : word)).join(' ');
}

function useCrewFile<T>(endpoint: string) {
  const [file, setFile] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    setError('');
    setFile(null);
    api.get<T>(endpoint).then((result) => {
      if (active) setFile(result);
    }).catch((err) => {
      if (active) setError(err instanceof Error ? err.message : 'Unable to load the file.');
    });
    return () => { active = false; };
  }, [endpoint, version]);
  return { file, error, setFile, reload: () => setVersion((previous) => previous + 1) };
}

function SkillWindow({ project, id, onClose, onBack }: Page & { id: string }) {
  const { file, error, reload } = useCrewFile<{ path: string; content: string }>(`${P(project.id)}/crew/skills/${id}`);
  return (
    <Window title={`${skillName(id)} skill`} icon="doc" onClose={onClose} onBack={onBack} size="full">
      {error ? (
        <div className="row"><p role="alert">{error}</p><Button size="sm" onClick={reload}>Retry</Button></div>
      ) : !file ? <Loading text="Loading SKILL.md" /> : (
        <article className="crew-reader">
          {skillSource(id) && <p className="soft">By Abhishek Barali and contributors · <a href={skillSource(id)} target="_blank" rel="noreferrer">Original skill</a> · <a href={upstream + '/blob/main/LICENSE'} target="_blank" rel="noreferrer">Apache 2.0</a></p>}
          <code>{file.path}</code>
          <MarkdownView text={file.content.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '')} />
        </article>
      )}
    </Window>
  );
}

function Skills({ file, open, draft, setDraft, busy }: {
  file: Profile;
  open: (id: string) => void;
  draft?: string;
  setDraft?: (text: string) => void;
  busy?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  if (!file.skillIds.length) return null;
  const defaults = [...profileSkills(file.template, []).ids];
  const skills = profileSkills(draft ?? file.content, defaults);
  const selected = file.skillIds.filter(id => skills.ids.has(id));
  const visible = setDraft && expanded ? file.skillIds.filter(id =>
    (skillName(id) + ' ' + id).toLowerCase().includes(query.trim().toLowerCase())) : selected;
  return (
    <section className="crew-skills">
      <div className="row"><h3>Project skills · {selected.length}</h3>
        {setDraft && <button type="button" className="crew-link" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Show selected' : 'Browse all (' + file.skillIds.length + ')'}
        </button>}
      </div>
      {setDraft && expanded && <>
        <input type="search" className="input" placeholder="Search skills" aria-label="Search skills" value={query} onChange={e => setQuery(e.target.value)} />
        <p className="soft fine">Community skills by <a href={upstream} target="_blank" rel="noreferrer">Abhishek Barali and contributors</a> · Apache 2.0</p>
      </>}
      {!visible.length && <p className="soft">{expanded ? 'No matching skills.' : 'No skills selected.'}</p>}
      {visible.map((id) => {
        const label = skillName(id);
        return (
          <div className="crew-skills__row" key={id}>
            {setDraft ? (
              <label>
                <input type="checkbox" checked={skills.ids.has(id)} disabled={busy}
                  onChange={() => setDraft(skills.toggle(id))} />
                {label}
              </label>
            ) : <span>{label}</span>}
            <button type="button" className="crew-link" disabled={busy} onClick={() => open(id)}
              title={`.agents/skills/${id}/SKILL.md`} aria-label={`Read ${label} SKILL.md`}>
              SKILL.md <Icon name="arrowRight" px={1} />
            </button>
          </div>
        );
      })}
    </section>
  );
}

export function ProfileEditor({ project, role, members, onBack, onClose }: Page & { role: RoleDef; members: Employee[] }) {
  const endpoint = `${P(project.id)}/crew/${role.id}`;
  const { file, error, reload, setFile } = useCrewFile<Profile>(endpoint);
  const [edited, setEdited] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [skill, setSkill] = useState<string>();
  const draft = edited ?? file?.content ?? '';
  const dirty = Boolean(file && draft !== file.content);
  const leave = (action: () => void) => {
    if (!busy && (!dirty || window.confirm('Discard unsaved changes to this profile?'))) action();
  };
  const close = () => leave(onClose);
  useBeforeShortcut(leave);

  async function save() {
    if (!file) return;
    setBusy(true);
    const saved = await act(() => api.put<Profile>(endpoint, { content: draft, revision: file.revision }), 'Profile saved.');
    if (saved) {
      setFile(saved);
      setEdited(undefined);
    }
    setBusy(false);
  }

  // Keep the draft here while the selected file occupies the same window.
  if (skill) return <SkillWindow project={project} id={skill} onBack={() => setSkill(undefined)} onClose={close} />;

  return (
    <Window title={`${role.title} profile`} icon="gear" onClose={close} onBack={() => leave(onBack)} size="full" footer={
      <>
        <Button size="sm" onClick={() => file && setEdited(file.template)}
          disabled={!file || busy || draft === file.template}>Restore template</Button>
        <span className="spacer" />
        {dirty && <span className="soft">Unsaved changes</span>}
        <Button size="sm" icon="refresh" disabled={busy} onClick={() => leave(() => { setEdited(undefined); reload(); })}>Reload</Button>
        <Button size="sm" variant="teal" icon="check" onClick={save}
          disabled={!file || busy || !draft.trim() || (!dirty && file.revision !== null)}>
          {busy ? 'Saving…' : 'Save profile'}
        </Button>
      </>
    }>
      {error ? <p role="alert">{error}</p> : !file ? <Loading text="Loading agent profile" /> : (
        <div className="crew-editor">
          <aside className="stack">
            <div className="crew-identity">
              <RolePortrait id={role.id} size={48} />
              <span>{members.length ? `Shared by ${members.map((member) => member.name).join(', ')}.` : role.tagline + '.'}</span>
            </div>
            <p className="soft">Codex uses these instructions for drafts and reviews in <strong>{project.name}</strong>.</p>
            <Skills file={file} open={setSkill} draft={draft} setDraft={setEdited} busy={busy} />
            {draft.length > 12000 && <p className="soft">Codex reads the first 12,000 characters of the profile.</p>}
          </aside>
          <div className="crew-file">
            <div className="row">
              <code>{file.path}</code>
              <Badge tone={file.revision ? 'ok' : 'flat'}>{file.revision ? 'Local file' : 'Template'}</Badge>
            </div>
            <span className="px px--sunken">
              <textarea className="input" aria-label="Profile Markdown" disabled={busy} value={draft}
                onChange={(event) => setEdited(event.target.value)} spellCheck={false} maxLength={50000} />
            </span>
          </div>
        </div>
      )}
    </Window>
  );
}

function RoleDetails({ project, role, members, onBack, onClose, edit, hire, busy }: Page & {
  role: RoleDef;
  members: Employee[];
  edit: () => void;
  hire: () => void;
  busy: boolean;
}) {
  const templates = useApp((s) => s.meta?.templates);
  const settings = useApp((s) => s.state!.settings);
  const [skill, setSkill] = useState<string>();
  const { file, error } = useCrewFile<Profile>(`${P(project.id)}/crew/${role.id}`);
  if (skill) return <SkillWindow project={project} id={skill} onBack={() => setSkill(undefined)} onClose={onClose} />;

  return (
    <Window size="narrow" title={role.title} icon="user" onBack={onBack} onClose={onClose} footer={
      <>
        <Button size="sm" icon="pencil" onClick={edit}>Edit profile</Button>
        <span className="spacer" />
        <Button size="sm" variant="teal" icon="plus" disabled={busy} onClick={hire}>
          {members.length ? 'Hire another' : 'Hire'}
        </Button>
      </>
    }>
      <div className="crew-details">
        <div className="crew-identity">
          <RolePortrait id={role.id} size={64} />
          <div>
            <strong>{DEPARTMENTS[role.department].title}</strong>
            <p className="soft">{role.takes.map((kind) => TASK_KIND_LABEL[kind]).join(' · ')}</p>
          </div>
        </div>
        {settings.codexEnabled && project.assistant !== 'local' && <CrewModels project={project} routes={[roleRoute(settings, project, role.id)]} />}
        <section>
          <h3>Responsibilities</h3>
          <ul>{role.duties.map((duty) => <li key={duty}>{duty}</li>)}</ul>
        </section>
        {role.writes.length > 0 && (
          <section>
            <h3>Documents</h3>
            <p>{role.writes.map((path) => templates?.find((t) => t.path === path)?.title ?? path).join(' · ')}</p>
          </section>
        )}
        {members.length > 0 && <p>On team · {members.map((member) => member.name).join(', ')}</p>}
        {error ? <p role="alert">{error}</p> : !file ? <Loading text="Loading skills" /> : <Skills file={file} open={setSkill} />}
      </div>
    </Window>
  );
}

function CrewModels({ project, routes }: { project: Project; routes: ModelRoute[] }) {
  return (
    <div className="crew-models">
      {routes.map(route => (
        <div key={route.group}>
          <strong>{routes.length > 1 ? GROUP_LABELS[route.group] : 'Codex'}</strong>
          <ModelBadge route={route} />
          <span>{route.model || 'Codex default'}</span>
        </div>
      ))}
      <Link to={'/p/' + project.id + '/settings'}>Model settings</Link>
    </div>
  );
}

export function TeamWindow({ project, onClose, department }: {
  project: Project;
  onClose: () => void;
  department: string | null;
}) {
  const state = useApp((s) => s.state)!;
  const advice = useAdvice(project.id);
  const back = useContext(WindowBack) ?? onClose;
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [hiring, setHiring] = useState(false);
  const team = employeesOf(state, project.id);
  const room = department && Object.hasOwn(DEPARTMENTS, department) ? department as DepartmentId : null;
  const members = team.filter((member) => !room || roleById(member.roleId)?.department === room);
  const assigned = (role: RoleDef) => team.filter((member) => member.roleId === role.id);
  const profile = params.get('profiles');
  const detail = HIRABLE_ROLES.find((role) => role.id === params.get('role'));
  const showProfiles = () => setParams({ profiles: '1' });
  const edit = (role: RoleDef) => setParams({ profiles: role.id });

  async function hire(role: RoleDef) {
    setHiring(true);
    await act(() => api.post<Employee>(`${P(project.id)}/team`, { roleId: role.id }), `${role.title} joined your team.`);
    setHiring(false);
  }

  // Existing projects can still have staff in retired roles. Keep their Markdown editable.
  const catalog = new Map(HIRABLE_ROLES.map((role) => [role.id, role]));
  if (profile) {
    for (const member of team) {
      const role = roleById(member.roleId);
      if (role && role.id !== 'orchestrator') catalog.set(role.id, role);
    }
    const role = catalog.get(profile);
    if (role) return (
      <ProfileEditor key={role.id} project={project} role={role} members={assigned(role)} onClose={onClose} onBack={back} />
    );
  }

  if (detail) return (
    <RoleDetails key={detail.id} project={project} role={detail} members={assigned(detail)} onBack={back} onClose={onClose}
      edit={() => edit(detail)} hire={() => void hire(detail)} busy={hiring} />
  );

  const selected = room ?? filter;
  const needle = query.trim().toLowerCase();
  const roles = [...catalog.values()].filter((role) =>
    (selected === 'all' || role.department === selected) &&
    (!needle || [role.title, role.tagline, ...role.duties, ...role.writes].join(' ').toLowerCase().includes(needle))
  );
  const groups = Object.entries(DEPARTMENTS).map(([id, department]) => ({
    id,
    ...department,
    roles: roles.filter(role => role.department === id).sort((a, b) =>
      (profile ? assigned(b).length - assigned(a).length : 0) || a.title.localeCompare(b.title, 'en')
    ),
  })).filter(group => group.roles.length > 0);

  const title = profile ? 'Agent profiles' : room ? DEPARTMENTS[room].title : 'Team';
  const routes = room ? [modelRoute(state.settings, project, room)] : [];
  if (room === 'art') routes.push(modelRoute(state.settings, project, '3d'));
  return (
    <Window key={title} title={title} icon={profile ? 'gear' : 'team'} onClose={onClose} size={room ? 'narrow' : 'wide'}>
      <div className="crew">
        {!room && !profile && <AgentPower project={project} team={team} advice={advice} />}
        {room && !profile && state.settings.codexEnabled && project.assistant !== 'local' && <CrewModels project={project} routes={routes} />}
        {!profile && members.length > 0 && (
          <section className="crew-roster">
            <h3>On team ({members.length})</h3>
            <div className="teamgrid">
              {members.map((employee) => {
                const role = roleById(employee.roleId);
                const running = employee.taskId && state.tasks.find(t => t.id === employee.taskId)?.modelRoute;
                const tone = employee.status === 'working' ? 'carpet' : employee.status === 'error' ? 'bad' : 'flat';
                return (
                  <button key={employee.id} type="button" className="member px px--flat" title="Find in office" onClick={() => {
                    useApp.setState({ selectedEmployeeId: employee.id });
                    onClose();
                  }}>
                    <Portrait employee={employee} size={36} />
                    <span className="member__text">
                      <strong>{employee.name}</strong>
                      <span className="soft">{role?.title}</span>
                    </span>
                    {running && <ModelBadge compact route={running} />}
                    <Badge tone={tone}>{EMPLOYEE_STATUS_LABEL[employee.status]}</Badge>
                  </button>
                );
              })}
            </div>
          </section>
        )}
        <div className="crew-tools">
          <h3>{profile ? 'Edit instructions' : 'Hire by role'}</h3>
          {!room && (
            <>
              <label className="px px--sunken">
                <select className="input" aria-label="Department" value={filter} onChange={(event) => setFilter(event.target.value)}>
                  <option value="all">All departments</option>
                  {Object.entries(DEPARTMENTS).map(([id, dept]) => <option value={id} key={id}>{dept.title}</option>)}
                </select>
              </label>
              <label className="search px px--sunken">
                <Icon name="search" px={1} />
                <input className="input" type="search" placeholder="Search roles" aria-label="Search roles"
                  value={query} onChange={(event) => setQuery(event.target.value)} />
              </label>
            </>
          )}
          {!profile && <Button size="sm" icon="gear" onClick={showProfiles}>Agent profiles</Button>}
        </div>
        <div className="crew-list">
          {groups.map(group => (
            <section className="crew-department" key={group.id}>
              {!room && <h4><i aria-hidden="true" style={{ backgroundColor: group.color }} />{group.title}</h4>}
              <ul aria-label={group.title + ' roles'}>
                {group.roles.map(role => {
                  const count = assigned(role).length;
                  return (
                    <li className="crew-role" key={role.id}>
                      <RolePortrait id={role.id} size={40} />
                      <div className="crew-summary">
                        <strong>{role.title}</strong>
                        <p className="soft">{role.tagline}</p>
                      </div>
                      {count > 0 && <small>{count} hired</small>}
                      <div className="crew-buttons">
                        {profile ? (
                          <button type="button" className="crew-link" onClick={() => edit(role)} aria-label={'Edit ' + role.title}>
                            <Icon name="pencil" px={1} />Edit
                          </button>
                        ) : (
                          <>
                            <button type="button" className="crew-link" aria-label={role.title + ' details'}
                              onClick={() => setParams({ role: role.id })}>Details</button>
                            <Button size="sm" variant="teal" disabled={hiring} icon="plus"
                              aria-label={'Hire ' + role.title} onClick={() => void hire(role)}>Hire</Button>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {!roles.length && <p className="soft">No matching roles. Try a different search.</p>}
        </div>
      </div>
    </Window>
  );
}
