import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
import { hash32 } from '@shared/names';
import { GROUP_LABELS, MODEL_GROUPS, MODEL_TIERS, modelRoute } from '@shared/models';
import { POWER_LEVELS, planCrew } from '@shared/power';
import type { Advice, Employee, Project } from '@shared/types';
import { P, api } from '../lib/api';
import { act, useApp } from '../lib/store';
import { Flame } from '../pixel/Flame';
import { Icon, PixelArt } from './PixelArt';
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
  const preview = routes[0].tokenMax !== modelRoute(settings, project, 'orchestrator').tokenMax;
  return (
    <section className="power-models" aria-label="Team models">
      <div className="power-models__heading">
        <strong>{!(settings.codexEnabled && project.assistant !== 'local') ? 'Codex is off' : preview ? 'Codex models after applying' : 'Codex models'}</strong>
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
  const current = project.powerLevel ?? POWER_LEVELS.findLastIndex(level => level.parallel <= defaults);
  const [preview, setPreview] = useState<number>();
  const [requested, setRequested] = useState<number>();
  const [includeQA, setQA] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const open = !floating || preview !== undefined;
  const level = preview ?? current;
  const power = POWER_LEVELS[level];
  const max = level === last;
  const { selected, capacity, qaAvailable } = planCrew(power, team, advice?.hires ?? [], includeQA, requested);
  const count = selected.length;
  const name = !open && project.powerLevel == null ? 'Default' : power.name;
  const size = team.length + (open ? count : 0);
  const crew = size + (size === 1 ? ' agent' : ' agents');
  const parallel = !open && project.powerLevel == null ? defaults : power.parallel;
  const speed = parallel === 1 ? '1 task at a time' : parallel + ' tasks at a time';
  const changed = project.powerLevel !== level;
  const maxModel = modelRoute(settings, { powerLevel: last }, 'orchestrator').model || 'Codex default';

  function choose(value: number) {
    setPreview(value);
    setRequested(undefined);
  }

  function close() {
    setPreview(undefined);
    setRequested(undefined);
    setQA(false);
  }

  useEffect(() => {
    if (!floating || !open || busy) return;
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
  }, [floating, open, busy]);

  async function apply(reset = false) {
    if (busy) return;
    setBusy(true);
    const roleIds = reset ? [] : selected.map((r) => r.id);
    const added = count ? ' · ' + count + (count === 1 ? ' agent hired' : ' agents hired') : '';
    const result = await act(() => api.post(P(project.id) + '/crew/hire', {
      roleIds, includeQA, powerLevel: reset ? null : level,
    }), reset ? 'Using the studio default' : power.name + ' applied' + added);
    if (result) close();
    setBusy(false);
  }

  const badge = <><PixelArt rows={bolt} px={1.75} /><span><span className="power-long">Agent </span>power</span> <strong>{name}</strong></>;
  const panel = open && (
    <div className="power-info">
      <div className="power-summary" aria-live="polite">
        <strong>{count && team.length ? team.length + ' → ' : ''}{crew}</strong>
        <span>{speed}</span>
        {floating && <button type="button" className="power-close" aria-label="Close power controls" onClick={close}><Icon name="close" px={1.5} /></button>}
      </div>
      {(capacity > 0 || qaAvailable) && <div className="power-options">
        {qaAvailable && <label>
          <input type="checkbox" checked={includeQA} disabled={busy} onChange={(e) => setQA(e.target.checked)} /> Include QA
        </label>}
        {capacity > 0 && (
          <label>Hire
            <select value={count} aria-label="Agents to add" disabled={busy} onChange={(e) => setRequested(Number(e.target.value))}>
              {Array.from({ length: capacity + 1 }, (_, i) => <option key={i} value={i}>{i}</option>)}
            </select>
          </label>
        )}
      </div>}
      {selected.length ? (
        <ul className="power-roles" aria-label="New specialists">
          {selected.map((role) => (
            <li key={role.id} title={role.tagline}>
              <RolePortrait id={role.id} size={24} />
              {role.title}
            </li>
          ))}
        </ul>
      ) : <p className="power-unchanged">{team.length ? 'Your team stays the same.' : 'No agents will be hired.'}</p>}
      {max && <p className="power-note" role="status">
        Token Max uses Smart{floating && <> ({maxModel})</>} for every new Codex request. Up to eight tasks can run at once.
        {(settings.codexEnabled && project.assistant !== 'local') ? ' This can use tokens faster.' : ' Codex stays off until enabled in Settings.'}
      </p>}
      {floating && !max && current === last && <p className="power-note" role="status">
        Applying this level restores your team’s model choices for new Codex requests.
      </p>}
      <div className="power-actions">
        <button type="button" className="power-apply" disabled={busy || (!count && !changed)} onClick={() => void apply()}>
          {busy ? 'Applying…' : count ? 'Hire ' + count + ' & apply' : changed ? 'Apply ' + power.name : 'Applied'}
        </button>
        {project.powerLevel != null && <button type="button" className="power-default" disabled={busy} onClick={() => void apply(true)}>Use studio default</button>}
      </div>
    </div>
  );
  return (
    <section className={'power' + (floating ? ' power--map' : '') + (max ? ' is-max' : '')}
      style={{ '--charge': colors[level] } as CSSProperties}
      aria-label="Team builder" ref={ref}>
      <div className="power-control">
        {floating ? (
          <button type="button" className="power-title" aria-expanded={open} aria-label="Adjust agent power"
            disabled={busy} onClick={() => open ? close() : choose(current)}>{badge}</button>
        ) : <h2 className="power-title">{badge}</h2>}
        <PixelSlider min={0} max={last} value={level} disabled={busy} aria-label="Agent power"
          ornament={max && <span><Flame /></span>}
          aria-valuetext={name + ', ' + crew + (open && count ? ' after applying' : '') + ', ' + speed}
          onPointerDown={() => { if (!open) choose(current); }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              if (!open) choose(level);
            }
          }}
          onChange={(event) => choose(event.target.valueAsNumber)} />
      </div>
      {panel}
      {!floating && <TeamModels project={project} level={level} />}
    </section>
  );
}
