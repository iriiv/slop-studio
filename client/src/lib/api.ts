import type { DocTemplateInfo, IntegrationId, Project, SkillDoc } from '@shared/types';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export const API_BASE: string = import.meta.env.DEV ? 'http://127.0.0.1:8787' : '';

async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_BASE + path, {
      method,
      signal,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the local server. Start Slop Studio and try again.');
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`, data ?? {});
  return data as T;
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => request<T>('GET', path, undefined, signal),
  post: <T>(path: string, body?: unknown, signal?: AbortSignal) => request<T>('POST', path, body ?? {}, signal),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
  del: <T>(path: string) => request<T>('DELETE', path),
  async upload<T>(path: string, files: File[], fields: Record<string, string> = {}): Promise<T> {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) form.append(name, value);
    for (const file of files) form.append('files', file, file.name);
    let res: Response;
    try {
      res = await fetch(API_BASE + path, { method: 'POST', body: form });
    } catch {
      throw new ApiError(0, 'Cannot reach the local server. Start Slop Studio and try again.');
    }
    const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
    if (!res.ok) throw new ApiError(res.status, data?.error ?? 'Upload failed. Try again.', data ?? {});
    return data as T;
  },
};

export const P = (projectId: string) => `/api/projects/${projectId}`;

export type ExportFormat = 'plan' | 'handoff';

export async function downloadProject(project: Project, format: ExportFormat | 'assets') {
  const query = format === 'assets' ? '?assets=1' : format === 'plan' ? '?format=plan' : '';
  const res = await fetch(API_BASE + P(project.id) + '/export' + query);
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Export failed. Check your project folder.');
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = project.slug + '-' + (format === 'assets' ? 'project' : format) + '.zip';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export const referenceFileUrl = (projectId: string, refId: string) =>
  `${API_BASE}${P(projectId)}/references/${refId}/file`;

export interface Meta {
  defaultProjectsFolder: string;
  canPickFolder: boolean;
  templates: DocTemplateInfo[];
  skills: SkillDoc[];
  samplePrompt: string;
  backend: { id: string | null; title: string | null };
}

export type { IntegrationId };
