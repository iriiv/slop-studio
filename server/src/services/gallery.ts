import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { homedir } from 'node:os';
import type { ImageOutput } from './codexBridge';
import { z } from 'zod';
import type { GalleryItem, Project, Task } from '../../../shared/types';
import { ApiError } from '../lib/errors';
import { isInside, safeJoin, slugify } from '../lib/fsx';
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
  conceptId: z.string().max(128).optional(),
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

export async function attachedImages(project: Project, task: Task) {
  const paths = task.description.split('**Image references**\n\n').at(1)?.split('\n') ?? [];
  const refs = store.state.references.filter(r => r.projectId === project.id && r.kind === 'image' &&
    paths.includes('    docs/references/' + r.filename));
  if (!refs.length) return [];
  const folder = await directory(project, ['docs', 'references']);
  const frames: Buffer[] = [];
  let size = 0;
  for (const { filename } of refs) {
    if (!/\.(png|jpe?g|webp)$/i.test(filename)) throw new ApiError(400, 'Use PNG, JPEG or WebP references for image generation.');
    const buffer = await readMedia(safeJoin(folder, filename));
    mediaType({ filename, buffer });
    size += buffer.length;
    if (size > MAX_FILE_SIZE) throw new ApiError(413, 'Keep image references under 25 MiB combined.');
    frames.push(buffer);
  }
  return frames;
}

function storedName(item: GalleryItem, media: GalleryItem['media'][number]) {
  const extension = path.extname(media.filename).toLowerCase();
  if (!/^[a-zA-Z0-9_-]+$/.test(media.id) || !formats[extension]) throw new ApiError(404, 'Preview not found.');
  if (item.storage === 'art') {
    const number = String(item.media.indexOf(media) + 1).padStart(2, '0');
    return number + '-' + slugify(item.title).slice(0, 48) + extension;
  }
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
  const filename = (task.imageKind ?? 'image') + '.' + ext;
  mediaType({ filename, buffer });
  const item = await savePreviews(project, { kind: 'art', title: task.title, description: task.description },
    task, [{ filename, buffer }], () => signal.throwIfAborted());
  return { item, files: [[...versionFolder(item), storedName(item, item.media[0])].join('/')] };
}

const modelExt = /\.(glb|blend|fbx|obj)$/i;

function validateModel(file: Preview) {
  const { filename, buffer } = file;
  const ext = path.extname(filename).toLowerCase();
  const header = buffer.subarray(0, 2048).toString('utf8');
  if (!/^[\p{L}\p{N}_ -][\p{L}\p{N}_. -]{0,117}\.(glb|blend|fbx|obj)$/iu.test(filename) ||
      /^(con|prn|aux|nul|com\d|lpt\d)\./i.test(filename) || buffer.length > MAX_FILE_SIZE ||
      !(ext === '.glb' && header.startsWith('glTF') && buffer.length >= 20 && buffer.readUInt32LE(8) === buffer.length ||
        ext === '.blend' && (header.startsWith('BLENDER') || buffer.subarray(0,4).toString('hex') === '28b52ffd' || buffer.subarray(0,2).toString('hex') === '1f8b') ||
        ext === '.fbx' && /^(Kaydara FBX Binary|;\s*FBX)/.test(header) ||
        ext === '.obj' && /^v\s+[-+.\d]/m.test(buffer.toString('utf8')))) {
    throw new ApiError(400, 'Choose a valid GLB, BLEND, FBX or OBJ with a simple filename, up to 25 MiB.');
  }
}

export function versionFolder(item: GalleryItem) {
  if (item.storage === 'art') return ['art', item.assetTaskId || item.taskId || 'unassigned', item.id];
  return item.storage === 'assets' ? ['assets', 'studio-gallery', item.assetTaskId || item.taskId || 'unassigned', item.id] : [STORAGE, item.id];
}

export async function revealTarget(project: Project, itemId: string, mediaId?: string) {
  const item = galleryItem(project, itemId);
  const media = mediaId ? item.media.find(m => m.id === mediaId) : undefined;
  const filename = media ? storedName(item, media) : !mediaId && item.modelFile?.filename;
  if (!filename || path.basename(filename) !== filename || /[\\/:]/.test(filename)) throw new ApiError(404, 'Asset not found.');
  const folder = await directory(project, versionFolder(item));
  const file = safeJoin(folder, filename);
  const info = await fs.lstat(file).catch(() => null);
  if (!info?.isFile() || info.nlink !== 1) throw new ApiError(404, 'The asset is missing from this project folder.');
  return file;
}

export async function getModel(project: Project, itemId: string) {
  const item = galleryItem(project, itemId);
  const model = item.modelFile;
  if (!model || path.basename(model.filename) !== model.filename || !modelExt.test(model.filename)) throw new ApiError(404, 'Model not found.');
  const folder = await directory(project, versionFolder(item));
  const buffer = await readMedia(safeJoin(folder, model.filename));
  if (digest(buffer) !== model.sha256) throw new ApiError(409, 'Model changed. Submit the new version for review.');
  return { filename: model.filename, buffer };
}

export async function getMedia(project: Project, itemId: string, mediaId: string) {
  const item = galleryItem(project, itemId);
  const media = item.media.find(m => m.id === mediaId);
  if (!media) throw new ApiError(404, 'Preview not found.');
  try {
    const folder = await directory(project, versionFolder(item));
    const buffer = await readMedia(safeJoin(folder, storedName(item, media)));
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
export async function savePreviews(project: Project, input: Submission, task: Task | undefined, outputs: Preview[], check: () => void, storage: 'art' | 'assets' = 'art') {
  const prior = task && store.state.gallery?.find(i => i.projectId === project.id && i.revisionTaskId === task.id);
  const conceptId = prior?.conceptId ?? input.conceptId;
  const assetTaskId = prior?.assetTaskId ?? prior?.taskId ?? input.taskId ?? task?.id;
  if (conceptId) {
    const concept = galleryItem(project, conceptId);
    if (concept.status !== 'approved' || concept.playtest || concept.modelFile || !concept.media.some(m => m.kind === 'image') || input.kind !== 'model') {
      throw new ApiError(409, 'Choose an approved concept image for this model.');
    }
    await getMedia(project, concept.id, concept.media.find(m => m.kind === 'image')!.id);
  }
  const models = outputs.filter(f => modelExt.test(f.filename));
  const files = outputs.filter(f => !modelExt.test(f.filename));
  const model = models[0];
  if (conceptId && !model) throw new ApiError(400, 'Attach a 3D file for this concept.');
  if (model) {
    if (models.length > 1 || input.kind !== 'model') throw new ApiError(400, 'Submit one model per 3D version.');
    validateModel(model);
    if (!files.some(f => mediaType(f).startsWith('image/'))) throw new ApiError(400, 'Include an image of this model for review.');
  }
  if (!files.length || files.length > MAX_FILES) throw new ApiError(400, 'Choose between one and eight previews.');
  if (outputs.reduce((total, file) => total + file.buffer.length, 0) > MAX_TOTAL_SIZE) {
    throw new ApiError(413, 'Keep the combined previews under 100 MiB.');
  }
  const item: GalleryItem = {
    storage, conceptId, assetTaskId,
    ...(model ? { modelFile: { filename: model.filename, size: model.buffer.length, sha256: digest(model.buffer) } } : {}),
    id: newId(), projectId: project.id, taskId: task?.id ?? null, assigneeId: task?.assigneeId ?? null,
    title: input.title, description: input.description, kind: input.kind, status: 'pending', createdAt: now(),
    media: files.map(file => ({
      id: newId(), filename: file.filename, kind: mediaType(file).startsWith('video/') ? 'video' : 'image',
      sha256: digest(file.buffer),
    })),
  };
  const root = await directory(project, versionFolder(item).slice(0, -1), true);
  const folder = safeJoin(root, item.id);
  await fs.mkdir(folder);
  try {
    for (const [index, media] of item.media.entries()) {
      const file = safeJoin(folder, storedName(item, media));
      await fs.writeFile(file, files[index].buffer, { flag: 'wx' });
    }
    if (model) await fs.writeFile(safeJoin(folder, model.filename), model.buffer, { flag: 'wx' });
    check();
    return item;
  } catch (error) {
    if (model) await fs.unlink(safeJoin(folder, model.filename)).catch(() => {});
    await Promise.all(item.media.map(media => fs.unlink(safeJoin(folder, storedName(item, media))).catch(() => {})));
    await fs.rmdir(folder).catch(() => {});
    throw error;
  }
}

export async function submitGalleryItem(project: Project, input: Submission, files: Express.Multer.File[]) {
  const task = input.taskId ? store.state.tasks.find(t => t.projectId === project.id && t.id === input.taskId) : undefined;
  if (input.taskId && !task) throw new ApiError(404, 'Task not found in this project.');
  if (project.engine === 'roblox' && task?.kind === 'dev') throw new ApiError(409, 'Run the task in Studio. Only live captures qualify for review.');
  const existing = task && reviewForTask(task);
  const assignee = task?.assigneeId, started = task?.startedAt;
  const check = () => {
    getProject(project.id);
    if (task && (!store.state.tasks.includes(task) || (task.kind !== 'art' && task.kind !== 'dev') ||
        !['backlog', 'done', 'review'].includes(task.status) || reviewForTask(task) !== existing ||
        task.assigneeId !== assignee || task.startedAt !== started)) {
      throw new ApiError(409, 'Task changed. Refresh and choose an available art or development task.');
    }
  };
  check();
  const item = await savePreviews(project, input, existing ? undefined : task, files.map(file => ({
    filename: file.originalname, buffer: file.buffer, mimetype: file.mimetype,
  })), check);
  store.mutate(s => {
    (s.gallery ??= []).push(item);
    if (task && !existing) {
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
    .filter(name => !/[\\/:\x00-\x1f]/.test(name) && (!!formats[path.extname(name).toLowerCase()] || modelExt.test(name))))];
  if (!names.length || !task.startedAt) return;
  if (names.length > MAX_FILES + 1) throw new ApiError(413, 'Submit at most eight previews per task.');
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
  const kind = previous?.kind ?? (roleId === 'builder-3d' || names.some(n => modelExt.test(n)) ? 'model' : animated ? 'animation' : 'art');
  return savePreviews(project, { title: task.title, description: task.description, kind }, task, previews,
    () => signal.throwIfAborted());
}
