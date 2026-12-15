import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { hash32 } from '@shared/names';
import { GROUP_LABELS, MODEL_GROUPS, MODEL_TIERS, modelRoute } from '@shared/models';
import { POWER_LEVELS, planCrew, adjustable } from '@shared/power';
import type { Advice, Employee, Project } from '@shared/types';
import { setPower, usePowerDraft } from '../lib/powerDraft';
import { useApp } from '../lib/store';
import { Flame } from '../pixel/Flame';
import { PixelArt } from './PixelArt';
import { Portrait } from './kit';
import { ModelBadge } from './ModelBadge';
import { PixelSlider } from './PixelSlider';

const colors = ['#89f3bd', '#83dcff', '#c99dff', '#ffc466', '#ff8035'];
const last = POWER_LEVELS.length - 1;
const bolt = ['....###','...###.','..###..','.#####.','######.','..###..','.###...','.##....','.#.....'];

/** Keep catalog portraits consistent across the slider, role list and editor. */
export function RolePortrait({ id, size }: { id: string; size: number }) {
  const seed = hash32(id);
  const avatar = { skin: seed % 4, hair: (seed >>> 3) % 6, shirt: 0, hairStyle: (seed >>> 6) % 4 };
  return <Portrait employee={{ avatar, roleId: id }} size={size} />;
}

interface Props {
  project: Project;
  team: Employee[];
  advice?: Advice;
  floating?: boolean;
}

function TeamModels({ project, level }: { project: Project; level: number }) {
  const settings = useApp(s => s.state!.settings);
  const routes = MODEL_GROUPS.map(group => modelRoute(settings, { powerLevel: level }, group));
  return (
    <section className="power-models" aria-label="Team models">
      <div className="power-models__heading">
        <strong>{!(settings.codexEnabled && project.assistant !== 'local') ? 'Codex is off' : 'Codex models'}</strong>
        <Link to={'/p/' + project.id + '/settings'}>Model settings</Link>
      </div>
      {(settings.codexEnabled && project.assistant !== 'local') && MODEL_TIERS.map(tier => {
        const teams = routes.filter(r => r.tier === tier);
        if (!teams.length) return null;
        return (
          <div className="power-models__row" key={tier}>
            <ModelBadge route={teams[0]} />
            <span>{teams[0].model || 'Codex default'}</span>
            <span>{teams.length === routes.length ? 'All teams, interviews and your assistant'
              : teams.map(r => GROUP_LABELS[r.group]).join(' · ')}</span>
          </div>
        );
      })}
    </section>
  );
}

export function AgentPower({ project, team, advice, floating = false }: Props) {
  const settings = useApp((s) => s.state!.settings);
  const defaults = settings.maxConcurrentTasks;
  const draft = usePowerDraft(project.id);
  const saved = draft ? draft.powerLevel : project.powerLevel;
  const level = saved ?? POWER_LEVELS.findLastIndex(level => level.parallel <= defaults);
  const [expanded, setExpanded] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const open = !floating || expanded;
  const power = POWER_LEVELS[level];
  const max = level === last;
  const tasks = useApp(s => s.state!.tasks);
  const fixed = team.filter(person => !adjustable(person, tasks));
  const roles = draft?.powerLevel != null ? draft.roleIds : team.filter(e => adjustable(e, tasks)).map(e => e.roleId);
  const count = roles.filter(id => !fixed.some(e => e.roleId === id)).length;
  const size = fixed.length + count;
  const crew = size + (size === 1 ? ' agent' : ' agents');
  const name = saved == null ? 'Default' : power.name;
  const parallel = saved == null ? defaults : power.parallel;
  const speed = parallel === 1 ? '1 task at a time' : parallel + ' tasks at a time';
  function choose(value: number) {
    setExpanded(true);
    const qa = value === last || !!settings.autoHireQA;
    const roleIds = planCrew(POWER_LEVELS[value], fixed, advice?.hires ?? [], qa).selected.map(role => role.id);
    setPower(project.id, { powerLevel: value, includeQA: qa, roleIds });
  }

  const close = () => setExpanded(false);

  useEffect(() => {
    if (!floating || !open) return;
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [floating, open]);

  const badge = <><PixelArt rows={bolt} px={1.75} /><span><span className="power-long">Agent </span>power</span> <strong>{name}</strong></>;
  const panel = open && (
    <div className="power-info">
      <div className="power-summary" aria-live="polite">
        <span><strong>{size}</strong> {size === 1 ? 'agent' : 'agents'}</span>
        <span><strong>{parallel}</strong> {parallel === 1 ? 'task' : 'tasks'} at once</span>
      </div>
      {!floating && saved != null && <div className="power-actions">
        <button type="button" className="power-default" onClick={() => setPower(project.id, {
          powerLevel: null, roleIds: [], includeQA: false,
        })}>Use studio default</button>
      </div>}
    </div>
  );
  return (
    <section className={'power' + (floating ? ' power--map' : '') + (max ? ' is-max' : '')}
      style={{ '--charge': colors[level] } as CSSProperties}
      aria-label="Team builder" ref={ref}>
      <div className="power-control">
        {floating ? (
          <button type="button" className="power-title" aria-expanded={open} aria-label="Adjust agent power"
            onClick={() => open ? close() : setExpanded(true)}>{badge}</button>
        ) : <h2 className="power-title">{badge}</h2>}
        <PixelSlider min={0} max={last} value={level} aria-label="Agent power"
          ornament={max && <span><Flame /></span>}
          aria-valuetext={name + ', ' + crew + ', ' + speed}
          onPointerDown={() => { setExpanded(true); }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              setExpanded(true);
            }
          }}
          onChange={(event) => choose(event.target.valueAsNumber)} />
      </div>
      {panel}
      {!floating && <TeamModels project={project} level={level} />}
    </section>
  );
}
