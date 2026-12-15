import { ArtOffer } from './ArtOffer';
import { reviewNote } from '@shared/reviewNote';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { GalleryItem, Project, Task } from '@shared/types';
import { API_BASE, api, P } from '../lib/api';
import { fmtBytes, fmtWhen } from '../lib/format';
import { act, tasksOf, useApp } from '../lib/store';
import { Button, Field, Portrait } from '../ui/kit';
import { Icon, PixelArt } from '../ui/PixelArt';
import './review-board.css';

export type ReviewPage = { itemId: string; submitted?: GalleryItem } | { submit: true; taskId?: string; conceptId?: string } | null;
type BoardProps = {
  project: Project;
  items: GalleryItem[];
  history: boolean;
  page: ReviewPage;
  open: (page: ReviewPage) => void;
};
type Decision = Exclude<GalleryItem['status'], 'pending'>;

const kinds = { model: '3D model', art: 'Artwork', animation: 'Animation' };
const statuses = { pending: 'In review', approved: 'Approved', rejected: 'Rejected', changes: 'Changes requested' };
const actions = { approved: 'Approve', rejected: 'Reject', changes: 'Request changes' };
const mediaUrl = (item: GalleryItem, index: number) =>
  API_BASE + P(item.projectId) + '/gallery/' + item.id + '/media/' + item.media[index].id;

const pedestal = [
  '.....................',
  '..........o.......w..',
  '.........owo.....www.',
  '.......oowwoo.....w..',
  '......owwwwaao.......',
  '...w..owwwaaao.......',
  '..www.owwaaggo.......',
  '...w...oaaggo........',
  '........oggo.........',
  '.........go..........',
  '.......oaaaao........',
  '.....bbbbbbbbbb......',
  '....bwwwwwwwwwwb.....',
  '....bppppppppppb.....',
  '.....bwwwwwwwpb......',
  '.....bwooooowpb......',
  '.....bwgggggwpb......',
  '.....bwwwwwwwpb......',
  '....bwwwwwwwwwwb.....',
  '....bbbbbbbbbbbb.....',
];

function ShowInFolder({ item, mediaId }: { item: GalleryItem; mediaId?: string }) {
  const [busy, setBusy] = useState(false);
  const show = async () => {
    setBusy(true);
    await act(() => api.post(P(item.projectId) + '/gallery/' + item.id + '/reveal', { mediaId }));
    setBusy(false);
  };
  return <Button icon="folder" size="sm" variant="ghost" disabled={busy} onClick={show}>Show in folder</Button>;
}

export function AssetLibrary({ project, items, open }: Pick<BoardProps, 'project' | 'items' | 'open'>) {
  const tasks = tasksOf(useApp(s => s.state)!, project.id);
  const [filter, setFilter] = useState('all');
  const groups = new Map<string, GalleryItem[]>();
  for (const item of [...items].reverse()) {
    if (item.playtest || (filter !== 'all' && item.kind !== filter)) continue;
    const key = item.assetTaskId ?? item.taskId ?? '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }
  return <div className="gallery-inner review-board">
    <div className="review-heading"><strong>Assets by task</strong>
      <Button icon="plus" variant="carpet" onClick={() => open({ submit: true })}>Add asset</Button>
    </div>
    <div className="row" role="group" aria-label="Asset type">
      {Object.entries({ all: 'All', art: 'Art', model: '3D models', animation: 'Animation' }).map(([key, label]) =>
        <Button key={key} size="sm" variant={filter === key ? 'carpet' : 'default'} aria-pressed={filter === key}
          onClick={() => setFilter(key)}>{label}</Button>)}
    </div>
    {!groups.size && <div className="review-empty"><strong>No assets here yet</strong>
      <p>Add a render and its 3D file or generate artwork in To review. Link a task to keep its files together.</p></div>}
    {[...groups].map(([id, entries]) => <section key={id} className="asset-group">
      <h3>{id ? tasks.find(t => t.id === id)?.title ?? entries[0].title : 'Unassigned'}</h3>
      <div className="review-grid">{entries.map(item => {
        const image = item.media.findIndex(m => m.kind === 'image');
        return <div key={item.id} className="asset-entry">
          <button className="review-tile" type="button" onClick={() => open({ itemId: item.id })}>
            <span className="review-cover">{image >= 0 ? <img loading="lazy" alt="" src={mediaUrl(item, image)} />
              : <video muted preload="metadata" src={mediaUrl(item, 0) + '#t=0.1'} />}
              <span>{kinds[item.kind]}{item.kind === 'model' && !item.modelFile && ' · Preview only'}</span>
            </span>
            <strong>{item.title}</strong>
            <span className={'review-state ' + item.status}>{statuses[item.status]}</span>
          </button>
          <ShowInFolder item={item} mediaId={item.modelFile ? undefined : item.media[Math.max(0, image)].id} />
        </div>;
      })}</div>
    </section>)}
  </div>;
}

export function ReviewBoard({ project, items, history, page, open }: BoardProps) {
  const state = useApp(s => s.state)!;
  const tasks = tasksOf(state, project.id);
  if (page && 'submit' in page) {
    const available = tasks.filter(t => (t.kind === 'art' || (project.engine !== 'roblox' && t.kind === 'dev'))
      && ['backlog', 'review', 'done'].includes(t.status));
    return <SubmitPreview project={project} tasks={available.reverse()} taskId={page.taskId} concept={items.find(i => i.id === page.conceptId)}
      previous={items.filter(item => item.revisionTaskId)} open={open} />;
  }
  if (page) {
    const item = items.find(i => i.id === page.itemId) ?? page.submitted;
    if (!item) return <p className="gallery-inner" role="status">Preview unavailable. Return to the gallery for the current list.</p>;
    return <Preview project={project} key={item.id} item={item} items={items} tasks={tasks} open={open} />;
  }

  const list = items.filter(i => history ? i.status !== 'pending' : i.status === 'pending')
    .sort((a, b) => (b.reviewedAt ?? b.createdAt).localeCompare(a.reviewedAt ?? a.createdAt));
  return <div className="gallery-inner review-board">
    <div className="review-heading">
      <strong>{history ? 'Review history' : 'Waiting for you'}</strong>
      {!history && <Button icon="plus" variant="carpet" onClick={() => open({ submit: true })}>Submit preview</Button>}
    </div>
    {!history && <ArtOffer project={project} stage="gallery" />}
    {list.length === 0 ? <div className="review-empty">
      <PixelArt rows={pedestal} px={4} colors={{ o: '#efa243', a: '#ffcc63', w: '#fff1bb', g: '#b86549', p: '#b6a4d7', b: '#514371' }} />
      <strong>{history ? 'No decisions yet' : 'No previews waiting'}</strong>
      <p>{history ? 'Decisions, feedback and new versions will appear here.'
        : 'When an artist has a render or a clip ready, review it here before it goes into the game.'}</p>
      {!history && <small>Use Submit preview for work created outside the studio.</small>}
    </div> : <div className="review-grid">
      {list.map(item => {
        const artist = state.employees.find(e => e.id === item.assigneeId);
        return <button key={item.id} className="review-tile" type="button" onClick={() => open({ itemId: item.id })}>
          <span className="review-cover">
            {item.media[0].kind === 'image'
              ? <img loading="lazy" src={mediaUrl(item, 0)} alt="" />
              : <video preload="metadata" muted playsInline src={mediaUrl(item, 0) + '#t=0.1'} />}
            <span>{item.playtest ? (item.playtest.kind === 'qa' ? 'QA playtest' : 'Studio build') : kinds[item.kind]}{item.media.length > 1 && ' · ' + item.media.length}</span>
            {item.media[0].kind === 'video' && <Icon name="play" />}
          </span>
          <strong>{item.title}</strong>
          <small>{artist?.name ?? 'Studio'} · {fmtWhen(item.reviewedAt ?? item.createdAt)}</small>
          {history && <span className={'review-state ' + item.status}>{statuses[item.status]}</span>}
        </button>;
      })}
    </div>}
  </div>;
}

function Preview({ project, item, items, tasks, open }: Pick<BoardProps, 'project' | 'items' | 'open'> & { item: GalleryItem; tasks: Task[] }) {
  const navigate = useNavigate();
  const artist = useApp(s => s.state?.employees.find(e => e.id === item.assigneeId && e.projectId === item.projectId));
  const [index, setIndex] = useState(0);
  const [viewed, setViewed] = useState<string[]>([]);
  const media = item.media[index];
  const caption = item.playtest
    ? item.playtest.verdict === 'fail' ? reviewNote(item.playtest.reason) : ''
    : item.description;
  const remaining = item.playtest ? item.media.filter(m => !viewed.includes(m.id)).length : 0;
  const source = mediaUrl(item, index);
  const [failed, setFailed] = useState(false);
  const linkedTask = item.taskId ?? item.assetTaskId;
  const previous = item.taskId && items.find(i => i.revisionTaskId === item.taskId);
  const revision = tasks.find(t => t.id === item.revisionTaskId);
  const next = item.revisionTaskId && items.find(i => i.taskId === item.revisionTaskId);
  const showTask = (openTask: string) => navigate('/p/' + item.projectId + '/tasks', { state: { openTask } });
  const choose = (i: number) => { setIndex(i); setFailed(false); };

  return <div className="gallery-inner review-board">
    <div className="review-heading">
      <strong>{item.title}</strong>
      <span className={'review-state ' + item.status}>{statuses[item.status]}</span>
    </div>
    <div className="review-meta">
      {artist && <><Portrait employee={artist} size={24} />{artist.name} · </>}
      {item.playtest ? (item.playtest.kind === 'qa' ? 'QA playtest' : 'Studio build') : kinds[item.kind]} · {fmtWhen(item.createdAt)}
      {linkedTask && tasks.some(t => t.id === linkedTask) &&
        <button type="button" onClick={() => showTask(linkedTask!)}>Open task</button>}
    </div>
    {item.modelFile && <div className="review-heading">
      <span>{item.modelFile.filename} · {fmtBytes(item.modelFile.size)}</span>
      <ShowInFolder item={item} />
    </div>}
    {item.conceptId && <Button variant="ghost" onClick={() => open({ itemId: item.conceptId! })}>View approved concept</Button>}
    <div className="review-stage">
      <div className="gallery-media">
        {failed ? <p role="alert">Cannot display this file. Check the file in the project folder.</p> :
          media.kind === 'video' ? <video key={source} src={source} controls playsInline preload="metadata" onError={() => setFailed(true)} /> :
            <a href={source} target="_blank" rel="noreferrer" title="Open full-size image">
              <img key={source} src={source} onLoad={() => setViewed(ids => ids.includes(media.id) ? ids : [...ids, media.id])} alt={item.title + ' · ' + media.filename} onError={() => setFailed(true)} />
            </a>}
      </div>
      {item.media.length > 1 && <div className="review-strip">
        {item.media.map((file, i) => <button type="button" key={file.id} onClick={() => choose(i)}
          title={file.filename} aria-label={'Preview ' + (i + 1) + ' · ' + file.filename} aria-pressed={i === index}>
          {file.kind === 'image' ? <img alt="" src={mediaUrl(item, i)} /> : <Icon name="play" />}
        </button>)}
      </div>}
      <div className="review-caption">
        <span>{index + 1} / {item.media.length}{!item.playtest && ' · ' + media.filename}</span>
        <ShowInFolder item={item} mediaId={media.id} />
      </div>
    </div>
    {caption && <p className="review-description">{caption}</p>}
    {!item.playtest && <small className="review-id">Gallery ID · {item.id}</small>}
    {previous && <div className="review-feedback">
      <button type="button" onClick={() => open({ itemId: previous.id })}>Previous version</button>
      <p>{previous.feedback}</p>
    </div>}
    {item.status === 'pending' && remaining > 0 && <p role="status">{remaining} left to review</p>}
    {item.status === 'pending' ? <DecisionForm item={item} remaining={remaining} /> : <>
      <div className="review-feedback">
        <strong>{statuses[item.status]} · {fmtWhen(item.reviewedAt)}</strong>
        {item.feedback && <p>{item.playtest && item.feedback === item.playtest.reason ? reviewNote(item.feedback) : item.feedback}</p>}
        {item.status === 'approved' && <p>{item.playtest ? 'Studio run approved. Return to Tasks for the next step.' : 'This version is cleared for use in the game.'}</p>}
        {item.status === 'rejected' && <p>Keep this version out of the game.</p>}
      </div>
      {item.playtest && item.status === 'approved' && <ArtOffer project={project} stage="update" />}
      <div className="row">
        {next ? <Button variant="carpet" onClick={() => open({ itemId: next.id })}>View next version</Button> :
          revision && <Button icon="checklist" variant="carpet" onClick={() => showTask(revision.id)}>Open revision task</Button>}
        {item.status === 'approved' && !item.playtest && !item.modelFile && item.media.some(m => m.kind === 'image') &&
          <Button icon="plus" onClick={() => open({ submit: true, conceptId: item.id, taskId: item.assetTaskId ?? item.taskId ?? undefined })}>Add 3D model</Button>}
        <Button onClick={() => open(null)}>Back to queue</Button>
      </div>
    </>}
  </div>;
}

function DecisionForm({ item, remaining }: { item: GalleryItem; remaining: number }) {
  const [choice, setChoice] = useState<Decision>();
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const changes = choice === 'changes';
  const decide = async () => {
    if (saving || !choice || (changes && !feedback.trim())) return;
    setSaving(true);
    try {
      await api.post(P(item.projectId) + '/gallery/' + item.id + '/decision', { status: choice, feedback: feedback.trim() });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this decision.');
      setSaving(false);
    }
  };

  return choice ? <div className="review-form">
    <Field label={changes ? 'Revision prompt' : 'Decision notes (optional)'}>
      <span className="px px--sunken"><textarea className="input" autoFocus rows={3} maxLength={3000}
        value={feedback} onChange={e => setFeedback(e.target.value)} disabled={saving}
        placeholder={changes ? 'What should the team change or keep?' : 'Leave a note for the team…'} /></span>
    </Field>
    <p className="soft">{changes ? 'Creates a revision task in the backlog. You decide when to run it.'
      : choice === 'approved' && item.playtest ? 'I reviewed the game frames and confirm the expected behavior.'
      : choice === 'approved' ? 'Allow the team to use this version. No game files will change.'
        : 'Reject this version without requesting another one.'}</p>
    {error && <p role="alert">{error}</p>}
    <div className="review-actions">
      <Button onClick={() => setChoice(undefined)} disabled={saving}>Cancel</Button>
      <Button onClick={() => void decide()} disabled={saving || (changes && !feedback.trim())}
        variant={choice === 'approved' ? 'teal' : changes ? 'carpet' : 'red'}>
        {saving ? 'Saving…' : changes ? 'Send for revision' : 'Confirm ' + (choice === 'approved' ? 'approval' : 'rejection')}
      </Button>
    </div>
  </div> : <div className="review-actions">
    {(['approved', 'changes', 'rejected'] as const).map(value =>
      <Button key={value} disabled={value === 'approved' && remaining > 0} variant={value === 'approved' ? 'teal' : value === 'changes' ? 'carpet' : 'default'}
        onClick={() => { setChoice(value); setError(''); }}>{actions[value]}</Button>)}
  </div>;
}

const accepted = '.png,.jpg,.jpeg,.webp,.gif,.mp4,.webm';
const MiB = 1024 * 1024;

function LocalPreview({ file, remove, disabled }: { file: File; remove: () => void; disabled: boolean }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const source = URL.createObjectURL(file);
    setUrl(source);
    return () => URL.revokeObjectURL(source);
  }, [file]);
  return <div className="review-local">
    {url && (/\.(mp4|webm)$/i.test(file.name)
      ? <video muted preload="metadata" src={url + '#t=0.1'} />
      : <img alt="" src={url} />)}
    <span>{file.name} <small>{fmtBytes(file.size)}</small></span>
    <Button icon="close" disabled={disabled} aria-label={'Remove ' + file.name} onClick={remove} />
  </div>;
}

function SubmitPreview({ project, tasks, previous, taskId, concept, open }: Pick<BoardProps, 'project' | 'open'> & {
  tasks: Task[];
  previous: GalleryItem[];
  concept?: GalleryItem;
  taskId?: string;
}) {
  const [linked, setLinked] = useState(taskId ?? '');
  const task = tasks.find(t => t.id === linked);
  const prior = previous.find(i => i.revisionTaskId === linked);
  const [title, setTitle] = useState<string>();
  const [description, setDescription] = useState('');
  const [kind, setKind] = useState<GalleryItem['kind']>();
  const [model, setModel] = useState<File>();
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [drag, setDrag] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const name = title ?? prior?.title ?? task?.title ?? concept?.title ?? '';
  const category = prior?.kind ?? kind ?? 'model';
  const canSend = !saving && (!(concept || prior?.conceptId) || model) && name.trim() && description.trim() && files.length && (!linked || task);

  function attach(incoming: File[]) {
    if (saving || !incoming.length) return;
    const batch = [...files, ...incoming];
    if (batch.length > 8) return setError('Choose up to eight files per version.');
    if (incoming.some(f => !/\.(png|jpe?g|webp|gif|mp4|webm)$/i.test(f.name))) return setError('Use PNG, JPEG, WebP, GIF, MP4 or WebM files.');
    if (incoming.some(f => !f.size || f.size > 25 * MiB) || batch.reduce((sum, f) => sum + f.size, 0) > 100 * MiB) {
      return setError('Choose non-empty files up to 25 MiB each, 100 MiB in total.');
    }
    setFiles(batch);
    setError('');
  }

  const submit = async () => {
    if (!canSend) return;
    setSaving(true);
    try {
      const item = await api.upload<GalleryItem>(P(project.id) + '/gallery', category === 'model' && model ? [...files, model] : files, {
        title: name.trim(), description: description.trim(), kind: category, ...(concept ? { conceptId: concept.id } : {}), ...(linked ? { taskId: linked } : {}),
      });
      open({ itemId: item.id, submitted: item });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit the preview.');
      setSaving(false);
    }
  };

  return <form className="gallery-inner review-board review-form" onSubmit={e => { e.preventDefault(); void submit(); }}
    onPaste={e => attach([...e.clipboardData.files])}
    onDragOver={e => { e.preventDefault(); setDrag(true); }}
    onDragLeave={() => setDrag(false)}
    onDrop={e => { e.preventDefault(); setDrag(false); attach([...e.dataTransfer.files]); }}>
    <p className="soft">Show one version per submission. Include the angles or motion you want the director to review.</p>
    {concept && <p>Approved concept · {concept.title}. Attach the model and a render of the finished version.</p>}
    <div className="review-fields">
      <Field label="Asset type">
        <span className="px px--sunken"><select className="input" value={category} disabled={saving || Boolean(prior || concept)}
          onChange={e => { setModel(undefined); setKind(e.target.value as GalleryItem['kind']); }}>
          {Object.entries(kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></span>
      </Field>
      <Field label="Art or code task">
        <span className="px px--sunken"><select className="input" value={linked} disabled={saving}
          onChange={e => { setLinked(e.target.value); setKind(undefined); setModel(undefined); }}>
          <option value="">No linked task</option>
          {linked && !task && <option disabled value={linked}>Task unavailable</option>}
          {tasks.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
        </select></span>
      </Field>
    </div>
    {linked && !task && <p role="alert">This task is unavailable. Choose a different task.</p>}
    {prior && <div className="review-feedback"><strong>Requested changes</strong><p>{prior.feedback}</p></div>}
    <Field label="Title">
      <span className="px px--sunken"><input className="input" required maxLength={120} value={name}
        disabled={saving} onChange={e => setTitle(e.target.value)} placeholder="Market stall · version 1" /></span>
    </Field>
    <Field label="Description">
      <span className="px px--sunken"><textarea className="input" rows={4} required maxLength={5000} value={description}
        disabled={saving} onChange={e => setDescription(e.target.value)}
        placeholder="Describe the object, its size, materials, place in the game and any changes since the last version." /></span>
    </Field>
    {category === 'model' && <Field label={concept || prior?.conceptId ? "3D file" : "3D file · optional for concept previews"}>
      <input key={linked} className="model-picker" type="file" accept=".glb,.blend,.fbx,.obj" disabled={saving}
        onChange={e => { setModel(e.target.files?.[0]); setError(''); }} />
      <small>GLB, BLEND, FBX or OBJ · up to 25 MiB. Include a matching image below for approval.</small>
    </Field>}
    <input ref={picker} hidden multiple type="file" accept={accepted}
      onChange={e => { attach([...(e.target.files ?? [])]); e.target.value = ''; }} />
    <button className={'dropzone' + (drag ? ' is-drag' : '')} type="button" disabled={saving || files.length === 8}
      onClick={() => picker.current?.click()}>
      <Icon name="upload" /><span><b>Add images or video · {files.length}/8</b><br />
        Browse, drop or paste · PNG, JPEG, WebP, GIF, MP4, WebM<br />25 MiB per file · 100 MiB total</span>
    </button>
    {files.length > 0 && <div className="review-files">
      {files.map((file, i) => <LocalPreview key={i + file.name} file={file} disabled={saving}
        remove={() => { setFiles(files.filter((_, n) => n !== i)); setError(''); }} />)}
    </div>}
    {error && <p role="alert">{error}</p>}
    <Button type="submit" variant="carpet" disabled={!canSend}>{saving ? 'Saving…' : 'Send for review'}</Button>
  </form>;
}
