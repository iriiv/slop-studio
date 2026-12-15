import type { Project, TaskKind } from '../../../shared/types';
import { ApiError } from '../lib/errors';
import { store } from '../state/store';
import { activeStudio } from '../integrations/liveStudio';

export function needsStudio(project: Project, kind: TaskKind) {
  return project.engine === 'roblox' && (kind === 'dev' || kind === 'qa');
}

export function evidence(project: Project, kind: 'dev' | 'qa') {
  const item = store.state.gallery?.findLast(g => g.projectId === project.id && g.playtest?.kind === kind &&
    g.playtest.build === project.studioBuild);
  if (!project.studioBuild || item?.status !== 'approved' || (kind === 'qa' && item.taskId !== project.studioQaTask) || item.media.length < (kind === 'qa' ? 3 : 4)) {
    throw new ApiError(409, kind === 'dev'
      ? 'Run development in Studio and approve its game screenshots in References before QA.'
      : 'Run QA on this build and approve the playtest screenshots in References before release.');
  }
  return item;
}

export function checkLive(project: Project, kind: TaskKind) {
  if (!needsStudio(project, kind)) return;
  if (store.state.tasks.some(t => t.studioId && ['running','queued'].includes(t.status))) {
    throw new ApiError(409, 'Wait for the current Studio run to finish.');
  }
  if (store.state.gallery?.some(g => g.projectId === project.id && g.playtest && g.status === 'pending')) {
    throw new ApiError(409, 'Review the current Studio screenshots in References first.');
  }
  if (kind === 'qa') evidence(project, 'dev');
}

export async function preflight(project: Project, items: { kind: TaskKind }[], id?: string) {
  const live = items.filter(item => needsStudio(project, item.kind));
  if (!live.length) return;
  if (live.length !== 1) throw new ApiError(409, 'Select one Studio task. Review development before starting QA.');
  if (!id) throw new ApiError(409, 'Confirm the open Roblox Studio place before starting.');
  await activeStudio(id);
  checkLive(project, live[0].kind);
}
