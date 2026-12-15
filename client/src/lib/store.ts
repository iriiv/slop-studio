import { useEffect, useState } from 'react';
import { create } from 'zustand';
import type {
  Advice,
  AppState,
  DocInfo,
  DocTemplateInfo,
  Employee,
  IntegrationStatus,
  Interview,
  Project,
  Reference,
  Task,
} from '@shared/types';
import { gateStatus, type GateStatus } from '@shared/pipeline';
import { API_BASE, P, api, type Meta } from './api';

export interface Toast {
  id: number;
  text: string;
  kind: 'info' | 'error' | 'ok';
}

interface AppStore {
  state: AppState | null;
  meta: Meta | null;
  integrations: IntegrationStatus[] | null;
  /** Советы Оркестратора по проектам. */
  advice: Record<string, Advice>;
  connected: boolean;
  connectionFailed: boolean;
  toasts: Toast[];
  selectedEmployeeId: string | null;
}

export const useApp = create<AppStore>(() => ({
  state: null,
  meta: null,
  integrations: null,
  advice: {},
  connected: false,
  connectionFailed: false,
  toasts: [],
  selectedEmployeeId: null,
}));

export async function refreshAdvice(projectId: string): Promise<void> {
  try {
    const advice = await api.get<Advice>(`${P(projectId)}/advice`);
    useApp.setState((s) => ({ advice: { ...s.advice, [projectId]: advice } }));
  } catch {
    /* совет обновится при следующем изменении состояния */
  }
}

export function useAssistantEnabled(project: Project | undefined) {
  return useApp(s => Boolean(project && project.assistant !== 'local' && s.state?.settings.codexEnabled));
}

/** Подтягивает совет Оркестратора, когда меняется то, от чего он зависит. */
export function useAdvice(projectId: string | undefined): Advice | undefined {
  const signature = useApp((s) => {
    const current = s.state ? project(s.state, projectId) : undefined;
    if (!current || !s.state) return '';
    const tasks = tasksOf(s.state, projectId ?? '');
    return [
      current.stage,
      s.state.employees.filter((e) => e.projectId === projectId).length,
      tasks.length,
      tasks.filter((t) => t.status === 'failed').length,
      tasks.filter((t) => t.status === 'backlog' && !t.assigneeId).length,
    ].join('|');
  });
  useEffect(() => {
    if (!projectId || !signature) return;
    let alive = true;
    api
      .get<Advice>(`${P(projectId)}/advice`)
      .then(
        (advice) => void (alive && useApp.setState((s) => ({ advice: { ...s.advice, [projectId]: advice } }))),
        () => undefined,
      );
    return () => {
      alive = false;
    };
  }, [projectId, signature]);
  return useApp((s) => (projectId ? s.advice[projectId] : undefined));
}

let toastSeq = 0;

export function toast(text: string, kind: Toast['kind'] = 'info'): void {
  const id = ++toastSeq;
  useApp.setState((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, kind }] }));
  setTimeout(() => useApp.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 4500);
}

/** Обёртка для действий: показывает ошибку тостом вместо падения интерфейса. */
export async function act<T>(fn: () => Promise<T>, okText?: string): Promise<T | undefined> {
  try {
    const result = await fn();
    if (okText) toast(okText, 'ok');
    return result;
  } catch (err) {
    toast(err instanceof Error ? err.message : String(err), 'error');
    return undefined;
  }
}

let started = false;

export function startSync(): void {
  if (started) return;
  started = true;
  const events = new EventSource(`${API_BASE}/api/events`);
  events.addEventListener('state', (event) => {
    try {
      useApp.setState({ state: JSON.parse((event as MessageEvent<string>).data) as AppState, connected: true, connectionFailed: false });
    } catch {
      /* повреждённый кадр состояния пропускаем */
    }
  });
  events.onerror = () => useApp.setState({ connected: false, connectionFailed: true });
  events.onopen = () => {
    if (useApp.getState().connectionFailed) loadMeta();
  };
  loadMeta();
  // Release the previous store's connection when Vite replaces this module.
  import.meta.hot?.dispose(() => events.close());
}

function loadMeta() {
  api.get<Meta>('/api/meta').then(
    (meta) => useApp.setState({ meta }),
    () => undefined,
  );
}

async function refreshIntegrations(force = false): Promise<void> {
  try {
    useApp.setState({ integrations: await api.get<IntegrationStatus[]>(`/api/integrations${force ? '?refresh=1' : ''}`) });
  } catch {
    /* статус интеграций покажем при следующем открытии серверной */
  }
}

// Checking installed tools starts CLI processes. Only check while a consumer is
// visible, including when a director comes back from Studio or reconnects.
export function useToolChecks(enabled: boolean) {
  const connected = useApp(s => s.connected);
  const [checking, setChecking] = useState(enabled);
  useEffect(() => {
    if (!enabled || !connected) return;
    let active = true;
    setChecking(true);
    void refreshIntegrations().finally(() => { if (active) setChecking(false); });
    const onFocus = () => { void refreshIntegrations(); };
    window.addEventListener('focus', onFocus);
    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
    };
  }, [enabled, connected]);
  const recheck = async () => {
    setChecking(true);
    try { await refreshIntegrations(true); } finally { setChecking(false); }
  };
  return { checking, recheck };
}

// ── Селекторы ────────────────────────────────────────────────────────────────

export const project = (s: AppState, id: string | undefined): Project | undefined =>
  s.projects.find((p) => p.id === id);

export const employeesOf = (s: AppState, projectId: string): Employee[] =>
  s.employees.filter((e) => e.projectId === projectId);

export const tasksOf = (s: AppState, projectId: string): Task[] =>
  s.tasks.filter((t) => t.projectId === projectId);

export const referencesOf = (s: AppState, projectId: string): Reference[] =>
  s.references.filter((r) => r.projectId === projectId);

export const pendingReviews = (s: AppState, projectId: string) =>
  s.gallery?.filter(item => item.projectId === projectId && item.status === 'pending').length ?? 0;

export const interviewOf = (s: AppState, projectId: string): Interview =>
  s.interviews[projectId] ?? { status: 'idle', rounds: [], answers: [] };

export const latestLog = (task: Task) => task.log[task.log.length - 1];

export function recentActivity(s: AppState, projectId: string, limit = 6) {
  const items = tasksOf(s, projectId).flatMap((task) =>
    task.log.slice(-40).map((item) => ({ ...item, task, employee: s.employees.find((e) => e.id === task.assigneeId) })),
  );
  return items.sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, limit);
}

export function docsGate(docs: DocInfo[]): GateStatus {
  return gateStatus(docs);
}

export const requiredTemplates = (templates: DocTemplateInfo[] | null | undefined) =>
  (templates ?? []).filter((t) => t.required);

export const employeeName = (s: AppState, id: string | null | undefined): string | null =>
  s.employees.find((e) => e.id === id)?.name ?? null;
