import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { roleById } from '@shared/roles';
import type { DocInfo, Project, Task } from '@shared/types';
import { P, api } from '../lib/api';
import { act, docsGate, tasksOf, toast, useApp } from '../lib/store';
import { DOC_STATUS_LABEL, TASK_STATUS_LABEL } from '../lib/format';
import { Badge, Button, docTone, Loading, MarkdownView, Progress, taskTone } from '../ui/kit';
import { documentGroups, writingGuide, type DocumentEntry, type DocumentGroup } from './documentLibrary';
import '../styles/documents.css';
import { Window, useBeforeShortcut } from '../ui/Window';
import { RunMode } from './TasksWindow';
import { taskRoute } from '@shared/models';
import { ModelBadge } from '../ui/ModelBadge';

function DocumentRuns({ project, doc, task, ownerId, busy, setBusy }: {
  project: Project;
  doc: DocInfo;
  task?: Task;
  ownerId?: string;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const [optedIn, setUseCodex] = useState(false);
  const state = useApp(s => s.state)!;
  const enabled = state.settings.codexEnabled;
  const useCodex = enabled && optedIn;
  const base = P(project.id);
  const canDraft = doc.fromTemplate && (task ? Boolean(task.assigneeId) : Boolean(ownerId) && project.stage === 'preproduction');
  const canReview = doc.status !== 'empty';
  if (!canDraft && !canReview) return null;
  const role = state.employees.find(e => e.id === (task?.assigneeId ?? ownerId))?.roleId ?? doc.ownerRoleId;
  const draft = taskRoute(state.settings, project, { kind: 'doc' }, role ?? undefined);
  const review = taskRoute(state.settings, project, { kind: 'review' });

  const run = async (kind: 'doc' | 'review') => {
    if (kind === 'doc' && canReview && !window.confirm('Replace this document with a new draft?')) return;
    setBusy(true);
    await act(async () => {
      if (kind === 'review') return api.post(`${base}/docs/review`, { path: doc.path, useCodex });
      const assigned = task ?? await api.post<Task>(`${base}/tasks`, {
        title: `Draft ${doc.title}`, description: doc.summary, kind, docPath: doc.path, assigneeId: ownerId,
      });
      return api.post(`${base}/tasks/${assigned.id}/run`, useCodex ? { useCodex, tier: draft.tier, model: draft.model } : { useCodex });
    }, useCodex ? 'Codex task queued' : 'Demo task queued');
    setUseCodex(false);
    setBusy(false);
  };

  return (
    <div className="row document-runs">
      {enabled && <RunMode codex={useCodex} onChange={setUseCodex} disabled={busy} />}
      {canDraft && (
        <Button size="sm" onClick={() => void run('doc')} disabled={busy}>
          {useCodex ? 'Draft with Codex' : 'Draft with demo'}
          {useCodex && <ModelBadge route={draft} />}
        </Button>
      )}
      {canReview && (
        <Button size="sm" onClick={() => void run('review')} disabled={busy}>
          {useCodex ? 'Review with Codex' : 'Demo review'}
          {useCodex && <ModelBadge route={review} />}
        </Button>
      )}
    </div>
  );
}

const keyOf = (entry: DocumentEntry) => (entry.template ? 'template=' : 'file=') + encodeURIComponent(entry.path);
const statusLabel = (doc: DocInfo) => doc.status === 'empty' ? 'Not started' : doc.status === 'draft' ? 'To review' : doc.status === 'review' ? 'Review ready' : DOC_STATUS_LABEL[doc.status];

function DocumentIndex({ groups, active, library, disabled, choose }: {
  groups: DocumentGroup[];
  active: string;
  library: boolean;
  disabled: boolean;
  choose: (key: string) => void;
}) {
  return (
    <nav className="document-index" aria-label={library ? 'Markdown files' : 'Documents'}>
      <select className="document-picker" value={active} disabled={disabled}
        aria-label={library ? 'Choose a file' : 'Choose a document'} onChange={(event) => choose(event.target.value)}>
        {groups.map(([group, entries]) => entries.length > 0 && (
          <optgroup key={group} label={group}>
            {entries.map((entry) => (
              <option key={keyOf(entry)} value={keyOf(entry)}>
                {entry.title}{entry.document && ' · ' + statusLabel(entry.document)}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {groups.map(([group, entries], index) => {
        if (!entries.length && index !== 0) return null;
        return (
          <section key={group}>
            <h3>{group}</h3>
            {!entries.length && <p>Your drafts and notes will appear here.</p>}
            {entries.map((entry) => (
              <button key={keyOf(entry)} type="button" aria-current={active === keyOf(entry) ? 'true' : undefined}
                disabled={disabled} onClick={() => choose(keyOf(entry))}>
                <span>{entry.title}</span>
                {entry.document && <span className={'document-state document-state--' + entry.document.status}>{statusLabel(entry.document)}</span>}
              </button>
            ))}
          </section>
        );
      })}
    </nav>
  );
}

function FileReader({ entry, content, openDocument }: {
  entry: DocumentEntry;
  content: string;
  openDocument: () => void;
}) {
  const [source, setSource] = useState(false);
  const preview = entry.template
    ? content.replace(/<!--\s*([\s\S]*?)\s*-->/g, '> $1')
    : content;
  return (
    <section className="document-reader" aria-label="File reader">
      <header>
        <div className="grow">
          <h2>{entry.title}</h2>
          <span>{entry.template ? 'Original template' : entry.reviewOf ? 'Review report' : 'Project document'}</span>
        </div>
        <div className="row">
          <Button size="sm" aria-pressed={source} onClick={() => setSource(!source)}>
            {source ? 'Show preview' : 'Show source'}
          </Button>
          <Button size="sm" variant="carpet" onClick={openDocument}>Go to document</Button>
        </div>
      </header>
      <div className="document-reader__page" key={String(source)}>
        {source ? <pre>{content}</pre> : <MarkdownView text={preview} />}
      </div>
      <code>{entry.path}</code>
    </section>
  );
}

function DocumentGuide({ doc, template, base }: { doc: DocInfo; template: string; base: string }) {
  const sections = writingGuide(template);
  return (
    <section className="document-guide">
      {sections.length > 0 && (
        <>
          <h3>What to include</h3>
          <ol>
            {sections.map(({ title, prompt }) => (
              <li key={title}><strong>{title}</strong><p>{prompt}</p></li>
            ))}
          </ol>
        </>
      )}
      <div className="row">
        {doc.fromTemplate && doc.status !== 'empty' && <Link to={base + 'files?template=' + encodeURIComponent(doc.path)}>View original template</Link>}
        <Link to={base + 'references'}>Reference images</Link>
      </div>
    </section>
  );
}

interface DocsWindowProps {
  project: Project;
  onClose: () => void;
  library?: boolean;
}

export function DocsWindow({ project, onClose, library = false }: DocsWindowProps) {
  const state = useApp((s) => s.state)!;
  const meta = useApp((s) => s.meta);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const requested = params.get('file');
  const requestedTemplate = library ? params.get('template') : null;
  const base = '/p/' + project.id + '/';
  const [docs, setDocs] = useState<DocInfo[] | null>(null);
  const [file, setFile] = useState<{ path: string; content: string; error?: string } | null>(null);
  const [listError, setListError] = useState('');
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  const docsSig = JSON.stringify(state.docs[project.id] ?? {});
  const tasks = tasksOf(state, project.id);
  const taskSig = tasks.map((t) => t.id + ':' + t.status).join('|');
  useEffect(() => {
    let alive = true;
    api.get<DocInfo[]>(P(project.id) + '/docs').then((list) => {
      if (alive) {
        setDocs(list);
        setListError('');
      }
    }).catch((err) => {
      if (alive) setListError(err instanceof Error ? err.message : 'Could not load your documents.');
    });
    return () => { alive = false; };
  }, [project.id, taskSig, docsSig, library]);

  const list = docs ?? [];
  const templates = meta?.templates ?? [];
  const groups = documentGroups(list, templates, tasks, library);
  const entries = groups.flatMap(([, items]) => items);
  const entry = entries.find((item) => requestedTemplate
    ? item.template && item.path === requestedTemplate : item.path === requested)
    ?? (!library ? entries.find(item => item.document?.required && item.document.status !== 'approved') : undefined)
    ?? entries[0];
  const active = entry ? keyOf(entry) : '';
  const selected = entry?.path;
  const current = entry?.document;
  const currentRecord = selected ? state.docs[project.id]?.[selected] : undefined;
  const isTemplate = Boolean(entry?.template);
  const template = templates.find((t) => t.path === selected)?.body?.replaceAll('{{name}}', () => project.name) ?? '';
  const content = isTemplate ? template : file?.path === selected ? file?.content ?? '' : '';
  const loading = !isTemplate && Boolean(selected && file?.path !== selected);
  const error = !isTemplate && file?.path === selected && file?.error;
  const recordSig = JSON.stringify(currentRecord ?? null);

  useEffect(() => {
    if (editing || !selected || isTemplate) return;
    let alive = true;
    api.get<{ content: string }>(P(project.id) + '/docs/file?path=' + encodeURIComponent(selected))
      .then(({ content }) => {
        if (alive) setFile({ path: selected, content });
      })
      .catch((err) => {
        if (alive) setFile({ path: selected, content: '', error: err instanceof Error ? err.message : 'Could not open this file.' });
      });
    return () => { alive = false; };
  }, [project.id, selected, recordSig, editing, isTemplate, library]);

  const discard = () => !editing || content === draft || window.confirm('Discard your unsaved changes?');
  useBeforeShortcut(editing ? proceed => { if (!busy && discard()) proceed(); } : null);

  if (requested?.startsWith('docs/references/')) return <Navigate to={base + 'references'} replace />;
  if (!library && requested?.startsWith('docs/reviews/')) {
    return <Navigate to={base + 'files?file=' + encodeURIComponent(requested)} replace />;
  }

  const gate = docsGate(list);
  const task = tasks.find((t) => t.docPath === selected && t.kind === 'doc' && t.status !== 'cancelled');
  const running = tasks.find((t) => t.docPath === selected && (t.status === 'queued' || t.status === 'running'));
  const ownerRole = current?.ownerRoleId ? roleById(current.ownerRoleId) : undefined;
  const owner = state.employees.find((e) => e.projectId === project.id && e.roleId === current?.ownerRoleId);
  const locked = current?.status === 'approved';
  const goToDocument = () => navigate(base + 'docs?file=' + encodeURIComponent(entry.reviewOf ?? entry.path));
  const read = (path: string) => navigate(base + 'files?file=' + encodeURIComponent(path));
  const cancel = () => { if (!busy && discard()) setEditing(false); };

  const next = list.find(d => d.required && d.status !== 'approved' && d.path !== selected);
  const prepare = async () => {
    setBusy(true);
    const result = await act(() => api.post<{ updated: string[] }>(P(project.id) + '/docs/prepare'));
    if (result) {
      toast(result.updated.length ? 'Your plan is ready to review.' : 'Your existing documents were kept.', 'ok');
      if (result.updated.length) setParams({ file: result.updated[0]! }, { replace: true });
    }
    setBusy(false);
  };
  const advance = () =>
    act(() => api.post(`${P(project.id)}/stage`, { force: false }), 'Moved to development').then((ok) => {
      if (ok) navigate(`/p/${project.id}/tasks`);
    });

  const save = async () => {
    setBusy(true);
    const saved = await act(() => api.put(`${P(project.id)}/docs/file`, { path: selected, content: draft }), 'Document saved');
    setBusy(false);
    if (saved && selected) {
      setFile({ path: selected, content: draft });
      setEditing(false);
    }
  };

  const approve = async () => {
    setBusy(true);
    const saved = await act(() => api.post(P(project.id) + '/docs/approve', { path: selected, approved: !locked }),
      locked ? 'Approval removed' : 'Document approved');
    if (saved && selected) setParams({ file: !locked && current?.required && next ? next.path : selected }, { replace: true });
    setBusy(false);
  };

  const footer = editing ? (
    <>
      <span>{draft !== content ? 'Unsaved changes' : 'Editing Markdown'}</span>
      <span className="spacer" />
      <Button size="sm" onClick={cancel} disabled={busy}>Cancel</Button>
      <Button size="sm" variant="teal" onClick={() => void save()} disabled={busy || draft === content}>Save</Button>
    </>
  ) : library ? (
    <>
      <span className="soft">Read-only copies of your project files and original templates.</span>
      <span className="spacer" />
      <Button size="sm" onClick={() => navigate(base + 'docs')}>Documents</Button>
    </>
  ) : (
    <>
      <div className="document-progress">
        <span><strong>{gate.approved} of {gate.required}</strong> approved for development</span>
        <Progress value={gate.required ? gate.approved / gate.required : 0} label="Approved documents" />
      </div>
      <span className="spacer" />
      <Button size="sm" onClick={() => navigate(base + 'export')}>Export plan</Button>
      {project.workspace === 'plan' && state.interviews[project.id]?.status === 'done' && <Button size="sm" variant="carpet" onClick={() => navigate(base + 'build')}>Set up office</Button>}
      {project.workspace !== 'plan' && project.stage === 'preproduction' && gate.open &&
        <Button size="sm" variant="carpet" onClick={() => void advance()} disabled={busy}>Start development</Button>}
      {(project.stage === 'pitch' || project.stage === 'interview') && (
        <Button size="sm" variant="teal" onClick={() => navigate(base + 'interview')}>Open interview</Button>
      )}
    </>
  );

  return (
    <Window
      title={library ? 'Markdown files' : editing ? 'Edit document' : 'Documents'}
      icon={library ? 'doc' : 'folder'}
      onClose={() => { if (discard()) onClose(); }}
      onBack={editing ? cancel : undefined}
      size="wide"
      flush
      footer={docs && footer}
    >
      {listError && <p className="document-message" role="alert">{listError}</p>}
      {!docs && !listError && <div className="document-message"><Loading text="Loading documents" /></div>}
      {docs && !entry && <p className="document-message">No documents available.</p>}
      {docs && entry && (
        <div className="document-workspace">
          <DocumentIndex groups={groups} active={active} library={library} disabled={editing || busy}
            choose={(key) => setParams(key, { replace: true })} />
          {loading ? <div className="document-message"><Loading text="Opening file" /></div>
            : error ? <p role="alert" className="document-message">{error}</p>
            : library ? <FileReader key={active} entry={entry} content={content} openDocument={goToDocument} />
            : editing ? (
              <label className="document-editor">
                <strong>{entry.title}</strong>
                <textarea aria-label="Edit document" autoFocus className="input input--doc"
                  value={draft} onChange={(event) => setDraft(event.target.value)} spellCheck={false} />
              </label>
            ) : current && (
              <article key={active} className="document-brief">
                <header>
                  <div className="row">
                    <h2>{entry.title}</h2>
                    <Badge tone={docTone(current.status)}>{statusLabel(current)}</Badge>
                  </div>
                  <p>{current.fromTemplate ? current.summary : 'A project note. Read the file or edit it to record decisions for your team.'}</p>
                  {current.required && !locked && current.status === 'empty' && (
                    <div className="plan-intro">
                      {state.interviews[project.id]?.status === 'done' ? <>
                        <p>Turn your interview into a game plan. This fills untouched documents locally and keeps your edits.</p>
                        <Button variant="carpet" disabled={busy || Boolean(running)} onClick={prepare}>Build plan from answers</Button>
                      </> : <>
                        <p>Answer a few questions to fill in the plan automatically, or write this section yourself.</p>
                        <Button variant="carpet" onClick={() => navigate(base + 'interview')}>Open interview</Button>
                      </>}
                    </div>
                  )}
                  {current.required && current.status !== 'empty' && !locked && (
                    <p className="plan-intro">Export at any time. For development, check this section against your idea. Edit anything you want to change, then approve it to {next ? 'review ' + next.title : 'finish preparation'}. You can reopen it later.</p>
                  )}
                  {gate.open && current.required && <strong>Plan complete. Export it for another tool or start development here.</strong>}
                  {current.status !== 'empty' && currentRecord?.interviewHash && (
                    <div className="plan-preview"><MarkdownView text={content} /></div>
                  )}
                  <div className="row">
                    {current.status !== 'empty' && (
                      <Button size="sm" variant={locked ? 'default' : 'teal'} onClick={() => void approve()} disabled={busy || Boolean(running)}>
                        {locked ? 'Reopen' : current.required && next ? 'Approve & continue' : 'Approve'}
                      </Button>
                    )}
                    {!locked && <Button size="sm" onClick={() => { setDraft(content); setEditing(true); }}
                      disabled={busy || Boolean(running)}>{current.status === 'empty' ? 'Write manually' : 'Edit'}</Button>}
                    {current.status !== 'empty' && !currentRecord?.interviewHash &&
                      <Button size="sm" onClick={() => read(current.path)}>Read document</Button>}
                    {current.reviewPath && <Button size="sm" onClick={() => read(current.reviewPath!)}>Read review</Button>}
                    {locked && next && <Button size="sm" variant="carpet" onClick={() => setParams({ file: next.path }, { replace: true })}>Review {next.title}</Button>}
                  </div>
                </header>
                {project.workspace !== 'plan' && (ownerRole || running || (!locked && current.status !== 'empty')) && (
                  <details className="document-owner" open={Boolean(running)}>
                    <summary>Agent assistance (optional)</summary>
                    <div className="row">
                      {ownerRole && <span><strong>{ownerRole.title}</strong>{owner ? ' · ' + owner.name : ' · Unassigned'}</span>}
                      {!locked && !owner && ownerRole && !task?.assigneeId && (
                        <Link to={base + 'team/' + ownerRole.department}>Find a specialist</Link>
                      )}
                      {running ? (
                        <Badge tone={taskTone(running.status)}>
                          {running.mode === 'codex' ? 'Codex' : 'Demo'} {running.kind === 'review' ? 'review' : 'draft'} · {TASK_STATUS_LABEL[running.status]}
                        </Badge>
                      ) : task && <Badge tone={taskTone(task.status)}>{task.mode === 'codex' && 'Codex · '}{TASK_STATUS_LABEL[task.status]}</Badge>}
                    </div>
                    {!locked && !running && <DocumentRuns key={active} project={project} doc={current} task={task}
                      ownerId={owner?.id} busy={busy} setBusy={setBusy} />}
                  </details>
                )}
                <details className="plan-guide"><summary>Writing tips and references</summary>
                <DocumentGuide doc={current} template={template || (current.status === 'empty' ? content : '')} base={base} />
                </details>
              </article>
            )}
        </div>
      )}
    </Window>
  );
}
