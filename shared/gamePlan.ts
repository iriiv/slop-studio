import { ROADMAP, roadmapIndex } from './stages';
import type { Project } from './types';

type PlanStage = (typeof ROADMAP)[number]['id'];
export interface GamePlan {
  checked: string[];
  items: { id: string; stage: PlanStage; title: string }[];
}
export type PlanChange =
  | { action: 'check'; id: string; done: boolean }
  | { action: 'add'; stage: PlanStage; title: string }
  | { action: 'remove'; id: string };

// Keep stable IDs so editing the prompts never moves a saved checkmark.
export const planSteps = {
  interview: [
    { id: 'loop', title: 'Describe the core loop', hint: 'What does the player do over and over?', path: 'reception' },
    { id: 'goal', title: 'Set a goal and a challenge', hint: 'Decide what counts as a win and what can go wrong.', path: 'interview' },
    { id: 'look', title: 'Choose a visual direction', hint: 'Collect a reference for the setting, colors or characters.', path: 'references' },
  ],
  preproduction: [
    { id: 'scope', title: 'Scope the first playable version', hint: 'Pick one level, one mechanic and a clear ending.', path: 'roadmap' },
    { id: 'team', title: 'Review the team', hint: 'Decide who owns the first mechanic, art and testing.', path: 'team' },
    { id: 'setup', title: 'Choose how to build', hint: 'Set up an engine here or export the plan to build elsewhere.', path: 'build' },
  ],
  development: [
    { id: 'split', title: 'Break the prototype into tasks', hint: 'Give each task an owner and a way to tell when it works.', path: 'tasks' },
    { id: 'prototype', title: 'Play through the core loop', hint: 'Check the controls, feedback and restart flow.', path: 'tasks' },
    { id: 'review', title: 'Review the first build', hint: 'Look through the previews and flag changes for the team.', path: 'gallery' },
  ],
  qa: [
    { id: 'test', title: 'Run a fresh playtest', hint: 'Watch someone try the first minute without instructions.', path: 'team/qa' },
    { id: 'bugs', title: 'Record blocking bugs', hint: 'Write down how to reproduce each issue and who will fix it.', path: 'tasks' },
    { id: 'retest', title: 'Verify the fixes', hint: 'Repeat the failing steps on the latest build.', path: 'gallery' },
  ],
  release: [
    { id: 'art', title: 'Prepare store artwork', hint: 'Check the icon, thumbnail and banner at display size.', path: 'artwork' },
    { id: 'listing', title: 'Write the store listing', hint: 'Explain what the player can do in the first session.', path: 'docs?file=docs/14-store-listing.md' },
    { id: 'handoff', title: 'Package the release', hint: 'Review the handoff and keep a copy of the final project.', path: 'export' },
  ],
} satisfies Record<PlanStage, { id: string; title: string; hint: string; path: string }[]>;

export function currentPlanStage(project: Project): PlanStage {
  return ROADMAP[roadmapIndex(project.stage)].id;
}

export function planItems(project: Project, stage = currentPlanStage(project)) {
  const plan = project.gamePlan;
  const extra = plan?.items.filter(item => item.stage === stage) ?? [];
  return [...planSteps[stage], ...extra].map(item => ({ ...item, done: plan?.checked.includes(item.id) ?? false }));
}
