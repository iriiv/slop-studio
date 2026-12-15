import type { ActivityKind, DocStatus, EmployeeStatus, Project, TaskKind, TaskStatus } from '@shared/types';
import { roadmapIndex, ROADMAP, type Stage } from '@shared/stages';

export const TASK_KIND_LABEL: Record<TaskKind, string> = {
  doc: 'Document', review: 'Review', dev: 'Code', art: 'Art', audio: 'Audio', copy: 'Writing', qa: 'QA', research: 'Research',
};

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  backlog: 'Backlog', queued: 'Queued', running: 'In progress', review: 'In review',
  done: 'Done', failed: 'Failed', cancelled: 'Canceled',
};

export const TASK_COLUMNS: { id: 'active' | 'review' | 'done'; title: string; statuses: TaskStatus[] }[] = [
  { id: 'active', title: 'To do & in progress', statuses: ['backlog', 'queued', 'running'] },
  { id: 'review', title: 'In review', statuses: ['review'] },
  { id: 'done', title: 'Done', statuses: ['done'] },
];

export const DOC_STATUS_LABEL: Record<DocStatus, string> = {
  empty: 'Template', draft: 'Draft', review: 'Checklist ready', approved: 'Approved',
};

export const EMPLOYEE_STATUS_LABEL: Record<EmployeeStatus, string> = {
  idle: 'Available', working: 'Working', error: 'Error',
};

export const ACTIVITY_KIND_LABEL: Record<ActivityKind, string> = {
  handoff: 'Assistant', message: 'Message', command: 'Command', file: 'File', status: 'Status', error: 'Error',
};

export const stageNumber = (stage: Stage) => roadmapIndex(stage) + 1;
export const stageTitle = (stage: Stage) => ROADMAP[roadmapIndex(stage)]?.title ?? stage;
export const stageProgress = (project: Project) => stageNumber(project.stage) / ROADMAP.length;

const dateTime = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const dateOnly = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export function fmtWhen(iso: string | null | undefined): string {
  return iso && Number.isFinite(Date.parse(iso)) ? dateTime.format(new Date(iso)) : '—';
}

export function fmtDate(iso: string | null | undefined): string {
  return iso && Number.isFinite(Date.parse(iso)) ? dateOnly.format(new Date(iso)) : '—';
}

export function relWhen(iso: string): string {
  const min = Math.floor((Date.now() - Date.parse(iso)) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} hr ago`;
  return fmtDate(iso);
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export const clampText = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);
