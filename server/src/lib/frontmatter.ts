export interface Frontmatter {
  data: Record<string, string>;
  body: string;
}

/** Read simple key-value frontmatter enclosed by `---` lines. */
export function parseFrontmatter(text: string): Frontmatter {
  const normalized = text.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) return { data: {}, body: normalized.trim() };
  const end = normalized.indexOf('\n---', 4);
  if (end === -1) return { data: {}, body: normalized.trim() };
  const head = normalized.slice(4, end);
  const body = normalized.slice(end + 4).replace(/^\n+/, '').trim();
  const data: Record<string, string> = {};
  for (const line of head.split('\n')) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const value = line
      .slice(idx + 1)
      .trim()
      .replace(/^\[['"]?|['"]?\]$/g, '')
      .replace(/^['"]|['"]$/g, '');
    if (key) data[key] = value;
  }
  return { data, body };
}
