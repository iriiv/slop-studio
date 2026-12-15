import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import './font-lab.css';

const storageKey = 'studio-font-lab-v1';
type Choice = { name: string; family: string; face?: FontFace };
const presets: Choice[] = [
  { name: 'Pixelify Sans', family: '' },
  { name: 'Segoe UI', family: '"Segoe UI", system-ui' },
  { name: 'Trebuchet MS', family: '"Trebuchet MS", sans-serif' },
  { name: 'Verdana', family: 'Verdana, sans-serif' },
  { name: 'Georgia', family: 'Georgia, serif' },
  { name: 'Consolas', family: 'Consolas, monospace' },
];
const fileKey = (name: string) => '/__font-lab/' + encodeURIComponent(name);

async function readFont(name: string, data: ArrayBuffer): Promise<Choice> {
  const family = 'studio-' + crypto.randomUUID();
  const face = await new FontFace(family, data).load();
  return { name, family, face };
}

export function FontLab() {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState<Choice[]>([]);
  const [selected, select] = useState(() => localStorage.getItem(storageKey) || presets[0].name);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const upload = useRef<HTMLInputElement>(null);
  const choices = [...presets, ...custom];
  const active = choices.find(item => item.name === selected) ?? presets[0];

  useEffect(() => {
    let cancelled = false;
    async function restore() {
      const cache = await caches.open(storageKey);
      const fonts: Choice[] = [];
      for (const key of await cache.keys()) {
        const response = await cache.match(key);
        if (response) fonts.push(await readFont(decodeURIComponent(new URL(key.url).pathname.split('/').pop()!), await response.arrayBuffer()));
      }
      if (!cancelled) setCustom(fonts);
    }
    void restore().catch(() => setError('Could not restore local fonts.')).finally(() => setBusy(false));
    return () => { cancelled = true; };
  }, []);

  useLayoutEffect(() => {
    for (const { face } of custom) if (face) document.fonts.add(face);
    return () => {
      for (const { face } of custom) if (face) document.fonts.delete(face);
    };
  }, [custom]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    if (active.family) {
      root.style.setProperty('--font-ui', active.family + ', system-ui');
      root.style.setProperty('--font-doc', 'var(--font-ui)');
      root.style.setProperty('--font-display', 'var(--font-ui)');
      root.classList.add('font-preview');
    }
    return () => {
      for (const key of ['--font-ui', '--font-doc', '--font-display']) root.style.removeProperty(key);
      root.classList.remove('font-preview');
    };
  }, [active]);

  useEffect(() => {
    function show() { setOpen(true); }
    function key(e: KeyboardEvent) {
      if (e.key === 'F8' || (open && e.key === 'Escape')) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) setOpen(value => !value);
      }
    }
    window.addEventListener('keydown', key, true);
    window.addEventListener('studio:fonts', show);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('studio:fonts', show);
    };
  }, [open]);

  function choose(name: string) {
    select(name);
    localStorage.setItem(storageKey, name);
  }

  async function add(files: File[]) {
    setBusy(true);
    setError('');
    const failed: string[] = [];
    let first = '';
    for (const file of files) {
      try {
        const font = await readFont(file.name, await file.arrayBuffer());
        const cache = await caches.open(storageKey);
        await cache.put(fileKey(file.name), new Response(file));
        setCustom(old => [...old.filter(item => item.name !== font.name), font]);
        first ||= font.name;
      } catch {
        failed.push(file.name);
      }
    }
    if (first) choose(first);
    if (failed.length) setError('Could not load or save ' + failed.join(', '));
    setBusy(false);
  }

  async function remove(name: string) {
    try {
      await (await caches.open(storageKey)).delete(fileKey(name));
      if (selected === name) choose(presets[0].name);
      setCustom(old => old.filter(item => item.name !== name));
    } catch { setError('Could not remove ' + name); }
  }

  if (!open) return null;
  return <aside className="font-lab" aria-label="Font lab">
    <header><strong>Font lab</strong><kbd>F8</kbd>
      <button type="button" aria-label="Close font lab" onClick={() => setOpen(false)}>×</button>
    </header>
    <div className="font-sample">
      <strong>Studio 25</strong>
      <span>Game plan · Идея игры</span>
      <span>0123456789</span>
    </div>
    <div className="font-options">
      {choices.map(item => <div key={item.name}>
        <button type="button" aria-pressed={item === active} onClick={() => choose(item.name)}
          title={item.name} style={{ fontFamily: item.family || '"Pixelify Sans Variable", sans-serif' }}>
          {item.name}
        </button>
        {item.face && <button type="button" disabled={busy} aria-label={'Remove ' + item.name}
          onClick={() => void remove(item.name)}>×</button>}
      </div>)}
    </div>
    <input hidden ref={upload} type="file" multiple accept=".woff2,.woff,.ttf,.otf"
      onChange={event => {
        const files = Array.from(event.target.files ?? []);
        event.target.value = '';
        if (files.length) void add(files);
      }} />
    <footer>
      <button type="button" disabled={busy} onClick={() => upload.current?.click()}>+ Add fonts</button>
      <button type="button" onClick={() => choose(presets[0].name)}>Reset</button>
    </footer>
    <small>TTF, OTF, WOFF or WOFF2 · Saved locally</small>
    {error && <p role="alert">{error}</p>}
  </aside>;
}
