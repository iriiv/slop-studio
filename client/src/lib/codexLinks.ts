import type { Project } from '@shared/types';
import { toast } from './store';

export function sessionPath(project: Project, key: string) {
  return '/p/' + project.id + '/roadmap?chat=1&session=' + encodeURIComponent(key);
}

export function openCodex(project: Project, threadId?: string) {
  const uri = threadId
    ? 'codex://threads/' + encodeURIComponent(threadId)
    : 'codex://new?path=' + encodeURIComponent(project.folder);
  try {
    window.location.assign(uri);
  } catch {
    toast('Could not launch Codex. Open the project folder from Codex sessions.', 'error');
  }
}
