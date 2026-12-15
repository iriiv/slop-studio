import { ArtOffer } from './ArtOffer';
import { memo, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { create } from 'zustand';
import { modelRoute, type ModelRoute } from '@shared/models';
import type { Project } from '@shared/types';
import { api, P } from '../lib/api';
import { openCodex, sessionPath } from '../lib/codexLinks';
import { fmtWhen } from '../lib/format';
import { act, useApp } from '../lib/store';
import { Badge, Button, Loading, MarkdownView } from '../ui/kit';
import { ModelBadge } from '../ui/ModelBadge';
import { Icon } from '../ui/PixelArt';
import { Window } from '../ui/Window';

type ProjectWindow = { project: Project; onClose: () => void };
type Message = { role: 'user' | 'assistant'; text: string; route?: ModelRoute };
type Transcript = { messages: Message[]; live?: string; error?: string };
type Session = {
  key: string;
  name: string;
  threadId?: string;
  status: 'idle' | 'running' | 'error';
  error?: string;
  updatedAt: string;
};
type SessionIndex = { mode: 'codex' | 'disabled'; sessions: Session[] };

// Each visible window has one polling loop. A send or manual refresh invalidates older reads.
function useSessions(project: Project, sessionKey?: string, sending = false) {
  const discover = useApp(s => !sessionKey && project.assistant !== 'local' && s.state?.settings.codexEnabled && s.state.settings.codexProjectContext !== false);
  const nextDiscovery = useRef(0);
  const [data, setData] = useState<{ index: SessionIndex; transcript?: Transcript }>();
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const base = P(project.id) + '/sessions';
  useEffect(() => {
    let closed = false;
    let reading = false;
    let timer: number;
    async function read() {
      if (reading || document.hidden) return;
      reading = true;
      window.clearTimeout(timer);
      let delay = 4000;
      try {
        if (discover && Date.now() >= nextDiscovery.current) {
          nextDiscovery.current = Date.now() + 30000;
          // A slow or offline CLI should not block the Studio session list.
          void api.post<SessionIndex>(base + '/discover').then(index => {
            if (!closed) setData({ index });
          }).catch(() => { /* Manual refresh surfaces the full connection error. */ });
        }
        const [index, transcript] = await Promise.all([
          api.get<SessionIndex>(base),
          sessionKey ? api.get<Transcript>(base + '/' + encodeURIComponent(sessionKey)) : undefined,
        ]);
        if (closed) return;
        const current = index.sessions.find(s => s.key === sessionKey);
        setData(previous => {
          // During a turn or a failed read Codex may only have a live delta.
          if (previous?.transcript && transcript && !transcript.messages.length &&
            (transcript.error || sending || current?.status === 'running')) {
            return { index, transcript: { ...transcript, messages: previous.transcript.messages } };
          }
          return { index, transcript };
        });
        setError('');
        if (sending || index.sessions.some(s => s.status === 'running' && (!sessionKey || sessionKey === s.key))) delay = 1200;
      } catch (e) {
        if (!closed) setError(e instanceof Error ? e.message : 'Could not load Codex sessions.');
      } finally {
        reading = false;
        if (!closed) {
          setRefreshing(false);
          timer = window.setTimeout(read, delay);
        }
      }
    }
    void read();
    document.addEventListener('visibilitychange', read);
    return () => {
      closed = true;
      document.removeEventListener('visibilitychange', read);
      window.clearTimeout(timer);
    };
  }, [base, sessionKey, version, sending, discover]);
  const refresh = () => { setRefreshing(true); setVersion(v => v + 1); };
  const showReply = (messages: Message[]) => setData(previous =>
    previous && { index: previous.index, transcript: { messages } });
  return { ...data, error, refresh, refreshing, showReply };
}

function SessionError({ message, detail }: { message: string; detail: string }) {
  return <div role="alert" className="session-error">
    {message}
    <details><summary>Details</summary>{detail}</details>
  </div>;
}

function legacyChat(project: Project): Message[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem('slop-chat-' + project.id) ?? '[]');
    return Array.isArray(data) ? data.filter(m => m && ['user', 'assistant'].includes(m.role) && typeof m.text === 'string') : [];
  } catch { return []; }
}

export function SessionsWindow({ project, onClose }: ProjectWindow) {
  const navigate = useNavigate();
  const { index, error, refresh, refreshing } = useSessions(project);
  const { codexEnabled, codexProjectContext } = useApp(s => s.state!.settings);
  const [archive] = useState(() => codexProjectContext ? legacyChat(project) : []);
  const enabled = codexEnabled && index?.mode !== 'disabled';
  const [busy, setBusy] = useState(false);
  const missing = index && ['assistant', 'interview'].some(key =>
    !index.sessions.some(s => s.key === key && (s.threadId || s.status === 'running')));
  const update = async (action: 'setup' | 'discover') => {
    if (busy || refreshing) return;
    setBusy(true);
    await act(() => api.post<SessionIndex>(P(project.id) + '/sessions/' + action));
    setBusy(false);
    refresh();
  };
  return <Window title="Codex sessions" icon="resume" size="narrow" onClose={onClose}
    footer={<>
      {enabled && <Button size="sm" icon="folder" onClick={() => openCodex(project)}>Open workspace in Codex</Button>}
      <span className="spacer" />
      {enabled ? <Button variant="carpet" size="sm" icon="chat" onClick={() => navigate(sessionPath(project, 'assistant'))}>Ask assistant</Button>
        : <Button onClick={() => navigate('/p/' + project.id + '/settings')}>Codex settings</Button>}
    </>}>
    <section className="session-index">
      <div className="row">
        <h2>{project.name}</h2>
        <span className="spacer" />
        <Button size="sm" icon="refresh" disabled={busy || refreshing}
          onClick={() => enabled && codexProjectContext ? update('discover') : refresh()}>Refresh</Button>
      </div>
      <details className="fine soft">
        <summary>Project folder</summary>
        If Codex does not open, select this folder in the desktop app.
        <div className="row"><code>{project.folder}</code>
          <Button variant="ghost" onClick={() => act(() => navigator.clipboard.writeText(project.folder), 'Folder path copied')}>Copy path</Button>
        </div>
      </details>
      {enabled ? <p className="fine soft">New sessions appear in the Codex app after the first message. {codexProjectContext
        ? 'Chats in this game folder sync automatically while this list is open.'
        : 'Project context is off. These sessions are separate from chats with project details.'}</p>
        : <p>Codex is off. Enable it in Settings to see project sessions.</p>}
      {enabled && missing && <div>
        <Button size="sm" disabled={busy || refreshing} onClick={() => update('setup')}>Set up missing sessions</Button>
      </div>}
      {error && <SessionError message="Could not sync sessions. Try Refresh." detail={error} />}
      {!index && !error && <Loading text="Loading sessions…" />}
      {enabled && index && !index.sessions.length && <p className="soft">No sessions yet. Ask the assistant or run a Codex task to start one.</p>}
      {enabled && !!index?.sessions.length && <ul aria-label="Project sessions">
        {index.sessions.map(session => <li key={session.key}>
          <div className="session-info">
            <Link to={sessionPath(project, session.key)}>{session.name}</Link>
            <div className="row fine">
              <Badge tone={session.status === 'running' ? 'carpet' : session.status === 'error' ? 'bad' : 'flat'}>
                {session.status === 'running' ? 'Running' : session.status === 'error' ? 'Error' : 'Idle'}
              </Badge>
              <time className="soft" dateTime={session.updatedAt}>{fmtWhen(session.updatedAt)}</time>
            </div>
            {session.error && <details className="fine"><summary>Error details</summary>{session.error}</details>}
          </div>
          {session.threadId && <Button size="sm" aria-label={'Open in Codex · ' + session.name}
            onClick={() => openCodex(project, session.threadId)}>Open in Codex</Button>}
        </li>)}
      </ul>}
      {enabled && !!archive.length && <details className="session-archive">
        <summary>Earlier chat on this device</summary>
        <p className="soft fine">These messages stay in this browser. New conversations are saved with the project.</p>
        {archive.map((m, i) => <p key={i}><strong>{m.role === 'user' ? 'You' : 'Assistant'}</strong>{'\n'}{m.text}</p>)}
      </details>}
    </section>
  </Window>;
}

// Drafts and in-flight requests survive office navigation, isolated by project and context setting.
type Draft = { question: string; pending: string; error: string };
const empty: Draft = { question: '', pending: '', error: '' };
const useDrafts = create<Record<string, Draft>>(() => ({}));
const Reply = memo(MarkdownView);

export function ChatWindow({ project, sessionKey, onClose }: ProjectWindow & { sessionKey: string }) {
  const navigate = useNavigate();
  const settings = useApp(s => s.state!.settings);
  const key = project.id + '/' + settings.codexProjectContext + '/' + sessionKey;
  const { question, pending, error } = useDrafts(s => s[key] ?? empty);
  const sending = !!pending;
  const change = (patch: Partial<Draft>) => useDrafts.setState(s => ({ [key]: { ...(s[key] ?? empty), ...patch } }));
  const { index, transcript, error: syncError, refresh, refreshing, showReply } = useSessions(project, sessionKey, sending);
  const session = index?.sessions.find(s => s.key === sessionKey);
  const messages = transcript?.messages ?? [];
  const status = useApp(s => s.integrations?.find(t => t.id === 'codex')?.state);
  const purpose = sessionKey === 'interview' || sessionKey === 'art' ? sessionKey : sessionKey === 'assistant' ? 'orchestrator' : null;
  const route = purpose && modelRoute(settings, project, purpose);
  const enabled = settings.codexEnabled && index?.mode !== 'disabled';
  const running = sending || session?.status === 'running';
  const problem = syncError || (!running && (error || transcript?.error || session?.error));
  const decisions = useApp(s => s.state!.interviews[project.id]?.answers.length ?? 0);
  const title = sessionKey === 'assistant' ? 'Ask assistant' : sessionKey === 'interview' ? 'Assistant · Interview'
    : session?.name || (sessionKey === 'art' ? 'Store artwork' : 'Codex session');
  const [art, setArt] = useState<{ key: string; brief: string }>();
  const thread = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const waiting = useRef(false);
  useEffect(() => {
    const node = thread.current;
    if (!node || !follow.current) return;
    if (waiting.current && !running && !problem && node.lastElementChild instanceof HTMLElement) {
      // Start at the beginning of a long reply.
      node.scrollTop = node.lastElementChild.offsetTop - 12;
    } else node.scrollTop = node.scrollHeight;
    waiting.current = running;
  }, [messages.length, messages.at(-1)?.text, transcript?.live, running, problem, art]);

  const send = async () => {
    const text = question.trim();
    if (!text || running || !purpose || !enabled || !transcript || syncError || useDrafts.getState()[key]?.pending) return;
    follow.current = true;
    change({ pending: text, error: '', question: '' });
    try {
      const { reply, route } = await api.post<{ reply: string; route: ModelRoute }>(P(project.id) + '/chat', { purpose, message: text });
      // Bridge the next read with the confirmed turn. Polls replace the transcript in full.
      showReply([...messages, { role: 'user', text }, { role: 'assistant', text: reply, route }]);
      change({ pending: '' });
    } catch (err) {
      change({ question: text, pending: '', error: err instanceof Error ? err.message : 'Codex did not answer.' });
    }
  };

  const saveIdea = (text: string) => act(async () => {
    const globalPrompt = [project.globalPrompt.trim(), text.trim()].filter(Boolean).join('\n\n');
    await api.patch(P(project.id), { globalPrompt });
    if (useDrafts.getState()[key]?.question.trim() === text.trim()) change({ question: '' });
  }, 'Added to your game brief');

  const keep = (message: Message) => act(async () => {
    const path = `docs/idea-${Date.now()}.md`;
    await api.put(`${P(project.id)}/docs/file`, { path, content: `# Notes from your assistant\n\n${message.text}\n` });
  }, 'Saved in the Markdown library');

  return <Window title={title} icon="chat" onClose={onClose} size="chat" flush>
    <section className="advisor">
      <div className="chat-meta">
        <Link to={'/p/' + project.id + '/sessions'} className="text-link">Sessions</Link>
        {route && enabled && <Link to={'/p/' + project.id + '/settings'} className="chat-model">
          <ModelBadge route={route} compact /><span>{route.model || 'Codex default'}</span>
        </Link>}
        {!purpose && <span className="soft">Read only</span>}
        {session?.threadId && <Button variant="ghost" onClick={() => openCodex(project, session.threadId)}>Open in Codex</Button>}
        <Button icon="refresh" aria-label="Refresh session" disabled={refreshing} onClick={refresh} />
      </div>
      <div className="thread" ref={thread} role="log" aria-label={title} tabIndex={0}
        onScroll={e => { const el = e.currentTarget; follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48; }}>
        {purpose && !enabled && <Link to={'/p/' + project.id + '/settings'}>Enable Codex in Settings</Link>}
        {purpose && enabled && status && status !== 'ok' && <Link to={'/p/' + project.id + '/server'}>Set up Codex</Link>}
        {purpose && project.globalPrompt && <details className="intro pitch"><summary>Your game idea</summary>{project.globalPrompt}</details>}
        {!transcript && !syncError && <Loading text="Loading conversation…" />}
        {transcript && !messages.length && !running && !problem && <p className="intro">{!purpose
          ? 'No messages recorded for this session yet.' : purpose === 'art' ? 'What would you like the artwork to show?' : project.globalPrompt || decisions
          ? 'What would you like to decide next? Tell me what you have in mind for the gameplay or the visuals.'
          : 'What game do you want to make? Start with a moment you want players to experience. I’ll ask about the details as we go.'}</p>}
        {messages.map((message, i) => (
          <div className={`reply reply--${message.role}`} key={i}>
            <div className="row"><strong>{message.role === 'user' ? (purpose || sessionKey.startsWith('desktop-') ? 'You' : 'Assignment') : 'Codex'}</strong>
              {message.route && <ModelBadge route={message.route} compact />}</div>
            {!purpose && !sessionKey.startsWith('desktop-') && (message.role === 'user' || /^[\[{]/.test(message.text.trim()))
              ? <details><summary>{message.role === 'user' ? 'Task instructions' : 'Response details'}</summary><p>{message.text}</p></details>
              : message.role === 'assistant' ? <Reply text={message.text} className="chat-markdown" /> : <p>{message.text}</p>}
            {purpose && (message.role === 'user'
              ? !project.globalPrompt.includes(message.text) && <Button size="sm" variant="ghost" onClick={() => void saveIdea(message.text)}>Add to brief</Button>
              : <Button variant="ghost" size="sm" onClick={() => void keep(message)}>Save notes</Button>)}
          </div>
        ))}
        {pending && !messages.slice(-2).some(m => m.role === 'user' && m.text === pending) &&
          <div className="reply reply--user"><p>{pending}</p></div>}
        {running && <Loading text="Codex is working…" />}
        {transcript?.live && transcript.live !== messages.at(-1)?.text && <p className="session-live">{transcript.live}</p>}
        {problem && <SessionError message={syncError ? 'Could not sync this session. Try Refresh.' : 'Codex could not finish this request.'} detail={problem} />}
        {enabled && art?.key === sessionKey && <ArtOffer project={project} stage="brief" brief={art.brief} />}
      </div>
      {purpose && enabled && <>
        <form className="composer" onSubmit={e => { e.preventDefault(); void send(); }}>
          <textarea className="input" rows={2} maxLength={4000} aria-label="Message to Codex"
            placeholder="Write a reply or ask a question…" value={question} disabled={sending}
            onChange={e => change({ question: e.target.value })} onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); }
            }} />
          <div className="chat-actions">
            <Button size="sm" variant="ghost" title="Add to brief" aria-label="Add to brief" disabled={!question.trim() || sending}
              onClick={() => void saveIdea(question)}><Icon name="checklist" px={1} /><span>Add to brief</span></Button>
            {(purpose === 'orchestrator' || purpose === 'art') && project.assistant !== 'local' &&
              <Button type="button" size="sm" icon="image" aria-expanded={art?.key === sessionKey}
                aria-label={art?.key === sessionKey ? 'Hide art' : 'Create image'} title={art?.key === sessionKey ? 'Hide art' : 'Create image'} onClick={() => {
                follow.current = true;
                setArt(art?.key === sessionKey ? undefined : { key: sessionKey, brief: question.trim() });
              }}><span>{art?.key === sessionKey ? 'Hide art' : 'Create image'}</span></Button>}
            <Button size="sm" icon="team" title="Run team" aria-label="Run team"
              onClick={() => navigate('/p/' + project.id + '/tasks?run=team', { state: { goal: question } })}><span>Run team</span></Button>
            <Button type="submit" className="chat-send" variant="carpet" aria-label="Send message" title="Send message (Enter)"
              disabled={!transcript || !!syncError || !question.trim() || running}><Icon name="send" px={1.5} /></Button>
          </div>
        </form>
        <details className="chat-privacy soft fine">
          <summary>Sending a message uses tokens · What gets sent?</summary>
          Your message continues this project’s Codex session. {settings.codexProjectContext
            ? 'The request includes your idea, interview, team and reference notes.'
            : 'No new project details are added.'} Add to brief saves locally.
        </details>
      </>}
    </section>
  </Window>;
}
