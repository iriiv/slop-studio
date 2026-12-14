import { HIRABLE_ROLES } from './roles';
import type { AdviceHire } from './types';

/** Crew size is a hiring target. Parallelism limits tasks already submitted to the queue. */
export const POWER_LEVELS = [
  { name: 'Eco', size: 2, parallel: 1 },
  { name: 'Small', size: 4, parallel: 2 },
  { name: 'Balanced', size: 8, parallel: 3 },
  { name: 'Turbo', size: 14, parallel: 4 },
  { name: 'Token Max', size: 'all', parallel: 6 },
] as const;

const core = ['producer', 'game-designer', 'gameplay-developer', 'art-director', 'ui-designer', 'sound-designer'];

export function planCrew(
  power: typeof POWER_LEVELS[number],
  team: readonly { roleId: string }[],
  suggestions: readonly AdviceHire[],
  includeQA: boolean,
  requested?: number,
) {
  const filled = new Set(team.map((e) => e.roleId));
  const vacant = HIRABLE_ROLES.filter((r) => !filled.has(r.id));
  const nextQA = vacant.find((r) => r.department === 'qa');
  const wantQA = includeQA && nextQA;
  const priority = [...new Set([
    ...(wantQA ? [nextQA.id] : []),
    ...suggestions.filter((h) => h.priority === 'need').map((h) => h.roleId),
    ...suggestions.map((h) => h.roleId), ...core,
  ])];
  const rank = (id: string) => priority.includes(id) ? priority.indexOf(id) : priority.length;
  const available = vacant.filter((r) => includeQA || r.department !== 'qa')
    .sort((a, b) => rank(a.id) - rank(b.id));
  // Keep existing employees and offer each missing role at most once.
  const target = power.size === 'all' ? available.length : Math.max(wantQA ? 1 : 0, power.size - team.length);
  return {
    selected: available.slice(0, requested ?? target),
    capacity: available.length,
    qaAvailable: Boolean(nextQA),
  };
}
