import { ApiError } from '../lib/errors';
import { newId, now } from '../lib/ids';
import { store } from '../state/store';
import { HIRABLE_ROLES } from '../../../shared/roles';
import { hash32, makeName } from '../../../shared/names';
import type { Employee, Project } from '../../../shared/types';
import { touch } from './projects';

export function employeesOf(projectId: string): Employee[] {
  return store.state.employees.filter((e) => e.projectId === projectId);
}

export function getEmployee(project: Project, employeeId: string | undefined): Employee {
  const employee = employeesOf(project.id).find((e) => e.id === employeeId);
  if (!employee) throw new ApiError(404, 'Team member not found.');
  return employee;
}

export function hire(project: Project, roleId: string): Employee {
  if (!HIRABLE_ROLES.some((r) => r.id === roleId)) throw new ApiError(400, 'This role is unavailable for hire.');
  return store.mutate(() => {
    const team = employeesOf(project.id);
    const taken = new Set(team.map((e) => e.name));
    let counter = team.length + 1;
    let name = makeName(`${project.id}:${roleId}:${counter}`);
    while (taken.has(name)) name = makeName(`${project.id}:${roleId}:${++counter}`);
    const h = hash32(name);
    const employee: Employee = {
      id: newId(),
      projectId: project.id,
      roleId,
      name,
      avatar: { skin: h % 4, hair: (h >>> 3) % 6, shirt: 0, hairStyle: (h >>> 6) % 4 },
      hiredAt: now(),
      status: 'idle',
      taskId: null,
      stats: { done: 0, failed: 0 },
    };
    store.state.employees.push(employee);
    touch(project);
    return employee;
  });
}

export function fire(project: Project, employee: Employee): void {
  const queued = store.state.tasks.some((t) => t.assigneeId === employee.id && t.status === 'queued');
  if (employee.status !== 'idle' || queued) {
    throw new ApiError(409, `${employee.name} is busy. Stop their tasks or wait for them to finish.`);
  }
  store.mutate(() => {
    for (const task of store.state.tasks) {
      if (task.assigneeId === employee.id && !['done', 'failed', 'cancelled'].includes(task.status)) {
        task.assigneeId = null;
      }
    }
    store.state.employees = store.state.employees.filter((e) => e.id !== employee.id);
    touch(project);
  });
}

export function renameEmployee(employee: Employee, name: string): void {
  const project = store.state.projects.find((p) => p.id === employee.projectId);
  const trimmed = name.trim();
  if (!trimmed) return;
  store.mutate(() => {
    employee.name = trimmed.slice(0, 40);
    if (project) touch(project);
  });
}
