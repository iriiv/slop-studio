import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const DATA_DIR = process.env.SLOP_DATA_DIR ? path.resolve(process.env.SLOP_DATA_DIR) : path.join(ROOT, 'data');
export const CONTENT_DIR = path.join(ROOT, 'content');
export const DIST_CLIENT_DIR = path.join(ROOT, 'dist', 'client');
export const HOST = '127.0.0.1';
export const PORT = Number(process.env.PORT ?? 8787);
export const CLIENT_ORIGIN = 'http://localhost:5173';
export const DEFAULT_PROJECTS_FOLDER = process.env.SLOP_PROJECTS_DIR ? path.resolve(process.env.SLOP_PROJECTS_DIR) : path.join(path.dirname(ROOT), `${path.basename(ROOT)}-projects`);
