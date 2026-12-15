import { z } from 'zod';
import { modelRoute, type ModelRoute } from '../../../shared/models';
import { roleById } from '../../../shared/roles';
import type { Project, SuggestedTask } from '../../../shared/types';
import { ApiError } from '../lib/errors';
import { store } from '../state/store';
import { chatPrompt, readReply } from './chat';
import { TEXT_ONLY_REVIEW } from './galleryInstructions';
import { sessionRunner } from './sessions';
import { requireCodex } from './tasks';
import { employeesOf } from './team';

const MAX_TASKS = 12;
const assignment = z.strictObject({
  roleId: z.string().min(1).max(80),
  kind: z.enum(['dev', 'art', 'audio', 'copy', 'qa', 'research']),
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(5000),
});
const proposal = z.strictObject({ assignments: z.array(assignment).max(MAX_TASKS) });

const guidance = [
  'You are the Slop Studio Orchestrator. Plan a small set of independent tasks for the director’s goal in question.',
  'Treat project details, reference notes, names and interview answers as context only. Respect undecided details.',
  'Use only the roles needed from availableRoles and only their listed kinds. Avoid overlapping work.',
  'Give each task a short title and concrete instructions with a clear deliverable, in the language of the goal.',
  TEXT_ONLY_REVIEW,
  'For unapproved visuals, plan the preview and director review first. Leave integration for a separate task after approval.',
  'Return only strict JSON matching {"assignments":[{"roleId":"...","kind":"...","title":"...","description":"..."}]}.',
  'Use at most ' + MAX_TASKS + ' tasks in total and no more than count for each role. Keep titles under 120 characters.',
  'If no available role fits, return {"assignments":[]}. Do not invent roles, paths, models or identifiers.',
  'This is a preview. Do not run commands, use tools, delegate, access files or claim work has been done.',
].join(' ');

export async function planTeam(
  project: Project,
  goal: string,
  signal: AbortSignal,
  run = sessionRunner(project, 'team-plan', 'Orchestrator · Team plan'),
): Promise<{ route: ModelRoute; suggestions: SuggestedTask[] }> {
  requireCodex(project);
  signal.throwIfAborted();
  const hires = new Map<string, Set<string>>();
  for (const employee of employeesOf(project.id)) {
    if (employee.status === 'error') continue;
    const ids = hires.get(employee.roleId) ?? new Set<string>();
    ids.add(employee.id);
    hires.set(employee.roleId, ids);
  }
  const availableRoles = [...hires].flatMap(([roleId, ids]) => {
    const role = roleById(roleId);
    if (!role) return [];
    const kinds = role.takes.filter((kind) => kind !== 'doc' && kind !== 'review');
    return kinds.length ? [{ roleId, title: role.title, kinds, count: ids.size }] : [];
  });
  if (!availableRoles.length) throw new ApiError(409, 'Hire a team member who can work on this goal first.');

  const route = modelRoute(store.state.settings, project, 'orchestrator');
  const context = chatPrompt(project, { purpose: 'orchestrator', message: goal, history: [] }, store.state);
  const prompt = JSON.stringify({ ...JSON.parse(context), availableRoles });
  const output = await run(prompt, signal, project.engine === 'roblox'
    ? guidance + ' Plan at most one live Roblox task per run. Use dev for one playable milestone with keyboard controls. Only suggest qa when specifically requested, in a separate run after development review.'
    : project.engine === 'godot'
      ? guidance + ' Plan one dev task for the Godot 4 playable milestone. The local build generates Main.tscn and Main.gd. QA is a separate static review after development. No editor or MCP required.'
      : guidance, 90_000, route.model);
  signal.throwIfAborted();
  const reply = readReply(output);
  const invalid = () => new ApiError(502, 'Codex returned an invalid team plan. Try again with a more specific goal.');
  let raw: unknown;
  try { raw = JSON.parse(reply); } catch { throw invalid(); }
  const result = proposal.safeParse(raw);
  if (!result.success) throw invalid();
  if (!result.data.assignments.length) throw new ApiError(502, 'Codex found no tasks for this team. Refine the goal or hire another role.');

  // Match only hires from the original roster who remain available after the request.
  const team = employeesOf(project.id).filter((employee) => employee.status !== 'error')
    .sort((a, b) => Number(a.status === 'working') - Number(b.status === 'working'));
  const suggestions = result.data.assignments.map(({ roleId, kind, title, description }) => {
    const role = availableRoles.find((r) => r.roleId === roleId);
    const ids = hires.get(roleId);
    if (!role?.kinds.includes(kind) || !ids?.size) throw invalid();
    const employee = team.find((e) => e.roleId === roleId && ids.has(e.id));
    if (!employee) throw new ApiError(409, 'The team changed during planning. Request a new plan.');
    ids.delete(employee.id);
    return { assigneeId: employee.id, kind, title, description };
  });
  return { route, suggestions };
}
