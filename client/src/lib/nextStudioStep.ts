import type { AppState, Project } from '@shared/types';

export function nextStudioStep(project: Project, state: AppState) {
  if (project.engine !== 'roblox' || project.workspace !== 'office' || project.stage === 'release') return;
  const reviews = (state.gallery ?? []).filter(g => g.projectId === project.id);
  const runs = state.tasks.filter(t => t.projectId === project.id && (t.kind === 'dev' || t.kind === 'qa'));
  const detail = (id: string) => 'tasks?task=' + encodeURIComponent(id);
  const active = runs.find(t => t.status === 'running' || t.status === 'queued');
  if (active) return { label: 'View progress', path: detail(active.id) };
  const pending = reviews.find(g => g.playtest && g.status === 'pending');
  if (pending) return { label: 'Review screenshots', path: 'gallery?item=' + pending.id };
  if (project.assistant === 'local' || !state.settings.codexEnabled) return { label: 'Enable Codex', path: 'settings' };
  const approved = (kind: 'qa' | 'dev') => project.studioBuild && reviews.some(g =>
    g.playtest?.kind === kind && g.playtest.build === project.studioBuild && g.status === 'approved' &&
    (kind === 'dev' || g.taskId === project.studioQaTask));
  if (approved('qa')) return { label: 'Prepare release', path: 'tasks', advance: true };
  const qa = Boolean(approved('dev'));
  if (qa && project.stage === 'development') return { label: 'Set up QA', path: 'tasks', advance: true };
  const task = runs.filter(t => t.kind === (qa ? 'qa' : 'dev') && t.status !== 'cancelled' &&
    !reviews.some(g => g.taskId === t.id)).sort((a,b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (!task) return { label: qa ? 'Plan playtest' : 'Plan build', path: qa ? 'tasks?run=team' : 'build' };
  return { label: !task.assigneeId ? 'Assign specialist' : qa ? 'Run playtest' : 'Build & play', path: detail(task.id) };
}
