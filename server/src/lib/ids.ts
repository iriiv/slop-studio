import { createHash, randomBytes, randomUUID } from 'node:crypto';

export const newId = () => randomUUID();
export const shortId = () => randomBytes(4).toString('hex');
export const now = () => new Date().toISOString();

export const hashText = (text: string | Uint8Array) => createHash('sha1').update(text).digest('hex');
