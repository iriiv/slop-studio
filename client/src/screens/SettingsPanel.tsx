import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { MODEL_GROUPS, MODEL_ID, MODEL_TIERS } from '@shared/models';
import { POWER_LEVELS } from '@shared/power';
import type { DocLanguage, Settings } from '@shared/types';
import { P, api } from '../lib/api';
import { act, useApp } from '../lib/store';
import { Button, Field } from '../ui/kit';
import { PixelSlider } from '../ui/PixelSlider';
import { ModelPreferences } from './ModelPreferences';
import { ProjectsFolder } from './Onboarding';
import '../styles/preferences.css';

export function LanguageField({ value, change }: { value: DocLanguage; change: (value: DocLanguage) => void }) {
  return (
    <Field label="Agent writing language" hint="New projects only. Templates stay in English.">
      <span className="px px--sunken">
        <select className="input" value={value} onChange={(event) => change(event.target.value as DocLanguage)}>
          <option value="en">English</option>
          <option value="ru">Russian</option>
        </select>
      </span>
    </Field>
  );
}

export function SettingsPanel({ embedded = false }: { embedded?: boolean }) {
  const { projectId } = useParams();
  const settings = useApp((s) => s.state!.settings);
  const project = useApp(s => s.state!.projects.find(p => p.id === projectId));
  const [local, setLocal] = useState<boolean>();
  const tokenMax = useApp((s) => s.state!.projects.find(p => p.id === projectId)?.powerLevel === POWER_LEVELS.length - 1);
  const fallback = useApp((s) => s.meta?.defaultProjectsFolder);
  const [draft, setDraft] = useState<Partial<Settings>>({});
  const [busy, setBusy] = useState(false);
  const update = (changes: Partial<Settings>) => setDraft((old) => ({ ...old, ...changes }));
  const values = { ...settings, ...draft };
  const folder = values.projectsFolder ?? fallback ?? '';
  const dirty = (local !== undefined && local !== (project?.assistant === 'local')) || (Object.keys(draft) as (keyof Settings)[]).some((key) => {
    if (key === 'modelTiers') return MODEL_TIERS.some(tier => values.modelTiers[tier] !== settings.modelTiers[tier]);
    if (key === 'teamTiers') return MODEL_GROUPS.some(group => values.teamTiers[group] !== settings.teamTiers[group]);
    return draft[key] !== settings[key];
  });
  const invalidModel = MODEL_TIERS.some(tier => values.modelTiers[tier] && !MODEL_ID.test(values.modelTiers[tier]));
  const canSave = dirty && !busy && !invalidModel && (draft.projectsFolder === undefined || !!folder.trim());
  const save = async () => {
    if (!canSave) return;
    setBusy(true);
    const saved = await act(async () => {
      if (project && local !== undefined) await api.patch(P(project.id), { assistant: local ? 'local' : 'codex' });
      return Object.keys(draft).length ? api.put<Settings>('/api/settings', draft) : settings;
    }, 'Settings saved');
    if (saved) {
      useApp.setState(({ state }) => state ? { state: { ...state, settings: saved } } : {});
      setDraft({});
    }
    setBusy(false);
  };

  return (
    <form className="studio-preferences" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <fieldset disabled={busy}>
        {project && <label className="preference-switch">
          <input type="checkbox" role="switch" checked={!(local ?? project.assistant === 'local')} onChange={e => setLocal(!e.target.checked)} />
          Use Codex for this project
        </label>}
        <section className="codex-preferences" aria-label="Codex">
          <div className="preference-columns">
            <div>
              <label className="preference-switch">
                <input type="checkbox" role="switch" checked={values.codexEnabled}
                  onChange={(e) => update({ codexEnabled: e.target.checked })} />
                Allow Codex requests across the studio
              </label>
              <p className="field__hint">
                {values.codexEnabled
                  ? 'Codex uses tokens for chat and agent tasks. Demo tasks stay local.'
                  : 'Saving cancels queued Codex tasks. Requests already running can finish.'}
              </p>
            </div>
            {values.codexEnabled && <div>
              <label className="preference-check">
                <input type="checkbox" checked={values.codexProjectContext}
                  onChange={(e) => update({ codexProjectContext: e.target.checked })} />
                Include project details in chat
              </label>
              <p className="field__hint">Share the idea, interview, team and reference names and captions. Files stay local.</p>
            </div>}
          </div>
          {(values.codexEnabled || invalidModel) && <ModelPreferences values={values} update={update}
            canDiscover={settings.codexEnabled && values.codexEnabled} tokenMax={tokenMax} />}
        </section>
        {!embedded && <ProjectsFolder folder={folder} change={(projectsFolder) => update({ projectsFolder })} />}
        <div className="preference-columns">
          <LanguageField value={values.docLanguage} change={(docLanguage) => update({ docLanguage })} />
          <Field label="Default parallel tasks" hint="Shared by projects without an Agent power preset.">
            <span className="parallel-tasks">
              <PixelSlider min={1} max={8} value={values.maxConcurrentTasks}
                aria-label="Default parallel tasks"
                onChange={e => update({ maxConcurrentTasks: e.target.valueAsNumber })} />
              <b aria-hidden="true" className="px px--carpet">{values.maxConcurrentTasks}</b>
            </span>
          </Field>
        </div>
        <div>
          <label className="preference-switch">
            <input type="checkbox" role="switch" checked={values.autoHireQA ?? false}
              onChange={e => update({ autoHireQA: e.target.checked })} />
            Hire QA with Agent Power
          </label>
          <p className="field__hint">Applies across projects the next time you move the slider. Token Max always includes the full QA team.</p>
        </div>
      </fieldset>
      <div className="preference-actions">
        <Button variant="carpet" icon="check" type="submit" disabled={!canSave}>
          {busy ? 'Saving…' : 'Save settings'}
        </Button>
        {!embedded && <Link to={projectId ? '/p/' + projectId + '/server' : '/tools'}>Check tools</Link>}
        {projectId && <Link to={'/p/' + projectId + '/team?profiles=1'}>Agent profiles</Link>}
      </div>
    </form>
  );
}
