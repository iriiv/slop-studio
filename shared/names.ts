export const FIRST_NAMES = [
  'Alex', 'Luna', 'Mark', 'Ava', 'Eli', 'Nia', 'Sam', 'Rita', 'Ben', 'Sofia', 'Kai', 'Lara', 'Vic', 'Dana',
  'Pete', 'Mila', 'Jay', 'Zoe', 'Chris', 'Faye', 'Remy', 'Kira', 'Greg', 'Nora', 'Leo', 'Ada', 'Tim', 'Vera',
  'Tony', 'Sky', 'Ian', 'Liz', 'Dean', 'Ollie', 'Lex', 'Anya',
] as const;

export const NICKNAMES = [
  'Luau', 'Pixel', 'Bug', 'Pulse', 'Sprint', 'Byte', 'Glitch', 'Frame', 'Switch', 'Noise', 'Sketch', 'Poly',
  'Sample', 'Rhyme', 'Check', 'Cloud', 'Syntax', 'Dash', 'Mocha', 'Loop', 'Tween', 'Spark', 'Anchor', 'Bench',
  'Note', 'Brush', 'Zoom', 'Layer', 'Spec', 'Commit', 'Patch', 'Mixer',
] as const;

export function hash32(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Generate a stable name and nickname from a seed. */
export function makeName(seed: string): string {
  const h = hash32(seed);
  const first = FIRST_NAMES[h % FIRST_NAMES.length]!;
  const nick = NICKNAMES[(h >>> 8) % NICKNAMES.length]!;
  return `${first} “${nick}”`;
}
