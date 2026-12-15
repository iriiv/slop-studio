import type { Project } from '@shared/types';
import { api } from './api';

export async function confirmStudio(project: Project, items: { kind: string }[]) {
  if (project.engine !== 'roblox') return {};
  const live = items.filter(t => t.kind === 'dev' || t.kind === 'qa');
  if (!live.length) return {};
  if (live.length !== 1) throw new Error('Choose one Studio task. Review development before starting QA.');
  const studio = await api.get<{ id: string; name: string }>('/api/studio/active');
  const action = live[0].kind === 'dev'
    ? 'Create or update project scripts and run the generated code. Use a backup copy of your place.'
    : 'Playtest the approved build with simulated keyboard input.';
  const autopilot = !!project.autoApprove;
  const notice = autopilot
    ? 'Auto-approve is on. The assistant may assign QA, send Play screenshots and game output to Codex for review, and schedule one repair and retest in this place. Each run can retry twice. This uses additional tokens.'
    : 'The assistant can retry recoverable errors twice using Codex tokens. You will review the screenshots.';
  const ok = window.confirm(project.name + ' → Roblox Studio · ' + studio.name + '\n\n' + action +
    '\nCodex receives the task and managed script sources. Studio will enter Play, capture screenshots and stop. Changes are not published or saved to Roblox automatically.\n\n' + notice + '\n\nContinue in this place?');
  return ok ? { studioId: studio.id, autopilot } : null;
}
