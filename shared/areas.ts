export const AREAS = [
  { id: 'core', title: 'Core loop', color: '#c23b2e', target: 2 },
  { id: 'mechanics', title: 'Mechanics', color: '#b5487e', target: 2 },
  { id: 'controls', title: 'Controls', color: '#1d8f8a', target: 1 },
  { id: 'content', title: 'Progression', color: '#e07a2c', target: 1 },
  { id: 'art', title: 'Art', color: '#8a4fbf', target: 2 },
  { id: 'audio', title: 'Audio', color: '#6a55b8', target: 1 },
  { id: 'story', title: 'Story', color: '#a3692c', target: 1 },
  { id: 'monetization', title: 'Monetization', color: '#3f9b52', target: 1 },
  { id: 'tech', title: 'Technology', color: '#3d6fb4', target: 2 },
  { id: 'scope', title: 'Scope', color: '#8a6a2c', target: 2 },
  { id: 'audience', title: 'Audience', color: '#c95f8c', target: 1 },
] as const;

export type Area = (typeof AREAS)[number]['id'];

export const areaById = (id: Area) => AREAS.find((a) => a.id === id)!;
