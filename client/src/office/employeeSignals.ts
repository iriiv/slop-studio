import type { AppState, Task } from '@shared/types';

export interface EmployeeSignal {
  kind: 'review' | 'working';
  label: string;
  path: string;
}

export function employeeSignals(state: AppState, projectId: string) {
  const signals = new Map<string, EmployeeSignal>();
  const tasks = state.tasks.filter(t => t.projectId === projectId && t.assigneeId);
  const taskLink = (task: Task) => 'tasks?task=' + encodeURIComponent(task.id);
  for (const task of tasks) {
    if (task.status === 'running') {
      signals.set(task.assigneeId!, { kind: 'working', label: 'Working · ' + task.title, path: taskLink(task) });
    }
  }
  // An outstanding decision takes priority even when the same person started another task.
  for (const task of tasks) {
    if (task.status !== 'review') continue;
    if (task.docPath && state.docs[projectId]?.[task.docPath]?.status === 'approved') continue;
    signals.set(task.assigneeId!, {
      kind: 'review',
      label: 'Review · ' + task.title,
      path: task.docPath ? 'docs?file=' + encodeURIComponent(task.docPath) : taskLink(task),
    });
  }
  for (const item of state.gallery ?? []) {
    if (item.projectId !== projectId || item.status !== 'pending') continue;
    const owner = item.assigneeId ?? tasks.find(t => t.id === item.taskId)?.assigneeId;
    if (owner) signals.set(owner, {
      kind: 'review', label: 'Review · ' + item.title, path: 'gallery?item=' + encodeURIComponent(item.id),
    });
  }
  return signals;
}

type Anchor = { id: string; x: number; y: number };

// Keep the buttons legible at overview zoom. Stack close neighbours above one another.
export function positionSignals(nodes: Map<string, HTMLButtonElement>, anchors: Anchor[]) {
  const placed: Anchor[] = [];
  for (const { id, x, y } of anchors.sort((a,b) => b.y - a.y)) {
    const node = nodes.get(id);
    if (!node) continue;
    let top = Math.round(y);
    while (placed.some(p => Math.abs(p.x - x) < 27 && Math.abs(p.y - top) < 30)) top -= 30;
    placed.push({ id, x, y: top });
    const transform = 'translate(' + Math.round(x) + 'px,' + top + 'px) translate(-50%, -100%)';
    if (node.style.transform !== transform) node.style.transform = transform;
    node.style.visibility = 'visible';
  }
  for (const [id, node] of nodes) {
    if (!placed.some(p => p.id === id)) node.style.visibility = 'hidden';
  }
}
