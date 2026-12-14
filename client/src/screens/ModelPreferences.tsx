import { useEffect, useId, useState } from 'react';
import {
  autoTiers, DEFAULT_TIERS, GROUP_LABELS, MODEL_GROUPS, MODEL_ID, MODEL_TIERS, TIER_LABELS,
  type ModelCatalog, type ModelTier,
} from '@shared/models';
import type { Settings } from '@shared/types';
import { api } from '../lib/api';
import { Button } from '../ui/kit';
import { TierBars } from '../ui/ModelBadge';

interface Preferences {
  values: Settings;
  update: (changes: Partial<Settings>) => void;
  canDiscover: boolean;
  tokenMax: boolean;
}

function TierPicker({ tier, value, change, catalog, auto }: {
  tier: ModelTier;
  value: string;
  change: (value: string) => void;
  catalog: ModelCatalog | null;
  auto: string;
}) {
  const id = useId();
  const [manual, setManual] = useState(false);
  const invalid = !!value && !MODEL_ID.test(value);
  const label = TIER_LABELS[tier];
  const models = catalog?.models ?? [];
  const selected = models.find(model => model.id === value);
  return (
    <div className="tier-picker">
      <div className="model-heading">
        <label htmlFor={id}>
          <TierBars tier={tier} />{label}<span className="sr-only"> model ID</span>
        </label>
        <Button size="sm" variant="ghost" aria-label={(manual ? 'Pick from list for ' : 'Enter model ID for ') + label}
          disabled={invalid} onClick={() => setManual(!manual)}>{manual ? 'Pick from list' : 'Enter ID'}</Button>
      </div>
      <span className="px px--sunken">
        {manual ? (
          <input id={id} className="input" maxLength={80} autoFocus autoComplete="off" spellCheck={false}
            value={value} onChange={e => change(e.target.value.trim())} onFocus={e => e.currentTarget.select()}
            placeholder={'Auto · ' + auto} aria-invalid={invalid} aria-describedby={invalid ? id + '-error' : undefined} />
        ) : (
          <select id={id} className="input" value={value} title={value || auto} onChange={e => change(e.target.value)}>
            <option value="">Auto · {auto}</option>
            {value && !selected && <option value={value}>{value} · Custom</option>}
            {models.map(model => (
              <option key={model.id} value={model.id}>
                {model.id}{model.name && model.name !== model.id ? ' · ' + model.name : ''}
              </option>
            ))}
          </select>
        )}
      </span>
      {invalid && <p id={id + '-error'} className="model-error" role="alert">
        Start with a letter or number. Use letters, numbers, dots, underscores or hyphens.
      </p>}
    </div>
  );
}

export function ModelPreferences({ values, update, canDiscover, tokenMax }: Preferences) {
  const [catalog, setCatalog] = useState<ModelCatalog | null>(null);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(canDiscover);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!canDiscover) return;
    let active = true;
    setLoading(true);
    setError('');
    api.get<ModelCatalog>('/api/codex/models' + (reload ? '?refresh=1' : ''))
      .then(result => { if (active) setCatalog(result); })
      .catch(() => { if (active) setError('Could not load Codex models. Refresh or enter a model ID.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload, canDiscover]);

  const auto = (tier: ModelTier) =>
    values.autoModels?.[tier] || catalog?.recommended[tier] || catalog?.models.find(m => m.isDefault)?.id || 'Codex default';
  const resolved = (tier: ModelTier) => values.modelTiers[tier] || auto(tier);
  const customModels = MODEL_TIERS.some(tier => !!values.modelTiers[tier]);
  const customTeams = MODEL_GROUPS.some(group => values.teamTiers[group] !== DEFAULT_TIERS[group]);
  const singleModel = (customModels || !!catalog?.models.length) && MODEL_TIERS.every(tier => resolved(tier) === resolved('light'));
  const status = !canDiscover ? 'Save settings to load your Codex models.'
    : loading ? 'Checking Codex models…'
    : error || catalog?.message || 'Codex may cache this list. Access depends on your plan.';

  return (
    <div className="model-preferences">
      <section className="model-choices" aria-label="Codex model tiers">
        <div className="model-heading">
          <h3>Model tiers</h3>
          <Button size="sm" icon="refresh" disabled={!canDiscover || loading} onClick={() => setReload(r => r + 1)}>
            Refresh
          </Button>
        </div>
        <p role="status" className="field__hint">{status}</p>
        {MODEL_TIERS.map(tier => (
          <TierPicker key={tier} tier={tier} value={values.modelTiers[tier]} auto={auto(tier)} catalog={catalog}
            change={value => update({ modelTiers: { ...values.modelTiers, [tier]: value } })} />
        ))}
        <Button className="reset-models" size="sm" variant="ghost" disabled={!customModels}
          onClick={() => update({ modelTiers: autoTiers() })}>Set all models to Auto</Button>
        {singleModel && !loading && <p className="field__hint">All three tiers currently use the same model.</p>}
        <p className={'model-override' + (tokenMax ? ' is-active' : '')}>
          <TierBars tier="smart" tokenMax={tokenMax} />
          <span>{tokenMax
            ? <><strong>Token Max is active.</strong> Every team uses Smart for new requests in this project. Lower Agent power to use team defaults.</>
            : <><strong>Token Max</strong> uses Smart for every team while active. Your defaults stay saved.</>}
          </span>
        </p>
      </section>
      <section className="team-tiers" aria-label="Team defaults">
        <div className="model-heading">
          <h3>Team defaults</h3>
          <Button size="sm" variant="ghost" disabled={!customTeams}
            onClick={() => update({ teamTiers: { ...DEFAULT_TIERS } })}>Reset teams</Button>
        </div>
        <p className="field__hint">Choose a tier for each team across all projects.</p>
        <ul>
          {MODEL_GROUPS.map(group => (
            <li key={group}>
              <label>
                {GROUP_LABELS[group]}
                <select value={values.teamTiers[group]} title={resolved(values.teamTiers[group])}
                  onChange={e => update({ teamTiers: { ...values.teamTiers, [group]: e.target.value as ModelTier } })}>
                  {MODEL_TIERS.map(tier => <option key={tier} value={tier}>{TIER_LABELS[tier]}</option>)}
                </select>
              </label>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
