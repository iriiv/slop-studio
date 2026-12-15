import { ProjectPicker } from './ProjectPicker';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { type ProjectAssistant, type Engine, type DocLanguage, type Project, type Reference } from '@shared/types';
import { P, api } from '../lib/api';
import { openCodex } from '../lib/codexLinks';
import { act, toast, useApp } from '../lib/store';
import { Button, Field } from '../ui/kit';
import { Icon, StudioLogo } from '../ui/PixelArt';
import { PageHeader } from './HomeScreen';
import { ProjectsFolder } from './Onboarding';
import { LanguageField } from './SettingsPanel';

const FORMATS = '.png,.jpg,.jpeg,.gif,.webp,.bmp,.avif,.txt,.md,.json,.csv,.pdf,.zip,.rar,.7z';

function Preview({ file }: { file: File }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!file.type.startsWith('image/')) return;
    const preview = URL.createObjectURL(file);
    setUrl(preview);
    return () => URL.revokeObjectURL(preview);
  }, [file]);
  return url ? <img width="44" height="44" style={{ objectFit: 'contain' }} alt="" src={url} /> : <Icon name="doc" />;
}

export default function NewStudioScreen() {
  const navigate = useNavigate();
  const settings = useApp((s) => s.state!.settings);
  const meta = useApp((s) => s.meta);
  const [name, setName] = useState('');
  const [prompt, setPrompt] = useState('');
  const [assistant, select] = useState<ProjectAssistant>('local');
  const [openWorkspace, setOpenWorkspace] = useState(true);
  const [engine, setEngine] = useState<Engine>('none');
  const [language, setLanguage] = useState<DocLanguage>(settings.docLanguage);
  const [folder, setFolder] = useState<string>();
  const target = folder ?? settings.projectsFolder ?? meta?.defaultProjectsFolder ?? '';
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const add = (incoming: File[]) => {
    if (incoming.length + files.length > 20) return toast('Choose up to 20 files at a time.', 'error');
    const bad = incoming.find((f) => f.size > 25 * 1024 * 1024 || !FORMATS.split(',').includes(f.name.slice(f.name.lastIndexOf('.')).toLowerCase()));
    if (bad) return toast(`Check the format and size of ${bad.name}. The limit is 25 MB per file.`, 'error');
    setFiles([...files, ...incoming]);
  };

  const create = async () => {
    if (busy) return;
    setBusy(true);
    const project = await act(async () => {
      if (settings.projectsFolder !== target.trim()) {
        await api.put('/api/settings', { projectsFolder: target.trim(), onboardingDone: true });
      }
      return await api.post<Project>('/api/projects', {
        name: name.trim() || 'Untitled game', engine, assistant, globalPrompt: prompt, docLanguage: language,
      });
    });
    if (project) {
      // The POST can finish before the next server-sent state update.
      useApp.setState(({ state }) => !state || state.projects.some((p) => p.id === project.id)
        ? {} : { state: { ...state, projects: [...state.projects, project] } });
      const uploaded = files.length ? await act(() => api.upload<Reference[]>(`${P(project.id)}/references`, files)) : [];
      const ready = uploaded?.length === files.length;
      if (!ready) toast('Project created. Add any missing files in References.', 'error');
      navigate(`/p/${project.id}${ready ? '' : '/references'}`);
      if (project.assistant === 'codex' && settings.codexEnabled && openWorkspace) openCodex(project);
    }
    setBusy(false);
  };

  return (
    <div className="newpage" onPaste={(event) => {
      if (event.clipboardData.files.length) { event.preventDefault(); add([...event.clipboardData.files]); }
    }}>
      <PageHeader />
      <main className="newpage__grid">
        <form className="panel newform" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <h1>New project</h1>
          <Field label="Game title">
            <span className="px px--sunken">
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Untitled game" maxLength={80} autoFocus />
            </span>
          </Field>
          <ProjectPicker assistant={assistant} select={select} engine={engine} choose={setEngine} />
          <div className="stack" style={{ gap: 8 }}>
            <div className="row">
              <label className="field__label" htmlFor="game-idea">Game idea</label>
              <Button size="sm" variant="ghost" className="sample" onClick={() => setPrompt(meta!.samplePrompt)} disabled={!meta || Boolean(prompt.trim())}>Try an example</Button>
            </div>
            <span className="px px--sunken">
              <textarea className="input" id="game-idea" rows={2} value={prompt} onChange={(e) => setPrompt(e.target.value)}
                maxLength={20000} placeholder="What do players do? A sentence is enough. You can also decide later." />
            </span>
          </div>
          <div className="stack" style={{ gap: 8 }}>
            <span className="field__label">References <span className="muted">(optional)</span></span>
            <button type="button" className={`dropzone ${dragging ? 'is-drag' : ''}`}
              onClick={() => fileInput.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); add([...e.dataTransfer.files]); }}>
              <Icon name="upload" px={2} />
              <span>Drop files, paste images or <strong>browse</strong>. Up to 25 MB each.</span>
            </button>
            <input ref={fileInput} type="file" accept={FORMATS} multiple hidden
              onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ''; }} />
            {files.map((file, index) => (
              <div className="file-row" key={`${file.name}-${index}`}>
                <Preview file={file} /><span>{file.name}</span>
                <Button size="sm" icon="close" aria-label={`Remove ${file.name}`} onClick={() => setFiles(files.filter((_, i) => i !== index))} />
              </div>
            ))}
          </div>
          <details className="project-options" open={!target && !meta ? true : undefined}>
            <summary>Save in <code>{target || 'Choose a folder'}</code></summary>
            <div className="stack">
              <ProjectsFolder folder={target} change={setFolder} />
              <LanguageField value={language} change={setLanguage} />
            </div>
          </details>
          {assistant === 'codex' && settings.codexEnabled && <label className="open-workspace">
            <input type="checkbox" checked={openWorkspace} disabled={busy} onChange={event => setOpenWorkspace(event.target.checked)} />
            Open workspace in Codex
          </label>}
          <div>
            <Button variant="carpet" icon="plus" type="submit" disabled={busy || !target.trim()}>
              {busy ? 'Creating…' : 'Create project'}
            </Button>
          </div>
        </form>
        <aside className="newsteps">
          <StudioLogo size={44} />
          <h2>What happens next?</h2>
          <ol>
            <li>{assistant === 'local' ? 'Make eight gameplay decisions and optionally describe your visual style.' : 'Explore gameplay and art at Reception. Skip any question.'}</li>
            <li>Review your brief. Add details about the world, visuals and sound whenever you like.</li>
            <li>Download a ZIP with your Markdown plan and references, or include agent files for a handoff.</li>
          </ol>
          <p>Plan locally without Codex or an engine connection. AI assistance is optional.</p>
        </aside>
      </main>
    </div>
  );
}
