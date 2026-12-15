import fs from 'node:fs/promises';
import path from 'node:path';
import { catalog, communityIds } from '../../../shared/skillLibrary';
import type { Engine } from '../../../shared/types';
import { ROOT } from '../config';

const root = path.join(ROOT, 'agent-skills', 'community');

// Project paths are relative to .agents/skills. Never discover scripts by walking user folders.
export function communityFiles(engine: Engine) {
  const files = new Map<string, string>();
  for (const name of ['LICENSE', 'NOTICE', 'SOURCE.md']) {
    files.set('awesome-gamedev-credits/' + name, path.join(root, name));
  }
  for (const id of communityIds(engine)) {
    const { group, files: names } = catalog[id];
    for (const name of names) {
      files.set(id + '/' + name, path.join(root, 'skills', group, id, name));
    }
  }
  return files;
}

export async function bundledGuide(engine: Engine, id: string) {
  const source = communityFiles(engine).get(id + '/SKILL.md');
  return source ? fs.readFile(source, 'utf8') : null;
}
