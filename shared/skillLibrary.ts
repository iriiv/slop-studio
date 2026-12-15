import community from './communitySkills.json';
import type { Engine } from './types';

export const upstream = community.repo;
export const catalog: Record<string, { group: string; files: string[] }> = community.catalog;

export function communityIds(engine: Engine) {
  return Object.keys(catalog).filter(id => {
    const group = catalog[id].group;
    return group === 'disciplines' || group === 'workflows' ||
      (engine === 'godot' && group === 'godot') ||
      (engine === 'roblox' && group === 'other-engines');
  });
}

export function skillSource(id: string) {
  return Object.hasOwn(catalog, id)
    ? upstream + '/tree/' + community.sha + '/skills/' + catalog[id].group + '/' + id
    : undefined;
}

// Keep the default context small. Directors can select specialist skills in the profile.
const general: Record<string, string> = {
  producer: 'game-docs', 'game-designer': 'game-feel', 'level-designer': 'level-design',
  'narrative-designer': 'dialogue-systems', 'art-director': 'game-visuals',
  'artist-2d': 'create-game-assets', 'builder-3d': 'create-game-assets', 'ui-designer': 'game-ui-ux',
  'vfx-animator': 'shader-programming', 'gameplay-developer': 'game-loop',
  'client-developer': 'input-systems', 'server-developer': 'save-systems',
  'sound-designer': 'audio-design', composer: 'audio-design', 'audio-implementer': 'audio-design',
  'qa-tester': 'performance-optimization', 'code-reviewer': 'performance-optimization',
  'release-engineer': 'game-docs', copywriter: 'game-docs', localizer: 'dialogue-systems',
};
const godot: Record<string, string> = {
  'gameplay-developer': 'godot-gdscript', 'client-developer': 'godot-ui-control',
  'server-developer': 'godot-multiplayer', 'audio-implementer': 'godot-audio',
  'builder-3d': 'godot-3d-essentials', 'vfx-animator': 'godot-animation',
  'qa-tester': 'godot-gdscript-headless-testing', 'code-reviewer': 'godot-gdscript',
  'release-engineer': 'godot-export',
};
const roblox: Record<string, string> = {
  'gameplay-developer': 'roblox-luau', 'server-developer': 'roblox-networking',
  'client-developer': 'roblox-ui', 'security-reviewer': 'roblox-networking',
  'economy-designer': 'roblox-simulator-economy', 'code-reviewer': 'roblox-luau',
  'qa-tester': 'roblox-studio-workflow', 'release-engineer': 'roblox-studio-workflow',
};
export function recommendedSkill(role: string, engine: Engine) {
  const specific = engine === 'godot' ? godot : engine === 'roblox' ? roblox : {};
  return specific[role] ?? general[role];
}
