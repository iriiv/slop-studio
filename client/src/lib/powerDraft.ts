import { create } from 'zustand';
import { adjustable, recruit } from '@shared/power';
import type { Employee, Task } from '@shared/types';
import { api, P } from './api';
import { act } from './store';

type Draft = { powerLevel: number | null; roleIds: string[]; includeQA: boolean };
const drafts = create<Record<string, Draft | undefined>>(() => ({}));
export const usePowerDraft = (id: string) => drafts(s => s[id]);
const queues = new Map<string, { timer?: number; running: boolean }>();

// Keep the last slider position even if a drawer closes while saving.
export function setPower(id: string, draft: Draft) {
  drafts.setState({ [id]: draft });
  const queue = queues.get(id) ?? { running: false };
  queues.set(id, queue);
  window.clearTimeout(queue.timer);
  async function save() {
    if (queue.running) return;
    const pending = drafts.getState()[id];
    if (!pending) return;
    queue.running = true;
    const result = await act(() => api.post(P(id) + '/crew/hire', { ...pending, syncPower: true }));
    queue.running = false;
    if (drafts.getState()[id] !== pending) {
      window.clearTimeout(queue.timer);
      queue.timer = window.setTimeout(save, 160);
      return;
    }
    // The local state stream coalesces updates for up to 120 ms.
    queue.timer = window.setTimeout(() => {
      drafts.setState({ [id]: undefined });
      queues.delete(id);
    }, result ? 160 : 0);
  }
  queue.timer = window.setTimeout(save, 180);
}

export function previewTeam(id: string, team: Employee[], tasks: Task[], draft?: Draft) {
  if (draft?.powerLevel == null) return team;
  const list = team.filter(e => draft.roleIds.includes(e.roleId) || !adjustable(e, tasks));
  for (const role of draft.roleIds) {
    if (!list.some(e => e.roleId === role)) list.push(recruit(id, role, list, 'preview-' + role, new Date().toISOString()));
  }
  return list;
}
