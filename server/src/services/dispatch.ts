import { z } from 'zod';
import { MODEL_TIERS } from '../../../shared/models';
import { roleById } from '../../../shared/roles';
import type { Project, Task } from '../../../shared/types';
import { ApiError } from '../lib/errors';
import { checkTaskRun, createTask, getTask, requireCodex, runTask, tasksOf } from './tasks';

const itemSchema = z.strictObject({
  taskId: z.string().min(1).max(128).optional(),
  title: z.string().min(1).max(120).refine(title => !!title.trim(), 'Enter a task title.'),
  description: z.string().max(5000),
  kind: z.enum(['dev', 'art', 'audio', 'copy', 'qa', 'research']),
  assigneeId: z.string().min(1).max(128),
  model: z.string().max(80),
  tier: z.enum(MODEL_TIERS),
});

export const dispatchSchema = z.strictObject({
  useCodex: z.literal(true),
  autopilot: z.boolean().optional(),
  studioId: z.string().min(1).max(128).optional(),
  items: z.array(itemSchema).min(1).max(25),
});

function assignmentKey(task: Pick<Task, 'kind' | 'assigneeId' | 'title' | 'description'>) {
  return JSON.stringify([task.kind, task.assigneeId, task.title.trim(), task.description.trim()]);
}

export function dispatchTasks(project: Project, request: z.infer<typeof dispatchSchema>): { tasks: Task[] } {
  requireCodex(project);
  const seenIds = new Set<string>();
  // Also catch repeated submissions of a suggested task that did not have an ID at preview time.
  const assignments = new Set(tasksOf(project.id)
    .filter(task => task.status !== 'failed' && task.status !== 'cancelled')
    .map(assignmentKey));

  // Validate every item before creating a task or starting any runner. Keep this synchronous
  // so settings, assignments and the project power level cannot change between checks and enqueue.
  const checked = request.items.map(item => {
    const task = item.taskId ? getTask(project.id, item.taskId) : null;
    if (task) {
      if (task.imageKind) throw new ApiError(409, 'Confirm image generation from the individual art task.');
      if (seenIds.has(task.id)) throw new ApiError(409, 'Select each task only once.');
      seenIds.add(task.id);
      if (task.status !== 'backlog' || task.assigneeId !== item.assigneeId || task.kind !== item.kind ||
          task.title !== item.title || task.description !== item.description) {
        throw new ApiError(409, 'A selected task changed. Review the backlog before starting work.');
      }
    } else {
      const key = assignmentKey(item);
      if (assignments.has(key)) throw new ApiError(409, 'This assignment already exists. Check Tasks before submitting it again.');
      assignments.add(key);
    }
    const { employee } = checkTaskRun(project, task ?? item, request.useCodex, item);
    if (!task && !roleById(employee.roleId)?.takes.includes(item.kind)) {
      throw new ApiError(409, 'Choose a specialist who handles this type of task.');
    }
    return { task, item };
  });

  const tasks = checked.map(({ task, item }) => task ?? createTask(project, { ...item, createdBy: 'plan' }));
  for (const task of tasks) runTask(project, task, request.useCodex, undefined, request.studioId, request.autopilot);
  return { tasks };
}
