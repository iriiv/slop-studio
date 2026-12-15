import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { create } from 'zustand';
import { ROADMAP, roadmapIndex } from '@shared/stages';
import { modelRoute, type ModelRoute } from '@shared/models';
import { areaById } from '@shared/areas';
import type { Project } from '@shared/types';
import { api, downloadProject, P } from '../lib/api';
import { act, toast, useApp, useAssistantEnabled } from '../lib/store';
import { Button, Loading, MarkdownView } from '../ui/kit';
import { ModelBadge } from '../ui/ModelBadge';
import { GalleryLink } from './References';
import { Icon } from '../ui/PixelArt';
import { Window } from '../ui/Window';

type Message = { role: 'user' | 'assistant'; text: string; route?: ModelRoute };
function readChat(key: string): Message[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(data) ? data.filter((m) => m && ['user', 'assistant'].includes(m.role) && typeof m.text === 'string') : [];
  } catch { return []; }
}

// Keep drafts and in-flight requests alive while the director checks another room.
type Conversation = { messages: Message[]; question: string; pending: string; error: string };
const useChats = create<Record<string, Conversation>>(() => ({}));

function Orchestrator({ project, interview }: { project: Project; interview: boolean }) {
  const navigate = useNavigate();
  const key = `slop-chat-${project.id}`;
  const [initial] = useState<Conversation>(() => ({ messages: readChat(key), question: '', pending: '', error: '' }));
  const { messages, question, pending, error } = useChats((s) => s[key]) ?? initial;
  const change = (patch: Partial<Conversation>) =>
    useChats.setState((s) => ({ [key]: { ...(s[key] ?? initial), ...patch } }));
  const setQuestion = (question: string) => change({ question });
  const status = useApp((s) => s.integrations?.find((t) => t.id === 'codex')?.state);
  const settings = useApp((s) => s.state!.settings);
  const { codexEnabled: allowed, codexProjectContext } = settings;
  const codexEnabled = allowed && project.assistant !== 'local';
  const purpose = interview ? 'interview' : 'orchestrator';
  const route = modelRoute(settings, project, purpose);
  const decisions = useApp(s => s.state!.interviews[project.id]?.answers.length ?? 0);
  const input = useRef<HTMLTextAreaElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const waiting = useRef(false);
  const follow = useRef(true);
  useEffect(() => {
    const node = thread.current;
    if (!node) return;
    if (pending || error || !waiting.current) node.scrollTop = node.scrollHeight;
    else if (follow.current && node.lastElementChild instanceof HTMLElement) {
      // Start at the beginning of a long answer, unless the reader scrolled back.
      node.scrollTop = node.lastElementChild.offsetTop - 12;
    }
    waiting.current = !!pending;
  }, [messages, pending, error]);

  const send = async () => {
    const text = question.trim();
    if (!text || pending || !codexEnabled) return;
    change({ pending: text, error: '' });
    try {
      const { reply, route: used } = await api.post<{reply: string; route: ModelRoute}>(`${P(project.id)}/chat`, {
        purpose, message: text, history: messages.slice(-8).map((m) => ({ role: m.role, text: m.text.slice(0, 2000) })),
      });
      const next: Message[] = [...messages, { role: 'user', text }, { role: 'assistant', text: reply, route: used }];
      const recent = next.slice(-40);
      try { localStorage.setItem(key, JSON.stringify(recent)); } catch { toast('Chat history could not be saved on this device.', 'error'); }
      change({ messages: recent, question: '', pending: '' });
    } catch (err) {
      change({ pending: '', error: err instanceof Error ? err.message : 'Codex did not answer. Please try again.' });
    }
  };

  const saveIdea = (text: string) => act(async () => {
    const globalPrompt = [project.globalPrompt.trim(), text.trim()].filter(Boolean).join('\n\n');
    await api.patch(P(project.id), { globalPrompt });
    if (question.trim() === text.trim()) setQuestion('');
  }, 'Added to your game brief');

  const keep = (message: Message) => act(async () => {
    const path = `docs/idea-${Date.now()}.md`;
    await api.put(`${P(project.id)}/docs/file`, { path, content: `# Notes from your assistant\n\n${message.text}\n` });
  }, 'Saved in the Markdown library');

  return (
    <section className="advisor">
      <div className="chat-meta">
        {codexEnabled && <Link to={`/p/${project.id}/settings`} className="chat-model">
          <ModelBadge route={route} /><span>{route.model || 'Codex default'}</span>
        </Link>}
        <Link to={`/p/${project.id}/` + (codexEnabled ? 'server' : 'settings')} className="text-link">
          {!codexEnabled ? 'Enable Codex in Settings' : status === 'ok' ? 'Codex ready' : status ? 'Set up Codex' : 'Checking Codex…'}
        </Link>
      </div>
      <div className="thread" ref={thread} role="log" aria-label="Planning chat" tabIndex={0}
        onScroll={e => { const el = e.currentTarget; follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48; }}>
        {project.globalPrompt && <details className="intro pitch"><summary>Your game idea</summary>{project.globalPrompt}</details>}
        {!messages.length && <p className="intro">{project.globalPrompt || decisions ?
          'What would you like to decide next? Tell me what you have in mind for the gameplay or the visuals.' :
          'What game do you want to make? Start with a moment you want players to experience. I’ll ask about the details as we go.'}</p>}
        {messages.map((message, i) => (
          <div className={`reply reply--${message.role}`} key={i}>
            <div className="row"><strong>{message.role === 'user' ? 'You · Boss' : 'Studio Assistant'}</strong>
              {message.route && <ModelBadge route={message.route} compact />}</div>
            {message.role === 'assistant' ? <MarkdownView text={message.text} className="chat-markdown" /> : <p>{message.text}</p>}
            {message.role === 'user'
              ? !project.globalPrompt.includes(message.text) && <Button size="sm" variant="ghost" onClick={() => void saveIdea(message.text)}>Add to brief</Button>
              : <Button variant="ghost" size="sm" onClick={() => void keep(message)}>Save notes</Button>}
          </div>
        ))}
        {pending && <><p className="reply reply--user">{pending}</p><Loading text="Asking Codex…" /></>}
        {error && <div role="alert">{error}</div>}
      </div>
      <form className="composer" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <textarea className="input" rows={2} maxLength={4000} aria-label="Question for Codex" ref={input}
          placeholder="I want to make a game where…" value={question} disabled={Boolean(pending)}
          onChange={(e) => setQuestion(e.target.value)} onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); }
          }} />
        <div className="chat-actions">
          <Button size="sm" variant="ghost" disabled={!question.trim() || Boolean(pending)} onClick={() => void saveIdea(question)}>Add to brief</Button>
          <Button size="sm" icon="team" onClick={() => navigate('/p/' + project.id + '/tasks?run=team', { state: { goal: question } })}>Run team</Button>
          <Button type="submit" size="sm" variant="carpet" disabled={!codexEnabled || !question.trim() || Boolean(pending)}>Ask Codex</Button>
        </div>
      </form>
      <details className="chat-privacy soft fine">
        <summary>Ask Codex uses tokens · What gets sent?</summary>
        Add to brief saves locally. Ask Codex sends {codexProjectContext ? 'your message, idea, interview, team, reference notes and recent chat' : 'only your message and recent chat'}.
      </details>
    </section>
  );
}


type ProjectWindow = { project: Project; onClose: () => void };

function ExportWindow({ project, onClose }: ProjectWindow) {
  const [fallback, setFallback] = useState('');
  const [preview, setPreview] = useState('');
  const [downloading, setDownloading] = useState(false);
  useEffect(() => {
    let alive = true;
    api.get<{ text: string }>(P(project.id) + '/handoff').then(({ text }) => {
      if (alive) setPreview(text);
    }).catch(() => { if (alive) setPreview('Could not load the preview. Check the project folder.'); });
    return () => { alive = false; };
  }, [project.id, project.updatedAt]);
  const copy = () => act(async () => {
    const { text } = await api.get<{ text: string }>(`${P(project.id)}/handoff`);
    try { await navigator.clipboard.writeText(text); toast('Handoff copied', 'ok'); }
    catch { setFallback(text); }
  });
  const download = async () => {
    setDownloading(true);
    await act(() => downloadProject(project));
    setDownloading(false);
  };

  return (
    <Window title="Export & handoff" icon="upload" onClose={onClose}
      footer={<>
        <Button size="sm" icon="doc" onClick={copy}>Copy handoff</Button>
        <span className="spacer" />
        <Button size="sm" variant="carpet" icon="folder" onClick={download} disabled={downloading}>
          {downloading ? 'Preparing…' : 'Download ZIP'}
        </Button>
      </>}>
      <div className="handoff">
        <h2>{project.name}</h2>
        <div>
          <h3>Continue with another agent</h3>
          <ol>
            <li>Download the ZIP and check the included references before sharing.</li>
            <li>Attach it to your agent or extract it into a new project folder.</li>
            <li>Ask the agent to read START-HERE.md and HANDOFF.md, then propose the first playable milestone.</li>
          </ol>
          <p>For a text-only chat, use Copy handoff. You can return to this local project at any time.</p>
        </div>
        <textarea className="input" aria-label="Handoff preview" readOnly value={fallback || preview}
          placeholder="Preparing the handoff…" onFocus={e => e.target.select()}
          ref={node => { if (node && fallback) { node.focus(); node.select(); } }} />
      </div>
    </Window>
  );
}

const links = ['interview', 'build', 'tasks', 'team/qa', 'docs?file=docs/14-store-listing.md'];
const names = ['Reception', 'Engine & team', 'Development', 'Testing', 'Store listing'];
const actions = ['Start interview', 'Build with Codex', 'View tasks', 'Choose testers', 'Edit listing'];

export function RoadmapWindow({ project, onClose }: ProjectWindow) {
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const index = roadmapIndex(project.stage);
  const base = '/p/' + project.id + '/';
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const state = useApp((s) => s.state)!;
  const interview = state.interviews[project.id];
  const go = (route: string) => navigate(base + route);
  const answers = interview?.rounds.flatMap(r => r.questions.flatMap(q => {
    const a = interview.answers.find(a => a.questionId === q.id);
    if (!a || q.area === 'audience') return [];
    const answer = a.delegated ? 'Let the team decide' : [a.option, a.text.trim()].filter(Boolean).join(' · ');
    return answer ? [{ ...q, answer }] : [];
  })) ?? [];
  const next = async () => {
    if (!index && (!interview || interview.status === 'idle')) {
      setBusy(true);
      const started = await act(() => api.post(P(project.id) + '/interview/start'));
      setBusy(false);
      if (!started) return;
    }
    go(links[index]);
  };

  const assistant = useAssistantEnabled(project);
  if (pathname.endsWith('/export') || params.get('export') === '1') return <ExportWindow project={project} onClose={onClose} />;
  if (assistant && params.get('chat') === '1') return (
    <Window title={params.has('interview') ? 'Assistant · Interview' : 'Ask assistant'} icon="chat" onClose={onClose} size="chat" flush>
      <Orchestrator project={project} interview={params.has('interview')} />
    </Window>
  );
  return (
    <Window title="Game roadmap" icon="checklist" onClose={onClose}
      footer={<>
        {assistant && <Button size="sm" icon="chat" onClick={() => go('roadmap?chat=1')}>Assistant</Button>}
        <Button size="sm" icon="upload" onClick={() => go('export')}>Export & handoff</Button>
        <span className="spacer" />
        <Button variant="carpet" size="sm" icon={!index && interview?.status === 'active' ? 'resume' : 'arrowRight'} onClick={next} disabled={busy}>
          {!index && interview?.status === 'active' ? 'Resume interview' : actions[index]}
        </Button>
      </>}>
      <div className="roadmap">
        <section className="roadmap__plan">
          <h2>{project.name}</h2>
          <p className="soft fine">{ROADMAP[index].hint}</p>
          <ol>
            {ROADMAP.map((stage, i) => (
              <li key={stage.id}>
                <Link to={base + links[i]} aria-current={i === index ? 'step' : undefined}>
                  <b>{i < index ? <Icon name="check" px={1.2} /> : i + 1}</b>{names[i]}
                </Link>
              </li>
            ))}
          </ol>
          <div className="row">
            <Link to={base + 'reception'}>Project details</Link>
            <Link to={base + 'team'}>Team</Link>
            <Link to={base + 'artwork'}>Store art</Link>
          </div>
        </section>
        <section className="game-brief">
          <div className="row"><h2>Game brief</h2><span className="spacer" />
            <Button size="sm" icon="pencil" onClick={() => go('reception')}>Edit idea</Button>
          </div>
          {project.globalPrompt && <p className="brief-idea">{project.globalPrompt}</p>}
          {!answers.length && <p className="soft">Start with the game you want to make. Your answers in the interview will appear here for the team. You can skip any question.</p>}
          {answers.map(q => <div key={q.id} className="brief-answer">
            <b>{areaById(q.area).title}</b>
            <div><small>{q.text}</small><p>{q.answer}</p></div>
          </div>)}
          <Link to={base + 'interview'}>{answers.length ? 'Review interview answers' : 'Open interview'}</Link>
          <GalleryLink project={project} />
        </section>
      </div>
    </Window>
  );
}
