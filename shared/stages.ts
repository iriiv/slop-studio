export const STAGES = [
  { id: 'pitch', title: 'Interview', hint: 'Describe your game and choose the details you already know.' },
  { id: 'interview', title: 'Interview', hint: 'Answer questions about your game or leave decisions to your team.' },
  { id: 'preproduction', title: 'Build setup', hint: 'Export your plan or choose an engine and connect Codex to develop locally.' },
  { id: 'development', title: 'Development', hint: 'Turn your roadmap into tasks for code, art, audio and writing.' },
  { id: 'qa', title: 'QA', hint: 'Playtest the game and track issues that need fixing.' },
  { id: 'release', title: 'Release', hint: 'Prepare the store page, publish your game and gather feedback.' },
] as const;

export type Stage = (typeof STAGES)[number]['id'];

export const stageIndex = (stage: Stage) => STAGES.findIndex((s) => s.id === stage);

// Older projects begin at "pitch". Both initial states share one visible interview step.
export const ROADMAP = STAGES.filter(stage => stage.id !== 'pitch');
export const roadmapIndex = (stage: Stage) => Math.max(0, stageIndex(stage) - 1);

export function nextStage(stage: Stage): Stage | null {
  const i = stageIndex(stage);
  return i >= 0 && i < STAGES.length - 1 ? STAGES[i + 1]!.id : null;
}
