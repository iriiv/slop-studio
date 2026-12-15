import { HIRABLE_ROLES } from './roles';
import { makeName, hash32 } from './names';
import type { AdviceHire, Employee, Task } from './types';

/** Crew size is a hiring target. Parallelism limits tasks already submitted to the queue. */
export const POWER_LEVELS = [
  { name: 'Eco', size: 2, parallel: 1 },
  { name: 'Small', size: 4, parallel: 2 },
  { name: 'Balanced', size: 8, parallel: 3 },
  { name: 'Turbo', size: 14, parallel: 4 },
  { name: 'Token Max', size: 'all', parallel: 8 },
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

// Only the slider's unused hires can be scaled down. Preserve task ownership and history.
export function adjustable(person: Employee, tasks: Task[]) {
  return person.powerManaged && person.status === 'idle' && !person.taskId &&
    !person.stats.done && !person.stats.failed && !tasks.some(t => t.assigneeId === person.id);
}

export function recruit(projectId: string, roleId: string, team: Employee[], id: string, hiredAt: string): Employee {
  const taken = new Set(team.map(e => e.name));
  let counter = team.length;
  let name: string;
  do { name = makeName(projectId + ':' + roleId + ':' + ++counter); } while (taken.has(name));
  const h = hash32(name);
  return {
    id, projectId, name, roleId, hiredAt, status: 'idle', taskId: null, stats: { done: 0, failed: 0 },
    avatar: { skin: h % 4, hair: (h >>> 3) % 6, shirt: 0, hairStyle: (h >>> 6) % 4 },
  };
}
