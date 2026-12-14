import { AREAS } from '../../../shared/areas';
import { gateStatus } from '../../../shared/pipeline';
import { roleById } from '../../../shared/roles';
import type { Advice, AdviceHire, Project } from '../../../shared/types';
import { computeCoverage, interviewOf } from './interview';
import { listDocs } from './projects';
import { tasksOf } from './tasks';
import { employeesOf } from './team';

const NICE_LIMIT = 4;

/** Recommendations are derived from the project stage and current team. */
export async function advise(project: Project): Promise<Advice> {
  const team = employeesOf(project.id);
  const docs = await listDocs(project);
  const gate = gateStatus(docs);
  const tasks = tasksOf(project.id);
  const hired = new Set(team.map((e) => e.roleId));
  const hires: AdviceHire[] = [];
  const add = (roleId: string, reason: string, priority: AdviceHire['priority'] = 'need') => {
    if (!roleById(roleId) || hired.has(roleId) || hires.some((h) => h.roleId === roleId)) return;
    if (priority === 'nice' && hires.filter((h) => h.priority === 'nice').length >= NICE_LIMIT) return;
    hires.push({ roleId, reason, priority });
  };

  const alerts: string[] = [];
  const failed = tasks.filter((t) => t.status === 'failed').length;
  if (failed) alerts.push(`${failed} ${failed === 1 ? 'task' : 'tasks'} failed. Check the task log for details.`);
  const unassigned = tasks.filter((t) => t.status === 'backlog' && !t.assigneeId).length;
  if (unassigned) alerts.push(`${unassigned} ${unassigned === 1 ? 'task needs' : 'tasks need'} an assignee.`);
  if (project.stageForced) alerts.push('Development started before all required documents were approved.');

  let headline = '';
  let nextSteps: string[] = [];

  switch (project.stage) {
    case 'pitch': {
      headline = 'Start the interview to turn your game idea into a plan.';
      nextSteps = [
        'Open Interview and describe what players do in your game.',
        'Add references in Reception if you have a visual style in mind.',
      ];
      break;
    }
    case 'interview': {
      const coverage = computeCoverage(interviewOf(project.id));
      const low = AREAS.filter((a) => coverage[a.id] < 1).map((a) => a.title.toLowerCase());
      headline = low.length ? 'A few topics still need your input.' : 'You’ve covered every topic.';
      nextSteps = [
        low.length ? `Finish the questions on ${low.join(', ')}.` : 'Finish the interview and open Team to start hiring.',
        'You can leave decisions to your team and still complete the interview.',
      ];
      const delegated = interviewOf(project.id).answers.filter((a) => a.delegated).length;
      if (delegated) add('game-designer', 'Can help with the decisions you left to the team.', 'nice');
      break;
    }
    case 'preproduction': {
      headline = gate.open
        ? 'All required documents are approved. You can start development.'
        : `You’ve approved ${gate.approved} of ${gate.required} required documents.`;
      for (const doc of docs) {
        if (!doc.ownerRoleId || doc.status === 'approved') continue;
        add(doc.ownerRoleId, `Drafts “${doc.title}”${doc.required ? ' for development' : ''}.`, doc.required ? 'need' : 'nice');
      }
      add('code-reviewer', 'Prepares document reviews before approval.', 'nice');
      const awaiting = docs.filter((d) => d.status === 'review');
      if (awaiting.length) alerts.push(`Check the review notes for ${awaiting.map((d) => d.title).join(', ')}.`);
      nextSteps = gate.open
        ? ['Open Docs and start development.']
        : [
            'In Docs, choose “Draft documents” to create a task for each template.',
            'Run the tasks, then open the drafts in Docs.',
            'Check each draft, request a review and approve the required documents.',
          ];
      break;
    }
    case 'development': {
      headline = 'Plan the work and track progress in Tasks.';
      add('gameplay-developer', 'Builds core gameplay, services and remote events.');
      add('qa-tester', 'Checks each build against the test plan.');
      add('code-reviewer', 'Reviews changes before they go into a build.');
      add('builder-3d', 'Builds characters and environments.', 'nice');
      add('artist-2d', 'Draws icons and thumbnails.', 'nice');
      add('client-developer', 'Handles input, cameras and interfaces.', 'nice');
      nextSteps = [
        'Create and assign tasks from docs/15-roadmap.md.',
        'Run one or two tasks at a time and check the results.',
        'Move to QA once the core gameplay works.',
      ];
      break;
    }
    case 'qa': {
      headline = 'Test the build and fix game-breaking bugs before release.';
      add('qa-tester', 'Runs test cases on mobile and desktop.');
      add('code-reviewer', 'Reviews fixes.');
      add('security-reviewer', 'Checks how the game protects players and their data.');
      nextSteps = ['Run the smoke tests in docs/12-qa-plan.md.', 'Assign critical bugs to developers.'];
      break;
    }
    default: {
      headline = 'Prepare your game for launch.';
      add('release-engineer', 'Builds the place file and prepares it for publishing.');
      add('community-manager', 'Writes launch notes and responds to players.', 'nice');
      add('localizer', 'Adapts game text for other languages.', 'nice');
      nextSteps = ['Set up the game page with docs/14-store-listing.md.', 'Collect feedback from your first players.'];
    }
  }

  const idle = team.filter((e) => e.status === 'idle').length;
  if (project.stage !== 'pitch' && idle && tasks.every((t) => ['done', 'cancelled'].includes(t.status))) {
    alerts.push(`${idle} of ${team.length} team members available for new tasks.`);
  }

  return { headline, hires, nextSteps, alerts };
}
