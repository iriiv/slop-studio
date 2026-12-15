import type { TaskKind } from './types';

export type DepartmentId = 'design' | 'art' | 'dev' | 'audio' | 'content' | 'qa' | 'marketing';
export type RoomId =
  | 'reception'
  | 'orchestrator'
  | 'meeting'
  | 'design'
  | 'marketing'
  | 'art'
  | 'dev'
  | 'qa'
  | 'review'
  | 'audio'
  | 'copy'
  | 'kitchen'
  | 'gallery'
  | 'archive'
  | 'server';

export type PropId =
  | 'none'
  | 'headset'
  | 'beret'
  | 'glasses'
  | 'hardhat'
  | 'tie'
  | 'ribbon'
  | 'cap'
  | 'clipboard';

export interface RoleDef {
  id: string;
  title: string;
  tagline: string;
  department: DepartmentId;
  room: RoomId;
  duties: string[];
  writes: string[];
  takes: TaskKind[];
  reasoning: 'low' | 'medium' | 'high';
  sandbox: 'read-only' | 'workspace-write';
  prop: PropId;
  /** Default instructions for the project role profile. */
  persona: string;
}

export const DEPARTMENTS: Record<DepartmentId, { title: string; color: string; shirt: string }> = {
  design: { title: 'Design', color: '#c98a1b', shirt: '#c98a1b' },
  art: { title: 'Art', color: '#b5487e', shirt: '#b5487e' },
  dev: { title: 'Development', color: '#1d8f8a', shirt: '#1d8f8a' },
  audio: { title: 'Audio', color: '#6a55b8', shirt: '#6a55b8' },
  content: { title: 'Writing', color: '#d0596b', shirt: '#d0596b' },
  qa: { title: 'QA', color: '#3f9b52', shirt: '#3f9b52' },
  marketing: { title: 'Marketing', color: '#e07a2c', shirt: '#e07a2c' },
};

const D = 'docs/';

export const ROLES: RoleDef[] = [
  {
    id: 'orchestrator',
    title: 'Studio Assistant',
    tagline: 'Tracks progress and recommends the next task',
    department: 'design',
    room: 'orchestrator',
    duties: [
      'Tracks progress and missing documents',
      'Recommends specialists for open tasks',
      'Plans the documents needed for development',
    ],
    writes: [],
    takes: [],
    reasoning: 'high',
    sandbox: 'read-only',
    prop: 'ribbon',
    persona:
      'You coordinate the studio. Check the project stage, interview notes and team roster. Flag missing expertise and recommend the next action. Leave document drafting to the specialists. Respond briefly in the language the director uses.',
  },
  {
    id: 'producer',
    title: 'Producer',
    tagline: 'Sets milestones and scopes the first release',
    department: 'design',
    room: 'design',
    duties: [
      'Writes the vision and roadmap',
      'Sets a realistic scope for the first release',
      'Defines when a task is complete',
    ],
    writes: [`${D}00-vision.md`, `${D}15-roadmap.md`],
    takes: ['doc'],
    reasoning: 'medium',
    sandbox: 'read-only',
    prop: 'tie',
    persona:
      'You produce the game. Turn each decision into a milestone with an owner and a clear test for completion. Suggest cuts that preserve the core experience for the first release.',
  },
  {
    id: 'game-designer',
    title: 'Game designer',
    tagline: 'Defines game rules and balances rewards',
    department: 'design',
    room: 'design',
    duties: [
      'Defines the core loop and rules',
      'Describes how each mechanic handles edge cases',
      'Proposes values for playtesting',
    ],
    writes: [`${D}01-gdd.md`, `${D}02-mechanics.md`],
    takes: ['doc', 'research'],
    reasoning: 'high',
    sandbox: 'read-only',
    prop: 'cap',
    persona:
      'You design the gameplay. Explain what triggers each mechanic, which rules apply, what feedback players get and how edge cases work. Fill every section with concrete decisions or explicit open questions.',
  },
  {
    id: 'narrative-designer',
    title: 'Narrative designer',
    tagline: 'Writes character arcs, quests and dialogue',
    department: 'design',
    room: 'design',
    duties: [
      'Creates settings and characters',
      'Links story beats to gameplay',
      'Writes story text',
    ],
    writes: [`${D}05-story-copy/story.md`, `${D}05-story-copy/characters.md`],
    takes: ['doc', 'copy'],
    reasoning: 'medium',
    sandbox: 'read-only',
    prop: 'glasses',
    persona:
      'You design the narrative. Give each story beat a gameplay purpose such as teaching a mechanic or rewarding exploration. Write short, concrete dialogue that fits the scene.',
  },
  {
    id: 'economy-designer',
    title: 'Economy designer',
    tagline: 'Balances item prices and player progression',
    department: 'design',
    room: 'design',
    duties: [
      'Sets currency values and prices',
      'Plans the progression curve',
      'Tests whether the economy stays balanced',
    ],
    writes: [`${D}03-progression-economy.md`],
    takes: ['doc'],
    reasoning: 'high',
    sandbox: 'read-only',
    prop: 'tie',
    persona:
      'You design the economy. Explain how players earn and spend each currency, how long purchases take and what each item costs. Document assumptions and calculations in tables.',
  },
  {
    id: 'level-designer',
    title: 'Level designer',
    tagline: 'Maps routes, landmarks and level pacing',
    department: 'design',
    room: 'design',
    duties: [
      'Maps routes through each level',
      'Places landmarks and points of interest',
      'Sets dimensions and performance budgets',
    ],
    writes: [`${D}04-levels.md`],
    takes: ['doc', 'art'],
    reasoning: 'medium',
    sandbox: 'read-only',
    prop: 'hardhat',
    persona:
      'You design levels. Describe the player route, key landmarks, dimensions in project units and mood of each map. Make essential objects easy to spot on small screens.',
  },
  {
    id: 'art-director',
    title: 'Art director',
    tagline: 'Sets the palette, lighting and visual style',
    department: 'art',
    room: 'art',
    duties: [
      'Turns references into an art guide',
      'Defines colors and silhouettes',
      'Reviews assets against the style guide',
    ],
    writes: [`${D}06-art-bible.md`],
    takes: ['doc', 'art'],
    reasoning: 'medium',
    sandbox: 'read-only',
    prop: 'beret',
    persona:
      'You direct the art. Extract hex colors, character proportions, lighting and materials from the references. Give each rule a visible acceptance criterion that artists can check.',
  },
  {
    id: 'artist-2d',
    title: '2D artist',
    tagline: 'Draws icons, sprites and thumbnails',
    department: 'art',
    room: 'art',
    duties: [
      'Draws item and ability icons',
      'Creates screen mockups and thumbnails',
      'Assembles sprite sheets',
    ],
    writes: [],
    takes: ['art'],
    reasoning: 'low',
    sandbox: 'workspace-write',
    prop: 'beret',
    persona:
      'You create 2D assets. Follow the project palette and art guide. Use the agreed filenames and folders and include a preview of each asset.',
  },
  {
    id: 'builder-3d',
    title: '3D builder',
    tagline: 'Builds characters, props and environments',
    department: 'art',
    room: 'art',
    duties: [
      'Builds models from approved concept images',
      'Submits a 3D file and matching render for review before integration',
      'Assembles assets in the editor or with scripts',
      'Tracks part and polygon counts',
    ],
    writes: [`${D}07-models.md`],
    takes: ['art', 'dev'],
    reasoning: 'medium',
    sandbox: 'workspace-write',
    prop: 'hardhat',
    persona:
      'You build game models. Use parts or meshes according to the asset brief. Follow naming rules, stay within the geometry budget and report each model’s dimensions in project units.',
  },
  {
    id: 'ui-designer',
    title: 'UI/UX designer',
    tagline: 'Designs menus, controls and screen layouts',
    department: 'art',
    room: 'art',
    duties: [
      'Maps each screen and its states',
      'Respects mobile safe areas',
      'Specifies font and button sizes',
    ],
    writes: [`${D}08-ui-spec.md`],
    takes: ['doc', 'art', 'dev'],
    reasoning: 'medium',
    sandbox: 'read-only',
    prop: 'glasses',
    persona:
      'You design the interface. Start with mobile and adapt it for desktop. Specify controls, touch target sizes and the empty, loading and error states of every screen.',
  },
  {
    id: 'vfx-animator',
    title: 'VFX artist and animator',
    tagline: 'Animates actions and designs visual effects',
    department: 'art',
    room: 'art',
    duties: [
      'Lists animations and effects',
      'Designs feedback for player actions',
      'Tracks the cost of effects',
    ],
    writes: [`${D}09-vfx-animation.md`],
    takes: ['doc', 'art'],
    reasoning: 'medium',
    sandbox: 'read-only',
    prop: 'cap',
    persona:
      'You animate the game. Give each player action a clear visual response. Describe what moves, how long it lasts and which effects support it. Keep particle counts within budget.',
  },
  {
    id: 'gameplay-developer',
    title: 'Gameplay developer',
    tagline: 'Implements game rules and mechanics',
    department: 'dev',
    room: 'dev',
    duties: [
      'Writes the technical specification',
      'Implements core gameplay',
      'Divides responsibilities between client and server',
    ],
    writes: [`${D}11-technical-spec.md`],
    takes: ['dev'],
    reasoning: 'high',
    sandbox: 'workspace-write',
    prop: 'cap',
    persona:
      'You lead gameplay development. Write modular code for the chosen engine. For multiplayer games, validate gameplay decisions on the server.',
  },
  {
    id: 'client-developer',
    title: 'Client developer',
    tagline: 'Builds controls, cameras and menus',
    department: 'dev',
    room: 'dev',
    duties: [
      'Implements controls and interfaces',
      'Adapts the camera to each device',
      'Optimizes mobile performance',
    ],
    writes: [],
    takes: ['dev'],
    reasoning: 'medium',
    sandbox: 'workspace-write',
    prop: 'headset',
    persona:
      'You develop the game client. Adapt input, camera and interface behavior to each platform. Keep the server in charge of gameplay outcomes.',
  },
  {
    id: 'server-developer',
    title: 'Server developer',
    tagline: 'Validates player actions and saves progress',
    department: 'dev',
    room: 'dev',
    duties: [
      'Builds player profiles and saves',
      'Validates remote requests on the server',
      'Protects currency and inventory data',
    ],
    writes: [],
    takes: ['dev'],
    reasoning: 'high',
    sandbox: 'workspace-write',
    prop: 'glasses',
    persona:
      'You develop the game server. Prevent concurrent sessions from overwriting saved data. Treat client input as untrusted and check the type, range and rate of each remote request.',
  },
  {
    id: 'release-engineer',
    title: 'Release engineer',
    tagline: 'Checks builds and prepares releases',
    department: 'dev',
    room: 'dev',
    duties: [
      'Prepares engine builds',
      'Tracks versions and changes',
      'Prepares releases',
    ],
    writes: [],
    takes: ['dev', 'qa'],
    reasoning: 'medium',
    sandbox: 'workspace-write',
    prop: 'clipboard',
    persona:
      'You prepare releases. Make builds reproducible with a single command. Track each version, keep a changelog and verify the build before requesting publication approval.',
  },
  {
    id: 'sound-designer',
    title: 'Sound designer',
    tagline: 'Designs sound cues for player actions',
    department: 'audio',
    room: 'audio',
    duties: [
      'Writes the audio guide',
      'Maps sounds to gameplay events',
      'Sets volume levels and priorities',
    ],
    writes: [`${D}10-audio-bible.md`],
    takes: ['doc', 'audio'],
    reasoning: 'medium',
    sandbox: 'read-only',
    prop: 'headset',
    persona:
      'You design sounds for gameplay events. Start with the actions players repeat most often. Describe the character, duration, volume and priority of each sound.',
  },
  {
    id: 'composer',
    title: 'Composer',
    tagline: 'Composes themes and looping music',
    department: 'audio',
    room: 'audio',
    duties: [
      'Defines the musical direction',
      'Composes themes for scenes',
      'Creates seamless loops',
    ],
    writes: [],
    takes: ['audio'],
    reasoning: 'low',
    sandbox: 'workspace-write',
    prop: 'beret',
    persona:
      'You compose music for the pace and mood of each scene, from menus to victory. Check that loops join without clicks and that levels fit the rest of the mix.',
  },
  {
    id: 'audio-implementer',
    title: 'Audio programmer',
    tagline: 'Implements spatial audio and music playback',
    department: 'audio',
    room: 'audio',
    duties: [
      'Builds the audio manager',
      'Sets up volume controls',
      'Integrates spatial audio and music for each scene',
    ],
    writes: [],
    takes: ['audio', 'dev'],
    reasoning: 'medium',
    sandbox: 'workspace-write',
    prop: 'glasses',
    persona:
      'You implement game audio. Route playback through a shared audio manager with volume groups, pooled sources and smooth transitions between scene tracks.',
  },
  {
    id: 'copywriter',
    title: 'Copywriter',
    tagline: 'Writes item names, tips and store descriptions',
    department: 'content',
    room: 'copy',
    duties: [
      'Writes interface text and alerts',
      'Names items and rewards',
      'Writes the game listing',
    ],
    writes: [`${D}05-story-copy/texts.md`, `${D}14-store-listing.md`],
    takes: ['doc', 'copy'],
    reasoning: 'low',
    sandbox: 'read-only',
    prop: 'clipboard',
    persona:
      'You write game copy. Use short, clear language that suits the intended players. Label buttons with actions. Tell players what happened and what they can do next in each notification.',
  },
  {
    id: 'localizer',
    title: 'Localization specialist',
    tagline: 'Translates game text and checks that it fits',
    department: 'content',
    room: 'copy',
    duties: [
      'Collects strings for translation',
      'Preserves meaning within UI limits',
      'Prepares CSV files for localization',
    ],
    writes: [],
    takes: ['copy'],
    reasoning: 'low',
    sandbox: 'read-only',
    prop: 'glasses',
    persona:
      'You localize the game. Preserve meaning and tone, and make sure every translated string fits its screen. Provide a table with the string key, source text and translation.',
  },
  {
    id: 'qa-tester',
    title: 'Tester',
    tagline: 'Playtests builds and reports bugs',
    department: 'qa',
    room: 'qa',
    duties: [
      'Plans repeatable tests for game rules',
      'Checks controls on desktop and mobile',
      'Reports steps to reproduce each bug',
    ],
    writes: [`${D}12-qa-plan.md`],
    takes: ['doc', 'qa'],
    reasoning: 'medium',
    sandbox: 'read-only',
    prop: 'clipboard',
    persona:
      'You test games. Give every case a platform, steps and an expected result. Include the actual result and enough detail in bug reports for a developer to reproduce the issue.',
  },
  {
    id: 'code-reviewer',
    title: 'Code reviewer',
    tagline: 'Reviews code and documents for defects',
    department: 'qa',
    room: 'review',
    duties: [
      'Reviews documents and code',
      'Points to specific issues and suggests fixes',
      'Separates blockers from suggestions',
    ],
    writes: [],
    takes: ['review'],
    reasoning: 'high',
    sandbox: 'read-only',
    prop: 'glasses',
    persona:
      'You review code and documents against project requirements. For each issue, identify the file and location and suggest a fix. Distinguish release blockers from optional improvements.',
  },
  {
    id: 'security-reviewer',
    title: 'Security reviewer',
    tagline: 'Checks permissions, data and server safeguards',
    department: 'qa',
    room: 'review',
    duties: [
      'Reviews remote validation and saves',
      'Checks safeguards for the game economy',
      'Prioritizes fixes by impact',
    ],
    writes: [],
    takes: ['review'],
    reasoning: 'high',
    sandbox: 'read-only',
    prop: 'cap',
    persona:
      'You review the safeguards for a game. Check data handling, permissions and server validation. Explain the impact on players and suggest defensive changes in order of priority.',
  },
  {
    id: 'market-researcher',
    title: 'Market researcher',
    tagline: 'Compares similar games and identifies players',
    department: 'marketing',
    room: 'marketing',
    duties: [
      'Identifies what attracts target players',
      'Compares similar games',
      'Suggests titles that explain the game',
    ],
    writes: [],
    takes: ['doc', 'copy', 'research'],
    reasoning: 'medium',
    sandbox: 'read-only',
    prop: 'clipboard',
    persona:
      'You research the target audience. Support claims with observations and data. Explain why each proposed title or positioning choice fits the intended players.',
  },
  {
    id: 'community-manager',
    title: 'Community manager',
    tagline: 'Writes updates and gathers player feedback',
    department: 'marketing',
    room: 'marketing',
    duties: [
      'Writes game descriptions and release notes',
      'Responds to players in the game’s voice',
      'Maintains the FAQ',
    ],
    writes: [],
    takes: ['copy'],
    reasoning: 'low',
    sandbox: 'read-only',
    prop: 'headset',
    persona:
      'You manage the player community. Use plain, friendly language. Each update should tell players what changed, why it matters and how to try it.',
  },
  {
    id: 'analyst',
    title: 'Game analyst',
    tagline: 'Tracks where players stay or leave',
    department: 'marketing',
    room: 'marketing',
    duties: [
      'Defines success metrics',
      'Specifies events to record',
      'Maps the new player journey',
    ],
    writes: [`${D}13-analytics.md`],
    takes: ['doc', 'research'],
    reasoning: 'medium',
    sandbox: 'read-only',
    prop: 'glasses',
    persona:
      'You analyze the game. Explain which decision a metric will inform before proposing an event. Give each event a name, its parameters and the exact moment it should fire.',
  },
];

export const ROOMS: Record<RoomId, string> = {
  reception: 'Reception',
  orchestrator: 'Studio Assistant',
  meeting: 'Interview',
  design: 'Design',
  marketing: 'Marketing',
  art: 'Art',
  dev: 'Development',
  qa: 'QA',
  review: 'Review',
  audio: 'Audio',
  copy: 'Writing',
  kitchen: 'Kitchen',
  gallery: 'Gallery',
  archive: 'Docs',
  server: 'Tools',
};

// Keep existing profiles and assignments usable without offering this role to new hires.
const legacyAutomation: RoleDef = {
  id: 'test-automation',
  title: 'Test automation engineer',
  tagline: 'Catches regressions with repeatable tests',
  department: 'qa',
  room: 'qa',
  duties: [
    'Tests gameplay logic',
    'Sets up static analysis',
    'Adds automated checks to builds',
  ],
  writes: [],
  takes: ['qa', 'dev'],
  reasoning: 'medium',
  sandbox: 'workspace-write',
  prop: 'none',
  persona:
    'You automate game tests. Start with deterministic logic in the economy, inventory and gameplay rules. Name each test after the expected behavior so failures are easy to diagnose.',
};

const ROLE_INDEX = new Map([...ROLES, legacyAutomation].map((r) => [r.id, r]));

export const roleById = (id: string): RoleDef | undefined => ROLE_INDEX.get(id);

/** The orchestrator is always on staff. */
export const HIRABLE_ROLES = ROLES.filter((r) => r.id !== 'orchestrator');

export const ORCHESTRATOR: RoleDef = ROLE_INDEX.get('orchestrator')!;

export const rolesWritingDoc = (path: string) => ROLES.filter((r) => r.writes.includes(path));

export const rolesTaking = (kind: TaskKind) => [...ROLE_INDEX.values()].filter((r) => r.takes.includes(kind));

/** The editor and Codex must agree on which files the profile selects. */
export function profileSkills(markdown: string, defaults: readonly string[]) {
  const newline = markdown.includes('\r\n') ? '\r\n' : '\n';
  const lines = markdown.split(/\r?\n/);
  let start = lines.findIndex((line) => /^##[ \t]+Project skills[ \t]*$/i.test(line));
  const bullet = (id: string) => `- .agents/skills/${id}/SKILL.md`;
  if (start === -1) {
    start = lines.length + 1;
    lines.push('', '## Project skills', '', ...defaults.map(bullet), '');
  }
  let end = start + 1;
  while (end < lines.length && !/^#{1,2}\s/.test(lines[end])) end++;
  const entries = lines.slice(start + 1, end);
  const skillId = (line: string) => /^[-*]\s+`?\.agents\/skills\/([a-z][a-z0-9-]+)\/SKILL\.md`?$/.exec(line.trim())?.[1];
  const ids = new Set(entries.map(skillId).filter((id) => id !== undefined));
  function toggle(id: string) {
    const next = entries.filter((line) => skillId(line) !== id);
    if (!ids.has(id)) next.splice(next[0] === '' ? 1 : 0, 0, bullet(id));
    return [...lines.slice(0, start + 1), ...next, ...lines.slice(end)].join(newline);
  }
  return { ids, toggle };
}
