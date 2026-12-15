import fs from 'node:fs';
import path from 'node:path';
import { CONTENT_DIR } from '../config';
import { studioSupported, unavailable } from '../integrations/roblox';
import { parseFrontmatter } from '../lib/frontmatter';
import { AREAS, type Area } from '../../../shared/areas';
import { roleById } from '../../../shared/roles';
import type { DocTemplateInfo, IntegrationId, Question, SkillDoc } from '../../../shared/types';

export interface DocTemplate extends DocTemplateInfo {
  areas: Area[];
  /** Template body without frontmatter. {{name}} is replaced with the game title. */
  body: string;
}

export interface Content {
  questions: Record<Area, Question[]>;
  templates: DocTemplate[];
  skills: SkillDoc[];
  samplePrompt: string;
}

function parseQuestions(text: string, area: Area): Question[] {
  const blocks: string[][] = [];
  let current: string[] = [];
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line.startsWith('# ')) {
      if (line) current.push(line);
      else if (current.length) {
        blocks.push(current);
        current = [];
      }
    }
  }
  if (current.length) blocks.push(current);

  return blocks.map((lines, index) => {
    const textLines: string[] = [];
    let hint: string | undefined;
    let options: string[] | undefined;
    for (const line of lines) {
      if (line.startsWith('hint:')) hint = line.slice(5).trim();
      else if (line.startsWith('options:')) {
        options = line
          .slice(8)
          .split('|')
          .map((s) => s.trim())
          .filter(Boolean);
      } else textLines.push(line);
    }
    const question: Question = { id: `${area}-${index}`, area, text: textLines.join(' ') };
    if (hint) question.hint = hint;
    if (options?.length) question.options = options;
    return question;
  });
}

function loadQuestions(): Record<Area, Question[]> {
  const out = {} as Record<Area, Question[]>;
  for (const area of AREAS) {
    const file = path.join(CONTENT_DIR, 'questions', `${area.id}.md`);
    out[area.id] = parseQuestions(fs.readFileSync(file, 'utf8'), area.id);
  }
  return out;
}

function loadTemplates(dir: string, rel = ''): DocTemplate[] {
  const out: DocTemplate[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const childRel = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      out.push(...loadTemplates(path.join(dir, entry.name), childRel));
      continue;
    }
    if (!entry.name.endsWith('.md')) continue;
    const { data, body } = parseFrontmatter(fs.readFileSync(path.join(dir, entry.name), 'utf8'));
    const ownerRoleId = data.owner ?? '';
    if (!roleById(ownerRoleId)) throw new Error(`Template ${childRel} has an unknown owner “${ownerRoleId}”.`);
    out.push({
      path: `docs/${childRel}`,
      title: data.title ?? entry.name,
      ownerRoleId,
      required: data.required === 'true',
      summary: data.summary ?? '',
      areas: (data.areas ?? '').split(/\s+/).filter(Boolean) as Area[],
      body,
    });
  }
  return out;
}

export function loadSkills(platform = process.platform): SkillDoc[] {
  const dir = path.join(CONTENT_DIR, 'skills');
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.md'))
    .sort()
    .map((name) => {
      const { data, body } = parseFrontmatter(fs.readFileSync(path.join(dir, name), 'utf8'));
      const roblox = data.integration === 'studio' || data.integration === 'robloxMcp';
      const mac = platform === 'darwin';
      const guide = body
        .replace('{{studioLocation}}', mac ? '`/Applications` or `~/Applications` on your Mac' : '`%LOCALAPPDATA%\\Roblox\\Versions` on Windows')
        .replace('{{studioCommand}}', mac
          ? 'codex mcp add Roblox_Studio -- /Applications/RobloxStudio.app/Contents/MacOS/StudioMCP'
          : 'codex mcp add Roblox_Studio -- cmd.exe /c "%LOCALAPPDATA%\\Roblox\\mcp.bat"');
      return {
        id: data.id ?? name.replace(/\.md$/, ''),
        title: data.title ?? name,
        summary: data.summary ?? '',
        integration: (data.integration as IntegrationId | undefined) ?? null,
        body: roblox && !studioSupported(platform) ? unavailable : guide,
      };
    });
}

export function loadContent(): Content {
  return {
    questions: loadQuestions(),
    templates: loadTemplates(path.join(CONTENT_DIR, 'docs')),
    skills: loadSkills(),
    samplePrompt: fs.readFileSync(path.join(CONTENT_DIR, 'sample-prompt.md'), 'utf8').trim(),
  };
}

export const content = loadContent();

export const templateByPath = (docPath: string) => content.templates.find((t) => t.path === docPath);
