import { ArtOffer } from './ArtOffer';
import { reviewNote } from '@shared/reviewNote';
import { nextStudioStep } from '../lib/nextStudioStep';
import { confirmStudio } from '../lib/studioRun';
import { sessionPath } from '../lib/codexLinks';
import { useId, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { taskRoute } from '@shared/models';
import { roleById } from '@shared/roles';
import type { AppState, Project, Reference, Task, TaskKind } from '@shared/types';
import { P, api, referenceFileUrl } from '../lib/api';
import { act, employeesOf, referencesOf, tasksOf, toast, useApp } from '../lib/store';
import { EMPLOYEE_STATUS_LABEL, fmtWhen, relWhen, TASK_COLUMNS, TASK_KIND_LABEL, TASK_STATUS_LABEL } from '../lib/format';
import { Badge, Button, MarkdownView, Portrait, taskTone } from '../ui/kit';
import { Icon } from '../ui/PixelArt';
import { Window } from '../ui/Window';
import { ModelBadge } from '../ui/ModelBadge';
import { TeamRunWindow } from './TeamRunWindow';
import { ReferencesDrawer, refName } from './References';
import '../styles/task-references.css';
import '../styles/task-review.css';

const KINDS = (Object.keys(TASK_KIND_LABEL) as TaskKind[]).filter((k) => k !== 'doc' && k !== 'review');
const referencePath = (image: Reference) => 'docs/references/' + image.filename;

// Keep the paths in the portable task description, so exports include them too.
function referenceBlock(images: Reference[]) {
  return images.length ? '**Image references**\n\n' + images.map((image) => '    ' + referencePath(image)).join('\n') : '';
}

function TaskImages({ project, images, onRemove }: {
  project: Project;
  images: Reference[];
  onRemove?: (id: string) => void;
}) {
  const [preview, setPreview] = useState<string>();
  return (
    <ul className="task-images" aria-label="Attached images">
      {images.map((image) => (
        <li key={image.id}>
          <button type="button" className="task-image" onClick={() => setPreview(image.id)}
            title={image.caption || refName(image)} aria-label={'View ' + refName(image)}>
            <img src={referenceFileUrl(project.id, image.id)} loading="lazy" alt="" />
            <span>{refName(image)}</span>
          </button>
          {onRemove && (
            <button type="button" className="task-detach" aria-label={'Remove ' + refName(image) + ' from task'}
              title="Remove from task" onClick={() => onRemove(image.id)}>
              <Icon name="close" px={1.5} />
            </button>
          )}
        </li>
      ))}
      {preview && <ReferencesDrawer project={project} initialId={preview} onClose={() => setPreview(undefined)} />}
    </ul>
  );
}

export function RunMode({ codex, onChange, disabled }: {
  codex: boolean;
  onChange: (value: boolean) => void;
  disabled: boolean;
}) {
  const enabled = useApp((s) => s.state?.settings.codexEnabled);
  if (!enabled) return null;
  return (
    <>
      <label className="row" style={{ gap: 6 }}>
        <input type="checkbox" checked={codex} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
        Use Codex once
      </label>
      {codex && (
        <p className="soft" role="status" style={{ width: '100%', fontSize: 16 }}>
          Uses tokens. Codex receives the task, game brief, interview, team, profile, skills and any linked document or image notes.
        </p>
      )}
    </>
  );
}

export function TasksWindow({ project, onClose }: { project: Project; onClose: () => void }) {
  const state = useApp((s) => s.state)!;
  const navigate = useNavigate();
  const tasks = tasksOf(state, project.id).slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const team = employeesOf(state, project.id);
  const location = useLocation();
  const step = nextStudioStep(project, state);
  const [params, setParams] = useSearchParams();
  const linkedId = params.get('task');
  const [openId, setOpenId] = useState<string | null>(() => location.state?.openTask ?? null);
  const [creating, setCreating] = useState(false);
  const [hideCancelled, setHideCancelled] = useState(true);

  const [history, setHistory] = useState(false);
  const completed = tasks.filter(t => t.status === 'done' ||
    (t.status === 'review' && t.docPath && state.docs[project.id]?.[t.docPath]?.status === 'approved'));
  const finished = new Set(completed.map(t => t.id));
  const visible = tasks.map(t => t.status !== 'done' && finished.has(t.id) ? { ...t, status: 'done' as const } : t).filter((t) => !hideCancelled || t.status !== 'cancelled');
  const open = tasks.find((t) => t.id === (linkedId ?? openId)) ?? null;
  const openCard = (task: Task) => {
    const item = state.gallery?.find(i => i.projectId === project.id && i.taskId === task.id && i.status === 'pending');
    if (item) navigate('/p/' + project.id + '/gallery?item=' + item.id);
    else setOpenId(task.id);
  };
  const closeTask = () => {
    setOpenId(null);
    if (linkedId) setParams({}, { replace: true });
  };
  const failed = visible.filter((t) => t.status === 'failed' || t.status === 'cancelled');
  const doneCount = completed.length;
  const working = team.filter((e) => e.status === 'working').length;
  const [launching, setLaunching] = useState(false);
  const target = tasks.find(t => step?.path === 'tasks?task=' + encodeURIComponent(t.id) &&
    t.assigneeId && t.status !== 'running' && t.status !== 'queued');
  const launch = async (task: Task) => {
    if (launching) return;
    setLaunching(true);
    const started = await act(() => queueStudioTask(project, task, state));
    setLaunching(false);
    if (started) navigate('/p/' + project.id, { replace: true });
  };
  const [advancing, setAdvancing] = useState(false);

  if (creating) return <NewTaskForm project={project} employeeId={location.state?.employeeId}
    onDone={() => setCreating(false)} onCreated={id => { setCreating(false); setOpenId(id); }} />;
  if (open) return <TaskModal key={open.id} project={project} task={open} onClose={closeTask}
    onHistory={history ? undefined : () => { closeTask(); setHistory(true); }} />;
  if (history) {
    const back = () => setHistory(false);
    const date = (task: Task) => state.gallery?.find(item => item.taskId === task.id)?.reviewedAt
      ?? task.finishedAt ?? task.createdAt;
    const entries = completed.map(task => ({ task, date: date(task) })).sort((a,b) => b.date.localeCompare(a.date));
    return <Window title="Task history" icon="checklist" onClose={back} onBack={back} size="wide">
      <div className="task-history">
        {entries.length === 0 && <p>Approved and completed tasks will appear here.</p>}
        {entries.map(({ task, date }) => (
          <button type="button" className="task-history__row" key={task.id} onClick={() => setOpenId(task.id)}>
            <span><strong>{task.title}</strong><Assignee task={task} /></span>
            <span className="soft">{TASK_KIND_LABEL[task.kind]} · {fmtWhen(date)}</span>
            <Icon name="arrowRight" />
          </button>
        ))}
      </div>
    </Window>;
  }

  if (params.get('run') === 'team') return <TeamRunWindow project={project} onClose={onClose} />;
  const advance = async (skipQA = false) => {
    if (advancing) return;
    setAdvancing(true);
    const result = await act(() => api.post<Project>(`${P(project.id)}/stage`, { skipQA }));
    setAdvancing(false);
    if (result?.stage === 'qa' && (project.engine !== 'roblox' || !team.some(e => ['qa-tester','release-engineer'].includes(e.roleId)))) navigate(`/p/${project.id}/team/qa`);
    if (result?.stage === 'release') navigate(`/p/${project.id}/roadmap`);
  };

  return (
    <Window
      title="Tasks"
      icon="checklist"
      onClose={onClose}
      size="wide"
      footer={
        <>
          <span className="soft task-progress">
            {doneCount} of {tasks.length} complete
            {working ? ` · ${working} working` : ''}
          </span>
          <Button variant="ghost" onClick={() => setHistory(true)}>History</Button>
          <span className="spacer" />
          {target ? <Button variant="teal" icon="play" disabled={launching} onClick={() => void launch(target)}
            title={target.title}>{launching ? 'Checking Studio…' : 'Run in Studio'}</Button> : step && !step.advance && <Button variant="carpet" icon="play" onClick={() => navigate('/p/' + project.id + '/' + step.path)}>{step.label}</Button>}
          {project.stage === 'development' && (!step || step.advance) && <>
            {project.engine !== 'roblox' && <Button disabled={advancing} onClick={() => void advance(true)}>Skip QA</Button>}
            <Button variant="carpet" disabled={advancing} onClick={() => void advance()}>{project.engine === 'roblox' ? 'Set up QA' : 'Choose testers'}</Button>
          </>}
          {project.stage === 'qa' && (!step || step.advance) && <Button variant="carpet" disabled={advancing} onClick={() => void advance()}>Prepare release</Button>}
          {project.stage === 'release' && <Button variant="carpet" icon="image" onClick={() => navigate(`/p/${project.id}/artwork`)}>Create store art</Button>}
        </>
      }
    >
      <div className="task-board">
        <div className="task-board__actions">
          <Button variant={hideCancelled ? 'carpet' : 'default'} onClick={() => setHideCancelled(!hideCancelled)} aria-pressed={hideCancelled}>
            Hide canceled
          </Button>
          <Button icon="team" onClick={() => navigate('?run=team')}>Run team</Button>
          <Button variant="carpet" icon="plus" onClick={() => setCreating(true)}>
            New task
          </Button>
        </div>

        <AutoApprove project={project} />
        {project.engine === 'roblox' && <p className="soft">
          {target ? <>Next up · <strong>{target.title}</strong><br />Open a copy of your place in Roblox Studio in Edit mode, then click Run in Studio below.</> :
            'Open Studio → Run development → Approve screenshots → Run QA → Approve playtest → Release'}
        </p>}
        {tasks.length === 0 ? (
          <div className="empty px px--paper">
            <Icon name="checklist" px={3} />
            <h3>No tasks yet</h3>
            <p className="soft">
              {project.stage === 'preproduction'
                ? 'Choose “Draft documents” in Docs to create a task for each template.'
                : 'Choose “New task” to give your team its first assignment.'}
            </p>
            {project.stage === 'preproduction' && (
              <Button icon="folder" onClick={() => navigate(`/p/${project.id}/docs`)}>
                Open Docs
              </Button>
            )}
          </div>
        ) : (
          <div className="kanban">
            {TASK_COLUMNS.map((column) => (
              <div key={column.id} className="kanban__col">
                <div className="kanban__title">
                  {column.title}
                  <span>{visible.filter((t) => column.statuses.includes(t.status)).length}</span>
                </div>
                {visible
                  .filter((t) => column.statuses.includes(t.status))
                  .map((task) => <TaskCard key={task.id} task={task} onOpen={() => openCard(task)} />)}
                {column.id === 'done' && failed.length > 0 && (
                  <>
                    <div className="kanban__title">{hideCancelled ? 'Failed' : 'Failed or canceled'}</div>
                    {failed.map((task) => <TaskCard key={task.id} task={task} onOpen={() => openCard(task)} />)}
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

    </Window>
  );
}

function Assignee({ task }: { task: Task }) {
  const employee = useApp((s) => (s.state ? s.state.employees.find((e) => e.id === task.assigneeId) : undefined));
  if (!employee) return <span className="muted">Unassigned</span>;
  return (
    <span className="row" style={{ gap: 6, fontSize: 15 }}>
      <Portrait employee={employee} size={22} />
      <span>
        {employee.name} · {roleById(employee.roleId)?.title}
      </span>
    </span>
  );
}

function AutoApprove({ project }: { project: Project }) {
  const [saving, setSaving] = useState(false);
  const toggle = async () => {
    const enabled = !project.autoApprove;
    if (enabled && !window.confirm('Automatically accept task results and retry temporary Codex failures once? Studio runs require a separate confirmation and a gameplay check. Retries use tokens. Turning it off will only affect future decisions.')) return;
    setSaving(true);
    await act(() => api.post(P(project.id) + '/auto-approve', { enabled }), enabled ? 'Auto-approve on' : 'Auto-approve off');
    setSaving(false);
  };
  return <button type="button" className="task-auto" role="switch" aria-checked={!!project.autoApprove}
    disabled={saving} onClick={toggle}>
    <span><strong>Auto-approve</strong><small>{project.autoApprove
      ? 'Start once. The assistant checks gameplay, assigns QA and retries fixes.'
      : 'You decide which results to accept.'}</small></span>
    <span className="task-switch">{saving ? '...' : project.autoApprove ? 'On' : 'Off'}</span>
  </button>;
}

function TaskCard({ task, onOpen }: { task: Task; onOpen: () => void }) {
  return (
    <button type="button" className={`taskcard px px--flat ${task.status === 'running' ? 'is-running' : ''}`} onClick={onOpen}>
      <span className="row" style={{ justifyContent: 'space-between' }}>
        <Badge tone={task.kind === 'doc' ? 'info' : 'flat'}>{TASK_KIND_LABEL[task.kind]}</Badge>
        {task.mode === 'codex' && <Badge tone="sticky">Codex {task.modelRoute && <ModelBadge compact route={task.modelRoute} />}</Badge>}
        <Badge tone={taskTone(task.status)}>{TASK_STATUS_LABEL[task.status]}</Badge>
      </span>
      <span className="taskcard__title">{task.title}</span>
      <Assignee task={task} />
      {task.status === 'review' && <span className="soft">{
        task.kind === 'doc' ? 'Open the draft' : 'Open to see the next step'
      }</span>}
    </button>
  );
}

async function queueStudioTask(project: Project, task: Task, state: AppState) {
  const role = employeesOf(state, project.id).find(e => e.id === task.assigneeId)?.roleId;
  const { model, tier } = taskRoute(state.settings, project, task, role);
  const session = await confirmStudio(project, [task]);
  if (!session) return false;
  await api.post(P(project.id) + '/tasks/' + task.id + '/run', { ...session, useCodex: true, model, tier });
  return true;
}

type Output = NonNullable<Task['imageKind']> | 'brief' | 'auto';
function suggestedImage(title: string): NonNullable<Task['imageKind']> {
  if (/icon|иконк|иконок|логотип|logo/i.test(title)) return 'icon';
  if (/texture|текстур/i.test(title)) return 'texture';
  if (/sprite|спрайт/i.test(title)) return 'sprite';
  return 'concept';
}
function ArtOutput({ value, change, title, locked }: { value: Output; change: (v: Output) => void; title: string; locked?: boolean }) {
  const labels = { icon: 'Game icon', concept: 'Concept art', texture: 'Texture', sprite: 'Sprite' };
  return <label className="field"><span className="field__label">Deliverable</span>
    <span className="px px--sunken"><select className="input" value={value} onChange={e => change(e.target.value as Output)}>
      {!locked && <option value="auto">Auto · {labels[suggestedImage(title)]}</option>}
      {Object.entries(labels).map(([id,label]) => <option key={id} value={id}>{label}</option>)}
      {!locked && <option value="brief">Written brief only</option>}
    </select></span>
  </label>;
}

function TaskModal({ project, task, onClose, onHistory }: { project: Project; task: Task; onClose: () => void; onHistory?: () => void }) {
  const state = useApp((s) => s.state)!;
  const navigate = useNavigate();
  const team = employeesOf(state, project.id);
  const base = `${P(project.id)}/tasks/${task.id}`;
  const running = task.status === 'running' || task.status === 'queued';
  const preview = state.gallery?.find(item => item.projectId === project.id && item.taskId === task.id);
  const previous = state.gallery?.find(item => item.projectId === project.id && item.revisionTaskId === task.id);
  const live = project.engine === 'roblox' && (task.kind === 'dev' || task.kind === 'qa');
  const godot = project.engine === 'godot' && (task.kind === 'dev' || task.kind === 'qa');
  const canSubmit = !live && (task.kind === 'art' || task.kind === 'dev') && ['backlog', 'review', 'done'].includes(task.status);
  const openPreview = (id: string) => navigate(`/p/${project.id}/gallery?item=${id}`);
  const approved = task.docPath && state.docs[project.id]?.[task.docPath]?.status === 'approved';
  const next = taskRoute(state.settings, project, task, team.find(e => e.id === task.assigneeId)?.roleId);
  const useCodex = project.assistant !== 'local' && state.settings.codexEnabled;
  const artist = team.find(e => e.id === task.assigneeId)?.roleId === 'artist-2d';
  const [output, setOutput] = useState<Output>();
  const deliverable = output ?? task.imageKind ?? (artist && task.createdBy === 'user' && !task.mode && !task.writtenBrief ? 'auto' : 'brief');
  const imageKind = task.kind === 'art' && deliverable !== 'brief' ? deliverable === 'auto' ? suggestedImage(task.title) : deliverable : undefined;
  const images = referencesOf(state, project.id)
    .filter((image) => image.kind === 'image' && task.description.includes(referencePath(image)));
  const block = referenceBlock(images);
  const details = block && task.description.endsWith(block)
    ? task.description.slice(0, -block.length).trimEnd() : task.description;
  const [gallery, setGallery] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const needsOwner = !task.assigneeId && !preview && !running;
  const ownerField = (
        <label className="field">
          <span className="field__label">Assignee</span>
          <span className="px px--sunken">
            <select
              className="input"
              value={task.assigneeId ?? ''}
              disabled={running || busy || Boolean(preview)}
              onChange={(event) => {
                setOutput(undefined);
                void act(() => api.patch(base, { assigneeId: event.target.value || null }), 'Assignment updated');
              }}
            >
              <option value="">Unassigned</option>
              {team.map((employee) => (
                <option key={employee.id} value={employee.id} disabled={employee.status !== 'idle' && employee.id !== task.assigneeId}>
                  {employee.name} · {roleById(employee.roleId)?.title} · {EMPLOYEE_STATUS_LABEL[employee.status]}
                </option>
              ))}
            </select>
          </span>
        </label>
  );
  const [showLogs, setShowLogs] = useState(false);
  const reviewing = task.status === 'review' && !approved;
  const approve = async () => {
    setBusy(true);
    await act(() => api.post(base + '/approve'), 'Approved');
    setBusy(false);
  };
  const run = async () => {
    if (!useCodex) return navigate('/p/' + project.id + '/settings');
    const status = task.docPath && state.docs[project.id]?.[task.docPath]?.status;
    if (task.kind === 'doc' && status !== 'empty' && !window.confirm('Replace this document with a new draft?')) return;
    setBusy(true);
    setProblem('');
    try {
      if (live) {
        if (!await queueStudioTask(project, task, state)) return;
        navigate('/p/' + project.id, { replace: true });
      } else {
        await api.post(base + '/run', { useCodex: true, imageKind, confirmImage: !!imageKind, model: next.model, tier: next.tier });
      }
      toast('Codex task queued', 'ok');
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Could not start this task.');
    } finally { setBusy(false); }
  };

  return (
    <Window
      title={task.title}
      onBack={onClose}
      icon={task.kind === 'review' ? 'search' : 'checklist'}
      onClose={onClose}
      size="narrow"
      footer={
        <>
          {onHistory && <Button variant="ghost" onClick={onHistory}>History</Button>}
          <span className="spacer" />
          {!running && ((reviewing && !task.docPath) || (live && !preview)) && <Button onClick={onClose}>Not now</Button>}
          {preview ? (
            <Button variant="carpet" icon="image" onClick={() => openPreview(preview.id)}>
              {preview.status === 'pending' ? (live ? 'Screenshots' : 'Review preview') : 'View decision'}
            </Button>
          ) : reviewing && !live ? (
            <>
              {task.docPath && <Button onClick={() => navigate('/p/' + project.id + '/docs?file=' + encodeURIComponent(task.docPath!))}>Read draft</Button>}
              <Button variant="teal" disabled={busy} onClick={approve}>{busy ? 'Approving…' : 'Approve'}</Button>
            </>
          ) : approved || task.status === 'done' ? <>
            {task.docPath && <Button onClick={() => navigate('/p/' + project.id + '/files?file=' + encodeURIComponent(task.docPath!))}>View document</Button>}
            {!task.docPath && task.files.some(file => file.endsWith('.md')) &&
              <Button onClick={() => navigate('/p/' + project.id + '/files?file=' + encodeURIComponent(task.files.find(file => file.endsWith('.md'))!))}>View result</Button>}
            <Button onClick={onClose}>Close</Button>
          </> : running ? (
            <Button icon="stop" onClick={() => void act(() => api.post(`${base}/cancel`), 'Task canceled')}>
              Cancel task
            </Button>
          ) : (
            <Button
              variant="teal"
              icon="play"
              onClick={run}
              disabled={Boolean(approved) || !task.assigneeId || busy}
              title={approved ? 'Reopen this document in Docs first' : task.assigneeId ? undefined : 'Assign a team member first'}
            >
              {busy ? (live ? 'Checking Studio…' : 'Starting…') : !useCodex ? 'Enable Codex' : imageKind ? imageKind === 'icon' ? 'Generate icon' : 'Generate image' : live ? 'Run in Studio' : godot ? task.kind === 'dev' ? 'Build with Codex' : 'Review code' : 'Run with Codex'}
            </Button>
          )}
        </>
      }
    >
      <div className="stack">
        <section className="task-decision">
          <Assignee task={task} />
          <h3>{running ? 'Work in progress' : preview?.status === 'pending'
            ? live ? 'Ready to check the game?' : 'Ready to review the preview?'
            : approved || task.status === 'done' ? 'All done'
            : task.status === 'cancelled' ? 'Task canceled'
            : task.status === 'failed' ? 'This task stopped early'
            : live ? task.kind === 'dev' ? 'Ready to build and play?' : 'Ready to test your game?'
            : reviewing ? 'Ready for your approval' : 'Ready to start?'}</h3>
          {running ? <p role="status">{live ? 'Keep Studio open. The assistant is following this task.' : 'Your teammate is working on this task.'}</p>
            : preview ? <p>{preview.status === 'pending' ? live ? 'The game ran in Studio. Check the screenshots before accepting the result.' : 'Check the preview and accept it or ask for changes.' : 'You can revisit the decision below.'}</p>
            : live ? <>
              <p>{reviewing ? 'The game has not been run yet. ' : ''}Open a copy of your game in Roblox Studio in Edit mode. Choose <strong>Run in Studio</strong> and confirm the place. This uses Codex tokens.</p>
              {!(project.assistant !== 'local' && state.settings.codexEnabled) && <Button onClick={() => navigate('/p/' + project.id + '/settings')}>Enable Codex in Settings</Button>}
              <Button variant="ghost" onClick={() => navigate('/p/' + project.id + '/server')}>Check Studio connection</Button>
            </> : godot ? <>
              <p>{task.kind === 'qa' ? 'Codex checks the Godot source. Play the game yourself to verify the result.' :
                task.files?.includes('godot/project.godot') ? 'Review Main.gd, import godot/project.godot in Godot 4 and press F5 to play. No automatic playtest.' :
                'Codex writes a local Godot 4 project. The editor and MCP can stay offline.'}</p>
              {task.files?.includes('godot/project.godot') && <Button icon="folder" onClick={() => void act(() => api.post('/api/reveal', { path: project.folder + '/godot/project.godot' }))}>Show project.godot</Button>}
              {!useCodex && <Button onClick={() => navigate('/p/' + project.id + '/settings')}>Enable Codex in Settings</Button>}
            </> : reviewing ? <p>{task.docPath ? 'Read the draft or accept it now.' : 'Accept this result or come back later.'}</p>
            : task.status === 'failed' ? <p>Check the activity below before trying again.</p> : null}
        </section>
        {!running && !preview && task.kind === 'art' && useCodex &&
          <ArtOutput value={deliverable} change={setOutput} title={task.title} locked={!!task.imageKind} />}
        {!running && imageKind && useCodex && !preview && <p className="soft">Generate one image with Codex. This uses your image allowance.{images.length > 0 && ' Attached reference images will be sent to Codex.'}{previous ? ' The previous preview and revision notes will be sent.' : ''}</p>}
        {!running && task.kind === 'dev' && ['review', 'done'].includes(task.status) && <ArtOffer project={project} stage="update" />}
        {!running && !preview && !imageKind && useCodex && !live && !godot && <p className="soft">Running this task uses Codex tokens.</p>}
        {problem && <div role="alert" className="sticky px px--sticky">{problem}</div>}
        {project.assistant !== 'local' && state.settings.codexEnabled && task.mode === 'codex' &&
          <div><Button icon="chat" variant="ghost" onClick={() => navigate(sessionPath(project, 'task-' + task.id))}>View Codex session</Button></div>}
        {running && task.log.findLast(e => e.kind === 'handoff')?.text}
        {preview?.playtest?.verdict === 'fail' && <p>{reviewNote(preview.playtest.reason)}</p>}
        {!imageKind && <AutoApprove project={project} />}
        {needsOwner && ownerField}
        <details className="task-logs" onToggle={event => setShowLogs(event.currentTarget.open)}>
          <summary>Task details, files &amp; activity</summary>
          {showLogs && <>
          <div className="stack">
          <div className="row">
            <Badge tone={taskTone(task.status)}>{TASK_STATUS_LABEL[task.status]}</Badge>
            <Badge tone="info">{TASK_KIND_LABEL[task.kind]}</Badge>
            {task.modelRoute && <ModelBadge route={task.modelRoute} />}
            <span className="soft">Created {relWhen(task.createdAt)}</span>
          </div>
        {!needsOwner && ownerField}
        {(project.assistant !== 'local' && state.settings.codexEnabled) && !running && !approved && !preview && (
          <div className="run-preview">
            {task.assigneeId && <div className="row">Next Codex run <ModelBadge route={next} />{next.model || 'Codex default'}</div>}

          </div>
        )}
        {!live && !preview && !approved && (reviewing || task.status === 'done') && <div className="stack">
          <Button disabled={busy || !task.assigneeId} onClick={run}>{!useCodex ? 'Enable Codex' : imageKind ? 'Generate image' : 'Run again with Codex'}</Button>
        </div>}
        {(previous || (canSubmit && !preview)) && <div className="row">
          {previous && <Button onClick={() => openPreview(previous.id)}>Previous version</Button>}
          {canSubmit && !preview && <Button variant="carpet" icon="upload"
            onClick={() => navigate(`/p/${project.id}/gallery?submit=${task.id}`)}>
            Submit preview
          </Button>}
        </div>}
        {details && <MarkdownView text={details} className="doc doc--small" />}
        {(images.length > 0 || task.kind === 'art') && (
          <section className="task-references">
            <div className="row">
              <strong>Image references · {images.length}</strong>
              <Button icon="image" onClick={() => setGallery(true)}>View references</Button>
            </div>
            {images.length > 0 && <TaskImages project={project} images={images} />}
            {gallery && <ReferencesDrawer project={project} onClose={() => setGallery(false)} />}
          </section>
        )}
        {!team.length && (
          <div className="row">
            <span className="soft">Hire a teammate to run this task.</span>
            <Button icon="team" onClick={() => navigate(`/p/${project.id}/team`)}>Open Team</Button>
          </div>
        )}
        {task.docPath && <code>{task.docPath}</code>}
        {task.summary && (
          <div className="sticky px px--sticky">
            <strong>{live && !task.studioId ? 'Previous draft · Not run in Studio' : 'Result'}</strong>
            <p>{task.summary}</p>
          </div>
        )}
        {task.files.length > 0 && (
          <div>
            <div className="soft">Files</div>
            {task.files.map((file) => (
              <div key={file} className="row">
                <code>{file}</code>
                {file.startsWith('docs/worknotes/') && !file.endsWith('.md') && (
                  <Button icon="folder" onClick={() => void act(() => api.post('/api/reveal', { path: project.folder + '/' + file }))}>
                    Show in folder
                  </Button>
                )}
                {file.startsWith('docs/') && file.endsWith('.md') && (
                  <Button icon="doc" onClick={() => navigate(`/p/${project.id}/files?file=${encodeURIComponent(file)}`)}>
                    Open in Files
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
        <section>
          <h3 className="section-title">Activity</h3>
          {task.log.length === 0 && <p className="soft">Run this task to see progress here.</p>}
          {task.log.map((item) => (
            <div key={item.id} className={`logline logline--${item.kind}`}>
              <i />
              <span>
                <span className="muted" style={{ fontSize: 13 }}>
                  {fmtWhen(item.ts)}{' '}
                </span>
                {item.text}
              </span>
            </div>
          ))}
        </section>
          </div>
          <Button onClick={() => void act(() => api.del(base), 'Task deleted').then((ok) => ok && onClose())} disabled={running || busy || preview?.status === 'pending'}>
            <Icon name="trash" /> Delete
          </Button>
          </>}
        </details>
      </div>
    </Window>
  );
}

function NewTaskForm({ project, onDone, employeeId, onCreated }: { project: Project; onDone: () => void; employeeId?: string; onCreated: (id: string) => void }) {
  const formId = useId();
  const state = useApp((s) => s.state)!;
  const team = employeesOf(state, project.id);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const initial = team.find(e => e.id === employeeId);
  const dept = initial && roleById(initial.roleId)?.department;
  const [kind, setKind] = useState<TaskKind>(dept === 'art' || dept === 'qa' || dept === 'audio' ? dept : dept === 'content' ? 'copy' : dept === 'marketing' ? 'research' : 'dev');
  const [assigneeId, setAssigneeId] = useState(initial?.id ?? '');
  const [output, setOutput] = useState<Output>(initial?.roleId === 'artist-2d' ? 'auto' : 'brief');
  const imageKind = kind !== 'art' || output === 'brief' ? undefined : output === 'auto' ? suggestedImage(title) : output;
  const [selected, setSelected] = useState<string[]>([]);
  const [gallery, setGallery] = useState(false);
  const [busy, setBusy] = useState(false);
  const images = referencesOf(state, project.id).filter((r) => r.kind === 'image' && selected.includes(r.id));
  const details = [description.trim(), referenceBlock(images)].filter(Boolean).join('\n\n');
  const isArtist = (id: string) => {
    const person = team.find((member) => member.id === id);
    return person && roleById(person.roleId)?.department === 'art';
  };
  const wantsImages = kind === 'art' || isArtist(assigneeId);
  const route = taskRoute(state.settings, project, { kind }, team.find(e => e.id === assigneeId)?.roleId);

  function attach(image: Reference) {
    if (selected.includes(image.id)) return toast('This image is already attached.');
    setSelected((ids) => [...ids, image.id]);
  }

  const create = async () => {
    if (busy || details.length > 5000 || !title.trim()) return;
    setBusy(true);
    const task = await act(
      () => api.post<Task>(`${P(project.id)}/tasks`, { title, description: details, kind, imageKind, writtenBrief: kind === 'art' && !imageKind, assigneeId: assigneeId || null }),
      'Task created',
    );
    setBusy(false);
    if (task) onCreated(task.id);
  };

  return (
    <Window title="New task" onBack={onDone} icon="plus" size="narrow" onClose={onDone} footer={<>
      <Button onClick={onDone} disabled={busy}>Cancel</Button>
      <span className="spacer" />
      <Button variant="teal" icon="plus" type="submit" form={formId} disabled={busy || !title.trim() || details.length > 5000}>
        {busy ? 'Creating…' : 'Create task'}
      </Button>
    </>}>
      <form
        id={formId}
        className="task-create"
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
      >
        <p className="soft">{kind === 'art' ? 'Create the assignment, then start it from the task. Images go to Gallery for your approval.' : project.engine === 'roblox' ? 'Development and QA run in Roblox Studio with Codex. Open your place before running the task.' : project.engine === 'godot' ? 'Build local Godot 4 files with Codex or request a static code review.' : 'Create a task first. Start it separately with Codex.'}</p>
        <div className="task-create__fields">
          <label className="field">
            <span className="field__label">Task title</span>
            <span className="px px--sunken">
              <input className="input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Build a pause menu" maxLength={120} autoFocus />
            </span>
          </label>
          <label className="field">
            <span className="field__label">Type</span>
            <span className="px px--sunken">
              <select className="input" value={kind} onChange={(event) => {
                const next = event.target.value as TaskKind;
                if (next === 'art') setOutput('auto');
                setKind(next);
              }}>
                {KINDS.map((k) => (
                  <option key={k} value={k}>
                    {TASK_KIND_LABEL[k]}
                  </option>
                ))}
              </select>
            </span>
          </label>
          <label className="field">
            <span className="field__label">Assignee</span>
            <span className="px px--sunken">
              <select className="input" value={assigneeId} onChange={(event) => {
                const next = event.target.value;
                if (isArtist(next)) {
                  setKind('art');
                  setOutput(team.find(e => e.id === next)?.roleId === 'artist-2d' ? 'auto' : 'brief');
                }
                setAssigneeId(next);
              }}>
                <option value="">Assign later</option>
                {team.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.name} · {roleById(employee.roleId)?.title}
                  </option>
                ))}
              </select>
            </span>
          </label>
        </div>
        {kind === 'art' && <ArtOutput title={title} value={output} change={setOutput} />}
        <label className="field task-create__details">
          <span className="field__label">Details</span>
          <span className="px px--sunken">
            <textarea
              className="input"
              rows={3}
              maxLength={5000}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Describe the result you want and link to any related documents."
            />
          </span>
        </label>
        {(project.assistant !== 'local' && state.settings.codexEnabled) && assigneeId && <p className="run-preview row">Codex model <ModelBadge route={route} />{route.model || 'Codex default'}</p>}
        {(wantsImages || images.length > 0) && (
          <section className="task-references">
            <div className="row">
              <strong>Image references · {images.length}</strong>
              <Button icon="image" onClick={() => setGallery(true)}>
                {images.length ? 'Attach another' : 'Attach images'}
              </Button>
            </div>
            {images.length > 0 && <TaskImages project={project} images={images}
              onRemove={(id) => setSelected((ids) => ids.filter((existing) => existing !== id))} />}
          </section>
        )}
        {gallery && <ReferencesDrawer project={project} onClose={() => setGallery(false)} onPick={attach} action="Attach" />}
        {details.length > 5000 && <p role="alert">Shorten the details or remove images. The text and paths exceed 5,000 characters.</p>}
      </form>
    </Window>
  );
}
