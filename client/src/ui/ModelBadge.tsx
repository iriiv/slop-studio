import { TIER_LABELS, type ModelRoute, type ModelTier } from '@shared/models';
import '../styles/model-badge.css';

export function modelDescription(route: ModelRoute) {
  return [route.tokenMax && 'Token Max', TIER_LABELS[route.tier], route.model || 'Codex default'].filter(Boolean).join(' · ');
}

export function TierBars({ tier, tokenMax = false }: { tier: ModelTier; tokenMax?: boolean }) {
  return (
    <span className={'tier-bars tier-bars--' + tier + (tokenMax ? ' tier-bars--max' : '')} aria-hidden="true">
      <i /><i /><i />
    </span>
  );
}

export function ModelBadge({ route, compact = false }: { route: ModelRoute; compact?: boolean }) {
  const title = modelDescription(route);
  return (
    <span className={'model-badge' + (compact ? ' model-badge--compact' : '')}
      role="img" aria-label={title} title={title}>
      <TierBars tier={route.tier} tokenMax={route.tokenMax} />
      {!compact && TIER_LABELS[route.tier]}
    </span>
  );
}
