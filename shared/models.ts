import { POWER_LEVELS } from './power';
import { roleById } from './roles';
import type { Project, Settings, Task } from './types';

export const MODEL_TIERS = ['light', 'balanced', 'smart'] as const;
export type ModelTier = typeof MODEL_TIERS[number];
export const TIER_LABELS: Record<ModelTier, string> = { light: 'Light', balanced: 'Balanced', smart: 'Smart' };
export const MODEL_GROUPS = ['orchestrator', 'interview', 'design', 'dev', 'art', '3d', 'audio', 'content', 'marketing', 'qa'] as const;
export type ModelGroup = typeof MODEL_GROUPS[number];
export const GROUP_LABELS: Record<ModelGroup, string> = {
  orchestrator: 'Orchestrator', interview: 'Interview', design: 'Design', dev: 'Development',
  art: 'Art', '3d': '3D modeling', audio: 'Audio', content: 'Writing', marketing: 'Marketing & research', qa: 'QA & review',
};
export const DEFAULT_TIERS: Record<ModelGroup, ModelTier> = {
  orchestrator: 'balanced', interview: 'light', design: 'balanced', dev: 'smart', art: 'balanced',
  '3d': 'smart', audio: 'balanced', content: 'light', marketing: 'light', qa: 'light',
};
export const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
export type TierModels = Record<ModelTier, string>;
export const autoTiers = (model = ''): TierModels => ({ light: model, balanced: model, smart: model });

export interface ModelCatalog {
  source: 'codex' | 'cache' | 'unavailable';
  models: { id: string; name: string; isDefault: boolean }[];
  recommended: TierModels;
  message?: string;
}

export interface ModelRoute {
  tier: ModelTier;
  model: string;
  group: ModelGroup;
  tokenMax: boolean;
}

export function modelRoute(settings: Settings, project: Pick<Project, 'powerLevel'>, group: ModelGroup): ModelRoute {
  const tokenMax = project.powerLevel === POWER_LEVELS.length - 1;
  const tier = tokenMax ? 'smart' : settings.teamTiers?.[group] ?? DEFAULT_TIERS[group];
  const manual = settings.modelTiers?.[tier] ?? settings.codexModel;
  return { group, tier, model: manual || settings.autoModels?.[tier] || '', tokenMax };
}

function roleGroup(roleId?: string): ModelGroup {
  if (roleId === 'orchestrator') return 'orchestrator';
  if (roleId === 'builder-3d') return '3d';
  return (roleId && roleById(roleId)?.department) || 'design';
}
export function roleRoute(settings: Settings, project: Pick<Project, 'powerLevel'>, roleId: string) {
  return modelRoute(settings, project, roleGroup(roleId));
}

// Route by the actual assignment, including cross-team work like QA by a release engineer.
export function taskRoute(settings: Settings, project: Pick<Project, 'powerLevel'>, task: Pick<Task, 'kind'>, roleId?: string) {
  const role = roleGroup(roleId);
  let group: ModelGroup;
  switch (task.kind) {
    case 'doc': group = role; break;
    case 'qa':
    case 'review': group = 'qa'; break;
    case 'art':
    case 'dev': group = role === '3d' ? '3d' : task.kind; break;
    case 'copy': group = role === 'marketing' ? 'marketing' : 'content'; break;
    case 'research': group = 'marketing'; break;
    case 'audio': group = 'audio'; break;
  }
  return modelRoute(settings, project, group);
}
