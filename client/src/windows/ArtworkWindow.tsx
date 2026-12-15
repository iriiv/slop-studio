import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { create } from 'zustand';
import type { Project, Reference } from '@shared/types';
import { P, api, referenceFileUrl } from '../lib/api';
import { sessionPath } from '../lib/codexLinks';
import { act, referencesOf, toast, useApp } from '../lib/store';
import { Button } from '../ui/kit';
import { modelRoute } from '@shared/models';
import { ModelBadge } from '../ui/ModelBadge';
import { Window } from '../ui/Window';
import { ReferencesDrawer, refName } from './References';
import './artwork.css';

const formats = [
  { id: 'icon', name: 'Icon', aspect: '1 / 1', composition: 'One clear focal point, readable at a small size', size: '512 × 512' },
  { id: 'thumbnail', name: 'Thumbnail', aspect: '16 / 9', composition: 'A specific moment of gameplay with the action in focus', size: '1920 × 1080' },
  { id: 'banner', name: 'Banner', aspect: '3 / 1', composition: 'A wide view of the game world with space for the title', size: '1920 × 640' },
] as const;
type Format = typeof formats[number]['id'];

// Keep a pending Codex reply and the director's edits when another office window opens.
type ArtDraft = {
  format: typeof formats[number];
  prompts: Partial<Record<Format, string>>;
  direction: string;
  drafting: boolean;
};
const blank: ArtDraft = { format: formats[0], prompts: {}, direction: '', drafting: false };
const useArtDrafts = create<Record<string, ArtDraft>>(() => ({}));

export function ArtworkWindow({ project, onClose }: { project: Project; onClose: () => void }) {
  const state = useApp(s => s.state)!;
  const { codexEnabled: allowed, codexProjectContext } = state.settings;
  const codexEnabled = allowed && project.assistant !== 'local';
  const { format, prompts, direction, drafting } = useArtDrafts(s => s[project.id] ?? blank);
  const update = (patch: Partial<ArtDraft>) =>
    useArtDrafts.setState(s => ({ [project.id]: { ...(s[project.id] ?? blank), ...patch } }));
  const [gallery, setGallery] = useState(false);
  const [uploading, setUploading] = useState(false);
  const busy = uploading || drafting;
  const input = useRef<HTMLInputElement>(null);
  const refs = referencesOf(state, project.id);
  const image = refs.find(r => r.id === project.artwork?.[format.id]);
  const prompt = prompts[format.id] ?? '';
  const base = P(project.id);
  const url = '/p/' + project.id + '/';
  const hasBrief = project.globalPrompt.trim() || state.interviews[project.id]?.answers.some(a => a.option || a.text.trim());
  const canAsk = codexEnabled && (direction.trim() || (codexProjectContext && hasBrief));

  const draft = async () => {
    if (!canAsk || busy) return;
    update({ drafting: true });
    const message = [
      'Write one ready-to-copy English image generation prompt for the ' + format.name.toLowerCase() + ' of my game.',
      'Use the confirmed idea, core loop, visual direction and reference notes when provided. Do not assume a generic game or invent gameplay.',
      format.composition + '. Target ' + format.size + '. No watermark, UI, logos or typography.',
      direction.trim() && 'My art direction: ' + direction.trim(),
    ].filter(Boolean).join('\n');
    const answer = await act(() => api.post<{reply: string}>(base + '/chat', { purpose: 'art', message }));
    update({ drafting: false, prompts: answer ? { ...prompts, [format.id]: answer.reply } : prompts });
  };

  const save = async (referenceId: string | null) => {
    await api.put(base + '/artwork', { format: format.id, referenceId });
    toast(format.name + (referenceId ? ' saved' : ' unlinked'), 'ok');
  };
  const upload = async (file: File) => {
    setUploading(true);
    await act(async () => {
      const [item] = await api.upload<Reference[]>(base + '/references', [file]);
      if (item?.kind !== 'image') throw new Error('Choose an image file.');
      await save(item.id);
    });
    setUploading(false);
  };

  return (
    <Window title="Store artwork" icon="image" onClose={onClose}
      footer={<>
        <Button size="sm" icon="image" onClick={() => setGallery(true)} disabled={busy}>Choose reference</Button>
        <Button size="sm" variant="carpet" icon="upload" disabled={busy} onClick={() => input.current?.click()}>Upload {format.id}</Button>
        <input type="file" accept="image/png,image/jpeg,image/webp,image/avif" hidden ref={input} onChange={e => {
          const file = e.target.files?.[0];
          if (file) void upload(file);
          e.target.value = '';
        }} />
        <span className="spacer" />
        {image && <Button size="sm" disabled={busy} onClick={() => void act(() => save(null))}>Unlink {format.id}</Button>}
      </>}>
      <div className="store-art">
        <div className="store-formats" role="group" aria-label="Artwork format">
          {formats.map(item => <button type="button" key={item.id} aria-pressed={format.id === item.id}
            disabled={busy} onClick={() => update({ format: item })}>
            {item.name} <small>{item.size}</small>
          </button>)}
        </div>
        <section className="store-selected">
          {image ? <>
            <img style={{ aspectRatio: format.aspect }} src={referenceFileUrl(project.id, image.id)} alt={image.caption || refName(image)} />
            <a download={refName(image)} href={referenceFileUrl(project.id, image.id)}>Download {refName(image)}</a>
          </> : <div>
            <h2>No {format.id} selected</h2>
            <p>{format.composition}.</p>
          </div>}
          <p className="fine soft">{format.id === 'icon' ? 'Your icon also appears in the studio list.' : 'Saved with this project for the store listing.'} The original image is kept in References.</p>
        </section>
        <section className="store-prompt">
          <h2>Image prompt</h2>
          <p className="fine">{codexEnabled ? 'Ask your assistant to draft a prompt.' : 'Write a prompt for your artwork.'} Copy it to your image generator, then upload the result here.</p>
          <label className="field">Art direction
            <span className="px px--sunken"><textarea className="input" value={direction} maxLength={3000}
              onChange={e => update({ direction: e.target.value })} rows={2} disabled={busy}
              placeholder="Describe the scene, style or mood you want…" /></span>
          </label>
          {codexEnabled && <>
          <div className="row">
            <Button size="sm" variant="carpet" disabled={!canAsk || busy} onClick={draft}>{drafting ? 'Drafting…' : 'Draft with Codex'}</Button>
            <ModelBadge route={modelRoute(state.settings, project, 'art')} />
            <span className="fine soft">Uses tokens</span>
            <Link to={sessionPath(project, 'art')}>View session</Link>
          </div>
          <p className="fine soft">{!codexProjectContext
            ? 'Your direction and format go to a separate artwork session without the project brief.'
            : hasBrief ? 'Uses your brief, interview, team and reference notes. Images stay local.'
              : <>Write your own direction above or <Link to={url + 'interview'}>start the interview</Link> first.</>}</p>
          </>}
          <label className="field">{format.name} prompt
            <span className="px px--sunken"><textarea className="input" rows={4} disabled={busy} value={prompt}
              onChange={e => update({ prompts: { ...prompts, [format.id]: e.target.value } })} placeholder={codexEnabled ? 'Write your prompt or generate one from your brief…' : 'Write your prompt…'} /></span>
          </label>
          <div className="row">
            <Button size="sm" disabled={!prompt.trim()} onClick={() => void act(() => navigator.clipboard.writeText(prompt), 'Prompt copied')}>Copy prompt</Button>
            <Button size="sm" disabled={!prompt.trim()} onClick={() => void act(() => api.put(base + '/docs/file', {
              path: 'docs/' + format.id + '-prompt-' + Date.now() + '.md', content: '# ' + format.name + ' prompt\n\n' + prompt,
            }), 'Prompt saved in Markdown library')}>Save to library</Button>
          </div>
        </section>
      </div>
      {gallery && <ReferencesDrawer project={project} onClose={() => setGallery(false)}
        action={'Set ' + format.id} onPick={ref => void act(() => save(ref.id))} />}
    </Window>
  );
}
