import fs from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from '../config';
import { communityIds, recommendedSkill } from '../../../shared/skillLibrary';
import { bundledGuide, communityFiles } from './skillFiles';
import type { Express } from 'express';
import { z } from 'zod';
import { adjustable, recruit, POWER_LEVELS } from '../../../shared/power';
import { HIRABLE_ROLES, profileSkills, roleById, type DepartmentId, type RoleDef } from '../../../shared/roles';
import type { Project } from '../../../shared/types';
import { ApiError } from '../lib/errors';
import { safeJoin, writeFileAtomic } from '../lib/fsx';
import { hashText, now, newId } from '../lib/ids';
import { store } from '../state/store';
import { GALLERY_RULE } from './galleryInstructions';
import { getProject, touch } from './projects';
import { autoAssignOpenTasks, pump } from './tasks';
import { employeesOf, hire } from './team';

const BASE = '/api/projects/:id/crew';
const DEPARTMENT_SKILLS: Record<DepartmentId, string> = {
  design: 'game-design', art: 'art', dev: 'luau', audio: 'audio', content: 'writing', qa: 'playtest', marketing: 'production',
};
const ROLE_SKILLS: Record<string, string[]> = {
  producer: ['production', 'game-design'],
  'narrative-designer': ['writing', 'game-design'],
  'level-designer': ['game-design', 'art'],
  'ui-designer': ['ui', 'art'],
  'client-developer': ['luau', 'ui'],
  'release-engineer': ['production', 'playtest'],
  'audio-implementer': ['audio', 'luau'],
  'qa-tester': ['playtest', 'luau'],
  'test-automation': ['playtest', 'luau'],
  'code-reviewer': ['luau', 'playtest'],
  'security-reviewer': ['luau', 'playtest'],
  'community-manager': ['writing', 'production'],
};

function specialist(id: string) {
  const role = roleById(id);
  if (!role || role.id === 'orchestrator') throw new ApiError(400, 'Choose a role from the hiring catalog.');
  return role;
}

const BUNDLED_SKILLS = [...new Set([...Object.values(DEPARTMENT_SKILLS), ...Object.values(ROLE_SKILLS).flat()])]
  .map((skill) => `slop-${skill}`).sort();

function available(engine: Project['engine']) {
  return [...(engine === 'roblox' ? BUNDLED_SKILLS : []), ...communityIds(engine)];
}

export function roleSkillIds(roleId: string, profileContent?: string, engine: Project['engine'] = 'roblox') {
  const role = specialist(roleId);
  const skills = ROLE_SKILLS[role.id] ?? [DEPARTMENT_SKILLS[role.department]];
  const defaults = engine === 'roblox' ? skills.map((skill) => `slop-${skill}`) : [];
  const recommended = recommendedSkill(roleId, engine);
  if (recommended) defaults.push(recommended);
  if (profileContent === undefined) return defaults;
  // Never resolve arbitrary paths from an editable profile.
  const allowed = available(engine);
  return [...profileSkills(profileContent, defaults).ids].filter((id) => allowed.includes(id));
}

function profileTemplate(project: Project, role: RoleDef) {
  const bullets = (items: string[]) => items.map((item) => `- ${item}`).join('\n');
  const selected = roleSkillIds(role.id, undefined, project.engine);
  const workflow = `## Project skills\n\n${bullets(selected.map(skill => `.agents/skills/${skill}/SKILL.md`))}\n\n`;
  return `# ${role.title}

${role.persona}

## Responsibilities

${bullets(role.duties)}

## Task types

${role.takes.join(', ') || 'Advisory only'}

## Documents

${bullets(role.writes) || 'No assigned documents.'}

${workflow}## Suggested Codex settings

- Reasoning effort — ${role.reasoning}
- File access — ${role.sandbox}

## Handoff

${GALLERY_RULE}

Follow AGENTS.md. Report what changed, what you checked and any decisions the director still needs to make.
`;
}

// Only use catalog IDs and real directories. A project can contain links to unrelated folders.
async function agentFile(project: Project, relative: string, create = false) {
  const parts = relative.split('/');
  const name = parts.pop()!;
  let dir = project.folder;
  const root = await fs.lstat(dir).catch(ignoreMissing);
  if (!root?.isDirectory()) throw new ApiError(409, 'The project folder is missing or is a link.');
  for (const part of parts) {
    dir = safeJoin(dir, part);
    if (create) {
      await fs.mkdir(dir).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'EEXIST') throw error;
      });
    }
    const stat = await fs.lstat(dir).catch(ignoreMissing);
    if (stat && !stat.isDirectory()) throw new ApiError(409, 'Choose a project folder without links.');
  }
  const file = safeJoin(dir, name);
  const stat = await fs.lstat(file).catch(ignoreMissing);
  if (stat && (!stat.isFile() || stat.nlink !== 1)) throw new ApiError(409, 'Choose a regular Markdown file without links.');
  if (stat && stat.size > 200_000) throw new ApiError(413, 'This file is too large to open in Slop Studio.');
  return file;
}

function ignoreMissing(error: NodeJS.ErrnoException) {
  if (error.code !== 'ENOENT') throw error;
  return null;
}

export async function installOfficeSkills(project: Project) {
  const files = communityFiles(project.engine);
  if (project.engine === 'roblox') {
    for (const id of BUNDLED_SKILLS) files.set(id + '/SKILL.md', path.join(ROOT, 'agent-skills', id, 'SKILL.md'));
  }
  for (const [relative, original] of files) {
    const target = await agentFile(project, '.agents/skills/' + relative, true);
    if (await fs.lstat(target).catch(ignoreMissing)) continue;
    const source = await fs.readFile(original);
    try {
      await fs.writeFile(target, source, { flag: 'wx' });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
}

function forHire(roleId: string) {
  const role = HIRABLE_ROLES.find((candidate) => candidate.id === roleId);
  if (!role) throw new ApiError(400, 'Choose a role from the hiring catalog.');
  return role;
}

const profilePath = (role: RoleDef) => `.agents/roles/${role.id}.md`;

export async function updateDefaultProfiles(project: Project, engine: Project['engine']) {
  for (const role of HIRABLE_ROLES) {
    const file = await agentFile(project, profilePath(role));
    const saved = await fs.readFile(file, 'utf8').catch(ignoreMissing);
    if (saved === profileTemplate(project, role)) {
      await writeFileAtomic(file, profileTemplate({ ...project, engine }, role));
    }
  }
}

export async function ensureRoleProfile(project: Project, roleId: string) {
  const role = forHire(roleId);
  const file = await agentFile(project, profilePath(role), true);
  try {
    await fs.writeFile(file, profileTemplate(project, role), { flag: 'wx' });
  } catch (error) {
    // Hiring another person for this role must preserve custom instructions.
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
}

export async function readRoleProfile(project: Project, roleId: string) {
  const role = specialist(roleId);
  const file = await agentFile(project, profilePath(role));
  const saved = await fs.readFile(file, 'utf8').catch(ignoreMissing);
  const template = profileTemplate(project, role);
  return {
    path: profilePath(role),
    content: saved ?? template,
    template,
    skillIds: available(project.engine),
    revision: saved === null ? null : hashText(saved),
  };
}

const batch = z.object({
  syncPower: z.boolean().optional(),
  roleIds: z.array(z.string()).max(HIRABLE_ROLES.length),
  includeQA: z.boolean().default(false),
  powerLevel: z.number().int().min(0).max(POWER_LEVELS.length - 1).nullable().optional(),
});
const edit = z.object({
  content: z.string().max(50_000).refine((value) => Boolean(value.trim())),
  revision: z.string().nullable(),
});
const saving = new Set<string>();

export function registerCrew(app: Express) {
  app.post(`${BASE}/hire`, async (req, res) => {
    const project = getProject(req.params.id);
    const parsed = batch.safeParse(req.body);
    if (!parsed.success) throw new ApiError(400, 'Check the selected roles and crew power level.');
    const { roleIds, includeQA, powerLevel } = parsed.data;
    if (!roleIds.length && powerLevel === undefined) throw new ApiError(400, 'Choose a role or set a crew power level.');
    const roles = roleIds.map(forHire);
    if (new Set(roleIds).size !== roleIds.length) throw new ApiError(400, 'Choose each role only once.');
    if (!includeQA && roles.some((role) => role.department === 'qa')) {
      throw new ApiError(400, 'Enable QA and review to include these roles.');
    }
    if (parsed.data.syncPower && powerLevel !== undefined) {
      const missing = () => roleIds.filter(id => !employeesOf(project.id).some(e => e.roleId === id));
      await Promise.all(missing().map(id => ensureRoleProfile(project, id)));
      if (getProject(project.id) !== project) throw new ApiError(409, 'Project changed.');
      store.mutate(s => {
        if (powerLevel === null) {
          delete project.powerLevel;
        } else {
          project.powerLevel = powerLevel;
          s.employees = s.employees.filter(e => e.projectId !== project.id || roleIds.includes(e.roleId) || !adjustable(e, s.tasks));
          for (const id of missing()) {
            const employee = recruit(project.id, id, employeesOf(project.id), newId(), now());
            s.employees.push({ ...employee, powerManaged: true });
          }
        }
        touch(project);
      });
      if (powerLevel !== null) autoAssignOpenTasks(project);
      pump();
      res.json({ saved: true });
      return;
    }
    const checkTeam = () => {
      const team = employeesOf(getProject(project.id).id);
      if (team.some((employee) => roleIds.includes(employee.roleId))) {
        throw new ApiError(409, 'Your team changed. Check the suggested roles and try again.');
      }
    };
    checkTeam();
    await Promise.all(roleIds.map((id) => ensureRoleProfile(project, id)));
    checkTeam();
    const hired = roleIds.map((id) => hire(project, id));
    if (hired.length) autoAssignOpenTasks(project);
    if (powerLevel !== undefined) {
      store.mutate(() => {
        if (powerLevel === null) delete project.powerLevel;
        else project.powerLevel = powerLevel;
        touch(project);
      });
      pump();
    }
    res.status(201).json({ hired });
  });

  app.get(`${BASE}/skills/:skillId`, async (req, res) => {
    const project = getProject(req.params.id);
    const { skillId } = req.params;
    if (!available(project.engine).includes(skillId)) {
      throw new ApiError(404, 'Unknown project skill.');
    }
    const path = `.agents/skills/${skillId}/SKILL.md`;
    const file = await agentFile(project, path);
    const content = await fs.readFile(file, 'utf8').catch(ignoreMissing) ?? await bundledGuide(project.engine, skillId);
    if (content === null) throw new ApiError(404, 'This skill file is missing from the project folder.');
    res.json({ path, content });
  });

  app.get(`${BASE}/:roleId`, async (req, res) => {
    res.json(await readRoleProfile(getProject(req.params.id), req.params.roleId));
  });

  app.put(`${BASE}/:roleId`, async (req, res) => {
    const project = getProject(req.params.id);
    const role = specialist(req.params.roleId);
    const parsed = edit.safeParse(req.body);
    if (!parsed.success) throw new ApiError(400, 'Enter a profile of up to 50,000 characters.');
    const key = `${project.id}/${role.id}`;
    if (saving.has(key)) throw new ApiError(409, 'This profile is being saved. Try again shortly.');
    saving.add(key);
    try {
      const current = await readRoleProfile(project, role.id);
      if (current.revision !== parsed.data.revision) {
        throw new ApiError(409, 'This profile changed on disk. Copy your edits, then reload the file.');
      }
      await installOfficeSkills(project);
      const file = await agentFile(project, profilePath(role), true);
      await writeFileAtomic(file, parsed.data.content);
      store.mutate(() => touch(project));
      res.json({ ...current, content: parsed.data.content, revision: hashText(parsed.data.content) });
    } finally {
      saving.delete(key);
    }
  });
}

export async function ensureStarterTeam(project: Project) {
  if (project.starterTeamAdded) return;
  const starter = ['gameplay-developer', 'copywriter', 'code-reviewer'];
  const missing = () => starter.filter(id => !employeesOf(project.id).some(person => person.roleId === id));
  await Promise.all(missing().map(id => ensureRoleProfile(project, id)));
  if (project.starterTeamAdded || getProject(project.id) !== project) return;
  for (const id of missing()) hire(project, id);
  autoAssignOpenTasks(project);
  store.mutate(() => { project.starterTeamAdded = true; touch(project); });
}
