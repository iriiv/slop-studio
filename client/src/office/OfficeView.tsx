import { previewTeam, usePowerDraft } from '../lib/powerDraft';
import { WorkFeed } from './WorkFeed';
import { employeeSignals, positionSignals, type EmployeeSignal } from './employeeSignals';
import './employeeSignals.css';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Radio } from './Radio';
import { useNavigate, useParams } from 'react-router';
import { roleById, type RoomId } from '@shared/roles';
import { modelRoute, roleRoute } from '@shared/models';
import { planItems } from '@shared/gamePlan';
import type { Employee, Project } from '@shared/types';
import { API_BASE, P, api } from '../lib/api';
import { act, employeesOf, latestLog, pendingReviews, tasksOf, useAdvice, useApp, useAssistantEnabled } from '../lib/store';
import { EMPLOYEE_STATUS_LABEL, TASK_STATUS_LABEL, clampText } from '../lib/format';
import { lookFor, orchestratorLook } from '../pixel/looks';
import { AgentPower } from '../ui/AgentPower';
import { ModelBadge, modelDescription } from '../ui/ModelBadge';
import { OfficeScene } from '../scene/scene';
import { ROOMS, roomIds, departmentRoom, roomModelGroup, type OfficeId } from '../scene/map';
import { Icon, PixelArt } from '../ui/PixelArt';
import { Badge, Button, Portrait, taskTone } from '../ui/kit';

const pictograms: Record<OfficeId, string[]> = {
  orchestrator: ['...###...','....#....','..#####..','.#.....#.','#.......#','#########','.........','#########','.........'],
  design: ['...###...','..#####..','.##...##.','.#.....#.','.##...##.','..#####..','...###...','.........','...###...'],
  art: ['.......##','......###','.....###.','....###..','...###...','.##.#....','####.....','###......','##.......'],
  dev: ['.....#...','..#..#...','.##..#.##','##..#...#','#...#..##','##..#..#.','.###..#..','...#.....','...#.....'],
  qa: ['.........','.......##','......###','.....###.','#...###..','##.###...','.####....','..##.....','.........'],
  audio: ['.....#...','..#..#...','..##.##..','#.##.##.#','#.##.##.#','#.##.##.#','..##.##..','..#..#...','.....#...'],
  copy: ['.####....','.#..##...','.#..###..','.#....#..','.####.#..','.#....#..','.####.#..','.#....#..','.######..'],
  marketing: ['.......#.','......##.','....####.','########.','########.','....####.','.##...##.','..##...#.','.........'],
};

const galleryIcon = ['#########','#.......#','#....##.#','#.##.##.#','#.##....#','#####..##','#########','#.......#','#########'];

function positionLabel(node: HTMLButtonElement | null | undefined, x: number, y: number, active: boolean) {
  if (!node) return;
  const transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -65%)`;
  if (node.style.transform !== transform) node.style.transform = transform;
  node.classList.toggle('is-hovered', active);
  node.style.visibility = 'visible';
}

export function OfficeView({ projectId, onOpenRoom }: { projectId: string; onOpenRoom: (room: RoomId) => void }) {
  const state = useApp((s) => s.state);
  const selectedId = useApp((s) => s.selectedEmployeeId);
  const advice = useAdvice(projectId);
  const project = state?.projects.find((p) => p.id === projectId);
  const navigate = useNavigate();
  const interview = state?.interviews[projectId]?.status;
  const intake = project?.workspace === 'plan' && !project.starterTeamAdded && interview !== 'done';
  const assistant = useAssistantEnabled(project);
  const reception = intake || !assistant;
  const action = !reception ? 'Ask assistant' : interview === 'active' ? 'Resume interview'
    : interview === 'done' ? 'View game plan' : 'Start at Reception';
  const actionIcon = !reception ? 'chat' : interview === 'done' ? 'checklist' : 'resume';
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<OfficeScene | null>(null);
  const [radio, setRadio] = useState<'off' | 'mini' | 'open'>('off');
  const onPlayback = useCallback((active: boolean) => sceneRef.current?.setPlaying(active), []);
  const nodes = useRef(new Map<OfficeId, HTMLButtonElement>());
  const signalNodes = useRef(new Map<string, HTMLButtonElement>());
  const signals = useMemo(() => state ? employeeSignals(state, projectId) : new Map<string, EmployeeSignal>(), [state, projectId]);
  const galleryLabel = useRef<HTMLButtonElement>(null);
  const planLabel = useRef<HTMLButtonElement>(null);
  const tooltip = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(100);
  const openPlan = () => {
    useApp.setState({ selectedEmployeeId: null });
    navigate('/p/' + projectId + '/plan');
  };
  const openRoom = useEffectEvent((room: RoomId | 'plan', person?: string) => {
    if (room === 'plan') openPlan();
    else if (!reception && person === 'orchestrator') navigate('/p/' + projectId + '/roadmap?chat=1');
    else onOpenRoom(room);
  });
  const { win, dept } = useParams();
  const blocked = Boolean(win || dept);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const host = canvas.parentElement!;
    const scene = new OfficeScene(canvas);
    sceneRef.current = scene;
    const resize = () => {
      const toolbarHeight = parseFloat(getComputedStyle(host).getPropertyValue('--office-top')) || 0;
      scene.resize(host.clientWidth, host.clientHeight, Math.min(window.devicePixelRatio || 1, 2), toolbarHeight);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    let prevZoom = 100;
    let prevWidth = 0;
    scene.onSignals = anchors => positionSignals(signalNodes.current, anchors);
    scene.onFeatureLabel = (id, x, y, active) => positionLabel(id === 'plan' ? planLabel.current : galleryLabel.current, x, y, active);
    scene.onOverlays = (positions, ratio, { width, size }) => {
      if (prevWidth !== width) {
        prevWidth = width;
        host.style.setProperty('--label-width', width + 'px');
        host.dataset.labelSize = size;
      }
      for (const { id, x, y, active } of positions) {
        positionLabel(nodes.current.get(id), x, y, active);
      }
      const percent = Math.round(ratio * 100);
      if (percent !== prevZoom) {
        prevZoom = percent;
        setZoom(percent);
      }
    };
    scene.onTooltip = (at, name, line) => {
      const tip = tooltip.current!;
      tip.hidden = !at;
      if (!at) return;
      if (tip.children[0].textContent !== name) tip.children[0].textContent = name || '';
      if (tip.children[1].textContent !== line) tip.children[1].textContent = line || '';
      const x = Math.min(host.clientWidth - tip.offsetWidth - 6, Math.max(6, at.x - tip.offsetWidth / 2));
      tip.style.transform = `translate(${Math.round(x)}px, ${Math.max(4, Math.round(at.y - tip.offsetHeight))}px)`;
    };
    scene.onPick = (room, person) => {
      useApp.setState({ selectedEmployeeId: person && person !== 'orchestrator' ? person : null });
      if (room === 'radio') { setRadio(mode => mode === 'open' ? 'mini' : 'open'); return; }
      if (room && (!person || person === 'orchestrator')) openRoom(room, person);
    };
    scene.start();
    return () => {
      observer.disconnect();
      scene.destroy();
      sceneRef.current = null;
    };
  }, []);

  const employees = useMemo(() => state ? employeesOf(state, projectId) : [], [state, projectId]);

  const draft = usePowerDraft(projectId);
  const snapshot = useMemo(() => {
    const list = previewTeam(projectId, employees, state?.tasks ?? [], draft).map((employee) => {
      const role = roleById(employee.roleId);
      return { id: employee.id, signal: signals.get(employee.id)?.kind, name: employee.name, status: employee.status, look: lookFor(employee, role), hiredAt: employee.hiredAt, room: role?.room ?? ('dev' as RoomId) };
    });
    const lines: Record<string, string> = {};
    if (state) {
      for (const task of tasksOf(state, projectId)) {
        if (task.status !== 'running' || !task.assigneeId) continue;
        const line = latestLog(task)?.text || task.title;
        const model = task.modelRoute ? modelDescription(task.modelRoute) + ' · ' : '';
        lines[task.assigneeId] = model + clampText(line, 46);
      }
    }
    for (const [id, signal] of signals) {
      if (signal.kind === 'review') lines[id] = clampText(signal.label, 52);
    }
    return {
      employees: list,
      planChecks: project ? planItems(project).map(item => item.done) : [],
      pendingReviews: state ? pendingReviews(state, projectId) : 0,
      orchestrator: { look: orchestratorLook(roleById('orchestrator')), intake: reception, hasAdvice: intake || Boolean(assistant && advice && (advice.hires.length || advice.alerts.length)) },
      lines,
    };
  }, [draft, employees, state, project, projectId, advice, intake, reception, assistant, signals]);

  useEffect(() => {
    sceneRef.current?.sync(snapshot);
  }, [snapshot]);

  const selected = employees.find((e) => e.id === selectedId);
  useEffect(() => { sceneRef.current?.select(selected?.id ?? null); }, [selected?.id]);
  useEffect(() => {
    if (blocked) sceneRef.current?.hover(null);
    if (blocked || !selected) return;
    const dismiss = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) useApp.setState({ selectedEmployeeId: null });
    };
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [blocked, selected]);

  return (
    <div className="office" inert={blocked}>
      {state && <WorkFeed projectId={projectId} state={state} />}
      <div className="office-viewport">
        <canvas ref={canvasRef} tabIndex={0} aria-label="Studio map. Drag or use the arrow keys to pan. Scroll or use plus and minus to zoom." />
        <div className="office-overlays">
          {roomIds.filter(id => !intake || id === 'orchestrator').map((id) => {
            const team = snapshot.employees.filter((person) => departmentRoom(person.room) === id);
            const working = team.filter((p) => p.status === 'working').length;
            const group = roomModelGroup(id);
            const settings = state?.settings;
            const route = !intake && settings?.codexEnabled && project && project.assistant !== 'local' ? modelRoute(settings, draft ? { powerLevel: draft.powerLevel ?? undefined } : project, group) : undefined;
            const model = route && 'Codex · ' + modelDescription(route);
            const note = model && settings && project && group === 'art'
              ? model + '\n3D modeling · ' + modelDescription(modelRoute(settings, draft ? { powerLevel: draft.powerLevel ?? undefined } : project, '3d')) : model;
            return (
              <button type="button" key={id} className={'room-label room-label--' + id} aria-label={ROOMS[id].title}
                title={note ? ROOMS[id].title + ' · ' + note : ROOMS[id].title} aria-description={note}
                style={{ '--accent': ROOMS[id].accent } as CSSProperties}
                ref={(el) => { if (el) nodes.current.set(id, el); else nodes.current.delete(id); }}
                onMouseEnter={() => sceneRef.current?.hover(id)} onMouseLeave={() => sceneRef.current?.hover(null)}
                onFocus={() => sceneRef.current?.hover(id)} onBlur={() => sceneRef.current?.hover(null)}
                onClick={() => { useApp.setState({ selectedEmployeeId: null }); onOpenRoom(id); }}>
                <PixelArt rows={pictograms[id]} px={1.6} />
                <span className="room-label__name">{ROOMS[id].title}</span>
                {team.length > 0 && <small className={working ? 'is-working' : ''}>{working ? working + '/' : ''}{team.length}</small>}
                {route && <ModelBadge compact route={route} />}
              </button>
            );
          })}
          <button type="button" ref={planLabel} className="room-label room-label--plan"
            aria-label="Game plan" aria-description="Open the project checklist"
            onMouseEnter={() => sceneRef.current?.hover('plan')} onMouseLeave={() => sceneRef.current?.hover(null)}
            onFocus={() => sceneRef.current?.hover('plan')} onBlur={() => sceneRef.current?.hover(null)}
            onClick={openPlan}>
            <Icon name="checklist" px={1.5} />
            <span className="room-label__name">Game plan</span>
          </button>
          <button type="button" ref={galleryLabel} className="room-label room-label--gallery"
            aria-label="References" aria-description={snapshot.pendingReviews + ' previews waiting for review'}
            onMouseEnter={() => sceneRef.current?.hover('gallery')} onMouseLeave={() => sceneRef.current?.hover(null)}
            onFocus={() => sceneRef.current?.hover('gallery')} onBlur={() => sceneRef.current?.hover(null)}
            onClick={() => { useApp.setState({ selectedEmployeeId: null }); onOpenRoom('gallery'); }}>
            <PixelArt rows={galleryIcon} px={1.6} />
            <span className="room-label__name">References</span>
            {snapshot.pendingReviews > 0 && <small aria-live="polite">{snapshot.pendingReviews}</small>}
          </button>
          {employees.map(person => {
            const signal = signals.get(person.id);
            if (!signal) return null;
            const hint = person.name + ' · ' + signal.label;
            return <button key={person.id} type="button" className="employee-signal"
              data-signal={signal.kind} title={hint} aria-label={hint}
              ref={node => { if (node) signalNodes.current.set(person.id, node); else signalNodes.current.delete(person.id); }}
              onClick={() => {
                if (signal.kind === 'review') useApp.setState({ selectedEmployeeId: person.id });
                else navigate('/p/' + projectId + '/' + signal.path);
              }}>
              <span aria-hidden="true">{signal.kind === 'review'
                ? <PixelArt rows={['.###.', '#...#', '....#', '..##.', '..#..', '.....', '..#..']} px={2} />
                : <><i /><i /><i /></>}</span>
            </button>;
          })}
          <div className="office-tooltip" ref={tooltip} hidden><strong /><span /></div>
        </div>
      </div>
      <div className={'map-tools' + (selected ? ' has-profile' : '')}>
        {project && !intake && !selected && !blocked ? (
          <AgentPower key={projectId} floating project={project} team={employees} advice={advice} />
        ) : <span />}
        <button type="button" className="map-chat" aria-label={action} onClick={() => {
          if (!reception) navigate('/p/' + projectId + '/roadmap?chat=1');
          else if (interview === 'done') openPlan();
          else onOpenRoom('orchestrator');
        }}>
          <Icon name={actionIcon} px={2} /><span>{action}</span><Icon name="arrowRight" px={2} />
        </button>
        <div className="radio-dock">
          {radio !== 'off' && <Radio onPlayback={onPlayback} mini={radio === 'mini'}
            toggle={() => setRadio(radio === 'mini' ? 'open' : 'mini')} close={() => setRadio('off')} />}
        <div className="map-zoom" role="group" aria-label="Map controls">
          <button type="button" aria-label="Zoom out" title="Zoom out" disabled={zoom <= 100} onClick={() => sceneRef.current?.zoomBy(1 / 1.3)}>−</button>
          <button type="button" className="map-reset" aria-label={zoom + '% · Reset view to 100%'} title="Reset view to 100%" onClick={() => sceneRef.current?.reset()}>{zoom}%</button>
          <button type="button" aria-label="Zoom in" title="Zoom in" disabled={zoom >= 600} onClick={() => sceneRef.current?.zoomBy(1.3)}>+</button>
        </div>
        </div>
      </div>
      {!blocked && selected && project && <EmployeePanel employee={selected} project={project} />}
    </div>
  );
}

function EmployeePanel({ employee, project }: { employee: Employee; project: Project }) {
  const state = useApp((s) => s.state)!;
  const navigate = useNavigate();
  const projectId = project.id;
  const role = roleById(employee.roleId);
  const tasks = tasksOf(state, projectId).filter(t => t.assigneeId === employee.id);
  const reviews = (state.gallery ?? []).filter(i => i.projectId === projectId && i.status === 'pending' &&
    (i.assigneeId === employee.id || tasks.some(t => t.id === i.taskId)));
  const waiting = tasks.filter(t => t.status === 'review' && !reviews.some(i => i.taskId === t.id) &&
    (!t.docPath || state.docs[projectId]?.[t.docPath]?.status !== 'approved'));
  const priority = (t: typeof tasks[number]) => t.id === employee.taskId ? 0
    : t.status === 'running' ? 1 : t.status === 'queued' ? 2 : t.status === 'backlog' ? 3 : 4;
  tasks.sort((a, b) => priority(a) - priority(b) || b.createdAt.localeCompare(a.createdAt));
  const task = tasks[0];
  const otherTasks = tasks.filter(t => !waiting.includes(t) && !reviews.some(i => i.taskId === t.id));
  const assigned = task?.status === 'running' || task?.status === 'queued' ? task.modelRoute : undefined;
  const route = assigned ?? (project.assistant !== 'local' && state.settings.codexEnabled ? roleRoute(state.settings, project, employee.roleId) : undefined);
  const close = () => useApp.setState({ selectedEmployeeId: null });
  const fire = () =>
    act(async () => {
      await api.del(`${P(projectId)}/team/${employee.id}`);
      close();
    });
  return (
    <aside className="emp px px--thick" aria-label={`Profile for ${employee.name}`}>
      <div className="emp__head">
        <Portrait employee={employee} size={42} />
        <div className="emp__identity">
          <div className="emp__name">{employee.name}</div>
          <div className="emp__role">{role?.title ?? employee.roleId}</div>
        </div>
        <button type="button" className="win__control win__close px" onClick={close} aria-label="Close profile">
          <Icon name="close" px={1.5} />
        </button>
      </div>
      <div className="emp__body">
        <div className="emp__status">
          <Badge tone={employee.status === 'working' ? 'carpet' : employee.status === 'error' ? 'bad' : 'flat'}>
            {EMPLOYEE_STATUS_LABEL[employee.status]}
          </Badge>
          <span className="soft">{employee.stats.done} done · {employee.stats.failed} failed</span>
        </div>
        {(reviews.length + waiting.length > 0) && <section className="emp__reviews">
          <h3>Needs your review</h3>
          {reviews.map(item => <button key={item.id} type="button" onClick={() => navigate('/p/' + projectId + '/gallery?item=' + item.id)}>
            {item.media[0]?.kind === 'image' && <img alt="" src={API_BASE + P(projectId) + '/gallery/' + item.id + '/media/' + item.media[0].id} />}
            <strong>{item.title}</strong><Icon name="arrowRight" px={1} />
          </button>)}
          {waiting.map(t => <button key={t.id} type="button" onClick={() => navigate('/p/' + projectId + '/' +
            (t.docPath ? 'docs?file=' + encodeURIComponent(t.docPath) : 'tasks?task=' + t.id))}>
            <strong>{t.title}</strong><Icon name="arrowRight" px={1} />
          </button>)}
        </section>}
        {role && <p>{role.tagline}.</p>}
        {route && <div className="emp__model" title={assigned ? 'Assigned Codex model' : 'Default Codex model'}>
          <ModelBadge route={route} />
          <span>{route.model || 'Codex default'}</span>
        </div>}
        {(otherTasks.length > 0 || !tasks.length) && <section className="emp__tasks">
          <h3>Tasks <span>{otherTasks.length}</span></h3>
          {tasks.length === 0 && <p className="soft">No assignments yet.</p>}
          {otherTasks.slice(0, 3).map((item, i) => {
            const note = latestLog(item)?.text || item.summary;
            return (
              <button type="button" key={item.id} className="emp__task"
                onClick={() => navigate(`/p/${projectId}/tasks`, { state: { openTask: item.id } })}>
                <strong>{item.title}</strong>
                <Badge tone={taskTone(item.status)}>{TASK_STATUS_LABEL[item.status]}</Badge>
                {i === 0 && note && <span className="soft">{clampText(note, 92)}</span>}
              </button>
            );
          })}
        </section>}
        <div className="emp__actions">
          <Button size="sm" variant="carpet" icon="checklist" onClick={() => navigate(`/p/${projectId}/tasks`, { state: { employeeId: employee.id } })}>
            Open tasks
          </Button>
          <Button size="sm" icon="gear" onClick={() => navigate(`/p/${projectId}/team?profiles=${employee.roleId}`)}>
            Edit agent profile
          </Button>
          <Button size="sm" icon="trash" onClick={fire} disabled={employee.status !== 'idle'}>
            Remove from team
          </Button>
        </div>
      </div>
    </aside>
  );
}
