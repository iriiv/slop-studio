import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Project, Reference } from '@shared/types';
import { P, api, referenceFileUrl } from '../lib/api';
import { referencesOf, useApp } from '../lib/store';
import { fmtBytes } from '../lib/format';
import { Button } from '../ui/kit';
import { Icon } from '../ui/PixelArt';
import { AssetLibrary, ReviewBoard, type ReviewPage } from './ReviewBoard';
import './references.css';

export const refName = (ref: Reference) => ref.filename.replace(/^[a-f0-9]{8}[-_]/i, '');
const src = (item: Reference) => referenceFileUrl(item.projectId, item.id);

export function GalleryLink({ project }: { project: Project }) {
  const [open, setOpen] = useState(false);
  const state = useApp(s => s.state)!;
  const refs = referencesOf(state, project.id);
  const images = refs.filter(r => r.kind === 'image');
  return (
    <>
      <button className="gallery-link" type="button" onClick={() => setOpen(true)}>
        {images.length > 0 && <span>{images.slice(-4).map(r => <img key={r.id} src={src(r)} alt="" />)}</span>}
        <b><Icon name="image" px={1.5} />References ({refs.length})<Icon name="arrowRight" px={1} /></b>
        {!images.length && <small>Add images and files</small>}
      </button>
      {open && <ReferencesDrawer project={project} onClose={() => setOpen(false)} />}
    </>
  );
}

interface GalleryProps {
  project: Project;
  onClose: () => void;
  onPick?: (ref: Reference) => void;
  action?: string;
  initialId?: string;
  initialTab?: 'review' | 'references';
  initialPage?: ReviewPage;
}

export function ReferencesDrawer({ project, onClose, onPick, action = 'Use image', initialId, initialTab, initialPage }: GalleryProps) {
  const state = useApp(s => s.state)!;
  const items = (state.gallery ?? []).filter(item => item.projectId === project.id);
  const pending = items.filter(item => item.status === 'pending').length;
  const [tab, setTab] = useState<'review' | 'history' | 'assets' | 'references'>(initialTab ?? 'references');
  const [page, setPage] = useState<ReviewPage>(initialPage ?? null);
  const browsing = tab === 'references';
  const refs = referencesOf(state, project.id).slice().reverse();
  const images = refs.filter(r => r.kind === 'image');
  const files = refs.filter(r => r.kind !== 'image');
  const [id, select] = useState<string | undefined>(initialId);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const selected = refs.find(r => r.id === id);
  const index = images.findIndex(r => r.id === id);
  const move = (step: number) => select(images[(index + step + images.length) % images.length]?.id);
  const root = P(project.id) + '/references';
  const pick = (r: Reference) => { onPick?.(r); onClose(); };

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  useEffect(() => { dialog.current?.scrollTo(0, 0); }, [id, tab, page]);

  const nested = selected || page;
  const back = () => {
    if (selected) select(undefined);
    else if (page) {
      if ('itemId' in page) {
        const item = items.find(x => x.id === page.itemId);
        if (item && tab !== 'assets') setTab(item.status === 'pending' ? 'review' : 'history');
      }
      setPage(null);
    } else onClose();
  };
  const title = !initialTab ? 'References' : page && 'submit' in page ? 'Submit preview' : 'Gallery';

  async function perform(job: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try { await job(); }
    catch (err) { setMessage(err instanceof Error ? err.message : 'Could not update references.'); }
    finally { setBusy(false); }
  }
  function upload(chosen: File[]) {
    if (!chosen.length) return;
    void perform(async () => {
      const items = await api.upload<Reference[]>(root, chosen);
      select(undefined);
      setMessage(items.length === chosen.length ? 'Added ' + items.length + ' to the gallery.' : 'Some files were skipped. Check their formats.');
    });
  }
  function remove(item: Reference) {
    if (!window.confirm('Remove “' + refName(item) + '” from this project and delete its local copy?')) return;
    void perform(async () => {
      await api.del(root + '/' + item.id);
      select(undefined);
    });
  }

  return createPortal(
    <dialog ref={dialog} aria-label={title} className="studio-drawer gallery"
      onCancel={(e) => { e.preventDefault(); back(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onKeyDown={(e) => {
        if (index < 0 || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
        if (e.key === 'ArrowLeft') move(-1);
        if (e.key === 'ArrowRight') move(1);
      }}
      onPaste={e => { if (browsing) upload([...e.clipboardData.files].filter(f => f.type.startsWith('image/'))); }}
      onDragOver={e => { e.preventDefault(); if (browsing) setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={e => { e.preventDefault(); setDrag(false); if (browsing) upload([...e.dataTransfer.files]); }}>
      <div className="gallery-frame">
        <header>
          {nested ? <Button icon="arrowLeft" aria-label="Back to gallery" title="Back to gallery" onClick={back} /> : <Icon name="image" />}
          <h2>{title}</h2>
          <Button icon="close" aria-label="Close gallery" title="Close gallery" onClick={onClose} />
        </header>
        {initialTab && !nested && <div className="tabs gallery-tabs" role="group" aria-label="Gallery view">
          <button type="button" aria-pressed={tab === 'review'} onClick={() => setTab('review')}>To review <b>{pending}</b></button>
          <button type="button" aria-pressed={tab === 'history'} onClick={() => setTab('history')}>History <b>{items.length - pending}</b></button>
          <button type="button" aria-pressed={tab === 'assets'} onClick={() => setTab('assets')}>Assets <b>{items.filter(i => !i.playtest).length}</b></button>
          <button type="button" aria-pressed={browsing} onClick={() => setTab('references')}>References <b>{refs.length}</b></button>
        </div>}
        {tab === 'assets' && !page ? <AssetLibrary project={project} items={items} open={setPage} /> :
        !browsing ? <ReviewBoard project={project} items={items} history={tab === 'history'} page={page} open={setPage} /> :
        <div className="gallery-inner">
          {message && <p role="status">{message}</p>}
          {selected ? (
            <>
              {selected.kind === 'image' && (
                <div className="gallery-view">
                  <div className="gallery-media">
                    <img src={src(selected)} alt={selected.caption || refName(selected)} />
                  </div>
                  {images.length > 1 && <div className="row">
                    <Button size="sm" icon="arrowLeft" onClick={() => move(-1)} aria-label="Previous image" />
                    {index + 1} / {images.length}
                    <Button size="sm" icon="arrowRight" onClick={() => move(1)} aria-label="Next image" />
                  </div>}
                </div>
              )}
              <h3>{refName(selected)} · {fmtBytes(selected.size)}</h3>
              <label className="field"><b>Notes for the team</b>
                <span className="px px--sunken"><textarea key={selected.id + selected.caption} className="input" rows={3}
                  placeholder="What should the artist notice?" maxLength={500} defaultValue={selected.caption}
                  onBlur={(e) => {
                    const caption = e.currentTarget.value.trim();
                    if (caption !== selected.caption) void perform(async () => { await api.patch(root + '/' + selected.id, { caption }); });
                  }} /></span>
              </label>
              <div className="row">
                {onPick && selected.kind === 'image' && <Button variant="carpet" onClick={() => pick(selected)}>{action}</Button>}
                <a href={src(selected)} download={refName(selected)}>Download</a>
                <span className="spacer" />
                <Button size="sm" icon="trash" disabled={busy} onClick={() => remove(selected)}>Remove</Button>
              </div>
            </>
          ) : (
            <>
              <input ref={input} hidden type="file" multiple accept=".png,.jpg,.jpeg,.gif,.webp,.bmp,.avif,.txt,.md,.json,.csv,.pdf,.zip,.rar,.7z"
                onChange={e => { upload([...(e.target.files ?? [])]); e.target.value = ''; }} />
              <button type="button" className={'dropzone' + (!refs.length ? ' gallery-empty' : '') + (drag ? ' is-drag' : '')}
                disabled={busy} onClick={() => input.current?.click()}>
                <Icon name="upload" px={refs.length ? 2 : 5} />
                <span><b>{busy ? 'Saving…' : 'Add references'}</b><br />Browse, drop files or paste images · 25 MB each</span>
                {!refs.length && <span>Add sketches, screenshots or examples of the style you want.</span>}
              </button>
              {images.length > 0 && <>
                <h3>Images · {images.length}</h3>
                <div className="gallery-grid">
                  {images.map(r => <div key={r.id}>
                    <button type="button" onClick={() => select(r.id)} title={r.caption || refName(r)}>
                      <img src={src(r)} alt={refName(r)} loading="lazy" />
                      <span>{r.caption || refName(r)}</span>
                    </button>
                    {onPick && <Button size="sm" variant="carpet" onClick={() => pick(r)}>{action}</Button>}
                  </div>)}
                </div>
              </>}
              {files.length > 0 && <><h3>Other files · {files.length}</h3>
                {files.map(r => <button className="gallery-file" key={r.id} type="button" onClick={() => select(r.id)}>
                  <Icon name="doc" px={1.5} />{refName(r)}<small>{fmtBytes(r.size)}</small>
                </button>)}</>}
            </>
          )}
        </div>}
      </div>
    </dialog>, document.body,
  );
}
