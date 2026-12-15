import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { homedir } from 'node:os';
import type { ImageOutput } from './codexBridge';
import { z } from 'zod';
import type { GalleryItem, Project, Task } from '../../../shared/types';
import { ApiError } from '../lib/errors';
import { isInside, safeJoin } from '../lib/fsx';
import { newId, now } from '../lib/ids';
import { store } from '../state/store';
import { getProject, touch } from './projects';

export const MAX_FILES = 8;
export const MAX_FILE_SIZE = 25 * 1024 * 1024;
export const MAX_TOTAL_SIZE = 100 * 1024 * 1024;
const STORAGE = '.studio-gallery';
const formats: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.mp4': 'video/mp4', '.webm': 'video/webm',
};
export const submissionSchema = z.strictObject({
  title: z.string().trim().min(1, 'Enter a title.').max(120),
  description: z.string().trim().min(1, 'Describe this version before submitting it.').max(5000),
  kind: z.enum(['model', 'art', 'animation']),
  taskId: z.string().max(128).optional(),
});
export const decisionSchema = z.strictObject({
  status: z.enum(['approved', 'rejected', 'changes']),
  feedback: z.string().trim().max(3000).optional(),
}).refine(d => d.status !== 'changes' || !!d.feedback, 'Describe the changes you want.');

type Submission = z.infer<typeof submissionSchema>;
export type GalleryDecision = z.infer<typeof decisionSchema>;
type Preview = { filename: string; buffer: Buffer; mimetype?: string };
const digest = (data: Buffer) => createHash('sha256').update(data).digest('hex');

export function galleryItem(project: Project, id: string) {
  const item = store.state.gallery?.find(i => i.projectId === project.id && i.id === id);
  if (!item) throw new ApiError(404, 'Gallery item not found.');
  return item;
}

export function reviewForTask(task: Task) {
  return store.state.gallery?.find(i => i.projectId === task.projectId && i.taskId === task.id);
}

function mediaType({ filename, buffer, mimetype }: Preview) {
  if (!filename || filename.length > 255 || /[\\/:*?"<>|\x00-\x1f]/.test(filename)) {
    throw new ApiError(400, 'Choose a file with a simple filename.');
  }
  const mime = formats[path.extname(filename).toLowerCase()];
  const tag = (from: number, name: string) => buffer.toString('latin1', from, from + name.length) === name;
  const valid = mime === 'image/png' ? tag(0, '\x89PNG\r\n\x1a\n') && tag(12, 'IHDR')
    : mime === 'image/jpeg' ? tag(0, '\xff\xd8\xff')
    : mime === 'image/gif' ? tag(0, 'GIF87a') || tag(0, 'GIF89a')
    : mime === 'image/webp' ? tag(0, 'RIFF') && tag(8, 'WEBP') && tag(12, 'VP8')
    : mime === 'video/mp4' ? tag(4, 'ftyp') && /^(?:iso\d|isom|mp4[12]|avc1|dash|M4V |MSNV)/.test(buffer.toString('latin1', 8, 12))
    : mime === 'video/webm' && tag(0, '\x1a\x45\xdf\xa3') && buffer.subarray(4, 4096).includes('webm');
  if (!valid || (mimetype && mimetype !== 'application/octet-stream' && mimetype !== mime)) {
    throw new ApiError(415, 'Choose a PNG, JPEG, WebP, GIF, MP4 or WebM file with a matching file type.');
  }
  return mime;
}

// Validate every directory separately, including the project root. Never follow junctions.
async function directory(project: Project, parts: string[], create = false) {
  let folder = project.folder;
  for (const part of ['', ...parts]) {
    if (part) {
      if (!/^[a-zA-Z0-9_-]+$/.test(part) && part !== STORAGE) throw new ApiError(400, 'Invalid gallery path.');
      folder = safeJoin(folder, part);
      if (create) {
        try { await fs.mkdir(folder); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
      }
    }
    const info = await fs.lstat(folder);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new ApiError(409, 'Gallery folders cannot be links.');
  }
  return folder;
}

async function readMedia(file: string, since?: number) {
  const info = await fs.lstat(file);
  if (!info.isFile() || info.nlink !== 1 || (since !== undefined && info.birthtimeMs < since)) {
    throw new ApiError(409, 'Only new, regular media files can be submitted.');
  }
  if (info.size > MAX_FILE_SIZE) throw new ApiError(413, 'Each preview must be at most 25 MiB.');
  await using handle = await fs.open(file, 'r');
  const opened = await handle.stat();
  if (opened.dev !== info.dev || opened.ino !== info.ino || opened.nlink !== 1 || opened.size !== info.size) {
    throw new ApiError(409, 'The media file changed. Try again.');
  }
  return await handle.readFile();
}

function storedName(media: GalleryItem['media'][number]) {
  const extension = path.extname(media.filename).toLowerCase();
  if (!/^[a-zA-Z0-9_-]+$/.test(media.id) || !formats[extension]) throw new ApiError(404, 'Preview not found.');
  return media.id + extension;
}

// Only consume the structured image event for this turn. Never open a path
// mentioned by the model in text, or guess from the newest file in a directory.
export async function saveGeneratedImage(project: Project, task: Task, output: ImageOutput, signal: AbortSignal) {
  const raw = output.result?.replace(/^data:image\/(?:png|jpeg|webp);base64,/, '');
  let buffer: Buffer;
  if (raw && raw.length <= Math.ceil(MAX_FILE_SIZE / 3) * 4 && /^(?:iVBOR|\/9j\/|UklG)/.test(raw)) {
    buffer = Buffer.from(raw, 'base64');
  } else if (output.savedPath && path.isAbsolute(output.savedPath)) {
    const root = path.join(process.env.CODEX_HOME || path.join(homedir(), '.codex'), 'generated_images');
    const file = output.savedPath;
    if (!isInside(root, file) || !isInside(await fs.realpath(root), await fs.realpath(file))) {
      throw new ApiError(409, 'Codex returned an image outside its generation folder.');
    }
    buffer = await readMedia(file);
  } else {
    throw new ApiError(502, 'Codex did not return a local image. Check the Codex session and upload the preview manually.');
  }
  signal.throwIfAborted();
  if (!buffer.length || buffer.length > MAX_FILE_SIZE) throw new ApiError(413, 'Generated image must be under 25 MiB.');
  const ext = buffer[0] === 137 ? 'png' : buffer[0] === 255 ? 'jpg' : 'webp';
  const filename = task.imageKind + '-' + newId() + '.' + ext;
  mediaType({ filename, buffer });
  const folder = await directory(project, ['artifacts', task.id], true);
  await fs.writeFile(safeJoin(folder, filename), buffer, { flag: 'wx' });
  const item = await savePreviews(project, { kind: 'art', title: task.title, description: task.description },
    task, [{ filename, buffer }], () => signal.throwIfAborted());
  return { item, files: ['artifacts/' + task.id + '/' + filename] };
}

export async function getMedia(project: Project, itemId: string, mediaId: string) {
  const item = galleryItem(project, itemId);
  const media = item.media.find(m => m.id === mediaId);
  if (!media) throw new ApiError(404, 'Preview not found.');
  try {
    const folder = await directory(project, [STORAGE, item.id]);
    const buffer = await readMedia(safeJoin(folder, storedName(media)));
    if (media.sha256 && digest(buffer) !== media.sha256) {
      throw new ApiError(409, 'This file changed after submission. Submit the new version for review.');
    }
    return { buffer, filename: media.filename, mime: mediaType({ filename: media.filename, buffer }) };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new ApiError(404, 'Preview file not found.');
    throw error;
  }
}

/** Keep a snapshot separate from writable task outputs, so later runs cannot change an approved preview. */
export async function savePreviews(project: Project, input: Submission, task: Task | undefined, files: Preview[], check: () => void) {
  if (!files.length || files.length > MAX_FILES) throw new ApiError(400, 'Choose between one and eight previews.');
  if (files.reduce((total, file) => total + file.buffer.length, 0) > MAX_TOTAL_SIZE) {
    throw new ApiError(413, 'Keep the combined previews under 100 MiB.');
  }
  const item: GalleryItem = {
    id: newId(), projectId: project.id, taskId: task?.id ?? null, assigneeId: task?.assigneeId ?? null,
    title: input.title, description: input.description, kind: input.kind, status: 'pending', createdAt: now(),
    media: files.map(file => ({
      id: newId(), filename: file.filename, kind: mediaType(file).startsWith('video/') ? 'video' : 'image',
      sha256: digest(file.buffer),
    })),
  };
  const root = await directory(project, [STORAGE], true);
  const folder = safeJoin(root, item.id);
  await fs.mkdir(folder);
  try {
    for (const [index, media] of item.media.entries()) {
      const file = safeJoin(folder, storedName(media));
      await fs.writeFile(file, files[index].buffer, { flag: 'wx' });
    }
    check();
    return item;
  } catch (error) {
    await Promise.all(item.media.map(media => fs.unlink(safeJoin(folder, storedName(media))).catch(() => {})));
    await fs.rmdir(folder).catch(() => {});
    throw error;
  }
}

export async function submitGalleryItem(project: Project, input: Submission, files: Express.Multer.File[]) {
  const task = input.taskId ? store.state.tasks.find(t => t.projectId === project.id && t.id === input.taskId) : undefined;
  if (input.taskId && !task) throw new ApiError(404, 'Task not found in this project.');
  if (project.engine === 'roblox' && task?.kind === 'dev') throw new ApiError(409, 'Run the task in Studio. Only live captures qualify for review.');
  const assignee = task?.assigneeId, started = task?.startedAt;
  const check = () => {
    getProject(project.id);
    if (task && (!store.state.tasks.includes(task) || (task.kind !== 'art' && task.kind !== 'dev') ||
        !['backlog', 'done', 'review'].includes(task.status) || reviewForTask(task) ||
        task.assigneeId !== assignee || task.startedAt !== started)) {
      throw new ApiError(409, 'Choose an art or development task without an existing gallery entry.');
    }
  };
  check();
  const item = await savePreviews(project, input, task, files.map(file => ({
    filename: file.originalname, buffer: file.buffer, mimetype: file.mimetype,
  })), check);
  store.mutate(s => {
    (s.gallery ??= []).push(item);
    if (task) {
      task.status = 'review';
      task.finishedAt = item.createdAt;
      task.log.push({ id: newId(), ts: item.createdAt, kind: 'status', text: 'Waiting for gallery review.' });
    }
    touch(project);
  });
  return item;
}

/** Only explicit task outputs inside artifacts/<taskId>/ qualify. Never scan the project or import references. */
export async function prepareTaskReview(project: Project, task: Task, roleId: string, files: string[], signal: AbortSignal) {
  const prefix = `artifacts/${task.id}/`;
  const names = [...new Set(files.filter(file => file.startsWith(prefix))
    .map(file => file.slice(prefix.length))
    .filter(name => !/[\\/:\x00-\x1f]/.test(name) && !!formats[path.extname(name).toLowerCase()]))];
  if (!names.length || !task.startedAt) return;
  if (names.length > MAX_FILES) throw new ApiError(413, 'Submit at most eight previews per task.');
  const folder = await directory(project, ['artifacts', task.id]);
  const previews: Preview[] = [];
  let total = 0;
  for (const filename of names) {
    signal.throwIfAborted();
    const buffer = await readMedia(safeJoin(folder, filename), Date.parse(task.startedAt));
    total += buffer.length;
    if (total > MAX_TOTAL_SIZE) throw new ApiError(413, 'Keep the combined previews under 100 MiB.');
    previews.push({ filename, buffer });
  }
  const previous = store.state.gallery?.find(item => item.projectId === project.id && item.revisionTaskId === task.id);
  const animated = roleId === 'vfx-animator' || names.some(name => /\.(mp4|webm|gif)$/i.test(name));
  const kind = previous?.kind ?? (roleId === 'builder-3d' ? 'model' : animated ? 'animation' : 'art');
  return savePreviews(project, { title: task.title, description: task.description, kind }, task, previews,
    () => signal.throwIfAborted());
}
