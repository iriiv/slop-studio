import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useNavigationType, useParams } from 'react-router';
import type { RoomId } from '@shared/roles';
import { ProjectChecklist } from './ProjectChecklist';
import type { Project } from '@shared/types';
import { api, P } from '../lib/api';
import type { IconName } from '../pixel/icons';
import { act, pendingReviews, useApp, useAssistantEnabled, useToolChecks } from '../lib/store';
import { BuildSetup } from './PlanningDesk';
import { OfficeView } from '../office/OfficeView';
import { Icon, StudioLogo } from '../ui/PixelArt';
import { Loading } from '../ui/kit';
import { DocsWindow } from '../windows/DocsWindow';
import { InterviewWindow } from '../windows/InterviewWindow';
import { ReceptionWindow } from '../windows/ReceptionWindow';
import { ServerWindow } from '../windows/ServerWindow';
import { SettingsPanel } from '../screens/SettingsPanel';
import { TasksWindow } from '../windows/TasksWindow';
import { TeamWindow } from '../windows/TeamWindow';
import { RoadmapWindow } from '../windows/RoadmapWindow';
import { GamePlanWindow } from '../windows/GamePlanWindow';
import { SessionsWindow } from '../windows/SessionsWindow';
import { ArtworkWindow } from '../windows/ArtworkWindow';
import { Window, WindowBack, ShortcutGuard, type BeforeShortcut } from '../ui/Window';
import { ReferencesDrawer } from '../windows/References';
import { OfficeToolbar } from './OfficeToolbar';
import { CreatorDialog } from '../office/CreatorDialog';

export const WINDOWS = ['plan', 'build', 'roadmap', 'sessions', 'references', 'gallery', 'files', 'export', 'artwork', 'reception', 'interview', 'team', 'docs', 'tasks', 'server', 'settings', 'creator'] as const;
export type WindowId = (typeof WINDOWS)[number];

const ROOMS: Record<RoomId, string> = {
  reception: 'reception',
  orchestrator: 'interview',
  meeting: 'interview',
  design: 'team/design',
  marketing: 'team/marketing',
  art: 'team/art',
  dev: 'team/dev',
  audio: 'team/audio',
  copy: 'team/content',
  qa: 'team/qa',
  review: 'tasks',
  kitchen: 'creator',
  gallery: 'gallery',
  archive: 'docs',
  server: 'server',
};

const MENU: { group: string; items: [string, IconName, string][] }[] = [
  { group: 'Project', items: [
    ['', 'office', 'Office'],
    ['plan', 'checklist', 'Game plan'],
    ['build', 'play', 'Build setup'],
    ['roadmap?chat=1', 'chat', 'Ask assistant'],
    ['sessions', 'resume', 'Codex sessions'],
    ['roadmap', 'checklist', 'Game roadmap'],
    ['interview', 'bulb', 'Reception'],
    ['references', 'image', 'References'],
    ['reception', 'bell', 'Project details'],
  ] },
  { group: 'Production', items: [
    ['team', 'team', 'Team & hiring'],
    ['team?profiles=1', 'user', 'Agent profiles'],
    ['tasks', 'checklist', 'Tasks'],
    ['gallery', 'image', 'Gallery'],
    ['docs', 'folder', 'Documents'],
    ['files', 'doc', 'Markdown library'],
    ['artwork', 'image', 'Store artwork'],
    ['export', 'upload', 'Export & handoff'],
  ] },
  { group: 'Studio', items: [
    ['server', 'server', 'Tools & connections'],
    ['settings', 'gear', 'Settings'],
    ['creator', 'coffee', 'Meet the creator'],
  ] },
];

export default function ProjectShell() {
  const { projectId, win: routeWindow, dept } = useParams();
  const win = dept ? 'team' : routeWindow;
  const state = useApp((s) => s.state);
  const navigate = useNavigate();
  const { search, key } = useLocation();
  const query = new URLSearchParams(search);
  const chat = win === 'roadmap' && query.get('chat') === '1';
  const itemId = query.get('item');
  const uploadTask = query.get('submit');
  const action = useNavigationType();
  const trail = useRef<string[]>([]);
  const beforeShortcut = useRef<BeforeShortcut | null>(null);
  useLayoutEffect(() => {
    // Only travel back inside this office, including on deep links and reloads.
    const prior = trail.current.indexOf(key);
    if (!win) trail.current = [];
    else if (prior !== -1) trail.current.length = prior + 1;
    else if (action === 'REPLACE' && trail.current.length) trail.current[trail.current.length - 1] = key;
    else trail.current.push(key);
  }, [win, key, action]);
  useEffect(() => {
    if (chat && window.matchMedia('(pointer: fine)').matches) {
      document.querySelector<HTMLElement>('.advisor textarea')?.focus({ preventScroll: true });
    }
  }, [key, chat]);

  const openRoom = useCallback((room: RoomId) => {
    const studio = useApp.getState().state;
    const path = room === 'gallery' && studio && projectId && !pendingReviews(studio, projectId)
      ? 'references' : ROOMS[room];
    const current = studio?.projects.find(p => p.id === projectId);
    const planning = current?.workspace === 'plan' && !current.starterTeamAdded
      && projectId && studio?.interviews[projectId]?.status !== 'done';
    if (path) navigate('/p/' + projectId + '/' + (planning && (path.startsWith('team/') || path === 'tasks') ? 'interview' : path));
  }, [navigate, projectId]);

  const project = state && projectId ? state.projects.find((p) => p.id === projectId) : undefined;
  const assistant = useAssistantEnabled(project);
  // Tools and Build setup have their own checks, even for a local project.
  useToolChecks(assistant && win !== 'server' && win !== 'build');
  const needsModels = assistant && !state?.settings.autoModels;
  useEffect(() => {
    if (needsModels) void api.get('/api/codex/models').catch(() => { /* Keep the Codex default offline. */ });
  }, [needsModels]);

  const needsTeam = project && !project.starterTeamAdded && state?.interviews[project.id]?.status === 'done';
  useEffect(() => {
    if (projectId && needsTeam) void act(() => api.post(P(projectId) + '/starter-team'));
  }, [projectId, needsTeam]);

  if (!state) {
    return (
      <div style={{ height: '100%', display: 'grid', placeItems: 'center' }}>
        <Loading text="Connecting to your local server" />
      </div>
    );
  }
  if (!project) return <Navigate to="/" replace />;

  const active = (dept ? 'team/' + dept : win ?? '') + search;
  const go = (path: string) => {
    if (path !== active) navigate('/p/' + project.id + (path ? '/' + path : ''));
  };
  const close = () => go('');
  const shortcut = (path: string) => {
    if (path === active) return;
    const proceed = () => path === '/' ? navigate('/') : go(path);
    if (beforeShortcut.current) beforeShortcut.current(proceed);
    else proceed();
  };
  const back = () => trail.current.length > 1 ? navigate(-1) : close();
  const valid = win && (WINDOWS as readonly string[]).includes(win) ? (win as WindowId) : null;
  const windowProps = { project, onClose: close };


  return (
    <div className="app">
      <Hud key={project.id} project={project} active={active} go={shortcut} />
      <WindowBack.Provider value={back}>
        <ShortcutGuard.Provider value={beforeShortcut}>
          <main className="main" key={'main-' + project.id}>
            {!win && <OfficeToolbar project={project} go={go} />}
            <OfficeView projectId={project.id} onOpenRoom={openRoom} />
            {win && !valid && <Navigate to={`/p/${project.id}`} replace />}
            {valid === 'creator' && <CreatorDialog onClose={back} />}
            {valid && valid !== 'references' && valid !== 'gallery' && valid !== 'creator' && <div className="panel-stack">
              {valid === 'plan' && <GamePlanWindow {...windowProps} />}
              {(valid === 'roadmap' || valid === 'export') && <RoadmapWindow {...windowProps} />}
              {valid === 'sessions' && (project.assistant === 'local' ? <Navigate to={`/p/${project.id}`} replace /> :
                <SessionsWindow key={String(state.settings.codexProjectContext) + state.settings.codexEnabled} {...windowProps} />)}
              {valid === 'build' && <BuildSetup {...windowProps} />}
              {valid === 'files' && <DocsWindow library {...windowProps} />}
              {valid === 'artwork' && <ArtworkWindow {...windowProps} />}
              {valid === 'reception' && <ReceptionWindow {...windowProps} />}
              {valid === 'interview' && <InterviewWindow {...windowProps} />}
              {valid === 'team' && <TeamWindow key={dept} {...windowProps} department={dept ?? null} />}
              {valid === 'docs' && <DocsWindow {...windowProps} />}
              {valid === 'tasks' && <TasksWindow {...windowProps} />}
              {valid === 'server' && <ServerWindow onClose={close} />}
              {valid === 'settings' && (
                <Window title="Settings" icon="gear" onClose={close} size="narrow">
                  <SettingsPanel />
                </Window>
              )}
            </div>}
            {(valid === 'gallery' || valid === 'references') && <ReferencesDrawer key={key} project={project}
              initialTab={valid === 'gallery' ? 'review' : 'references'}
              initialPage={valid !== 'gallery' ? null : itemId ? { itemId } : uploadTask ? { submit: true, taskId: uploadTask } : null}
              onClose={back} />}
          </main>
        </ShortcutGuard.Provider>
      </WindowBack.Provider>
    </div>
  );
}

function ProjectTitle({ project }: { project: Project }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (draft === null) return (
    <button type="button" className="hud__project" onClick={() => setDraft(project.name)}
      title={'Rename ' + project.name} aria-label={'Rename project ' + project.name}>
      <span>{project.name}</span><Icon name="pencil" px={1.5} />
    </button>
  );

  const save = async () => {
    if (!draft.trim() || saving) return;
    setSaving(true);
    if (draft.trim() === project.name || await act(() => api.patch(P(project.id), { name: draft.trim() }), 'Project renamed')) {
      setDraft(null);
    }
    setSaving(false);
  };
  return (
    <form className="hud__rename" onSubmit={(e) => { e.preventDefault(); void save(); }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
          e.stopPropagation();
          setDraft(null);
        }
      }}>
      <input aria-label="Project name" value={draft} maxLength={80} autoFocus disabled={saving}
        onFocus={(e) => e.target.select()} onChange={(e) => setDraft(e.target.value)} />
      <button type="submit" title="Save name (Enter)" aria-label="Save name" disabled={!draft.trim() || saving}><Icon name="check" /></button>
      <button type="button" title="Cancel rename (Esc)" aria-label="Cancel rename" disabled={saving} onClick={() => setDraft(null)}><Icon name="close" /></button>
    </form>
  );
}

function Hud({ project, active, go }: { project: Project; active: string; go: (path: string) => void }) {
  const assistant = useAssistantEnabled(project);
  const drawer = useRef<HTMLDialogElement>(null);
  const [references, setReferences] = useState(false);
  const reviews = useApp(s => pendingReviews(s.state!, project.id));

  const team = useApp((s) => s.state!.employees).filter((e) => e.projectId === project.id);
  const busy = team.filter((e) => e.status === 'working').length;
  const running = useApp((s) => s.state!.tasks.filter((t) =>
    t.projectId === project.id && (t.status === 'running' || t.status === 'queued')).length);
  const hires = useApp((s) => s.advice[project.id]?.hires.length ?? 0);
  const intake = useApp(s => project.workspace === 'plan' && !project.starterTeamAdded && s.state!.interviews[project.id]?.status !== 'done');
  const interviewing = useApp((s) => s.state!.interviews[project.id]?.status === 'active');
  const badges: Record<string, number | string> = { tasks: running, team: hires, gallery: reviews, interview: interviewing ? 'Resume' : '' };
  const teamLabel = busy + ' of ' + team.length + ' agents working';
  useEffect(() => { drawer.current?.close(); }, [active]);

  return (
    <header className={active ? 'hud hud--panel' : 'hud'}>
      {!active && <>
        <button type="button" className="hud__home" onClick={() => go('/')} title="All studios" aria-label="All studios">
          <Icon name="arrowLeft" /><StudioLogo size={32} />
        </button>
        <div className="hud__game">
          <ProjectTitle project={project} />
        </div>
        <ProjectChecklist key={project.id} project={project} go={go} />
        {!intake && <button type="button" className="hud__team" title={teamLabel} aria-label={'View team. ' + teamLabel} onClick={() => go('team')}>
          <Icon name="user" px={1.5} />{busy}/{team.length}
        </button>}
      </>}
      {references && <ReferencesDrawer project={project} initialTab="references" onClose={() => setReferences(false)} />}
      <button type="button" className="hud__menu" aria-label="Open studio menu" aria-haspopup="dialog"
        title="Studio menu" onClick={() => drawer.current?.showModal()}>
        <span />
      </button>
      <dialog ref={drawer} className="studio-drawer" aria-label="Studio menu"
        onClick={(event) => { if (event.currentTarget === event.target) drawer.current?.close(); }}>
        <nav aria-label="Studio navigation">
          <header>
            <StudioLogo size={30} />
            <h2>Studio menu</h2>
            <button type="button" aria-label="Close menu" onClick={() => drawer.current?.close()}><Icon name="close" /></button>
          </header>
          {MENU.map(({ group, items }) => (
            <section key={group}>
              <h3>{group}</h3>
              {items.filter(([path]) => {
                if (path === 'roadmap?chat=1') return assistant;
                if (path === 'sessions') return project.assistant !== 'local';
                return !intake || !['team', 'team?profiles=1', 'tasks', 'artwork', 'docs', 'build'].includes(path);
              }).map(([path, icon, label]) => (
                <button key={path} type="button" aria-current={active === path ? 'page' : undefined}
                  onClick={() => { drawer.current?.close(); if (path === 'references') setReferences(true); else go(path); }}>
                  <Icon name={path === 'interview' && interviewing ? 'resume' : icon} />
                  {label}
                  {Boolean(badges[path]) && <b>{badges[path]}</b>}
                </button>
              ))}
            </section>
          ))}
        </nav>
      </dialog>
    </header>
  );
}
